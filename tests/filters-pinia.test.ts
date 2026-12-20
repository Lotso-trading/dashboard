/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert";
import type {
    ClosedPositionsTotals,
    OpenPosition,
    PerformanceDashboardResponse,
    PeriodSummaryItem,
    TargetTrader,
} from "@lotso-trading/shared";
import { createPinia, setActivePinia } from "pinia";
import { api } from "../src/api/http-client.ts";
import { useClosedJournalStore } from "../src/stores/use-closed-journal.store.ts";
import { useConfigStore } from "../src/stores/use-config.store.ts";
import { useLast24hSummaryStore } from "../src/stores/use-last-24h-summary.store.ts";
import { useMetricsStore } from "../src/stores/use-metrics.store.ts";
import { usePeriodSummaryStore } from "../src/stores/use-period-summary.store.ts";
import { usePositionsStore } from "../src/stores/use-positions.store.ts";
import { useTargetsStore } from "../src/stores/use-targets.store.ts";
import { useTradesStore } from "../src/stores/use-trades.store.ts";
import { ALL_REJECTION_CATEGORIES } from "../src/utils/performance-filter.ts";

function installMockLocalStorage(initial: Record<string, string> = {}): {
    storageMap: Map<string, string>;
    restore: () => void;
} {
    const storageMap = new Map<string, string>(Object.entries(initial));
    const mockStorage = {
        get length() {
            return storageMap.size;
        },
        clear: () => storageMap.clear(),
        getItem: (key: string) => storageMap.get(key) ?? null,
        key: (index: number) => Array.from(storageMap.keys())[index] ?? null,
        removeItem: (key: string) => {
            storageMap.delete(key);
        },
        setItem: (key: string, value: string) => {
            storageMap.set(key, value);
        },
    };
    const origDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: mockStorage,
    });
    return {
        storageMap,
        restore: () => {
            if (origDescriptor) {
                Object.defineProperty(globalThis, "localStorage", origDescriptor);
            } else {
                delete (globalThis as { localStorage?: unknown }).localStorage;
            }
        },
    };
}

const emptyTotals: ClosedPositionsTotals = {
    count: 0,
    totalInvested: 0,
    totalPayout: 0,
    totalGains: 0,
    totalLosses: 0,
    netPnl: 0,
    totalShares: 0,
    avgEntryPrice: 0,
    winCount: 0,
    lossCount: 0,
    cancelledCount: 0,
    winRate: 0,
    roiPercent: 0,
};

function makeOpenPosition(id: string, overrides: Partial<OpenPosition> = {}): OpenPosition {
    return {
        id,
        conditionId: `0x${id}`,
        assetAddress: `0xasset_${id}`,
        marketSlug: `slug-${id}`,
        marketQuestion: `Question ${id}?`,
        outcomeLabel: "Yes",
        status: "OPEN",
        totalShares: 100,
        avgEntryPrice: 0.5,
        totalInvestedUsdc: 50,
        currentMarketPrice: 0.55,
        currentMarketValueUsdc: 55,
        unrealizedPnlUsdc: 5,
        unrealizedPnlPercent: 10,
        targetAddress: "0x1111111111111111111111111111111111111111",
        openedAt: 1700000000,
        updatedAt: 1700000000,
        ...overrides,
    };
}

function makeTarget(
    id: string,
    alias: string,
    stats: Partial<TargetTrader["stats"]> = {}
): TargetTrader {
    return {
        id,
        address: `0x${id.padEnd(40, "a")}`,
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
    };
}

Deno.test("usePositionsStore - persiste et restaure viewMode, tri et pageSize dans Pinia/localStorage", () => {
    const { storageMap, restore } = installMockLocalStorage({
        pm_positions_view_mode: "INVALID",
        pm_positions_page_size: "not-a-number",
    });

    try {
        setActivePinia(createPinia());
        const store1 = usePositionsStore();
        assertEquals(store1.viewMode, "CARDS");
        assertEquals(store1.sortField, "expiry");
        assertEquals(store1.sortOrder, "asc");
        assertEquals(store1.pageSize, 20);
        assertEquals(store1.page, 1);

        store1.positions = [
            makeOpenPosition("small", { totalInvestedUsdc: 10 }),
            makeOpenPosition("large", { totalInvestedUsdc: 100 }),
            makeOpenPosition("medium", { totalInvestedUsdc: 40 }),
        ];

        store1.setViewMode("TABLE");
        store1.toggleSort("invested");
        store1.setPageSize(2);
        store1.setPage(2);

        assertEquals(store1.viewMode, "TABLE");
        assertEquals(store1.sortField, "invested");
        assertEquals(store1.sortOrder, "desc");
        assertEquals(store1.pageSize, 2);
        assertEquals(store1.page, 2);
        assertEquals(
            store1.paginatedPositions.map((p) => p.id),
            ["small"]
        );

        assertEquals(storageMap.get("pm_positions_view_mode"), "TABLE");
        assertEquals(storageMap.get("pm_positions_sort_field"), "invested");
        assertEquals(storageMap.get("pm_positions_sort_order"), "desc");
        assertEquals(storageMap.get("pm_positions_page_size"), "2");

        // Nouvelle instance Pinia : restaure toutes les préférences
        setActivePinia(createPinia());
        const store2 = usePositionsStore();
        assertEquals(store2.viewMode, "TABLE");
        assertEquals(store2.sortField, "invested");
        assertEquals(store2.sortOrder, "desc");
        assertEquals(store2.pageSize, 2);

        store2.resetFilters();
        assertEquals(store2.viewMode, "CARDS");
        assertEquals(store2.sortField, "expiry");
        assertEquals(store2.sortOrder, "asc");
    } finally {
        restore();
    }
});

Deno.test("useTargetsStore - persiste viewMode, tri, pageSize et trie/pagine depuis Pinia", () => {
    const { storageMap, restore } = installMockLocalStorage();

    try {
        setActivePinia(createPinia());
        const store1 = useTargetsStore();
        assertEquals(store1.viewMode, "CARDS");
        assertEquals(store1.sortBy, "realizedPnl");
        assertEquals(store1.sortOrder, "desc");
        assertEquals(store1.pageSize, 20);

        store1.targets = [
            makeTarget("a", "Alpha", { totalCopiedTrades: 5, realizedPnlUsdc: 10 }),
            makeTarget("b", "Beta", { totalCopiedTrades: 30, realizedPnlUsdc: 50 }),
            makeTarget("c", "Gamma", { totalCopiedTrades: 15, realizedPnlUsdc: 25 }),
        ];

        store1.setViewMode("TABLE");
        store1.setSortBy("trades");
        store1.toggleSortDirection();
        store1.setPageSize(2);
        store1.setPage(2);

        assertEquals(store1.sortOrder, "asc");
        assertEquals(
            store1.paginatedTargets.map((t) => t.id),
            ["b"]
        );
        assertEquals(storageMap.get("pm_targets_view_mode"), "TABLE");
        assertEquals(storageMap.get("pm_targets_sort_by"), "trades");
        assertEquals(storageMap.get("pm_targets_sort_order"), "asc");
        assertEquals(storageMap.get("pm_targets_page_size"), "2");

        setActivePinia(createPinia());
        const store2 = useTargetsStore();
        assertEquals(store2.viewMode, "TABLE");
        assertEquals(store2.sortBy, "trades");
        assertEquals(store2.sortOrder, "asc");
        assertEquals(store2.pageSize, 2);
    } finally {
        restore();
    }
});

Deno.test("useTradesStore - persiste et restaure tous les filtres, recherche, tri et pageSize", async () => {
    const { storageMap, restore } = installMockLocalStorage();
    const origGetTrades = api.getTrades;

    try {
        api.getTrades = async (params) => ({
            items: [],
            total: 0,
            page: params?.page ?? 1,
            limit: params?.limit ?? 20,
            totalPages: 1,
        });

        setActivePinia(createPinia());
        const store1 = useTradesStore();

        await store1.setStatusFilter("REJECTED");
        await store1.setSideFilter("SELL");
        await store1.setTargetFilter("0xabc123");
        await store1.setModeFilter("LIVE");
        await store1.setSearch("Bitcoin");
        await store1.toggleSort("slippagePercent");
        await store1.toggleSort("slippagePercent");
        await store1.setPageSize(50);

        assertEquals(storageMap.get("pm_trades_filter_status"), "REJECTED");
        assertEquals(storageMap.get("pm_trades_filter_side"), "SELL");
        assertEquals(storageMap.get("pm_trades_filter_target"), "0xabc123");
        assertEquals(storageMap.get("pm_trades_filter_mode"), "LIVE");
        assertEquals(storageMap.get("pm_trades_search_query"), "Bitcoin");
        assertEquals(storageMap.get("pm_trades_sort_by"), "slippagePercent");
        assertEquals(storageMap.get("pm_trades_sort_order"), "asc");
        assertEquals(storageMap.get("pm_trades_page_size"), "50");

        setActivePinia(createPinia());
        const store2 = useTradesStore();
        assertEquals(store2.filterStatus, "REJECTED");
        assertEquals(store2.filterSide, "SELL");
        assertEquals(store2.filterTargetAddress, "0xabc123");
        assertEquals(store2.filterMode, "LIVE");
        assertEquals(store2.searchQuery, "Bitcoin");
        assertEquals(store2.sortBy, "slippagePercent");
        assertEquals(store2.sortOrder, "asc");
        assertEquals(store2.pageSize, 50);

        await store2.resetFilters();
        assertEquals(store2.filterStatus, "ALL");
        assertEquals(store2.searchQuery, "");
        assertEquals(store2.pageSize, 50);
    } finally {
        api.getTrades = origGetTrades;
        restore();
    }
});

Deno.test("useClosedJournalStore & useLast24hSummaryStore - conservent filterStatus et pageSize entre onglets et reloads", async () => {
    const { storageMap, restore } = installMockLocalStorage();
    const origPaginated = api.getClosedPositionsPaginated;
    const origSummary = api.getClosedSummary;

    try {
        const summaryTotals: ClosedPositionsTotals = {
            ...emptyTotals,
            count: 10,
            winCount: 6,
            lossCount: 3,
            cancelledCount: 1,
        };
        api.getClosedPositionsPaginated = async (params) => ({
            items: [],
            total: params?.status === "WIN" ? 6 : 10,
            page: params?.page ?? 1,
            limit: params?.limit ?? 20,
            totalPages: 1,
            totals: emptyTotals,
        });
        api.getClosedSummary = async () => summaryTotals;

        setActivePinia(createPinia());
        const journal1 = useClosedJournalStore();
        const synth1 = useLast24hSummaryStore();

        await journal1.setFilterStatus("WIN");
        await journal1.setPageSize(50);
        await synth1.setFilterStatus("LOSS");
        await synth1.setPageSize(10);

        assertEquals(storageMap.get("pm_closed_journal_status_filter"), "WIN");
        assertEquals(storageMap.get("pm_closed_journal_page_size"), "50");
        assertEquals(storageMap.get("pm_synthesis_status_filter"), "LOSS");
        assertEquals(storageMap.get("pm_synthesis_page_size"), "10");

        // Nouvelle session : loadInitial() sans argument préserve le filtre restauré
        // et recharge les compteurs non filtrés pour les pilules
        setActivePinia(createPinia());
        const journal2 = useClosedJournalStore();
        const synth2 = useLast24hSummaryStore();

        assertEquals(journal2.filterStatus, "WIN");
        assertEquals(journal2.pageSize, 50);
        assertEquals(synth2.filterStatus, "LOSS");
        assertEquals(synth2.pageSize, 10);

        await journal2.loadInitial();
        assertEquals(journal2.filterStatus, "WIN");
        assertEquals(journal2.unfilteredTotals.count, 10);
        assertEquals(journal2.unfilteredTotals.winCount, 6);
        assertEquals(journal2.unfilteredTotals.lossCount, 3);
    } finally {
        api.getClosedPositionsPaginated = origPaginated;
        api.getClosedSummary = origSummary;
        restore();
    }
});

Deno.test("usePeriodSummaryStore - persiste granularité, tri et pageSize", async () => {
    const { storageMap, restore } = installMockLocalStorage();
    const origGetPeriodSummary = api.getPeriodSummary;

    try {
        const emptyItem: PeriodSummaryItem[] = [];
        api.getPeriodSummary = async (params) => ({
            granularity: params?.granularity ?? "day",
            items: emptyItem,
            total: 0,
            page: params?.page ?? 1,
            limit: params?.limit ?? 20,
            totalPages: 1,
            totals: emptyTotals,
            bestPeriod: null,
            worstPeriod: null,
            avgNetPnlPerPeriod: 0,
        });

        setActivePinia(createPinia());
        const store1 = usePeriodSummaryStore();
        await store1.setGranularity("week");
        await store1.toggleSort("roiPercent");
        await store1.toggleSort("roiPercent");
        await store1.setPageSize(100);

        assertEquals(storageMap.get("pm_period_summary_granularity"), "week");
        assertEquals(storageMap.get("pm_period_summary_sort_by"), "roiPercent");
        assertEquals(storageMap.get("pm_period_summary_sort_order"), "asc");
        assertEquals(storageMap.get("pm_period_summary_page_size"), "100");

        setActivePinia(createPinia());
        const store2 = usePeriodSummaryStore();
        assertEquals(store2.granularity, "week");
        assertEquals(store2.sortBy, "roiPercent");
        assertEquals(store2.sortOrder, "asc");
        assertEquals(store2.pageSize, 100);
    } finally {
        api.getPeriodSummary = origGetPeriodSummary;
        restore();
    }
});

Deno.test("useMetricsStore - persiste filtres cockpit, courbes, marqueurs, catégories (y compris vide) et tri baleines", async () => {
    const { restore } = installMockLocalStorage({
        pm_cockpit_dashboard_filter: JSON.stringify({
            period: "INVALID_PERIOD",
            targetAddress: "0xWhaleX",
            categories: ["SLIPPAGE", "UNKNOWN_CAT"],
        }),
    });
    const origGetPerf = api.getPerformanceDashboard;
    const origGetOfficial = api.getOfficialWhalePnl;

    try {
        const emptyResponse: PerformanceDashboardResponse = {
            period: "ALL",
            targetAddress: "ALL",
            totalRawPoints: 0,
            timeRange: { min: 0, max: 1000 },
            series: [],
            markers: [],
            rejectionSummary: {
                categories: [],
                totalCount: 0,
                resolvedCount: 0,
                pendingCount: 0,
                intendedStakeUsdc: 0,
                missedGainsUsdc: 0,
                avoidedLossesUsdc: 0,
                netImpactUsdc: 0,
                latentPnlUsdc: 0,
            },
            whaleBreakdown: [],
        };
        api.getPerformanceDashboard = async () => emptyResponse;
        let officialFetchCount = 0;
        api.getOfficialWhalePnl = async (params) => {
            officialFetchCount++;
            return {
                period: params?.period ?? "ALL",
                targetAddress: params?.targetAddress ?? "ALL",
                timeRange: { min: 0, max: 1000 },
                totalWhalesWithData: 0,
                lastSyncedAt: null,
                series: [],
                whales: [],
            };
        };

        setActivePinia(createPinia());
        const store1 = useMetricsStore();

        // Assainissement à la lecture
        assertEquals(store1.dashboardFilter.period, "ALL");
        assertEquals(store1.dashboardFilter.targetAddress, "0xWhaleX");
        assertEquals(store1.dashboardFilter.categories, ["SLIPPAGE"]);

        await store1.setDashboardPeriod("3J");
        await store1.toggleDashboardCategory("SLIPPAGE"); // Vide [] doit être conservé !
        store1.setBotChartScaleMode("ROI_PERCENT");
        store1.toggleBotChartLine("whale");
        store1.toggleBotChartLine("capital");
        store1.toggleBotChartMarkers();
        store1.toggleRejectionChartLine("counterfactual");
        store1.toggleRejectionChartMarkers();
        store1.setWhaleBreakdownSortBy("rejectedCount");

        setActivePinia(createPinia());
        const store2 = useMetricsStore();
        assertEquals(store2.dashboardFilter.period, "3J");
        assertEquals(store2.dashboardFilter.targetAddress, "0xWhaleX");
        assertEquals(store2.dashboardFilter.categories, []);
        assertEquals(store2.botChartFilter, {
            scaleMode: "ROI_PERCENT",
            showBotLine: true,
            showWhaleLine: false,
            showCapitalLine: true,
            showMarkers: true,
        });
        assertEquals(store2.rejectionChartFilter, {
            showBotReal: true,
            showCounterfactual: false,
            showMarkers: false,
        });
        assertEquals(store2.whaleBreakdownSortBy, "rejectedCount");

        await store2.resetDashboardFilters();
        assertEquals(store2.dashboardFilter.period, "ALL");
        assertEquals(store2.dashboardFilter.targetAddress, "ALL");
        assertEquals(store2.dashboardFilter.categories, [...ALL_REJECTION_CATEGORIES]);
        assertEquals(store2.botChartFilter.scaleMode, "CAPITAL_USD");
        assertEquals(store2.botChartFilter.showMarkers, false);
        assertEquals(store2.whaleBreakdownSortBy, "botPnlUsdc");
        assertEquals(officialFetchCount >= 2, true);
    } finally {
        api.getPerformanceDashboard = origGetPerf;
        api.getOfficialWhalePnl = origGetOfficial;
        restore();
    }
});

Deno.test("useConfigStore - persiste uiMode, showPriorityOrder et simulatorState avec assainissement", () => {
    const { storageMap, restore } = installMockLocalStorage({
        pm_risk_simulator_state: JSON.stringify({
            selectedTargetId: "target-42",
            whaleAmount: -10, // invalide -> fallback 250
            marketPrice: 2.5, // borné à 0.99
            showAdvancedContext: true,
        }),
    });

    try {
        setActivePinia(createPinia());
        const store1 = useConfigStore();
        assertEquals(store1.uiMode, "SIMPLE");
        assertEquals(store1.showPriorityOrder, false);
        assertEquals(store1.simulatorState.selectedTargetId, "target-42");
        assertEquals(store1.simulatorState.whaleAmount, 250);
        assertEquals(store1.simulatorState.marketPrice, 0.99);
        assertEquals(store1.simulatorState.showAdvancedContext, true);

        store1.setUiMode("EXPERT");
        store1.togglePriorityOrder();
        store1.simulatorState.whaleAmount = 500;
        store1.simulatorState.currentMarketExposure = 75;

        assertEquals(storageMap.get("pm_risk_ui_mode"), "EXPERT");
        assertEquals(storageMap.get("pm_risk_show_priority_order"), "true");

        setActivePinia(createPinia());
        const store2 = useConfigStore();
        assertEquals(store2.uiMode, "EXPERT");
        assertEquals(store2.showPriorityOrder, true);
        assertEquals(store2.simulatorState.selectedTargetId, "target-42");
        assertEquals(store2.simulatorState.whaleAmount, 500);
        assertEquals(store2.simulatorState.currentMarketExposure, 75);

        store2.resetSimulatorState();
        assertEquals(store2.simulatorState.selectedTargetId, "GENERIC");
        assertEquals(store2.simulatorState.whaleAmount, 250);
    } finally {
        restore();
    }
});
