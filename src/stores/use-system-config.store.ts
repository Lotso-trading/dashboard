import {
    EthereumAddressSchema,
    type PolymarketSignatureType,
    type PublicSystemConfigView,
    type SystemConfigUpdateInput,
    SystemConfigUpdateInputSchema,
} from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { ref } from "vue";
import { api } from "../api/http-client.ts";

export const SECRET_SYSTEM_CONFIG_KEYS = [
    "polymarketPrivateKey",
    "polymarketFunderAddress",
    "polymarketRelayerApiKey",
    "polymarketBuilderApiKey",
    "polymarketBuilderSecret",
    "polymarketBuilderPassphrase",
    "polygonWsRpcUrl",
    "discordBuyWebhookUrl",
    "discordSellWebhookUrl",
    "discordClosedPositionsWebhookUrl",
    "discordAutoRedeemWebhookUrl",
    "discordWebhookUrl",
] as const;

export type SecretSystemConfigKey = (typeof SECRET_SYSTEM_CONFIG_KEYS)[number];

export interface SecretInputState {
    value: string;
    clear: boolean;
}

export interface SecretFieldStatus {
    configured: boolean;
    maskedValue: string | null;
}

export interface SystemConfigFormDraft {
    polymarketPrivateKey: SecretInputState;
    polymarketFunderAddress: SecretInputState;
    polymarketRelayerApiKey: SecretInputState;
    polymarketBuilderApiKey: SecretInputState;
    polymarketBuilderSecret: SecretInputState;
    polymarketBuilderPassphrase: SecretInputState;
    polygonWsRpcUrl: SecretInputState;
    discordBuyWebhookUrl: SecretInputState;
    discordSellWebhookUrl: SecretInputState;
    discordClosedPositionsWebhookUrl: SecretInputState;
    discordAutoRedeemWebhookUrl: SecretInputState;
    discordWebhookUrl: SecretInputState;
    polymarketSignatureType: PolymarketSignatureType;
    polymarketClobApiUrl: string;
    polymarketDataApiUrl: string;
    polymarketRelayerUrl: string;
    polymarketRelayerApiKeyAddress: string;
    polygonRpcUrl: string;
    ctfExchangeAddress: string;
    negRiskExchangeAddress: string;
    autoSetupApprovals: boolean;
    pollingIntervalMs: number;
    enablePolygonRpcTracker: boolean;
    debugPolygonRpc: boolean;
    requireTwoFactorForAdmins: boolean;
    logRetentionDays: number;
}

export type BuildSystemConfigPatchResult =
    | {
          valid: true;
          patch: SystemConfigUpdateInput;
          hasChanges: boolean;
          changedCount: number;
      }
    | {
          valid: false;
          error: string;
          fieldErrors: Partial<Record<keyof SystemConfigFormDraft, string>>;
      };

const DEFAULT_PUBLIC_VALUES = {
    polymarketSignatureType: 1 as PolymarketSignatureType,
    polymarketClobApiUrl: "https://clob.polymarket.com",
    polymarketDataApiUrl: "https://data-api.polymarket.com",
    polymarketRelayerUrl: "https://relayer-v2.polymarket.com",
    polygonRpcUrl: "https://polygon-bor-rpc.publicnode.com",
    ctfExchangeAddress: "0xE111180000d2663C0091e4f400237545B87B996B",
    negRiskExchangeAddress: "0xe2222d279d744050d28e00520010520000310F59",
    autoSetupApprovals: true,
    pollingIntervalMs: 500,
    enablePolygonRpcTracker: false,
    debugPolygonRpc: false,
    requireTwoFactorForAdmins: false,
    logRetentionDays: 30,
} as const;

function emptySecretState(): SecretInputState {
    return { value: "", clear: false };
}

function isValidUrlWithProtocols(value: string, protocols: readonly string[]): boolean {
    try {
        const parsed = new URL(value);
        return protocols.includes(parsed.protocol);
    } catch {
        return false;
    }
}

export function getSecretFieldStatus(
    view: PublicSystemConfigView | null,
    key: SecretSystemConfigKey
): SecretFieldStatus {
    if (!view) {
        return { configured: false, maskedValue: null };
    }

    switch (key) {
        case "polymarketPrivateKey":
            return {
                configured: Boolean(view.hasPolymarketPrivateKey),
                maskedValue: view.maskedPolymarketPrivateKey ?? null,
            };
        case "polymarketFunderAddress":
            return {
                configured: Boolean(view.hasPolymarketFunderAddress),
                maskedValue: view.maskedFunderAddress ?? null,
            };
        case "polymarketRelayerApiKey":
            return {
                configured: Boolean(view.hasPolymarketRelayerApiKey),
                maskedValue: view.maskedPolymarketRelayerApiKey ?? null,
            };
        case "polymarketBuilderApiKey":
            return {
                configured: Boolean(view.hasPolymarketBuilderApiKey),
                maskedValue: view.maskedPolymarketBuilderApiKey ?? null,
            };
        case "polymarketBuilderSecret":
            return {
                configured: Boolean(view.hasPolymarketBuilderSecret),
                maskedValue: null,
            };
        case "polymarketBuilderPassphrase":
            return {
                configured: Boolean(view.hasPolymarketBuilderPassphrase),
                maskedValue: null,
            };
        case "polygonWsRpcUrl":
            return {
                configured: Boolean(view.hasPolygonWsRpcUrl),
                maskedValue: view.maskedPolygonWsRpcUrl ?? null,
            };
        case "discordBuyWebhookUrl":
            return {
                configured: Boolean(view.hasDiscordBuyWebhook),
                maskedValue: view.maskedDiscordBuyWebhookUrl ?? null,
            };
        case "discordSellWebhookUrl":
            return {
                configured: Boolean(view.hasDiscordSellWebhook),
                maskedValue: view.maskedDiscordSellWebhookUrl ?? null,
            };
        case "discordClosedPositionsWebhookUrl":
            return {
                configured: Boolean(view.hasDiscordClosedPositionsWebhook),
                maskedValue: view.maskedDiscordClosedPositionsWebhookUrl ?? null,
            };
        case "discordAutoRedeemWebhookUrl":
            return {
                configured: Boolean(view.hasDiscordAutoRedeemWebhook),
                maskedValue: view.maskedDiscordAutoRedeemWebhookUrl ?? null,
            };
        case "discordWebhookUrl":
            return {
                configured: Boolean(view.hasDiscordWebhook),
                maskedValue: view.maskedDiscordWebhookUrl ?? null,
            };
    }
}

/**
 * Initialise le brouillon de formulaire sans jamais préremplir les secrets avec les valeurs masquées.
 */
export function createSystemConfigDraft(
    view: PublicSystemConfigView | null
): SystemConfigFormDraft {
    return {
        polymarketPrivateKey: emptySecretState(),
        polymarketFunderAddress: emptySecretState(),
        polymarketRelayerApiKey: emptySecretState(),
        polymarketBuilderApiKey: emptySecretState(),
        polymarketBuilderSecret: emptySecretState(),
        polymarketBuilderPassphrase: emptySecretState(),
        polygonWsRpcUrl: emptySecretState(),
        discordBuyWebhookUrl: emptySecretState(),
        discordSellWebhookUrl: emptySecretState(),
        discordClosedPositionsWebhookUrl: emptySecretState(),
        discordAutoRedeemWebhookUrl: emptySecretState(),
        discordWebhookUrl: emptySecretState(),
        polymarketSignatureType:
            view?.polymarketSignatureType ?? DEFAULT_PUBLIC_VALUES.polymarketSignatureType,
        polymarketClobApiUrl:
            view?.polymarketClobApiUrl ?? DEFAULT_PUBLIC_VALUES.polymarketClobApiUrl,
        polymarketDataApiUrl:
            view?.polymarketDataApiUrl ?? DEFAULT_PUBLIC_VALUES.polymarketDataApiUrl,
        polymarketRelayerUrl:
            view?.polymarketRelayerUrl ?? DEFAULT_PUBLIC_VALUES.polymarketRelayerUrl,
        polymarketRelayerApiKeyAddress: view?.polymarketRelayerApiKeyAddress ?? "",
        polygonRpcUrl: view?.polygonRpcUrl ?? DEFAULT_PUBLIC_VALUES.polygonRpcUrl,
        ctfExchangeAddress: view?.ctfExchangeAddress ?? DEFAULT_PUBLIC_VALUES.ctfExchangeAddress,
        negRiskExchangeAddress:
            view?.negRiskExchangeAddress ?? DEFAULT_PUBLIC_VALUES.negRiskExchangeAddress,
        autoSetupApprovals: view?.autoSetupApprovals ?? DEFAULT_PUBLIC_VALUES.autoSetupApprovals,
        pollingIntervalMs: view?.pollingIntervalMs ?? DEFAULT_PUBLIC_VALUES.pollingIntervalMs,
        enablePolygonRpcTracker:
            view?.enablePolygonRpcTracker ?? DEFAULT_PUBLIC_VALUES.enablePolygonRpcTracker,
        debugPolygonRpc: view?.debugPolygonRpc ?? DEFAULT_PUBLIC_VALUES.debugPolygonRpc,
        requireTwoFactorForAdmins:
            view?.requireTwoFactorForAdmins ?? DEFAULT_PUBLIC_VALUES.requireTwoFactorForAdmins,
        logRetentionDays: view?.logRetentionDays ?? DEFAULT_PUBLIC_VALUES.logRetentionDays,
    };
}

const REQUIRED_HTTP_URL_FIELDS = [
    "polymarketClobApiUrl",
    "polymarketDataApiUrl",
    "polymarketRelayerUrl",
    "polygonRpcUrl",
] as const;

const REQUIRED_ADDRESS_FIELDS = ["ctfExchangeAddress", "negRiskExchangeAddress"] as const;

const BOOLEAN_FIELDS = [
    "autoSetupApprovals",
    "enablePolygonRpcTracker",
    "debugPolygonRpc",
    "requireTwoFactorForAdmins",
] as const;

export function buildSystemConfigPatch(
    currentView: PublicSystemConfigView | null,
    draft: SystemConfigFormDraft
): BuildSystemConfigPatchResult {
    const fieldErrors: Partial<Record<keyof SystemConfigFormDraft, string>> = {};
    const patch: SystemConfigUpdateInput = {};

    // 1. Secrets & champs masqués : omis si vides et non marqués "Effacer"
    for (const key of SECRET_SYSTEM_CONFIG_KEYS) {
        const entry = draft[key];
        if (entry.clear) {
            patch[key] = null;
            continue;
        }

        const trimmed = entry.value.trim();
        if (trimmed.length === 0) {
            continue;
        }

        const status = getSecretFieldStatus(currentView, key);
        if (trimmed === "****" || (status.maskedValue && trimmed === status.maskedValue)) {
            fieldErrors[key] =
                "Saisissez la nouvelle valeur complète ou laissez vide pour conserver l'actuelle.";
            continue;
        }

        if (key === "polymarketPrivateKey") {
            if (!/^(0x)?[a-fA-F0-9]{64}$/.test(trimmed)) {
                fieldErrors[key] =
                    "Clé privée hexadécimale invalide (64 caractères hexadécimaux attendus).";
                continue;
            }
            patch.polymarketPrivateKey = trimmed;
            continue;
        }

        if (key === "polymarketFunderAddress") {
            const parsedAddr = EthereumAddressSchema.safeParse(trimmed);
            if (!parsedAddr.success) {
                fieldErrors[key] =
                    parsedAddr.error.issues[0]?.message ?? "Adresse Ethereum invalide.";
                continue;
            }
            patch.polymarketFunderAddress = parsedAddr.data;
            continue;
        }

        if (key === "polygonWsRpcUrl") {
            if (!isValidUrlWithProtocols(trimmed, ["ws:", "wss:"])) {
                fieldErrors[key] = "URL WebSocket invalide (ws:// ou wss:// attendu).";
                continue;
            }
            patch.polygonWsRpcUrl = trimmed;
            continue;
        }

        if (
            key === "discordBuyWebhookUrl" ||
            key === "discordSellWebhookUrl" ||
            key === "discordClosedPositionsWebhookUrl" ||
            key === "discordAutoRedeemWebhookUrl" ||
            key === "discordWebhookUrl"
        ) {
            if (!isValidUrlWithProtocols(trimmed, ["http:", "https:"])) {
                fieldErrors[key] = "URL HTTP/HTTPS invalide pour le webhook Discord.";
                continue;
            }
            patch[key] = trimmed;
            continue;
        }

        if (trimmed.length > 2048) {
            fieldErrors[key] = "La valeur ne peut pas dépasser 2048 caractères.";
            continue;
        }
        patch[key] = trimmed;
    }

    // 2. URLs HTTP/HTTPS requises
    for (const key of REQUIRED_HTTP_URL_FIELDS) {
        const trimmed = draft[key].trim();
        if (!trimmed || !isValidUrlWithProtocols(trimmed, ["http:", "https:"])) {
            fieldErrors[key] = "URL HTTP/HTTPS valide requise.";
            continue;
        }
        if (!currentView || trimmed !== currentView[key]) {
            patch[key] = trimmed;
        }
    }

    // 3. Adresses contrats requises
    for (const key of REQUIRED_ADDRESS_FIELDS) {
        const trimmed = draft[key].trim();
        const parsed = EthereumAddressSchema.safeParse(trimmed);
        if (!parsed.success) {
            fieldErrors[key] = parsed.error.issues[0]?.message ?? "Adresse 0x invalide.";
            continue;
        }
        if (!currentView || parsed.data !== currentView[key].trim().toLowerCase()) {
            patch[key] = parsed.data;
        }
    }

    // 4. Adresse optionnelle polymarketRelayerApiKeyAddress
    const relayerAddrTrimmed = draft.polymarketRelayerApiKeyAddress.trim();
    const currentRelayerAddr = currentView?.polymarketRelayerApiKeyAddress?.trim() ?? "";
    if (relayerAddrTrimmed.length === 0) {
        if (currentRelayerAddr.length > 0) {
            patch.polymarketRelayerApiKeyAddress = null;
        }
    } else {
        const parsedRelayerAddr = EthereumAddressSchema.safeParse(relayerAddrTrimmed);
        if (!parsedRelayerAddr.success) {
            fieldErrors.polymarketRelayerApiKeyAddress =
                parsedRelayerAddr.error.issues[0]?.message ?? "Adresse 0x invalide.";
        } else if (!currentView || parsedRelayerAddr.data !== currentRelayerAddr.toLowerCase()) {
            patch.polymarketRelayerApiKeyAddress = parsedRelayerAddr.data;
        }
    }

    // 5. Scalaires & entiers bornés
    if (
        draft.polymarketSignatureType !== 0 &&
        draft.polymarketSignatureType !== 1 &&
        draft.polymarketSignatureType !== 2
    ) {
        fieldErrors.polymarketSignatureType = "Type de signature Polymarket invalide (0, 1 ou 2).";
    } else if (
        !currentView ||
        draft.polymarketSignatureType !== currentView.polymarketSignatureType
    ) {
        patch.polymarketSignatureType = draft.polymarketSignatureType;
    }

    const polling = Number(draft.pollingIntervalMs);
    if (!Number.isInteger(polling) || polling < 100 || polling > 60_000) {
        fieldErrors.pollingIntervalMs =
            "L'intervalle de polling doit être un entier entre 100 et 60000 ms.";
    } else if (!currentView || polling !== currentView.pollingIntervalMs) {
        patch.pollingIntervalMs = polling;
    }

    const retention = Number(draft.logRetentionDays);
    if (!Number.isInteger(retention) || retention < 1 || retention > 365) {
        fieldErrors.logRetentionDays =
            "La rétention des logs doit être un entier entre 1 et 365 jours.";
    } else if (!currentView || retention !== currentView.logRetentionDays) {
        patch.logRetentionDays = retention;
    }

    for (const key of BOOLEAN_FIELDS) {
        const val = Boolean(draft[key]);
        if (!currentView || val !== Boolean(currentView[key])) {
            patch[key] = val;
        }
    }

    const firstFieldError = Object.values(fieldErrors).find((v) => typeof v === "string");
    if (firstFieldError) {
        return {
            valid: false,
            error: firstFieldError,
            fieldErrors,
        };
    }

    const schemaCheck = SystemConfigUpdateInputSchema.safeParse(patch);
    if (!schemaCheck.success) {
        for (const issue of schemaCheck.error.issues) {
            const fieldKey = issue.path[0] as keyof SystemConfigFormDraft | undefined;
            if (fieldKey && !fieldErrors[fieldKey]) {
                fieldErrors[fieldKey] = issue.message;
            }
        }
        return {
            valid: false,
            error: schemaCheck.error.issues[0]?.message ?? "Paramètres système invalides.",
            fieldErrors,
        };
    }

    const changedCount = Object.keys(schemaCheck.data).length;
    return {
        valid: true,
        patch: schemaCheck.data,
        hasChanges: changedCount > 0,
        changedCount,
    };
}

export const useSystemConfigStore = defineStore("systemConfig", () => {
    const config = ref<PublicSystemConfigView | null>(null);
    const isLoading = ref(false);
    const isSaving = ref(false);
    const error = ref<string | null>(null);

    function clearError(): void {
        error.value = null;
    }

    async function fetchConfig(): Promise<PublicSystemConfigView> {
        isLoading.value = true;
        error.value = null;
        try {
            const loaded = await api.getSystemConfig();
            config.value = loaded;
            return loaded;
        } catch (err: unknown) {
            error.value =
                err instanceof Error
                    ? err.message
                    : "Impossible de charger la configuration système.";
            throw err;
        } finally {
            isLoading.value = false;
        }
    }

    async function updateConfig(input: SystemConfigUpdateInput): Promise<PublicSystemConfigView> {
        isSaving.value = true;
        error.value = null;
        try {
            const updated = await api.updateSystemConfig(input);
            config.value = updated;
            return updated;
        } catch (err: unknown) {
            error.value =
                err instanceof Error
                    ? err.message
                    : "Impossible d'enregistrer la configuration système.";
            throw err;
        } finally {
            isSaving.value = false;
        }
    }

    return {
        config,
        isLoading,
        isSaving,
        error,
        clearError,
        fetchConfig,
        updateConfig,
    };
});
