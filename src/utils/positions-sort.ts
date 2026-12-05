import type { OpenPosition, SortOrder } from "@lotso-trading/shared";

export type OpenPositionSortField = "expiry" | "invested" | "payout" | "currentValue" | "openedAt";
export type PositionsViewMode = "CARDS" | "TABLE";

function getEndDateTimestamp(isoDate?: string): number {
    if (!isoDate) return Number.POSITIVE_INFINITY;
    const time = new Date(isoDate).getTime();
    return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

export function sortOpenPositions(
    positions: readonly OpenPosition[],
    sortField: OpenPositionSortField,
    sortOrder: SortOrder
): OpenPosition[] {
    const dir = sortOrder === "asc" ? 1 : -1;
    return [...positions].sort((a, b) => {
        if (sortField === "expiry") {
            const timeA = getEndDateTimestamp(a.endDate);
            const timeB = getEndDateTimestamp(b.endDate);
            if (timeA === Number.POSITIVE_INFINITY && timeB === Number.POSITIVE_INFINITY) return 0;
            if (timeA === Number.POSITIVE_INFINITY) return 1;
            if (timeB === Number.POSITIVE_INFINITY) return -1;
            if (timeA !== timeB) return (timeA - timeB) * dir;
            return (b.totalInvestedUsdc || 0) - (a.totalInvestedUsdc || 0);
        }

        let cmp = 0;
        switch (sortField) {
            case "invested":
                cmp = (a.totalInvestedUsdc || 0) - (b.totalInvestedUsdc || 0);
                break;
            case "payout": {
                const profitA = Math.max(0, (a.totalShares || 0) - (a.totalInvestedUsdc || 0));
                const profitB = Math.max(0, (b.totalShares || 0) - (b.totalInvestedUsdc || 0));
                cmp = profitA - profitB;
                break;
            }
            case "currentValue":
                cmp = (a.currentMarketValueUsdc || 0) - (b.currentMarketValueUsdc || 0);
                break;
            case "openedAt":
                cmp = (a.openedAt || 0) - (b.openedAt || 0);
                break;
        }
        return cmp * dir;
    });
}
