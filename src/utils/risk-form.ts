export interface RiskFormNumericInputs {
    readonly balancePercentDisplay: unknown;
    readonly fixedTradeAmount: unknown;
    readonly whaleProportionPercent: unknown;
    readonly maxSlippage: unknown;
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
    readonly sellExitPercent: unknown;
    readonly profitReinvestmentPercent: unknown;
    readonly useAllocatedCap: boolean;
    readonly maxAllocatedCapital: unknown;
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

    return { valid: true };
}
