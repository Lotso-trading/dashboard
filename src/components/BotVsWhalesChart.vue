<script setup lang="ts">
import type {
    PerformanceHighlightMarker,
    PerformanceSeriesPoint,
    PerformanceWindow,
} from "@lotso-trading/shared";
import { computed, ref, watch } from "vue";
import { usePortfolioMetrics } from "../composables/use-portfolio-metrics.ts";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { formatCurrency, formatSignedCurrency, formatSignedPercent } from "../utils/formatters.ts";
import { resolveMarketChoice } from "../utils/market-choice.ts";
import { formatTooltipDate } from "../utils/performance-filter.ts";
import {
    buildEvenNumericTicks,
    buildSvgLinePath,
    buildTimeAxisTicks,
    computeNumericRange,
    createChartGeometry,
    formatCompactAxisPercent,
    formatCompactAxisUsd,
    mapXCoord,
    mapYCoord,
} from "../utils/svg-chart.ts";
import AppBadge from "./ui/AppBadge.vue";
import AppIcon from "./ui/AppIcon.vue";
import MarketChoiceBadge from "./ui/MarketChoiceBadge.vue";

const metricsStore = useMetricsStore();
const { totalPortfolioValueUsdc } = usePortfolioMetrics();

const scaleMode = computed(() => metricsStore.botChartFilter.scaleMode);
const showBotLine = computed(() => metricsStore.botChartFilter.showBotLine);
const showWhaleLine = computed(() => metricsStore.botChartFilter.showWhaleLine);
const showCapitalLine = computed(() => metricsStore.botChartFilter.showCapitalLine);
const showMarkers = computed(() => metricsStore.botChartFilter.showMarkers);

const hoveredMarker = ref<PerformanceHighlightMarker | null>(null);
const pinnedMarkerKey = ref<string | null>(null);

const geom = createChartGeometry(850, 250, { top: 20, right: 56, bottom: 32, left: 56 });

const dashboard = computed(() => metricsStore.performanceDashboard);
const series = computed<readonly PerformanceSeriesPoint[]>(() => dashboard.value?.series ?? []);
const timeRange = computed(
    () => dashboard.value?.timeRange ?? { min: Date.now() - 3600_000, max: Date.now() }
);
const period = computed<PerformanceWindow>(() => metricsStore.dashboardFilter.period);

const leftRange = computed(() => {
    const vals: number[] = [0];
    for (const p of series.value) {
        if (scaleMode.value === "ROI_PERCENT") {
            if (showBotLine.value) vals.push(p.botRoiPercent);
            if (showWhaleLine.value) vals.push(p.whaleRoiPercent);
        } else {
            if (showBotLine.value) vals.push(p.botPnlUsdc);
            if (showCapitalLine.value) vals.push(p.portfolioValueUsdc);
        }
    }
    return computeNumericRange(vals, 10);
});

const rightWhaleRange = computed(() => {
    const vals: number[] = [0];
    for (const p of series.value) {
        vals.push(p.whalePnlUsdc);
    }
    return computeNumericRange(vals, 25);
});

const xMapper = (ts: number): number => mapXCoord(ts, timeRange.value, geom);
const leftYMapper = (val: number): number => mapYCoord(val, leftRange.value, geom);
const rightYMapper = (val: number): number =>
    scaleMode.value === "ROI_PERCENT"
        ? leftYMapper(val)
        : mapYCoord(val, rightWhaleRange.value, geom);

const botPath = computed(() =>
    buildSvgLinePath(
        series.value,
        (p) => p.timestamp,
        (p) => (scaleMode.value === "ROI_PERCENT" ? p.botRoiPercent : p.botPnlUsdc),
        xMapper,
        leftYMapper
    )
);

const whalePath = computed(() =>
    buildSvgLinePath(
        series.value,
        (p) => p.timestamp,
        (p) => (scaleMode.value === "ROI_PERCENT" ? p.whaleRoiPercent : p.whalePnlUsdc),
        xMapper,
        scaleMode.value === "ROI_PERCENT" ? leftYMapper : rightYMapper
    )
);

const capitalPath = computed(() =>
    buildSvgLinePath(
        series.value,
        (p) => p.timestamp,
        (p) => p.portfolioValueUsdc,
        xMapper,
        leftYMapper
    )
);

const leftTicks = computed(() =>
    buildEvenNumericTicks(leftRange.value, 4).map((val) => ({ val, y: leftYMapper(val) }))
);

const rightTicks = computed(() => {
    if (scaleMode.value !== "PNL_USD" || !showWhaleLine.value) return [];
    return buildEvenNumericTicks(rightWhaleRange.value, 4).map((val) => ({
        val,
        y: rightYMapper(val),
    }));
});

const xTicks = computed(() => buildTimeAxisTicks(timeRange.value, period.value, geom, 4));

const zeroY = computed<number | null>(() => {
    if (0 < leftRange.value.min || 0 > leftRange.value.max) return null;
    return leftYMapper(0);
});

const visibleMarkers = computed(() => {
    if (!showMarkers.value) return [];
    const list = (dashboard.value?.markers ?? []).filter(
        (m) => m.kind === "REPLICATED" || m.kind === "WHALE_ONLY"
    );
    return list.map((m) => {
        const yVal =
            m.kind === "WHALE_ONLY"
                ? scaleMode.value === "ROI_PERCENT"
                    ? m.whaleRoiPercent
                    : m.whalePnlUsdc
                : scaleMode.value === "ROI_PERCENT"
                  ? m.botRoiPercent
                  : m.botPnlUsdc;
        const cy = m.kind === "WHALE_ONLY" ? rightYMapper(yVal) : leftYMapper(yVal);
        return {
            marker: m,
            cx: xMapper(m.timestamp),
            cy,
        };
    });
});

watch(
    visibleMarkers,
    (list) => {
        if (list.length === 0) {
            pinnedMarkerKey.value = null;
            return;
        }
        if (!list.some((item) => item.marker.key === pinnedMarkerKey.value)) {
            pinnedMarkerKey.value = list[list.length - 1]?.marker.key ?? null;
        }
    },
    { immediate: true }
);

const inspectedMarker = computed<PerformanceHighlightMarker | null>(() => {
    if (hoveredMarker.value) return hoveredMarker.value;
    if (!pinnedMarkerKey.value) return null;
    return (
        visibleMarkers.value.find((item) => item.marker.key === pinnedMarkerKey.value)?.marker ??
        null
    );
});

const inspectedChoice = computed(() =>
    inspectedMarker.value ? resolveMarketChoice(inspectedMarker.value) : null
);

const latestSeries = computed<PerformanceSeriesPoint | null>(() => {
    const list = series.value;
    return list.length > 0 ? (list[list.length - 1] ?? null) : null;
});
</script>

<template>
  <section
    class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4 transition-colors"
  >
    <!-- En-tête -->
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <AppIcon name="trending-up" :size="16" class="text-emerald-500" />
          <span>1. Progression Comparée : Bot Lotso vs Baleines</span>
        </h3>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Trajectoires lissées sans bruit de rejets ({{ series.length }} pts · {{ visibleMarkers.length }} marqueurs notables)
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <!-- Bascule PnL ($) / ROI (%) -->
        <div
          class="inline-flex items-center p-1 rounded-xl border bg-slate-100 border-slate-200 dark:bg-[#0B0E14] dark:border-slate-800 text-xs"
        >
          <button
            type="button"
            @click="metricsStore.setBotChartScaleMode('PNL_USD')"
            :class="[
              'px-2.5 py-1 rounded-lg transition cursor-pointer text-[11px] font-mono',
              scaleMode === 'PNL_USD'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white font-bold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white',
            ]"
          >
            PnL ($)
          </button>
          <button
            type="button"
            @click="metricsStore.setBotChartScaleMode('ROI_PERCENT')"
            :class="[
              'px-2.5 py-1 rounded-lg transition cursor-pointer text-[11px] font-mono',
              scaleMode === 'ROI_PERCENT'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white font-bold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white',
            ]"
          >
            ROI (%)
          </button>
        </div>

        <!-- Toggles courbes & marqueurs -->
        <div
          class="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-[#0B0E14] p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px]"
        >
          <button
            type="button"
            @click="metricsStore.toggleBotChartLine('bot')"
            :class="[
              'px-2 py-1 rounded-lg transition flex items-center gap-1.5 cursor-pointer',
              showBotLine
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'text-slate-400',
            ]"
          >
            <span class="w-2.5 h-0.5 bg-emerald-500 inline-block" />
            Bot
          </button>
          <button
            type="button"
            @click="metricsStore.toggleBotChartLine('whale')"
            :class="[
              'px-2 py-1 rounded-lg transition flex items-center gap-1.5 cursor-pointer',
              showWhaleLine
                ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400 font-semibold'
                : 'text-slate-400',
            ]"
          >
            <span class="w-2.5 h-0.5 bg-purple-500 inline-block" />
            Baleines {{ scaleMode === "PNL_USD" ? "(axe droit)" : "" }}
          </button>
          <button
            v-if="scaleMode === 'PNL_USD'"
            type="button"
            @click="metricsStore.toggleBotChartLine('capital')"
            :class="[
              'px-2 py-1 rounded-lg transition flex items-center gap-1.5 cursor-pointer',
              showCapitalLine
                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 font-semibold'
                : 'text-slate-400',
            ]"
          >
            <span class="w-2 h-2 rounded-full bg-sky-500 inline-block" />
            Capital
          </button>
          <button
            type="button"
            @click="metricsStore.toggleBotChartMarkers()"
            :class="[
              'px-2 py-1 rounded-lg transition cursor-pointer',
              showMarkers
                ? 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 shadow-xs font-semibold'
                : 'text-slate-400',
            ]"
          >
            Marqueurs ({{ visibleMarkers.length }})
          </button>
        </div>
      </div>
    </div>

    <!-- Graphe SVG -->
    <div class="overflow-x-auto pb-1 -mx-1 px-1" @mouseleave="hoveredMarker = null">
      <div class="min-w-[500px] sm:min-w-0 w-full aspect-[850/250] sm:max-h-[290px]">
        <svg
          :viewBox="`0 0 ${geom.width} ${geom.height}`"
          class="w-full h-full overflow-visible font-mono select-none"
        >
          <g class="text-slate-200 dark:text-slate-800">
            <line
              v-for="tick in leftTicks"
              :key="`g-${tick.val}`"
              :x1="geom.padding.left"
              :y1="tick.y"
              :x2="geom.width - geom.padding.right"
              :y2="tick.y"
              stroke="currentColor"
              stroke-width="1"
              stroke-dasharray="3,3"
            />
          </g>

          <line
            v-if="zeroY !== null"
            :x1="geom.padding.left"
            :y1="zeroY"
            :x2="geom.width - geom.padding.right"
            :y2="zeroY"
            stroke="#64748b"
            stroke-width="1"
            stroke-dasharray="4,4"
            opacity="0.7"
          />

          <g class="text-[10px] fill-slate-500 dark:fill-slate-400">
            <text
              v-for="tick in leftTicks"
              :key="`l-${tick.val}`"
              :x="geom.padding.left - 8"
              :y="tick.y + 3"
              text-anchor="end"
            >
              {{
                scaleMode === "ROI_PERCENT"
                  ? formatCompactAxisPercent(tick.val)
                  : formatCompactAxisUsd(tick.val)
              }}
            </text>
          </g>

          <g v-if="rightTicks.length > 0" class="text-[10px] fill-purple-500 dark:fill-purple-400">
            <text
              v-for="tick in rightTicks"
              :key="`r-${tick.val}`"
              :x="geom.width - geom.padding.right + 8"
              :y="tick.y + 3"
              text-anchor="start"
            >
              {{ formatCompactAxisUsd(tick.val) }}
            </text>
          </g>

          <g class="text-[10px] fill-slate-500 text-center">
            <text
              v-for="tick in xTicks"
              :key="`x-${tick.time}`"
              :x="tick.x"
              :y="geom.height - geom.padding.bottom + 18"
              text-anchor="middle"
            >
              {{ tick.label }}
            </text>
          </g>

          <path
            v-if="scaleMode === 'PNL_USD' && showCapitalLine && capitalPath"
            :d="capitalPath"
            fill="none"
            stroke="#38bdf8"
            stroke-width="2"
            opacity="0.85"
          />
          <path
            v-if="showWhaleLine && whalePath"
            :d="whalePath"
            fill="none"
            stroke="#a855f7"
            stroke-width="2"
          />
          <path
            v-if="showBotLine && botPath"
            :d="botPath"
            fill="none"
            stroke="#10b981"
            stroke-width="2.5"
          />

          <g>
            <g
              v-for="item in visibleMarkers"
              :key="item.marker.key"
              tabindex="0"
              role="button"
              :aria-label="`${item.marker.targetAlias || ''} ${item.marker.marketQuestion || ''}`"
              class="cursor-pointer focus:outline-none"
              @click="pinnedMarkerKey = item.marker.key"
              @focus="pinnedMarkerKey = item.marker.key"
              @mouseenter="hoveredMarker = item.marker"
            >
              <circle :cx="item.cx" :cy="item.cy" r="14" fill="transparent" />
              <circle
                v-if="inspectedMarker?.key === item.marker.key"
                :cx="item.cx"
                :cy="item.cy"
                r="8"
                fill="none"
                stroke="#ffffff"
                stroke-width="1.5"
                opacity="0.85"
                pointer-events="none"
              />
              <circle
                :cx="item.cx"
                :cy="item.cy"
                :r="inspectedMarker?.key === item.marker.key ? 5.5 : 4"
                :class="[
                  'pointer-events-none stroke-slate-900 stroke-2',
                  item.marker.kind === 'WHALE_ONLY'
                    ? 'fill-purple-400'
                    : item.marker.side === 'SELL'
                      ? 'fill-rose-400'
                      : 'fill-emerald-400',
                ]"
              />
            </g>
          </g>
        </svg>
      </div>
    </div>

    <!-- Inspecteur ancré du marqueur sélectionné -->
    <div
      v-if="inspectedMarker"
      class="bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs flex flex-wrap items-center justify-between gap-2"
    >
      <div class="flex flex-wrap items-center gap-2 min-w-0">
        <AppBadge :variant="inspectedMarker.kind === 'WHALE_ONLY' ? 'info' : 'success'" size="xs">
          {{ inspectedMarker.kind === "WHALE_ONLY" ? "Baleine seule" : "Répliqué Bot" }}
        </AppBadge>
        <AppBadge
          v-if="inspectedMarker.side"
          :variant="inspectedMarker.side === 'BUY' ? 'success' : 'danger'"
          size="xs"
        >
          {{ inspectedMarker.side === "BUY" ? "Achat" : "Vente" }}
        </AppBadge>
        <span v-if="inspectedMarker.targetAlias" class="font-mono font-bold text-blue-500">
          {{ inspectedMarker.targetAlias }}
        </span>
        <span class="font-mono text-slate-400">
          {{ formatTooltipDate(inspectedMarker.timestamp, period) }}
        </span>
        <span v-if="inspectedChoice" class="text-slate-700 dark:text-slate-300 truncate max-w-md">
          · {{ inspectedChoice.displayTitle }}
        </span>
        <MarketChoiceBadge
          v-if="inspectedMarker"
          :item="inspectedMarker"
          size="xs"
          rounded="md"
          max-width-class="max-w-[160px]"
        />
      </div>

      <div class="font-mono text-[11px] flex flex-wrap items-center gap-3">
        <span v-if="inspectedMarker.whaleSizeUsdc">
          Baleine : <strong class="text-purple-500">{{ formatCurrency(inspectedMarker.whaleSizeUsdc) }}</strong>
        </span>
        <span v-if="inspectedMarker.costUsdc">
          Bot : <strong class="text-emerald-500">{{ formatCurrency(inspectedMarker.costUsdc) }}</strong>
        </span>
      </div>
    </div>

    <!-- Synthèse Bot vs Baleines -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800/60 text-xs">
      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">PnL Bot ({{ period }})</span>
        <span
          class="text-sm font-bold font-mono"
          :class="(latestSeries?.botPnlUsdc ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'"
        >
          {{ formatSignedCurrency(latestSeries?.botPnlUsdc ?? 0) }}
          <span class="text-[11px] font-normal text-slate-400">
            ({{ formatSignedPercent(latestSeries?.botRoiPercent ?? 0) }})
          </span>
        </span>
      </div>

      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">Capital Portefeuille</span>
        <span class="text-sm font-bold font-mono text-sky-500">
          {{ formatCurrency(totalPortfolioValueUsdc) }}
        </span>
      </div>

      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">Baleines suivies ({{ period }})</span>
        <span class="text-sm font-bold font-mono text-purple-500">
          {{ formatSignedCurrency(latestSeries?.whalePnlUsdc ?? 0) }}
          <span class="text-[11px] font-normal text-slate-400">
            ({{ formatSignedPercent(latestSeries?.whaleRoiPercent ?? 0) }})
          </span>
        </span>
      </div>
    </div>
  </section>
</template>
