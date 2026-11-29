<script setup lang="ts">
import type { RejectionCategory } from "@lotso-trading/shared";
import { computed, ref, watch } from "vue";
import { usePortfolioMetrics } from "../composables/use-portfolio-metrics.ts";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { useTargetsStore } from "../stores/use-targets.store.ts";
import { formatCurrency, formatSignedCurrency, formatSignedPercent } from "../utils/formatters.ts";
import {
    ALL_REJECTION_CATEGORIES,
    buildEnhancedPerformanceSeries,
    computeRejectionImpactSummary,
    type EnrichedChartPoint,
    formatTooltipDate,
    formatXTickLabel,
    type PerformanceScaleMode,
    REJECTION_CATEGORY_META,
    type TimeFilterPeriod,
} from "../utils/performance-filter.ts";
import AppBadge, { type BadgeVariant } from "./ui/AppBadge.vue";
import AppIcon from "./ui/AppIcon.vue";

const metricsStore = useMetricsStore();
const targetsStore = useTargetsStore();
const { initialCapitalUsdc: initialCapital, totalPortfolioValueUsdc } = usePortfolioMetrics();

const scaleMode = ref<PerformanceScaleMode>("PNL_USD");
const selectedPeriod = ref<TimeFilterPeriod>("ALL");
const selectedWhaleAddress = ref<string>("ALL");

const showBotPnl = ref(true);
const showCounterfactual = ref(true);
const showWhaleProgression = ref(true);
const showPortfolioCapital = ref(false);

const showReplicatedMarkers = ref(true);
const showRejectedMarkers = ref(true);
const showWhaleOnlyMarkers = ref(true);

const activeRejectionCategories = ref<RejectionCategory[]>([...ALL_REJECTION_CATEGORIES]);

const hoveredPoint = ref<EnrichedChartPoint | null>(null);
const pinnedPointKey = ref<string | null>(null);

const timeFilters: { id: TimeFilterPeriod; label: string }[] = [
    { id: "1H", label: "1H" },
    { id: "24H", label: "24H" },
    { id: "3J", label: "3J" },
    { id: "1M", label: "1M" },
    { id: "ALL", label: "ALL" },
];

const chartData = computed(() =>
    buildEnhancedPerformanceSeries({
        rawPoints: metricsStore.performanceHistory,
        period: selectedPeriod.value,
        selectedWhaleAddress: selectedWhaleAddress.value,
        activeRejectionCategories: activeRejectionCategories.value,
        initialCapital: initialCapital.value,
    })
);

const rejectionSummary = computed(() =>
    computeRejectionImpactSummary(
        metricsStore.performanceHistory,
        selectedPeriod.value,
        selectedWhaleAddress.value
    )
);

const filteredPoints = computed(() => chartData.value.points);
const timeRange = computed(() => chartData.value.timeRange);

const width = 850;
const height = 285;
const padding = { top: 26, right: 58, bottom: 38, left: 58 };
const chartWidth = width - padding.left - padding.right;
const chartHeight = height - padding.top - padding.bottom;

const leftRange = computed(() => {
    const pts = filteredPoints.value;
    const values: number[] = [0];

    for (const p of pts) {
        if (scaleMode.value === "ROI_PERCENT") {
            if (showBotPnl.value) values.push(p.botRoiPercent);
            if (showCounterfactual.value) values.push(p.counterfactualRoiPercent);
            if (showWhaleProgression.value) values.push(p.whaleRoiPercent);
        } else {
            if (showBotPnl.value) values.push(p.botPnlUsdc);
            if (showCounterfactual.value) values.push(p.counterfactualPnlUsdc);
            if (showPortfolioCapital.value) values.push(p.portfolioValueUsdc);
        }
    }

    const minRaw = Math.min(...values);
    const maxRaw = Math.max(...values);
    const span = maxRaw - minRaw;
    const defaultPad = scaleMode.value === "ROI_PERCENT" ? 10 : 10;
    const pad = span > 0 ? span * 0.14 : defaultPad;

    return {
        min: Math.floor(minRaw - pad),
        max: Math.ceil(maxRaw + pad),
    };
});

const rightWhaleRange = computed(() => {
    const pts = filteredPoints.value;
    const values: number[] = [0];
    for (const p of pts) {
        values.push(p.whalePnlUsdc);
    }
    const minRaw = Math.min(...values);
    const maxRaw = Math.max(...values);
    const span = maxRaw - minRaw;
    const pad = span > 0 ? span * 0.14 : 25;
    return {
        min: Math.floor(minRaw - pad),
        max: Math.ceil(maxRaw + pad),
    };
});

function getX(timestamp: number): number {
    const { min, max } = timeRange.value;
    if (max === min) return padding.left + chartWidth / 2;
    return padding.left + ((timestamp - min) / (max - min)) * chartWidth;
}

function getLeftY(val: number): number {
    const { min, max } = leftRange.value;
    if (max === min) return padding.top + chartHeight / 2;
    return padding.top + chartHeight - ((val - min) / (max - min)) * chartHeight;
}

function getRightY(val: number): number {
    if (scaleMode.value === "ROI_PERCENT") {
        return getLeftY(val);
    }
    const { min, max } = rightWhaleRange.value;
    if (max === min) return padding.top + chartHeight / 2;
    return padding.top + chartHeight - ((val - min) / (max - min)) * chartHeight;
}

function buildLinePath(
    pts: readonly EnrichedChartPoint[],
    valueSelector: (p: EnrichedChartPoint) => number,
    yMapper: (val: number) => number
): string {
    if (pts.length === 0) return "";
    return pts
        .map(
            (p, i) =>
                `${i === 0 ? "M" : "L"} ${getX(p.timestamp).toFixed(1)} ${yMapper(valueSelector(p)).toFixed(1)}`
        )
        .join(" ");
}

const botPnlPath = computed(() =>
    buildLinePath(
        filteredPoints.value,
        (p) => (scaleMode.value === "ROI_PERCENT" ? p.botRoiPercent : p.botPnlUsdc),
        getLeftY
    )
);

const counterfactualPath = computed(() =>
    buildLinePath(
        filteredPoints.value,
        (p) =>
            scaleMode.value === "ROI_PERCENT"
                ? p.counterfactualRoiPercent
                : p.counterfactualPnlUsdc,
        getLeftY
    )
);

const whalePath = computed(() =>
    buildLinePath(
        filteredPoints.value,
        (p) => (scaleMode.value === "ROI_PERCENT" ? p.whaleRoiPercent : p.whalePnlUsdc),
        scaleMode.value === "ROI_PERCENT" ? getLeftY : getRightY
    )
);

const portfolioCapitalPath = computed(() =>
    buildLinePath(filteredPoints.value, (p) => p.portfolioValueUsdc, getLeftY)
);

const leftTicks = computed(() => {
    const { min, max } = leftRange.value;
    const count = 4;
    const step = (max - min) / count;
    const ticks: { val: number; y: number }[] = [];
    for (let i = 0; i <= count; i++) {
        const val = Math.round(min + step * i);
        ticks.push({ val, y: getLeftY(val) });
    }
    return ticks;
});

const rightTicks = computed(() => {
    if (scaleMode.value !== "PNL_USD" || !showWhaleProgression.value) return [];
    const { min, max } = rightWhaleRange.value;
    const count = 4;
    const step = (max - min) / count;
    const ticks: { val: number; y: number }[] = [];
    for (let i = 0; i <= count; i++) {
        const val = Math.round(min + step * i);
        ticks.push({ val, y: getRightY(val) });
    }
    return ticks;
});

const xTicks = computed(() => {
    const { min, max } = timeRange.value;
    const count = 4;
    const step = (max - min) / count;
    const span = max - min;
    const ticks: { time: number; x: number; label: string }[] = [];
    for (let i = 0; i <= count; i++) {
        const time = min + step * i;
        ticks.push({
            time,
            x: getX(time),
            label: formatXTickLabel(new Date(time), selectedPeriod.value, span),
        });
    }
    return ticks;
});

const zeroY = computed<number | null>(() => {
    const { min, max } = leftRange.value;
    if (0 < min || 0 > max) return null;
    return getLeftY(0);
});

interface RenderedMarker {
    readonly key: string;
    readonly kind: "REPLICATED" | "REJECTED" | "WHALE_ONLY";
    readonly cx: number;
    readonly cy: number;
    readonly point: EnrichedChartPoint;
}

const activeRejectionSet = computed(() => new Set(activeRejectionCategories.value));

const visibleMarkers = computed<RenderedMarker[]>(() => {
    const markers: RenderedMarker[] = [];
    for (const p of filteredPoints.value) {
        if (p.eventKind === "BASELINE" || p.eventKind === "LIVE_VALUATION") continue;
        if (p.eventKind === "BOT_CLOSE" || p.eventKind === "REJECTION_OUTCOME") continue;

        const isRejected = p.eventKind === "REJECTED" || p.tradeStatus === "REJECTED";
        const isWhaleOnly = p.eventKind === "WHALE_ONLY";

        if (isRejected) {
            if (!showRejectedMarkers.value) continue;
            const cat = p.rejectionCategory ?? "OTHER";
            if (!activeRejectionSet.value.has(cat)) continue;
            const yVal =
                scaleMode.value === "ROI_PERCENT"
                    ? p.counterfactualRoiPercent
                    : p.counterfactualPnlUsdc;
            markers.push({
                key: p.key,
                kind: "REJECTED",
                cx: getX(p.timestamp),
                cy: getLeftY(yVal),
                point: p,
            });
            continue;
        }

        if (isWhaleOnly) {
            if (!showWhaleOnlyMarkers.value || p.side === undefined) continue;
            const yVal = scaleMode.value === "ROI_PERCENT" ? p.whaleRoiPercent : p.whalePnlUsdc;
            const cy = scaleMode.value === "ROI_PERCENT" ? getLeftY(yVal) : getRightY(yVal);
            markers.push({
                key: p.key,
                kind: "WHALE_ONLY",
                cx: getX(p.timestamp),
                cy,
                point: p,
            });
            continue;
        }

        if (p.side !== undefined && showReplicatedMarkers.value) {
            const yVal =
                scaleMode.value === "ROI_PERCENT"
                    ? p.botRoiPercent
                    : showPortfolioCapital.value && !showBotPnl.value
                      ? p.portfolioValueUsdc
                      : p.botPnlUsdc;
            markers.push({
                key: p.key,
                kind: "REPLICATED",
                cx: getX(p.timestamp),
                cy: getLeftY(yVal),
                point: p,
            });
        }
    }
    return markers;
});

watch(
    visibleMarkers,
    (markers) => {
        if (markers.length === 0) {
            pinnedPointKey.value = null;
            return;
        }
        const exists = markers.some((m) => m.key === pinnedPointKey.value);
        if (!exists) {
            pinnedPointKey.value = markers[markers.length - 1]?.key ?? null;
        }
    },
    { immediate: true }
);

const inspectedPoint = computed<EnrichedChartPoint | null>(() => {
    if (hoveredPoint.value) return hoveredPoint.value;
    if (!pinnedPointKey.value) return null;
    return visibleMarkers.value.find((m) => m.key === pinnedPointKey.value)?.point ?? null;
});

const latestSummaryPoint = computed<EnrichedChartPoint | null>(() => {
    const pts = filteredPoints.value;
    return pts.length > 0 ? (pts[pts.length - 1] ?? null) : null;
});

const replicatedCountInView = computed(
    () => visibleMarkers.value.filter((m) => m.kind === "REPLICATED").length
);
const whaleOnlyCountInView = computed(
    () => visibleMarkers.value.filter((m) => m.kind === "WHALE_ONLY").length
);

function toggleRejectionCategory(cat: RejectionCategory): void {
    const idx = activeRejectionCategories.value.indexOf(cat);
    if (idx >= 0) {
        activeRejectionCategories.value = activeRejectionCategories.value.filter((c) => c !== cat);
    } else {
        activeRejectionCategories.value = [...activeRejectionCategories.value, cat];
    }
}

function selectAllCategories(): void {
    activeRejectionCategories.value = [...ALL_REJECTION_CATEGORIES];
}

function pinPoint(marker: RenderedMarker): void {
    pinnedPointKey.value = marker.key;
}

function handleMarkerHover(marker: RenderedMarker): void {
    hoveredPoint.value = marker.point;
}

function handleMouseLeave(): void {
    hoveredPoint.value = null;
}

function formatAxisValue(val: number, isPercent: boolean): string {
    if (isPercent) return `${val >= 0 ? "+" : ""}${val}%`;
    const abs = Math.abs(val);
    const sign = val < 0 ? "-" : val > 0 ? "+" : "";
    if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}k`;
    return `${sign}$${abs}`;
}

function getSignalBadge(pt: EnrichedChartPoint): { label: string; variant: BadgeVariant } {
    if (pt.eventKind === "REJECTED" || pt.tradeStatus === "REJECTED") {
        const cat = pt.rejectionCategory ?? "OTHER";
        return {
            label:
                pt.botAction === "PAUSED"
                    ? "Bot en pause"
                    : `Rejeté · ${REJECTION_CATEGORY_META[cat].shortLabel}`,
            variant: "warning",
        };
    }
    if (pt.eventKind === "WHALE_ONLY") {
        return { label: "Trade Baleine", variant: "info" };
    }
    return { label: "Répliqué Lotso", variant: "success" };
}
</script>

<template>
  <section
    class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl overflow-hidden p-4 sm:p-6 relative shadow-xs transition-colors space-y-4"
  >
    <!-- En-tête Graphique -->
    <div
      class="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 pb-4 border-b border-slate-200 dark:border-slate-800/80"
    >
      <div>
        <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <AppIcon name="trending-up" :size="17" class="text-rose-500" />
          <span>Courbe de Performance Lotso vs Cibles</span>
        </h3>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Progression comparée du bot, trades réels des baleines et gains/pertes potentiels sur ordres rejetés
        </p>
      </div>

      <!-- Contrôles principaux -->
      <div class="flex flex-wrap items-center gap-2">
        <!-- Bascule PnL ($) vs ROI (%) -->
        <div
          class="inline-flex items-center p-1 rounded-xl border bg-slate-100 border-slate-200 dark:bg-[#0B0E14] dark:border-slate-800 text-xs"
        >
          <button
            type="button"
            @click="scaleMode = 'PNL_USD'"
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
            @click="scaleMode = 'ROI_PERCENT'"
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

        <!-- Filtre Période Temporelle -->
        <div
          class="inline-flex items-center p-1 rounded-xl border bg-slate-100 border-slate-200 dark:bg-[#0B0E14] dark:border-slate-800 text-xs"
        >
          <button
            v-for="period in timeFilters"
            :key="period.id"
            type="button"
            @click="selectedPeriod = period.id"
            :class="[
              'px-2 sm:px-2.5 py-1 rounded-lg transition font-medium cursor-pointer text-[11px] font-mono',
              selectedPeriod === period.id
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white font-bold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white',
            ]"
          >
            {{ period.label }}
          </button>
        </div>

        <!-- Filtre Baleine -->
        <select
          v-model="selectedWhaleAddress"
          aria-label="Filtrer la courbe par baleine"
          class="bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 rounded-xl px-3 py-1.5 focus:outline-none focus:border-blue-500 font-mono shadow-xs max-w-full"
        >
          <option value="ALL">Toutes les baleines</option>
          <option
            v-for="target in targetsStore.targets"
            :key="target.id"
            :value="target.address"
          >
            {{ target.alias }}
          </option>
        </select>
      </div>
    </div>

    <!-- Ligne 2 : Séries & Marqueurs activables -->
    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
      <!-- Courbes -->
      <div
        class="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-[#0B0E14] p-1 rounded-xl border border-slate-200 dark:border-slate-800"
      >
        <button
          type="button"
          @click="showBotPnl = !showBotPnl"
          :class="[
            'px-2.5 py-1 rounded-lg text-[11px] font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
            showBotPnl
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-semibold'
              : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 border border-transparent',
          ]"
        >
          <span class="w-2.5 h-0.5 bg-emerald-500 inline-block" />
          Bot ({{ scaleMode === "ROI_PERCENT" ? "ROI %" : "PnL" }})
        </button>

        <button
          type="button"
          @click="showCounterfactual = !showCounterfactual"
          :class="[
            'px-2.5 py-1 rounded-lg text-[11px] font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
            showCounterfactual
              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-semibold'
              : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 border border-transparent',
          ]"
        >
          <span class="w-2.5 h-0.5 border-t-2 border-dashed border-amber-500 inline-block" />
          Avec rejets
        </button>

        <button
          type="button"
          @click="showWhaleProgression = !showWhaleProgression"
          :class="[
            'px-2.5 py-1 rounded-lg text-[11px] font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
            showWhaleProgression
              ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30 font-semibold'
              : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 border border-transparent',
          ]"
        >
          <span class="w-2.5 h-0.5 bg-purple-500 inline-block" />
          Baleines {{ scaleMode === "PNL_USD" ? "(axe droit)" : "(ROI %)" }}
        </button>

        <button
          v-if="scaleMode === 'PNL_USD'"
          type="button"
          @click="showPortfolioCapital = !showPortfolioCapital"
          :class="[
            'px-2.5 py-1 rounded-lg text-[11px] font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
            showPortfolioCapital
              ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 font-semibold'
              : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 border border-transparent',
          ]"
        >
          <span class="w-2 h-2 rounded-full bg-sky-500 inline-block" />
          Capital ($)
        </button>
      </div>

      <!-- Marqueurs -->
      <div
        class="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-[#0B0E14] p-1 rounded-xl border border-slate-200 dark:border-slate-800"
      >
        <button
          type="button"
          @click="showReplicatedMarkers = !showReplicatedMarkers"
          :class="[
            'px-2 py-1 rounded-lg text-[11px] font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
            showReplicatedMarkers
              ? 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 shadow-xs font-semibold'
              : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200',
          ]"
        >
          <span class="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
          Répliqués ({{ replicatedCountInView }})
        </button>

        <button
          type="button"
          @click="showRejectedMarkers = !showRejectedMarkers"
          :class="[
            'px-2 py-1 rounded-lg text-[11px] font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
            showRejectedMarkers
              ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-xs font-semibold'
              : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200',
          ]"
        >
          <span class="w-2 h-2 rotate-45 bg-amber-400 inline-block" />
          Rejetés ({{ rejectionSummary.totalCount }})
        </button>

        <button
          type="button"
          @click="showWhaleOnlyMarkers = !showWhaleOnlyMarkers"
          :class="[
            'px-2 py-1 rounded-lg text-[11px] font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
            showWhaleOnlyMarkers
              ? 'bg-white dark:bg-slate-800 text-purple-600 dark:text-purple-400 shadow-xs font-semibold'
              : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200',
          ]"
        >
          <span class="w-2 h-2 rounded-full bg-purple-400 inline-block" />
          Baleines seules ({{ whaleOnlyCountInView }})
        </button>
      </div>
    </div>

    <!-- Filtres par famille de rejets -->
    <div
      v-if="rejectionSummary.totalCount > 0"
      class="flex flex-wrap items-center gap-1.5 text-[11px] pt-1"
    >
      <span class="text-slate-500 dark:text-slate-400 font-medium inline-flex items-center gap-1 mr-1">
        <AppIcon name="filter" :size="12" />
        Filtres rejets :
      </span>

      <button
        v-for="catStats in rejectionSummary.categories"
        :key="catStats.category"
        type="button"
        @click="toggleRejectionCategory(catStats.category)"
        :class="[
          'px-2 py-1 rounded-lg border transition cursor-pointer inline-flex items-center gap-1.5 font-mono',
          activeRejectionSet.has(catStats.category)
            ? REJECTION_CATEGORY_META[catStats.category].pillClass + ' font-semibold'
            : 'bg-slate-50 dark:bg-slate-900/40 text-slate-400 border-slate-200 dark:border-slate-800 opacity-60',
        ]"
      >
        <span>{{ catStats.shortLabel }}</span>
        <span class="opacity-80">({{ catStats.count }})</span>
      </button>

      <button
        v-if="activeRejectionCategories.length < ALL_REJECTION_CATEGORIES.length"
        type="button"
        @click="selectAllCategories"
        class="text-[11px] text-blue-600 dark:text-blue-400 hover:underline ml-1 cursor-pointer"
      >
        Tout afficher
      </button>
    </div>

    <!-- Conteneur SVG Défilable si très étroit sur mobile -->
    <div class="overflow-x-auto pb-1 -mx-1 px-1" @mouseleave="handleMouseLeave">
      <div class="min-w-[540px] sm:min-w-0 w-full aspect-[850/285] sm:max-h-[340px]">
        <svg
          :viewBox="`0 0 ${width} ${height}`"
          class="w-full h-full overflow-visible font-mono select-none"
        >
          <!-- Grille Y gauche -->
          <g class="text-slate-200 dark:text-slate-800">
            <line
              v-for="tick in leftTicks"
              :key="`grid-${tick.val}`"
              :x1="padding.left"
              :y1="tick.y"
              :x2="width - padding.right"
              :y2="tick.y"
              stroke="currentColor"
              stroke-width="1"
              stroke-dasharray="3,3"
            />
          </g>

          <!-- Ligne zéro -->
          <line
            v-if="zeroY !== null"
            :x1="padding.left"
            :y1="zeroY"
            :x2="width - padding.right"
            :y2="zeroY"
            stroke="#64748b"
            stroke-width="1"
            stroke-dasharray="4,4"
            opacity="0.7"
          />

          <!-- Labels Axe Y Gauche (Bot / Rejets ou ROI %) -->
          <g class="text-[10px] fill-slate-500 dark:fill-slate-400">
            <text
              v-for="tick in leftTicks"
              :key="`ltick-${tick.val}`"
              :x="padding.left - 8"
              :y="tick.y + 3"
              text-anchor="end"
            >
              {{ formatAxisValue(tick.val, scaleMode === "ROI_PERCENT") }}
            </text>
          </g>

          <!-- Labels Axe Y Droit (Baleines $ en mode PnL) -->
          <g
            v-if="rightTicks.length > 0"
            class="text-[10px] fill-purple-500 dark:fill-purple-400"
          >
            <text
              v-for="tick in rightTicks"
              :key="`rtick-${tick.val}`"
              :x="width - padding.right + 8"
              :y="tick.y + 3"
              text-anchor="start"
            >
              {{ formatAxisValue(tick.val, false) }}
            </text>
          </g>

          <!-- Axe X -->
          <g class="text-[10px] fill-slate-500 text-center">
            <text
              v-for="tick in xTicks"
              :key="`xtick-${tick.time}`"
              :x="tick.x"
              :y="height - padding.bottom + 20"
              text-anchor="middle"
            >
              {{ tick.label }}
            </text>
          </g>

          <!-- Courbe Capital (optionnelle en mode PnL $) -->
          <path
            v-if="scaleMode === 'PNL_USD' && showPortfolioCapital && portfolioCapitalPath"
            :d="portfolioCapitalPath"
            fill="none"
            stroke="#38bdf8"
            stroke-width="2"
            opacity="0.85"
          />

          <!-- Courbe Progression Baleines -->
          <path
            v-if="showWhaleProgression && whalePath"
            :d="whalePath"
            fill="none"
            stroke="#a855f7"
            stroke-width="2"
          />

          <!-- Courbe Contrefactuelle "Avec rejets" -->
          <path
            v-if="showCounterfactual && counterfactualPath"
            :d="counterfactualPath"
            fill="none"
            stroke="#f59e0b"
            stroke-width="2"
            stroke-dasharray="5,4"
          />

          <!-- Courbe PnL / ROI Réel du Bot -->
          <path
            v-if="showBotPnl && botPnlPath"
            :d="botPnlPath"
            fill="none"
            stroke="#10b981"
            stroke-width="2.5"
          />

          <!-- Repère vertical sur le point inspecté -->
          <line
            v-if="inspectedPoint"
            :x1="getX(inspectedPoint.timestamp)"
            :y1="padding.top"
            :x2="getX(inspectedPoint.timestamp)"
            :y2="height - padding.bottom"
            stroke="#94a3b8"
            stroke-width="1"
            stroke-dasharray="2,2"
            pointer-events="none"
          />

          <!-- Marqueurs interactifs (Clic/Tap mobile, focus clavier, hover desktop) -->
          <g>
            <g
              v-for="marker in visibleMarkers"
              :key="marker.key"
              tabindex="0"
              role="button"
              :aria-label="`${getSignalBadge(marker.point).label} ${marker.point.targetAlias || ''} ${marker.point.marketQuestion || ''}`"
              class="cursor-pointer focus:outline-none"
              @click="pinPoint(marker)"
              @focus="pinPoint(marker)"
              @mouseenter="handleMarkerHover(marker)"
            >
              <!-- Cible tactile généreuse (30px) -->
              <circle :cx="marker.cx" :cy="marker.cy" r="15" fill="transparent" />

              <!-- Anneau actif si sélectionné -->
              <circle
                v-if="inspectedPoint?.key === marker.key"
                :cx="marker.cx"
                :cy="marker.cy"
                r="9"
                fill="none"
                stroke="#ffffff"
                stroke-width="1.5"
                opacity="0.85"
                pointer-events="none"
              />

              <!-- Losange pour REJECTED -->
              <polygon
                v-if="marker.kind === 'REJECTED'"
                :points="`${marker.cx},${marker.cy - 6} ${marker.cx + 6},${marker.cy} ${marker.cx},${marker.cy + 6} ${marker.cx - 6},${marker.cy}`"
                :class="[
                  'pointer-events-none transition-all duration-150 stroke-2',
                  marker.point.resolutionStatus === 'RESOLVED_WIN'
                    ? 'fill-emerald-400 stroke-amber-300'
                    : marker.point.resolutionStatus === 'RESOLVED_LOSS'
                      ? 'fill-rose-500 stroke-slate-900'
                      : 'fill-amber-400 stroke-slate-900',
                ]"
              />

              <!-- Point violet pour Trade Baleine seul -->
              <circle
                v-else-if="marker.kind === 'WHALE_ONLY'"
                :cx="marker.cx"
                :cy="marker.cy"
                :r="inspectedPoint?.key === marker.key ? 6.5 : 4.5"
                class="pointer-events-none fill-purple-400 stroke-slate-900 stroke-2"
              />

              <!-- Point Répliqué par Lotso -->
              <circle
                v-else
                :cx="marker.cx"
                :cy="marker.cy"
                :r="inspectedPoint?.key === marker.key ? 6.5 : 4.5"
                :class="[
                  'pointer-events-none transition-all duration-150 stroke-slate-900 stroke-2',
                  marker.point.side === 'BUY' ? 'fill-emerald-400' : 'fill-rose-400',
                ]"
              />
            </g>
          </g>
        </svg>
      </div>
    </div>

    <!-- Panneau d'inspection ancré (100 % compatible tactile mobile & desktop sans débordement) -->
    <div
      v-if="inspectedPoint"
      class="bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 text-xs space-y-2"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2 min-w-0">
          <AppBadge
            :variant="getSignalBadge(inspectedPoint).variant"
            size="xs"
            rounded="md"
          >
            {{ getSignalBadge(inspectedPoint).label }}
          </AppBadge>
          <AppBadge
            v-if="inspectedPoint.side"
            :variant="inspectedPoint.side === 'BUY' ? 'success' : 'danger'"
            size="xs"
            rounded="md"
          >
            {{ inspectedPoint.side === "BUY" ? "Achat" : "Vente" }}
          </AppBadge>
          <span v-if="inspectedPoint.targetAlias" class="font-mono font-bold text-blue-600 dark:text-blue-400">
            {{ inspectedPoint.targetAlias }}
          </span>
          <span class="font-mono text-slate-400 text-[11px]">
            {{ formatTooltipDate(inspectedPoint.timestamp, selectedPeriod) }}
          </span>
        </div>

        <div
          v-if="inspectedPoint.potentialPnlUsdc !== undefined"
          class="font-mono font-bold"
          :class="
            inspectedPoint.potentialPnlUsdc >= 0
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-emerald-600 dark:text-emerald-400'
          "
        >
          <template v-if="inspectedPoint.isUnrealizedPotential">
            Latent potentiel : {{ formatSignedCurrency(inspectedPoint.potentialPnlUsdc) }}
          </template>
          <template v-else-if="inspectedPoint.potentialPnlUsdc >= 0">
            Gain manqué : {{ formatSignedCurrency(inspectedPoint.potentialPnlUsdc) }}
          </template>
          <template v-else>
            Perte évitée : {{ formatCurrency(Math.abs(inspectedPoint.potentialPnlUsdc)) }}
          </template>
        </div>
      </div>

      <div v-if="inspectedPoint.marketQuestion" class="flex flex-wrap items-center gap-1.5 text-slate-800 dark:text-slate-200 font-medium">
        <span>{{ inspectedPoint.marketQuestion }}</span>
        <AppBadge v-if="inspectedPoint.outcomeLabel" variant="neutral" size="xs" rounded="md">
          {{ inspectedPoint.outcomeLabel }}
        </AppBadge>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px] pt-1 border-t border-slate-200/80 dark:border-slate-800/80">
        <div>
          <span class="text-slate-400">Baleine :</span>
          <span class="text-purple-600 dark:text-purple-400 font-semibold ml-1">
            {{ inspectedPoint.whaleSizeUsdc ? formatCurrency(inspectedPoint.whaleSizeUsdc) : "—" }}
          </span>
          <span v-if="inspectedPoint.whaleShares" class="text-slate-400 ml-1">
            ({{ inspectedPoint.whaleShares.toFixed(1) }} parts @ ${{ (inspectedPoint.price ?? 0).toFixed(3) }})
          </span>
        </div>

        <div>
          <template v-if="inspectedPoint.eventKind === 'REJECTED' || inspectedPoint.tradeStatus === 'REJECTED'">
            <span class="text-slate-400">Mise prévue Bot :</span>
            <span class="text-amber-600 dark:text-amber-400 font-semibold ml-1">
              {{ inspectedPoint.intendedOrderUsdc ? formatCurrency(inspectedPoint.intendedOrderUsdc) : "Non estimée" }}
            </span>
          </template>
          <template v-else>
            <span class="text-slate-400">Mise Bot :</span>
            <span class="text-emerald-600 dark:text-emerald-400 font-semibold ml-1">
              {{ inspectedPoint.costUsdc ? formatCurrency(inspectedPoint.costUsdc) : "—" }}
            </span>
          </template>
        </div>

        <div class="sm:text-right">
          <span class="text-slate-400">Cumul Bot / Avec rejets / Baleine :</span>
          <span class="font-bold text-emerald-600 dark:text-emerald-400 ml-1">
            {{ formatSignedCurrency(inspectedPoint.botPnlUsdc) }}
          </span>
          <span class="text-slate-500 mx-0.5">/</span>
          <span class="font-bold text-amber-600 dark:text-amber-400">
            {{ formatSignedCurrency(inspectedPoint.counterfactualPnlUsdc) }}
          </span>
          <span class="text-slate-500 mx-0.5">/</span>
          <span class="font-bold text-purple-600 dark:text-purple-400">
            {{ formatSignedCurrency(inspectedPoint.whalePnlUsdc) }}
          </span>
        </div>
      </div>

      <div
        v-if="inspectedPoint.rejectionReason"
        class="text-[11px] font-mono text-amber-600 dark:text-amber-400 flex items-start gap-1.5"
      >
        <AppIcon name="shield" :size="12" class="mt-0.5 shrink-0" />
        <span>{{ inspectedPoint.rejectionReason }}</span>
      </div>
    </div>

    <p v-if="visibleMarkers.length > 0" class="text-[11px] text-slate-400 sm:hidden">
      Touchez un marqueur sur la courbe pour afficher le détail du signal.
    </p>

    <!-- Métriques Comparées & Bilan Opportunités Rejetées -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800/60 text-xs">
      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">
          Bot Lotso ({{ selectedPeriod }})
        </span>
        <span
          class="text-sm font-bold font-mono"
          :class="
            (latestSummaryPoint?.botPnlUsdc ?? 0) >= 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-rose-600 dark:text-rose-400'
          "
        >
          {{ formatSignedCurrency(latestSummaryPoint?.botPnlUsdc ?? 0) }}
          <span class="text-[11px] font-normal text-slate-400 ml-1">
            ({{ formatSignedPercent(latestSummaryPoint?.botRoiPercent ?? 0) }})
          </span>
        </span>
        <span class="text-[10px] font-mono text-slate-400 block mt-0.5">
          Capital : {{ formatCurrency(totalPortfolioValueUsdc) }}
        </span>
      </div>

      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">
          Progression Baleines
        </span>
        <span
          class="text-sm font-bold font-mono"
          :class="
            (latestSummaryPoint?.whalePnlUsdc ?? 0) >= 0
              ? 'text-purple-600 dark:text-purple-400'
              : 'text-rose-600 dark:text-rose-400'
          "
        >
          {{ formatSignedCurrency(latestSummaryPoint?.whalePnlUsdc ?? 0) }}
          <span class="text-[11px] font-normal text-slate-400 ml-1">
            ({{ formatSignedPercent(latestSummaryPoint?.whaleRoiPercent ?? 0) }})
          </span>
        </span>
        <span class="text-[10px] font-mono text-slate-400 block mt-0.5">
          Mises suivies : {{ formatCurrency(latestSummaryPoint?.whaleCumulativeInvestedUsdc ?? 0) }}
        </span>
      </div>

      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">
          Gains Manqués (Rejets résolus)
        </span>
        <span class="text-sm font-bold font-mono text-amber-600 dark:text-amber-400">
          +{{ formatCurrency(rejectionSummary.missedGainsUsdc) }}
        </span>
        <span class="text-[10px] font-mono text-slate-400 block mt-0.5">
          Sur {{ rejectionSummary.totalCount }} rejet(s) · {{ rejectionSummary.pendingCount }} ouvert(s)
        </span>
      </div>

      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">
          Pertes Évitées (Filtres)
        </span>
        <span class="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
          {{ formatCurrency(rejectionSummary.avoidedLossesUsdc) }} protégés
        </span>
        <span class="text-[10px] font-mono text-slate-400 block mt-0.5">
          Solde net rejets : {{ formatSignedCurrency(rejectionSummary.netImpactUsdc) }}
        </span>
      </div>
    </div>

    <!-- Ventilation détaillée par catégorie de rejet -->
    <div
      v-if="rejectionSummary.totalCount > 0"
      class="bg-slate-50/70 dark:bg-[#0B0E14]/50 border border-slate-200/80 dark:border-slate-800/70 rounded-xl p-3 space-y-2"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <AppIcon name="shield" :size="13" class="text-amber-500" />
          Bilan des rejets par motif (Gains manqués vs Pertes évitées)
        </span>
        <span class="text-[11px] font-mono text-slate-400">
          Capital théorique bloqué : {{ formatCurrency(rejectionSummary.intendedStakeUsdc) }}
          <template v-if="rejectionSummary.latentPnlUsdc !== 0">
            · Latent en cours : {{ formatSignedCurrency(rejectionSummary.latentPnlUsdc) }}
          </template>
        </span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2 text-[11px] font-mono">
        <button
          v-for="catStats in rejectionSummary.categories.filter((c) => c.count > 0)"
          :key="`card-${catStats.category}`"
          type="button"
          @click="toggleRejectionCategory(catStats.category)"
          :class="[
            'text-left p-2.5 rounded-lg border transition cursor-pointer',
            activeRejectionSet.has(catStats.category)
              ? 'bg-white dark:bg-[#121721] border-slate-200 dark:border-slate-700'
              : 'bg-transparent border-slate-200/50 dark:border-slate-800/50 opacity-50',
          ]"
        >
          <div class="flex items-center justify-between gap-1 font-sans font-semibold text-slate-800 dark:text-slate-100">
            <span>{{ catStats.label }}</span>
            <span class="font-mono text-slate-400">{{ catStats.count }}</span>
          </div>
          <div class="flex items-center justify-between mt-1">
            <span class="text-amber-600 dark:text-amber-400">
              Manqués: +{{ formatCurrency(catStats.missedGainsUsdc) }}
            </span>
            <span class="text-emerald-600 dark:text-emerald-400">
              Évitées: {{ formatCurrency(catStats.avoidedLossesUsdc) }}
            </span>
          </div>
          <div class="text-slate-400 mt-0.5">
            Net: {{ formatSignedCurrency(catStats.netImpactUsdc) }} · Prévu: {{ formatCurrency(catStats.intendedStakeUsdc) }}
          </div>
        </button>
      </div>
    </div>
  </section>
</template>
