<script setup lang="ts">
import type { WhaleComparisonRow } from "@lotso-trading/shared";
import { computed } from "vue";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { formatCurrency, formatSignedCurrency, formatSignedPercent } from "../utils/formatters.ts";
import AppBadge from "./ui/AppBadge.vue";
import AppIcon from "./ui/AppIcon.vue";

const metricsStore = useMetricsStore();
const sortBy = computed(() => metricsStore.whaleBreakdownSortBy);

const rows = computed<WhaleComparisonRow[]>(() => {
    const list = [...(metricsStore.performanceDashboard?.whaleBreakdown ?? [])];
    list.sort((a, b) => {
        if (sortBy.value === "replicatedCount") return b.replicatedCount - a.replicatedCount;
        if (sortBy.value === "rejectedCount") return b.rejectedCount - a.rejectedCount;
        return b.botPnlUsdc - a.botPnlUsdc;
    });
    return list;
});

const maxAbsBotPnl = computed(() =>
    rows.value.reduce((acc, r) => Math.max(acc, Math.abs(r.botPnlUsdc)), 1)
);

const selectedTarget = computed(() => metricsStore.dashboardFilter.targetAddress);

function handleRowClick(targetAddress: string): void {
    const isSame = selectedTarget.value.toLowerCase() === targetAddress.toLowerCase();
    void metricsStore.setDashboardTarget(isSame ? "ALL" : targetAddress);
}

function getBarWidthPercent(val: number): number {
    return Math.min(100, Math.max(4, Math.round((Math.abs(val) / maxAbsBotPnl.value) * 100)));
}
</script>

<template>
  <section
    v-if="rows.length > 0"
    class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4 transition-colors"
  >
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <AppIcon name="target" :size="16" class="text-purple-500" />
          <span>3. Classement & Activité par Baleine ({{ rows.length }})</span>
        </h3>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Cliquez sur une cible pour isoler ses courbes et ses rejets dans les graphiques ci-dessus
        </p>
      </div>

      <div
        class="inline-flex items-center p-1 rounded-xl border bg-slate-100 border-slate-200 dark:bg-[#0B0E14] dark:border-slate-800 text-[11px] font-mono"
      >
        <button
          type="button"
          @click="metricsStore.setWhaleBreakdownSortBy('botPnlUsdc')"
          :class="[
            'px-2 py-1 rounded-lg transition cursor-pointer',
            sortBy === 'botPnlUsdc'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white font-bold'
              : 'text-slate-500 dark:text-slate-400',
          ]"
        >
          PnL Bot
        </button>
        <button
          type="button"
          @click="metricsStore.setWhaleBreakdownSortBy('replicatedCount')"
          :class="[
            'px-2 py-1 rounded-lg transition cursor-pointer',
            sortBy === 'replicatedCount'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white font-bold'
              : 'text-slate-500 dark:text-slate-400',
          ]"
        >
          Copiés
        </button>
        <button
          type="button"
          @click="metricsStore.setWhaleBreakdownSortBy('rejectedCount')"
          :class="[
            'px-2 py-1 rounded-lg transition cursor-pointer',
            sortBy === 'rejectedCount'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white font-bold'
              : 'text-slate-500 dark:text-slate-400',
          ]"
        >
          Rejets
        </button>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-[380px] overflow-y-auto pr-0.5">
      <button
        v-for="row in rows"
        :key="row.targetAddress"
        type="button"
        @click="handleRowClick(row.targetAddress)"
        :class="[
          'text-left p-3 rounded-xl border transition cursor-pointer space-y-2',
          selectedTarget.toLowerCase() === row.targetAddress.toLowerCase()
            ? 'bg-purple-500/10 border-purple-500/40 ring-1 ring-purple-500/30'
            : 'bg-slate-50/70 dark:bg-[#0B0E14]/50 border-slate-200/80 dark:border-slate-800/70 hover:border-slate-300 dark:hover:border-slate-700',
        ]"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-mono font-bold text-xs text-slate-900 dark:text-white truncate">
              {{ row.targetAlias }}
            </span>
            <AppBadge variant="success" size="xs" rounded="md">
              {{ row.replicatedCount }} copiés
            </AppBadge>
            <AppBadge v-if="row.rejectedCount > 0" variant="warning" size="xs" rounded="md">
              {{ row.rejectedCount }} rejets
            </AppBadge>
          </div>

          <span
            class="font-mono text-xs font-bold shrink-0"
            :class="row.botPnlUsdc >= 0 ? 'text-emerald-500' : 'text-rose-500'"
          >
            {{ formatSignedCurrency(row.botPnlUsdc) }}
            <span class="text-[10px] font-normal text-slate-400">
              ({{ formatSignedPercent(row.botRoiPercent) }})
            </span>
          </span>
        </div>

        <!-- Barre proportionnelle PnL Bot -->
        <div class="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            class="h-full rounded-full transition-all duration-300"
            :class="row.botPnlUsdc >= 0 ? 'bg-emerald-500' : 'bg-rose-500'"
            :style="{ width: `${getBarWidthPercent(row.botPnlUsdc)}%` }"
          />
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
          <span>Misé Bot : {{ formatCurrency(row.botInvestedUsdc) }}</span>
          <span v-if="row.whaleTradesCount > 0" class="text-purple-500 dark:text-purple-400">
            Baleine : {{ formatSignedCurrency(row.whalePnlUsdc) }} ({{ row.whaleTradesCount }} tr.)
          </span>
          <span v-if="row.missedGainsUsdc > 0 || row.avoidedLossesUsdc > 0">
            Manqués +{{ formatCurrency(row.missedGainsUsdc) }} / Évités {{ formatCurrency(row.avoidedLossesUsdc) }}
          </span>
        </div>
      </button>
    </div>
  </section>
</template>
