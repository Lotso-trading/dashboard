import {
    AddTargetInputSchema,
    type AddTargetRawInput,
    DEFAULT_TARGET_NOTIFICATION_CONFIG,
    type MinTradeBehavior,
    type OrderExecutionType,
    type RiskConfig,
    type SellExitStrategy,
    type SizingMode,
    type TargetTrader,
    type UpdateTargetInput,
    UpdateTargetInputSchema,
} from "@lotso-trading/shared";

export type TargetFormTab = "IDENTITY" | "SIZING" | "RISK_EXIT" | "NOTIFICATIONS";
export type InheritBooleanMode = "INHERIT" | "YES" | "NO";

export interface TargetNotificationDraft {
    webEnabled: boolean;
    discordEnabled: boolean;
    notifyOnBuy: boolean;
    notifyOnSell: boolean;
    notifyOnReject: boolean;
    notifyOnClose: boolean;
    hasCustomDiscordWebhook: boolean;
    discordWebhookUrl: string;
    clearDiscordWebhook: boolean;
}

export interface TargetFormDraft {
    address: string;
    alias: string;
    proxyAddress: string;
    username: string;
    enabled: boolean;
    simulationMode: boolean;

    sizingModeOverride: "" | SizingMode;
    balancePercentDisplay: string;
    fixedAmountUsdc: string;
    whaleProportionPercent: string;
    adaptiveMinDisplay: string;
    adaptiveMaxDisplay: string;
    weightMultiplier: number;
    maxUsdcPerTrade: string;
    minTradeSizeUsdc: string;
    minTradeBehavior: "" | MinTradeBehavior;

    maxSlippagePercent: string;
    maxNegativeSlippagePercent: string;
    maxResolutionDays: string;
    rejectWhenOrderbookUnavailable: InheritBooleanMode;
    buyCooldownSeconds: string;
    maxExposureUsdc: string;
    minWhaleTradeUsdc: string;
    allowMarketAccumulation: InheritBooleanMode;
    copySellMode: InheritBooleanMode;
    sellExitStrategy: "" | SellExitStrategy;
    sellExitPercent: string;
    orderExecutionType: "" | OrderExecutionType;
    takeProfitPercent: string;
    stopLossPercent: string;
    trailingStopPercent: string;
    maxHoldHours: string;
    autoScoringExcluded: boolean;
    autoRedeemMode: InheritBooleanMode;
    minPrice: string;
    maxPrice: string;

    notifications: TargetNotificationDraft;
}

export type TargetPayloadValidationResult =
    | {
          valid: true;
          createPayload?: AddTargetRawInput;
          updatePayload?: UpdateTargetInput;
      }
    | {
          valid: false;
          error: string;
          tab: TargetFormTab;
      };

const ETH_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;

function toInheritMode(value?: boolean): InheritBooleanMode {
    if (value === undefined) return "INHERIT";
    return value ? "YES" : "NO";
}

function formatOptionalNumber(value?: number): string {
    return value !== undefined && Number.isFinite(value) ? String(value) : "";
}

function formatOptionalPercentFromRatio(ratio?: number): string {
    if (ratio === undefined || !Number.isFinite(ratio)) return "";
    return String(Math.round(ratio * 1000) / 10);
}

export function createTargetFormDraft(target?: TargetTrader | null): TargetFormDraft {
    const notif = target?.notifications;
    return {
        address: target?.address ?? "",
        alias: target?.alias ?? "",
        proxyAddress: target?.proxyAddress ?? "",
        username: target?.username ?? "",
        enabled: target?.enabled ?? true,
        simulationMode: Boolean(target?.simulationMode ?? false),

        sizingModeOverride: target?.sizingModeOverride ?? "",
        balancePercentDisplay: formatOptionalPercentFromRatio(target?.balancePercentPerTrade),
        fixedAmountUsdc: formatOptionalNumber(target?.fixedAmountUsdc),
        whaleProportionPercent: formatOptionalNumber(target?.whaleProportionPercent),
        adaptiveMinDisplay: formatOptionalNumber(target?.adaptiveMinPercent),
        adaptiveMaxDisplay: formatOptionalNumber(target?.adaptiveMaxPercent),
        weightMultiplier: target?.weightMultiplier ?? 1.0,
        maxUsdcPerTrade: formatOptionalNumber(target?.maxUsdcPerTrade),
        minTradeSizeUsdc: formatOptionalNumber(target?.minTradeSizeUsdc),
        minTradeBehavior: target?.minTradeBehavior ?? "",

        maxSlippagePercent: formatOptionalNumber(target?.maxSlippagePercent),
        maxNegativeSlippagePercent: formatOptionalNumber(target?.maxNegativeSlippagePercent),
        maxResolutionDays: formatOptionalNumber(target?.maxResolutionDays),
        rejectWhenOrderbookUnavailable: toInheritMode(target?.rejectWhenOrderbookUnavailable),
        buyCooldownSeconds: formatOptionalNumber(target?.buyCooldownSeconds),
        maxExposureUsdc: formatOptionalNumber(target?.maxExposureUsdc),
        minWhaleTradeUsdc: formatOptionalNumber(target?.minWhaleTradeUsdc),
        allowMarketAccumulation: toInheritMode(target?.allowMarketAccumulation),
        copySellMode: toInheritMode(target?.copySellOrders),
        sellExitStrategy: target?.sellExitStrategy ?? "",
        sellExitPercent: formatOptionalNumber(target?.sellExitPercent),
        orderExecutionType: target?.orderExecutionType ?? "",
        takeProfitPercent: formatOptionalNumber(target?.takeProfitPercent),
        stopLossPercent: formatOptionalNumber(target?.stopLossPercent),
        trailingStopPercent: formatOptionalNumber(target?.trailingStopPercent),
        maxHoldHours: formatOptionalNumber(target?.maxHoldHours),
        autoScoringExcluded: Boolean(target?.autoScoringExcluded ?? false),
        autoRedeemMode: toInheritMode(target?.autoRedeemEnabled),
        minPrice: formatOptionalNumber(target?.minPrice),
        maxPrice: formatOptionalNumber(target?.maxPrice),

        notifications: {
            webEnabled: notif?.webEnabled ?? DEFAULT_TARGET_NOTIFICATION_CONFIG.webEnabled,
            discordEnabled:
                notif?.discordEnabled ?? DEFAULT_TARGET_NOTIFICATION_CONFIG.discordEnabled,
            notifyOnBuy: notif?.notifyOnBuy ?? DEFAULT_TARGET_NOTIFICATION_CONFIG.notifyOnBuy,
            notifyOnSell: notif?.notifyOnSell ?? DEFAULT_TARGET_NOTIFICATION_CONFIG.notifyOnSell,
            notifyOnReject:
                notif?.notifyOnReject ?? DEFAULT_TARGET_NOTIFICATION_CONFIG.notifyOnReject,
            notifyOnClose: notif?.notifyOnClose ?? DEFAULT_TARGET_NOTIFICATION_CONFIG.notifyOnClose,
            hasCustomDiscordWebhook: Boolean(notif?.hasCustomDiscordWebhook),
            discordWebhookUrl: "",
            clearDiscordWebhook: false,
        },
    };
}

interface ParsedNumberFieldResult {
    ok: boolean;
    value?: number | null;
    error?: string;
}

function parseOptionalNumberField(
    raw: string | number | null | undefined,
    label: string,
    isEditMode: boolean,
    options: { min: number; max?: number; allowZero?: boolean; integer?: boolean }
): ParsedNumberFieldResult {
    const trimmed = String(raw ?? "").trim();
    if (trimmed === "") {
        return { ok: true, value: isEditMode ? null : undefined };
    }
    const num = Number(trimmed);
    const allowZero = options.allowZero ?? true;
    const invalidMin = allowZero ? num < options.min : num <= options.min;
    if (!Number.isFinite(num) || invalidMin || (options.max !== undefined && num > options.max)) {
        return {
            ok: false,
            error:
                options.max !== undefined
                    ? `${label} doit être compris entre ${options.min} et ${options.max}.`
                    : `${label} doit être supérieur${allowZero ? " ou égal" : ""} à ${options.min}.`,
        };
    }
    if (options.integer && !Number.isInteger(num)) {
        return {
            ok: false,
            error: `${label} doit être un nombre entier.`,
        };
    }
    return { ok: true, value: num };
}

function resolveInheritBoolean(
    mode: InheritBooleanMode,
    isEditMode: boolean
): boolean | null | undefined {
    if (mode === "INHERIT") {
        return isEditMode ? null : undefined;
    }
    return mode === "YES";
}

function isValidHttpUrl(value: string): boolean {
    try {
        const parsed = new URL(value);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
        return false;
    }
}

export function validateAndBuildTargetPayload(
    draft: TargetFormDraft,
    options: {
        isEditMode: boolean;
        globalConfig: Pick<RiskConfig, "minPrice" | "maxPrice"> &
            Partial<Pick<RiskConfig, "adaptiveMinPercent" | "adaptiveMaxPercent">>;
    }
): TargetPayloadValidationResult {
    const { isEditMode, globalConfig } = options;

    const trimmedAddress = draft.address.trim();
    if (!isEditMode && !ETH_ADDRESS_REGEX.test(trimmedAddress)) {
        return {
            valid: false,
            tab: "IDENTITY",
            error: "L'adresse Polygon doit débuter par 0x suivi de 40 caractères hexadécimaux.",
        };
    }

    const trimmedAlias = draft.alias.trim();
    if (!trimmedAlias || trimmedAlias.length > 50) {
        return {
            valid: false,
            tab: "IDENTITY",
            error: "L'alias du trader est obligatoire (50 caractères max).",
        };
    }

    const trimmedProxy = draft.proxyAddress.trim();
    if (trimmedProxy && !ETH_ADDRESS_REGEX.test(trimmedProxy)) {
        return {
            valid: false,
            tab: "IDENTITY",
            error: "L'adresse proxy doit débuter par 0x suivi de 40 caractères hexadécimaux.",
        };
    }

    const trimmedUsername = draft.username.trim();
    if (trimmedUsername.length > 100) {
        return {
            valid: false,
            tab: "IDENTITY",
            error: "Le nom d'utilisateur ne peut pas dépasser 100 caractères.",
        };
    }

    // --- Copie & Sizing ---
    const parsedWeight = Number(draft.weightMultiplier);
    if (!Number.isFinite(parsedWeight) || parsedWeight < 0.01 || parsedWeight > 10) {
        return {
            valid: false,
            tab: "SIZING",
            error: "Le multiplicateur de poids doit être compris entre 0.01 et 10.",
        };
    }

    const balancePercentDisplayRes = parseOptionalNumberField(
        draft.balancePercentDisplay,
        "Pourcentage du solde (%)",
        isEditMode,
        { min: 0.1, max: 20, allowZero: true }
    );
    if (!balancePercentDisplayRes.ok) {
        return {
            valid: false,
            tab: "SIZING",
            error: balancePercentDisplayRes.error ?? "Pourcentage du solde invalide.",
        };
    }
    const balancePercentRatio =
        typeof balancePercentDisplayRes.value === "number"
            ? Math.round((balancePercentDisplayRes.value / 100) * 10_000) / 10_000
            : balancePercentDisplayRes.value;

    const fixedRes = parseOptionalNumberField(
        draft.fixedAmountUsdc,
        "Montant fixe USDC",
        isEditMode,
        { min: 0, allowZero: false }
    );
    if (!fixedRes.ok) {
        return {
            valid: false,
            tab: "SIZING",
            error: fixedRes.error ?? "Montant fixe invalide.",
        };
    }

    const whalePropRes = parseOptionalNumberField(
        draft.whaleProportionPercent,
        "Proportion de la baleine (%)",
        isEditMode,
        { min: 0.1, max: 1000, allowZero: true }
    );
    if (!whalePropRes.ok) {
        return {
            valid: false,
            tab: "SIZING",
            error: whalePropRes.error ?? "Proportion de la baleine invalide.",
        };
    }

    const adaptiveMinRes = parseOptionalNumberField(
        draft.adaptiveMinDisplay,
        "Pourcentage adaptatif min (%)",
        isEditMode,
        { min: 0.1, max: 100, allowZero: true }
    );
    if (!adaptiveMinRes.ok) {
        return {
            valid: false,
            tab: "SIZING",
            error: adaptiveMinRes.error ?? "Pourcentage adaptatif min invalide.",
        };
    }

    const adaptiveMaxRes = parseOptionalNumberField(
        draft.adaptiveMaxDisplay,
        "Pourcentage adaptatif max (%)",
        isEditMode,
        { min: 0.1, max: 100, allowZero: true }
    );
    if (!adaptiveMaxRes.ok) {
        return {
            valid: false,
            tab: "SIZING",
            error: adaptiveMaxRes.error ?? "Pourcentage adaptatif max invalide.",
        };
    }

    const effAdaptiveMin =
        typeof adaptiveMinRes.value === "number"
            ? adaptiveMinRes.value
            : globalConfig.adaptiveMinPercent;
    const effAdaptiveMax =
        typeof adaptiveMaxRes.value === "number"
            ? adaptiveMaxRes.value
            : globalConfig.adaptiveMaxPercent;
    if (
        typeof effAdaptiveMin === "number" &&
        typeof effAdaptiveMax === "number" &&
        effAdaptiveMin > effAdaptiveMax
    ) {
        return {
            valid: false,
            tab: "SIZING",
            error: `Le % adaptatif min (${effAdaptiveMin}%) doit être <= au % adaptatif max (${effAdaptiveMax}%).`,
        };
    }

    const capRes = parseOptionalNumberField(
        draft.maxUsdcPerTrade,
        "Plafond max par ordre",
        isEditMode,
        { min: 0, allowZero: false }
    );
    if (!capRes.ok) {
        return {
            valid: false,
            tab: "SIZING",
            error: capRes.error ?? "Plafond max par ordre invalide.",
        };
    }

    const minTradeRes = parseOptionalNumberField(
        draft.minTradeSizeUsdc,
        "Plancher d'ordre minimum",
        isEditMode,
        { min: 0, allowZero: true }
    );
    if (!minTradeRes.ok) {
        return {
            valid: false,
            tab: "SIZING",
            error: minTradeRes.error ?? "Plancher d'ordre minimum invalide.",
        };
    }

    // --- Risque & Sortie ---
    const slippageRes = parseOptionalNumberField(
        draft.maxSlippagePercent,
        "Slippage maximum (%)",
        isEditMode,
        { min: 0.1, max: 25.0, allowZero: true }
    );
    if (!slippageRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: slippageRes.error ?? "Slippage maximum invalide.",
        };
    }

    const negSlippageRes = parseOptionalNumberField(
        draft.maxNegativeSlippagePercent,
        "Slippage favorable max (%)",
        isEditMode,
        { min: 0, max: 100, allowZero: true }
    );
    if (!negSlippageRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: negSlippageRes.error ?? "Slippage favorable max invalide.",
        };
    }

    const maxResolutionDaysRes = parseOptionalNumberField(
        draft.maxResolutionDays,
        "Horizon max (jours)",
        isEditMode,
        { min: 0, max: 3650, allowZero: true, integer: true }
    );
    if (!maxResolutionDaysRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: maxResolutionDaysRes.error ?? "Horizon max invalide.",
        };
    }

    const cooldownRes = parseOptionalNumberField(
        draft.buyCooldownSeconds,
        "Cooldown anti-rafale (s)",
        isEditMode,
        { min: 0, max: 86_400, allowZero: true, integer: true }
    );
    if (!cooldownRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: cooldownRes.error ?? "Cooldown anti-rafale invalide.",
        };
    }

    const maxExpRes = parseOptionalNumberField(
        draft.maxExposureUsdc,
        "Budget max dédié",
        isEditMode,
        { min: 0, allowZero: true }
    );
    if (!maxExpRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: maxExpRes.error ?? "Budget max dédié invalide.",
        };
    }

    const minWhaleRes = parseOptionalNumberField(
        draft.minWhaleTradeUsdc,
        "Trade min baleine",
        isEditMode,
        { min: 0, allowZero: true }
    );
    if (!minWhaleRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: minWhaleRes.error ?? "Trade min baleine invalide.",
        };
    }

    const minPriceRes = parseOptionalNumberField(draft.minPrice, "Cote min", isEditMode, {
        min: 0.01,
        max: 0.98,
        allowZero: true,
    });
    if (!minPriceRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: minPriceRes.error ?? "Cote min invalide.",
        };
    }

    const maxPriceRes = parseOptionalNumberField(draft.maxPrice, "Cote max", isEditMode, {
        min: 0.02,
        max: 0.99,
        allowZero: true,
    });
    if (!maxPriceRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: maxPriceRes.error ?? "Cote max invalide.",
        };
    }

    const effMinPrice =
        typeof minPriceRes.value === "number" ? minPriceRes.value : globalConfig.minPrice;
    const effMaxPrice =
        typeof maxPriceRes.value === "number" ? maxPriceRes.value : globalConfig.maxPrice;
    if (effMinPrice >= effMaxPrice) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: `La cote minimale (${effMinPrice.toFixed(2)}) doit être inférieure à la cote maximale (${effMaxPrice.toFixed(2)}).`,
        };
    }

    const sellExitPercentRes = parseOptionalNumberField(
        draft.sellExitPercent,
        "Pourcentage de sortie (%)",
        isEditMode,
        { min: 1, max: 100, allowZero: true }
    );
    if (!sellExitPercentRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: sellExitPercentRes.error ?? "Pourcentage de sortie invalide.",
        };
    }

    const takeProfitRes = parseOptionalNumberField(
        draft.takeProfitPercent,
        "Take Profit (%)",
        isEditMode,
        { min: 0, max: 1000, allowZero: true }
    );
    if (!takeProfitRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: takeProfitRes.error ?? "Take Profit invalide.",
        };
    }

    const stopLossRes = parseOptionalNumberField(
        draft.stopLossPercent,
        "Stop Loss (%)",
        isEditMode,
        {
            min: 0,
            max: 99,
            allowZero: true,
        }
    );
    if (!stopLossRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: stopLossRes.error ?? "Stop Loss invalide.",
        };
    }

    const trailingStopRes = parseOptionalNumberField(
        draft.trailingStopPercent,
        "Trailing Stop (%)",
        isEditMode,
        { min: 0, max: 99, allowZero: true }
    );
    if (!trailingStopRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: trailingStopRes.error ?? "Trailing Stop invalide.",
        };
    }

    const maxHoldRes = parseOptionalNumberField(
        draft.maxHoldHours,
        "Durée max de détention (h)",
        isEditMode,
        { min: 0, max: 8760, allowZero: true }
    );
    if (!maxHoldRes.ok) {
        return {
            valid: false,
            tab: "RISK_EXIT",
            error: maxHoldRes.error ?? "Durée max de détention invalide.",
        };
    }

    // --- Notifications ---
    const trimmedWebhook = draft.notifications.discordWebhookUrl.trim();
    if (!draft.notifications.clearDiscordWebhook && trimmedWebhook.length > 0) {
        if (trimmedWebhook.length > 2048 || !isValidHttpUrl(trimmedWebhook)) {
            return {
                valid: false,
                tab: "NOTIFICATIONS",
                error: "L'URL du webhook Discord dédié doit être une URL HTTP/HTTPS valide (2048 car. max).",
            };
        }
    }

    const resolvedSizingMode =
        draft.sizingModeOverride === ""
            ? isEditMode
                ? null
                : undefined
            : draft.sizingModeOverride;

    const resolvedMinTradeBehavior =
        draft.minTradeBehavior === "" ? (isEditMode ? null : undefined) : draft.minTradeBehavior;

    const resolvedSellExitStrategy =
        draft.sellExitStrategy === "" ? (isEditMode ? null : undefined) : draft.sellExitStrategy;

    const resolvedOrderExecutionType =
        draft.orderExecutionType === ""
            ? isEditMode
                ? null
                : undefined
            : draft.orderExecutionType;

    const resolvedRejectOrderbook = resolveInheritBoolean(
        draft.rejectWhenOrderbookUnavailable,
        isEditMode
    );
    const resolvedAccumulation = resolveInheritBoolean(draft.allowMarketAccumulation, isEditMode);
    const resolvedCopySell = resolveInheritBoolean(draft.copySellMode, isEditMode);
    const resolvedAutoRedeem = resolveInheritBoolean(draft.autoRedeemMode, isEditMode);

    if (isEditMode) {
        const notificationsUpdate: NonNullable<UpdateTargetInput["notifications"]> = {
            webEnabled: draft.notifications.webEnabled,
            discordEnabled: draft.notifications.discordEnabled,
            notifyOnBuy: draft.notifications.notifyOnBuy,
            notifyOnSell: draft.notifications.notifyOnSell,
            notifyOnReject: draft.notifications.notifyOnReject,
            notifyOnClose: draft.notifications.notifyOnClose,
            ...(draft.notifications.clearDiscordWebhook
                ? { discordWebhookUrl: null }
                : trimmedWebhook.length > 0
                  ? { discordWebhookUrl: trimmedWebhook }
                  : {}),
        };

        const updateCandidate: UpdateTargetInput = {
            alias: trimmedAlias,
            proxyAddress: trimmedProxy ? trimmedProxy : null,
            ...(trimmedUsername ? { username: trimmedUsername } : {}),
            enabled: draft.enabled,
            simulationMode: draft.simulationMode,
            weightMultiplier: parsedWeight,
            sizingModeOverride: resolvedSizingMode,
            balancePercentPerTrade: balancePercentRatio,
            fixedAmountUsdc: fixedRes.value,
            whaleProportionPercent: whalePropRes.value,
            adaptiveMinPercent: adaptiveMinRes.value,
            adaptiveMaxPercent: adaptiveMaxRes.value,
            maxUsdcPerTrade: capRes.value,
            minTradeSizeUsdc: minTradeRes.value,
            minTradeBehavior: resolvedMinTradeBehavior,
            maxSlippagePercent: slippageRes.value,
            maxNegativeSlippagePercent: negSlippageRes.value,
            maxResolutionDays: maxResolutionDaysRes.value,
            rejectWhenOrderbookUnavailable: resolvedRejectOrderbook,
            buyCooldownSeconds: cooldownRes.value,
            maxExposureUsdc: maxExpRes.value,
            minWhaleTradeUsdc: minWhaleRes.value,
            allowMarketAccumulation: resolvedAccumulation,
            copySellOrders: resolvedCopySell,
            sellExitStrategy: resolvedSellExitStrategy,
            sellExitPercent: sellExitPercentRes.value,
            orderExecutionType: resolvedOrderExecutionType,
            takeProfitPercent: takeProfitRes.value,
            stopLossPercent: stopLossRes.value,
            trailingStopPercent: trailingStopRes.value,
            maxHoldHours: maxHoldRes.value,
            autoScoringExcluded: draft.autoScoringExcluded,
            autoRedeemEnabled: resolvedAutoRedeem,
            minPrice: minPriceRes.value,
            maxPrice: maxPriceRes.value,
            notifications: notificationsUpdate,
        };

        const parsed = UpdateTargetInputSchema.safeParse(updateCandidate);
        if (!parsed.success) {
            return {
                valid: false,
                tab: "IDENTITY",
                error: parsed.error.issues[0]?.message ?? "Paramètres de cible invalides.",
            };
        }

        return {
            valid: true,
            updatePayload: parsed.data,
        };
    }

    const createCandidate: AddTargetRawInput = {
        address: trimmedAddress,
        alias: trimmedAlias,
        ...(trimmedProxy ? { proxyAddress: trimmedProxy } : {}),
        ...(trimmedUsername ? { username: trimmedUsername } : {}),
        enabled: draft.enabled,
        simulationMode: draft.simulationMode,
        weightMultiplier: parsedWeight,
        ...(typeof resolvedSizingMode === "string"
            ? { sizingModeOverride: resolvedSizingMode }
            : {}),
        ...(typeof balancePercentRatio === "number"
            ? { balancePercentPerTrade: balancePercentRatio }
            : {}),
        ...(typeof fixedRes.value === "number" ? { fixedAmountUsdc: fixedRes.value } : {}),
        ...(typeof whalePropRes.value === "number"
            ? { whaleProportionPercent: whalePropRes.value }
            : {}),
        ...(typeof adaptiveMinRes.value === "number"
            ? { adaptiveMinPercent: adaptiveMinRes.value }
            : {}),
        ...(typeof adaptiveMaxRes.value === "number"
            ? { adaptiveMaxPercent: adaptiveMaxRes.value }
            : {}),
        ...(typeof capRes.value === "number" ? { maxUsdcPerTrade: capRes.value } : {}),
        ...(typeof minTradeRes.value === "number" ? { minTradeSizeUsdc: minTradeRes.value } : {}),
        ...(typeof resolvedMinTradeBehavior === "string"
            ? { minTradeBehavior: resolvedMinTradeBehavior }
            : {}),
        ...(typeof slippageRes.value === "number" ? { maxSlippagePercent: slippageRes.value } : {}),
        ...(typeof negSlippageRes.value === "number"
            ? { maxNegativeSlippagePercent: negSlippageRes.value }
            : {}),
        ...(typeof maxResolutionDaysRes.value === "number"
            ? { maxResolutionDays: maxResolutionDaysRes.value }
            : {}),
        ...(typeof resolvedRejectOrderbook === "boolean"
            ? { rejectWhenOrderbookUnavailable: resolvedRejectOrderbook }
            : {}),
        ...(typeof cooldownRes.value === "number" ? { buyCooldownSeconds: cooldownRes.value } : {}),
        ...(typeof maxExpRes.value === "number" ? { maxExposureUsdc: maxExpRes.value } : {}),
        ...(typeof minWhaleRes.value === "number" ? { minWhaleTradeUsdc: minWhaleRes.value } : {}),
        ...(typeof resolvedAccumulation === "boolean"
            ? { allowMarketAccumulation: resolvedAccumulation }
            : {}),
        ...(typeof resolvedCopySell === "boolean" ? { copySellOrders: resolvedCopySell } : {}),
        ...(typeof resolvedSellExitStrategy === "string"
            ? { sellExitStrategy: resolvedSellExitStrategy }
            : {}),
        ...(typeof sellExitPercentRes.value === "number"
            ? { sellExitPercent: sellExitPercentRes.value }
            : {}),
        ...(typeof resolvedOrderExecutionType === "string"
            ? { orderExecutionType: resolvedOrderExecutionType }
            : {}),
        ...(typeof takeProfitRes.value === "number"
            ? { takeProfitPercent: takeProfitRes.value }
            : {}),
        ...(typeof stopLossRes.value === "number" ? { stopLossPercent: stopLossRes.value } : {}),
        ...(typeof trailingStopRes.value === "number"
            ? { trailingStopPercent: trailingStopRes.value }
            : {}),
        ...(typeof maxHoldRes.value === "number" ? { maxHoldHours: maxHoldRes.value } : {}),
        ...(draft.autoScoringExcluded ? { autoScoringExcluded: true } : {}),
        ...(typeof resolvedAutoRedeem === "boolean"
            ? { autoRedeemEnabled: resolvedAutoRedeem }
            : {}),
        ...(typeof minPriceRes.value === "number" ? { minPrice: minPriceRes.value } : {}),
        ...(typeof maxPriceRes.value === "number" ? { maxPrice: maxPriceRes.value } : {}),
        notifications: {
            webEnabled: draft.notifications.webEnabled,
            discordEnabled: draft.notifications.discordEnabled,
            notifyOnBuy: draft.notifications.notifyOnBuy,
            notifyOnSell: draft.notifications.notifyOnSell,
            notifyOnReject: draft.notifications.notifyOnReject,
            notifyOnClose: draft.notifications.notifyOnClose,
            ...(trimmedWebhook.length > 0 ? { discordWebhookUrl: trimmedWebhook } : {}),
        },
    };

    const parsed = AddTargetInputSchema.safeParse(createCandidate);
    if (!parsed.success) {
        return {
            valid: false,
            tab: "IDENTITY",
            error: parsed.error.issues[0]?.message ?? "Paramètres de création de cible invalides.",
        };
    }

    return {
        valid: true,
        createPayload: createCandidate,
    };
}
