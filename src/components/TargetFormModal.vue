<script setup lang="ts">
import type { SizingMode, TargetTrader } from "@lotso-trading/shared";
import { computed, ref, watch } from "vue";
import { usePermissions } from "../composables/use-permissions.ts";
import { useConfigStore } from "../stores/use-config.store.ts";
import { useTargetsStore } from "../stores/use-targets.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import { formatCurrency } from "../utils/formatters.ts";
import AppIcon from "./ui/AppIcon.vue";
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

const address = ref(props.target?.address ?? "");
const alias = ref(props.target?.alias ?? "");
const proxyAddress = ref(props.target?.proxyAddress ?? "");
const weightMultiplier = ref(props.target?.weightMultiplier ?? 1.0);
const maxUsdcPerTrade = ref<string>(
    props.target?.maxUsdcPerTrade !== undefined ? String(props.target.maxUsdcPerTrade) : ""
);
const sizingModeOverride = ref<"" | SizingMode>(props.target?.sizingModeOverride ?? "");
const fixedAmountUsdc = ref<string>(
    props.target?.fixedAmountUsdc !== undefined ? String(props.target.fixedAmountUsdc) : ""
);
const maxExposureUsdc = ref<string>(
    props.target?.maxExposureUsdc !== undefined ? String(props.target.maxExposureUsdc) : ""
);
const minWhaleTradeUsdc = ref<string>(
    props.target?.minWhaleTradeUsdc !== undefined ? String(props.target.minWhaleTradeUsdc) : ""
);
const copySellMode = ref<"INHERIT" | "YES" | "NO">(
    props.target?.copySellOrders === undefined
        ? "INHERIT"
        : props.target.copySellOrders
          ? "YES"
          : "NO"
);
const minPrice = ref<string>(
    props.target?.minPrice !== undefined ? String(props.target.minPrice) : ""
);
const maxPrice = ref<string>(
    props.target?.maxPrice !== undefined ? String(props.target.maxPrice) : ""
);
const enabled = ref(props.target?.enabled ?? true);

const isSubmitting = ref(false);
const errorMessage = ref("");

watch(
    () => props.target,
    (next) => {
        address.value = next?.address ?? "";
        alias.value = next?.alias ?? "";
        proxyAddress.value = next?.proxyAddress ?? "";
        weightMultiplier.value = next?.weightMultiplier ?? 1.0;
        maxUsdcPerTrade.value =
            next?.maxUsdcPerTrade !== undefined ? String(next.maxUsdcPerTrade) : "";
        sizingModeOverride.value = next?.sizingModeOverride ?? "";
        fixedAmountUsdc.value =
            next?.fixedAmountUsdc !== undefined ? String(next.fixedAmountUsdc) : "";
        maxExposureUsdc.value =
            next?.maxExposureUsdc !== undefined ? String(next.maxExposureUsdc) : "";
        minWhaleTradeUsdc.value =
            next?.minWhaleTradeUsdc !== undefined ? String(next.minWhaleTradeUsdc) : "";
        copySellMode.value =
            next?.copySellOrders === undefined ? "INHERIT" : next.copySellOrders ? "YES" : "NO";
        minPrice.value = next?.minPrice !== undefined ? String(next.minPrice) : "";
        maxPrice.value = next?.maxPrice !== undefined ? String(next.maxPrice) : "";
        enabled.value = next?.enabled ?? true;
        errorMessage.value = "";
    }
);

const effectiveSizingMode = computed<SizingMode>(
    () => sizingModeOverride.value || configStore.config.sizingMode || "PERCENT_BALANCE"
);

const estimatedSampleOrder = computed(() => {
    const cfg = configStore.config;
    const weight = Math.max(0.01, Number(weightMultiplier.value || 1));
    const capNum = Number(maxUsdcPerTrade.value);
    const effectiveCap =
        maxUsdcPerTrade.value.trim() !== "" && !Number.isNaN(capNum) && capNum > 0
            ? Math.min(cfg.maxCapPerTradeUsdc, capNum)
            : cfg.maxCapPerTradeUsdc;
    if (effectiveSizingMode.value === "FIXED_USDC") {
        const fix =
            fixedAmountUsdc.value.trim() !== "" && Number(fixedAmountUsdc.value) > 0
                ? Number(fixedAmountUsdc.value)
                : cfg.fixedTradeAmountUsdc;
        return Math.min(effectiveCap, fix * weight);
    }
    if (effectiveSizingMode.value === "PROPORTIONAL_TO_WHALE") {
        return Math.min(effectiveCap, 250 * (cfg.whaleProportionPercent / 100) * weight);
    }
    const base = cfg.simulatedBalanceUsdc || 1000;
    return Math.min(effectiveCap, base * cfg.balancePercentPerTrade * weight);
});

const capWarning = computed(() => {
    const val = Number(maxUsdcPerTrade.value);
    if (maxUsdcPerTrade.value.trim() !== "" && !Number.isNaN(val)) {
        if (val > configStore.config.maxCapPerTradeUsdc) {
            return `Votre plafond global par ordre est de ${formatCurrency(configStore.config.maxCapPerTradeUsdc)}. Le bot prendra le plus bas des deux.`;
        }
    }
    return "";
});

function parseOptionalNumberField(
    raw: string,
    label: string,
    min: number,
    max?: number,
    allowZero = true
): { ok: true; value: number | null | undefined } | { ok: false; error: string } {
    const trimmed = raw.trim();
    if (trimmed === "") {
        return { ok: true, value: isEditMode.value ? null : undefined };
    }
    const num = Number(trimmed);
    const invalidMin = allowZero ? num < min : num <= min;
    if (Number.isNaN(num) || invalidMin || (max !== undefined && num > max)) {
        return {
            ok: false,
            error:
                max !== undefined
                    ? `${label} doit être compris entre ${min} et ${max}.`
                    : `${label} doit être supérieur${allowZero ? " ou égal" : ""} à ${min}.`,
        };
    }
    return { ok: true, value: num };
}

async function handleSubmit(): Promise<void> {
    if (
        !permissions.requireAction(isEditMode.value ? "modifier cette cible" : "ajouter une cible")
    ) {
        return;
    }
    errorMessage.value = "";

    const trimmedAlias = alias.value.trim();
    if (!trimmedAlias) {
        errorMessage.value = "L'alias du trader est obligatoire.";
        return;
    }

    const trimmedProxy = proxyAddress.value.trim();
    if (trimmedProxy && !/^0x[a-fA-F0-9]{40}$/.test(trimmedProxy)) {
        errorMessage.value =
            "L'adresse proxy doit débuter par 0x suivi de 40 caractères hexadécimaux.";
        return;
    }

    const parsedWeight = Number(weightMultiplier.value);
    if (Number.isNaN(parsedWeight) || parsedWeight < 0.01 || parsedWeight > 10) {
        errorMessage.value = "Le multiplicateur de poids doit être compris entre 0.01 et 10.";
        return;
    }

    const capRes = parseOptionalNumberField(
        maxUsdcPerTrade.value,
        "Plafond max par ordre",
        0,
        undefined,
        false
    );
    if (!capRes.ok) {
        errorMessage.value = capRes.error;
        return;
    }

    const fixedRes = parseOptionalNumberField(
        fixedAmountUsdc.value,
        "Montant fixe USDC",
        0,
        undefined,
        false
    );
    if (!fixedRes.ok) {
        errorMessage.value = fixedRes.error;
        return;
    }

    const maxExpRes = parseOptionalNumberField(
        maxExposureUsdc.value,
        "Budget max dédié",
        0,
        undefined,
        true
    );
    if (!maxExpRes.ok) {
        errorMessage.value = maxExpRes.error;
        return;
    }

    const minWhaleRes = parseOptionalNumberField(
        minWhaleTradeUsdc.value,
        "Trade min baleine",
        0,
        undefined,
        true
    );
    if (!minWhaleRes.ok) {
        errorMessage.value = minWhaleRes.error;
        return;
    }

    const minPriceRes = parseOptionalNumberField(minPrice.value, "Cote min", 0.01, 0.98, true);
    if (!minPriceRes.ok) {
        errorMessage.value = minPriceRes.error;
        return;
    }

    const maxPriceRes = parseOptionalNumberField(maxPrice.value, "Cote max", 0.02, 0.99, true);
    if (!maxPriceRes.ok) {
        errorMessage.value = maxPriceRes.error;
        return;
    }

    const effMinP =
        typeof minPriceRes.value === "number" ? minPriceRes.value : configStore.config.minPrice;
    const effMaxP =
        typeof maxPriceRes.value === "number" ? maxPriceRes.value : configStore.config.maxPrice;
    if (effMinP >= effMaxP) {
        errorMessage.value = `La cote minimale (${effMinP.toFixed(2)}) doit être inférieure à la cote maximale (${effMaxP.toFixed(2)}).`;
        return;
    }

    const resolvedCopySell =
        copySellMode.value === "INHERIT"
            ? isEditMode.value
                ? null
                : undefined
            : copySellMode.value === "YES";

    const resolvedSizingMode =
        sizingModeOverride.value === ""
            ? isEditMode.value
                ? null
                : undefined
            : sizingModeOverride.value;

    isSubmitting.value = true;
    try {
        if (isEditMode.value && props.target) {
            await targetsStore.updateTarget(props.target.id, {
                alias: trimmedAlias,
                proxyAddress: trimmedProxy ? trimmedProxy : null,
                weightMultiplier: parsedWeight,
                maxUsdcPerTrade: capRes.value,
                sizingModeOverride: resolvedSizingMode,
                fixedAmountUsdc: fixedRes.value,
                maxExposureUsdc: maxExpRes.value,
                minWhaleTradeUsdc: minWhaleRes.value,
                copySellOrders: resolvedCopySell,
                minPrice: minPriceRes.value,
                maxPrice: maxPriceRes.value,
                enabled: enabled.value,
            });
        } else {
            const trimmedAddress = address.value.trim();
            if (!/^0x[a-fA-F0-9]{40}$/.test(trimmedAddress)) {
                errorMessage.value =
                    "L'adresse Polygon doit débuter par 0x suivi de 40 caractères hexadécimaux.";
                isSubmitting.value = false;
                return;
            }
            await targetsStore.addTarget({
                address: trimmedAddress,
                alias: trimmedAlias,
                proxyAddress: trimmedProxy || undefined,
                weightMultiplier: parsedWeight,
                maxUsdcPerTrade: typeof capRes.value === "number" ? capRes.value : undefined,
                sizingModeOverride:
                    typeof resolvedSizingMode === "string" ? resolvedSizingMode : undefined,
                fixedAmountUsdc: typeof fixedRes.value === "number" ? fixedRes.value : undefined,
                maxExposureUsdc: typeof maxExpRes.value === "number" ? maxExpRes.value : undefined,
                minWhaleTradeUsdc:
                    typeof minWhaleRes.value === "number" ? minWhaleRes.value : undefined,
                copySellOrders:
                    typeof resolvedCopySell === "boolean" ? resolvedCopySell : undefined,
                minPrice: typeof minPriceRes.value === "number" ? minPriceRes.value : undefined,
                maxPrice: typeof maxPriceRes.value === "number" ? maxPriceRes.value : undefined,
                enabled: enabled.value,
            });
        }
        toastsStore.pushToast({
            tone: "success",
            title: isEditMode.value ? "Cible mise à jour" : "Nouvelle cible ajoutée",
            message: `« ${trimmedAlias} » a été enregistrée.`,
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
        : 'Ajoutez un portefeuille Polygon Polymarket et ajustez sa stratégie'
    "
    :icon="isEditMode ? 'pencil' : 'target'"
    max-width-class="max-w-2xl"
    @close="emit('close')"
  >
    <form @submit.prevent="handleSubmit" class="space-y-4">
      <div
        v-if="errorMessage"
        class="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2"
      >
        <AppIcon name="alert-triangle" :size="14" />
        <span>{{ errorMessage }}</span>
      </div>

      <!-- Bloc 1 : Identité -->
      <div class="p-4 rounded-xl bg-slate-50/70 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3">
        <div class="text-xs font-bold text-slate-900 dark:text-white">Identité du Trader</div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Adresse Wallet Polygon (0x...) *
            </label>
            <input
              v-model="address"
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
              v-model="alias"
              type="text"
              required
              maxlength="50"
              placeholder="Ex: Whale Elections Alpha"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div>
          <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Adresse Proxy (optionnel)
          </label>
          <input
            v-model="proxyAddress"
            type="text"
            placeholder="0x... (uniquement si les trades partent d'un smart-wallet proxy Polymarket)"
            class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 font-mono focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      <!-- Bloc 2 : Stratégie personnalisée -->
      <div class="p-4 rounded-xl bg-slate-50/70 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-xs font-bold text-slate-900 dark:text-white">
            Règles Personnalisées (laisser vide = règle globale)
          </div>
          <span class="text-[11px] font-mono text-blue-600 dark:text-blue-400">
            Ordre estimé : ~{{ formatCurrency(estimatedSampleOrder) }}
          </span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Mode de taille d'ordre
            </label>
            <select
              v-model="sizingModeOverride"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="">Hériter du global ({{ configStore.config.sizingMode }})</option>
              <option value="PERCENT_BALANCE">% de votre cash</option>
              <option value="FIXED_USDC">Montant fixe ($)</option>
              <option value="PROPORTIONAL_TO_WHALE">% de sa mise</option>
            </select>
          </div>

          <div v-if="effectiveSizingMode === 'FIXED_USDC'">
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Montant fixe dédié ($)
            </label>
            <input
              v-model="fixedAmountUsdc"
              type="number"
              min="1"
              step="1"
              :placeholder="`Défaut global ($${configStore.config.fixedTradeAmountUsdc})`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Multiplicateur de confiance (0.01x – 10x)
            </label>
            <input
              v-model.number="weightMultiplier"
              type="number"
              step="0.05"
              min="0.01"
              max="10.0"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
            <p class="text-[10px] text-slate-400 mt-0.5">
              Ex: 0.5x = moitié moins que normal · 2.0x = mise doublée.
            </p>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Plafond max par ordre ($)
            </label>
            <input
              v-model="maxUsdcPerTrade"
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
              Budget total max sur cette baleine ($ · 0 = illimité)
            </label>
            <input
              v-model="maxExposureUsdc"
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
              v-model="minWhaleTradeUsdc"
              type="number"
              step="5"
              min="0"
              :placeholder="`Défaut global ($${configStore.config.minWhaleTradeUsdc})`"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Copier ses ventes (SELL)
            </label>
            <select
              v-model="copySellMode"
              class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="INHERIT">
                Hériter du global ({{ configStore.config.copySellOrders ? "Oui" : "Non" }})
              </option>
              <option value="YES">Toujours copier ses ventes</option>
              <option value="NO">Ne jamais copier ses ventes (hold)</option>
            </select>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Cote min ($)
              </label>
              <input
                v-model="minPrice"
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
                v-model="maxPrice"
                type="number"
                step="0.01"
                min="0.02"
                max="0.99"
                :placeholder="`${configStore.config.maxPrice}`"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono"
              />
            </div>
          </div>
        </div>
      </div>

      <div
        class="p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 flex items-center justify-between"
      >
        <div>
          <div class="text-xs font-semibold text-slate-900 dark:text-white">
            Surveillance active
          </div>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            Active la réplication des ordres pour cette baleine
          </p>
        </div>
        <AppToggle v-model="enabled" active-color="emerald" size="sm" />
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
