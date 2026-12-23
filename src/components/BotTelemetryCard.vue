<script setup lang="ts">
import type { ApiResponse } from "@lotso-trading/shared";
import { computed, onMounted, onUnmounted, ref } from "vue";
import { formatTimestampTime } from "../utils/formatters.ts";
import AppBadge, { type BadgeVariant } from "./ui/AppBadge.vue";
import AppIcon from "./ui/AppIcon.vue";

interface LatencySeriesStats {
    readonly count: number;
    readonly min: number;
    readonly p50: number;
    readonly p95: number;
    readonly p99: number;
    readonly max: number;
    readonly avg: number;
}

type LatencyMetricName =
    | "httpRttClob"
    | "httpRttDataApi"
    | "httpRttGamma"
    | "httpRttInternalApi"
    | "detectionLagMs"
    | "pollDurationMs"
    | "pipelinePreOrderMs"
    | "clobOrderRttMs"
    | "copyE2eMs"
    | "eventLoopLagMs";

type TelemetryCounterName =
    | "http429Count"
    | "orderbookWsHits"
    | "orderbookRestFallbacks"
    | "apiCacheHits"
    | "apiCacheMisses"
    | "rpcWins"
    | "apiWins"
    | "wsReconnects";

interface TelemetrySnapshot {
    readonly capturedAt: number;
    readonly uptimeMs: number;
    readonly metrics: Record<LatencyMetricName, LatencySeriesStats>;
    readonly counters: Record<TelemetryCounterName, number>;
}

interface TelemetryResponse {
    readonly latest: TelemetrySnapshot | null;
    readonly history: TelemetrySnapshot[];
}

const POLL_INTERVAL_MS = 10_000;

const latest = ref<TelemetrySnapshot | null>(null);
const historyCount = ref(0);
const isLoading = ref(false);
const fetchError = ref<string | null>(null);
const collapsed = ref(false);

let pollTimer: ReturnType<typeof setInterval> | null = null;
let inFlight = false;
let isUnmounted = false;

function formatMs(value: number | undefined, count?: number): string {
    if (count !== undefined && count === 0) return "—";
    if (value === undefined || !Number.isFinite(value)) return "—";
    return value >= 100 ? `${Math.round(value)} ms` : `${value.toFixed(1)} ms`;
}

const wsHitStats = computed(() => {
    const snap = latest.value;
    if (!snap) return { rateLabel: "—", hits: 0, fallbacks: 0, total: 0 };
    const hits = snap.counters.orderbookWsHits;
    const fallbacks = snap.counters.orderbookRestFallbacks;
    const total = hits + fallbacks;
    const rateLabel = total > 0 ? `${((hits / total) * 100).toFixed(1)}%` : "—";
    return { rateLabel, hits, fallbacks, total };
});

const sourceStats = computed(() => {
    const snap = latest.value;
    if (!snap) return { rpcWins: 0, apiWins: 0, rpcShare: "—" };
    const rpcWins = snap.counters.rpcWins;
    const apiWins = snap.counters.apiWins;
    const total = rpcWins + apiWins;
    const rpcShare = total > 0 ? `${Math.round((rpcWins / total) * 100)}% RPC` : "—";
    return { rpcWins, apiWins, rpcShare };
});

const alertStatus = computed<{ variant: BadgeVariant; label: string }>(() => {
    const snap = latest.value;
    if (!snap) return { variant: "neutral", label: "En attente" };
    if (
        snap.counters.http429Count > 0 ||
        snap.counters.wsReconnects > 0 ||
        snap.metrics.eventLoopLagMs.p95 >= 50
    ) {
        return { variant: "warning", label: "Points de vigilance" };
    }
    return { variant: "success", label: "Nominal" };
});

async function fetchTelemetry(): Promise<void> {
    if (inFlight || isUnmounted) return;
    inFlight = true;
    isLoading.value = true;
    try {
        const res = await fetch("/api/metrics/telemetry", {
            credentials: "include",
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as ApiResponse<TelemetryResponse>;
        if (!json.success || !json.data) {
            throw new Error("Réponse invalide");
        }
        if (!isUnmounted) {
            latest.value = json.data.latest ?? null;
            historyCount.value = Array.isArray(json.data.history) ? json.data.history.length : 0;
            fetchError.value = null;
        }
    } catch (err: unknown) {
        if (!isUnmounted) {
            fetchError.value = err instanceof Error ? err.message : "Indisponible";
        }
    } finally {
        inFlight = false;
        if (!isUnmounted) {
            isLoading.value = false;
        }
    }
}

onMounted(() => {
    void fetchTelemetry();
    pollTimer = setInterval(() => {
        void fetchTelemetry();
    }, POLL_INTERVAL_MS);
});

onUnmounted(() => {
    isUnmounted = true;
    if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
});
</script>

<template>
  <section
    class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl overflow-hidden shadow-xs"
  >
    <div
      class="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-[#0B0E14]/50 border-b border-slate-200/80 dark:border-slate-800/80"
    >
      <div class="flex flex-wrap items-center gap-2 min-w-0">
        <AppIcon name="activity" :size="15" class="text-indigo-500" />
        <h2 class="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          Télémétrie Latence Bot
        </h2>
        <AppBadge :variant="alertStatus.variant" size="xs" :dot="Boolean(latest)" :pulse="Boolean(latest)">
          {{ alertStatus.label }}
        </AppBadge>
        <span
          v-if="latest"
          class="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums"
        >
          MAJ {{ formatTimestampTime(latest.capturedAt, true) }} · {{ historyCount }} pts
        </span>
        <span
          v-else-if="fetchError"
          class="text-[11px] font-mono text-amber-600 dark:text-amber-400"
        >
          ({{ fetchError }})
        </span>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="isLoading"
          @click="fetchTelemetry"
          title="Actualiser la télémétrie"
          class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer transition disabled:opacity-50"
        >
          <AppIcon name="refresh-cw" :size="12" :class="isLoading ? 'animate-spin' : ''" />
          <span class="hidden sm:inline">Actualiser</span>
        </button>

        <button
          type="button"
          @click="collapsed = !collapsed"
          :aria-expanded="!collapsed"
          class="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer transition"
        >
          <AppIcon :name="collapsed ? 'plus' : 'minus'" :size="12" />
          <span class="hidden sm:inline">{{ collapsed ? "Afficher" : "Réduire" }}</span>
        </button>
      </div>
    </div>

    <div v-if="!collapsed" class="p-4">
      <div
        v-if="!latest"
        class="py-6 text-center text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2"
      >
        <AppIcon name="clock" :size="14" class="text-slate-400" />
        <span>En attente de télémétrie bot…</span>
      </div>

      <div v-else class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        <!-- CLOB Order RTT -->
        <div
          class="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0E14]/60 p-3 space-y-1.5"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              CLOB Order RTT
            </span>
            <AppIcon name="zap" :size="13" class="text-amber-500" />
          </div>
          <div class="flex items-baseline gap-2 font-mono tabular-nums">
            <span class="text-lg font-black text-slate-900 dark:text-white">
              {{ formatMs(latest.metrics.clobOrderRttMs.p50, latest.metrics.clobOrderRttMs.count) }}
            </span>
            <span class="text-[11px] text-slate-500 dark:text-slate-400">p50</span>
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span>p95: {{ formatMs(latest.metrics.clobOrderRttMs.p95, latest.metrics.clobOrderRttMs.count) }}</span>
            <span>p99: {{ formatMs(latest.metrics.clobOrderRttMs.p99, latest.metrics.clobOrderRttMs.count) }}</span>
            <span class="text-slate-400">n={{ latest.metrics.clobOrderRttMs.count }}</span>
          </div>
        </div>

        <!-- Copy E2E Bot -->
        <div
          class="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0E14]/60 p-3 space-y-1.5"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Copy E2E Bot
            </span>
            <AppIcon name="clock" :size="13" class="text-indigo-500" />
          </div>
          <div class="flex items-baseline gap-2 font-mono tabular-nums">
            <span class="text-lg font-black text-slate-900 dark:text-white">
              {{ formatMs(latest.metrics.copyE2eMs.p50, latest.metrics.copyE2eMs.count) }}
            </span>
            <span class="text-[11px] text-slate-500 dark:text-slate-400">p50</span>
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span>p95: {{ formatMs(latest.metrics.copyE2eMs.p95, latest.metrics.copyE2eMs.count) }}</span>
            <span>pre: {{ formatMs(latest.metrics.pipelinePreOrderMs.p50, latest.metrics.pipelinePreOrderMs.count) }}</span>
            <span class="text-slate-400">n={{ latest.metrics.copyE2eMs.count }}</span>
          </div>
        </div>

        <!-- HTTP Warm RTT -->
        <div
          class="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0E14]/60 p-3 space-y-1.5"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              HTTP Warm RTT (p50)
            </span>
            <AppIcon name="globe" :size="13" class="text-blue-500" />
          </div>
          <div class="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums">
            <div class="flex justify-between gap-1">
              <span class="text-slate-500 dark:text-slate-400">clob</span>
              <span class="font-semibold text-slate-900 dark:text-white">
                {{ formatMs(latest.metrics.httpRttClob.p50, latest.metrics.httpRttClob.count) }}
              </span>
            </div>
            <div class="flex justify-between gap-1">
              <span class="text-slate-500 dark:text-slate-400">data-api</span>
              <span class="font-semibold text-slate-900 dark:text-white">
                {{ formatMs(latest.metrics.httpRttDataApi.p50, latest.metrics.httpRttDataApi.count) }}
              </span>
            </div>
            <div class="flex justify-between gap-1">
              <span class="text-slate-500 dark:text-slate-400">gamma</span>
              <span class="font-semibold text-slate-900 dark:text-white">
                {{ formatMs(latest.metrics.httpRttGamma.p50, latest.metrics.httpRttGamma.count) }}
              </span>
            </div>
            <div class="flex justify-between gap-1">
              <span class="text-slate-500 dark:text-slate-400">api</span>
              <span class="font-semibold text-slate-900 dark:text-white">
                {{ formatMs(latest.metrics.httpRttInternalApi.p50, latest.metrics.httpRttInternalApi.count) }}
              </span>
            </div>
          </div>
        </div>

        <!-- Detection Lag & Source -->
        <div
          class="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0E14]/60 p-3 space-y-1.5"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Detection Lag & Source
            </span>
            <AppBadge variant="indigo" size="xs" rounded="md">
              {{ sourceStats.rpcShare }}
            </AppBadge>
          </div>
          <div class="flex items-baseline gap-2 font-mono tabular-nums">
            <span class="text-lg font-black text-slate-900 dark:text-white">
              {{ formatMs(latest.metrics.detectionLagMs.p50, latest.metrics.detectionLagMs.count) }}
            </span>
            <span class="text-[11px] text-slate-500 dark:text-slate-400">
              p95: {{ formatMs(latest.metrics.detectionLagMs.p95, latest.metrics.detectionLagMs.count) }}
            </span>
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span>RPC: {{ sourceStats.rpcWins }}</span>
            <span>API: {{ sourceStats.apiWins }}</span>
          </div>
        </div>

        <!-- Cache Carnet WS Hit Rate -->
        <div
          class="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0E14]/60 p-3 space-y-1.5"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Cache Carnet WS Hit Rate
            </span>
            <AppIcon name="database" :size="13" class="text-emerald-500" />
          </div>
          <div class="flex items-baseline gap-2 font-mono tabular-nums">
            <span class="text-lg font-black text-slate-900 dark:text-white">
              {{ wsHitStats.rateLabel }}
            </span>
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span>hits: {{ wsHitStats.hits }}</span>
            <span>REST fallbacks: {{ wsHitStats.fallbacks }}</span>
          </div>
        </div>

        <!-- Alertes -->
        <div
          :class="[
            'rounded-xl border p-3 space-y-1.5',
            alertStatus.variant === 'warning'
              ? 'border-amber-500/40 bg-amber-500/5'
              : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0E14]/60',
          ]"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Alertes
            </span>
            <AppIcon
              name="alert-triangle"
              :size="13"
              :class="alertStatus.variant === 'warning' ? 'text-amber-500' : 'text-slate-400'"
            />
          </div>
          <div class="space-y-1 text-[11px] font-mono tabular-nums">
            <div class="flex justify-between gap-2">
              <span class="text-slate-500 dark:text-slate-400">HTTP 429</span>
              <span
                :class="
                  latest.counters.http429Count > 0
                    ? 'font-bold text-rose-600 dark:text-rose-400'
                    : 'font-semibold text-slate-900 dark:text-white'
                "
              >
                {{ latest.counters.http429Count }}
              </span>
            </div>
            <div class="flex justify-between gap-2">
              <span class="text-slate-500 dark:text-slate-400">WS reconnects</span>
              <span
                :class="
                  latest.counters.wsReconnects > 0
                    ? 'font-bold text-amber-600 dark:text-amber-400'
                    : 'font-semibold text-slate-900 dark:text-white'
                "
              >
                {{ latest.counters.wsReconnects }}
              </span>
            </div>
            <div class="flex justify-between gap-2">
              <span class="text-slate-500 dark:text-slate-400">Event-loop p95</span>
              <span
                :class="
                  latest.metrics.eventLoopLagMs.p95 >= 50
                    ? 'font-bold text-amber-600 dark:text-amber-400'
                    : 'font-semibold text-slate-900 dark:text-white'
                "
              >
                {{ formatMs(latest.metrics.eventLoopLagMs.p95, latest.metrics.eventLoopLagMs.count) }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
