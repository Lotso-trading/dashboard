import type { OpenPosition } from "@lotso-trading/shared";

export type TimeWindowScope = "24H" | "TODAY" | "ALL_TIME";

export interface ClosedPositionsTotals {
    count: number;
    totalInvested: number;
    totalPayout: number;
    totalGains: number;
    totalLosses: number;
    netPnl: number;
    totalShares: number;
    avgEntryPrice: number;
    winCount: number;
    lossCount: number;
    cancelledCount: number;
    winRate: number;
    roiPercent: number;
}

/**
 * Normalise un timestamp Unix en millisecondes.
 * Si la valeur est en secondes (< 1e11), elle est multipliée par 1000.
 */
export function toMs(timestamp?: number): number {
    if (!timestamp || Number.isNaN(timestamp)) return 0;
    return timestamp < 100_000_000_000 ? timestamp * 1000 : timestamp;
}

/**
 * Retourne le timestamp Unix (ms) du début du jour en cours (00:00:00.000 heure locale).
 */
export function getStartOfCurrentDayMs(referenceTimeMs: number = Date.now()): number {
    const startOfDay = new Date(referenceTimeMs);
    startOfDay.setHours(0, 0, 0, 0);
    return startOfDay.getTime();
}

/**
 * Calcule la borne temporelle inférieure (ms) d'une fenêtre, ou undefined pour ALL_TIME.
 */
export function getTimeWindowSinceMs(
    scope: TimeWindowScope,
    referenceTimeMs: number = Date.now()
): number | undefined {
    if (scope === "24H") {
        return referenceTimeMs - 24 * 60 * 60 * 1000;
    }
    if (scope === "TODAY") {
        return getStartOfCurrentDayMs(referenceTimeMs);
    }
    return undefined;
}

function filterPositionsSince(
    positions: OpenPosition[],
    windowStartMs: number,
    referenceTimeMs: number
): OpenPosition[] {
    return positions.filter((p: OpenPosition): boolean => {
        const time = toMs(p.closedAt) || toMs(p.updatedAt);
        return time >= windowStartMs && time <= referenceTimeMs;
    });
}

/**
 * Filtre les positions clôturées au cours des dernières 24 heures.
 */
export function filterPositionsLast24h(
    positions: OpenPosition[],
    referenceTimeMs: number = Date.now()
): OpenPosition[] {
    return filterPositionsSince(positions, referenceTimeMs - 24 * 60 * 60 * 1000, referenceTimeMs);
}

/**
 * Filtre les positions clôturées depuis le début du jour en cours (00:00 heure locale).
 */
export function filterPositionsCurrentDay(
    positions: OpenPosition[],
    referenceTimeMs: number = Date.now()
): OpenPosition[] {
    return filterPositionsSince(
        positions,
        getStartOfCurrentDayMs(referenceTimeMs),
        referenceTimeMs
    );
}

/**
 * Calcule les agrégats financiers et statistiques d'un ensemble de positions clôturées.
 */
export function calculatePositionsSummary(positions: OpenPosition[]): ClosedPositionsTotals {
    const count = positions.length;
    const totalInvested = positions.reduce(
        (acc: number, p: OpenPosition): number => acc + (p.totalInvestedUsdc || 0),
        0
    );
    const totalPayout = positions.reduce(
        (acc: number, p: OpenPosition): number => acc + (p.settledPayoutUsdc || 0),
        0
    );
    const totalGains = positions
        .filter((p: OpenPosition): boolean => (p.realizedPnlUsdc ?? 0) > 0)
        .reduce((acc: number, p: OpenPosition): number => acc + (p.realizedPnlUsdc ?? 0), 0);
    const totalLosses = positions
        .filter((p: OpenPosition): boolean => (p.realizedPnlUsdc ?? 0) < 0)
        .reduce(
            (acc: number, p: OpenPosition): number => acc + Math.abs(p.realizedPnlUsdc ?? 0),
            0
        );
    const netPnl = positions.reduce(
        (acc: number, p: OpenPosition): number => acc + (p.realizedPnlUsdc ?? 0),
        0
    );
    const totalShares = positions.reduce(
        (acc: number, p: OpenPosition): number => acc + (p.totalShares || 0),
        0
    );
    const avgEntryPrice = totalShares > 0 ? totalInvested / totalShares : 0;
    const winCount = positions.filter(
        (p: OpenPosition): boolean => p.closeReason === "RESOLVED_WIN"
    ).length;
    const lossCount = positions.filter(
        (p: OpenPosition): boolean => p.closeReason === "RESOLVED_LOSS"
    ).length;
    const cancelledCount = positions.filter(
        (p: OpenPosition): boolean => p.closeReason === "RESOLVED_CANCELLED"
    ).length;
    const decidedCount = winCount + lossCount;
    const winRate = decidedCount > 0 ? (winCount / decidedCount) * 100 : 0;
    const roiPercent = totalInvested > 0 ? (netPnl / totalInvested) * 100 : 0;

    return {
        count,
        totalInvested,
        totalPayout,
        totalGains,
        totalLosses,
        netPnl,
        totalShares,
        avgEntryPrice,
        winCount,
        lossCount,
        cancelledCount,
        winRate,
        roiPercent,
    };
}
