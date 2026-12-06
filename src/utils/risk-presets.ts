import type { OrderLimitingFactor, RiskConfig } from "@lotso-trading/shared";

export interface RiskPresetDefinition {
    readonly id: "PRUDENT" | "BALANCED" | "AGGRESSIVE" | "FIXED_10";
    readonly name: string;
    readonly badge: string;
    readonly variant: "success" | "info" | "warning" | "indigo";
    readonly description: string;
    readonly patch: Partial<RiskConfig>;
}

export const RISK_PRESETS: readonly RiskPresetDefinition[] = [
    {
        id: "PRUDENT",
        name: "Prudent",
        badge: "2% · Protection 75%",
        variant: "success",
        description: "Petites mises, cotes équilibrées (0.10–0.85) et 75% des gains sécurisés.",
        patch: {
            sizingMode: "PERCENT_BALANCE",
            balancePercentPerTrade: 0.02,
            maxCapPerTradeUsdc: 25,
            maxExposurePerMarketUsdc: 75,
            maxExposurePerTargetUsdc: 150,
            minCashReserveUsdc: 10,
            minTradeSizeUsdc: 2,
            minTradeBehavior: "SKIP",
            maxSlippagePercent: 1.5,
            minPrice: 0.1,
            maxPrice: 0.85,
            profitReinvestmentPercent: 25,
            buyCooldownSeconds: 60,
            maxOpenPositions: 10,
            allowMarketAccumulation: false,
            copySellOrders: true,
            sellExitStrategy: "FULL_EXIT",
        },
    },
    {
        id: "BALANCED",
        name: "Équilibré",
        badge: "5% · Protection 50%",
        variant: "info",
        description: "Compromis polyvalent : 5% par ordre, cotes 0.05–0.90 et 50% réinvesti.",
        patch: {
            sizingMode: "PERCENT_BALANCE",
            balancePercentPerTrade: 0.05,
            maxCapPerTradeUsdc: 50,
            maxExposurePerMarketUsdc: 150,
            maxExposurePerTargetUsdc: 300,
            minCashReserveUsdc: 5,
            minTradeSizeUsdc: 2,
            minTradeBehavior: "CLAMP_TO_MIN",
            maxSlippagePercent: 2.5,
            minPrice: 0.05,
            maxPrice: 0.9,
            profitReinvestmentPercent: 50,
            buyCooldownSeconds: 30,
            maxOpenPositions: 0,
            allowMarketAccumulation: true,
            copySellOrders: true,
            sellExitStrategy: "FULL_EXIT",
        },
    },
    {
        id: "AGGRESSIVE",
        name: "Agressif",
        badge: "10% · Composés 100%",
        variant: "warning",
        description:
            "Croissance rapide : 10% par trade, tous les gains réinvestis, tolérance élargie.",
        patch: {
            sizingMode: "PERCENT_BALANCE",
            balancePercentPerTrade: 0.1,
            maxCapPerTradeUsdc: 100,
            maxExposurePerMarketUsdc: 300,
            maxExposurePerTargetUsdc: 600,
            minCashReserveUsdc: 2,
            minTradeSizeUsdc: 2,
            minTradeBehavior: "CLAMP_TO_MIN",
            maxSlippagePercent: 4.0,
            minPrice: 0.02,
            maxPrice: 0.95,
            profitReinvestmentPercent: 100,
            buyCooldownSeconds: 10,
            maxOpenPositions: 0,
            allowMarketAccumulation: true,
            copySellOrders: true,
            sellExitStrategy: "FULL_EXIT",
        },
    },
    {
        id: "FIXED_10",
        name: "Montant Fixe ($10)",
        badge: "$10 / trade",
        variant: "indigo",
        description: "Mise toujours $10 par signal (filtre les micro-ordres baleines < $10).",
        patch: {
            sizingMode: "FIXED_USDC",
            fixedTradeAmountUsdc: 10,
            maxCapPerTradeUsdc: 25,
            maxExposurePerMarketUsdc: 100,
            maxExposurePerTargetUsdc: 250,
            minCashReserveUsdc: 5,
            minTradeSizeUsdc: 1,
            minTradeBehavior: "SKIP",
            minWhaleTradeUsdc: 10,
            maxSlippagePercent: 2.5,
            minPrice: 0.05,
            maxPrice: 0.9,
            profitReinvestmentPercent: 50,
            buyCooldownSeconds: 60,
            allowMarketAccumulation: true,
            copySellOrders: true,
            sellExitStrategy: "FULL_EXIT",
        },
    },
];

export const LIMITING_FACTOR_LABELS: Record<OrderLimitingFactor, string> = {
    NONE: "Aucun plafond bloquant",
    MIN_FLOOR: "Remonté au plancher minimum",
    TARGET_CAP: "Plafond par ordre de la baleine",
    GLOBAL_CAP: "Plafond max global par ordre",
    MARKET_EXPOSURE: "Capacité restante sur ce marché",
    TARGET_EXPOSURE: "Capacité restante sur cette baleine",
    AVAILABLE_CASH: "Cash utilisable par le bot",
};
