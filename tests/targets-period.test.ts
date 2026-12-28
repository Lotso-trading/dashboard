/// <reference lib="deno.ns" />
import { assertEquals, assertMatch } from "jsr:@std/assert";
import type { TargetTrader } from "@lotso-trading/shared";
import { createPinia, setActivePinia } from "pinia";
import { api, type TargetsPeriodStatsResponse } from "../src/api/http-client.ts";
import { useTargetsStore } from "../src/stores/use-targets.store.ts";
import {
    computeMaxAbsPnl,
    computePnlBarWidthPercent,
    computeTargetPeriodPerformance,
    stepTargetPeriodKey,
} from "../src/utils/targets-sort.ts";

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

function makeTarget(id: string, alias: string, address: string, pnlAll = 0): TargetTrader {
    return {
        id,
        address,
        alias,
        enabled: true,
        weightMultiplier: 1,
        stats: {
            totalCopiedTrades: 100,
            totalCopiedVolumeUsdc: 1000,
            realizedPnlUsdc: pnlAll,
            wonTrades: 5,
            lostTrades: 5,
            winRatePercent: 50,
        },
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
    };
}

function makePeriodResponse(
    overrides: Partial<TargetsPeriodStatsResponse> = {}
): TargetsPeriodStatsResponse {
    return {
        granularity: "day",
        periodKey: "2026-12-27",
        periodLabel: "27 déc. 2026",
        currentPeriodKey: "2026-12-27",
        startTimestamp: 0,
        endTimestamp: 1,
        totals: {
            netPnlUsdc: 0,
            volumeUsdc: 0,
            trades: 0,
            wins: 0,
            losses: 0,
            cancelled: 0,
            totalClosed: 0,
            winRatePercent: 0,
            totalInvestedUsdc: 0,
            totalPayoutUsdc: 0,
            roiPercent: 0,
        },
        items: [],
        availablePeriods: [
            {
                periodKey: "2026-12-27",
                periodLabel: "27 déc. 2026",
                startTimestamp: 0,
                endTimestamp: 1,
                netPnlUsdc: 0,
                tradesCount: 0,
                closedCount: 0,
            },
        ],
        ...overrides,
    };
}

Deno.test("stepTargetPeriodKey - gère transitions jour, semaine ISO, mois, année et bissextile", () => {
    assertEquals(stepTargetPeriodKey("2024-02-28", "day", 1), "2024-02-29");
    assertEquals(stepTargetPeriodKey("2024-03-01", "day", -1), "2024-02-29");
    assertEquals(stepTargetPeriodKey("2026-12-31", "day", 1), "2027-01-01");
    assertEquals(stepTargetPeriodKey("2027-01-01", "day", -1), "2026-12-31");

    assertEquals(stepTargetPeriodKey("2026-W52", "week", 1), "2026-W53");
    assertEquals(stepTargetPeriodKey("2026-W53", "week", 1), "2027-W01");
    assertEquals(stepTargetPeriodKey("2027-W01", "week", -1), "2026-W53");
    assertEquals(stepTargetPeriodKey("2026-W53", "week", -1), "2026-W52");
    assertEquals(stepTargetPeriodKey("2025-W52", "week", 1), "2026-W01");

    assertEquals(stepTargetPeriodKey("2026-12", "month", 1), "2027-01");
    assertEquals(stepTargetPeriodKey("2027-01", "month", -1), "2026-12");

    assertEquals(stepTargetPeriodKey("2026", "year", 1), "2027");
    assertEquals(stepTargetPeriodKey("2026", "year", -1), "2025");
});

Deno.test("computeTargetPeriodPerformance & barres PnL - zéros propres, ratio et bornes", () => {
    assertEquals(computeTargetPeriodPerformance(undefined), {
        trades: 0,
        volume: 0,
        realizedPnl: 0,
        wins: 0,
        losses: 0,
        totalClosed: 0,
        winRate: 0,
        wlDiff: 0,
    });

    const rowStats = computeTargetPeriodPerformance({
        targetAddress: "0xaaa",
        trades: 4,
        volumeUsdc: 120,
        wins: 2,
        losses: 1,
        cancelled: 1,
        totalClosed: 4,
        winRatePercent: 66.67,
        realizedPnlUsdc: 55.5,
        totalInvestedUsdc: 100,
        totalPayoutUsdc: 155.5,
        roiPercent: 55.5,
    });
    assertEquals(rowStats.trades, 4);
    assertEquals(rowStats.totalClosed, 3);
    assertEquals(rowStats.wlDiff, 1);
    assertEquals(Math.round(rowStats.winRate * 100) / 100, 66.67);

    const perfMap = new Map([
        ["a", rowStats],
        ["b", { ...rowStats, realizedPnl: -100 }],
        ["c", { ...rowStats, realizedPnl: 0 }],
    ]);
    assertEquals(computeMaxAbsPnl(perfMap), 100);
    assertEquals(computePnlBarWidthPercent(0, 100), 0);
    assertEquals(computePnlBarWidthPercent(1, 100), 4);
    assertEquals(computePnlBarWidthPercent(55.5, 100), 56);
    assertEquals(computePnlBarWidthPercent(-120, 100), 100);
});

Deno.test("useTargetsStore - filtre par jour/semaine/mois/an, persiste, navigue et ignore les réponses obsolètes", async () => {
    const { storageMap, restore } = installMockLocalStorage({
        pm_targets_period_filter: "INVALID",
    });
    const origGetStats = api.getTargetsPeriodStats;

    try {
        const calls: Array<{ granularity: string; periodKey?: string; tz?: string }> = [];
        const addrA = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
        const addrB = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

        let resolveSlowDay: ((v: TargetsPeriodStatsResponse) => void) | null = null;
        api.getTargetsPeriodStats = (params) => {
            calls.push(params);
            if (params.granularity === "day" && params.periodKey === "2026-12-20") {
                return new Promise<TargetsPeriodStatsResponse>((resolve) => {
                    resolveSlowDay = resolve;
                });
            }
            if (params.granularity === "week") {
                return Promise.resolve(
                    makePeriodResponse({
                        granularity: "week",
                        periodKey: params.periodKey ?? "2026-W52",
                        periodLabel: "S52 2026",
                        currentPeriodKey: "2026-W52",
                        items: [
                            {
                                targetAddress: addrB,
                                trades: 3,
                                volumeUsdc: 90,
                                wins: 3,
                                losses: 0,
                                cancelled: 0,
                                totalClosed: 3,
                                winRatePercent: 100,
                                realizedPnlUsdc: 120,
                                totalInvestedUsdc: 90,
                                totalPayoutUsdc: 210,
                                roiPercent: 133.33,
                            },
                            {
                                targetAddress: addrA,
                                trades: 1,
                                volumeUsdc: 20,
                                wins: 0,
                                losses: 1,
                                cancelled: 0,
                                totalClosed: 1,
                                winRatePercent: 0,
                                realizedPnlUsdc: -20,
                                totalInvestedUsdc: 20,
                                totalPayoutUsdc: 0,
                                roiPercent: -100,
                            },
                        ],
                    })
                );
            }
            return Promise.resolve(
                makePeriodResponse({
                    granularity: params.granularity,
                    periodKey: params.periodKey ?? "2026-12-27",
                    currentPeriodKey: "2026-12-27",
                })
            );
        };

        setActivePinia(createPinia());
        const store = useTargetsStore();
        assertEquals(store.periodFilter, "ALL");

        store.targets = [
            makeTarget("a", "Alpha", addrA, 500),
            makeTarget("b", "Beta", addrB, -100),
        ];

        // En ALL : Alpha (500) devant Beta (-100)
        assertEquals(
            store.sortedTargets.map((t) => t.id),
            ["a", "b"]
        );

        await store.setPeriodFilter("week");
        assertEquals(storageMap.get("pm_targets_period_filter"), "week");
        assertEquals(store.selectedPeriodKey, "2026-W52");
        assertEquals(store.isAtCurrentPeriod, true);
        // En semaine : Beta (+120) passe devant Alpha (-20)
        assertEquals(
            store.sortedTargets.map((t) => t.id),
            ["b", "a"]
        );
        assertEquals(store.maxAbsRealizedPnl, 120);
        assertEquals(store.bestTargetForCurrentFilter?.target.id, "b");

        // Ne dépasse jamais la période courante en avant
        const callCountBefore = calls.length;
        await store.stepPeriod(1);
        assertEquals(calls.length, callCountBefore);

        // Recule d'une semaine
        await store.stepPeriod(-1);
        assertEquals(calls[calls.length - 1]?.periodKey, "2026-W51");
        assertEquals(store.isAtCurrentPeriod, false);

        // Retour à la période courante
        await store.goToCurrentPeriod();
        assertEquals(calls[calls.length - 1]?.periodKey, "2026-W52");

        // Protection contre les réponses hors ordre
        await store.setPeriodFilter("day");
        const slowPromise = store.selectPeriodKey("2026-12-20");
        await store.setPeriodFilter("month");
        if (resolveSlowDay) {
            (resolveSlowDay as (v: TargetsPeriodStatsResponse) => void)(
                makePeriodResponse({
                    granularity: "day",
                    periodKey: "2026-12-20",
                })
            );
        }
        await slowPromise;
        assertEquals(store.periodFilter, "month");
        assertEquals(store.activePeriodStats?.granularity, "month");

        // Persistance sur une nouvelle instance Pinia
        setActivePinia(createPinia());
        const restored = useTargetsStore();
        assertEquals(restored.periodFilter, "month");

        restored.resetFilters();
        assertEquals(restored.periodFilter, "ALL");
        assertEquals(storageMap.get("pm_targets_period_filter"), "ALL");
    } finally {
        api.getTargetsPeriodStats = origGetStats;
        restore();
    }
});

Deno.test("TargetsFollowTable & DashboardView - expose les 4 filtres temporels, la navigation et la synchro WS", async () => {
    const [targetsVue, dashboardVue] = await Promise.all([
        Deno.readTextFile(new URL("../src/components/TargetsFollowTable.vue", import.meta.url)),
        Deno.readTextFile(new URL("../src/views/DashboardView.vue", import.meta.url)),
    ]);

    for (const label of ["Tout", "Par jour", "Par semaine", "Par mois", "Par an"]) {
        assertMatch(targetsVue, new RegExp(label));
    }
    assertMatch(targetsVue, /Période précédente/);
    assertMatch(targetsVue, /Période suivante/);
    assertMatch(targetsVue, /Sélectionner une période/);
    assertMatch(targetsVue, /getPnlBarWidth/);
    assertMatch(targetsVue, /lg:grid-cols-3 2xl:grid-cols-4/);

    assertMatch(dashboardVue, /targetsStore\.fetchPeriodStats\(\)/);
});
