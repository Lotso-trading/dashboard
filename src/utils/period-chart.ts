import type { PeriodGranularity, PeriodSummaryItem } from "@lotso-trading/shared";

export function sortPeriodsChronologically(
    items: readonly PeriodSummaryItem[]
): PeriodSummaryItem[] {
    return [...items].sort((a, b) => a.periodKey.localeCompare(b.periodKey));
}

export function computePnlChartScale(items: readonly PeriodSummaryItem[]): number {
    const maxAbs = items.reduce((acc, item) => Math.max(acc, Math.abs(item.netPnl)), 0);
    return maxAbs > 0 ? Math.round(maxAbs * 1.15 * 100) / 100 : 10;
}

export function computeBarHeightPercent(netPnl: number, scaleMax: number): number {
    if (scaleMax <= 0) return 3;
    if (netPnl === 0) return 3;
    const raw = (Math.abs(netPnl) / scaleMax) * 100;
    return Math.round(Math.min(100, Math.max(4, raw)) * 10) / 10;
}

export function formatCompactPeriodLabel(
    periodKey: string,
    granularity: PeriodGranularity
): string {
    if (granularity === "day") {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(periodKey);
        if (match) {
            return `${match[3]}/${match[2]}`;
        }
    } else if (granularity === "week") {
        const match = /^(\d{4})-W(\d{2})$/.exec(periodKey);
        if (match) {
            return `S${match[2]}`;
        }
    } else if (granularity === "month") {
        const match = /^(\d{4})-(\d{2})$/.exec(periodKey);
        if (match?.[1]) {
            return `${match[2]}/${match[1].slice(-2)}`;
        }
    }
    return periodKey;
}

export function shouldShowChartTick(index: number, total: number, isSelected: boolean): boolean {
    if (isSelected || total <= 8) return true;
    const step = Math.ceil(total / 6);
    return index === 0 || index === total - 1 || index % step === 0;
}
