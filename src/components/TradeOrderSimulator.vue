<script setup lang="ts">
import {
    type BotBudgetBreakdown,
    type RiskConfig,
    simulateOrderDecision,
} from "@lotso-trading/shared";
import { storeToRefs } from "pinia";
import { computed, ref } from "vue";
import { useConfigStore } from "../stores/use-config.store.ts";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { useTargetsStore } from "../stores/use-targets.store.ts";
import { formatCurrency } from "../utils/formatters.ts";
import { formatSimulationStepLabel, toFiniteNumberOr } from "../utils/risk-form.ts";
import { LIMITING_FACTOR_LABELS } from "../utils/risk-presets.ts";
import AppBadge from "./ui/AppBadge.vue";
import AppIcon from "./ui/AppIcon.vue";

const props = defineProps<{
    draftConfig: RiskConfig;
    budgetBreakdown: BotBudgetBreakdown;
    availableCashUsdc: number;
    realizedPnlUsdc: number;
    peakRealizedPnlUsdc: number;
    openPositionsCount: number;
}>();

const targetsStore = useTargetsStore();
const configStore = useConfigStore();
const metricsStore = useMetricsStore();
const { simulatorState } = storeToRefs(configStore);
const simConsecutiveWins = ref<number>(metricsStore.metrics.consecutiveWins ?? 0);
const simConsecutiveLosses = ref<number>(metricsStore.metrics.consecutiveLosses ?? 0);

const selectedTarget = computed(() => {
    if (simulatorState.value.selectedTargetId === "GENERIC") return null;
    return targetsStore.targets.find((t) => t.id === simulatorState.value.selectedTargetId) ?? null;
});

const effectiveSelectedTargetId = computed(() =>
    selectedTarget.value ? simulatorState.value.selectedTargetId : "GENERIC"
);

function handleTargetChange(event: Event): void {
    const select = event.target as HTMLSelectElement | null;
    if (!select) return;
    simulatorState.value.selectedTargetId = select.value;
}

const simulation = computed(() => {
    const safePrice = Math.min(
        0.99,
        Math.max(0.01, toFiniteNumberOr(simulatorState.value.marketPrice, 0.5))
    );
    return simulateOrderDecision({
        config: {
            ...props.draftConfig,
            // Dans le simulateur, on simule comme si le bot était actif pour tester les règles de sizing
            isBotRunning: true,
        },
        target: selectedTarget.value,
        effectiveBalanceUsdc: props.budgetBreakdown.botUsableCashUsdc,
        whaleTradeUsdc: Math.max(0, toFiniteNumberOr(simulatorState.value.whaleAmount, 0)),
        marketPrice: safePrice,
        currentMarketExposureUsdc: Math.max(
            0,
            toFiniteNumberOr(simulatorState.value.currentMarketExposure, 0)
        ),
        currentTargetExposureUsdc: Math.max(
            0,
            toFiniteNumberOr(simulatorState.value.currentTargetExposure, 0)
        ),
        openPositionsCount: props.openPositionsCount,
        hasExistingPositionOnMarket:
            toFiniteNumberOr(simulatorState.value.currentMarketExposure, 0) > 0,
        consecutiveWins: Math.max(0, Math.round(toFiniteNumberOr(simConsecutiveWins.value, 0))),
        consecutiveLosses: Math.max(0, Math.round(toFiniteNumberOr(simConsecutiveLosses.value, 0))),
    });
});

const hypotheticalGain = 50.0;
const simulatedGainsAllowed = computed(
    () =>
        Math.round(hypotheticalGain * (props.draftConfig.profitReinvestmentPercent / 100) * 100) /
        100
);
const simulatedBotUsableCapital = computed(
    () => props.budgetBreakdown.effectiveBaseCapitalUsdc + simulatedGainsAllowed.value
);
const simulatedSanctuarizedProfit = computed(
    () =>
        Math.round(
            hypotheticalGain * (1 - props.draftConfig.profitReinvestmentPercent / 100) * 100
        ) / 100
);

const protectedShortfall = computed(
    () => Math.round(props.budgetBreakdown.protectedCashShortfallUsdc * 100) / 100
);
</script>

<template>
  <div class="space-y-4">
    <!-- CARTE 1 : Simulateur Interactif de Trade -->
    <div
      class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs space-y-4"
    >
      <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <span class="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
          <AppIcon name="zap" :size="14" class="text-blue-500" />
          <span>Simulateur de Décision</span>
        </span>
        <AppBadge variant="info" size="xs">
          Cash bot : {{ formatCurrency(budgetBreakdown.botUsableCashUsdc) }}
        </AppBadge>
      </div>

      <!-- Scénario de test -->
      <div class="space-y-2.5 text-xs">
        <div>
          <label class="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            Si cette baleine trade :
          </label>
          <select
            :value="effectiveSelectedTargetId"
            @change="handleTargetChange"
            class="w-full bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="GENERIC">Baleine standard (poids 1.0x, sans surcharge)</option>
            <option v-for="t in targetsStore.targets" :key="t.id" :value="t.id">
              {{ t.alias }} ({{ t.weightMultiplier.toFixed(2) }}x{{ t.sizingModeOverride ? " · mode perso" : "" }})
            </option>
          </select>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Mise baleine ($)
            </label>
            <div class="relative">
              <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 text-xs font-mono">$</span>
              <input
                v-model.number="simulatorState.whaleAmount"
                type="number"
                min="0.1"
                step="any"
                class="w-full bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg pl-6 pr-2 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label class="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Cote ({{ Math.round(toFiniteNumberOr(simulatorState.marketPrice, 0) * 100) }}% prob.)
            </label>
            <input
              v-model.number="simulatorState.marketPrice"
              type="number"
              min="0.01"
              max="0.99"
              step="any"
              class="w-full bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="presetAmt in [5, 50, 250, 1000]"
            :key="presetAmt"
            type="button"
            @click="simulatorState.whaleAmount = presetAmt"
            :class="[
              'px-2 py-0.5 rounded-md text-[10px] font-mono border transition cursor-pointer',
              simulatorState.whaleAmount === presetAmt
                ? 'bg-blue-500/10 border-blue-500/40 text-blue-600 dark:text-blue-400 font-semibold'
                : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:border-slate-300',
            ]"
          >
            ${{ presetAmt }}
          </button>

          <button
            type="button"
            @click="simulatorState.showAdvancedContext = !simulatorState.showAdvancedContext"
            class="ml-auto text-[10px] text-slate-500 hover:text-blue-500 underline cursor-pointer"
          >
            {{ simulatorState.showAdvancedContext ? "Masquer déjà investi" : "+ Déjà investi ?" }}
          </button>
        </div>

        <div
          v-if="simulatorState.showAdvancedContext"
          class="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80"
        >
          <div>
            <label class="block text-[10px] text-slate-500 mb-0.5">Déjà sur ce marché ($)</label>
            <input
              v-model.number="simulatorState.currentMarketExposure"
              type="number"
              min="0"
              step="any"
              class="w-full bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label class="block text-[10px] text-slate-500 mb-0.5">Déjà sur cette baleine ($)</label>
            <input
              v-model.number="simulatorState.currentTargetExposure"
              type="number"
              min="0"
              step="any"
              class="w-full bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label class="block text-[10px] text-slate-500 mb-0.5">Série gains (wins)</label>
            <input
              v-model.number="simConsecutiveWins"
              type="number"
              min="0"
              step="1"
              class="w-full bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label class="block text-[10px] text-slate-500 mb-0.5">Série pertes (losses)</label>
            <input
              v-model.number="simConsecutiveLosses"
              type="number"
              min="0"
              step="1"
              class="w-full bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      <!-- Résultat du simulateur -->
      <div
        :class="[
          'p-3.5 rounded-xl border space-y-2',
          simulation.accepted
            ? 'bg-emerald-500/5 border-emerald-500/30'
            : 'bg-rose-500/5 border-rose-500/30',
        ]"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Résultat du bot :
          </span>
          <AppBadge :variant="simulation.accepted ? 'success' : 'danger'" size="sm">
            {{
              simulation.accepted
                ? `ACHAT ${formatCurrency(simulation.finalOrderUsdc)}`
                : "TRADE IGNORÉ"
            }}
          </AppBadge>
        </div>

        <div v-if="simulation.accepted" class="space-y-1 text-[11px] font-mono">
          <div class="flex justify-between">
            <span class="text-slate-500 dark:text-slate-400 font-sans">Parts achetées :</span>
            <strong class="text-slate-900 dark:text-white">
              ~{{ simulation.estimatedShares.toFixed(2) }} parts
            </strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500 dark:text-slate-400 font-sans">Facteur déterminant :</span>
            <strong class="text-blue-600 dark:text-blue-400 font-sans">
              {{ LIMITING_FACTOR_LABELS[simulation.limitingFactor] }}
            </strong>
          </div>
          <div class="flex justify-between text-[10px] text-slate-500 dark:text-slate-400">
            <span class="font-sans">Calcul brut avant plafonds :</span>
            <span>{{ formatCurrency(simulation.rawComputedUsdc) }}</span>
          </div>
        </div>

        <p v-else class="text-[11px] text-rose-700 dark:text-rose-300 leading-snug">
          {{ simulation.rejectionReason }}
        </p>

        <div
          v-if="!draftConfig.isBotRunning"
          class="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-700 dark:text-amber-300"
        >
          Note : le bot est actuellement en <strong>Pause</strong>. Aucun ordre ne partira tant qu'il n'est pas réactivé.
        </div>
      </div>

      <!-- Étapes détaillées -->
      <div class="space-y-1.5 pt-1">
        <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Détail étape par étape
        </div>
        <div
          v-for="(step, idx) in simulation.steps"
          :key="idx"
          class="flex items-start gap-2 text-[11px] leading-snug"
        >
          <span
            class="mt-1 h-1.5 w-1.5 rounded-full shrink-0"
            :class="
              step.status === 'pass'
                ? 'bg-emerald-500'
                : step.status === 'cap'
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
            "
          />
          <div>
            <span class="font-semibold text-slate-700 dark:text-slate-200">{{ formatSimulationStepLabel(step.label, idx) }} :</span>
            <span class="text-slate-500 dark:text-slate-400 ml-1">{{ step.detail }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- CARTE 2 : Protection des Bénéfices -->
    <div
      class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs space-y-3"
    >
      <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
        <span class="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
          <AppIcon name="shield" :size="14" class="text-emerald-500" />
          <span>Répartition des Bénéfices</span>
        </span>
        <AppBadge variant="neutral" size="xs">
          Base {{ formatCurrency(budgetBreakdown.effectiveBaseCapitalUsdc, 0) }}
        </AppBadge>
      </div>

      <div class="space-y-1.5">
        <div class="flex justify-between text-[11px] font-mono">
          <span class="text-blue-600 dark:text-blue-400 font-semibold">
            Réinvesti : {{ draftConfig.profitReinvestmentPercent }}%
          </span>
          <span class="text-emerald-600 dark:text-emerald-400 font-semibold">
            Mis à l'abri : {{ 100 - draftConfig.profitReinvestmentPercent }}%
          </span>
        </div>
        <div class="w-full h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex">
          <div
            class="bg-blue-500 h-full transition-all duration-300"
            :style="{ width: `${draftConfig.profitReinvestmentPercent}%` }"
          />
          <div
            class="bg-emerald-500 h-full transition-all duration-300"
            :style="{ width: `${100 - draftConfig.profitReinvestmentPercent}%` }"
          />
        </div>
      </div>

      <div class="p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200/80 dark:border-slate-800 space-y-1.5 text-[11px]">
        <div class="text-slate-500 dark:text-slate-400">
          Exemple si vous encaissez <strong class="text-emerald-600 dark:text-emerald-400 font-mono">+$50.00</strong> de profit :
        </div>
        <div class="flex justify-between font-mono">
          <span class="text-slate-500 dark:text-slate-400 font-sans">Nouveau budget bot :</span>
          <strong class="text-blue-600 dark:text-blue-400">{{ formatCurrency(simulatedBotUsableCapital) }}</strong>
        </div>
        <div class="flex justify-between font-mono">
          <span class="text-slate-500 dark:text-slate-400 font-sans">Coffre protégé :</span>
          <strong class="text-emerald-600 dark:text-emerald-400">+{{ formatCurrency(simulatedSanctuarizedProfit) }}</strong>
        </div>
      </div>

      <div
        v-if="realizedPnlUsdc > 0 || peakRealizedPnlUsdc > 0"
        class="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20 space-y-1 text-[11px] font-mono"
      >
        <div class="font-sans font-semibold text-slate-700 dark:text-slate-200">
          Gains réels actuels ({{ formatCurrency(realizedPnlUsdc) }}) :
        </div>
        <div
          v-if="peakRealizedPnlUsdc > realizedPnlUsdc + 0.01"
          class="text-[10px] font-sans text-slate-500 dark:text-slate-400"
        >
          Pic historique protégé : +{{ formatCurrency(peakRealizedPnlUsdc) }}
        </div>
        <div class="flex justify-between">
          <span class="font-sans text-slate-500 dark:text-slate-400">Réinvesti dans le bot :</span>
          <strong class="text-blue-600 dark:text-blue-400">+{{ formatCurrency(budgetBreakdown.reinvestedProfitUsdc) }}</strong>
        </div>
        <div class="flex justify-between">
          <span class="font-sans text-slate-500 dark:text-slate-400">Coffre mis à l'abri :</span>
          <strong class="text-emerald-600 dark:text-emerald-400">+{{ formatCurrency(budgetBreakdown.sanctuarizedProfitUsdc) }}</strong>
        </div>
        <div
          v-if="protectedShortfall > 0.01"
          class="pt-1.5 mt-1 border-t border-amber-500/20 text-[10px] font-sans text-amber-700 dark:text-amber-400 flex items-start gap-1.5"
        >
          <AppIcon name="alert-triangle" :size="12" class="shrink-0 mt-0.5" />
          <span>
            Cash disponible ({{ formatCurrency(availableCashUsdc) }}) inférieur de <strong>{{ formatCurrency(protectedShortfall) }}</strong> au coffre protégé : nouveaux achats suspendus jusqu'aux clôtures.
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
