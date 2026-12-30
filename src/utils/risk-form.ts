export interface RiskFormNumericInputs {
    readonly balancePercentDisplay: unknown;
    readonly fixedTradeAmount: unknown;
    readonly whaleProportionPercent: unknown;
    readonly adaptiveMinDisplay?: unknown;
    readonly adaptiveMaxDisplay?: unknown;
    readonly adaptiveThresholdUsdc?: unknown;
    readonly maxSlippage: unknown;
    readonly maxNegativeSlippagePercent?: unknown;
    readonly maxCap: unknown;
    readonly maxExposureMarket: unknown;
    readonly maxExposureWhale: unknown;
    readonly minCashReserve: unknown;
    readonly minTradeSize: unknown;
    readonly minWhaleTradeUsdc: unknown;
    readonly buyCooldownSeconds: unknown;
    readonly maxOpenPositions: unknown;
    readonly maxDailyLossUsdc: unknown;
    readonly minPrice: unknown;
    readonly maxPrice: unknown;
    readonly maxResolutionDays?: unknown;
    readonly sellExitPercent: unknown;
    readonly profitReinvestmentPercent: unknown;
    readonly useAllocatedCap: boolean;
    readonly maxAllocatedCapital: unknown;
    readonly maxSignalAgeSeconds?: unknown;
    readonly maxSpreadPoints?: unknown;
    readonly minOrderbookLiquidityPercent?: unknown;
    readonly maxConsecutiveTargetFailures?: unknown;
    readonly targetFailureCooldownMinutes?: unknown;
    readonly hybridClobSellMinPrice?: unknown;
    readonly expiredPositionReleaseMinutes?: unknown;
    readonly makerPriceOffsetTicks?: unknown;
    readonly makerRestTimeoutSeconds?: unknown;
    readonly takeProfitPercent?: unknown;
    readonly stopLossPercent?: unknown;
    readonly trailingStopPercent?: unknown;
    readonly maxHoldHours?: unknown;
    readonly scoringMinTrades?: unknown;
    readonly scoringMinWinRatePercent?: unknown;
    readonly scoringMinProfitFactor?: unknown;
    readonly scoringMaxDrawdownPercent?: unknown;
    readonly scoringMinConsistencyPercent?: unknown;
    readonly scoringLookbackDays?: unknown;
    readonly scoringIntervalMinutes?: unknown;
    readonly dynamicMinMultiplier?: unknown;
    readonly dynamicMaxMultiplier?: unknown;
    readonly lossReductionPercent?: unknown;
    readonly lossGraceCount?: unknown;
    readonly winBoostPercent?: unknown;
    readonly winGraceCount?: unknown;
    readonly maxWinBoostSteps?: unknown;
}

export type RiskFormNumericFieldKey = Exclude<keyof RiskFormNumericInputs, "useAllocatedCap">;

export type RiskFormValidationResult =
    | { readonly valid: true }
    | { readonly valid: false; readonly field: RiskFormNumericFieldKey; readonly error: string };

interface NumericFieldRule {
    readonly key: RiskFormNumericFieldKey;
    readonly label: string;
    readonly min: number;
    readonly max?: number;
    readonly minInclusive?: boolean;
    readonly integer?: boolean;
    readonly allowZeroHint?: boolean;
    readonly activeWhen?: (inputs: RiskFormNumericInputs) => boolean;
}

const NUMERIC_FIELD_RULES: readonly NumericFieldRule[] = [
    {
        key: "balancePercentDisplay",
        label: "Pourcentage du cash par trade (%)",
        min: 0.1,
        max: 20,
    },
    {
        key: "fixedTradeAmount",
        label: "Montant fixe par ordre ($)",
        min: 1,
    },
    {
        key: "whaleProportionPercent",
        label: "Proportion de la mise de la baleine (%)",
        min: 0.1,
        max: 1000,
    },
    {
        key: "minTradeSize",
        label: "Plancher d'ordre minimum ($)",
        min: 0,
        allowZeroHint: true,
    },
    {
        key: "maxAllocatedCapital",
        label: "Capital de base max confié au bot ($)",
        min: 1,
        activeWhen: (inputs) => inputs.useAllocatedCap,
    },
    {
        key: "profitReinvestmentPercent",
        label: "Part des gains réinvestie (%)",
        min: 0,
        max: 100,
    },
    {
        key: "maxCap",
        label: "Max par ordre ($)",
        min: 0,
        minInclusive: false,
    },
    {
        key: "maxExposureMarket",
        label: "Max par marché ($)",
        min: 0,
        allowZeroHint: true,
    },
    {
        key: "maxExposureWhale",
        label: "Max par baleine ($)",
        min: 0,
        allowZeroHint: true,
    },
    {
        key: "minCashReserve",
        label: "Réserve cash minimum ($)",
        min: 0,
    },
    {
        key: "maxOpenPositions",
        label: "Max positions ouvertes",
        min: 0,
        integer: true,
        allowZeroHint: true,
    },
    {
        key: "maxDailyLossUsdc",
        label: "Perte max par jour UTC ($)",
        min: 0,
        allowZeroHint: true,
    },
    {
        key: "minPrice",
        label: "Cote minimum",
        min: 0.01,
        max: 0.98,
    },
    {
        key: "maxPrice",
        label: "Cote maximum",
        min: 0.02,
        max: 0.99,
    },
    {
        key: "maxSlippage",
        label: "Slippage maximum toléré (%)",
        min: 0.1,
        max: 25,
    },
    {
        key: "buyCooldownSeconds",
        label: "Délai anti-rafale (secondes)",
        min: 0,
        max: 86_400,
        integer: true,
    },
    {
        key: "minWhaleTradeUsdc",
        label: "Mise min de la baleine ($)",
        min: 0,
        allowZeroHint: true,
    },
    {
        key: "sellExitPercent",
        label: "Pourcentage de sortie (%)",
        min: 1,
        max: 100,
    },
    {
        key: "adaptiveMinDisplay",
        label: "Pourcentage adaptatif minimum (%)",
        min: 0.1,
        max: 100,
        activeWhen: (inputs) => inputs.adaptiveMinDisplay !== undefined,
    },
    {
        key: "adaptiveMaxDisplay",
        label: "Pourcentage adaptatif maximum (%)",
        min: 0.1,
        max: 100,
        activeWhen: (inputs) => inputs.adaptiveMaxDisplay !== undefined,
    },
    {
        key: "adaptiveThresholdUsdc",
        label: "Seuil de référence baleine adaptatif ($)",
        min: 1,
        activeWhen: (inputs) => inputs.adaptiveThresholdUsdc !== undefined,
    },
    {
        key: "maxNegativeSlippagePercent",
        label: "Slippage favorable max toléré (%)",
        min: 0,
        max: 100,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.maxNegativeSlippagePercent !== undefined,
    },
    {
        key: "maxResolutionDays",
        label: "Horizon maximal avant résolution (jours)",
        min: 0,
        max: 3650,
        integer: true,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.maxResolutionDays !== undefined,
    },
    {
        key: "maxSignalAgeSeconds",
        label: "Âge maximal du signal (s)",
        min: 0,
        max: 3600,
        integer: true,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.maxSignalAgeSeconds !== undefined,
    },
    {
        key: "maxSpreadPoints",
        label: "Spread maximal toléré (points / cents)",
        min: 0,
        max: 100,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.maxSpreadPoints !== undefined,
    },
    {
        key: "minOrderbookLiquidityPercent",
        label: "Liquidité carnet requise (%)",
        min: 0,
        max: 100,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.minOrderbookLiquidityPercent !== undefined,
    },
    {
        key: "maxConsecutiveTargetFailures",
        label: "Seuil d'échecs circuit breaker",
        min: 0,
        max: 50,
        integer: true,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.maxConsecutiveTargetFailures !== undefined,
    },
    {
        key: "targetFailureCooldownMinutes",
        label: "Cooldown circuit breaker (minutes)",
        min: 1,
        max: 10_080,
        integer: true,
        activeWhen: (inputs) => inputs.targetFailureCooldownMinutes !== undefined,
    },
    {
        key: "hybridClobSellMinPrice",
        label: "Prix min de sortie CLOB hybride ($)",
        min: 0.9,
        max: 0.999,
        activeWhen: (inputs) => inputs.hybridClobSellMinPrice !== undefined,
    },
    {
        key: "expiredPositionReleaseMinutes",
        label: "Libération exposition expirée (min)",
        min: 0,
        max: 10_080,
        integer: true,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.expiredPositionReleaseMinutes !== undefined,
    },
    {
        key: "makerPriceOffsetTicks",
        label: "Décalage prix Maker GTC (ticks)",
        min: -10,
        max: 10,
        integer: true,
        activeWhen: (inputs) => inputs.makerPriceOffsetTicks !== undefined,
    },
    {
        key: "makerRestTimeoutSeconds",
        label: "Timeout ordre Maker GTC (s)",
        min: 0,
        max: 3600,
        integer: true,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.makerRestTimeoutSeconds !== undefined,
    },
    {
        key: "takeProfitPercent",
        label: "Take Profit (%)",
        min: 0,
        max: 1000,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.takeProfitPercent !== undefined,
    },
    {
        key: "stopLossPercent",
        label: "Stop Loss (%)",
        min: 0,
        max: 99,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.stopLossPercent !== undefined,
    },
    {
        key: "trailingStopPercent",
        label: "Trailing Stop (%)",
        min: 0,
        max: 99,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.trailingStopPercent !== undefined,
    },
    {
        key: "maxHoldHours",
        label: "Durée max de détention (heures)",
        min: 0,
        max: 8760,
        allowZeroHint: true,
        activeWhen: (inputs) => inputs.maxHoldHours !== undefined,
    },
    {
        key: "scoringMinTrades",
        label: "Nombre min de trades (Scoring)",
        min: 1,
        max: 1000,
        integer: true,
        activeWhen: (inputs) => inputs.scoringMinTrades !== undefined,
    },
    {
        key: "scoringMinWinRatePercent",
        label: "Win-Rate min Scoring (%)",
        min: 0,
        max: 100,
        activeWhen: (inputs) => inputs.scoringMinWinRatePercent !== undefined,
    },
    {
        key: "scoringMinProfitFactor",
        label: "Profit Factor min Scoring",
        min: 0,
        max: 20,
        activeWhen: (inputs) => inputs.scoringMinProfitFactor !== undefined,
    },
    {
        key: "scoringMaxDrawdownPercent",
        label: "Drawdown max Scoring (%)",
        min: 0,
        max: 100,
        activeWhen: (inputs) => inputs.scoringMaxDrawdownPercent !== undefined,
    },
    {
        key: "scoringMinConsistencyPercent",
        label: "Régularité min Scoring (%)",
        min: 0,
        max: 100,
        activeWhen: (inputs) => inputs.scoringMinConsistencyPercent !== undefined,
    },
    {
        key: "scoringLookbackDays",
        label: "Fenêtre Scoring (jours)",
        min: 1,
        max: 365,
        integer: true,
        activeWhen: (inputs) => inputs.scoringLookbackDays !== undefined,
    },
    {
        key: "scoringIntervalMinutes",
        label: "Fréquence recalcul Scoring (minutes)",
        min: 5,
        max: 1440,
        integer: true,
        activeWhen: (inputs) => inputs.scoringIntervalMinutes !== undefined,
    },
    {
        key: "dynamicMinMultiplier",
        label: "Plancher multiplicateur de série",
        min: 0.1,
        max: 1,
        activeWhen: (inputs) => inputs.dynamicMinMultiplier !== undefined,
    },
    {
        key: "dynamicMaxMultiplier",
        label: "Plafond multiplicateur de série",
        min: 1,
        max: 5,
        activeWhen: (inputs) => inputs.dynamicMaxMultiplier !== undefined,
    },
    {
        key: "lossReductionPercent",
        label: "Réduction par perte consécutive (%)",
        min: 0,
        max: 50,
        activeWhen: (inputs) => inputs.lossReductionPercent !== undefined,
    },
    {
        key: "lossGraceCount",
        label: "Pertes de grâce avant réduction",
        min: 0,
        max: 10,
        integer: true,
        activeWhen: (inputs) => inputs.lossGraceCount !== undefined,
    },
    {
        key: "winBoostPercent",
        label: "Bonus par gain consécutif (%)",
        min: 0,
        max: 50,
        activeWhen: (inputs) => inputs.winBoostPercent !== undefined,
    },
    {
        key: "winGraceCount",
        label: "Gains de grâce avant bonus",
        min: 0,
        max: 10,
        integer: true,
        activeWhen: (inputs) => inputs.winGraceCount !== undefined,
    },
    {
        key: "maxWinBoostSteps",
        label: "Nombre max de paliers bonus",
        min: 0,
        max: 10,
        integer: true,
        activeWhen: (inputs) => inputs.maxWinBoostSteps !== undefined,
    },
];

/**
 * Indique si une valeur liée via v-model.number est vide ou non numérique (ex: champ effacé = "").
 */
export function isEmptyNumericInput(raw: unknown): boolean {
    if (raw === null || raw === undefined) return true;
    if (typeof raw === "string") return raw.trim() === "" || !Number.isFinite(Number(raw));
    if (typeof raw === "number") return !Number.isFinite(raw);
    return true;
}

/**
 * Convertit une valeur brute (potentiellement "" lors d'une saisie v-model.number) en nombre fini sûr.
 */
export function toFiniteNumberOr(raw: unknown, fallback: number): number {
    if (typeof raw === "number") {
        return Number.isFinite(raw) ? raw : fallback;
    }
    if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (trimmed === "") return fallback;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : fallback;
    }
    return fallback;
}

/**
 * Formate un champ numérique potentiellement vidé sans jamais lever d'exception sur .toFixed().
 */
export function formatFixedNumber(raw: unknown, decimals = 2, fallback = 0): string {
    return toFiniteNumberOr(raw, fallback).toFixed(decimals);
}

/**
 * Renumérote séquentiellement un libellé d'étape du simulateur (ex: "5. Plafonds" -> "4. Plafonds" sans plancher).
 */
export function formatSimulationStepLabel(label: string, index: number): string {
    const stripped = label.replace(/^\d+\.\s*/, "").trim();
    return `${index + 1}. ${stripped || label}`;
}

/**
 * Indique si au moins un champ numérique actif du formulaire de risque est actuellement vide.
 */
export function hasEmptyRiskNumericInputs(inputs: RiskFormNumericInputs): boolean {
    for (const rule of NUMERIC_FIELD_RULES) {
        if (rule.activeWhen && !rule.activeWhen(inputs)) continue;
        if (isEmptyNumericInput(inputs[rule.key])) {
            return true;
        }
    }
    return false;
}

/**
 * Valide tous les champs numériques du panneau de risque avant soumission API.
 */
export function validateRiskFormInputs(inputs: RiskFormNumericInputs): RiskFormValidationResult {
    for (const rule of NUMERIC_FIELD_RULES) {
        if (rule.activeWhen && !rule.activeWhen(inputs)) continue;

        const raw = inputs[rule.key];
        if (isEmptyNumericInput(raw)) {
            const zeroHint = rule.allowZeroHint ? " (saisissez 0 pour désactiver)" : "";
            return {
                valid: false,
                field: rule.key,
                error: `Le champ « ${rule.label} » est requis${zeroHint}.`,
            };
        }

        const num = Number(raw);
        const minInclusive = rule.minInclusive ?? true;
        const belowMin = minInclusive ? num < rule.min : num <= rule.min;
        if (belowMin || (rule.max !== undefined && num > rule.max)) {
            const rangeText =
                rule.max !== undefined
                    ? `doit être compris entre ${rule.min} et ${rule.max}`
                    : `doit être ${minInclusive ? "au moins égal à" : "strictement supérieur à"} ${rule.min}`;
            return {
                valid: false,
                field: rule.key,
                error: `Le champ « ${rule.label} » ${rangeText}.`,
            };
        }

        if (rule.integer && !Number.isInteger(num)) {
            return {
                valid: false,
                field: rule.key,
                error: `Le champ « ${rule.label} » doit être un nombre entier.`,
            };
        }
    }

    if (
        inputs.adaptiveMinDisplay !== undefined &&
        inputs.adaptiveMaxDisplay !== undefined &&
        Number(inputs.adaptiveMinDisplay) > Number(inputs.adaptiveMaxDisplay)
    ) {
        return {
            valid: false,
            field: "adaptiveMinDisplay",
            error: "Le pourcentage adaptatif min doit être inférieur ou égal au pourcentage max.",
        };
    }

    if (
        inputs.dynamicMinMultiplier !== undefined &&
        inputs.dynamicMaxMultiplier !== undefined &&
        Number(inputs.dynamicMinMultiplier) > Number(inputs.dynamicMaxMultiplier)
    ) {
        return {
            valid: false,
            field: "dynamicMinMultiplier",
            error: "Le plancher du multiplicateur de série doit être <= au plafond.",
        };
    }

    return { valid: true };
}
