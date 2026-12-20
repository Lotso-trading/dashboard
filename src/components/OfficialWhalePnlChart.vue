<script setup lang="ts">
import type { PerformanceWindow } from "@lotso-trading/shared";
import { computed, ref } from "vue";
import type { OfficialWhalePnlPoint, OfficialWhaleSummaryRow } from "../api/http-client.ts";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { formatCurrency, formatSignedCurrency, formatSignedPercent } from "../utils/formatters.ts";
import { formatTooltipDate } from "../utils/performance-filter.ts";
import {
    buildEvenNumericTicks,
    buildSvgLinePath,
    buildTimeAxisTicks,
    computeTightNumericRange,
    createChartGeometry,
    formatCompactAxisUsd,
    mapXCoord,
    mapYCoord,
} from "../utils/svg-chart.ts";
import AppBadge from "./ui/AppBadge.vue";
import AppIcon from "./ui/AppIcon.vue";

const metricsStore = useMetricsStore();

const showRealizedLine = ref(true);
const hoveredIndex = ref<number | null>(null);
const wrapperRef = ref<HTMLElement | null>(null);

const geom = createChartGeometry(1100, 300, { top: 22, right: 64, bottom: 32, left: 68 });

const data = computed(() => metricsStore.officialWhalePnl);
const error = computed(() => metricsStore.officialWhalePnlError);
const isLoading = computed(() => metricsStore.isOfficialWhalePnlLoading);
const series = computed<readonly OfficialWhalePnlPoint[]>(() => data.value?.series ?? []);
const whales = computed<readonly OfficialWhaleSummaryRow[]>(() => data.value?.whales ?? []);
const period = computed<PerformanceWindow>(() => metricsStore.dashboardFilter.period);
const selectedTarget = computed(() => metricsStore.dashboardFilter.targetAddress.toLowerCase());
const isAllTargets = computed(() => selectedTarget.value === "all");

const timeRange = computed(
    () => data.value?.timeRange ?? { min: Date.now() - 3600_000, max: Date.now() }
);

const yRange = computed(() => {
    const vals: number[] = [0];
    for (const p of series.value) {
        vals.push(p.totalPnlUsdc);
        if (showRealizedLine.value) {
            vals.push(p.realizedPnlUsdc);
        }
    }
    return computeTightNumericRange(vals, 50, false);
});

const xMapper = (ts: number): number => mapXCoord(ts, timeRange.value, geom);
const yMapper = (val: number): number => mapYCoord(val, yRange.value, geom);

const totalPath = computed(() =>
    buildSvgLinePath(
        series.value,
        (p) => p.timestamp,
        (p) => p.totalPnlUsdc,
        xMapper,
        yMapper
    )
);

const totalAreaPath = computed(() => {
    const pts = series.value;
    if (pts.length < 2 || !totalPath.value) return "";
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (!first || !last) return "";
    const bottomY = (geom.padding.top + geom.plotHeight).toFixed(1);
    return `${totalPath.value} L ${xMapper(last.timestamp).toFixed(1)} ${bottomY} L ${xMapper(first.timestamp).toFixed(1)} ${bottomY} Z`;
});

const realizedPath = computed(() =>
    buildSvgLinePath(
        series.value,
        (p) => p.timestamp,
        (p) => p.realizedPnlUsdc,
        xMapper,
        yMapper
    )
);

const yTicks = computed(() =>
    buildEvenNumericTicks(yRange.value, 4).map((val) => ({ val, y: yMapper(val) }))
);

const xTicks = computed(() => buildTimeAxisTicks(timeRange.value, period.value, geom, 5));

const zeroY = computed<number | null>(() => {
    if (0 < yRange.value.min || 0 > yRange.value.max) return null;
    return yMapper(0);
});

const latestPoint = computed<OfficialWhalePnlPoint | null>(() =>
    series.value.length > 0 ? (series.value[series.value.length - 1] ?? null) : null
);

const firstPoint = computed<OfficialWhalePnlPoint | null>(() =>
    series.value.length > 0 ? (series.value[0] ?? null) : null
);

const periodDeltaUsdc = computed(() => {
    if (!latestPoint.value || !firstPoint.value) return 0;
    return Math.round((latestPoint.value.totalPnlUsdc - firstPoint.value.totalPnlUsdc) * 100) / 100;
});

const displayedWhales = computed(() =>
    isAllTargets.value
        ? whales.value
        : whales.value.filter((w) => w.targetAddress.toLowerCase() === selectedTarget.value)
);

const maxAbsWhalePnl = computed(() =>
    whales.value.reduce((acc, w) => Math.max(acc, Math.abs(w.totalPnlUsdc)), 1)
);

const totalBiggestWin = computed(() =>
    displayedWhales.value.reduce((acc, w) => Math.max(acc, w.biggestWinUsdc ?? 0), 0)
);

const totalPositionsValue = computed(() => {
    const fromSeries = latestPoint.value?.positionsValueUsdc;
    if (fromSeries !== undefined && fromSeries > 0) return fromSeries;
    return displayedWhales.value.reduce((acc, w) => acc + (w.positionsValueUsdc ?? 0), 0);
});

const lastSyncedLabel = computed(() => {
    const ts = data.value?.lastSyncedAt;
    if (!ts) return null;
    return formatTooltipDate(ts, "3J");
});

function handlePointerMove(event: PointerEvent): void {
    const wrapper = wrapperRef.value;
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

const hoveredPoint = computed<OfficialWhalePnlPoint | null>(() => {
    if (hoveredIndex.value === null) return null;
    return series.value[hoveredIndex.value] ?? null;
});

const hoverCoords = computed(() => {
    const pt = hoveredPoint.value;
    if (!pt) return null;
    const x = xMapper(pt.timestamp);
    const totalY = yMapper(pt.totalPnlUsdc);
    const realizedY = yMapper(pt.realizedPnlUsdc);
    const ratio = (x - geom.padding.left) / Math.max(1, geom.plotWidth);
    return {
        x,
        totalY,
        realizedY,
        flipLeft: ratio > 0.58,
        leftPct: Math.max(2, Math.min(98, (x / geom.width) * 100)),
    };
});

function handleWhaleSelect(targetAddress: string): void {
    const next = selectedTarget.value === targetAddress.toLowerCase() ? "ALL" : targetAddress;
    void metricsStore.setDashboardTarget(next);
}

function getBarWidthPercent(val: number): number {
    return Math.min(100, Math.max(4, Math.round((Math.abs(val) / maxAbsWhalePnl.value) * 100)));
}
</script>

<template>
  <section
    class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4 transition-colors"
  >
    <!-- En-tête -->
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div class="space-y-0.5 min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <AppIcon name="globe" :size="16" class="text-purple-500" />
          <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            Courbe officielle Polymarket des baleines
          </h3>
          <AppBadge variant="info" size="xs">
            whale_snapshots
          </AppBadge>
          <span v-if="lastSyncedLabel" class="text-[11px] font-mono text-slate-400">
            MàJ {{ lastSyncedLabel }}
          </span>
        </div>
        <p class="text-xs text-slate-500 dark:text-slate-400">
          PnL cumulé officiel, valeur des positions ouvertes et volume issus de Data API v2 (synchronisés toutes les 10 min).
        </p>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <button
          v-if="series.length > 0"
          type="button"
          @click="showRealizedLine = !showRealizedLine"
          :class="[
            'px-2.5 py-1 rounded-xl border text-[11px] transition flex items-center gap-1.5 cursor-pointer',
            showRealizedLine
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400 font-semibold'
              : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 text-slate-400',
          ]"
        >
          <span class="w-3 h-0.5 border-t-2 border-dashed border-emerald-500 inline-block" />
          <span>Réalisé</span>
        </button>
      </div>
    </div>

    <!-- État d'erreur -->
    <div
      v-if="error && series.length === 0"
      class="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300"
    >
      {{ error }}
    </div>

    <!-- État en attente de la première synchronisation -->
    <div
      v-else-if="series.length === 0"
      class="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center space-y-1.5"
    >
      <AppIcon
        name="refresh-cw"
        :size="18"
        class="mx-auto text-purple-500"
        :class="isLoading ? 'animate-spin' : ''"
      />
      <p class="text-xs font-medium text-slate-700 dark:text-slate-200">
        Aucun snapshot officiel Polymarket enregistré pour cette sélection.
      </p>
      <p class="text-[11px] text-slate-500 dark:text-slate-400">
        Le bot collecte automatiquement l'historique officiel (<code>/v2/user-pnl</code>, <code>/v2/value</code>, <code>/v2/user-stats</code>) au démarrage puis toutes les 10 minutes.
      </p>
    </div>

    <template v-else>
      <!-- Graphe SVG officiel -->
      <div
        ref="wrapperRef"
        class="relative overflow-x-auto pb-1 -mx-1 px-1"
        @pointermove="handlePointerMove"
        @pointerleave="hoveredIndex = null"
      >
        <div class="min-w-[520px] sm:min-w-0 w-full aspect-[1100/300] max-h-[360px]">
          <svg
            :viewBox="`0 0 ${geom.width} ${geom.height}`"
            class="w-full h-full overflow-visible font-mono select-none"
          >
            <defs>
              <linearGradient id="official-whale-area-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#a855f7" stop-opacity="0.2" />
                <stop offset="100%" stop-color="#a855f7" stop-opacity="0" />
              </linearGradient>
            </defs>

            <g class="text-slate-200 dark:text-slate-800/80">
              <line
                v-for="tick in yTicks"
                :key="`og-${tick.val}`"
                :x1="geom.padding.left"
                :y1="tick.y"
                :x2="geom.width - geom.padding.right"
                :y2="tick.y"
                stroke="currentColor"
                stroke-width="1"
                stroke-dasharray="3,4"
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
              stroke-dasharray="5,5"
              opacity="0.7"
            />

            <g class="text-[11px] fill-slate-500 dark:fill-slate-400">
              <text
                v-for="tick in yTicks"
                :key="`ol-${tick.val}`"
                :x="geom.padding.left - 10"
                :y="tick.y + 4"
                text-anchor="end"
              >
                {{ formatCompactAxisUsd(tick.val, true) }}
              </text>
            </g>

            <g class="text-[11px] fill-slate-500 dark:fill-slate-400">
              <text
                v-for="tick in xTicks"
                :key="`ox-${tick.time}`"
                :x="tick.x"
                :y="geom.height - geom.padding.bottom + 20"
                text-anchor="middle"
              >
                {{ tick.label }}
              </text>
            </g>

            <path
              v-if="totalAreaPath"
              :d="totalAreaPath"
              fill="url(#official-whale-area-grad)"
              pointer-events="none"
            />

            <path
              v-if="showRealizedLine && realizedPath"
              :d="realizedPath"
              fill="none"
              stroke="#10b981"
              stroke-width="1.8"
              stroke-dasharray="5,4"
              stroke-linecap="round"
              opacity="0.85"
            />

            <path
              v-if="totalPath"
              :d="totalPath"
              fill="none"
              stroke="#a855f7"
              stroke-width="2.75"
              stroke-linecap="round"
              stroke-linejoin="round"
            />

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
                v-if="showRealizedLine"
                :cx="hoverCoords.x"
                :cy="hoverCoords.realizedY"
                r="4.5"
                class="fill-emerald-500 stroke-white dark:stroke-[#121721] stroke-2"
              />
              <circle
                :cx="hoverCoords.x"
                :cy="hoverCoords.totalY"
                r="5.5"
                class="fill-purple-500 stroke-white dark:stroke-[#121721] stroke-2"
              />
            </g>
          </svg>
        </div>

        <!-- Infobulle desktop -->
        <div
          v-if="hoveredPoint && hoverCoords"
          class="hidden sm:block pointer-events-none absolute top-3 z-20 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0B0E14]/95 backdrop-blur px-3 py-2.5 shadow-lg text-xs font-mono space-y-1.5"
          :style="{
            left: hoverCoords.flipLeft ? `calc(${hoverCoords.leftPct}% - 15.75rem)` : `calc(${hoverCoords.leftPct}% + 0.75rem)`,
          }"
        >
          <div class="text-[10px] text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-1">
            {{ formatTooltipDate(hoveredPoint.timestamp, period) }}
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-slate-500 dark:text-slate-300">PnL total</span>
            <span
              class="font-bold"
              :class="hoveredPoint.totalPnlUsdc >= 0 ? 'text-purple-500' : 'text-rose-500'"
            >
              {{ formatSignedCurrency(hoveredPoint.totalPnlUsdc) }}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-slate-500 dark:text-slate-400">Réalisé</span>
            <span class="text-emerald-500 font-semibold">
              {{ formatSignedCurrency(hoveredPoint.realizedPnlUsdc) }}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-slate-500 dark:text-slate-400">Latent</span>
            <span class="text-slate-700 dark:text-slate-200">
              {{ formatSignedCurrency(hoveredPoint.unrealizedPnlUsdc) }}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-400">
            <span>ROI {{ formatSignedPercent(hoveredPoint.roiPercent) }}</span>
            <span>Vol {{ formatCompactAxisUsd(hoveredPoint.volumeUsdc, false) }}</span>
          </div>
        </div>
      </div>

      <!-- Synthèse officielle 3 cartes -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800/60 text-xs">
        <div class="bg-slate-50 dark:bg-[#0B0E14]/40 px-3.5 py-3 rounded-xl border border-slate-200/80 dark:border-slate-800/60 space-y-0.5">
          <span class="text-slate-500 dark:text-slate-400 text-[11px] block">
            PnL officiel cumulé
          </span>
          <div class="flex flex-wrap items-baseline gap-2">
            <span
              class="text-base font-bold font-mono"
              :class="(latestPoint?.totalPnlUsdc ?? 0) >= 0 ? 'text-purple-600 dark:text-purple-400' : 'text-rose-500'"
            >
              {{ formatSignedCurrency(latestPoint?.totalPnlUsdc ?? 0) }}
            </span>
            <span class="text-[11px] font-mono text-slate-400">
              {{ period }} : {{ formatSignedCurrency(periodDeltaUsdc) }}
            </span>
          </div>
        </div>

        <div class="bg-slate-50 dark:bg-[#0B0E14]/40 px-3.5 py-3 rounded-xl border border-slate-200/80 dark:border-slate-800/60 space-y-0.5">
          <span class="text-slate-500 dark:text-slate-400 text-[11px] block">
            Positions ouvertes (valeur)
          </span>
          <div class="flex flex-wrap items-baseline gap-2">
            <span class="text-base font-bold font-mono text-sky-500">
              {{ formatCurrency(totalPositionsValue) }}
            </span>
            <span class="text-[11px] font-mono text-slate-400">
              Latent : {{ formatSignedCurrency(latestPoint?.unrealizedPnlUsdc ?? 0) }}
            </span>
          </div>
        </div>

        <div class="bg-slate-50 dark:bg-[#0B0E14]/40 px-3.5 py-3 rounded-xl border border-slate-200/80 dark:border-slate-800/60 space-y-0.5">
          <span class="text-slate-500 dark:text-slate-400 text-[11px] block">
            Volume &amp; ROI officiel
          </span>
          <div class="flex flex-wrap items-baseline gap-2">
            <span class="text-base font-bold font-mono text-slate-900 dark:text-white">
              {{ formatCurrency(latestPoint?.volumeUsdc ?? 0, 0) }}
            </span>
            <span class="text-[11px] font-mono text-slate-400">
              ROI {{ formatSignedPercent(latestPoint?.roiPercent ?? 0) }}
              <template v-if="totalBiggestWin > 0">
                · Top {{ formatCurrency(totalBiggestWin, 0) }}
              </template>
            </span>
          </div>
        </div>
      </div>

      <!-- Classement compact par baleine (cliquable pour filtrer) -->
      <div
        v-if="whales.length > 0"
        class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 pt-2"
      >
        <button
          v-for="row in whales"
          :key="row.targetAddress"
          type="button"
          @click="handleWhaleSelect(row.targetAddress)"
          :class="[
            'text-left p-3 rounded-xl border transition cursor-pointer space-y-1.5',
            selectedTarget === row.targetAddress.toLowerCase()
              ? 'bg-purple-500/10 border-purple-500/40 ring-1 ring-purple-500/30'
              : 'bg-slate-50/70 dark:bg-[#0B0E14]/50 border-slate-200/80 dark:border-slate-800/70 hover:border-purple-400/50',
          ]"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono font-bold text-xs text-slate-900 dark:text-white truncate">
              {{ row.targetAlias }}
            </span>
            <span
              class="font-mono text-xs font-bold shrink-0"
              :class="row.totalPnlUsdc >= 0 ? 'text-purple-600 dark:text-purple-400' : 'text-rose-500'"
            >
              {{ formatSignedCurrency(row.totalPnlUsdc) }}
            </span>
          </div>

          <div class="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              class="h-full rounded-full transition-all duration-300"
              :class="row.totalPnlUsdc >= 0 ? 'bg-purple-500' : 'bg-rose-500'"
              :style="{ width: `${getBarWidthPercent(row.totalPnlUsdc)}%` }"
            />
          </div>

          <div class="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono text-slate-400">
            <span>{{ period }} : {{ formatSignedCurrency(row.periodDeltaPnlUsdc) }}</span>
            <span>ROI {{ formatSignedPercent(row.roiPercent) }}</span>
            <span v-if="row.positionsValueUsdc !== null">
              Pos {{ formatCurrency(row.positionsValueUsdc, 0) }}
            </span>
          </div>
        </button>
      </div>
    </template>
  </section>
</template>
