<script setup lang="ts">
import type { PeriodGranularity, PeriodSummaryItem } from "@lotso-trading/shared";
import { computed, ref, watch } from "vue";
import { formatSignedCurrency, formatSignedPercent } from "../utils/formatters.ts";
import {
    computeBarHeightPercent,
    computePnlChartScale,
    formatCompactPeriodLabel,
    shouldShowChartTick,
    sortPeriodsChronologically,
} from "../utils/period-chart.ts";
import AppBadge from "./ui/AppBadge.vue";
import AppIcon from "./ui/AppIcon.vue";

const props = defineProps<{
    items: readonly PeriodSummaryItem[];
    granularity: PeriodGranularity;
    granularityLabel: string;
}>();

const selectedPeriodKey = ref<string | null>(null);
const hoveredPeriodKey = ref<string | null>(null);

const chartBars = computed(() => sortPeriodsChronologically(props.items));
const scaleMax = computed(() => computePnlChartScale(chartBars.value));

watch(
    chartBars,
    (bars) => {
        if (bars.length === 0) {
            selectedPeriodKey.value = null;
            hoveredPeriodKey.value = null;
            return;
        }
        const stillExists = bars.some((b) => b.periodKey === selectedPeriodKey.value);
        if (!stillExists) {
            selectedPeriodKey.value = bars[bars.length - 1]?.periodKey ?? null;
        }
    },
    { immediate: true }
);

const activeBar = computed<PeriodSummaryItem | null>(() => {
    const bars = chartBars.value;
    if (bars.length === 0) return null;
    const activeKey = hoveredPeriodKey.value ?? selectedPeriodKey.value;
    if (activeKey) {
        const matched = bars.find((b) => b.periodKey === activeKey);
        if (matched) return matched;
    }
    return bars[bars.length - 1] ?? null;
});

function selectBar(periodKey: string): void {
    selectedPeriodKey.value = periodKey;
}

function isColumnActive(periodKey: string): boolean {
    return activeBar.value?.periodKey === periodKey;
}
</script>

<template>
  <section
    v-if="chartBars.length > 0"
    class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs transition-colors space-y-4"
  >
    <!-- En-tête + détail tactile/desktop de la période active -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div class="flex items-center gap-2">
        <AppIcon name="bar-chart" :size="15" class="text-rose-500" />
        <h3 class="text-sm font-bold text-slate-900 dark:text-white">
          Évolution du PnL Net ({{ granularityLabel }})
        </h3>
      </div>

      <div
        v-if="activeBar"
        class="flex flex-wrap items-center gap-2 text-xs font-mono bg-slate-50 dark:bg-[#0B0E14] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800"
      >
        <span class="font-sans font-semibold text-slate-800 dark:text-slate-200">
          {{ activeBar.periodLabel }}
        </span>
        <span
          class="font-bold"
          :class="
            activeBar.netPnl >= 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-rose-600 dark:text-rose-400'
          "
        >
          {{ formatSignedCurrency(activeBar.netPnl) }}
        </span>
        <span class="text-slate-400 text-[11px]">
          ({{ activeBar.winCount }}W-{{ activeBar.lossCount }}L)
        </span>
        <AppBadge :variant="activeBar.roiPercent >= 0 ? 'success' : 'danger'" size="xs">
          {{ formatSignedPercent(activeBar.roiPercent) }}
        </AppBadge>
      </div>
    </div>

    <!-- Corps du graphique : Axe Y épinglé à gauche + colonnes tactiles à droite -->
    <div class="flex items-start gap-1.5 sm:gap-2" @mouseleave="hoveredPeriodKey = null">
      <!-- Axe Y fixe -->
      <div
        class="h-44 sm:h-48 w-12 sm:w-14 shrink-0 flex flex-col justify-between items-end pr-1.5 text-[10px] font-mono text-slate-400 select-none"
      >
        <span>+${{ Math.round(scaleMax) }}</span>
        <span>$0</span>
        <span>-${{ Math.round(scaleMax) }}</span>
      </div>

      <!-- Zone défilable uniquement sur très petit écran avec beaucoup de barres -->
      <div class="flex-1 min-w-0 overflow-x-auto pb-1">
        <div
          :class="[
            'flex flex-col',
            chartBars.length > 10 ? 'min-w-max sm:min-w-0 w-full' : 'w-full',
          ]"
        >
          <!-- Grille + Barres -->
          <div class="relative h-44 sm:h-48 flex items-stretch gap-1 sm:gap-1.5 px-1">
            <!-- Repères horizontaux -->
            <div
              class="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-slate-200 dark:border-slate-800"
            />
            <div
              class="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 border-t border-slate-300 dark:border-slate-700"
            />
            <div
              class="pointer-events-none absolute inset-x-0 bottom-0 border-t border-dashed border-slate-200 dark:border-slate-800"
            />

            <!-- Colonnes interactives pleine hauteur (clic/tap + hover + clavier) -->
            <button
              v-for="item in chartBars"
              :key="item.periodKey"
              type="button"
              :aria-label="`${item.periodLabel}: ${formatSignedCurrency(item.netPnl)}`"
              :aria-pressed="isColumnActive(item.periodKey)"
              @click="selectBar(item.periodKey)"
              @mouseenter="hoveredPeriodKey = item.periodKey"
              @focus="selectedPeriodKey = item.periodKey"
              :class="[
                'relative z-10 flex-1 flex flex-col items-stretch rounded-lg px-0.5 transition cursor-pointer focus:outline-none',
                chartBars.length > 10 ? 'min-w-[28px] sm:min-w-0' : 'min-w-[20px] sm:min-w-0',
                isColumnActive(item.periodKey)
                  ? 'bg-slate-100/80 dark:bg-slate-800/50 ring-1 ring-slate-300 dark:ring-slate-700'
                  : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30',
              ]"
            >
              <!-- Moitié positive (haut) -->
              <span class="h-1/2 w-full flex items-end justify-center">
                <span
                  v-if="item.netPnl >= 0"
                  :class="[
                    'w-full max-w-[28px] rounded-t-sm transition-all duration-200',
                    isColumnActive(item.periodKey)
                      ? 'bg-emerald-500 shadow-xs'
                      : 'bg-emerald-500/75',
                  ]"
                  :style="{ height: `${computeBarHeightPercent(item.netPnl, scaleMax)}%` }"
                />
              </span>

              <!-- Moitié négative (bas) -->
              <span class="h-1/2 w-full flex items-start justify-center">
                <span
                  v-if="item.netPnl < 0"
                  :class="[
                    'w-full max-w-[28px] rounded-b-sm transition-all duration-200',
                    isColumnActive(item.periodKey)
                      ? 'bg-rose-500 shadow-xs'
                      : 'bg-rose-500/75',
                  ]"
                  :style="{ height: `${computeBarHeightPercent(item.netPnl, scaleMax)}%` }"
                />
              </span>
            </button>
          </div>

          <!-- Étiquettes X alignées sous chaque colonne -->
          <div class="flex items-center gap-1 sm:gap-1.5 px-1 mt-1.5">
            <div
              v-for="(item, idx) in chartBars"
              :key="`lbl-${item.periodKey}`"
              :class="[
                'flex-1 text-center font-mono text-[9px] sm:text-[10px] truncate select-none',
                chartBars.length > 10 ? 'min-w-[28px] sm:min-w-0' : 'min-w-[20px] sm:min-w-0',
                isColumnActive(item.periodKey)
                  ? 'font-bold text-slate-900 dark:text-white'
                  : 'text-slate-400',
              ]"
            >
              {{
                shouldShowChartTick(idx, chartBars.length, isColumnActive(item.periodKey))
                  ? formatCompactPeriodLabel(item.periodKey, granularity)
                  : ""
              }}
            </div>
          </div>
        </div>
      </div>
    </div>

    <p class="text-[11px] text-slate-400 sm:hidden">
      Touchez une barre pour afficher le détail de la période.
    </p>
  </section>
</template>
