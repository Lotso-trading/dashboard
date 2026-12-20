<script setup lang="ts">
import { type OpenPosition, resolveEffectiveTargetRules } from "@lotso-trading/shared";
import { computed, onMounted, ref } from "vue";
import { usePermissions } from "../composables/use-permissions.ts";
import { useConfigStore } from "../stores/use-config.store.ts";
import { useLast24hSummaryStore } from "../stores/use-last-24h-summary.store.ts";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { type OpenPositionSortField, usePositionsStore } from "../stores/use-positions.store.ts";
import { useTargetsStore } from "../stores/use-targets.store.ts";
import {
    formatCurrency,
    formatLocalIsoDate,
    formatSignedCurrency,
    formatTimestampTime,
    formatUtcIsoDate,
    getRelativeExpiry,
} from "../utils/formatters.ts";
import { resolveMarketChoice } from "../utils/market-choice.ts";
import { getPolymarketUrl } from "../utils/polymarket-url.ts";
import ActionLockWrapper from "./ui/ActionLockWrapper.vue";
import AppBadge from "./ui/AppBadge.vue";
import AppEmptyState from "./ui/AppEmptyState.vue";
import AppIcon from "./ui/AppIcon.vue";
import AppPagination from "./ui/AppPagination.vue";
import AppSegmentedFilter from "./ui/AppSegmentedFilter.vue";
import MarketChoiceBadge from "./ui/MarketChoiceBadge.vue";
import SortableTh from "./ui/SortableTh.vue";
import StatKpiCard from "./ui/StatKpiCard.vue";

const emit = defineEmits<(e: "navigate", tab: "CLOSED_JOURNAL") => void>();

const positionsStore = usePositionsStore();
const last24hStore = useLast24hSummaryStore();
const metricsStore = useMetricsStore();
const configStore = useConfigStore();
const targetsStore = useTargetsStore();
const permissions = usePermissions();
const { canOperate } = permissions;

function getEffectiveExitBadgeSummary(position: OpenPosition): string[] {
    const target = targetsStore.targets.find(
        (t) => t.address.toLowerCase() === position.targetAddress.toLowerCase()
    );
    const rules = resolveEffectiveTargetRules(configStore.config, target ?? null);
    const tags: string[] = [];
    if (rules.takeProfitPercent > 0) tags.push(`TP +${rules.takeProfitPercent}%`);
    if (rules.stopLossPercent > 0) tags.push(`SL -${rules.stopLossPercent}%`);
    if (rules.trailingStopPercent > 0) {
        const stopTrigger =
            position.peakMarketPrice && position.peakMarketPrice > 0
                ? ` ($${(position.peakMarketPrice * (1 - rules.trailingStopPercent / 100)).toFixed(3)})`
                : "";
        tags.push(`Trail -${rules.trailingStopPercent}%${stopTrigger}`);
    }
    if (rules.maxHoldHours > 0) tags.push(`MaxHold ${rules.maxHoldHours}h`);
    return tags;
}

export type { OpenPositionSortField };

const syncMessage = ref<string | null>(null);
const syncTone = ref<"info" | "warning">("info");

const viewOptions = [
    { value: "CARDS" as const, label: "Cartes", icon: "layout-grid" as const },
    { value: "TABLE" as const, label: "Tableau", icon: "table" as const },
];

const sortSelectOptions: { value: OpenPositionSortField; label: string }[] = [
    { value: "expiry", label: "Échéance" },
    { value: "invested", label: "Mise engagée" },
    { value: "payout", label: "Gain potentiel" },
    { value: "currentValue", label: "Valeur carnet" },
    { value: "openedAt", label: "Date d'ouverture" },
];

const lastRefreshedLabel = computed(() => {
    return formatTimestampTime(positionsStore.lastRefreshedAt ?? Date.now(), true);
});

const netPotentialProfitUsdc = computed(() => {
    return Math.max(0, positionsStore.totalPayoutPotentialUsdc - positionsStore.totalInvestedUsdc);
});

const closedCount = computed(() => {
    return last24hStore.totalsAll.count || positionsStore.closedPositions.length;
});

const realizedPnlAll = computed(() => {
    return typeof metricsStore.metrics.realizedPnlUsdc === "number"
        ? metricsStore.metrics.realizedPnlUsdc
        : last24hStore.totalsAll.netPnl;
});

const positionRows = computed(() =>
    positionsStore.paginatedPositions.map((position) => ({
        position,
        choice: resolveMarketChoice(position),
    }))
);

function handleSort(field: string): void {
    positionsStore.toggleSort(field as OpenPositionSortField);
}

function handleSortFieldChange(event: Event): void {
    const select = event.target as HTMLSelectElement | null;
    if (!select) return;
    positionsStore.setSortField(select.value as OpenPositionSortField);
}

async function handleSyncAndRefresh(): Promise<void> {
    if (!permissions.requireAction("actualiser et synchroniser les positions")) return;
    const res = await positionsStore.requestBotSyncAndRefresh();
    await Promise.all([metricsStore.fetchMetrics(), last24hStore.loadClosedSummaries()]);
    syncMessage.value = res.message;
    syncTone.value = res.botOnline ? "info" : "warning";
    setTimeout(() => {
        if (syncMessage.value === res.message) {
            syncMessage.value = null;
        }
    }, 5000);
}

onMounted(async () => {
    await Promise.all([positionsStore.fetchPositions(), last24hStore.loadClosedSummaries()]);
});
</script>

<template>
  <div
    class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl overflow-hidden shadow-xs transition-colors"
  >
    <!-- Barre d'actions supérieure -->
    <div
      class="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
    >
      <div>
        <div class="flex items-center flex-wrap gap-2.5">
          <AppIcon name="layers" :size="18" class="text-rose-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white tracking-tight">
            Positions Infiltrées Ouvertes
          </h3>
          <AppBadge variant="brand" size="xs">
            {{ positionsStore.positions.length }} actives
          </AppBadge>
        </div>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Suivi en direct des parts détenues · Dernier rafraîchissement :
          <span class="font-mono font-semibold text-slate-700 dark:text-slate-300">{{ lastRefreshedLabel }}</span>
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <ActionLockWrapper
          :locked="!canOperate"
          action-label="actualiser et synchroniser les positions"
          badge-position="corner"
        >
          <button
            type="button"
            @click="handleSyncAndRefresh"
            :disabled="!canOperate || positionsStore.isSettling"
            class="text-xs font-semibold px-3 py-1.5 rounded-xl bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 dark:text-blue-300 border border-blue-500/30 transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <AppIcon
              :name="canOperate ? 'refresh-cw' : 'lock'"
              :size="13"
              :class="{ 'animate-spin': canOperate && positionsStore.isSettling }"
            />
            <span>{{ positionsStore.isSettling ? "Actualisation..." : "Actualiser & Vérifier" }}</span>
          </button>
        </ActionLockWrapper>

        <button
          type="button"
          @click="emit('navigate', 'CLOSED_JOURNAL')"
          class="text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <AppIcon name="scroll-text" :size="13" />
          <span>Journal Clôturé ({{ closedCount }})</span>
          <AppIcon name="arrow-right" :size="13" />
        </button>

        <AppSegmentedFilter
          :model-value="positionsStore.viewMode"
          :options="viewOptions"
          size="xs"
          @update:model-value="(val) => positionsStore.setViewMode(val)"
        />
      </div>
    </div>

    <div class="p-4 sm:p-6 space-y-4 sm:space-y-6">
      <!-- Notification de synchronisation -->
      <div
        v-if="syncMessage"
        :class="[
          'rounded-xl px-4 py-2.5 text-xs flex items-center justify-between gap-2 border',
          syncTone === 'info'
            ? 'bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300',
        ]"
      >
        <div class="flex items-center gap-2">
          <AppIcon :name="syncTone === 'info' ? 'check-circle' : 'alert-triangle'" :size="14" />
          <span>{{ syncMessage }}</span>
        </div>
        <button
          type="button"
          @click="syncMessage = null"
          class="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          aria-label="Fermer"
        >
          <AppIcon name="x" :size="13" />
        </button>
      </div>

      <!-- 4 KPIs synthétiques -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
        <StatKpiCard
          label="Capital Engagé"
          icon="briefcase"
          icon-class="text-blue-500"
          :value="formatCurrency(positionsStore.totalInvestedUsdc)"
          :subtitle="`${positionsStore.positions.length} position(s) ouverte(s)`"
        />

        <StatKpiCard
          label="Gains Max Garantis"
          icon="trophy"
          icon-class="text-emerald-500"
          :value="formatCurrency(positionsStore.totalPayoutPotentialUsdc)"
          value-class="text-emerald-700 dark:text-emerald-400"
          border-class="border-emerald-200 dark:border-emerald-500/25"
          :subtitle="`Gain net potentiel max : +${formatCurrency(netPotentialProfitUsdc)}`"
        />

        <StatKpiCard
          label="PnL Réalisé (Clôturé)"
          icon="coins"
          icon-class="text-emerald-500"
          :value="formatSignedCurrency(realizedPnlAll)"
          :value-class="
            realizedPnlAll >= 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-rose-600 dark:text-rose-400'
          "
          :subtitle="`${closedCount} position(s) archivée(s)`"
        />

        <StatKpiCard
          label="Valeur Carnet"
          icon="clock"
          icon-class="text-amber-500"
          :value="formatCurrency(positionsStore.totalPositionsValueUsdc)"
          :subtitle="`Écart carnet : ${formatSignedCurrency(positionsStore.totalUnrealizedPnlUsdc)}`"
        />
      </div>

      <!-- Barre de tri -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="text-xs text-slate-500 dark:text-slate-400 font-mono">
          {{ positionsStore.sortedPositions.length }} position(s) en portefeuille
        </div>

        <div class="flex items-center gap-1.5 text-xs">
          <select
            :value="positionsStore.sortField"
            @change="handleSortFieldChange"
            aria-label="Trier les positions ouvertes"
            class="bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option v-for="opt in sortSelectOptions" :key="opt.value" :value="opt.value">
              Tri : {{ opt.label }}
            </option>
          </select>

          <button
            type="button"
            @click="positionsStore.toggleSortOrder()"
            class="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-mono text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition"
          >
            <AppIcon :name="positionsStore.sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" :size="13" />
            <span>{{ positionsStore.sortOrder === "asc" ? "ASC" : "DESC" }}</span>
          </button>
        </div>
      </div>

      <!-- VUE CARTES -->
      <div v-if="positionsStore.viewMode === 'CARDS'">
        <div
          v-if="positionsStore.paginatedPositions.length > 0"
          class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-4"
        >
          <div
            v-for="{ position, choice } in positionRows"
            :key="position.id"
            class="bg-slate-50/70 dark:bg-white/[0.02] hover:bg-slate-100/60 dark:hover:bg-white/[0.04] border border-slate-200/90 dark:border-white/[0.07] rounded-2xl p-4 sm:p-5 space-y-3.5 sm:space-y-4 transition flex flex-col justify-between shadow-xs"
          >
            <!-- Top Row -->
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <MarketChoiceBadge
                  :item="position"
                  size="sm"
                  max-width-class="max-w-[165px]"
                />
                <span class="text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
                  {{ formatCurrency(position.avgEntryPrice, 3) }} ({{ (position.avgEntryPrice * 100).toFixed(0) }}%)
                </span>
                <AppBadge
                  v-if="position.peakMarketPrice && position.peakMarketPrice > 0"
                  variant="indigo"
                  size="xs"
                  rounded="md"
                  :title="`Plus haut marché enregistré : $${position.peakMarketPrice.toFixed(3)}`"
                >
                  Peak {{ formatCurrency(position.peakMarketPrice, 3) }}
                </AppBadge>
              </div>

              <a
                :href="getPolymarketUrl(position)"
                target="_blank"
                rel="noopener noreferrer"
                class="text-xs text-slate-600 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 inline-flex items-center gap-1 font-mono transition shrink-0 bg-white dark:bg-white/[0.03] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/[0.06]"
              >
                <span>Polymarket</span>
                <AppIcon name="arrow-up-right" :size="12" />
              </a>
            </div>

            <!-- Question -->
            <div class="space-y-1">
              <h4 class="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                {{ choice.displayTitle }}
              </h4>
              <p
                v-if="choice.subtitle"
                class="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1"
                :title="choice.subtitle"
              >
                {{ choice.subtitle }}
              </p>
            </div>

            <!-- Barre de progression vers 1.00$ -->
            <div class="space-y-1">
              <div class="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                <span>Entrée : {{ formatCurrency(position.avgEntryPrice) }}</span>
                <span class="text-emerald-600 dark:text-emerald-400 font-semibold">Cible : $1.00</span>
              </div>
              <div class="w-full bg-slate-200/80 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                <div
                  class="bg-gradient-to-r from-blue-500 to-emerald-500 h-full rounded-full transition-all duration-500"
                  :style="{ width: `${Math.min(100, Math.max(8, position.avgEntryPrice * 100))}%` }"
                />
              </div>
            </div>

            <!-- Échéance -->
            <div
              class="bg-slate-100 dark:bg-black/30 border border-slate-200 dark:border-white/[0.05] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <div
                class="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 text-[11px] min-w-0 truncate"
                :title="formatUtcIsoDate(position.endDate) ? `UTC : ${formatUtcIsoDate(position.endDate)}` : ''"
              >
                <AppIcon name="calendar" :size="13" class="text-slate-400" />
                <span class="font-medium truncate">{{ formatLocalIsoDate(position.endDate) }}</span>
              </div>
              <AppBadge
                :variant="getRelativeExpiry(position.endDate).tone"
                icon="clock"
                size="xs"
              >
                {{ getRelativeExpiry(position.endDate).label }}
              </AppBadge>
            </div>

            <!-- Synthèse financière -->
            <div class="grid grid-cols-2 gap-2.5 text-xs">
              <div class="bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.06] rounded-xl p-3">
                <div class="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Mise Engagée</div>
                <div class="text-base font-bold text-slate-900 dark:text-white font-mono">
                  {{ formatCurrency(position.totalInvestedUsdc) }}
                </div>
                <div class="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                  {{ position.totalShares.toFixed(1) }} parts
                </div>
              </div>

              <div
                class="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-3"
              >
                <div class="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold uppercase">
                  Si Victoire
                </div>
                <div class="text-base font-bold text-emerald-700 dark:text-emerald-300 font-mono">
                  {{ formatCurrency(position.totalShares) }}
                </div>
                <div class="text-[10px] text-emerald-700 dark:text-emerald-400 font-mono font-semibold whitespace-nowrap">
                  +{{ formatCurrency(Math.max(0, position.totalShares - position.totalInvestedUsdc)) }}
                  (+{{ (((position.totalShares - position.totalInvestedUsdc) / (position.totalInvestedUsdc || 1)) * 100).toFixed(0) }}%)
                </div>
              </div>
            </div>

            <!-- Protections Auto-Exit (Take Profit / Stop Loss / Trailing / MaxHold) -->
            <div
              v-if="getEffectiveExitBadgeSummary(position).length > 0"
              class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/70 dark:border-white/[0.05]"
            >
              <AppBadge
                v-for="exitTag in getEffectiveExitBadgeSummary(position)"
                :key="exitTag"
                variant="neutral"
                size="xs"
                rounded="md"
              >
                {{ exitTag }}
              </AppBadge>
            </div>
          </div>
        </div>

        <AppEmptyState
          v-else
          icon="layers"
          title="Aucune position ouverte pour le moment"
          description="Dès qu'une baleine suivie passe un ordre validé, votre position s'affichera ici."
        />
      </div>

      <!-- VUE TABLEAU OUVERTE (Réparée, alignée, responsive) -->
      <div
        v-else
        class="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#0B0E14]/40"
      >
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr
              class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[11px]"
            >
              <th class="py-3 px-4 min-w-[240px]">Marché</th>
              <th class="py-3 px-4 whitespace-nowrap">Option choisie</th>
              <SortableTh
                label="Échéance"
                field="expiry"
                :active-field="positionsStore.sortField"
                :sort-order="positionsStore.sortOrder"
                @sort="handleSort"
              />
              <th class="py-3 px-4 whitespace-nowrap">Parts / Cote</th>
              <SortableTh
                label="Mise"
                field="invested"
                :active-field="positionsStore.sortField"
                :sort-order="positionsStore.sortOrder"
                @sort="handleSort"
              />
              <SortableTh
                label="Carnet"
                field="currentValue"
                :active-field="positionsStore.sortField"
                :sort-order="positionsStore.sortOrder"
                @sort="handleSort"
              />
              <SortableTh
                label="Si Victoire"
                field="payout"
                :active-field="positionsStore.sortField"
                :sort-order="positionsStore.sortOrder"
                align="right"
                @sort="handleSort"
              />
            </tr>
          </thead>

          <tbody class="divide-y divide-slate-100 dark:divide-slate-800/50 text-slate-700 dark:text-slate-200">
            <tr
              v-for="{ position, choice } in positionRows"
              :key="position.id"
              class="hover:bg-slate-50/80 dark:hover:bg-slate-800/25 transition"
            >
              <!-- Marché -->
              <td class="py-3.5 px-4 max-w-[320px]">
                <a
                  :href="getPolymarketUrl(position)"
                  target="_blank"
                  rel="noopener noreferrer"
                  :title="choice.tooltip"
                  class="font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-start gap-1.5 max-w-full"
                >
                  <span class="line-clamp-2 leading-snug">{{ choice.displayTitle }}</span>
                  <AppIcon name="arrow-up-right" :size="12" class="text-slate-400 shrink-0 mt-0.5" />
                </a>
                <div
                  v-if="choice.subtitle"
                  class="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5"
                  :title="choice.subtitle"
                >
                  {{ choice.subtitle }}
                </div>
              </td>

              <!-- Option choisie -->
              <td class="py-3.5 px-4 whitespace-nowrap">
                <MarketChoiceBadge
                  :item="position"
                  size="xs"
                  max-width-class="max-w-[200px]"
                />
              </td>

              <!-- Échéance -->
              <td class="py-3.5 px-4 font-mono whitespace-nowrap">
                <div class="flex flex-col items-start gap-1">
                  <span
                    class="text-slate-800 dark:text-slate-200 text-[11px]"
                    :title="formatUtcIsoDate(position.endDate) ? `UTC : ${formatUtcIsoDate(position.endDate)}` : ''"
                  >
                    {{ formatLocalIsoDate(position.endDate) }}
                  </span>
                  <AppBadge
                    :variant="getRelativeExpiry(position.endDate).tone"
                    icon="clock"
                    size="xs"
                  >
                    {{ getRelativeExpiry(position.endDate).label }}
                  </AppBadge>
                </div>
              </td>

              <!-- Parts / Cote -->
              <td class="py-3.5 px-4 font-mono whitespace-nowrap">
                <div class="font-semibold text-slate-900 dark:text-white">
                  {{ position.totalShares.toFixed(1) }} parts
                </div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400">
                  {{ formatCurrency(position.avgEntryPrice, 3) }} ({{ (position.avgEntryPrice * 100).toFixed(0) }}%)
                </div>
                <div
                  v-if="position.peakMarketPrice && position.peakMarketPrice > 0"
                  class="text-[10px] text-indigo-600 dark:text-indigo-400"
                >
                  Peak {{ formatCurrency(position.peakMarketPrice, 3) }}
                </div>
              </td>

              <!-- Mise -->
              <td class="py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                {{ formatCurrency(position.totalInvestedUsdc) }}
              </td>

              <!-- Carnet -->
              <td class="py-3.5 px-4 font-mono whitespace-nowrap">
                <div class="font-semibold text-slate-800 dark:text-slate-200">
                  {{ formatCurrency(position.currentMarketValueUsdc) }}
                </div>
                <div
                  class="text-[11px]"
                  :class="
                    position.unrealizedPnlUsdc >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  "
                >
                  {{ formatSignedCurrency(position.unrealizedPnlUsdc) }}
                </div>
              </td>

              <!-- Si Victoire (compact, sans carte imbriquée cassée) -->
              <td class="py-3.5 px-4 font-mono text-right whitespace-nowrap">
                <div class="font-bold text-emerald-700 dark:text-emerald-300">
                  {{ formatCurrency(position.totalShares) }}
                </div>
                <div class="inline-flex items-center justify-end gap-1.5 mt-0.5">
                  <span class="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                    +{{ formatCurrency(Math.max(0, position.totalShares - position.totalInvestedUsdc)) }}
                  </span>
                  <AppBadge variant="success" size="xs" rounded="md">
                    +{{ (((position.totalShares - position.totalInvestedUsdc) / (position.totalInvestedUsdc || 1)) * 100).toFixed(0) }}%
                  </AppBadge>
                </div>
              </td>
            </tr>

            <tr v-if="positionsStore.paginatedPositions.length === 0">
              <td colspan="7">
                <AppEmptyState
                  icon="layers"
                  title="Aucune position ouverte actuellement"
                  description="Les positions actives apparaîtront dès la prochaine réplication."
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Pagination globale (20 par page, ajustable) -->
    <AppPagination
      v-if="positionsStore.totalItems > 0"
      :page="positionsStore.page"
      :page-size="positionsStore.pageSize"
      :total-items="positionsStore.totalItems"
      :total-pages="positionsStore.totalPages"
      item-label="positions ouvertes"
      @update:page="(p) => positionsStore.setPage(p)"
      @update:page-size="(s) => positionsStore.setPageSize(s)"
    />
  </div>
</template>
