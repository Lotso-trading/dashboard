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
    computeTightNumericRange,
    createChartGeometry,
    formatCompactAxisPercent,
    formatCompactAxisUsd,
    mapXCoord,
    mapYCoord,
} from "../utils/svg-chart.ts";
import AppBadge from "./ui/AppBadge.vue";
import MarketChoiceBadge from "./ui/MarketChoiceBadge.vue";

const metricsStore = useMetricsStore();
const { initialCapitalUsdc, totalPortfolioValueUsdc } = usePortfolioMetrics();

const scaleMode = computed(() => metricsStore.botChartFilter.scaleMode);
const showBotLine = computed(() => metricsStore.botChartFilter.showBotLine);
const showWhaleLine = computed(() => metricsStore.botChartFilter.showWhaleLine);
const showCapitalLine = computed(() => metricsStore.botChartFilter.showCapitalLine);
const showMarkers = computed(() => metricsStore.botChartFilter.showMarkers);

const hoveredMarker = ref<PerformanceHighlightMarker | null>(null);
const pinnedMarkerKey = ref<string | null>(null);
const hoveredIndex = ref<number | null>(null);
const chartWrapperRef = ref<HTMLElement | null>(null);

const geom = createChartGeometry(1100, 340, { top: 24, right: 64, bottom: 34, left: 64 });

const dashboard = computed(() => metricsStore.performanceDashboard);
const series = computed<readonly PerformanceSeriesPoint[]>(() => dashboard.value?.series ?? []);
const timeRange = computed(
    () => dashboard.value?.timeRange ?? { min: Date.now() - 3600_000, max: Date.now() }
);
const period = computed<PerformanceWindow>(() => metricsStore.dashboardFilter.period);
const isAllTargets = computed(() => metricsStore.dashboardFilter.targetAddress === "ALL");

function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

const hasBotVolume = computed(() => series.value.some((p) => p.botCumulativeInvestedUsdc > 0));
const officialSeries = computed(() => metricsStore.officialWhalePnl?.series ?? []);
const hasOfficialWhaleData = computed(() => officialSeries.value.length > 0);

/**
 * Retourne le point officiel Polymarket le plus récent à ou avant `ts`
 * (ou le premier disponible si `ts` précède la série).
 */
function findOfficialPointAt(ts: number) {
    const pts = officialSeries.value;
    if (pts.length === 0) return null;
    let best = pts[0] ?? null;
    for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        if (!pt) continue;
        if (pt.timestamp <= ts) {
            best = pt;
        } else {
            break;
        }
    }
    return best;
}

function effectiveWhaleRoi(p: PerformanceSeriesPoint): number {
    if (hasOfficialWhaleData.value) {
        return findOfficialPointAt(p.timestamp)?.roiPercent ?? p.whaleRoiPercent;
    }
    return p.whaleRoiPercent;
}

function effectiveWhalePnl(p: PerformanceSeriesPoint): number {
    if (hasOfficialWhaleData.value) {
        return findOfficialPointAt(p.timestamp)?.totalPnlUsdc ?? p.whalePnlUsdc;
    }
    return p.whalePnlUsdc;
}

const hasWhalePnlData = computed(
    () =>
        hasOfficialWhaleData.value ||
        series.value.some((p) => p.whalePnlUsdc !== 0 || p.whaleRoiPercent !== 0)
);

/**
 * Projection du rendement observé ou officiel des baleines (ROI sur volume) sur
 * le même capital initial et le même volume misé que le bot, pour une comparaison
 * lisible sur un axe unique en dollars.
 */
function whaleEquivCapital(p: PerformanceSeriesPoint): number {
    const roi = effectiveWhaleRoi(p);
    return Math.max(
        0,
        round2(initialCapitalUsdc.value + p.botCumulativeInvestedUsdc * (roi / 100))
    );
}

const chartTitle = computed(() => {
    if (scaleMode.value === "CAPITAL_USD") return "Évolution du capital";
    if (scaleMode.value === "ROI_PERCENT") return "Rendement comparé (ROI % sur volume)";
    return "PnL cumulé ($)";
});

const chartSubtitle = computed(() => {
    if (scaleMode.value === "CAPITAL_USD") {
        if (!hasBotVolume.value) {
            return "Aucun trade copié sur cette sélection — passez en ROI (%) pour suivre la performance des baleines.";
        }
        if (!hasWhalePnlData.value) {
            return "Mon capital réel affiché — 0 $ de gain/perte baleine résolu ou valorisé pour le moment.";
        }
        return `Mon capital réel vs capital équivalent des baleines (même départ ${formatCurrency(initialCapitalUsdc.value, 0)}, même volume misé).`;
    }
    if (scaleMode.value === "ROI_PERCENT") {
        return "Comparaison directe du rendement net en % du volume engagé sur la période.";
    }
    return "Gains et pertes cumulés en dollars (axe droit pour les montants réels des baleines).";
});

const leftRange = computed(() => {
    if (scaleMode.value === "CAPITAL_USD") {
        const vals: number[] = [initialCapitalUsdc.value];
        for (const p of series.value) {
            if (showBotLine.value) vals.push(p.portfolioValueUsdc);
            if (showWhaleLine.value && hasBotVolume.value) vals.push(whaleEquivCapital(p));
        }
        return computeTightNumericRange(vals, 10, true);
    }

    const vals: number[] = [0];
    for (const p of series.value) {
        if (scaleMode.value === "ROI_PERCENT") {
            if (showBotLine.value) vals.push(p.botRoiPercent);
            if (showWhaleLine.value) vals.push(effectiveWhaleRoi(p));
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
        vals.push(effectiveWhalePnl(p));
    }
    return computeNumericRange(vals, 25);
});

const xMapper = (ts: number): number => mapXCoord(ts, timeRange.value, geom);
const leftYMapper = (val: number): number => mapYCoord(val, leftRange.value, geom);
const rightYMapper = (val: number): number =>
    scaleMode.value === "PNL_USD" ? mapYCoord(val, rightWhaleRange.value, geom) : leftYMapper(val);

function botYValue(p: PerformanceSeriesPoint): number {
    if (scaleMode.value === "CAPITAL_USD") return p.portfolioValueUsdc;
    if (scaleMode.value === "ROI_PERCENT") return p.botRoiPercent;
    return p.botPnlUsdc;
}

function whaleYValue(p: PerformanceSeriesPoint): number {
    if (scaleMode.value === "CAPITAL_USD") return whaleEquivCapital(p);
    if (scaleMode.value === "ROI_PERCENT") return effectiveWhaleRoi(p);
    return effectiveWhalePnl(p);
}

const botPath = computed(() =>
    buildSvgLinePath(series.value, (p) => p.timestamp, botYValue, xMapper, leftYMapper)
);

const botAreaPath = computed(() => {
    const pts = series.value;
    if (pts.length < 2 || !botPath.value) return "";
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (!first || !last) return "";
    const bottomY = (geom.padding.top + geom.plotHeight).toFixed(1);
    return `${botPath.value} L ${xMapper(last.timestamp).toFixed(1)} ${bottomY} L ${xMapper(first.timestamp).toFixed(1)} ${bottomY} Z`;
});

const whalePath = computed(() => {
    if (scaleMode.value === "CAPITAL_USD" && (!hasBotVolume.value || !hasWhalePnlData.value)) {
        return "";
    }
    return buildSvgLinePath(
        series.value,
        (p) => p.timestamp,
        whaleYValue,
        xMapper,
        scaleMode.value === "PNL_USD" ? rightYMapper : leftYMapper
    );
});

const capitalOverlayPath = computed(() =>
    buildSvgLinePath(
        series.value,
        (p) => p.timestamp,
        (p) => p.portfolioValueUsdc,
        xMapper,
        leftYMapper
    )
);

const leftTicks = computed(() =>
    buildEvenNumericTicks(leftRange.value, 5).map((val) => ({ val, y: leftYMapper(val) }))
);

const rightTicks = computed(() => {
    if (scaleMode.value !== "PNL_USD" || !showWhaleLine.value) return [];
    return buildEvenNumericTicks(rightWhaleRange.value, 5).map((val) => ({
        val,
        y: rightYMapper(val),
    }));
});

const xTicks = computed(() => buildTimeAxisTicks(timeRange.value, period.value, geom, 5));

const referenceLine = computed<{ y: number; label: string } | null>(() => {
    if (scaleMode.value === "CAPITAL_USD") {
        const start = initialCapitalUsdc.value;
        if (start < leftRange.value.min || start > leftRange.value.max) return null;
        return { y: leftYMapper(start), label: `Départ ${formatCurrency(start, 0)}` };
    }
    if (0 < leftRange.value.min || 0 > leftRange.value.max) return null;
    return { y: leftYMapper(0), label: "" };
});

function formatLeftAxisTick(val: number): string {
    if (scaleMode.value === "ROI_PERCENT") return formatCompactAxisPercent(val);
    if (scaleMode.value === "CAPITAL_USD") return formatCompactAxisUsd(val, false);
    return formatCompactAxisUsd(val, true);
}

const visibleMarkers = computed(() => {
    if (!showMarkers.value) return [];
    const list = (dashboard.value?.markers ?? []).filter(
        (m) => m.kind === "REPLICATED" || m.kind === "WHALE_ONLY"
    );
    return list.map((m) => {
        let cy: number;
        if (scaleMode.value === "CAPITAL_USD") {
            const nearest = findNearestPoint(m.timestamp);
            const val =
                m.kind === "WHALE_ONLY"
                    ? nearest
                        ? whaleEquivCapital(nearest)
                        : initialCapitalUsdc.value
                    : nearest
                      ? nearest.portfolioValueUsdc
                      : Math.max(0, initialCapitalUsdc.value + m.botPnlUsdc);
            cy = leftYMapper(val);
        } else {
            const yVal =
                m.kind === "WHALE_ONLY"
                    ? scaleMode.value === "ROI_PERCENT"
                        ? m.whaleRoiPercent
                        : m.whalePnlUsdc
                    : scaleMode.value === "ROI_PERCENT"
                      ? m.botRoiPercent
                      : m.botPnlUsdc;
            cy = m.kind === "WHALE_ONLY" ? rightYMapper(yVal) : leftYMapper(yVal);
        }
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

function findNearestPoint(targetTs: number): PerformanceSeriesPoint | null {
    const pts = series.value;
    if (pts.length === 0) return null;
    let bestIdx = 0;
    let bestDist = Math.abs((pts[0]?.timestamp ?? 0) - targetTs);
    for (let i = 1; i < pts.length; i++) {
        const pt = pts[i];
        if (!pt) continue;
        const dist = Math.abs(pt.timestamp - targetTs);
        if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
        }
    }
    return pts[bestIdx] ?? null;
}

function handleChartPointerMove(event: PointerEvent): void {
    const wrapper = chartWrapperRef.value;
    const pts = series.value;
    if (!wrapper || pts.length === 0) return;

    const svgEl = wrapper.querySelector("svg");
    if (!svgEl) return;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;

    const svgX = ((event.clientX - rect.left) / rect.width) * geom.width;
    const clampedX = Math.max(geom.padding.left, Math.min(geom.width - geom.padding.right, svgX));
    const ratio = (clampedX - geom.padding.left) / Math.max(1, geom.plotWidth);
    const targetTs = timeRange.value.min + ratio * (timeRange.value.max - timeRange.value.min);

    let bestIdx = 0;
    let bestDist = Math.abs((pts[0]?.timestamp ?? 0) - targetTs);
    for (let i = 1; i < pts.length; i++) {
        const pt = pts[i];
        if (!pt) continue;
        const dist = Math.abs(pt.timestamp - targetTs);
        if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
        }
    }
    hoveredIndex.value = bestIdx;
}

function handleChartPointerLeave(): void {
    hoveredIndex.value = null;
    hoveredMarker.value = null;
}

const hoveredPoint = computed<PerformanceSeriesPoint | null>(() => {
    if (hoveredIndex.value === null) return null;
    return series.value[hoveredIndex.value] ?? null;
});

const hoverCoords = computed(() => {
    const pt = hoveredPoint.value;
    if (!pt) return null;
    const x = xMapper(pt.timestamp);
    const botY = leftYMapper(botYValue(pt));
    const whaleY =
        scaleMode.value === "PNL_USD"
            ? rightYMapper(whaleYValue(pt))
            : leftYMapper(whaleYValue(pt));
    const ratio = (x - geom.padding.left) / Math.max(1, geom.plotWidth);
    const flipLeft = ratio > 0.58;
    const leftPct = Math.max(2, Math.min(98, (x / geom.width) * 100));
    return { x, botY, whaleY, flipLeft, leftPct };
});

const hoveredWhaleEquiv = computed(() =>
    hoveredPoint.value ? whaleEquivCapital(hoveredPoint.value) : 0
);

const latestSeries = computed<PerformanceSeriesPoint | null>(() => {
    const list = series.value;
    return list.length > 0 ? (list[list.length - 1] ?? null) : null;
});

const displayedBotCapital = computed(() =>
    isAllTargets.value
        ? totalPortfolioValueUsdc.value
        : (latestSeries.value?.portfolioValueUsdc ?? initialCapitalUsdc.value)
);

const botCapitalDelta = computed(() =>
    round2(displayedBotCapital.value - initialCapitalUsdc.value)
);

const botCapitalDeltaPercent = computed(() => {
    if (initialCapitalUsdc.value <= 0.01) return 0;
    return round2((botCapitalDelta.value / initialCapitalUsdc.value) * 100);
});

const latestWhaleEquivCapital = computed(() =>
    latestSeries.value ? whaleEquivCapital(latestSeries.value) : initialCapitalUsdc.value
);

const capitalGapUsdc = computed(() =>
    round2(displayedBotCapital.value - latestWhaleEquivCapital.value)
);

const roiGapPts = computed(() =>
    round2(
        (latestSeries.value?.botRoiPercent ?? 0) -
            (latestSeries.value ? effectiveWhaleRoi(latestSeries.value) : 0)
    )
);

const latestWhaleRoi = computed(() =>
    latestSeries.value ? effectiveWhaleRoi(latestSeries.value) : 0
);

const latestWhalePnl = computed(() =>
    latestSeries.value ? effectiveWhalePnl(latestSeries.value) : 0
);

const latestWhaleVolume = computed(() => {
    if (hasOfficialWhaleData.value) {
        const pts = officialSeries.value;
        return (
            pts[pts.length - 1]?.volumeUsdc ?? latestSeries.value?.whaleCumulativeInvestedUsdc ?? 0
        );
    }
    return latestSeries.value?.whaleCumulativeInvestedUsdc ?? 0;
});
</script>

<template>
  <section
    class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4 transition-colors"
  >
    <!-- En-tête minimaliste -->
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div class="min-w-0">
        <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
          <span>{{ chartTitle }}</span>
          <AppBadge v-if="hasOfficialWhaleData" variant="info" size="xs">
            Source : Polymarket officiel
          </AppBadge>
        </h3>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {{ chartSubtitle }}
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <!-- Sélecteur de vue -->
        <div
          class="inline-flex items-center p-1 rounded-xl border bg-slate-100 border-slate-200 dark:bg-[#0B0E14] dark:border-slate-800 text-[11px] font-mono"
        >
          <button
            type="button"
            @click="metricsStore.setBotChartScaleMode('CAPITAL_USD')"
            :class="[
              'px-2.5 py-1 rounded-lg transition cursor-pointer',
              scaleMode === 'CAPITAL_USD'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white font-bold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white',
            ]"
          >
            Capital ($)
          </button>
          <button
            type="button"
            @click="metricsStore.setBotChartScaleMode('ROI_PERCENT')"
            :class="[
              'px-2.5 py-1 rounded-lg transition cursor-pointer',
              scaleMode === 'ROI_PERCENT'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white font-bold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white',
            ]"
          >
            ROI (%)
          </button>
          <button
            type="button"
            @click="metricsStore.setBotChartScaleMode('PNL_USD')"
            :class="[
              'px-2.5 py-1 rounded-lg transition cursor-pointer',
              scaleMode === 'PNL_USD'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white font-bold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white',
            ]"
          >
            PnL ($)
          </button>
        </div>

        <!-- Légende interactive des courbes -->
        <div
          class="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-[#0B0E14] p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px]"
        >
          <button
            type="button"
            @click="metricsStore.toggleBotChartLine('bot')"
            :class="[
              'px-2.5 py-1 rounded-lg transition flex items-center gap-1.5 cursor-pointer',
              showBotLine
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold'
                : 'text-slate-400',
            ]"
          >
            <span class="w-3 h-0.5 bg-emerald-500 rounded-full inline-block" />
            <span>{{ scaleMode === "CAPITAL_USD" ? "Mon capital" : "Moi" }}</span>
          </button>
          <button
            type="button"
            @click="metricsStore.toggleBotChartLine('whale')"
            :class="[
              'px-2.5 py-1 rounded-lg transition flex items-center gap-1.5 cursor-pointer',
              showWhaleLine
                ? 'bg-purple-500/15 text-purple-700 dark:text-purple-400 font-semibold'
                : 'text-slate-400',
            ]"
          >
            <span class="w-3 h-0.5 bg-purple-500 rounded-full inline-block" />
            <span>
              {{ scaleMode === "PNL_USD" ? "Baleines (axe droit)" : "Baleines" }}
            </span>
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
            <span>Capital</span>
          </button>
          <button
            type="button"
            @click="metricsStore.toggleBotChartMarkers()"
            :class="[
              'px-2 py-1 rounded-lg transition cursor-pointer',
              showMarkers
                ? 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 shadow-xs font-semibold'
                : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300',
            ]"
          >
            Points
          </button>
        </div>
      </div>
    </div>

    <!-- Graphe SVG principal avec réticule interactif -->
    <div
      ref="chartWrapperRef"
      class="relative overflow-x-auto pb-1 -mx-1 px-1"
      @pointermove="handleChartPointerMove"
      @pointerleave="handleChartPointerLeave"
    >
      <div class="min-w-[520px] sm:min-w-0 w-full aspect-[1100/340] max-h-[420px]">
        <svg
          :viewBox="`0 0 ${geom.width} ${geom.height}`"
          class="w-full h-full overflow-visible font-mono select-none"
        >
          <defs>
            <linearGradient id="cockpit-bot-area-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#10b981" stop-opacity="0.18" />
              <stop offset="100%" stop-color="#10b981" stop-opacity="0" />
            </linearGradient>
          </defs>

          <!-- Grille horizontale -->
          <g class="text-slate-200 dark:text-slate-800/80">
            <line
              v-for="tick in leftTicks"
              :key="`g-${tick.val}`"
              :x1="geom.padding.left"
              :y1="tick.y"
              :x2="geom.width - geom.padding.right"
              :y2="tick.y"
              stroke="currentColor"
              stroke-width="1"
              stroke-dasharray="3,4"
            />
          </g>

          <!-- Ligne de référence (capital initial ou 0) -->
          <g v-if="referenceLine !== null">
            <line
              :x1="geom.padding.left"
              :y1="referenceLine.y"
              :x2="geom.width - geom.padding.right"
              :y2="referenceLine.y"
              stroke="#64748b"
              stroke-width="1"
              stroke-dasharray="5,5"
              opacity="0.7"
            />
            <text
              v-if="referenceLine.label"
              :x="geom.width - geom.padding.right - 6"
              :y="referenceLine.y - 6"
              text-anchor="end"
              class="text-[10px] fill-slate-500 dark:fill-slate-400"
            >
              {{ referenceLine.label }}
            </text>
          </g>

          <!-- Axe Y gauche -->
          <g class="text-[11px] fill-slate-500 dark:fill-slate-400">
            <text
              v-for="tick in leftTicks"
              :key="`l-${tick.val}`"
              :x="geom.padding.left - 10"
              :y="tick.y + 4"
              text-anchor="end"
            >
              {{ formatLeftAxisTick(tick.val) }}
            </text>
          </g>

          <!-- Axe Y droit (uniquement en mode PnL $) -->
          <g v-if="rightTicks.length > 0" class="text-[11px] fill-purple-500 dark:fill-purple-400">
            <text
              v-for="tick in rightTicks"
              :key="`r-${tick.val}`"
              :x="geom.width - geom.padding.right + 10"
              :y="tick.y + 4"
              text-anchor="start"
            >
              {{ formatCompactAxisUsd(tick.val) }}
            </text>
          </g>

          <!-- Axe X temporel -->
          <g class="text-[11px] fill-slate-500 dark:fill-slate-400">
            <text
              v-for="tick in xTicks"
              :key="`x-${tick.time}`"
              :x="tick.x"
              :y="geom.height - geom.padding.bottom + 20"
              text-anchor="middle"
            >
              {{ tick.label }}
            </text>
          </g>

          <!-- Aire douce sous la courbe principale -->
          <path
            v-if="scaleMode === 'CAPITAL_USD' && showBotLine && botAreaPath"
            :d="botAreaPath"
            fill="url(#cockpit-bot-area-grad)"
            pointer-events="none"
          />

          <!-- Overlay capital en mode PnL ($) -->
          <path
            v-if="scaleMode === 'PNL_USD' && showCapitalLine && capitalOverlayPath"
            :d="capitalOverlayPath"
            fill="none"
            stroke="#38bdf8"
            stroke-width="2"
            opacity="0.85"
          />

          <!-- Courbe Baleines -->
          <path
            v-if="showWhaleLine && whalePath"
            :d="whalePath"
            fill="none"
            stroke="#a855f7"
            stroke-width="2.25"
            stroke-linecap="round"
            stroke-linejoin="round"
            opacity="0.92"
          />

          <!-- Courbe Bot / Mon capital -->
          <path
            v-if="showBotLine && botPath"
            :d="botPath"
            fill="none"
            stroke="#10b981"
            stroke-width="2.75"
            stroke-linecap="round"
            stroke-linejoin="round"
          />

          <!-- Réticule au survol -->
          <g v-if="hoverCoords && hoveredPoint" pointer-events="none">
            <line
              :x1="hoverCoords.x"
              :y1="geom.padding.top"
              :x2="hoverCoords.x"
              :y2="geom.height - geom.padding.bottom"
              stroke="#94a3b8"
              stroke-width="1"
              stroke-dasharray="3,3"
              opacity="0.8"
            />
            <circle
              v-if="showWhaleLine && whalePath"
              :cx="hoverCoords.x"
              :cy="hoverCoords.whaleY"
              r="5"
              class="fill-purple-500 stroke-white dark:stroke-[#121721] stroke-2"
            />
            <circle
              v-if="showBotLine && botPath"
              :cx="hoverCoords.x"
              :cy="hoverCoords.botY"
              r="5.5"
              class="fill-emerald-500 stroke-white dark:stroke-[#121721] stroke-2"
            />
          </g>

          <!-- Marqueurs optionnels (masqués par défaut) -->
          <g v-if="showMarkers">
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
              @mouseleave="hoveredMarker = null"
            >
              <circle :cx="item.cx" :cy="item.cy" r="12" fill="transparent" />
              <circle
                v-if="inspectedMarker?.key === item.marker.key"
                :cx="item.cx"
                :cy="item.cy"
                r="7.5"
                fill="none"
                stroke="#ffffff"
                stroke-width="1.5"
                opacity="0.85"
                pointer-events="none"
              />
              <circle
                :cx="item.cx"
                :cy="item.cy"
                :r="inspectedMarker?.key === item.marker.key ? 5 : 3.5"
                :class="[
                  'pointer-events-none stroke-slate-900 stroke-[1.5]',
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

      <!-- Infobulle flottante au survol (desktop) -->
      <div
        v-if="hoveredPoint && hoverCoords && !hoveredMarker"
        class="hidden sm:block pointer-events-none absolute top-3 z-20 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0B0E14]/95 backdrop-blur px-3 py-2.5 shadow-lg text-xs font-mono space-y-1.5"
        :style="{
          left: hoverCoords.flipLeft ? `calc(${hoverCoords.leftPct}% - 15.75rem)` : `calc(${hoverCoords.leftPct}% + 0.75rem)`,
        }"
      >
        <div class="text-[10px] text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-1">
          {{ formatTooltipDate(hoveredPoint.timestamp, period) }}
        </div>

        <div class="flex items-center justify-between gap-2">
          <span class="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span class="w-2 h-2 rounded-full bg-emerald-500" />
            <span>{{ scaleMode === "CAPITAL_USD" ? "Mon capital" : "Moi" }}</span>
          </span>
          <span class="font-bold text-emerald-600 dark:text-emerald-400">
            <template v-if="scaleMode === 'CAPITAL_USD'">
              {{ formatCurrency(hoveredPoint.portfolioValueUsdc) }}
            </template>
            <template v-else-if="scaleMode === 'ROI_PERCENT'">
              {{ formatSignedPercent(hoveredPoint.botRoiPercent) }}
            </template>
            <template v-else>
              {{ formatSignedCurrency(hoveredPoint.botPnlUsdc) }}
            </template>
          </span>
        </div>

        <div
          v-if="scaleMode !== 'CAPITAL_USD' || hasBotVolume"
          class="flex items-center justify-between gap-2"
        >
          <span class="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span class="w-2 h-2 rounded-full bg-purple-500" />
            <span>Baleines</span>
          </span>
          <span class="font-bold text-purple-600 dark:text-purple-400">
            <template v-if="scaleMode === 'CAPITAL_USD'">
              {{ formatCurrency(hoveredWhaleEquiv) }}
            </template>
            <template v-else-if="scaleMode === 'ROI_PERCENT'">
              {{ formatSignedPercent(effectiveWhaleRoi(hoveredPoint)) }}
            </template>
            <template v-else>
              {{ formatSignedCurrency(effectiveWhalePnl(hoveredPoint)) }}
            </template>
          </span>
        </div>

        <div
          v-if="scaleMode === 'CAPITAL_USD' && hasBotVolume"
          class="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px]"
        >
          <span class="text-slate-400">Écart</span>
          <span
            class="font-semibold"
            :class="hoveredPoint.portfolioValueUsdc - hoveredWhaleEquiv >= 0 ? 'text-emerald-500' : 'text-rose-500'"
          >
            {{ formatSignedCurrency(hoveredPoint.portfolioValueUsdc - hoveredWhaleEquiv) }}
          </span>
        </div>

        <div class="flex items-center justify-between gap-2 text-[10px] text-slate-400">
          <span>{{ hasOfficialWhaleData ? "PnL officiel baleines" : "PnL réel baleines" }}</span>
          <span>
            {{ formatSignedCurrency(effectiveWhalePnl(hoveredPoint)) }} ({{ formatSignedPercent(effectiveWhaleRoi(hoveredPoint)) }})
          </span>
        </div>
      </div>
    </div>

    <!-- Lecture instantanée mobile au toucher -->
    <div
      v-if="hoveredPoint && !hoveredMarker"
      class="sm:hidden bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2"
    >
      <span class="text-slate-400">{{ formatTooltipDate(hoveredPoint.timestamp, period) }}</span>
      <span class="text-emerald-500 font-bold">
        Moi {{ scaleMode === "CAPITAL_USD" ? formatCurrency(hoveredPoint.portfolioValueUsdc) : scaleMode === "ROI_PERCENT" ? formatSignedPercent(hoveredPoint.botRoiPercent) : formatSignedCurrency(hoveredPoint.botPnlUsdc) }}
      </span>
      <span v-if="scaleMode !== 'CAPITAL_USD' || hasBotVolume" class="text-purple-500 font-bold">
        Baleines {{ scaleMode === "CAPITAL_USD" ? formatCurrency(hoveredWhaleEquiv) : scaleMode === "ROI_PERCENT" ? formatSignedPercent(effectiveWhaleRoi(hoveredPoint)) : formatSignedCurrency(effectiveWhalePnl(hoveredPoint)) }}
      </span>
    </div>

    <!-- Inspecteur de marqueur (affiché uniquement quand les points sont activés) -->
    <div
      v-if="showMarkers && inspectedMarker"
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

    <!-- Synthèse claire 3 cartes -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800/60 text-xs">
      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 px-3.5 py-3 rounded-xl border border-slate-200/80 dark:border-slate-800/60 space-y-0.5">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">
          {{ scaleMode === "CAPITAL_USD" ? "Mon capital" : scaleMode === "ROI_PERCENT" ? "Mon ROI (sur volume)" : `PnL Bot (${period})` }}
        </span>
        <div class="flex flex-wrap items-baseline gap-2">
          <span
            class="text-base font-bold font-mono"
            :class="
              scaleMode === 'CAPITAL_USD'
                ? 'text-emerald-600 dark:text-emerald-400'
                : ((scaleMode === 'ROI_PERCENT' ? latestSeries?.botRoiPercent : latestSeries?.botPnlUsdc) ?? 0) >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-500'
            "
          >
            <template v-if="scaleMode === 'CAPITAL_USD'">
              {{ formatCurrency(displayedBotCapital) }}
            </template>
            <template v-else-if="scaleMode === 'ROI_PERCENT'">
              {{ formatSignedPercent(latestSeries?.botRoiPercent ?? 0) }}
            </template>
            <template v-else>
              {{ formatSignedCurrency(latestSeries?.botPnlUsdc ?? 0) }}
            </template>
          </span>
          <span class="text-[11px] font-mono text-slate-400">
            <template v-if="scaleMode === 'CAPITAL_USD'">
              {{ formatSignedCurrency(botCapitalDelta) }} ({{ formatSignedPercent(botCapitalDeltaPercent) }})
            </template>
            <template v-else-if="scaleMode === 'ROI_PERCENT'">
              Volume : {{ formatCurrency(latestSeries?.botCumulativeInvestedUsdc ?? 0, 0) }}
            </template>
            <template v-else>
              ({{ formatSignedPercent(latestSeries?.botRoiPercent ?? 0) }})
            </template>
          </span>
        </div>
      </div>

      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 px-3.5 py-3 rounded-xl border border-slate-200/80 dark:border-slate-800/60 space-y-0.5">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">
          {{ scaleMode === "CAPITAL_USD" ? "Baleines (équivalent volume égal)" : scaleMode === "ROI_PERCENT" ? "ROI Baleines (sur volume)" : `PnL Baleines (${period})` }}
        </span>
        <div class="flex flex-wrap items-baseline gap-2">
          <span class="text-base font-bold font-mono text-purple-600 dark:text-purple-400">
            <template v-if="scaleMode === 'CAPITAL_USD'">
              {{ hasBotVolume && hasWhalePnlData ? formatCurrency(latestWhaleEquivCapital) : "—" }}
            </template>
            <template v-else-if="scaleMode === 'ROI_PERCENT'">
              {{ formatSignedPercent(latestWhaleRoi) }}
            </template>
            <template v-else>
              {{ formatSignedCurrency(latestWhalePnl) }}
            </template>
          </span>
          <span class="text-[11px] font-mono text-slate-400">
            <template v-if="scaleMode === 'CAPITAL_USD'">
              <template v-if="hasWhalePnlData">
                ROI {{ formatSignedPercent(latestWhaleRoi) }} · {{ hasOfficialWhaleData ? "officiel" : "réel" }} {{ formatSignedCurrency(latestWhalePnl) }}
              </template>
              <template v-else>
                0 résolution / PnL baleine suivi
              </template>
            </template>
            <template v-else-if="scaleMode === 'ROI_PERCENT'">
              Volume : {{ formatCurrency(latestWhaleVolume, 0) }}
            </template>
            <template v-else>
              ({{ formatSignedPercent(latestWhaleRoi) }})
            </template>
          </span>
        </div>
      </div>

      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 px-3.5 py-3 rounded-xl border border-slate-200/80 dark:border-slate-800/60 space-y-0.5">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">
          {{ scaleMode === "PNL_USD" ? "Capital portefeuille" : "Écart vs baleines" }}
        </span>
        <div class="flex flex-wrap items-baseline gap-2">
          <span
            v-if="scaleMode === 'CAPITAL_USD'"
            class="text-base font-bold font-mono"
            :class="!hasBotVolume || !hasWhalePnlData ? 'text-slate-400' : capitalGapUsdc >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'"
          >
            {{ hasBotVolume && hasWhalePnlData ? formatSignedCurrency(capitalGapUsdc) : "—" }}
          </span>
          <span
            v-else-if="scaleMode === 'ROI_PERCENT'"
            class="text-base font-bold font-mono"
            :class="roiGapPts >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'"
          >
            {{ roiGapPts >= 0 ? "+" : "" }}{{ roiGapPts.toFixed(1) }} pts
          </span>
          <span v-else class="text-base font-bold font-mono text-sky-500">
            {{ formatCurrency(displayedBotCapital) }}
          </span>
          <span class="text-[11px] text-slate-400">
            <template v-if="scaleMode === 'CAPITAL_USD'">
              {{ !hasBotVolume ? "Aucun trade copié" : !hasWhalePnlData ? "En attente de données baleines" : capitalGapUsdc > 0 ? "En avance" : capitalGapUsdc < 0 ? "En retard" : "Aligné" }}
            </template>
            <template v-else-if="scaleMode === 'ROI_PERCENT'">
              {{ roiGapPts > 0 ? "Surperformance" : roiGapPts < 0 ? "Sous-performance" : "Aligné" }}
            </template>
            <template v-else>
              Base {{ formatCurrency(initialCapitalUsdc, 0) }}
            </template>
          </span>
        </div>
      </div>
    </div>

    <p v-if="scaleMode === 'CAPITAL_USD'" class="text-[11px] text-slate-400">
      Le solde total des portefeuilles baleines n'est pas exposé par Polymarket ; la courbe Baleines projette leur rendement observé (ROI sur volume) sur votre capital de départ et votre volume misé.
    </p>
  </section>
</template>
