import { assertEquals } from "jsr:@std/assert";
import type { PeriodSummaryItem } from "@lotso-trading/shared";
import {
    computeBarHeightPercent,
    computePnlChartScale,
    formatCompactPeriodLabel,
    shouldShowChartTick,
    sortPeriodsChronologically,
} from "../src/utils/period-chart.ts";

function makePeriodItem(periodKey: string, netPnl: number): PeriodSummaryItem {
    return {
        periodKey,
        periodLabel: periodKey,
        startTimestamp: 1700000000000,
        endTimestamp: 1700086399999,
        count: 3,
        tradesCount: 4,
        totalInvested: 100,
        totalPayout: 100 + netPnl,
        totalGains: Math.max(0, netPnl),
        totalLosses: Math.max(0, -netPnl),
        netPnl,
        totalShares: 100,
        avgEntryPrice: 0.5,
        winCount: netPnl >= 0 ? 2 : 1,
        lossCount: netPnl >= 0 ? 1 : 2,
        cancelledCount: 0,
        winRate: netPnl >= 0 ? 66.7 : 33.3,
        roiPercent: netPnl,
    };
}

Deno.test("sortPeriodsChronologically - trie par ordre chronologique ascendant sans muter l'entrée", () => {
    const input = [
        makePeriodItem("2026-11-29", 12),
        makePeriodItem("2026-11-27", -8),
        makePeriodItem("2026-11-28", 25),
    ];

    const sorted = sortPeriodsChronologically(input);
    assertEquals(
        sorted.map((p) => p.periodKey),
        ["2026-11-27", "2026-11-28", "2026-11-29"]
    );
    assertEquals(input[0]?.periodKey, "2026-11-29");
});

Deno.test("computePnlChartScale & computeBarHeightPercent - calcule échelle symétrique et plancher visuel", () => {
    assertEquals(computePnlChartScale([]), 10);
    assertEquals(computePnlChartScale([makePeriodItem("2026-11-28", 0)]), 10);

    const scale = computePnlChartScale([
        makePeriodItem("2026-11-27", 20),
        makePeriodItem("2026-11-28", -100),
    ]);
    assertEquals(scale, 115);

    assertEquals(computeBarHeightPercent(-100, scale), 87);
    assertEquals(computeBarHeightPercent(1, scale), 4);
    assertEquals(computeBarHeightPercent(0, scale), 3);
});

Deno.test("formatCompactPeriodLabel & shouldShowChartTick - adapte les libellés au mobile", () => {
    assertEquals(formatCompactPeriodLabel("2026-11-28", "day"), "28/11");
    assertEquals(formatCompactPeriodLabel("2026-W48", "week"), "S48");
    assertEquals(formatCompactPeriodLabel("2026-11", "month"), "11/26");
    assertEquals(formatCompactPeriodLabel("2026", "year"), "2026");

    assertEquals(shouldShowChartTick(3, 6, false), true);
    assertEquals(shouldShowChartTick(5, 20, true), true);
    assertEquals(shouldShowChartTick(0, 20, false), true);
    assertEquals(shouldShowChartTick(19, 20, false), true);
});
