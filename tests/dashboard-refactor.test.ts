/// <reference lib="deno.ns" />
import { assertEquals, assertMatch, assertNotMatch } from "jsr:@std/assert";
import {
    DEFAULT_RISK_CONFIG,
    type ExecutedTrade,
    formatDisplayVersion,
    type OpenPosition,
    type PeriodSummaryItem,
    RiskConfigSchema,
    type TargetTrader,
    validateRiskConfigCoherence,
} from "@lotso-trading/shared";
import { createPinia, setActivePinia } from "pinia";
import { nextTick, ref } from "vue";
import { api } from "../src/api/http-client.ts";
import { DEFAULT_PAGE_SIZE, usePagination } from "../src/composables/use-pagination.ts";
import {
    computeBotBudgetBreakdown,
    usePortfolioMetrics,
} from "../src/composables/use-portfolio-metrics.ts";
import { useConfigStore } from "../src/stores/use-config.store.ts";
import { useMetricsStore } from "../src/stores/use-metrics.store.ts";
import { usePeriodSummaryStore } from "../src/stores/use-period-summary.store.ts";
import { usePositionsStore } from "../src/stores/use-positions.store.ts";
import { useSystemStore } from "../src/stores/use-system.store.ts";
import { useTradesStore } from "../src/stores/use-trades.store.ts";
import { getClosedPositionOutcome, isClosedPositionWin } from "../src/utils/closed-outcome.ts";
import {
    formatCurrency,
    formatSignedCurrency,
    formatSignedPercent,
    getRelativeExpiry,
    truncateAddress,
} from "../src/utils/formatters.ts";
import {
    formatFixedNumber,
    formatSimulationStepLabel,
    hasEmptyRiskNumericInputs,
    isEmptyNumericInput,
    type RiskFormNumericInputs,
    toFiniteNumberOr,
    validateRiskFormInputs,
} from "../src/utils/risk-form.ts";
import { RISK_PRESETS } from "../src/utils/risk-presets.ts";
import { computeTargetPerformance, sortTargets } from "../src/utils/targets-sort.ts";

function resetTestPinia(): void {
    try {
        globalThis.localStorage?.clear();
    } catch {
        // Ignore si localStorage indisponible
    }
    setActivePinia(createPinia());
}

Deno.test("usePagination - pagine à 20 par défaut, ajuste pageSize et clamp la page", async () => {
    const source = ref(Array.from({ length: 45 }, (_, i) => i + 1));
    const pager = usePagination(source);

    assertEquals(pager.pageSize.value, DEFAULT_PAGE_SIZE);
    assertEquals(pager.page.value, 1);
    assertEquals(pager.totalPages.value, 3);
    assertEquals(pager.paginatedItems.value.length, 20);
    assertEquals(pager.paginatedItems.value[0], 1);

    pager.setPage(3);
    assertEquals(pager.page.value, 3);
    assertEquals(pager.paginatedItems.value.length, 5);
    assertEquals(pager.paginatedItems.value[0], 41);

    // Changement de taille de page revient page 1
    pager.setPageSize(50);
    assertEquals(pager.page.value, 1);
    assertEquals(pager.totalPages.value, 1);
    assertEquals(pager.paginatedItems.value.length, 45);

    // Réduction de la source sur page > maxPages ramène la page dans les bornes
    pager.setPageSize(10);
    pager.setPage(5);
    assertEquals(pager.page.value, 5);
    source.value = [1, 2, 3];
    await nextTick();
    assertEquals(pager.page.value, 1);
    assertEquals(pager.totalPages.value, 1);
});

Deno.test("sortTargets - trie par W/L, winRate, gain (realizedPnl) et trades en ASC/DESC", () => {
    const makeTarget = (
        id: string,
        alias: string,
        stats: Partial<TargetTrader["stats"]>
    ): TargetTrader => ({
        id,
        address: `0x${id.padEnd(40, "0")}`,
        alias,
        enabled: true,
        weightMultiplier: 1.0,
        stats: {
            totalCopiedTrades: 0,
            totalCopiedVolumeUsdc: 0,
            realizedPnlUsdc: 0,
            wonTrades: 0,
            lostTrades: 0,
            winRatePercent: 0,
            ...stats,
        },
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
    });

    const alpha = makeTarget("a", "Alpha", {
        wonTrades: 8,
        lostTrades: 2,
        realizedPnlUsdc: 250,
        totalCopiedTrades: 15,
    }); // wlDiff=+6, winRate=80%, pnl=250, trades=15
    const beta = makeTarget("b", "Beta", {
        wonTrades: 2,
        lostTrades: 5,
        realizedPnlUsdc: -120,
        totalCopiedTrades: 40,
    }); // wlDiff=-3, winRate=28.6%, pnl=-120, trades=40
    const gamma = makeTarget("c", "Gamma", {
        wonTrades: 4,
        lostTrades: 0,
        realizedPnlUsdc: 90,
        totalCopiedTrades: 5,
    }); // wlDiff=+4, winRate=100%, pnl=90, trades=5

    const closed: OpenPosition[] = [];
    const list = [alpha, beta, gamma];
    const perfMap = new Map(list.map((t) => [t.id, computeTargetPerformance(t, closed)]));

    assertEquals(
        sortTargets(list, perfMap, "wl", "desc").map((t) => t.id),
        ["a", "c", "b"]
    );
    assertEquals(
        sortTargets(list, perfMap, "wl", "asc").map((t) => t.id),
        ["b", "c", "a"]
    );
    assertEquals(
        sortTargets(list, perfMap, "winRate", "desc").map((t) => t.id),
        ["c", "a", "b"]
    );
    assertEquals(
        sortTargets(list, perfMap, "realizedPnl", "desc").map((t) => t.id),
        ["a", "c", "b"]
    );
    assertEquals(
        sortTargets(list, perfMap, "realizedPnl", "asc").map((t) => t.id),
        ["b", "c", "a"]
    );
    assertEquals(
        sortTargets(list, perfMap, "trades", "desc").map((t) => t.id),
        ["b", "a", "c"]
    );
    assertEquals(
        sortTargets(list, perfMap, "trades", "asc").map((t) => t.id),
        ["c", "a", "b"]
    );
});

Deno.test("useTradesStore - gère filtres multi-critères, tri et pagination", async () => {
    resetTestPinia();
    const origGetTrades = api.getTrades;

    try {
        let lastParams: Record<string, unknown> = {};
        const sampleTrade: ExecutedTrade = {
            id: "tr-1",
            detectedTradeId: "det-1",
            targetAddress: "0x1111111111111111111111111111111111111111",
            conditionId: "0xcond1",
            assetAddress: "0xasset",
            marketQuestion: "Will BTC hit 120k?",
            side: "BUY",
            outcomeLabel: "Yes",
            targetPrice: 0.498,
            executedPrice: 0.5,
            shares: 100,
            costUsdc: 50,
            slippagePercent: 0.4,
            status: "FILLED",
            isDryRun: true,
            executedAt: Date.now(),
        };

        api.getTrades = async (params) => {
            lastParams = params as Record<string, unknown>;
            return {
                items: [sampleTrade],
                total: 42,
                page: params?.page ?? 1,
                limit: params?.limit ?? 20,
                totalPages: Math.ceil(42 / (params?.limit ?? 20)),
            };
        };

        const store = useTradesStore();
        assertEquals(store.pageSize, 20);

        await store.setStatusFilter("FILLED");
        assertEquals(lastParams.status, "FILLED");
        assertEquals(lastParams.page, 1);

        await store.setSideFilter("BUY");
        assertEquals(lastParams.side, "BUY");

        await store.setModeFilter("DRY_RUN");
        assertEquals(lastParams.isDryRun, "DRY_RUN");

        await store.setSearch("BTC");
        assertEquals(lastParams.search, "BTC");

        await store.toggleSort("costUsdc");
        assertEquals(lastParams.sortBy, "costUsdc");
        assertEquals(lastParams.sortOrder, "desc");

        await store.toggleSort("costUsdc");
        assertEquals(lastParams.sortOrder, "asc");

        await store.setPageSize(50);
        assertEquals(store.pageSize, 50);
        assertEquals(store.totalPages, 1);

        await store.resetFilters();
        assertEquals(store.filterStatus, "ALL");
        assertEquals(store.filterSide, "ALL");
        assertEquals(store.filterMode, "ALL");
        assertEquals(store.searchQuery, "");
        assertEquals(store.sortBy, "executedAt");
        assertEquals(store.sortOrder, "desc");
    } finally {
        api.getTrades = origGetTrades;
        resetTestPinia();
    }
});

Deno.test("usePeriodSummaryStore - change la granularité, le tri et la pagination", async () => {
    resetTestPinia();
    const origGetPeriodSummary = api.getPeriodSummary;

    try {
        let lastParams: Record<string, unknown> = {};
        const dayItem: PeriodSummaryItem = {
            periodKey: "2026-11-19",
            periodLabel: "19 nov. 2026",
            startTimestamp: 1795046400000,
            endTimestamp: 1795132799999,
            count: 5,
            tradesCount: 7,
            winCount: 4,
            lossCount: 1,
            cancelledCount: 0,
            winRate: 80,
            totalInvested: 200,
            totalPayout: 260,
            totalGains: 80,
            totalLosses: 20,
            netPnl: 60,
            totalShares: 260,
            avgEntryPrice: 0.5,
            roiPercent: 30,
        };

        api.getPeriodSummary = async (params) => {
            lastParams = (params ?? {}) as unknown as Record<string, unknown>;
            return {
                granularity: params?.granularity ?? "day",
                items: [dayItem],
                total: 1,
                page: params?.page ?? 1,
                limit: params?.limit ?? 20,
                totalPages: 1,
                totals: {
                    count: 5,
                    totalInvested: 200,
                    totalPayout: 260,
                    totalGains: 80,
                    totalLosses: 20,
                    netPnl: 60,
                    totalShares: 260,
                    avgEntryPrice: 0.5,
                    winCount: 4,
                    lossCount: 1,
                    cancelledCount: 0,
                    winRate: 80,
                    roiPercent: 30,
                },
                bestPeriod: dayItem,
                worstPeriod: dayItem,
                avgNetPnlPerPeriod: 60,
            };
        };

        const store = usePeriodSummaryStore();
        await store.loadPage(1);
        assertEquals(lastParams.granularity, "day");
        assertEquals(store.items.length, 1);
        assertEquals(store.bestPeriod?.periodKey, "2026-11-19");

        await store.setGranularity("month");
        assertEquals(store.granularity, "month");
        assertEquals(lastParams.granularity, "month");
        assertEquals(lastParams.page, 1);

        await store.toggleSort("netPnl");
        assertEquals(lastParams.sortBy, "netPnl");
        assertEquals(lastParams.sortOrder, "desc");
    } finally {
        api.getPeriodSummary = origGetPeriodSummary;
        resetTestPinia();
    }
});

Deno.test("useSystemStore - récupère les versions et applique les mises à jour temps réel", async () => {
    setActivePinia(createPinia());
    const origGetVersions = api.getSystemVersions;

    try {
        api.getSystemVersions = async () => ({
            api: "1.0.0-develop.5",
            bot: "1.0.0-develop.6",
            shared: "1.0.0-develop.4",
            botOnline: true,
            updatedAt: 1700000000000,
        });

        const store = useSystemStore();
        await store.fetchVersions();
        assertEquals(store.versions.api, "1.0.0-develop.5");
        assertEquals(store.versions.bot, "1.0.0-develop.6");
        assertEquals(store.versions.shared, "1.0.0-develop.4");
        assertEquals(store.versions.botOnline, true);

        store.handleVersionsUpdated({
            api: "1.0.0 (build #5)",
            bot: "1.0.1 (build #9)",
            shared: "1.0.0 (build #7)",
            botOnline: true,
            updatedAt: 1700000005000,
        });
        assertEquals(store.versions.api, "1.0.0 (build #5)");
        assertEquals(store.versions.bot, "1.0.1 (build #9)");
        assertEquals(formatDisplayVersion(store.versions.api), "v1.0.0 (build #5)");
        assertEquals(formatDisplayVersion(store.versions.bot), "v1.0.1 (build #9)");
        assertEquals(formatDisplayVersion(store.versions.shared), "v1.0.0 (build #7)");
        assertEquals(formatDisplayVersion("v1.0.0 (build #2)"), "v1.0.0 (build #2)");
        assertEquals(formatDisplayVersion("—"), "");
    } finally {
        api.getSystemVersions = origGetVersions;
    }
});

Deno.test("formatters - formatage monétaire/échéance propre et sans emoji", () => {
    assertEquals(formatCurrency(12.345), "$12.35");
    assertEquals(formatSignedCurrency(15.2), "+$15.20");
    assertEquals(formatSignedCurrency(-8.5), "-$8.50");
    assertEquals(formatSignedPercent(12.34), "+12.3%");
    assertEquals(formatSignedPercent(-4.56), "-4.6%");
    assertEquals(truncateAddress("0x1234567890abcdef1234"), "0x1234...1234");

    const now = Date.UTC(2026, 10, 19, 12, 0, 0);
    const past = getRelativeExpiry(new Date(now - 60_000).toISOString(), now);
    assertEquals(past.label, "Attente oracle");
    assertEquals(past.tone, "warning");

    const soon = getRelativeExpiry(new Date(now + 30 * 60_000).toISOString(), now);
    assertEquals(soon.label, "Dans 30 min");
    assertEquals(soon.tone, "danger");

    const tomorrow = getRelativeExpiry(new Date(now + 26 * 3_600_000).toISOString(), now);
    assertEquals(tomorrow.label, "Demain");
    assertEquals(tomorrow.tone, "warning");

    // Aucun emoji dans les labels générés
    const emojiPattern = /\p{Extended_Pictographic}/u;
    assertEquals(emojiPattern.test(past.label), false);
    assertEquals(emojiPattern.test(soon.label), false);
    assertEquals(emojiPattern.test(tomorrow.label), false);
    assertMatch(formatCurrency(10), /^\$10\.00$/);
});

Deno.test("usePortfolioMetrics - ne confond jamais maxAllocatedCapitalUsdc avec le capital initial", () => {
    setActivePinia(createPinia());

    const configStore = useConfigStore();
    const metricsStore = useMetricsStore();
    const positionsStore = usePositionsStore();

    configStore.config = {
        ...DEFAULT_RISK_CONFIG,
        balancePercentPerTrade: 0.04,
        maxSlippagePercent: 2.5,
        maxCapPerTradeUsdc: 75,
        maxExposurePerMarketUsdc: 200,
        maxExposurePerTargetUsdc: 500,
        minCashReserveUsdc: 100,
        minTradeSizeUsdc: 5,
        minPrice: 0.08,
        maxPrice: 0.92,
        copySellOrders: true,
        dryRun: true,
        simulatedBalanceUsdc: 2500,
        maxAllocatedCapitalUsdc: 2000,
        profitReinvestmentPercent: 50,
        isBotRunning: true,
        isBotOnline: true,
    };

    metricsStore.metrics = {
        totalTradedVolumeUsdc: 5000,
        totalCopiedTrades: 100,
        totalRejectedTrades: 10,
        activePositionsCount: 1,
        closedPositionsCount: 50,
        initialCapitalUsdc: 2500,
        totalInvestedUsdc: 1000,
        currentPositionsValueUsdc: 1050,
        unrealizedPnlUsdc: 50,
        realizedPnlUsdc: 500,
        totalSettledPayoutUsdc: 2500,
        availableCashUsdc: 2000, // 2500 - 1000 + 500
        totalPortfolioValueUsdc: 3050, // 2000 + 1050
        activeTargetsCount: 5,
    };

    positionsStore.positions = [
        {
            id: "open-1",
            conditionId: "0x1",
            assetAddress: "0x1111111111111111111111111111111111111111",
            marketSlug: "m",
            marketQuestion: "Q?",
            outcomeLabel: "Yes",
            status: "OPEN",
            totalShares: 2000,
            avgEntryPrice: 0.5,
            totalInvestedUsdc: 1000,
            currentMarketPrice: 0.525,
            currentMarketValueUsdc: 1050,
            unrealizedPnlUsdc: 50,
            unrealizedPnlPercent: 5,
            targetAddress: "0x2222222222222222222222222222222222222222",
            openedAt: Date.now(),
            updatedAt: Date.now(),
        },
    ];

    const pm = usePortfolioMetrics();
    assertEquals(pm.initialCapitalUsdc.value, 2500);
    assertEquals(pm.availableCashUsdc.value, 2000);
    assertEquals(pm.totalPortfolioValueUsdc.value, 3050);
    // Gain net = 3050 - 2500 = +550 (500 réalisé + 50 latent), jamais +1050 basé sur maxAllocatedCapital!
    assertEquals(pm.overallNetGainUsdc.value, 550);
    assertEquals(Math.round(pm.overallRoiPercent.value * 100) / 100, 22);
});

Deno.test("getClosedPositionOutcome - distingue correctement RESOLVED_WIN/LOSS, WHALE_SELL et MANUAL", () => {
    assertEquals(isClosedPositionWin({ closeReason: "RESOLVED_WIN", realizedPnlUsdc: 20 }), true);
    assertEquals(
        isClosedPositionWin({ closeReason: "RESOLVED_LOSS", realizedPnlUsdc: -20 }),
        false
    );
    assertEquals(isClosedPositionWin({ closeReason: "WHALE_SELL", realizedPnlUsdc: 12.5 }), true);
    assertEquals(isClosedPositionWin({ closeReason: "WHALE_SELL", realizedPnlUsdc: -8 }), false);
    assertEquals(isClosedPositionWin({ closeReason: "MANUAL", realizedPnlUsdc: 5 }), true);

    assertEquals(getClosedPositionOutcome({ closeReason: "WHALE_SELL", realizedPnlUsdc: 12.5 }), {
        isWin: true,
        label: "Vente +",
        variant: "success",
        icon: "trending-up",
    });
    assertEquals(getClosedPositionOutcome({ closeReason: "MANUAL", realizedPnlUsdc: -4 }), {
        isWin: false,
        label: "Manuel -",
        variant: "danger",
        icon: "trending-down",
    });
    assertEquals(
        isClosedPositionWin({ closeReason: "RESOLVED_CANCELLED", realizedPnlUsdc: 2 }),
        false
    );
    assertEquals(
        getClosedPositionOutcome({ closeReason: "RESOLVED_CANCELLED", realizedPnlUsdc: -1.7 }),
        {
            isWin: false,
            isCancelled: true,
            label: "Annulé (50/50)",
            variant: "neutral",
            icon: "ban",
        }
    );
});

Deno.test("usePortfolioMetrics & usePositionsStore - expose peakRealizedPnlUsdc et retire uniquement le positionId clôturé", () => {
    setActivePinia(createPinia());

    const metricsStore = useMetricsStore();
    const positionsStore = usePositionsStore();

    metricsStore.metrics = {
        ...metricsStore.metrics,
        realizedPnlUsdc: 180,
        peakRealizedPnlUsdc: 220,
        availableCashUsdc: 300,
    };

    const pm = usePortfolioMetrics();
    assertEquals(pm.peakRealizedPnlUsdc.value, 220);

    positionsStore.positions = [
        {
            id: "pos_dup_a",
            conditionId: "0xdup_cond",
            assetAddress: "111",
            marketSlug: "m",
            marketQuestion: "Q?",
            outcomeLabel: "Yes",
            status: "OPEN",
            totalShares: 10,
            avgEntryPrice: 0.5,
            totalInvestedUsdc: 5,
            currentMarketPrice: 0.5,
            currentMarketValueUsdc: 5,
            unrealizedPnlUsdc: 0,
            unrealizedPnlPercent: 0,
            targetAddress: "0x2222222222222222222222222222222222222222",
            openedAt: Date.now(),
            updatedAt: Date.now(),
        },
        {
            id: "pos_dup_b",
            conditionId: "0xdup_cond",
            assetAddress: "222",
            marketSlug: "m",
            marketQuestion: "Q?",
            outcomeLabel: "No",
            status: "OPEN",
            totalShares: 20,
            avgEntryPrice: 0.5,
            totalInvestedUsdc: 10,
            currentMarketPrice: 0.5,
            currentMarketValueUsdc: 10,
            unrealizedPnlUsdc: 0,
            unrealizedPnlPercent: 0,
            targetAddress: "0x2222222222222222222222222222222222222222",
            openedAt: Date.now(),
            updatedAt: Date.now(),
        },
    ];

    const firstPos = positionsStore.positions[0];
    assertEquals(firstPos !== undefined, true);
    if (firstPos) {
        positionsStore.handlePositionClosed(
            "0xdup_cond",
            { ...firstPos, status: "CLOSED" },
            "pos_dup_a"
        );
    }
    assertEquals(positionsStore.positions.length, 1);
    assertEquals(positionsStore.positions[0]?.id, "pos_dup_b");
});

Deno.test("computeBotBudgetBreakdown & usePortfolioMetrics - plafonne la base en Dry-Run et calcule le cash utilisable bot (cas semi-prod)", () => {
    setActivePinia(createPinia());

    const configStore = useConfigStore();
    const metricsStore = useMetricsStore();
    const positionsStore = usePositionsStore();

    // Scénario semi-prod exact : initial 150$, plafond saisi 250$, realized +928.33$,
    // openInv 643.86$, cash portefeuille 434.47$, 50% protégé (464.165$).
    configStore.config = {
        ...DEFAULT_RISK_CONFIG,
        balancePercentPerTrade: 0.1,
        maxSlippagePercent: 3.0,
        maxCapPerTradeUsdc: 50,
        maxExposurePerMarketUsdc: 150,
        maxExposurePerTargetUsdc: 300,
        minCashReserveUsdc: 5,
        minTradeSizeUsdc: 2,
        minPrice: 0.05,
        maxPrice: 0.9,
        copySellOrders: true,
        dryRun: true,
        simulatedBalanceUsdc: 150,
        maxAllocatedCapitalUsdc: 250,
        profitReinvestmentPercent: 50,
        isBotRunning: true,
        isBotOnline: true,
    };

    metricsStore.metrics = {
        ...metricsStore.metrics,
        initialCapitalUsdc: 150,
        totalInvestedUsdc: 643.86,
        realizedPnlUsdc: 928.33,
        peakRealizedPnlUsdc: 928.33,
        availableCashUsdc: 434.47,
    };
    positionsStore.positions = [];

    const pm = usePortfolioMetrics();
    assertEquals(pm.effectiveBaseCapitalUsdc.value, 150);
    assertEquals(pm.isAllocatedCapExceedingInitial.value, true);
    assertEquals(Math.round(pm.sanctuarizedProfitUsdc.value * 100) / 100, 464.17);
    assertEquals(Math.round(pm.maxBotBudgetUsdc.value * 100) / 100, 614.17);
    assertEquals(pm.botUsableCashUsdc.value, 0);
    assertEquals(Math.round(pm.protectedCashShortfallUsdc.value * 100) / 100, 29.7);

    // Scénario nominal avec High-Water Mark supérieur au PnL courant (après une perte)
    const hwm = computeBotBudgetBreakdown({
        dryRun: true,
        initialCapitalUsdc: 250,
        maxAllocatedCapitalUsdc: 250,
        profitReinvestmentPercent: 50,
        realizedPnlUsdc: 200,
        peakRealizedPnlUsdc: 220,
        totalInvestedUsdc: 300,
        availableCashUsdc: 150,
    });
    assertEquals(hwm.sanctuarizedProfitUsdc, 110);
    assertEquals(hwm.reinvestedProfitUsdc, 90);
    assertEquals(hwm.maxBotBudgetUsdc, 340);
    assertEquals(hwm.botUsableCashUsdc, 40);
    assertEquals(hwm.protectedCashShortfallUsdc, 0);

    // Mode 100% réinvestissement sans plafond -> tout le cash est utilisable
    const compound = computeBotBudgetBreakdown({
        dryRun: true,
        initialCapitalUsdc: 150,
        maxAllocatedCapitalUsdc: 0,
        profitReinvestmentPercent: 100,
        realizedPnlUsdc: 928.33,
        peakRealizedPnlUsdc: 928.33,
        totalInvestedUsdc: 643.86,
        availableCashUsdc: 434.47,
    });
    assertEquals(compound.sanctuarizedProfitUsdc, 0);
    assertEquals(compound.botUsableCashUsdc, 434.47);

    // Mode Live : ne plafonne pas maxAllocatedCapitalUsdc à simulatedBalanceUsdc,
    // mais applique quand même le plancher de trésorerie (availableCash - sanctuarized)
    const live = computeBotBudgetBreakdown({
        dryRun: false,
        initialCapitalUsdc: 150,
        maxAllocatedCapitalUsdc: 250,
        profitReinvestmentPercent: 50,
        realizedPnlUsdc: 200,
        peakRealizedPnlUsdc: 200,
        totalInvestedUsdc: 250,
        availableCashUsdc: 120,
    });
    assertEquals(live.effectiveBaseCapitalUsdc, 250);
    assertEquals(live.isAllocatedCapExceedingInitial, false);
    assertEquals(live.sanctuarizedProfitUsdc, 100);
    assertEquals(live.botUsableCashUsdc, 20); // min(120 - 100, 350 - 250) = 20
});

Deno.test("RISK_PRESETS - tous les profils prédéfinis sont valides et sans conflit bloquant", () => {
    assertEquals(RISK_PRESETS.length, 4);
    for (const preset of RISK_PRESETS) {
        const merged = RiskConfigSchema.parse({
            ...DEFAULT_RISK_CONFIG,
            ...preset.patch,
        });
        const issues = validateRiskConfigCoherence(merged);
        assertEquals(issues.length, 0);
    }
});

Deno.test("risk-form helpers - gère les champs vides v-model.number sans crash ni perte de modification", () => {
    assertEquals(isEmptyNumericInput(""), true);
    assertEquals(isEmptyNumericInput("   "), true);
    assertEquals(isEmptyNumericInput(Number.NaN), true);
    assertEquals(isEmptyNumericInput(0), false);
    assertEquals(toFiniteNumberOr("", 2), 2);
    assertEquals(toFiniteNumberOr(1.36, 0), 1.36);
    assertEquals(formatFixedNumber("", 2, 0), "0.00");
    assertEquals(formatFixedNumber(2, 2, 0), "2.00");
    assertEquals(formatSimulationStepLabel("5. Plafonds", 3), "4. Plafonds");
    assertEquals(formatSimulationStepLabel("4. Plancher minimum", 3), "4. Plancher minimum");

    const validInputs: RiskFormNumericInputs = {
        balancePercentDisplay: 10,
        fixedTradeAmount: 10,
        whaleProportionPercent: 10,
        maxSlippage: 3,
        maxCap: 50,
        maxExposureMarket: 150,
        maxExposureWhale: 300,
        minCashReserve: 2,
        minTradeSize: 2,
        minWhaleTradeUsdc: 0,
        buyCooldownSeconds: 60,
        maxOpenPositions: 0,
        maxDailyLossUsdc: 0,
        minPrice: 0.05,
        maxPrice: 0.9,
        sellExitPercent: 100,
        profitReinvestmentPercent: 50,
        useAllocatedCap: false,
        maxAllocatedCapital: 0,
    };

    assertEquals(hasEmptyRiskNumericInputs(validInputs), false);
    assertEquals(validateRiskFormInputs(validInputs), { valid: true });

    const emptiedMinTrade: RiskFormNumericInputs = {
        ...validInputs,
        minTradeSize: "",
    };
    assertEquals(hasEmptyRiskNumericInputs(emptiedMinTrade), true);
    const minTradeErr = validateRiskFormInputs(emptiedMinTrade);
    assertEquals(minTradeErr.valid, false);
    if (!minTradeErr.valid) {
        assertEquals(minTradeErr.field, "minTradeSize");
        assertMatch(minTradeErr.error, /Plancher d'ordre minimum/);
    }

    // maxAllocatedCapital n'est validé que lorsque useAllocatedCap est actif
    assertEquals(
        hasEmptyRiskNumericInputs({
            ...validInputs,
            useAllocatedCap: false,
            maxAllocatedCapital: "",
        }),
        false
    );
    const allocErr = validateRiskFormInputs({
        ...validInputs,
        useAllocatedCap: true,
        maxAllocatedCapital: "",
    });
    assertEquals(allocErr.valid, false);
});

Deno.test("RiskSettingsPanel & TradeOrderSimulator - isole le simulateur hors du form, novalidate et zéro .toFixed() non protégé", async () => {
    const [riskPanelVue, simulatorVue] = await Promise.all([
        Deno.readTextFile(new URL("../src/components/RiskSettingsPanel.vue", import.meta.url)),
        Deno.readTextFile(new URL("../src/components/TradeOrderSimulator.vue", import.meta.url)),
    ]);

    assertMatch(riskPanelVue, /<form\s+id="risk-settings-form"[^>]*\bnovalidate\b/);
    assertMatch(riskPanelVue, /form="risk-settings-form"/);
    assertNotMatch(riskPanelVue, /minTradeSize\.toFixed\(/);

    // Le simulateur doit être rendu après la fermeture du formulaire de risque
    const formCloseIdx = riskPanelVue.indexOf("</form>");
    const simulatorMountIdx = riskPanelVue.indexOf("<TradeOrderSimulator");
    assertEquals(formCloseIdx !== -1 && simulatorMountIdx > formCloseIdx, true);

    // Plus de couple min="0.1" + step="10" bloquant sur mise baleine
    assertMatch(simulatorVue, /v-model\.number="simulatorState\.whaleAmount"[\s\S]*?step="any"/);
    assertMatch(simulatorVue, /formatSimulationStepLabel/);
});
