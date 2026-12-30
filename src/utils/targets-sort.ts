import type {
    OpenPosition,
    PeriodGranularity,
    SortOrder,
    TargetTrader,
} from "@lotso-trading/shared";
import type { TargetPeriodStatRow } from "../api/http-client.ts";

export type TargetSortField = "wl" | "winRate" | "realizedPnl" | "trades";
export type TargetsPeriodFilter = "ALL" | PeriodGranularity;

export interface TargetPerformanceStats {
    readonly trades: number;
    readonly volume: number;
    readonly realizedPnl: number;
    readonly wins: number;
    readonly losses: number;
    readonly totalClosed: number;
    readonly winRate: number;
    readonly wlDiff: number;
}

export function computeTargetPeriodPerformance(
    periodRow?: TargetPeriodStatRow
): TargetPerformanceStats {
    if (!periodRow) {
        return {
            trades: 0,
            volume: 0,
            realizedPnl: 0,
            wins: 0,
            losses: 0,
            totalClosed: 0,
            winRate: 0,
            wlDiff: 0,
        };
    }

    const wins = periodRow.wins;
    const losses = periodRow.losses;
    const decided = wins + losses;
    const winRate = decided > 0 ? (wins / decided) * 100 : periodRow.winRatePercent;

    return {
        trades: periodRow.trades,
        volume: periodRow.volumeUsdc,
        realizedPnl: periodRow.realizedPnlUsdc,
        wins,
        losses,
        totalClosed: decided,
        winRate,
        wlDiff: wins - losses,
    };
}

/**
 * Décale une clé de période (`YYYY-MM-DD`, `GGGG-Www`, `YYYY-MM`, `YYYY`) de -1 ou +1 unité calendaire.
 */
export function stepTargetPeriodKey(
    periodKey: string,
    granularity: PeriodGranularity,
    delta: -1 | 1
): string {
    if (granularity === "day") {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(periodKey);
        if (!match) return periodKey;
        const d = new Date(
            Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + delta)
        );
        return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    }

    if (granularity === "month") {
        const match = /^(\d{4})-(\d{2})$/.exec(periodKey);
        if (!match) return periodKey;
        const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + delta, 1));
        return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    }

    if (granularity === "year") {
        const match = /^(\d{4})$/.exec(periodKey);
        if (!match) return periodKey;
        return String(Number(match[1]) + delta).padStart(4, "0");
    }

    // Semaine ISO-8601 (GGGG-Www)
    const match = /^(\d{4})-W(\d{2})$/.exec(periodKey);
    if (!match) return periodKey;
    const isoYear = Number(match[1]);
    const isoWeek = Number(match[2]);
    const jan4 = new Date(Date.UTC(isoYear, 0, 4));
    const jan4Day = jan4.getUTCDay() || 7;
    const week1Monday = new Date(jan4.getTime() - (jan4Day - 1) * 86_400_000);
    const targetMonday = new Date(week1Monday.getTime() + (isoWeek - 1 + delta) * 7 * 86_400_000);
    const targetThursday = new Date(targetMonday.getTime() + 3 * 86_400_000);
    const nextIsoYear = targetThursday.getUTCFullYear();
    const yearStart = new Date(Date.UTC(nextIsoYear, 0, 1));
    const nextIsoWeek = Math.ceil(
        ((targetThursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7
    );
    return `${String(nextIsoYear).padStart(4, "0")}-W${String(nextIsoWeek).padStart(2, "0")}`;
}

export function computeMaxAbsPnl(perfMap: Map<string, TargetPerformanceStats>): number {
    let maxAbs = 0;
    for (const stats of perfMap.values()) {
        const abs = Math.abs(stats.realizedPnl);
        if (abs > maxAbs) maxAbs = abs;
    }
    return maxAbs;
}

export function computePnlBarWidthPercent(pnl: number, maxAbsPnl: number): number {
    if (!Number.isFinite(pnl) || Math.abs(pnl) < 0.005 || maxAbsPnl <= 0) {
        return 0;
    }
    return Math.min(100, Math.max(4, Math.round((Math.abs(pnl) / maxAbsPnl) * 100)));
}

export function computeTargetPerformance(
    target: TargetTrader,
    closedPositions: OpenPosition[]
): TargetPerformanceStats {
    const addr = target.address.toLowerCase();

    const closedForTarget = closedPositions.filter((p) => p.targetAddress?.toLowerCase() === addr);

    const localWins = closedForTarget.filter(
        (p) =>
            p.closeReason !== "RESOLVED_CANCELLED" &&
            (p.closeReason === "RESOLVED_WIN" || (p.realizedPnlUsdc ?? 0) > 0)
    ).length;

    const localLosses = closedForTarget.filter(
        (p) =>
            p.closeReason !== "RESOLVED_CANCELLED" &&
            (p.closeReason === "RESOLVED_LOSS" || (p.realizedPnlUsdc ?? 0) < 0)
    ).length;

    const localPnl = closedForTarget.reduce((acc, p) => acc + (p.realizedPnlUsdc ?? 0), 0);

    const wins =
        target.stats.wonTrades !== undefined && target.stats.wonTrades > 0
            ? target.stats.wonTrades
            : localWins;

    const losses =
        target.stats.lostTrades !== undefined && target.stats.lostTrades > 0
            ? target.stats.lostTrades
            : localLosses;

    const totalClosed = wins + losses;
    const realizedPnl =
        Math.abs(target.stats.realizedPnlUsdc) > 0.001 ? target.stats.realizedPnlUsdc : localPnl;
    const winRate =
        totalClosed > 0 ? (wins / totalClosed) * 100 : (target.stats.winRatePercent ?? 0);

    return {
        trades: target.stats.totalCopiedTrades,
        volume: target.stats.totalCopiedVolumeUsdc,
        realizedPnl,
        wins,
        losses,
        totalClosed,
        winRate,
        wlDiff: wins - losses,
    };
}

export function sortTargets(
    targets: TargetTrader[],
    perfMap: Map<string, TargetPerformanceStats>,
    sortBy: TargetSortField,
    sortOrder: SortOrder
): TargetTrader[] {
    const dir = sortOrder === "asc" ? 1 : -1;
    return [...targets].sort((a, b) => {
        const pa = perfMap.get(a.id);
        const pb = perfMap.get(b.id);
        let cmp = 0;

        switch (sortBy) {
            case "wl": {
                const diffA = pa?.wlDiff ?? 0;
                const diffB = pb?.wlDiff ?? 0;
                cmp = diffA - diffB;
                if (cmp === 0) {
                    cmp = (pa?.wins ?? 0) - (pb?.wins ?? 0);
                }
                break;
            }
            case "winRate":
                cmp = (pa?.winRate ?? 0) - (pb?.winRate ?? 0);
                break;
            case "realizedPnl":
                cmp = (pa?.realizedPnl ?? 0) - (pb?.realizedPnl ?? 0);
                break;
            case "trades":
                cmp = (pa?.trades ?? 0) - (pb?.trades ?? 0);
                break;
        }

        if (cmp !== 0) return cmp * dir;
        return a.alias.localeCompare(b.alias);
    });
}
