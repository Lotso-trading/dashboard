<script setup lang="ts">
import type { PerformanceWindow } from "@lotso-trading/shared";
import { computed } from "vue";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { useTargetsStore } from "../stores/use-targets.store.ts";
import BotVsWhalesChart from "./BotVsWhalesChart.vue";
import RejectionImpactChart from "./RejectionImpactChart.vue";
import AppBadge from "./ui/AppBadge.vue";
import AppIcon from "./ui/AppIcon.vue";
import WhalePerformanceChart from "./WhalePerformanceChart.vue";

const PERIOD_OPTIONS: ReadonlyArray<{ value: PerformanceWindow; label: string }> = [
    { value: "1H", label: "1H" },
    { value: "24H", label: "24H" },
    { value: "3J", label: "3J" },
    { value: "1M", label: "1M" },
    { value: "ALL", label: "Tout" },
];

const metricsStore = useMetricsStore();
const targetsStore = useTargetsStore();

const dashboard = computed(() => metricsStore.performanceDashboard);
const error = computed(() => metricsStore.performanceDashboardError);
const hasData = computed(() => dashboard.value !== null);
const isLoading = computed(() => metricsStore.isDashboardLoading);
const selectedPeriod = computed(() => metricsStore.dashboardFilter.period);
const selectedTarget = computed(() => metricsStore.dashboardFilter.targetAddress);
const normalizedSelectedTarget = computed(() =>
    selectedTarget.value === "ALL" ? "ALL" : selectedTarget.value.toLowerCase()
);

const whaleOptions = computed(() => {
    const byAddr = new Map<
        string,
        { address: string; label: string; replicatedCount: number; rejectedCount: number }
    >();

    for (const row of dashboard.value?.whaleBreakdown ?? []) {
        const addr = row.targetAddress.toLowerCase();
        byAddr.set(addr, {
            address: addr,
            label: row.targetAlias,
            replicatedCount: row.replicatedCount,
            rejectedCount: row.rejectedCount,
        });
    }

    for (const target of targetsStore.targets) {
        const addr = target.address.toLowerCase();
        if (!byAddr.has(addr)) {
            byAddr.set(addr, {
                address: addr,
                label: target.alias,
                replicatedCount: 0,
                rejectedCount: 0,
            });
        }
    }

    return Array.from(byAddr.values()).sort((a, b) => a.label.localeCompare(b.label, "fr"));
});

const hasSelectedWhaleOption = computed(
    () =>
        normalizedSelectedTarget.value === "ALL" ||
        whaleOptions.value.some((w) => w.address === normalizedSelectedTarget.value)
);

const selectedWhaleLabel = computed(() => {
    if (selectedTarget.value === "ALL") return null;
    const found = whaleOptions.value.find(
        (w) => w.address.toLowerCase() === selectedTarget.value.toLowerCase()
    );
    return found ? found.label : `${selectedTarget.value.slice(0, 8)}…`;
});

function onSelectTargetChange(event: Event): void {
    const select = event.target as HTMLSelectElement | null;
    if (!select) return;
    void metricsStore.setDashboardTarget(select.value);
}
</script>

<template>
  <div class="space-y-4 sm:space-y-6">
    <!-- Barre de contrôle unifiée du Cockpit -->
    <section
      class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3 transition-colors"
    >
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <AppIcon name="bar-chart" :size="18" class="text-blue-500" />
              <span>Cockpit de Performance</span>
            </h2>

            <AppBadge v-if="dashboard" variant="neutral" size="xs">
              {{ dashboard.totalRawPoints.toLocaleString("fr-FR") }} bruts → {{ dashboard.series.length }} pts ·
              {{ dashboard.markers.length }} marqueurs
            </AppBadge>

            <AppBadge v-if="selectedWhaleLabel" variant="info" size="xs">
              Cible : {{ selectedWhaleLabel }}
            </AppBadge>
          </div>

          <p class="text-xs text-slate-500 dark:text-slate-400">
            Vue multi-graphiques optimisée : trajectoire Bot vs Baleines, impact réel des rejets et classement par cible.
          </p>
        </div>

        <!-- Contrôles Fenêtre + Cible + Rafraîchir -->
        <div class="flex flex-wrap items-center gap-2">
          <!-- Sélecteur de période -->
          <div
            class="inline-flex items-center p-1 rounded-xl border bg-slate-100 border-slate-200 dark:bg-[#0B0E14] dark:border-slate-800 text-xs font-mono"
          >
            <button
              v-for="opt in PERIOD_OPTIONS"
              :key="opt.value"
              type="button"
              @click="metricsStore.setDashboardPeriod(opt.value)"
              :class="[
                'px-2.5 py-1 rounded-lg transition cursor-pointer',
                selectedPeriod === opt.value
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white font-bold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white',
              ]"
            >
              {{ opt.label }}
            </button>
          </div>

          <!-- Sélecteur de baleine -->
          <div class="flex items-center gap-1.5 max-w-full">
            <select
              aria-label="Filtrer par baleine suivie"
              :value="normalizedSelectedTarget"
              @change="onSelectTargetChange"
              class="h-8 max-w-full px-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E14] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            >
              <option value="ALL">Toutes les baleines ({{ whaleOptions.length }})</option>
              <option
                v-if="selectedTarget !== 'ALL' && !hasSelectedWhaleOption"
                :value="normalizedSelectedTarget"
              >
                {{ selectedWhaleLabel }}
              </option>
              <option v-for="w in whaleOptions" :key="w.address" :value="w.address">
                {{ w.label }} ({{ w.replicatedCount }} rep. / {{ w.rejectedCount }} rej.)
              </option>
            </select>

            <button
              v-if="selectedTarget !== 'ALL'"
              type="button"
              @click="metricsStore.setDashboardTarget('ALL')"
              class="h-8 px-2.5 rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-semibold hover:bg-blue-500/20 transition cursor-pointer"
              title="Réinitialiser le filtre cible"
            >
              Tout voir
            </button>
          </div>

          <!-- Bouton rafraîchir -->
          <button
            type="button"
            @click="metricsStore.fetchPerformanceDashboard(false)"
            :disabled="isLoading"
            class="h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E14] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Actualiser le cockpit de performance"
          >
            <AppIcon name="refresh-cw" :size="13" :class="isLoading ? 'animate-spin text-blue-500' : ''" />
            <span class="hidden sm:inline">Actualiser</span>
          </button>
        </div>
      </div>
    </section>

    <!-- État de chargement initial -->
    <div
      v-if="isLoading && !hasData"
      class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-10 text-center space-y-2"
    >
      <AppIcon name="refresh-cw" :size="22" class="animate-spin text-blue-500 mx-auto" />
      <p class="text-sm font-medium text-slate-700 dark:text-slate-200">
        Calcul et agrégation du cockpit de performance…
      </p>
      <p class="text-xs text-slate-500 dark:text-slate-400">
        En attente des données du serveur (préparation du cache et des marqueurs clés).
      </p>
    </div>

    <!-- État d'erreur sans données déjà chargées -->
    <div
      v-else-if="error && !hasData"
      role="alert"
      class="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-6 sm:p-8 text-center space-y-3"
    >
      <AppIcon name="alert-triangle" :size="22" class="text-rose-500 mx-auto" />
      <div class="space-y-1">
        <p class="text-sm font-semibold text-rose-700 dark:text-rose-300">
          Impossible de charger le cockpit de performance
        </p>
        <p class="text-xs text-rose-700/80 dark:text-rose-300/80 max-w-xl mx-auto">
          {{ error }}
        </p>
      </div>
      <button
        type="button"
        @click="metricsStore.fetchPerformanceDashboard(false)"
        :disabled="isLoading"
        class="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl border border-rose-500/30 bg-white dark:bg-[#0B0E14] text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer disabled:opacity-50"
      >
        <AppIcon name="refresh-cw" :size="13" :class="isLoading ? 'animate-spin' : ''" />
        <span>Réessayer</span>
      </button>
    </div>

    <!-- Pile des 3 graphiques spécialisés (conservés montés pendant les actualisations) -->
    <template v-else-if="hasData">
      <div
        v-if="error"
        role="alert"
        class="bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
      >
        <div class="flex items-start gap-2.5 text-amber-800 dark:text-amber-300">
          <AppIcon name="alert-triangle" :size="15" class="text-amber-500 mt-0.5 shrink-0" />
          <p>
            <span class="font-semibold">Actualisation échouée — données précédentes affichées :</span>
            {{ error }}
          </p>
        </div>
        <button
          type="button"
          @click="metricsStore.fetchPerformanceDashboard(false)"
          :disabled="isLoading"
          class="self-start sm:self-center shrink-0 inline-flex items-center gap-1.5 h-7 px-3 rounded-lg border border-amber-500/30 bg-white/80 dark:bg-[#0B0E14] text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 transition cursor-pointer disabled:opacity-50"
        >
          <AppIcon name="refresh-cw" :size="12" :class="isLoading ? 'animate-spin' : ''" />
          <span>Réessayer</span>
        </button>
      </div>

      <BotVsWhalesChart />
      <RejectionImpactChart />
      <WhalePerformanceChart />
    </template>

    <!-- État vide strictement hors chargement et hors erreur -->
    <div
      v-else
      class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400"
    >
      Aucune donnée de performance disponible pour le moment.
    </div>
  </div>
</template>
