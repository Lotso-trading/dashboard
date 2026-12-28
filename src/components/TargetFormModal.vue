<script setup lang="ts">
import { computeAdaptivePercent, type SizingMode, type TargetTrader } from "@lotso-trading/shared";
import { computed, reactive, ref, watch } from "vue";
import { usePermissions } from "../composables/use-permissions.ts";
import { useConfigStore } from "../stores/use-config.store.ts";
import { useTargetsStore } from "../stores/use-targets.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import { formatCurrency } from "../utils/formatters.ts";
import {
    createTargetFormDraft,
    type TargetFormDraft,
    type TargetFormTab,
    validateAndBuildTargetPayload,
} from "../utils/target-form.ts";
import AppBadge from "./ui/AppBadge.vue";
import AppIcon, { type IconName } from "./ui/AppIcon.vue";
import AppModal from "./ui/AppModal.vue";
import AppToggle from "./ui/AppToggle.vue";

const props = defineProps<{
    target?: TargetTrader | null;
}>();

const emit = defineEmits<(e: "close") => void>();

const targetsStore = useTargetsStore();
const configStore = useConfigStore();
const toastsStore = useToastsStore();
const permissions = usePermissions();
const { canOperate } = permissions;

const isEditMode = computed(() => Boolean(props.target));
const activeTab = ref<TargetFormTab>("IDENTITY");
const revealWebhook = ref(false);
const isSubmitting = ref(false);
const errorMessage = ref("");

const draft = reactive<TargetFormDraft>(createTargetFormDraft(props.target));

const TABS: ReadonlyArray<{ id: TargetFormTab; label: string; icon: IconName }> = [
    { id: "IDENTITY", label: "Identité & Simu", icon: "user" },
    { id: "SIZING", label: "Copie & Sizing", icon: "scale" },
    { id: "RISK_EXIT", label: "Risque & Sortie", icon: "shield" },
    { id: "NOTIFICATIONS", label: "Notifications", icon: "bell" },
];

watch(
    () => props.target,
    (next) => {
        Object.assign(draft, createTargetFormDraft(next));
        activeTab.value = "IDENTITY";
        revealWebhook.value = false;
        errorMessage.value = "";
    }
);

const effectiveSizingMode = computed<SizingMode>(
    () => draft.sizingModeOverride || configStore.config.sizingMode || "PERCENT_BALANCE"
);

const globalDryRun = computed(() => Boolean(configStore.config?.dryRun ?? true));

const asTrimmedText = (value: unknown): string => String(value ?? "").trim();

const estimatedSampleOrder = computed(() => {
    const cfg = configStore.config;
    const weight = Math.max(0.01, Number(draft.weightMultiplier || 1));
    const capText = asTrimmedText(draft.maxUsdcPerTrade);
    const capNum = Number(capText);
    const effectiveCap =
        capText !== "" && Number.isFinite(capNum) && capNum > 0
            ? Math.min(cfg.maxCapPerTradeUsdc, capNum)
            : cfg.maxCapPerTradeUsdc;

    if (effectiveSizingMode.value === "FIXED_USDC") {
        const fixText = asTrimmedText(draft.fixedAmountUsdc);
        const fix =
            fixText !== "" && Number(fixText) > 0 ? Number(fixText) : cfg.fixedTradeAmountUsdc;
        return Math.min(effectiveCap, fix * weight);
    }

    if (effectiveSizingMode.value === "PROPORTIONAL_TO_WHALE") {
        const propText = asTrimmedText(draft.whaleProportionPercent);
        const prop =
            propText !== "" && Number(propText) > 0 ? Number(propText) : cfg.whaleProportionPercent;
        return Math.min(effectiveCap, 250 * (prop / 100) * weight);
    }

    if (effectiveSizingMode.value === "ADAPTIVE") {
        const minText = asTrimmedText(draft.adaptiveMinDisplay);
        const maxText = asTrimmedText(draft.adaptiveMaxDisplay);
        const minPct =
            minText !== "" && Number(minText) > 0 ? Number(minText) : (cfg.adaptiveMinPercent ?? 5);
        const maxPct =
            maxText !== "" && Number(maxText) > 0
                ? Number(maxText)
                : (cfg.adaptiveMaxPercent ?? 20);
        const pct = computeAdaptivePercent(250, minPct, maxPct, cfg.adaptiveThresholdUsdc ?? 250);
        return Math.min(effectiveCap, 250 * (pct / 100) * weight);
    }

    const base = cfg.simulatedBalanceUsdc || 1000;
    const pctText = asTrimmedText(draft.balancePercentDisplay);
    const pctRatio =
        pctText !== "" && Number(pctText) > 0 ? Number(pctText) / 100 : cfg.balancePercentPerTrade;
    return Math.min(effectiveCap, base * pctRatio * weight);
});

const capWarning = computed(() => {
    const capText = asTrimmedText(draft.maxUsdcPerTrade);
    const val = Number(capText);
    if (capText !== "" && !Number.isNaN(val)) {
        if (val > configStore.config.maxCapPerTradeUsdc) {
            return `Votre plafond global par ordre est de ${formatCurrency(configStore.config.maxCapPerTradeUsdc)}. Le bot prendra le plus bas des deux.`;
        }
    }
    return "";
});

async function handleSubmit(): Promise<void> {
    if (
        !permissions.requireAction(isEditMode.value ? "modifier cette cible" : "ajouter une cible")
    ) {
        return;
    }
    errorMessage.value = "";

    const result = validateAndBuildTargetPayload(draft, {
        isEditMode: isEditMode.value,
        globalConfig: {
            minPrice: configStore.config.minPrice,
            maxPrice: configStore.config.maxPrice,
            adaptiveMinPercent: configStore.config.adaptiveMinPercent,
            adaptiveMaxPercent: configStore.config.adaptiveMaxPercent,
        },
    });

    if (!result.valid) {
        errorMessage.value = result.error;
        activeTab.value = result.tab;
        return;
    }

    isSubmitting.value = true;
    try {
        if (isEditMode.value && props.target && result.updatePayload) {
            await targetsStore.updateTarget(props.target.id, result.updatePayload);
        } else if (result.createPayload) {
            await targetsStore.addTarget(result.createPayload);
        }
        toastsStore.pushToast({
            tone: "success",
            title: isEditMode.value ? "Cible mise à jour" : "Nouvelle cible ajoutée",
            message: `« ${draft.alias.trim()} » a été enregistrée.`,
        });
        emit("close");
    } catch (err: unknown) {
        errorMessage.value =
            err instanceof Error ? err.message : "Erreur lors de l'enregistrement de la cible.";
    } finally {
        isSubmitting.value = false;
    }
}
</script>

<template>
  <AppModal
    :title="isEditMode ? 'Paramétrer la Baleine' : 'Traquer une Nouvelle Cible'"
    :subtitle="
      isEditMode
        ? 'Personnalisez ses règles dédiées ou laissez vide pour suivre la config globale'
        : 'Ajoutez un portefeuille Polygon Polymarket et ajustez sa stratégie indépendante'
    "
    :icon="isEditMode ? 'pencil' : 'target'"
    max-width-class="max-w-3xl"
    @close="emit('close')"
  >
    <form @submit.prevent="handleSubmit" novalidate class="space-y-4">
      <div
        v-if="errorMessage"
        role="alert"
        class="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2"
      >
        <AppIcon name="alert-triangle" :size="14" class="shrink-0" />
        <span>{{ errorMessage }}</span>
      </div>

      <!-- Barre d'onglets -->
      <div
        role="tablist"
        aria-label="Sections de configuration de la baleine"
        class="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800"
      >
        <button
          v-for="tab in TABS"
          :id="`target-tab-${tab.id}`"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :aria-controls="`target-panel-${tab.id}`"
          @click="activeTab = tab.id"
          :class="[
            'flex-1 min-w-[130px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer',
            activeTab === tab.id
              ? 'bg-white dark:bg-[#121721] text-rose-600 dark:text-rose-400 shadow-xs border border-rose-500/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white',
          ]"
        >
          <AppIcon :name="tab.icon" :size="14" />
          <span>{{ tab.label }}</span>
        </button>
      </div>

      <!-- ONGLET 1 : Identité & Simu -->
      <div
        v-show="activeTab === 'IDENTITY'"
        id="target-panel-IDENTITY"
        role="tabpanel"
        aria-labelledby="target-tab-IDENTITY"
        class="p-4 rounded-xl bg-slate-50/70 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Adresse Wallet Polygon (0x...) *
            </label>
            <input
              v-model="draft.address"
              type="text"
              required
              :disabled="isEditMode"
              placeholder="0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 font-mono focus:outline-none focus:border-blue-500 disabled:opacity-60"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Alias / Nom d'affichage *
            </label>
            <input
              v-model="draft.alias"
              type="text"
              required
              maxlength="50"
              placeholder="Ex: Whale Elections Alpha"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Adresse Proxy (optionnel)
            </label>
            <input
              v-model="draft.proxyAddress"
              type="text"
              placeholder="0x... (smart-wallet proxy Polymarket)"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 font-mono focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Pseudo Polymarket (optionnel)
            </label>
            <input
              v-model="draft.username"
              type="text"
              maxlength="100"
              placeholder="Ex: polymarket_whale"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div
            class="p-3.5 rounded-xl bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
          >
            <div>
              <div class="text-xs font-semibold text-slate-900 dark:text-white">
                Surveillance active
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Active la détection et réplication des ordres
              </p>
            </div>
            <AppToggle v-model="draft.enabled" active-color="emerald" size="sm" />
          </div>

          <div
            class="p-3.5 rounded-xl bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
          >
            <div>
              <div class="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>Simulation locale / Paper ON/OFF</span>
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Force le passage sur DryRunExecutor pour cette baleine
              </p>
            </div>
            <AppToggle v-model="draft.simulationMode" active-color="amber" size="sm" />
          </div>
        </div>

        <div
          :class="[
            'p-3 rounded-xl border text-[11px] flex items-start gap-2',
            draft.simulationMode
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
              : 'bg-blue-500/10 border-blue-500/30 text-blue-900 dark:text-blue-200',
          ]"
        >
          <AppIcon name="info" :size="14" class="shrink-0 mt-0.5" />
          <div class="space-y-1">
            <div class="flex items-center gap-2 flex-wrap">
              <AppBadge :variant="draft.simulationMode ? 'warning' : 'neutral'" size="xs">
                {{ draft.simulationMode ? "SIMU ON (Isolée)" : "Hérite global" }}
              </AppBadge>
              <span class="font-semibold">
                Mode global serveur : {{ globalDryRun ? "SIMU (Paper)" : "LIVE (USDC réels)" }}
              </span>
            </div>
            <p class="opacity-90 leading-snug">
              {{
                draft.simulationMode
                  ? "Même si le serveur passe en mode LIVE, les trades de cette baleine restent isolés sur DryRunExecutor sans engager d'USDC réels."
                  : globalDryRun
                    ? "Le mode global est actuellement en simulation (Dry-Run). Cette baleine suivra automatiquement les bascules globales."
                    : "Attention : le serveur est en mode LIVE. Les trades de cette baleine exécuteront des ordres réels sur Polymarket."
              }}
            </p>
          </div>
        </div>
      </div>

      <!-- ONGLET 2 : Copie & Sizing -->
      <div
        v-show="activeTab === 'SIZING'"
        id="target-panel-SIZING"
        role="tabpanel"
        aria-labelledby="target-tab-SIZING"
        class="p-4 rounded-xl bg-slate-50/70 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3.5"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-xs font-bold text-slate-900 dark:text-white">
            Dimensionnement des mises (laisser vide = hériter du global)
          </div>
          <AppBadge variant="info" size="xs">
            Ordre estimé : ~{{ formatCurrency(estimatedSampleOrder) }}
          </AppBadge>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Mode de taille d'ordre
            </label>
            <select
              v-model="draft.sizingModeOverride"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="">Hériter du global ({{ configStore.config.sizingMode }})</option>
              <option value="PERCENT_BALANCE">% de votre cash (PERCENT_BALANCE)</option>
              <option value="FIXED_USDC">Montant fixe ($) (FIXED_USDC)</option>
              <option value="PROPORTIONAL_TO_WHALE">% de sa mise (PROPORTIONAL_TO_WHALE)</option>
              <option value="ADAPTIVE">Adaptatif selon mise baleine (ADAPTIVE)</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Multiplicateur de confiance (0.01x – 10x)
            </label>
            <input
              v-model.number="draft.weightMultiplier"
              type="number"
              step="0.05"
              min="0.01"
              max="10.0"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div v-if="effectiveSizingMode === 'PERCENT_BALANCE'">
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              % du cash par trade (0.1% – 20%)
            </label>
            <input
              v-model="draft.balancePercentDisplay"
              type="number"
              min="0.1"
              max="20"
              step="0.1"
              :placeholder="`Défaut global (${(configStore.config.balancePercentPerTrade * 100).toFixed(1)}%)`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div v-if="effectiveSizingMode === 'FIXED_USDC'">
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Montant fixe dédié ($)
            </label>
            <input
              v-model="draft.fixedAmountUsdc"
              type="number"
              min="1"
              step="1"
              :placeholder="`Défaut global ($${configStore.config.fixedTradeAmountUsdc})`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div v-if="effectiveSizingMode === 'PROPORTIONAL_TO_WHALE'">
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Proportion de sa mise (0.1% – 1000%)
            </label>
            <input
              v-model="draft.whaleProportionPercent"
              type="number"
              min="0.1"
              max="1000"
              step="0.5"
              :placeholder="`Défaut global (${configStore.config.whaleProportionPercent}%)`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div v-if="effectiveSizingMode === 'ADAPTIVE'" class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Adaptatif min (% · 0.1–100)
              </label>
              <input
                v-model="draft.adaptiveMinDisplay"
                type="number"
                min="0.1"
                max="100"
                step="0.1"
                :placeholder="`Global (${configStore.config.adaptiveMinPercent ?? 5}%)`"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Adaptatif max (% · 0.1–100)
              </label>
              <input
                v-model="draft.adaptiveMaxDisplay"
                type="number"
                min="0.1"
                max="100"
                step="0.1"
                :placeholder="`Global (${configStore.config.adaptiveMaxPercent ?? 20}%)`"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Plafond max par ordre ($)
            </label>
            <input
              v-model="draft.maxUsdcPerTrade"
              type="number"
              step="1"
              min="1"
              :placeholder="`Défaut global ($${configStore.config.maxCapPerTradeUsdc})`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
            <p v-if="capWarning" class="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
              {{ capWarning }}
            </p>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Plancher minimum d'ordre ($ · 0 = off)
            </label>
            <input
              v-model="draft.minTradeSizeUsdc"
              type="number"
              min="0"
              step="0.5"
              :placeholder="`Défaut global ($${configStore.config.minTradeSizeUsdc})`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Comportement sous le plancher
            </label>
            <select
              v-model="draft.minTradeBehavior"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="">Hériter du global ({{ configStore.config.minTradeBehavior }})</option>
              <option value="CLAMP_TO_MIN">Forcer au minimum (CLAMP_TO_MIN)</option>
              <option value="SKIP">Ignorer le trade (SKIP)</option>
            </select>
          </div>
        </div>
      </div>

      <!-- ONGLET 3 : Risque & Sortie -->
      <div
        v-show="activeTab === 'RISK_EXIT'"
        id="target-panel-RISK_EXIT"
        role="tabpanel"
        aria-labelledby="target-tab-RISK_EXIT"
        class="p-4 rounded-xl bg-slate-50/70 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3.5"
      >
        <div class="text-xs font-bold text-slate-900 dark:text-white">
          Garde-fous dédiés, slippage, cooldown et stratégie de sortie
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Slippage maximum toléré (% · 0.1 – 25)
            </label>
            <input
              v-model="draft.maxSlippagePercent"
              type="number"
              min="0.1"
              max="25"
              step="0.1"
              :placeholder="`Défaut global (${configStore.config.maxSlippagePercent}%)`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Rejeter si carnet CLOB indisponible
            </label>
            <select
              v-model="draft.rejectWhenOrderbookUnavailable"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="INHERIT">
                Hériter du global ({{ configStore.config.rejectWhenOrderbookUnavailable ? "Oui" : "Non" }})
              </option>
              <option value="YES">Oui (strict)</option>
              <option value="NO">Non (utiliser le prix baleine)</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Cooldown anti-rafale (secondes · 0 – 86400)
            </label>
            <input
              v-model="draft.buyCooldownSeconds"
              type="number"
              min="0"
              max="86400"
              step="1"
              :placeholder="`Défaut global (${configStore.config.buyCooldownSeconds}s)`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
            <div class="flex flex-wrap gap-1 mt-1">
              <button
                type="button"
                @click="draft.buyCooldownSeconds = ''"
                class="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-mono hover:border-blue-500 cursor-pointer"
              >
                Global
              </button>
              <button
                v-for="sec in [0, 15, 60, 300]"
                :key="sec"
                type="button"
                @click="draft.buyCooldownSeconds = String(sec)"
                class="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-mono hover:border-blue-500 cursor-pointer"
              >
                {{ sec }}s
              </button>
            </div>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Budget total max sur cette baleine ($ · 0 = illimité)
            </label>
            <input
              v-model="draft.maxExposureUsdc"
              type="number"
              step="10"
              min="0"
              :placeholder="`Défaut global ($${configStore.config.maxExposurePerTargetUsdc})`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Ignorer ses trades sous ($)
            </label>
            <input
              v-model="draft.minWhaleTradeUsdc"
              type="number"
              step="5"
              min="0"
              :placeholder="`Défaut global ($${configStore.config.minWhaleTradeUsdc})`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Autoriser le renforcement (DCA marché ouvert)
            </label>
            <select
              v-model="draft.allowMarketAccumulation"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="INHERIT">
                Hériter du global ({{ configStore.config.allowMarketAccumulation ? "Oui" : "Non" }})
              </option>
              <option value="YES">Oui (autoriser DCA)</option>
              <option value="NO">Non (1 achat max / marché)</option>
            </select>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Cote min ($)
              </label>
              <input
                v-model="draft.minPrice"
                type="number"
                step="0.01"
                min="0.01"
                max="0.98"
                :placeholder="`${configStore.config.minPrice}`"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Cote max ($)
              </label>
              <input
                v-model="draft.maxPrice"
                type="number"
                step="0.01"
                min="0.02"
                max="0.99"
                :placeholder="`${configStore.config.maxPrice}`"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Copier ses ventes (SELL)
            </label>
            <select
              v-model="draft.copySellMode"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="INHERIT">
                Hériter du global ({{ configStore.config.copySellOrders ? "Oui" : "Non" }})
              </option>
              <option value="YES">Toujours copier ses ventes</option>
              <option value="NO">Ne jamais copier ses ventes (hold)</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Stratégie de sortie (SELL)
            </label>
            <select
              v-model="draft.sellExitStrategy"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="">Hériter du global ({{ configStore.config.sellExitStrategy }})</option>
              <option value="FULL_EXIT">Liquider 100% (FULL_EXIT)</option>
              <option value="FIXED_PERCENT">Pourcentage fixe (FIXED_PERCENT)</option>
              <option value="PROPORTIONAL">Ratio baleine (PROPORTIONAL)</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              % de sortie si FIXED_PERCENT (1 – 100%)
            </label>
            <input
              v-model="draft.sellExitPercent"
              type="number"
              min="1"
              max="100"
              step="1"
              :placeholder="`Défaut global (${configStore.config.sellExitPercent}%)`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Auto-Redeem des gains résolus
            </label>
            <select
              v-model="draft.autoRedeemMode"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="INHERIT">
                Hériter du global ({{ configStore.config.autoRedeemEnabled ? "Oui" : "Non" }})
              </option>
              <option value="YES">Activé pour cette cible</option>
              <option value="NO">Désactivé pour cette cible</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Slippage favorable max (% · 0–100)
            </label>
            <input
              v-model="draft.maxNegativeSlippagePercent"
              type="number"
              min="0"
              max="100"
              step="0.5"
              :placeholder="`Défaut global (${configStore.config.maxNegativeSlippagePercent ?? 5}%)`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Horizon max avant résolution (jours · 0 = illimité)
            </label>
            <input
              v-model="draft.maxResolutionDays"
              type="number"
              min="0"
              max="3650"
              step="1"
              :placeholder="`Défaut global (${configStore.config.maxResolutionDays ?? 0}j)`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Type d'exécution BUY (CLOB)
            </label>
            <select
              v-model="draft.orderExecutionType"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="">
                Hériter du global ({{ configStore.config.orderExecutionType ?? "FAK" }})
              </option>
              <option value="FAK">FAK (Exécution immédiate partielle autorisée)</option>
              <option value="FOK">FOK (Tout ou rien immédiat)</option>
              <option value="GTC">GTC (Maker passif au carnet)</option>
            </select>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Take Profit (% · 0 = off)
              </label>
              <input
                v-model="draft.takeProfitPercent"
                type="number"
                min="0"
                max="1000"
                step="1"
                :placeholder="`Global (${configStore.config.takeProfitPercent ?? 0}%)`"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Stop Loss (% · 0 = off)
              </label>
              <input
                v-model="draft.stopLossPercent"
                type="number"
                min="0"
                max="99"
                step="1"
                :placeholder="`Global (${configStore.config.stopLossPercent ?? 0}%)`"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Trailing Stop (% · 0 = off)
              </label>
              <input
                v-model="draft.trailingStopPercent"
                type="number"
                min="0"
                max="99"
                step="1"
                :placeholder="`Global (${configStore.config.trailingStopPercent ?? 0}%)`"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Durée max détention (h · 0 = off)
              </label>
              <input
                v-model="draft.maxHoldHours"
                type="number"
                min="0"
                max="8760"
                step="1"
                :placeholder="`Global (${configStore.config.maxHoldHours ?? 0}h)`"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono"
              />
            </div>
          </div>
        </div>

        <div class="pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div class="text-xs font-semibold text-slate-900 dark:text-white">
              Protéger contre l'auto-désactivation par Score Baleine
            </div>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              Empêche le moteur de scoring de mettre cette cible en pause automatiquement.
            </p>
          </div>
          <AppToggle v-model="draft.autoScoringExcluded" active-color="indigo" size="sm" />
        </div>
      </div>

      <!-- ONGLET 4 : Notifications -->
      <div
        v-show="activeTab === 'NOTIFICATIONS'"
        id="target-panel-NOTIFICATIONS"
        role="tabpanel"
        aria-labelledby="target-tab-NOTIFICATIONS"
        class="p-4 rounded-xl bg-slate-50/70 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div
            class="p-3.5 rounded-xl bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
          >
            <div>
              <div class="text-xs font-semibold text-slate-900 dark:text-white">
                Notifications Web (cloche & push)
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Active les alertes navigateur et l'historique cloche
              </p>
            </div>
            <AppToggle v-model="draft.notifications.webEnabled" active-color="emerald" size="sm" />
          </div>

          <div
            class="p-3.5 rounded-xl bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
          >
            <div>
              <div class="text-xs font-semibold text-slate-900 dark:text-white">
                Alertes Discord
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Envoie les notifications vers le webhook dédié ou global
              </p>
            </div>
            <AppToggle v-model="draft.notifications.discordEnabled" active-color="blue" size="sm" />
          </div>
        </div>

        <div class="space-y-2">
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Événements déclencheurs pour cette baleine
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div
              class="flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800"
            >
              <span class="text-xs text-slate-700 dark:text-slate-300">Achats répliqués (BUY)</span>
              <AppToggle v-model="draft.notifications.notifyOnBuy" size="sm" />
            </div>
            <div
              class="flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800"
            >
              <span class="text-xs text-slate-700 dark:text-slate-300">Ventes répliquées (SELL)</span>
              <AppToggle v-model="draft.notifications.notifyOnSell" size="sm" />
            </div>
            <div
              class="flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800"
            >
              <span class="text-xs text-slate-700 dark:text-slate-300">Trades rejetés (Garde-fou)</span>
              <AppToggle v-model="draft.notifications.notifyOnReject" size="sm" />
            </div>
            <div
              class="flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800"
            >
              <span class="text-xs text-slate-700 dark:text-slate-300">Positions clôturées & rachats</span>
              <AppToggle v-model="draft.notifications.notifyOnClose" size="sm" />
            </div>
          </div>
        </div>

        <!-- Webhook Discord dédié (secret chiffré côté API) -->
        <div
          class="p-3.5 rounded-xl bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800 space-y-2.5"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
              <AppIcon name="webhook" :size="14" class="text-indigo-500" />
              <span>Webhook Discord dédié (optionnel)</span>
            </div>

            <AppBadge
              :variant="draft.notifications.hasCustomDiscordWebhook ? 'success' : 'neutral'"
              size="xs"
            >
              {{
                draft.notifications.hasCustomDiscordWebhook
                  ? "Webhook dédié configuré"
                  : "Hérite des webhooks globaux"
              }}
            </AppBadge>
          </div>

          <div class="relative">
            <input
              v-model="draft.notifications.discordWebhookUrl"
              :type="revealWebhook ? 'text' : 'password'"
              autocomplete="off"
              spellcheck="false"
              :disabled="draft.notifications.clearDiscordWebhook"
              :placeholder="
                draft.notifications.hasCustomDiscordWebhook
                  ? 'Laisser vide pour conserver le webhook actuel'
                  : 'https://discord.com/api/webhooks/...'
              "
              class="w-full pl-3 pr-10 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-white placeholder:text-slate-400 disabled:opacity-50 focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              :disabled="draft.notifications.clearDiscordWebhook"
              @click="revealWebhook = !revealWebhook"
              aria-label="Afficher ou masquer l'URL du webhook"
              class="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer disabled:opacity-40"
            >
              <AppIcon :name="revealWebhook ? 'eye-off' : 'eye'" :size="14" />
            </button>
          </div>

          <label
            v-if="isEditMode && draft.notifications.hasCustomDiscordWebhook"
            class="inline-flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400 cursor-pointer"
          >
            <input
              v-model="draft.notifications.clearDiscordWebhook"
              type="checkbox"
              class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            <span>Supprimer le webhook dédié et revenir aux webhooks globaux</span>
          </label>

          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            L'URL est chiffrée en base de données (AES-256-GCM) et n'est jamais renvoyée en clair dans l'interface.
          </p>
        </div>
      </div>

      <div class="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
        <button
          type="button"
          @click="emit('close')"
          class="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          Annuler
        </button>
        <button
          type="submit"
          :disabled="isSubmitting || !canOperate"
          class="px-5 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition disabled:opacity-50 disabled:cursor-not-allowed shadow-sm cursor-pointer inline-flex items-center gap-1.5"
        >
          <AppIcon v-if="isSubmitting" name="refresh-cw" :size="13" class="animate-spin" />
          <span>
            {{
              isSubmitting
                ? "Enregistrement..."
                : isEditMode
                  ? "Enregistrer les modifications"
                  : "Activer la surveillance"
            }}
          </span>
        </button>
      </div>
    </form>
  </AppModal>
</template>
