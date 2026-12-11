<script setup lang="ts">
import type { PolymarketSignatureType } from "@lotso-trading/shared";
import { computed, onMounted, reactive, ref } from "vue";
import SystemConfigSecretField from "../components/SystemConfigSecretField.vue";
import AppBadge from "../components/ui/AppBadge.vue";
import AppConfirmModal from "../components/ui/AppConfirmModal.vue";
import AppIcon from "../components/ui/AppIcon.vue";
import AppPageHeader from "../components/ui/AppPageHeader.vue";
import AppToggle from "../components/ui/AppToggle.vue";
import {
    buildSystemConfigPatch,
    createSystemConfigDraft,
    getSecretFieldStatus,
    type SecretFieldStatus,
    type SecretSystemConfigKey,
    type SystemConfigFormDraft,
    useSystemConfigStore,
} from "../stores/use-system-config.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import { formatTimestampDateTime } from "../utils/formatters.ts";

interface SecretFieldMeta {
    key: SecretSystemConfigKey;
    label: string;
    hint: string;
    emptyPlaceholder: string;
}

const POLYMARKET_SECRET_FIELDS: readonly SecretFieldMeta[] = [
    {
        key: "polymarketPrivateKey",
        label: "Clé privée Polymarket",
        hint: "64 caractères hexadécimaux (avec ou sans préfixe 0x). Chiffrée en AES-256-GCM.",
        emptyPlaceholder: "0x...",
    },
    {
        key: "polymarketFunderAddress",
        label: "Adresse Funder (Proxy / Gnosis Safe)",
        hint: "Adresse Polygon détenant les fonds USDC sur Polymarket.",
        emptyPlaceholder: "0x...",
    },
    {
        key: "polymarketRelayerApiKey",
        label: "Clé API Relayer",
        hint: "Clé optionnelle pour les opérations gasless via Relayer Polymarket.",
        emptyPlaceholder: "Saisir la clé API Relayer...",
    },
    {
        key: "polymarketBuilderApiKey",
        label: "Builder API Key",
        hint: "Identifiant Builder Polymarket pour le routage des ordres.",
        emptyPlaceholder: "Saisir la Builder API Key...",
    },
    {
        key: "polymarketBuilderSecret",
        label: "Builder Secret",
        hint: "Secret HMAC Builder (non affiché une fois enregistré).",
        emptyPlaceholder: "Saisir le Builder Secret...",
    },
    {
        key: "polymarketBuilderPassphrase",
        label: "Builder Passphrase",
        hint: "Phrase secrète Builder (non affichée une fois enregistrée).",
        emptyPlaceholder: "Saisir la Builder Passphrase...",
    },
];

const DISCORD_SECRET_FIELDS: readonly SecretFieldMeta[] = [
    {
        key: "discordBuyWebhookUrl",
        label: "Webhook Discord — Achats (BUY)",
        hint: "Canal dédié aux notifications d'exécution à l'achat.",
        emptyPlaceholder: "https://discord.com/api/webhooks/...",
    },
    {
        key: "discordSellWebhookUrl",
        label: "Webhook Discord — Ventes (SELL)",
        hint: "Canal dédié aux notifications de sortie ou vente copiée.",
        emptyPlaceholder: "https://discord.com/api/webhooks/...",
    },
    {
        key: "discordClosedPositionsWebhookUrl",
        label: "Webhook Discord — Positions Clôturées",
        hint: "Canal pour les résolutions de marché et bilans de position.",
        emptyPlaceholder: "https://discord.com/api/webhooks/...",
    },
    {
        key: "discordAutoRedeemWebhookUrl",
        label: "Webhook Discord — Auto-Redeem",
        hint: "Canal dédié aux rachats on-chain CTF gagnants.",
        emptyPlaceholder: "https://discord.com/api/webhooks/...",
    },
    {
        key: "discordWebhookUrl",
        label: "Webhook Discord Global (Fallback)",
        hint: "Utilisé par défaut si un canal spécialisé n'est pas configuré.",
        emptyPlaceholder: "https://discord.com/api/webhooks/...",
    },
];

const POLYGON_WS_SECRET_META: SecretFieldMeta = {
    key: "polygonWsRpcUrl",
    label: "Polygon WebSocket RPC URL",
    hint: "URL ws:// ou wss:// utilisée pour l'écoute temps réel Polygon (optionnel).",
    emptyPlaceholder: "wss://polygon-mainnet.g.alchemy.com/v2/...",
};

const systemConfigStore = useSystemConfigStore();
const toastsStore = useToastsStore();

const draft = reactive<SystemConfigFormDraft>(createSystemConfigDraft(null));
const revealedSecrets = reactive<Partial<Record<SecretSystemConfigKey, boolean>>>({});
const fieldErrors = ref<Partial<Record<keyof SystemConfigFormDraft, string>>>({});
const formError = ref<string | null>(null);
const saveConfirmOpen = ref(false);
const reloadConfirmOpen = ref(false);

function applyDraftFromStore(): void {
    const fresh = createSystemConfigDraft(systemConfigStore.config);
    Object.assign(draft, fresh);
    for (const key of Object.keys(revealedSecrets) as SecretSystemConfigKey[]) {
        delete revealedSecrets[key];
    }
    fieldErrors.value = {};
    formError.value = null;
}

const currentPatchPreview = computed(() => buildSystemConfigPatch(systemConfigStore.config, draft));

const isDirty = computed(() => {
    if (!systemConfigStore.config) return false;
    return currentPatchPreview.value.valid ? currentPatchPreview.value.hasChanges : true;
});

const pendingChangesCount = computed(() => {
    if (!systemConfigStore.config) return 0;
    return currentPatchPreview.value.valid ? currentPatchPreview.value.changedCount : 0;
});

const clearedSecretLabels = computed(() => {
    const allMeta: SecretFieldMeta[] = [
        ...POLYMARKET_SECRET_FIELDS,
        POLYGON_WS_SECRET_META,
        ...DISCORD_SECRET_FIELDS,
    ];
    return allMeta.filter((m) => draft[m.key].clear).map((m) => m.label);
});

function getStatus(key: SecretSystemConfigKey): SecretFieldStatus {
    return getSecretFieldStatus(systemConfigStore.config, key);
}

function toggleRevealSecret(key: SecretSystemConfigKey): void {
    revealedSecrets[key] = !revealedSecrets[key];
}

function toggleClearSecret(key: SecretSystemConfigKey): void {
    const nextClear = !draft[key].clear;
    draft[key].clear = nextClear;
    if (nextClear) {
        draft[key].value = "";
        revealedSecrets[key] = false;
    }
}

async function fetchAndReset(): Promise<boolean> {
    try {
        await systemConfigStore.fetchConfig();
        applyDraftFromStore();
        return !systemConfigStore.error;
    } catch {
        // Erreur déjà portée par systemConfigStore.error
        return false;
    }
}

function handleReloadClick(): void {
    if (isDirty.value) {
        reloadConfirmOpen.value = true;
        return;
    }
    void fetchAndReset();
}

function cancelReloadConfirm(): void {
    if (systemConfigStore.isLoading) return;
    reloadConfirmOpen.value = false;
}

async function executeReloadConfirm(): Promise<void> {
    reloadConfirmOpen.value = false;
    const ok = await fetchAndReset();
    if (ok) {
        toastsStore.pushToast({
            tone: "info",
            title: "Configuration rechargée",
            message: "Les modifications locales non enregistrées ont été annulées.",
        });
    }
}

function handleResetDraft(): void {
    applyDraftFromStore();
    toastsStore.pushToast({
        tone: "info",
        title: "Brouillon réinitialisé",
        message: "Le formulaire correspond à l'état actuel en base.",
    });
}

function handleSaveSubmit(): void {
    if (!systemConfigStore.config) return;
    formError.value = null;
    fieldErrors.value = {};
    systemConfigStore.clearError();

    const result = buildSystemConfigPatch(systemConfigStore.config, draft);
    if (!result.valid) {
        fieldErrors.value = result.fieldErrors;
        formError.value = result.error;
        toastsStore.pushToast({
            tone: "error",
            title: "Validation invalide",
            message: result.error,
        });
        return;
    }

    if (!result.hasChanges) {
        toastsStore.pushToast({
            tone: "info",
            title: "Aucune modification",
            message: "Tous les paramètres correspondent déjà à la base de données.",
        });
        return;
    }

    if (
        clearedSecretLabels.value.length > 0 ||
        result.patch.requireTwoFactorForAdmins !== undefined
    ) {
        saveConfirmOpen.value = true;
        return;
    }

    void executeSaveConfig();
}

function cancelSaveConfirm(): void {
    if (systemConfigStore.isSaving) return;
    saveConfirmOpen.value = false;
}

async function executeSaveConfig(): Promise<void> {
    const result = buildSystemConfigPatch(systemConfigStore.config, draft);
    if (!result.valid || !result.hasChanges) {
        saveConfirmOpen.value = false;
        return;
    }

    try {
        await systemConfigStore.updateConfig(result.patch);
        saveConfirmOpen.value = false;
        applyDraftFromStore();
        toastsStore.pushToast({
            tone: "success",
            title: "Configuration système enregistrée",
            message: `${result.changedCount} paramètre(s) mis à jour en base chiffrée.`,
        });
    } catch (err: unknown) {
        saveConfirmOpen.value = false;
        const msg =
            err instanceof Error ? err.message : "Échec de l'enregistrement en base de données.";
        formError.value = msg;
        toastsStore.pushToast({
            tone: "error",
            title: "Échec de l'enregistrement",
            message: msg,
        });
    }
}

const signatureOptions: Array<{ value: PolymarketSignatureType; label: string }> = [
    { value: 0, label: "0 — EOA (Clé privée directe)" },
    { value: 1, label: "1 — Polymarket Proxy (Email / Magic)" },
    { value: 2, label: "2 — Gnosis Safe (Recommandé)" },
];

onMounted(() => {
    void fetchAndReset();
});
</script>

<template>
  <div class="space-y-4 sm:space-y-6">
    <AppPageHeader
      title="Configuration Système (BDD)"
      subtitle="Paramètres Polymarket, Polygon RPC, webhooks Discord et politique 2FA stockés en base MongoDB avec chiffrement des secrets."
      icon="database"
    >
      <template #badges>
        <AppBadge
          v-if="systemConfigStore.config?.updatedAt"
          variant="neutral"
          size="sm"
        >
          MAJ : {{ formatTimestampDateTime(systemConfigStore.config.updatedAt) }}
        </AppBadge>
        <AppBadge
          v-if="systemConfigStore.config?.updatedBy"
          variant="info"
          size="sm"
        >
          Par {{ systemConfigStore.config.updatedBy }}
        </AppBadge>
        <AppBadge v-if="isDirty && pendingChangesCount > 0" variant="warning" size="sm">
          {{ pendingChangesCount }} modif. en attente
        </AppBadge>
      </template>

      <template #actions>
        <button
          type="button"
          :disabled="systemConfigStore.isLoading || systemConfigStore.isSaving"
          @click="handleReloadClick"
          class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <AppIcon
            name="refresh-cw"
            :size="14"
            :class="systemConfigStore.isLoading ? 'animate-spin' : ''"
          />
          <span>Recharger</span>
        </button>

        <button
          v-if="isDirty"
          type="button"
          :disabled="systemConfigStore.isSaving"
          @click="handleResetDraft"
          class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <AppIcon name="rotate-ccw" :size="14" />
          <span>Annuler</span>
        </button>

        <button
          type="button"
          :disabled="!systemConfigStore.config || systemConfigStore.isSaving || systemConfigStore.isLoading"
          @click="handleSaveSubmit"
          class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition shadow-xs"
        >
          <AppIcon
            v-if="systemConfigStore.isSaving"
            name="refresh-cw"
            :size="14"
            class="animate-spin"
          />
          <AppIcon v-else name="save" :size="14" />
          <span>{{ systemConfigStore.isSaving ? "Enregistrement..." : "Enregistrer" }}</span>
        </button>
      </template>
    </AppPageHeader>

    <div
      v-if="systemConfigStore.error || formError"
      role="alert"
      class="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
    >
      <AppIcon name="alert-triangle" :size="15" class="text-rose-500 shrink-0" />
      <span>{{ formError || systemConfigStore.error }}</span>
    </div>

    <div
      class="rounded-2xl border border-blue-500/25 bg-blue-500/[0.06] px-4 py-3 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2.5"
    >
      <AppIcon name="lock" :size="15" class="text-blue-500 shrink-0 mt-0.5" />
      <span>
        <strong>Discipline des secrets :</strong> Les champs sensibles existants ne sont jamais ré-affichés en clair. Laissez un champ secret vide pour conserver sa valeur actuelle, saisissez une nouvelle valeur pour la remplacer, ou cliquez sur <strong>Effacer</strong> pour la supprimer explicitement.
      </span>
    </div>

    <form @submit.prevent="handleSaveSubmit" novalidate class="space-y-6">
      <!-- 1. Polymarket Wallet & Relayer / Builder -->
      <section
        class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-5"
      >
        <div class="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <AppIcon name="wallet" :size="16" class="text-rose-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white">
            Polymarket Wallet, Relayer & Builder
          </h3>
        </div>

        <!-- Secrets Polymarket -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SystemConfigSecretField
            v-for="meta in POLYMARKET_SECRET_FIELDS"
            :key="meta.key"
            :field-key="meta.key"
            :label="meta.label"
            :hint="meta.hint"
            :empty-placeholder="meta.emptyPlaceholder"
            :status="getStatus(meta.key)"
            :model-value="draft[meta.key]"
            :revealed="Boolean(revealedSecrets[meta.key])"
            :disabled="systemConfigStore.isSaving"
            :error="fieldErrors[meta.key]"
            @update:value="(val) => (draft[meta.key].value = val)"
            @toggle-reveal="toggleRevealSecret(meta.key)"
            @toggle-clear="toggleClearSecret(meta.key)"
          />
        </div>

        <!-- Paramètres publics Polymarket -->
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div class="space-y-1">
            <label
              for="syscfg-signature-type"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Type de signature Polymarket
            </label>
            <select
              id="syscfg-signature-type"
              v-model.number="draft.polymarketSignatureType"
              class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            >
              <option v-for="opt in signatureOptions" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>

          <div class="space-y-1">
            <label
              for="syscfg-relayer-addr"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Adresse Relayer API Key (optionnel)
            </label>
            <input
              id="syscfg-relayer-addr"
              v-model="draft.polymarketRelayerApiKeyAddress"
              type="text"
              placeholder="0x... (laisser vide pour effacer)"
              class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <p
              v-if="fieldErrors.polymarketRelayerApiKeyAddress"
              class="text-[11px] text-rose-600 dark:text-rose-400"
            >
              {{ fieldErrors.polymarketRelayerApiKeyAddress }}
            </p>
          </div>

          <div class="space-y-1">
            <label
              for="syscfg-clob-url"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              CLOB API URL
            </label>
            <input
              id="syscfg-clob-url"
              v-model="draft.polymarketClobApiUrl"
              type="url"
              class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <p
              v-if="fieldErrors.polymarketClobApiUrl"
              class="text-[11px] text-rose-600 dark:text-rose-400"
            >
              {{ fieldErrors.polymarketClobApiUrl }}
            </p>
          </div>

          <div class="space-y-1">
            <label
              for="syscfg-data-url"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Data API URL
            </label>
            <input
              id="syscfg-data-url"
              v-model="draft.polymarketDataApiUrl"
              type="url"
              class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <p
              v-if="fieldErrors.polymarketDataApiUrl"
              class="text-[11px] text-rose-600 dark:text-rose-400"
            >
              {{ fieldErrors.polymarketDataApiUrl }}
            </p>
          </div>

          <div class="space-y-1 md:col-span-2">
            <label
              for="syscfg-relayer-url"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Relayer URL
            </label>
            <input
              id="syscfg-relayer-url"
              v-model="draft.polymarketRelayerUrl"
              type="url"
              class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <p
              v-if="fieldErrors.polymarketRelayerUrl"
              class="text-[11px] text-rose-600 dark:text-rose-400"
            >
              {{ fieldErrors.polymarketRelayerUrl }}
            </p>
          </div>
        </div>
      </section>

      <!-- 2. Polygon RPC & Tracker -->
      <section
        class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-5"
      >
        <div class="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <AppIcon name="globe" :size="16" class="text-rose-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white">
            Polygon RPC, Contrats & Tracker
          </h3>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="space-y-1">
            <label
              for="syscfg-polygon-rpc"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Polygon HTTP RPC URL
            </label>
            <input
              id="syscfg-polygon-rpc"
              v-model="draft.polygonRpcUrl"
              type="url"
              class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <p v-if="fieldErrors.polygonRpcUrl" class="text-[11px] text-rose-600 dark:text-rose-400">
              {{ fieldErrors.polygonRpcUrl }}
            </p>
          </div>

          <!-- Secret WebSocket RPC -->
          <SystemConfigSecretField
            :field-key="POLYGON_WS_SECRET_META.key"
            :label="POLYGON_WS_SECRET_META.label"
            :hint="POLYGON_WS_SECRET_META.hint"
            :empty-placeholder="POLYGON_WS_SECRET_META.emptyPlaceholder"
            :status="getStatus(POLYGON_WS_SECRET_META.key)"
            :model-value="draft.polygonWsRpcUrl"
            :revealed="Boolean(revealedSecrets.polygonWsRpcUrl)"
            :disabled="systemConfigStore.isSaving"
            :error="fieldErrors.polygonWsRpcUrl"
            @update:value="(val) => (draft.polygonWsRpcUrl.value = val)"
            @toggle-reveal="toggleRevealSecret('polygonWsRpcUrl')"
            @toggle-clear="toggleClearSecret('polygonWsRpcUrl')"
          />

          <div class="space-y-1">
            <label
              for="syscfg-ctf-addr"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              CTF Exchange Address
            </label>
            <input
              id="syscfg-ctf-addr"
              v-model="draft.ctfExchangeAddress"
              type="text"
              class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <p
              v-if="fieldErrors.ctfExchangeAddress"
              class="text-[11px] text-rose-600 dark:text-rose-400"
            >
              {{ fieldErrors.ctfExchangeAddress }}
            </p>
          </div>

          <div class="space-y-1">
            <label
              for="syscfg-negrisk-addr"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              NegRisk Exchange Address
            </label>
            <input
              id="syscfg-negrisk-addr"
              v-model="draft.negRiskExchangeAddress"
              type="text"
              class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <p
              v-if="fieldErrors.negRiskExchangeAddress"
              class="text-[11px] text-rose-600 dark:text-rose-400"
            >
              {{ fieldErrors.negRiskExchangeAddress }}
            </p>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800 items-center">
          <div class="space-y-1">
            <label
              for="syscfg-polling-ms"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Intervalle de polling (ms)
            </label>
            <input
              id="syscfg-polling-ms"
              v-model.number="draft.pollingIntervalMs"
              type="number"
              min="100"
              max="60000"
              step="50"
              class="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <p
              v-if="fieldErrors.pollingIntervalMs"
              class="text-[11px] text-rose-600 dark:text-rose-400"
            >
              {{ fieldErrors.pollingIntervalMs }}
            </p>
          </div>

          <div class="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
            <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Auto-setup approvals
            </span>
            <AppToggle v-model="draft.autoSetupApprovals" size="sm" />
          </div>

          <div class="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
            <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Polygon RPC Tracker
            </span>
            <AppToggle v-model="draft.enablePolygonRpcTracker" size="sm" />
          </div>

          <div class="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
            <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Debug Polygon RPC
            </span>
            <AppToggle v-model="draft.debugPolygonRpc" size="sm" active-color="amber" />
          </div>
        </div>
      </section>

      <!-- 3. Webhooks Discord globaux -->
      <section
        class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-5"
      >
        <div class="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <AppIcon name="webhook" :size="16" class="text-rose-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white">
            Webhooks Discord globaux
          </h3>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SystemConfigSecretField
            v-for="meta in DISCORD_SECRET_FIELDS"
            :key="meta.key"
            :field-key="meta.key"
            :label="meta.label"
            :hint="meta.hint"
            :empty-placeholder="meta.emptyPlaceholder"
            :status="getStatus(meta.key)"
            :model-value="draft[meta.key]"
            :revealed="Boolean(revealedSecrets[meta.key])"
            :disabled="systemConfigStore.isSaving"
            :error="fieldErrors[meta.key]"
            @update:value="(val) => (draft[meta.key].value = val)"
            @toggle-reveal="toggleRevealSecret(meta.key)"
            @toggle-clear="toggleClearSecret(meta.key)"
          />
        </div>
      </section>

      <!-- 4. Sécurité & Rétention des Logs -->
      <section
        class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4"
      >
        <div class="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <AppIcon name="shield-check" :size="16" class="text-rose-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white">
            Sécurité & Journaux Système
          </h3>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <div class="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
            <div>
              <div class="text-xs font-bold text-slate-800 dark:text-slate-200">
                Exiger la 2FA TOTP pour les administrateurs
              </div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Empêche les administrateurs de désactiver leur double authentification
              </div>
            </div>
            <AppToggle v-model="draft.requireTwoFactorForAdmins" size="md" />
          </div>

          <div class="space-y-1">
            <label
              for="syscfg-log-retention"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Durée de rétention des journaux (jours, 1–365)
            </label>
            <input
              id="syscfg-log-retention"
              v-model.number="draft.logRetentionDays"
              type="number"
              min="1"
              max="365"
              step="1"
              class="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <p
              v-if="fieldErrors.logRetentionDays"
              class="text-[11px] text-rose-600 dark:text-rose-400"
            >
              {{ fieldErrors.logRetentionDays }}
            </p>
          </div>
        </div>
      </section>
    </form>

    <!-- Modale confirmation modifications sensibles -->
    <AppConfirmModal
      :open="saveConfirmOpen"
      title="Appliquer la configuration système"
      message="Confirmez-vous la mise à jour des paramètres critiques et/ou l'effacement des secrets sélectionnés ?"
      :details="
        clearedSecretLabels.length > 0
          ? `Secrets qui seront effacés : ${clearedSecretLabels.join(', ')}`
          : 'La politique de double authentification administrateur sera modifiée.'
      "
      confirm-label="Confirmer l'enregistrement"
      tone="warning"
      :loading="systemConfigStore.isSaving"
      @cancel="cancelSaveConfirm"
      @close="cancelSaveConfirm"
      @confirm="executeSaveConfig"
    />

    <!-- Modale confirmation rechargement si brouillon modifié -->
    <AppConfirmModal
      :open="reloadConfirmOpen"
      title="Abandonner les modifications en cours"
      message="Vous avez des modifications non enregistrées dans le formulaire."
      details="Recharger depuis la base de données annulera votre brouillon actuel."
      confirm-label="Recharger et annuler"
      tone="warning"
      @cancel="cancelReloadConfirm"
      @close="cancelReloadConfirm"
      @confirm="executeReloadConfirm"
    />
  </div>
</template>
