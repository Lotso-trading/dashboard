<script setup lang="ts">
import type { TargetTrader } from "@lotso-trading/shared";
import { computed, onMounted, ref } from "vue";
import { usePermissions } from "../composables/use-permissions.ts";
import { useConfigStore } from "../stores/use-config.store.ts";
import { useTargetsStore } from "../stores/use-targets.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import {
    formatCurrency,
    formatSignedCurrency,
    formatSignedPercent,
    truncateAddress,
} from "../utils/formatters.ts";
import {
    computePnlBarWidthPercent,
    type TargetSortField,
    type TargetsPeriodFilter,
} from "../utils/targets-sort.ts";
import TargetFormModal from "./TargetFormModal.vue";
import ActionLockWrapper from "./ui/ActionLockWrapper.vue";
import AppBadge, { type BadgeVariant } from "./ui/AppBadge.vue";
import AppConfirmModal from "./ui/AppConfirmModal.vue";
import AppEmptyState from "./ui/AppEmptyState.vue";
import AppIcon from "./ui/AppIcon.vue";
import AppPagination from "./ui/AppPagination.vue";
import AppSegmentedFilter from "./ui/AppSegmentedFilter.vue";
import AppToggle from "./ui/AppToggle.vue";
import SortableTh from "./ui/SortableTh.vue";

const targetsStore = useTargetsStore();
const configStore = useConfigStore();
const toastsStore = useToastsStore();
const permissions = usePermissions();
const { canOperate } = permissions;

const isModalOpen = ref(false);
const editingTarget = ref<TargetTrader | null>(null);
const targetPendingDelete = ref<{ id: string; alias: string } | null>(null);
const isDeletingTarget = ref(false);
const targetPendingLiveConfirm = ref<TargetTrader | null>(null);
const isUpdatingSimuTargetId = ref<string | null>(null);

const serverDryRun = computed(() => Boolean(configStore.config?.dryRun ?? true));

const deleteConfirmMessage = computed(() =>
    targetPendingDelete.value
        ? `Confirmez-vous l'arrêt du suivi de la cible « ${targetPendingDelete.value.alias} » ?`
        : ""
);

const disableSimuConfirmMessage = computed(() =>
    targetPendingLiveConfirm.value
        ? `Désactiver la simulation locale sur « ${targetPendingLiveConfirm.value.alias} » alors que le serveur est en Mode LIVE ?`
        : ""
);

const viewOptions = [
    { value: "CARDS" as const, label: "Cartes", icon: "layout-grid" as const },
    { value: "TABLE" as const, label: "Liste", icon: "list" as const },
];

const periodFilterOptions = [
    { value: "ALL" as TargetsPeriodFilter, label: "Tout", icon: "globe" as const },
    { value: "day" as TargetsPeriodFilter, label: "Par jour", icon: "calendar" as const },
    {
        value: "week" as TargetsPeriodFilter,
        label: "Par semaine",
        icon: "calendar-range" as const,
    },
    { value: "month" as TargetsPeriodFilter, label: "Par mois", icon: "bar-chart" as const },
    { value: "year" as TargetsPeriodFilter, label: "Par an", icon: "landmark" as const },
];

const periodShortLabel = computed(() => {
    switch (targetsStore.periodFilter) {
        case "day":
            return "Jour";
        case "week":
            return "Semaine";
        case "month":
            return "Mois";
        case "year":
            return "An";
        default:
            return "Cumulé";
    }
});

const currentPeriodButtonLabel = computed(() => {
    switch (targetsStore.periodFilter) {
        case "day":
            return "Aujourd'hui";
        case "week":
            return "Cette semaine";
        case "month":
            return "Ce mois";
        case "year":
            return "Cette année";
        default:
            return "En cours";
    }
});

function getTargetPnl(targetId: string): number {
    return targetsStore.targetsPerformance.get(targetId)?.realizedPnl ?? 0;
}

function getPnlBarWidth(targetId: string): number {
    return computePnlBarWidthPercent(getTargetPnl(targetId), targetsStore.maxAbsRealizedPnl);
}

function handlePeriodSelectChange(event: Event): void {
    const select = event.target as HTMLSelectElement | null;
    if (!select?.value) return;
    void targetsStore.selectPeriodKey(select.value);
}

onMounted(() => {
    if (targetsStore.periodFilter !== "ALL") {
        void targetsStore.fetchPeriodStats();
    }
});

const sortOptions: { value: TargetSortField; label: string }[] = [
    { value: "realizedPnl", label: "Gain Net" },
    { value: "winRate", label: "% Victoire" },
    { value: "wl", label: "W / L" },
    { value: "trades", label: "Trades" },
];

function getNotifSummaryBadge(target: TargetTrader): { label: string; variant: BadgeVariant } {
    const webOn = target.notifications?.webEnabled ?? true;
    const discordOn = target.notifications?.discordEnabled ?? true;
    if (webOn && discordOn) {
        return { label: "Notifs Web + Discord", variant: "indigo" };
    }
    if (webOn) {
        return { label: "Notifs Web", variant: "info" };
    }
    if (discordOn) {
        return { label: "Notifs Discord", variant: "indigo" };
    }
    return { label: "Notifs OFF", variant: "neutral" };
}

function isTargetCircuitBreakerOpen(target: TargetTrader): boolean {
    const now = Date.now();
    const live = target.circuitBreaker?.live;
    const dry = target.circuitBreaker?.dryRun;
    return Boolean(
        (live?.isOpen && (!live.openUntil || live.openUntil > now)) ||
            (dry?.isOpen && (!dry.openUntil || dry.openUntil > now))
    );
}

function getScoreBadgeVariant(target: TargetTrader): BadgeVariant {
    const verdict = target.scoring?.verdict;
    if (verdict === "PASS") return "success";
    if (verdict === "WARN") return "warning";
    if (verdict === "FAIL") return "danger";
    return "neutral";
}

function formatScoringTooltip(target: TargetTrader): string {
    const s = target.scoring;
    if (!s) return "Score non encore calculé";
    return `Score ${s.score}/100 (${s.verdict}) · WR ${s.winRatePercent.toFixed(1)}% · PF ${s.profitFactor.toFixed(2)} · DD ${s.maxDrawdownPercent.toFixed(1)}% · Régularité ${s.consistencyPercent.toFixed(0)}% · ${s.tradesAnalyzed} trades`;
}

async function handleEvaluateAllScores(): Promise<void> {
    if (!permissions.requireAction("recalculer les scores des baleines")) return;
    try {
        const updated = await targetsStore.evaluateAllScores();
        toastsStore.pushToast({
            tone: "success",
            title: "Scores recalculés",
            message: `${updated.length} baleine(s) analysée(s) et mise(s) à jour.`,
        });
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Échec du recalcul des scores",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    }
}

async function handleResetCircuitBreaker(target: TargetTrader): Promise<void> {
    if (!permissions.requireAction(`réarmer le circuit breaker de ${target.alias}`)) return;
    try {
        await targetsStore.resetTargetCircuitBreaker(target.id);
        toastsStore.pushToast({
            tone: "success",
            title: "Circuit breaker réarmé",
            message: `La cible « ${target.alias} » est de nouveau active pour les signaux entrants.`,
        });
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Échec du réarmement",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    }
}

function toggleSort(field: string): void {
    targetsStore.toggleSort(field as TargetSortField);
}

function handleSortSelectChange(event: Event): void {
    const select = event.target as HTMLSelectElement | null;
    if (!select) return;
    targetsStore.setSortBy(select.value as TargetSortField);
}

function openCreateModal(): void {
    if (!permissions.requireAction("ajouter une baleine")) return;
    editingTarget.value = null;
    isModalOpen.value = true;
}

function openEditModal(target: TargetTrader): void {
    if (!permissions.requireAction(`modifier la cible ${target.alias}`)) return;
    editingTarget.value = target;
    isModalOpen.value = true;
}

function closeModal(): void {
    isModalOpen.value = false;
    editingTarget.value = null;
}

async function handleToggle(id: string, nextStatus: boolean): Promise<void> {
    if (!permissions.requireAction("activer ou mettre en pause une cible")) return;
    try {
        await targetsStore.toggleTarget(id, nextStatus);
        toastsStore.pushToast({
            tone: "success",
            title: nextStatus ? "Cible activée" : "Cible mise en pause",
        });
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Impossible de modifier le statut",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    }
}

async function applyTargetSimulationMode(target: TargetTrader, nextSimu: boolean): Promise<void> {
    isUpdatingSimuTargetId.value = target.id;
    try {
        await targetsStore.updateTarget(target.id, { simulationMode: nextSimu });
        toastsStore.pushToast({
            tone: nextSimu ? "info" : "warning",
            title: nextSimu ? "Simulation locale activée" : "Simulation locale désactivée",
            message: nextSimu
                ? `« ${target.alias} » exécute désormais ses trades sur DryRunExecutor.`
                : `« ${target.alias} » hérite maintenant du mode global (${serverDryRun.value ? "SIMU" : "LIVE"}).`,
        });
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Échec du basculement simulation",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    } finally {
        isUpdatingSimuTargetId.value = null;
    }
}

async function handleToggleSimulation(target: TargetTrader, nextSimu: boolean): Promise<void> {
    if (!permissions.requireAction(`basculer le mode simulation de ${target.alias}`)) return;
    if (!nextSimu && !serverDryRun.value && target.enabled) {
        targetPendingLiveConfirm.value = target;
        return;
    }
    await applyTargetSimulationMode(target, nextSimu);
}

function cancelDisableSimulation(): void {
    if (isUpdatingSimuTargetId.value !== null) return;
    targetPendingLiveConfirm.value = null;
}

async function confirmDisableSimulation(): Promise<void> {
    const target = targetPendingLiveConfirm.value;
    if (!target) return;
    await applyTargetSimulationMode(target, false);
    targetPendingLiveConfirm.value = null;
}

function handleDelete(id: string, alias: string): void {
    if (!permissions.requireAction(`supprimer la cible ${alias}`)) return;
    targetPendingDelete.value = { id, alias };
}

function cancelDeleteTarget(): void {
    if (isDeletingTarget.value) return;
    targetPendingDelete.value = null;
}

async function confirmDeleteTarget(): Promise<void> {
    const pending = targetPendingDelete.value;
    if (!pending) return;

    isDeletingTarget.value = true;
    try {
        await targetsStore.removeTarget(pending.id);
        toastsStore.pushToast({
            tone: "success",
            title: "Cible retirée",
            message: `Le suivi de « ${pending.alias} » a été arrêté.`,
        });
        targetPendingDelete.value = null;
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Échec de la suppression",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    } finally {
        isDeletingTarget.value = false;
    }
}
</script>

<template>
  <div
    class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl overflow-hidden shadow-xs transition-colors"
  >
    <!-- Header -->
    <div
      class="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
    >
      <div>
        <div class="flex items-center flex-wrap gap-2.5">
          <AppIcon name="target" :size="18" class="text-rose-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white">
            Cibles & Baleines sous les Radars
          </h3>
          <AppBadge variant="brand" size="xs">
            {{ targetsStore.targets.length }} traquées
          </AppBadge>
          <AppBadge
            v-if="targetsStore.periodFilter !== 'ALL' && targetsStore.activePeriodStats"
            variant="info"
            size="xs"
            icon="calendar"
          >
            {{ targetsStore.activePeriodStats.periodLabel }}
          </AppBadge>
        </div>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Surveillance silencieuse des portefeuilles cibles et réplication paramétrable par baleine
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <!-- Contrôle de tri (commun aux vues Cartes & Tableau) -->
        <div class="flex items-center gap-1.5 text-xs">
          <select
            :value="targetsStore.sortBy"
            @change="handleSortSelectChange"
            aria-label="Critère de tri des baleines"
            class="bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-rose-500 cursor-pointer"
          >
            <option v-for="opt in sortOptions" :key="opt.value" :value="opt.value">
              Tri : {{ opt.label }}
            </option>
          </select>

          <button
            type="button"
            @click="targetsStore.toggleSortDirection()"
            :title="targetsStore.sortOrder === 'desc' ? 'Ordre décroissant (cliquer pour inverser)' : 'Ordre croissant (cliquer pour inverser)'"
            class="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-mono text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition"
          >
            <AppIcon :name="targetsStore.sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" :size="13" />
            <span>{{ targetsStore.sortOrder === "asc" ? "ASC" : "DESC" }}</span>
          </button>
        </div>

        <AppSegmentedFilter
          :model-value="targetsStore.viewMode"
          :options="viewOptions"
          size="xs"
          @update:model-value="(val) => targetsStore.setViewMode(val)"
        />

        <ActionLockWrapper
          :locked="!canOperate"
          action-label="recalculer les scores des baleines"
          badge-position="corner"
        >
          <button
            type="button"
            @click="handleEvaluateAllScores"
            :disabled="!canOperate || targetsStore.isEvaluatingScores"
            class="px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 disabled:opacity-50 disabled:cursor-not-allowed text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <AppIcon
              name="refresh-cw"
              :size="13"
              :class="{ 'animate-spin': targetsStore.isEvaluatingScores }"
            />
            <span>Recalculer les scores</span>
          </button>
        </ActionLockWrapper>

        <ActionLockWrapper
          :locked="!canOperate"
          action-label="ajouter une baleine"
          badge-position="corner"
        >
          <button
            type="button"
            @click="openCreateModal"
            :disabled="!canOperate"
            class="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer whitespace-nowrap"
          >
            <AppIcon :name="canOperate ? 'plus' : 'lock'" :size="14" />
            <span>Ajouter une baleine</span>
          </button>
        </ActionLockWrapper>
      </div>
    </div>

    <!-- Barre de filtres temporels & résumé des gains de la période -->
    <div
      class="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0B0E14]/50 space-y-2.5"
    >
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="max-w-full overflow-x-auto">
          <AppSegmentedFilter
            :model-value="targetsStore.periodFilter"
            :options="periodFilterOptions"
            size="xs"
            @update:model-value="(val) => targetsStore.setPeriodFilter(val)"
          />
        </div>

        <div
          v-if="targetsStore.periodFilter !== 'ALL'"
          class="flex flex-wrap items-center gap-1.5 text-xs"
        >
          <button
            type="button"
            @click="targetsStore.stepPeriod(-1)"
            :disabled="!targetsStore.activePeriodStats || targetsStore.isPeriodStatsLoading"
            aria-label="Période précédente"
            title="Période précédente"
            class="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
          >
            <AppIcon name="chevron-left" :size="14" />
          </button>

          <select
            :value="targetsStore.activePeriodStats?.periodKey ?? ''"
            :disabled="!targetsStore.activePeriodStats || targetsStore.isPeriodStatsLoading"
            @change="handlePeriodSelectChange"
            aria-label="Sélectionner une période"
            class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-rose-500 cursor-pointer max-w-[260px]"
          >
            <option
              v-for="p in targetsStore.activePeriodStats?.availablePeriods ?? []"
              :key="p.periodKey"
              :value="p.periodKey"
            >
              {{ p.periodLabel }} ({{ formatSignedCurrency(p.netPnlUsdc) }})
            </option>
          </select>

          <button
            type="button"
            @click="targetsStore.stepPeriod(1)"
            :disabled="
              !targetsStore.activePeriodStats ||
              targetsStore.isAtCurrentPeriod ||
              targetsStore.isPeriodStatsLoading
            "
            aria-label="Période suivante"
            title="Période suivante"
            class="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
          >
            <AppIcon name="chevron-right" :size="14" />
          </button>

          <button
            v-if="targetsStore.activePeriodStats && !targetsStore.isAtCurrentPeriod"
            type="button"
            @click="targetsStore.goToCurrentPeriod()"
            :disabled="targetsStore.isPeriodStatsLoading"
            class="px-2.5 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer transition whitespace-nowrap"
          >
            {{ currentPeriodButtonLabel }}
          </button>

          <AppIcon
            v-if="targetsStore.isPeriodStatsLoading"
            name="refresh-cw"
            :size="13"
            class="animate-spin text-slate-400 ml-1"
          />
        </div>
      </div>

      <!-- Bandeau récapitulatif des gains sur la période sélectionnée -->
      <div
        v-if="targetsStore.periodFilter !== 'ALL' && targetsStore.activePeriodStats"
        class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300 pt-1.5 border-t border-slate-200/70 dark:border-slate-800/60"
      >
        <div class="inline-flex items-center gap-1.5">
          <span class="font-sans text-slate-500 dark:text-slate-400">PnL {{ periodShortLabel }} :</span>
          <span
            class="font-bold text-xs"
            :class="
              targetsStore.activePeriodStats.totals.netPnlUsdc >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            "
          >
            {{ formatSignedCurrency(targetsStore.activePeriodStats.totals.netPnlUsdc) }}
          </span>
          <AppBadge
            v-if="targetsStore.activePeriodStats.totals.totalInvestedUsdc > 0"
            :variant="targetsStore.activePeriodStats.totals.netPnlUsdc >= 0 ? 'success' : 'danger'"
            size="xs"
          >
            {{ formatSignedPercent(targetsStore.activePeriodStats.totals.roiPercent) }}
          </AppBadge>
        </div>

        <div class="inline-flex items-center gap-1.5">
          <span class="font-sans text-slate-500 dark:text-slate-400">W / L :</span>
          <span class="text-emerald-600 dark:text-emerald-400 font-semibold">
            {{ targetsStore.activePeriodStats.totals.wins }}W
          </span>
          <span class="text-slate-400">-</span>
          <span class="text-rose-600 dark:text-rose-400 font-semibold">
            {{ targetsStore.activePeriodStats.totals.losses }}L
          </span>
          <span class="text-slate-400">
            ({{ targetsStore.activePeriodStats.totals.winRatePercent.toFixed(1) }}%)
          </span>
        </div>

        <div class="inline-flex items-center gap-1.5">
          <span class="font-sans text-slate-500 dark:text-slate-400">Volume :</span>
          <span class="font-semibold text-slate-800 dark:text-slate-100">
            {{ formatCurrency(targetsStore.activePeriodStats.totals.volumeUsdc, 0) }}
          </span>
          <span class="text-slate-400">
            ({{ targetsStore.activePeriodStats.totals.trades }} tr.)
          </span>
        </div>

        <div
          v-if="targetsStore.bestTargetForCurrentFilter"
          class="inline-flex items-center gap-1.5 sm:ml-auto"
        >
          <AppIcon name="trophy" :size="12" class="text-amber-500" />
          <span class="font-sans text-slate-500 dark:text-slate-400">Top :</span>
          <span class="font-sans font-semibold text-slate-800 dark:text-white">
            {{ targetsStore.bestTargetForCurrentFilter.target.alias }}
          </span>
          <span class="font-bold text-emerald-600 dark:text-emerald-400">
            {{ formatSignedCurrency(targetsStore.bestTargetForCurrentFilter.stats.realizedPnl) }}
          </span>
        </div>
      </div>

      <div
        v-if="targetsStore.periodStatsError"
        class="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-700 dark:text-rose-300"
      >
        <span class="inline-flex items-center gap-1.5">
          <AppIcon name="alert-triangle" :size="13" />
          <span>{{ targetsStore.periodStatsError }}</span>
        </span>
        <button
          type="button"
          @click="targetsStore.fetchPeriodStats()"
          class="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[10px] cursor-pointer"
        >
          Réessayer
        </button>
      </div>
    </div>

    <!-- VUE CARTES -->
    <div
      v-if="targetsStore.viewMode === 'CARDS'"
      class="p-4 sm:p-6 transition-opacity"
      :class="{ 'opacity-60': targetsStore.isPeriodStatsLoading }"
    >
      <div
        v-if="targetsStore.paginatedTargets.length > 0"
        class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-4"
      >
        <div
          v-for="target in targetsStore.paginatedTargets"
          :key="target.id"
          class="bg-slate-50/70 dark:bg-white/[0.02] border border-slate-200/90 dark:border-white/[0.06] hover:border-slate-300 dark:hover:border-white/[0.12] rounded-2xl p-4 sm:p-5 space-y-3.5 sm:space-y-4 transition-all flex flex-col justify-between group shadow-xs hover:shadow-md"
        >
          <!-- En-tête carte -->
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="h-10 w-10 rounded-2xl bg-gradient-to-br from-blue-500/20 to-indigo-500/10 border border-blue-500/30 flex items-center justify-center font-bold text-blue-600 dark:text-blue-400 text-sm shrink-0"
              >
                {{ target.alias.slice(0, 1).toUpperCase() }}
              </div>
              <div class="min-w-0">
                <div
                  class="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition text-sm truncate"
                  :title="target.alias"
                >
                  {{ target.alias }}
                </div>
                <div class="flex items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  <span>{{ truncateAddress(target.address) }}</span>
                  <a
                    :href="`https://polymarket.com/profile/${target.address}`"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-blue-500 hover:underline inline-flex items-center gap-0.5 text-[10px] whitespace-nowrap"
                    title="Voir le profil sur Polymarket"
                  >
                    <span>Profil</span>
                    <AppIcon name="arrow-up-right" :size="11" />
                  </a>
                </div>
              </div>
            </div>

            <ActionLockWrapper
              :locked="!canOperate"
              action-label="modifier le statut de cette cible"
              badge-position="corner"
            >
              <AppToggle
                :model-value="target.enabled"
                :disabled="!canOperate"
                active-color="emerald"
                size="sm"
                :title="target.enabled ? 'Mettre en pause' : 'Activer'"
                @update:model-value="(val) => handleToggle(target.id, val)"
              />
            </ActionLockWrapper>
          </div>

          <!-- Badges de configuration -->
          <div class="flex items-center gap-1.5 flex-wrap">
            <AppBadge
              :variant="target.simulationMode ? 'warning' : 'neutral'"
              size="xs"
              rounded="md"
              :title="
                target.simulationMode
                  ? 'Simulation locale forcée (DryRunExecutor)'
                  : `Hérite du mode global (${serverDryRun ? 'SIMU' : 'LIVE'})`
              "
            >
              {{ target.simulationMode ? "SIMU ON" : "Hérite global" }}
            </AppBadge>
            <AppBadge variant="info" size="xs" rounded="md">
              {{ target.weightMultiplier.toFixed(2).replace(/\.00$/, ".0") }}x
            </AppBadge>
            <AppBadge variant="neutral" size="xs" rounded="md">
              Max {{ target.maxUsdcPerTrade ? `$${target.maxUsdcPerTrade}` : "Défaut" }}
            </AppBadge>
            <AppBadge v-if="target.maxSlippagePercent !== undefined" variant="info" size="xs" rounded="md">
              Slippage {{ target.maxSlippagePercent }}%
            </AppBadge>
            <AppBadge v-if="target.buyCooldownSeconds !== undefined" variant="neutral" size="xs" rounded="md">
              Cooldown {{ target.buyCooldownSeconds }}s
            </AppBadge>
            <AppBadge v-if="target.sizingModeOverride" variant="indigo" size="xs" rounded="md">
              {{
                target.sizingModeOverride === "FIXED_USDC"
                  ? `Fixe $${target.fixedAmountUsdc ?? "—"}`
                  : target.sizingModeOverride === "PROPORTIONAL_TO_WHALE"
                    ? `Prop ${target.whaleProportionPercent ?? "—"}%`
                    : `% Cash`
              }}
            </AppBadge>
            <AppBadge v-if="target.maxExposureUsdc !== undefined" variant="neutral" size="xs" rounded="md">
              {{ target.maxExposureUsdc === 0 ? "Budget illimité" : `Budget $${target.maxExposureUsdc}` }}
            </AppBadge>
            <AppBadge v-if="target.minWhaleTradeUsdc" variant="warning" size="xs" rounded="md">
              Min baleine ${{ target.minWhaleTradeUsdc }}
            </AppBadge>
            <AppBadge v-if="target.copySellOrders === false" variant="danger" size="xs" rounded="md">
              Ventes OFF
            </AppBadge>
            <AppBadge
              v-if="target.minPrice !== undefined || target.maxPrice !== undefined"
              variant="info"
              size="xs"
              rounded="md"
            >
              Cotes {{ (target.minPrice ?? 0.01).toFixed(2) }}–{{ (target.maxPrice ?? 0.99).toFixed(2) }}
            </AppBadge>
            <AppBadge
              :variant="getNotifSummaryBadge(target).variant"
              size="xs"
              rounded="md"
              icon="bell"
            >
              {{ getNotifSummaryBadge(target).label }}
            </AppBadge>
            <AppBadge
              v-if="target.notifications?.hasCustomDiscordWebhook"
              variant="success"
              size="xs"
              rounded="md"
              icon="webhook"
            >
              Webhook dédié
            </AppBadge>
            <AppBadge
              :variant="target.enabled ? 'success' : 'neutral'"
              size="xs"
              :dot="true"
              :pulse="target.enabled"
            >
              {{ target.enabled ? "Actif" : "Pause" }}
            </AppBadge>
            <AppBadge
              v-if="(targetsStore.targetsPerformance.get(target.id)?.totalClosed ?? 0) > 0"
              variant="indigo"
              size="xs"
            >
              {{ (targetsStore.targetsPerformance.get(target.id)?.winRate ?? 0).toFixed(0) }}% W
            </AppBadge>
            <AppBadge
              v-if="target.scoring"
              :variant="getScoreBadgeVariant(target)"
              size="xs"
              rounded="md"
              :title="formatScoringTooltip(target)"
            >
              Score {{ target.scoring.score }}/100 · {{ target.scoring.verdict }}
            </AppBadge>
            <AppBadge
              v-if="target.autoScoringExcluded"
              variant="info"
              size="xs"
              rounded="md"
              icon="shield"
              title="Exclue de la désactivation automatique par score"
            >
              Protégée
            </AppBadge>
            <AppBadge
              v-if="isTargetCircuitBreakerOpen(target)"
              variant="danger"
              size="xs"
              rounded="md"
              icon="shield-alert"
            >
              Circuit ouvert
            </AppBadge>
          </div>

          <div
            v-if="isTargetCircuitBreakerOpen(target)"
            class="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-700 dark:text-rose-300"
          >
            <span class="truncate">
              Circuit breaker déclenché
            </span>
            <ActionLockWrapper
              :locked="!canOperate"
              action-label="réarmer le circuit breaker"
              badge-position="none"
            >
              <button
                type="button"
                @click="handleResetCircuitBreaker(target)"
                :disabled="!canOperate || targetsStore.resettingCircuitBreakerId === target.id"
                class="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[10px] cursor-pointer disabled:opacity-50"
              >
                {{ targetsStore.resettingCircuitBreakerId === target.id ? "..." : "Réarmer" }}
              </button>
            </ActionLockWrapper>
          </div>

          <!-- Switch rapide Simulation locale ON/OFF -->
          <div
            class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-black/25 border border-slate-200/80 dark:border-white/[0.05] text-[11px]"
          >
            <span class="font-semibold text-slate-700 dark:text-slate-300">
              Simu locale (Paper)
            </span>
            <ActionLockWrapper
              :locked="!canOperate"
              action-label="basculer le mode simulation de cette baleine"
              badge-position="corner"
            >
              <AppToggle
                :model-value="Boolean(target.simulationMode)"
                :disabled="!canOperate || isUpdatingSimuTargetId === target.id"
                active-color="amber"
                size="sm"
                :title="
                  target.simulationMode
                    ? 'Désactiver la simulation locale'
                    : 'Isoler cette baleine en simulation locale'
                "
                @update:model-value="(val) => handleToggleSimulation(target, val)"
              />
            </ActionLockWrapper>
          </div>

          <!-- 4 Métriques -->
          <div
            class="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-1.5 bg-white dark:bg-black/30 p-2.5 rounded-xl border border-slate-200/80 dark:border-white/[0.04] text-center font-mono"
          >
            <div>
              <div class="text-[10px] text-slate-400 font-sans">Trades</div>
              <div class="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                {{ targetsStore.targetsPerformance.get(target.id)?.trades ?? 0 }}
              </div>
            </div>
            <div class="border-l border-slate-200/80 dark:border-white/[0.04]">
              <div class="text-[10px] text-slate-400 font-sans">W / L</div>
              <div class="text-xs font-bold mt-0.5 whitespace-nowrap">
                <span class="text-emerald-600 dark:text-emerald-400">{{ targetsStore.targetsPerformance.get(target.id)?.wins ?? 0 }}W</span>
                <span class="text-slate-400 mx-0.5">-</span>
                <span class="text-rose-600 dark:text-rose-400">{{ targetsStore.targetsPerformance.get(target.id)?.losses ?? 0 }}L</span>
              </div>
            </div>
            <div class="pt-2 sm:pt-0 border-t sm:border-t-0 sm:border-l border-slate-200/80 dark:border-white/[0.04]">
              <div class="text-[10px] text-slate-400 font-sans">Volume</div>
              <div class="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                {{ formatCurrency(targetsStore.targetsPerformance.get(target.id)?.volume, 0) }}
              </div>
            </div>
            <div class="pt-2 sm:pt-0 border-t sm:border-t-0 border-l border-slate-200/80 dark:border-white/[0.04]">
              <div class="text-[10px] text-slate-400 font-sans">PnL</div>
              <div
                class="text-xs font-bold mt-0.5"
                :class="
                  (targetsStore.targetsPerformance.get(target.id)?.realizedPnl ?? 0) >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                "
              >
                {{ formatSignedCurrency(targetsStore.targetsPerformance.get(target.id)?.realizedPnl) }}
              </div>
            </div>
          </div>

          <!-- Barre visuelle comparative de gain / perte -->
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[10px] text-slate-400">
              <span>
                {{
                  getTargetPnl(target.id) > 0
                    ? `Gain net (${periodShortLabel})`
                    : getTargetPnl(target.id) < 0
                      ? `Perte nette (${periodShortLabel})`
                      : `Neutre (${periodShortLabel})`
                }}
              </span>
              <span
                class="font-mono font-semibold"
                :class="
                  getTargetPnl(target.id) > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : getTargetPnl(target.id) < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-400'
                "
              >
                {{ formatSignedCurrency(getTargetPnl(target.id)) }}
              </span>
            </div>
            <div class="w-full h-1.5 bg-slate-200/80 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                v-if="getPnlBarWidth(target.id) > 0"
                class="h-full rounded-full transition-all duration-300"
                :class="getTargetPnl(target.id) >= 0 ? 'bg-emerald-500' : 'bg-rose-500'"
                :style="{ width: `${getPnlBarWidth(target.id)}%` }"
              />
            </div>
          </div>

          <!-- Actions carte -->
          <div
            class="pt-2 flex items-center justify-between text-xs border-t border-slate-100 dark:border-white/[0.04]"
          >
            <a
              :href="`https://polymarket.com/profile/${target.address}`"
              target="_blank"
              rel="noopener noreferrer"
              class="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 font-mono text-[11px]"
            >
              <span>Transactions</span>
              <AppIcon name="arrow-up-right" :size="12" />
            </a>

            <div class="flex items-center gap-1">
              <ActionLockWrapper
                :locked="!canOperate"
                action-label="modifier cette cible"
                badge-position="none"
              >
                <button
                  type="button"
                  @click="openEditModal(target)"
                  :disabled="!canOperate"
                  class="text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 text-xs inline-flex items-center gap-1 transition px-2 py-1 rounded-lg hover:bg-blue-500/10 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Modifier cette baleine"
                >
                  <AppIcon :name="canOperate ? 'pencil' : 'lock'" :size="13" />
                  <span>Modifier</span>
                </button>
              </ActionLockWrapper>

              <ActionLockWrapper
                :locked="!canOperate"
                action-label="supprimer cette cible"
                badge-position="none"
              >
                <button
                  type="button"
                  @click="handleDelete(target.id, target.alias)"
                  :disabled="!canOperate"
                  class="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 text-xs inline-flex items-center gap-1 transition px-2 py-1 rounded-lg hover:bg-rose-500/10 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Supprimer cette baleine"
                >
                  <AppIcon :name="canOperate ? 'trash' : 'lock'" :size="13" />
                </button>
              </ActionLockWrapper>
            </div>
          </div>
        </div>
      </div>

      <AppEmptyState
        v-else
        icon="target"
        title="Aucune cible sous surveillance"
        description="Cliquez sur « Ajouter une baleine » pour activer la réplication d'un portefeuille Polymarket."
      />
    </div>

    <!-- VUE TABLEAU -->
    <div
      v-else
      class="overflow-x-auto transition-opacity"
      :class="{ 'opacity-60': targetsStore.isPeriodStatsLoading }"
    >
      <table class="w-full text-left border-collapse text-xs">
        <thead>
          <tr
            class="border-b border-slate-200 dark:border-slate-800/60 bg-slate-50/70 dark:bg-[#0B0E14]/50 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[11px]"
          >
            <th class="py-3 px-4 sm:px-6 whitespace-nowrap">Baleine / Alias</th>
            <th class="py-3 px-4 whitespace-nowrap">Statut</th>
            <th class="py-3 px-4 whitespace-nowrap">Simu ON/OFF</th>
            <th class="py-3 px-4 whitespace-nowrap">Poids</th>
            <th class="py-3 px-4 whitespace-nowrap">Règles & Notifs</th>
            <SortableTh
              label="Trades"
              field="trades"
              :active-field="targetsStore.sortBy"
              :sort-order="targetsStore.sortOrder"
              @sort="toggleSort"
            />
            <SortableTh
              label="W / L"
              field="wl"
              :active-field="targetsStore.sortBy"
              :sort-order="targetsStore.sortOrder"
              @sort="toggleSort"
            />
            <SortableTh
              label="% Victoire"
              field="winRate"
              :active-field="targetsStore.sortBy"
              :sort-order="targetsStore.sortOrder"
              @sort="toggleSort"
            />
            <th class="py-3 px-4 whitespace-nowrap">Volume</th>
            <SortableTh
              label="Gain Net"
              field="realizedPnl"
              :active-field="targetsStore.sortBy"
              :sort-order="targetsStore.sortOrder"
              @sort="toggleSort"
            />
            <th class="py-3 px-4 sm:px-6 text-right whitespace-nowrap">Actions</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100 dark:divide-slate-800/40 text-slate-700 dark:text-slate-200">
          <tr
            v-for="target in targetsStore.paginatedTargets"
            :key="target.id"
            class="hover:bg-slate-50/80 dark:hover:bg-slate-800/20 transition group"
          >
            <td class="py-3 px-4 sm:px-6 whitespace-nowrap">
              <div class="flex items-center gap-2.5">
                <div
                  class="h-7 w-7 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-bold text-blue-600 dark:text-blue-400 text-xs shrink-0"
                >
                  {{ target.alias.slice(0, 1).toUpperCase() }}
                </div>
                <div>
                  <div class="font-semibold text-slate-900 dark:text-white">
                    {{ target.alias }}
                  </div>
                  <div class="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                    <span>{{ truncateAddress(target.address) }}</span>
                    <a
                      :href="`https://polymarket.com/profile/${target.address}`"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-blue-500 hover:underline inline-flex items-center gap-0.5 text-[10px]"
                    >
                      <span>Profil</span>
                      <AppIcon name="arrow-up-right" :size="10" />
                    </a>
                  </div>
                </div>
              </div>
            </td>

            <td class="py-3 px-4 whitespace-nowrap">
              <ActionLockWrapper
                :locked="!canOperate"
                action-label="modifier le statut de cette cible"
                badge-position="corner"
              >
                <AppToggle
                  :model-value="target.enabled"
                  :disabled="!canOperate"
                  active-color="emerald"
                  size="sm"
                  @update:model-value="(val) => handleToggle(target.id, val)"
                />
              </ActionLockWrapper>
            </td>

            <td class="py-3 px-4 whitespace-nowrap">
              <div class="inline-flex items-center gap-2">
                <ActionLockWrapper
                  :locked="!canOperate"
                  action-label="basculer le mode simulation de cette baleine"
                  badge-position="corner"
                >
                  <AppToggle
                    :model-value="Boolean(target.simulationMode)"
                    :disabled="!canOperate || isUpdatingSimuTargetId === target.id"
                    active-color="amber"
                    size="sm"
                    @update:model-value="(val) => handleToggleSimulation(target, val)"
                  />
                </ActionLockWrapper>
                <AppBadge :variant="target.simulationMode ? 'warning' : 'neutral'" size="xs" rounded="md">
                  {{ target.simulationMode ? "SIMU ON" : "Global" }}
                </AppBadge>
              </div>
            </td>

            <td class="py-3 px-4 whitespace-nowrap">
              <AppBadge variant="neutral" size="xs" rounded="md">
                {{ target.weightMultiplier.toFixed(1) }}x
              </AppBadge>
            </td>

            <td class="py-3 px-4 whitespace-nowrap">
              <div class="flex items-center gap-1 flex-wrap max-w-[230px]">
                <AppBadge variant="neutral" size="xs" rounded="md">
                  Max {{ target.maxUsdcPerTrade ? `$${target.maxUsdcPerTrade}` : "Défaut" }}
                </AppBadge>
                <AppBadge v-if="target.maxSlippagePercent !== undefined" variant="info" size="xs" rounded="md">
                  Slippage {{ target.maxSlippagePercent }}%
                </AppBadge>
                <AppBadge :variant="getNotifSummaryBadge(target).variant" size="xs" rounded="md">
                  {{ getNotifSummaryBadge(target).label }}
                </AppBadge>
                <AppBadge
                  v-if="target.scoring"
                  :variant="getScoreBadgeVariant(target)"
                  size="xs"
                  rounded="md"
                  :title="formatScoringTooltip(target)"
                >
                  Score {{ target.scoring.score }}/100
                </AppBadge>
                <AppBadge
                  v-if="isTargetCircuitBreakerOpen(target)"
                  variant="danger"
                  size="xs"
                  rounded="md"
                >
                  Circuit ouvert
                </AppBadge>
              </div>
            </td>

            <td class="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
              {{ targetsStore.targetsPerformance.get(target.id)?.trades ?? 0 }}
            </td>

            <td class="py-3 px-4 font-mono whitespace-nowrap">
              <span class="text-emerald-600 dark:text-emerald-400 font-semibold">
                {{ targetsStore.targetsPerformance.get(target.id)?.wins ?? 0 }}W
              </span>
              <span class="text-slate-400 mx-1">-</span>
              <span class="text-rose-600 dark:text-rose-400 font-semibold">
                {{ targetsStore.targetsPerformance.get(target.id)?.losses ?? 0 }}L
              </span>
            </td>

            <td class="py-3 px-4 whitespace-nowrap">
              <AppBadge
                :variant="
                  (targetsStore.targetsPerformance.get(target.id)?.totalClosed ?? 0) === 0
                    ? 'neutral'
                    : (targetsStore.targetsPerformance.get(target.id)?.winRate ?? 0) >= 50
                      ? 'success'
                      : 'danger'
                "
                size="xs"
              >
                {{ (targetsStore.targetsPerformance.get(target.id)?.winRate ?? 0).toFixed(1) }}%
              </AppBadge>
            </td>

            <td class="py-3 px-4 font-mono text-slate-700 dark:text-slate-200 whitespace-nowrap">
              {{ formatCurrency(targetsStore.targetsPerformance.get(target.id)?.volume) }}
            </td>

            <td
              class="py-3 px-4 font-mono font-bold whitespace-nowrap"
              :class="
                (targetsStore.targetsPerformance.get(target.id)?.realizedPnl ?? 0) >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              "
            >
              <div class="flex flex-col gap-1 min-w-[96px]">
                <span>{{ formatSignedCurrency(targetsStore.targetsPerformance.get(target.id)?.realizedPnl) }}</span>
                <div class="w-24 h-1.5 bg-slate-200/80 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    v-if="getPnlBarWidth(target.id) > 0"
                    class="h-full rounded-full transition-all duration-300"
                    :class="getTargetPnl(target.id) >= 0 ? 'bg-emerald-500' : 'bg-rose-500'"
                    :style="{ width: `${getPnlBarWidth(target.id)}%` }"
                  />
                </div>
              </div>
            </td>

            <td class="py-3 px-4 sm:px-6 text-right whitespace-nowrap">
              <div class="inline-flex items-center justify-end gap-1">
                <ActionLockWrapper
                  v-if="isTargetCircuitBreakerOpen(target)"
                  :locked="!canOperate"
                  action-label="réarmer le circuit breaker"
                  badge-position="none"
                >
                  <button
                    type="button"
                    @click="handleResetCircuitBreaker(target)"
                    :disabled="!canOperate || targetsStore.resettingCircuitBreakerId === target.id"
                    class="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50"
                    title="Réarmer le circuit breaker"
                  >
                    Réarmer
                  </button>
                </ActionLockWrapper>
                <ActionLockWrapper
                  :locked="!canOperate"
                  action-label="modifier cette cible"
                  badge-position="none"
                >
                  <button
                    type="button"
                    @click="openEditModal(target)"
                    :disabled="!canOperate"
                    class="text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 p-1.5 rounded-lg hover:bg-blue-500/10 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    title="Modifier"
                  >
                    <AppIcon :name="canOperate ? 'pencil' : 'lock'" :size="14" />
                  </button>
                </ActionLockWrapper>
                <ActionLockWrapper
                  :locked="!canOperate"
                  action-label="supprimer cette cible"
                  badge-position="none"
                >
                  <button
                    type="button"
                    @click="handleDelete(target.id, target.alias)"
                    :disabled="!canOperate"
                    class="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1.5 rounded-lg hover:bg-rose-500/10 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    title="Supprimer"
                  >
                    <AppIcon :name="canOperate ? 'trash' : 'lock'" :size="14" />
                  </button>
                </ActionLockWrapper>
              </div>
            </td>
          </tr>

          <tr v-if="targetsStore.paginatedTargets.length === 0">
            <td colspan="11">
              <AppEmptyState
                icon="target"
                title="Aucune cible sous surveillance"
                description="Cliquez sur « Ajouter une baleine » pour démarrer la réplication."
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Pagination globale (20/page ajustable) -->
    <AppPagination
      v-if="targetsStore.totalItems > 0"
      :page="targetsStore.page"
      :page-size="targetsStore.pageSize"
      :total-items="targetsStore.totalItems"
      :total-pages="targetsStore.totalPages"
      item-label="baleines"
      @update:page="(p) => targetsStore.setPage(p)"
      @update:page-size="(s) => targetsStore.setPageSize(s)"
    />

    <!-- Modale Création / Édition -->
    <TargetFormModal v-if="isModalOpen" :target="editingTarget" @close="closeModal" />

    <!-- Modale Confirmation Passage Live (désactivation Simu locale en mode global LIVE) -->
    <AppConfirmModal
      :open="targetPendingLiveConfirm !== null"
      title="Désactiver la simulation locale ?"
      subtitle="Serveur actuellement en Mode LIVE"
      :message="disableSimuConfirmMessage"
      details="Les prochains ordres copiés depuis cette baleine utiliseront de vrais USDC sur Polymarket."
      confirm-label="Passer en mode global LIVE"
      tone="warning"
      :loading="isUpdatingSimuTargetId !== null"
      @confirm="confirmDisableSimulation"
      @cancel="cancelDisableSimulation"
    />

    <!-- Modale Confirmation Suppression -->
    <AppConfirmModal
      :open="targetPendingDelete !== null"
      title="Arrêter le suivi de la cible"
      :message="deleteConfirmMessage"
      details="Les positions déjà ouvertes restent suivies jusqu'à résolution, mais aucun nouvel ordre ne sera répliqué."
      confirm-label="Supprimer la cible"
      tone="danger"
      :loading="isDeletingTarget"
      @confirm="confirmDeleteTarget"
      @cancel="cancelDeleteTarget"
    />
  </div>
</template>
