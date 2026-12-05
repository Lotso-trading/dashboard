<script setup lang="ts">
import type {
    PerformanceHighlightMarker,
    PerformanceSeriesPoint,
    PerformanceWindow,
    RejectionCategory,
    RejectionCategoryStatsSummary,
} from "@lotso-trading/shared";
import { computed, ref, watch } from "vue";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { formatCurrency, formatSignedCurrency } from "../utils/formatters.ts";
import { resolveMarketChoice } from "../utils/market-choice.ts";
import {
    ALL_REJECTION_CATEGORIES,
    formatTooltipDate,
    REJECTION_CATEGORY_META,
} from "../utils/performance-filter.ts";
import {
    buildEvenNumericTicks,
    buildSvgLinePath,
    buildTimeAxisTicks,
    computeNumericRange,
    createChartGeometry,
    formatCompactAxisUsd,
    mapXCoord,
    mapYCoord,
} from "../utils/svg-chart.ts";
import AppBadge from "./ui/AppBadge.vue";
import AppIcon from "./ui/AppIcon.vue";
import MarketChoiceBadge from "./ui/MarketChoiceBadge.vue";

const metricsStore = useMetricsStore();

const showBotReal = computed(() => metricsStore.rejectionChartFilter.showBotReal);
const showCounterfactual = computed(() => metricsStore.rejectionChartFilter.showCounterfactual);
const showMarkers = computed(() => metricsStore.rejectionChartFilter.showMarkers);

const hoveredMarker = ref<PerformanceHighlightMarker | null>(null);
const pinnedMarkerKey = ref<string | null>(null);

const geom = createChartGeometry(760, 235, { top: 20, right: 20, bottom: 32, left: 56 });

const dashboard = computed(() => metricsStore.performanceDashboard);
const series = computed<readonly PerformanceSeriesPoint[]>(() => dashboard.value?.series ?? []);
const timeRange = computed(
    () => dashboard.value?.timeRange ?? { min: Date.now() - 3600_000, max: Date.now() }
);
const period = computed<PerformanceWindow>(() => metricsStore.dashboardFilter.period);
const activeCategories = computed<readonly RejectionCategory[]>(
    () => metricsStore.dashboardFilter.categories
);

const rejectionSummary = computed(
    () =>
        dashboard.value?.rejectionSummary ?? {
            categories: [],
            totalCount: 0,
            resolvedCount: 0,
            pendingCount: 0,
            intendedStakeUsdc: 0,
            missedGainsUsdc: 0,
            avoidedLossesUsdc: 0,
            netImpactUsdc: 0,
            latentPnlUsdc: 0,
        }
);

const categoryStatsMap = computed(() => {
    const map = new Map<RejectionCategory, RejectionCategoryStatsSummary>();
    for (const item of rejectionSummary.value.categories) {
        map.set(item.category, item);
    }
    return map;
});

const yRange = computed(() => {
    const vals: number[] = [0];
    for (const p of series.value) {
        if (showBotReal.value) vals.push(p.botPnlUsdc);
        if (showCounterfactual.value) vals.push(p.counterfactualPnlUsdc);
    }
    return computeNumericRange(vals, 10);
});

const xMapper = (ts: number): number => mapXCoord(ts, timeRange.value, geom);
const yMapper = (val: number): number => mapYCoord(val, yRange.value, geom);

const botRealPath = computed(() =>
    buildSvgLinePath(
        series.value,
        (p) => p.timestamp,
        (p) => p.botPnlUsdc,
        xMapper,
        yMapper
    )
);

const counterfactualPath = computed(() =>
    buildSvgLinePath(
        series.value,
        (p) => p.timestamp,
        (p) => p.counterfactualPnlUsdc,
        xMapper,
        yMapper
    )
);

const yTicks = computed(() =>
    buildEvenNumericTicks(yRange.value, 4).map((val) => ({
        val,
        y: yMapper(val),
    }))
);

const xTicks = computed(() => buildTimeAxisTicks(timeRange.value, period.value, geom, 4));

const zeroY = computed(() => {
    if (yRange.value.min > 0 || yRange.value.max < 0) return null;
    return yMapper(0);
});

const rejectionMarkers = computed(() => {
    const raw = dashboard.value?.markers ?? [];
    const activeSet = new Set(activeCategories.value);
    return raw
        .filter((m) => m.kind === "REJECTED" && activeSet.has(m.rejectionCategory ?? "OTHER"))
        .slice(0, 32);
});

const projectedMarkers = computed(() => {
    if (!showMarkers.value) return [];
    return rejectionMarkers.value.map((marker) => ({
        marker,
        cx: xMapper(marker.timestamp),
        cy: yMapper(marker.counterfactualPnlUsdc),
    }));
});

const topImpactMarkers = computed(() =>
    [...rejectionMarkers.value]
        .sort((a, b) => Math.abs(b.potentialPnlUsdc ?? 0) - Math.abs(a.potentialPnlUsdc ?? 0))
        .slice(0, 6)
);

const inspectedMarker = computed(() => {
    if (hoveredMarker.value) return hoveredMarker.value;
    if (pinnedMarkerKey.value) {
        return rejectionMarkers.value.find((m) => m.key === pinnedMarkerKey.value) ?? null;
    }
    return null;
});

const inspectedChoice = computed(() =>
    inspectedMarker.value ? resolveMarketChoice(inspectedMarker.value) : null
);

watch([period, () => metricsStore.dashboardFilter.targetAddress, activeCategories], () => {
    hoveredMarker.value = null;
    pinnedMarkerKey.value = null;
});

const maxCategoryMagnitude = computed(() => {
    let maxVal = 1;
    for (const c of rejectionSummary.value.categories) {
        maxVal = Math.max(maxVal, c.missedGainsUsdc, c.avoidedLossesUsdc);
    }
    return maxVal;
});

function barWidthPercent(amount: number): string {
    if (amount <= 0) return "0%";
    const pct = Math.min(100, Math.max(4, (amount / maxCategoryMagnitude.value) * 100));
    return `${pct.toFixed(1)}%`;
}

function isCategoryActive(cat: RejectionCategory): boolean {
    return activeCategories.value.includes(cat);
}

function togglePinMarker(marker: PerformanceHighlightMarker): void {
    pinnedMarkerKey.value = pinnedMarkerKey.value === marker.key ? null : marker.key;
}

function diamondPath(cx: number, cy: number, radius: number): string {
    return `M ${cx.toFixed(1)} ${(cy - radius).toFixed(1)} L ${(cx + radius).toFixed(1)} ${cy.toFixed(1)} L ${cx.toFixed(1)} ${(cy + radius).toFixed(1)} L ${(cx - radius).toFixed(1)} ${cy.toFixed(1)} Z`;
}

function markerFillClass(marker: PerformanceHighlightMarker): string {
    if ((marker.potentialPnlUsdc ?? 0) > 0) return "fill-emerald-400";
    if ((marker.potentialPnlUsdc ?? 0) < 0) return "fill-rose-400";
    return "fill-amber-400";
}

function getCategoryCount(cat: RejectionCategory): number {
    return categoryStatsMap.value.get(cat)?.count ?? 0;
}

const latestSeries = computed(() =>
    series.value.length > 0 ? (series.value[series.value.length - 1] ?? null) : null
);

const netProtectionTone = computed(() => {
    const net = rejectionSummary.value.netImpactUsdc;
    if (net > 0) return "text-amber-500";
    if (net < 0) return "text-emerald-500";
    return "text-slate-400";
});

const netProtectionLabel = computed(() => {
    const net = rejectionSummary.value.netImpactUsdc;
    if (net > 0) return "Opportunité manquée nette";
    if (net < 0) return "Protection nette des filtres";
    return "Impact net neutre";
});
</script>

<template>
  <section
    class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4 transition-colors"
  >
    <!-- En-tête & Filtres par catégorie -->
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <AppIcon name="shield" :size="16" class="text-amber-500" />
          <span>2. Impact des Rejets &amp; Contrefactuel</span>
        </h3>
        <p class="text-[11px] text-slate-500 dark:text-slate-400">
          Compare le PnL réel du bot au scénario « Avec Rejets » ({{ rejectionSummary.totalCount }} rejets ·
          {{ rejectionSummary.resolvedCount }} résolus, {{ rejectionSummary.pendingCount }} en cours)
        </p>
      </div>

      <!-- Légende courbes -->
      <div class="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-[#0B0E14] p-1 rounded-xl text-[11px]">
        <button
          type="button"
          @click="metricsStore.toggleRejectionChartLine('botReal')"
          :class="[
            'px-2 py-1 rounded-lg transition flex items-center gap-1.5 cursor-pointer',
            showBotReal
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold'
              : 'text-slate-400',
          ]"
        >
          <span class="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
          Bot Réel
        </button>
        <button
          type="button"
          @click="metricsStore.toggleRejectionChartLine('counterfactual')"
          :class="[
            'px-2 py-1 rounded-lg transition flex items-center gap-1.5 cursor-pointer',
            showCounterfactual
              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold'
              : 'text-slate-400',
          ]"
        >
          <span class="w-2 h-2 rounded-full bg-amber-500 inline-block" />
          Avec Rejets
        </button>
        <button
          type="button"
          @click="metricsStore.toggleRejectionChartMarkers()"
          :class="[
            'px-2 py-1 rounded-lg transition cursor-pointer',
            showMarkers
              ? 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 shadow-xs font-semibold'
              : 'text-slate-400',
          ]"
        >
          Losanges ({{ projectedMarkers.length }})
        </button>
      </div>
    </div>

    <!-- Pilules filtrables des motifs de rejet -->
    <div class="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        @click="metricsStore.selectAllDashboardCategories()"
        :class="[
          'px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer',
          activeCategories.length === ALL_REJECTION_CATEGORIES.length
            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
            : 'bg-slate-50 dark:bg-[#0B0E14] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-400',
        ]"
      >
        Toutes ({{ rejectionSummary.totalCount }})
      </button>

      <button
        v-for="cat in ALL_REJECTION_CATEGORIES"
        :key="cat"
        type="button"
        @click="metricsStore.toggleDashboardCategory(cat)"
        :class="[
          'px-2.5 py-1 rounded-lg text-[11px] font-medium border transition flex items-center gap-1.5 cursor-pointer',
          isCategoryActive(cat)
            ? REJECTION_CATEGORY_META[cat].pillClass
            : 'bg-slate-50 dark:bg-[#0B0E14]/40 text-slate-400 border-slate-200 dark:border-slate-800 opacity-55 hover:opacity-90',
        ]"
      >
        <span
          class="w-1.5 h-1.5 rounded-full inline-block"
          :style="{ backgroundColor: REJECTION_CATEGORY_META[cat].color }"
        />
        <span>{{ REJECTION_CATEGORY_META[cat].shortLabel }}</span>
        <span class="font-mono text-[10px] opacity-80">({{ getCategoryCount(cat) }})</span>
      </button>
    </div>

    <!-- Layout 2 colonnes Desktop : Courbe Contrefactuelle (gauche) + Barres par Catégorie (droite) -->
    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <!-- Colonne Gauche : Graphe SVG Réel vs Avec Rejets -->
      <div class="xl:col-span-7 space-y-2.5">
        <div class="overflow-x-auto pb-1 -mx-1 px-1" @mouseleave="hoveredMarker = null">
          <div class="min-w-[460px] sm:min-w-0 w-full aspect-[760/235] sm:max-h-[270px]">
            <svg
              :viewBox="`0 0 ${geom.width} ${geom.height}`"
              class="w-full h-full overflow-visible font-mono select-none"
            >
              <g class="text-slate-200 dark:text-slate-800">
                <line
                  v-for="tick in yTicks"
                  :key="`rg-${tick.val}`"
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
                  v-for="tick in yTicks"
                  :key="`ry-${tick.val}`"
                  :x="geom.padding.left - 8"
                  :y="tick.y + 3"
                  text-anchor="end"
                >
                  {{ formatCompactAxisUsd(tick.val) }}
                </text>
              </g>

              <g class="text-[10px] fill-slate-500 dark:fill-slate-400">
                <text
                  v-for="tick in xTicks"
                  :key="`rx-${tick.time}`"
                  :x="tick.x"
                  :y="geom.height - 8"
                  text-anchor="middle"
                >
                  {{ tick.label }}
                </text>
              </g>

              <!-- Courbe Contrefactuelle (Avec Rejets) -->
              <path
                v-if="showCounterfactual && counterfactualPath"
                :d="counterfactualPath"
                fill="none"
                stroke="#f59e0b"
                stroke-width="2"
                stroke-dasharray="5,4"
                stroke-linecap="round"
                stroke-linejoin="round"
              />

              <!-- Courbe Réelle Bot -->
              <path
                v-if="showBotReal && botRealPath"
                :d="botRealPath"
                fill="none"
                stroke="#10b981"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              />

              <!-- Losanges des top rejets -->
              <g v-if="showMarkers">
                <g v-for="item in projectedMarkers" :key="item.marker.key">
                  <circle
                    :cx="item.cx"
                    :cy="item.cy"
                    r="11"
                    fill="transparent"
                    class="cursor-pointer"
                    @mouseenter="hoveredMarker = item.marker"
                    @click="togglePinMarker(item.marker)"
                  />
                  <path
                    v-if="inspectedMarker?.key === item.marker.key"
                    :d="diamondPath(item.cx, item.cy, 8)"
                    fill="none"
                    stroke="#ffffff"
                    stroke-width="1.5"
                    opacity="0.85"
                    pointer-events="none"
                  />
                  <path
                    :d="diamondPath(item.cx, item.cy, inspectedMarker?.key === item.marker.key ? 5.5 : 4.2)"
                    :class="[
                      'pointer-events-none stroke-slate-900 stroke-[1.5]',
                      markerFillClass(item.marker),
                    ]"
                  />
                </g>
              </g>
            </svg>
          </div>
        </div>

        <!-- Accès rapide tactile aux rejets majeurs (Mobile + Desktop) -->
        <div v-if="topImpactMarkers.length > 0" class="flex flex-wrap items-center gap-1.5">
          <span class="text-[10px] text-slate-400 uppercase tracking-wider font-semibold mr-1">
            Rejets clés :
          </span>
          <button
            v-for="m in topImpactMarkers"
            :key="`chip-${m.key}`"
            type="button"
            @click="togglePinMarker(m)"
            :class="[
              'px-2 py-0.5 rounded-md text-[10px] font-mono border transition cursor-pointer',
              inspectedMarker?.key === m.key
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                : 'bg-slate-50 dark:bg-[#0B0E14] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-amber-500/50',
            ]"
          >
            {{ m.rejectionCategory ? REJECTION_CATEGORY_META[m.rejectionCategory].shortLabel : "Rejet" }}
            <span
              :class="(m.potentialPnlUsdc ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'"
            >
              {{ formatSignedCurrency(m.potentialPnlUsdc ?? 0) }}
            </span>
          </button>
        </div>
      </div>

      <!-- Colonne Droite : Barres comparatives Gains manqués vs Pertes évitées par catégorie -->
      <div class="xl:col-span-5 space-y-2.5">
        <div class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
          <span class="font-semibold uppercase tracking-wider">Ventilation par motif</span>
          <span class="flex items-center gap-3 text-[10px]">
            <span class="flex items-center gap-1">
              <span class="w-2 h-2 rounded-xs bg-emerald-500 inline-block" /> Gains manqués
            </span>
            <span class="flex items-center gap-1">
              <span class="w-2 h-2 rounded-xs bg-rose-500 inline-block" /> Pertes évitées
            </span>
          </span>
        </div>

        <div class="space-y-2">
          <div
            v-for="cat in rejectionSummary.categories"
            :key="`bar-${cat.category}`"
            :class="[
              'p-2.5 rounded-xl border transition',
              isCategoryActive(cat.category)
                ? 'bg-slate-50 dark:bg-[#0B0E14]/60 border-slate-200 dark:border-slate-800'
                : 'bg-slate-50/40 dark:bg-[#0B0E14]/20 border-slate-200/50 dark:border-slate-800/40 opacity-50',
            ]"
          >
            <div class="flex items-center justify-between gap-2 text-xs mb-1.5">
              <div class="flex items-center gap-1.5 min-w-0">
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  :style="{ backgroundColor: REJECTION_CATEGORY_META[cat.category].color }"
                />
                <span class="font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {{ cat.label }}
                </span>
                <span class="font-mono text-[10px] text-slate-400">({{ cat.count }})</span>
              </div>
              <span
                class="font-mono text-[11px] font-bold shrink-0"
                :class="cat.netImpactUsdc > 0 ? 'text-amber-500' : cat.netImpactUsdc < 0 ? 'text-emerald-500' : 'text-slate-400'"
              >
                {{ formatSignedCurrency(cat.netImpactUsdc) }}
              </span>
            </div>

            <!-- Barres Gains manqués / Pertes évitées -->
            <div class="space-y-1 text-[10px] font-mono">
              <div class="flex items-center gap-2">
                <span class="w-16 text-emerald-500 text-right shrink-0">
                  +{{ formatCurrency(cat.missedGainsUsdc) }}
                </span>
                <div class="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    class="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    :style="{ width: barWidthPercent(cat.missedGainsUsdc) }"
                  />
                </div>
              </div>
              <div class="flex items-center gap-2">
                <span class="w-16 text-rose-500 text-right shrink-0">
                  -{{ formatCurrency(cat.avoidedLossesUsdc) }}
                </span>
                <div class="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    class="h-full rounded-full bg-rose-500 transition-all duration-300"
                    :style="{ width: barWidthPercent(cat.avoidedLossesUsdc) }"
                  />
                </div>
              </div>
            </div>

            <div
              v-if="cat.pendingCount > 0 || cat.intendedStakeUsdc > 0"
              class="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 font-mono"
            >
              <span>Demandé : {{ formatCurrency(cat.intendedStakeUsdc) }}</span>
              <span v-if="cat.pendingCount > 0">
                {{ cat.pendingCount }} en cours ({{ formatSignedCurrency(cat.latentPnlUsdc) }})
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Inspecteur ancré du rejet sélectionné -->
    <div
      v-if="inspectedMarker"
      class="bg-slate-50 dark:bg-[#0B0E14] border border-amber-500/30 rounded-xl p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
    >
      <div class="flex flex-wrap items-center gap-2 min-w-0">
        <span
          v-if="inspectedMarker.rejectionCategory"
          :class="[
            'px-2 py-0.5 rounded-md border text-[10px] font-semibold',
            REJECTION_CATEGORY_META[inspectedMarker.rejectionCategory].pillClass,
          ]"
        >
          {{ REJECTION_CATEGORY_META[inspectedMarker.rejectionCategory].shortLabel }}
        </span>
        <AppBadge variant="warning" size="xs">
          {{ inspectedMarker.rejectionReason ?? "REJETÉ" }}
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

      <div class="font-mono text-[11px] flex flex-wrap items-center gap-3 shrink-0">
        <span v-if="inspectedMarker.intendedOrderUsdc">
          Mise prévue : <strong>{{ formatCurrency(inspectedMarker.intendedOrderUsdc) }}</strong>
        </span>
        <span v-if="inspectedMarker.potentialPnlUsdc !== undefined">
          {{ inspectedMarker.isUnrealizedPotential ? "Latent :" : "Impact simulé :" }}
          <strong :class="inspectedMarker.potentialPnlUsdc >= 0 ? 'text-emerald-500' : 'text-rose-500'">
            {{ formatSignedCurrency(inspectedMarker.potentialPnlUsdc) }}
          </strong>
        </span>
      </div>
    </div>

    <!-- Synthèse financière des rejets -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800/60 text-xs">
      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">Bot Réel vs Avec Rejets</span>
        <span class="text-sm font-bold font-mono text-amber-500">
          {{ formatSignedCurrency(latestSeries?.counterfactualPnlUsdc ?? 0) }}
        </span>
        <span class="block text-[10px] font-mono text-slate-400">
          Réel : {{ formatSignedCurrency(latestSeries?.botPnlUsdc ?? 0) }}
        </span>
      </div>

      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">Gains manqués (résolus)</span>
        <span class="text-sm font-bold font-mono text-emerald-500">
          +{{ formatCurrency(rejectionSummary.missedGainsUsdc) }}
        </span>
        <span class="block text-[10px] font-mono text-slate-400">
          Mise demandée : {{ formatCurrency(rejectionSummary.intendedStakeUsdc) }}
        </span>
      </div>

      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">Pertes évitées (résolues)</span>
        <span class="text-sm font-bold font-mono text-rose-500">
          -{{ formatCurrency(rejectionSummary.avoidedLossesUsdc) }}
        </span>
        <span class="block text-[10px] font-mono text-slate-400">
          Latent en cours : {{ formatSignedCurrency(rejectionSummary.latentPnlUsdc) }}
        </span>
      </div>

      <div class="bg-slate-50 dark:bg-[#0B0E14]/40 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/60">
        <span class="text-slate-500 dark:text-slate-400 text-[11px] block">{{ netProtectionLabel }}</span>
        <span class="text-sm font-bold font-mono" :class="netProtectionTone">
          {{ formatSignedCurrency(rejectionSummary.netImpactUsdc) }}
        </span>
        <span class="block text-[10px] font-mono text-slate-400">
          {{ rejectionSummary.resolvedCount }} / {{ rejectionSummary.totalCount }} tranchés
        </span>
      </div>
    </div>
  </section>
</template>
