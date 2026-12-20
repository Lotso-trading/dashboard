<script setup lang="ts">
import type {
    ClosedPositionsTotals,
    ExecutedTrade,
    OpenPosition,
    PerformanceDashboardResponse,
    RiskConfig,
    ServiceVersions,
    TargetTrader,
} from "@lotso-trading/shared";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { GlobalMetrics } from "../api/http-client.ts";
import { wsClient } from "../api/websocket-client.ts";
import FinancialSynthesisView from "../components/FinancialSynthesisView.vue";
import LiveActivityFeed from "../components/LiveActivityFeed.vue";
import MetricsGrid from "../components/MetricsGrid.vue";
import PerformanceCockpit from "../components/PerformanceCockpit.vue";
import PositionsTable from "../components/PositionsTable.vue";
import RiskSettingsPanel from "../components/RiskSettingsPanel.vue";
import TargetsFollowTable from "../components/TargetsFollowTable.vue";
import AppBadge from "../components/ui/AppBadge.vue";
import AppIcon, { type IconName } from "../components/ui/AppIcon.vue";
import MarketChoiceBadge from "../components/ui/MarketChoiceBadge.vue";
import { usePermissions } from "../composables/use-permissions.ts";
import { useWebNotifications } from "../composables/use-web-notifications.ts";
import { useAuthStore } from "../stores/use-auth.store.ts";
import { useClosedJournalStore } from "../stores/use-closed-journal.store.ts";
import { useConfigStore } from "../stores/use-config.store.ts";
import { useLast24hSummaryStore } from "../stores/use-last-24h-summary.store.ts";
import { useLogsStore } from "../stores/use-logs.store.ts";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { useNotificationsStore } from "../stores/use-notifications.store.ts";
import { usePositionsStore } from "../stores/use-positions.store.ts";
import { useSystemStore } from "../stores/use-system.store.ts";
import { useTargetsStore } from "../stores/use-targets.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import { useTradesStore } from "../stores/use-trades.store.ts";
import { formatCurrency } from "../utils/formatters.ts";
import { resolveMarketChoice } from "../utils/market-choice.ts";
import {
    canAccessTab,
    type DashboardTab,
    getTabHash,
    getVisibleTabDefinitions,
    isLoginLocation,
    type NavigationAuthContext,
    parseHashToTab,
    resolveTabNavigation,
} from "../utils/navigation-permissions.ts";
import { getTimeWindowSinceMs } from "../utils/positions-summary.ts";
import { matchesDashboardExecutionMode } from "../utils/ws-event-mode.ts";
import AccountSettingsView from "./AccountSettingsView.vue";
import ClosedPositionsJournalView from "./ClosedPositionsJournalView.vue";
import LogsErrorsView from "./LogsErrorsView.vue";
import PeriodSummaryView from "./PeriodSummaryView.vue";
import SystemConfigView from "./SystemConfigView.vue";
import UsersAdminView from "./UsersAdminView.vue";

export type { DashboardTab };

const authStore = useAuthStore();
const toastsStore = useToastsStore();
const permissions = usePermissions();
const webNotifications = useWebNotifications();

const currentTab = ref<DashboardTab>("SYNTHESIS");
const navRef = ref<HTMLElement | null>(null);

const navAuthContext = computed<NavigationAuthContext>(() => ({
    isAuthenticated: authStore.isAuthenticated,
    role: authStore.userRole,
}));

function scrollActiveTabIntoView(): void {
    if (typeof document === "undefined") return;
    void nextTick(() => {
        const activeBtn = navRef.value?.querySelector<HTMLElement>(
            `[data-tab-id="${currentTab.value}"]`
        );
        if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
            activeBtn.scrollIntoView({
                behavior: "smooth",
                inline: "nearest",
                block: "nearest",
            });
        }
    });
}

function updateHash(tab: DashboardTab): void {
    const targetHash = getTabHash(tab);
    if (typeof window !== "undefined" && window.location.hash !== targetHash) {
        window.location.hash = targetHash;
    }
}

function handleRedirectFeedback(
    reason: "unauthenticated" | "forbidden" | null,
    attemptedTab?: DashboardTab
): void {
    if (reason === "unauthenticated") {
        toastsStore.pushToast({
            tone: "info",
            title: "Connexion requise",
            message: "Connectez-vous pour accéder à cette section protégée.",
        });
        const returnTo = attemptedTab ? getTabHash(attemptedTab) : undefined;
        authStore.openLoginPage(returnTo, { notice: "protected" });
    } else if (reason === "forbidden") {
        toastsStore.pushToast({
            tone: "warning",
            title: "Accès non autorisé",
            message: "Votre rôle actuel ne permet pas d'accéder à cette section.",
        });
    }
}

function setTab(tab: DashboardTab): void {
    const resolved = resolveTabNavigation(tab, navAuthContext.value);
    if (resolved.redirected && resolved.reason === "unauthenticated") {
        handleRedirectFeedback(resolved.reason, tab);
        return;
    }
    currentTab.value = resolved.tab;
    updateHash(resolved.tab);
    if (resolved.redirected) {
        handleRedirectFeedback(resolved.reason, tab);
    }
    ensureOverviewDashboardLoaded();
    scrollActiveTabIntoView();
}

function syncTabFromHash(shouldLazyFetch = true): void {
    if (typeof window === "undefined") return;
    if (isLoginLocation(window.location.hash, window.location.pathname)) {
        return;
    }
    const requested = parseHashToTab(window.location.hash);

    if (authStore.isCheckingSession && !canAccessTab(requested, navAuthContext.value)) {
        return;
    }

    const resolved = resolveTabNavigation(requested, navAuthContext.value);
    if (resolved.redirected && resolved.reason === "unauthenticated") {
        handleRedirectFeedback(resolved.reason, requested);
        return;
    }
    currentTab.value = resolved.tab;
    if (resolved.redirected) {
        updateHash(resolved.tab);
        handleRedirectFeedback(resolved.reason, requested);
    }
    if (shouldLazyFetch) {
        ensureOverviewDashboardLoaded();
    }
    scrollActiveTabIntoView();
}

function onHashChange(): void {
    syncTabFromHash(true);
}

const metricsStore = useMetricsStore();
const targetsStore = useTargetsStore();
const positionsStore = usePositionsStore();
const tradesStore = useTradesStore();
const configStore = useConfigStore();
const last24hStore = useLast24hSummaryStore();
const closedJournalStore = useClosedJournalStore();
const systemStore = useSystemStore();
const notificationsStore = useNotificationsStore();
const logsStore = useLogsStore();
const wsUnsubscribers: Array<() => void> = [];

function syncWsSubscription(): void {
    const overviewActive = currentTab.value === "OVERVIEW";
    wsClient.subscribe({
        overviewActive,
        ...(overviewActive
            ? { performanceDashboard: metricsStore.getActiveDashboardQueryParams() }
            : {}),
        since24h: getTimeWindowSinceMs("24H"),
        sinceToday: getTimeWindowSinceMs("TODAY"),
    });
}

const totalClosedCount = computed(() => {
    return (
        last24hStore.totalsAll.count ||
        metricsStore.metrics.closedPositionsCount ||
        positionsStore.closedPositions.length
    );
});

const priorityPositionRows = computed(() =>
    positionsStore.openPositionsSortedByExpiry.slice(0, 4).map((position) => ({
        position,
        choice: resolveMarketChoice(position),
    }))
);

const tabs = computed<
    Array<{
        id: DashboardTab;
        label: string;
        shortLabel: string;
        icon: IconName;
        count?: number;
        brandCount?: boolean;
    }>
>(() =>
    getVisibleTabDefinitions(navAuthContext.value).map((def) => {
        if (def.id === "TARGETS") {
            return { ...def, count: targetsStore.targets.length, brandCount: true };
        }
        if (def.id === "POSITIONS") {
            return { ...def, count: positionsStore.positions.length };
        }
        if (def.id === "CLOSED_JOURNAL") {
            return { ...def, count: totalClosedCount.value };
        }
        return def;
    })
);

function ensureOverviewDashboardLoaded(): void {
    if (
        currentTab.value === "OVERVIEW" &&
        !metricsStore.performanceDashboard &&
        !metricsStore.isDashboardLoading
    ) {
        void metricsStore.fetchPerformanceDashboard();
    }
}

watch(
    () => authStore.isAuthenticated,
    (authenticated) => {
        if (authenticated) {
            webNotifications.refreshPermission();
            void notificationsStore.fetchNotifications();
        } else {
            notificationsStore.clearNotifications();
            logsStore.clearLogs();
        }
    }
);

watch(
    [() => authStore.isCheckingSession, () => authStore.isAuthenticated, () => authStore.userRole],
    ([checking]) => {
        if (checking || authStore.loginPageOpen) return;
        if (!canAccessTab(currentTab.value, navAuthContext.value)) {
            const attempted = currentTab.value;
            currentTab.value = "OVERVIEW";
            if (!authStore.isAuthenticated) {
                authStore.openLoginPage(getTabHash(attempted), {
                    notice: authStore.error?.includes("expiré") ? "expired" : "protected",
                });
                return;
            }
            updateHash("OVERVIEW");
            ensureOverviewDashboardLoaded();
            return;
        }
        syncTabFromHash(true);
    }
);

onMounted(async () => {
    syncTabFromHash(false);
    window.addEventListener("hashchange", onHashChange);

    let hasInitialized = false;

    wsUnsubscribers.push(
        wsClient.on("system:versions", (data) => {
            systemStore.handleVersionsUpdated(data as ServiceVersions);
        }),
        wsClient.on("trade:created", (trade) => {
            const executed = trade as ExecutedTrade;
            if (!matchesDashboardExecutionMode(executed?.isDryRun, configStore.config?.dryRun)) {
                return;
            }
            tradesStore.handleTradeCreated(executed);
        }),
        wsClient.on("position:updated", (pos) => {
            const position = pos as OpenPosition;
            if (!matchesDashboardExecutionMode(position?.isDryRun, configStore.config?.dryRun)) {
                return;
            }
            positionsStore.handlePositionUpdated(position);
        }),
        wsClient.on("position:closed", (data) => {
            const closed = data as {
                conditionId?: string;
                positionId?: string;
                isDryRun?: boolean;
                position?: OpenPosition;
            };
            if (
                !matchesDashboardExecutionMode(
                    closed?.position?.isDryRun ?? closed?.isDryRun,
                    configStore.config?.dryRun
                )
            ) {
                return;
            }
            if (closed?.conditionId) {
                positionsStore.handlePositionClosed(
                    closed.conditionId,
                    closed.position,
                    closed.positionId
                );
                if (closed.position) {
                    last24hStore.handlePositionClosed(closed.position);
                    closedJournalStore.handlePositionClosed(closed.position);
                }
            }
        }),
        wsClient.on("positions:closed-updated", (data) => {
            positionsStore.handleClosedPositionsUpdated(data as OpenPosition[]);
        }),
        wsClient.on("closed-summaries:updated", (data) => {
            last24hStore.handleClosedSummariesUpdated(
                data as {
                    totals24h: ClosedPositionsTotals;
                    totalsToday: ClosedPositionsTotals;
                    totalsAll: ClosedPositionsTotals;
                }
            );
        }),
        wsClient.on("position:redeemed", (data) => {
            const redeemed = data as {
                conditionId?: string;
                positionId?: string;
                txHash?: string;
                isDryRun?: boolean;
                position?: OpenPosition;
            };
            if (
                !matchesDashboardExecutionMode(
                    redeemed?.position?.isDryRun ?? redeemed?.isDryRun,
                    configStore.config?.dryRun
                )
            ) {
                return;
            }
            positionsStore.handlePositionRedeemed(redeemed);
            last24hStore.handlePositionRedeemed(redeemed);
            closedJournalStore.handlePositionRedeemed(redeemed);
        }),
        wsClient.on("target:created", (target) => {
            targetsStore.handleTargetCreated(target as TargetTrader);
        }),
        wsClient.on("target:updated", (target) => {
            targetsStore.handleTargetUpdated(target as TargetTrader);
        }),
        wsClient.on("target:deleted", (data) => {
            const deleted = data as { id?: string };
            if (deleted?.id) {
                targetsStore.handleTargetDeleted(deleted.id);
            }
        }),
        wsClient.on("targets:updated-list", (data) => {
            targetsStore.handleTargetsListUpdated(data as TargetTrader[]);
        }),
        wsClient.on("config:updated", (config) => {
            configStore.handleConfigUpdated(config as RiskConfig);
        }),
        wsClient.on("positions:cleared", () => {
            positionsStore.clearOpenPositions();
        }),
        wsClient.on("metrics:updated", (data) => {
            metricsStore.handleMetricsUpdated(data as GlobalMetrics);
        }),
        wsClient.on("performance-dashboard:updated", (data) => {
            metricsStore.handlePerformanceDashboardUpdated(data as PerformanceDashboardResponse);
        }),
        wsClient.on("simulation:reset", () => {
            positionsStore.clearOpenPositions();
            metricsStore.performanceDashboard = null;
            void tradesStore.loadPage(1);
            if (currentTab.value === "OVERVIEW") {
                void metricsStore.fetchPerformanceDashboard(true);
            }
        }),
        wsClient.onNotificationCreated((notification) => {
            if (!authStore.isAuthenticated) return;
            const added = notificationsStore.prependLiveNotification(notification);
            if (added) {
                webNotifications.notifyIfEligible(notification, {
                    onClick: (clicked) => {
                        void notificationsStore.markRead(clicked.id);
                    },
                });
            }
        }),
        wsClient.onLogCreated((entry) => {
            if (!permissions.canViewLogs.value || logsStore.streamPaused) return;
            logsStore.prependLiveLog(entry, { isAdmin: permissions.canAdmin.value });
        }),
        wsClient.on("connected", () => {
            syncWsSubscription();
            if (!hasInitialized) return;
            // Resynchronisation après reconnexion WS (via WebSocket RPC)
            const resyncTasks: Promise<unknown>[] = [
                systemStore.fetchVersions(),
                metricsStore.fetchMetrics(),
                positionsStore.fetchPositions(),
                targetsStore.fetchTargets(),
                configStore.fetchConfig(),
            ];
            if (authStore.isAuthenticated) {
                resyncTasks.push(notificationsStore.fetchNotifications());
            }
            if (currentTab.value === "LOGS" && permissions.canViewLogs.value) {
                resyncTasks.push(logsStore.refreshAll());
            }
            if (currentTab.value === "OVERVIEW") {
                resyncTasks.push(metricsStore.fetchPerformanceDashboard(true));
            }
            void Promise.all(resyncTasks);
        })
    );

    watch(
        [currentTab, () => metricsStore.dashboardFilter],
        () => {
            syncWsSubscription();
        },
        { deep: true }
    );

    // Ouverture prioritaire du WebSocket avant le chargement initial pour tout multiplexer sur le flux WS
    await wsClient.connectAndWait(2000);
    syncWsSubscription();

    const initialFetches: Promise<unknown>[] = [
        systemStore.fetchVersions(),
        metricsStore.fetchMetrics(),
        targetsStore.fetchTargets(),
        positionsStore.fetchPositions(),
        positionsStore.fetchClosedPositions(),
        last24hStore.loadClosedSummaries(),
        tradesStore.loadPage(1),
        configStore.fetchConfig(),
    ];
    if (authStore.isAuthenticated) {
        initialFetches.push(notificationsStore.fetchNotifications());
    }
    if (currentTab.value === "OVERVIEW") {
        initialFetches.push(metricsStore.fetchPerformanceDashboard());
    }

    await Promise.all(initialFetches);
    hasInitialized = true;
});

onBeforeUnmount(() => {
    for (const unsubscribe of wsUnsubscribers) {
        unsubscribe();
    }
    wsUnsubscribers.length = 0;
    metricsStore.cancelScheduledRefresh();
    if (typeof window !== "undefined") {
        window.removeEventListener("hashchange", onHashChange);
    }
});
</script>

<template>
  <div class="space-y-4 sm:space-y-6">
    <!-- Barre d'onglets -->
    <nav
      ref="navRef"
      aria-label="Navigation principale"
      class="flex items-center gap-1 sm:gap-1.5 md:flex-wrap xl:flex-nowrap border-b border-slate-200 dark:border-slate-800 pb-2.5 overflow-x-auto md:overflow-visible xl:overflow-x-auto snap-x snap-proximity scroll-smooth text-xs font-semibold transition-colors"
    >
      <button
        v-for="tab in tabs"
        :key="tab.id"
        :data-tab-id="tab.id"
        type="button"
        @click="setTab(tab.id)"
        :class="[
          'snap-start px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl transition inline-flex items-center gap-1.5 sm:gap-2 shrink-0 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40',
          currentTab === tab.id
            ? 'bg-rose-600/10 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-bold'
            : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/40 border border-transparent',
        ]"
      >
        <AppIcon :name="tab.icon" :size="15" />
        <span class="sm:hidden">{{ tab.shortLabel }}</span>
        <span class="hidden sm:inline">{{ tab.label }}</span>
        <AppBadge
          v-if="tab.count !== undefined"
          :variant="tab.brandCount ? 'brand' : 'neutral'"
          size="xs"
        >
          {{ tab.count }}
        </AppBadge>
      </button>
    </nav>

    <!-- Vue Synthèse Financière -->
    <div v-if="currentTab === 'SYNTHESIS'">
      <FinancialSynthesisView @navigate="(tab) => setTab(tab)" />
    </div>

    <!-- Vue Bilans Périodiques (Jour / Semaine / Mois / An) -->
    <div v-else-if="currentTab === 'PERIOD_SUMMARY'">
      <PeriodSummaryView />
    </div>

    <!-- Vue Journal Clôturé -->
    <div v-else-if="currentTab === 'CLOSED_JOURNAL'">
      <ClosedPositionsJournalView @navigate="(tab) => setTab(tab)" />
    </div>

    <!-- Vue Cockpit Stratégique -->
    <div v-else-if="currentTab === 'OVERVIEW'" class="space-y-4 sm:space-y-6">
      <MetricsGrid />
      <PerformanceCockpit />

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 items-start">
        <!-- Aperçu Positions Actives -->
        <div
          class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4 transition-colors"
        >
          <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 sm:pb-4 gap-3">
            <div>
              <div class="flex items-center gap-2">
                <AppIcon name="layers" :size="16" class="text-rose-500" />
                <h3 class="text-base font-bold text-slate-900 dark:text-white">
                  Positions Prioritaires
                </h3>
                <AppBadge variant="brand" size="xs">
                  {{ positionsStore.positions.length }}
                </AppBadge>
              </div>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Prochaines échéances Polymarket (rachat garanti 1,00 $/part)
              </p>
            </div>

            <button
              type="button"
              @click="setTab('POSITIONS')"
              class="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Voir tout</span>
              <AppIcon name="arrow-right" :size="13" />
            </button>
          </div>

          <div class="space-y-3">
            <div
              v-for="{ position, choice } in priorityPositionRows"
              :key="position.id"
              class="bg-slate-50/80 dark:bg-white/[0.02] border border-slate-200/80 dark:border-white/[0.06] rounded-xl p-3.5 space-y-2 transition"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <MarketChoiceBadge
                    :item="position"
                    size="xs"
                    rounded="md"
                    max-width-class="max-w-[155px]"
                  />
                  <span class="text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {{ formatCurrency(position.avgEntryPrice) }}
                  </span>
                </div>

                <AppBadge variant="success" size="xs" rounded="md">
                  Payout {{ formatCurrency(position.totalShares) }}
                </AppBadge>
              </div>

              <div class="space-y-0.5">
                <div class="text-xs font-semibold text-slate-800 dark:text-slate-200 line-clamp-2">
                  {{ choice.displayTitle }}
                </div>
                <div
                  v-if="choice.subtitle"
                  class="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1"
                  :title="choice.subtitle"
                >
                  {{ choice.subtitle }}
                </div>
              </div>

              <div
                class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono pt-1.5 border-t border-slate-100 dark:border-white/[0.04]"
              >
                <span>Mise : {{ formatCurrency(position.totalInvestedUsdc) }}</span>
                <span class="text-emerald-600 dark:text-emerald-400 font-semibold">
                  Gain net : +{{ formatCurrency(Math.max(0, position.totalShares - position.totalInvestedUsdc)) }}
                </span>
              </div>
            </div>

            <div
              v-if="positionsStore.positions.length === 0"
              class="text-center py-10 text-slate-400 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-xl text-xs"
            >
              Aucune position ouverte
            </div>
          </div>

          <div class="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span class="text-slate-500 dark:text-slate-400 font-mono">
              Total engagé : {{ formatCurrency(positionsStore.totalInvestedUsdc) }}
            </span>
            <button
              type="button"
              @click="setTab('POSITIONS')"
              class="px-3 py-1.5 rounded-xl bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 dark:text-blue-400 border border-blue-500/30 font-semibold transition cursor-pointer inline-flex items-center gap-1.5"
            >
              <span>Gérer ({{ positionsStore.positions.length }})</span>
              <AppIcon name="arrow-right" :size="13" />
            </button>
          </div>
        </div>

        <!-- Flux d'Activité Compact -->
        <LiveActivityFeed :compact="true" />
      </div>
    </div>

    <!-- Vue Radars & Cibles -->
    <div v-else-if="currentTab === 'TARGETS'">
      <TargetsFollowTable />
    </div>

    <!-- Vue Positions Infiltrées -->
    <div v-else-if="currentTab === 'POSITIONS'">
      <PositionsTable @navigate="(tab) => setTab(tab)" />
    </div>

    <!-- Vue Journal Furtif -->
    <div v-else-if="currentTab === 'FEED'">
      <LiveActivityFeed />
    </div>

    <!-- Vue Protocole & Risque -->
    <div v-else-if="currentTab === 'RISK'">
      <RiskSettingsPanel />
    </div>

    <!-- Onglets protégés V2 -->
    <div v-else-if="currentTab === 'ACCOUNT'">
      <AccountSettingsView />
    </div>

    <div v-else-if="currentTab === 'LOGS'">
      <LogsErrorsView />
    </div>

    <div v-else-if="currentTab === 'USERS'">
      <UsersAdminView />
    </div>

    <div v-else-if="currentTab === 'SYSTEM_CONFIG'">
      <SystemConfigView />
    </div>
  </div>
</template>
