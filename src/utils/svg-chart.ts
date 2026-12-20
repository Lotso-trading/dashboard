import { formatXTickLabel, type TimeFilterPeriod } from "./performance-filter.ts";

export interface NumericRange {
    readonly min: number;
    readonly max: number;
}

export interface SvgChartGeometry {
    readonly width: number;
    readonly height: number;
    readonly padding: {
        readonly top: number;
        readonly right: number;
        readonly bottom: number;
        readonly left: number;
    };
    readonly plotWidth: number;
    readonly plotHeight: number;
}

export function createChartGeometry(
    width = 850,
    height = 250,
    padding = { top: 20, right: 56, bottom: 32, left: 56 }
): SvgChartGeometry {
    return {
        width,
        height,
        padding,
        plotWidth: width - padding.left - padding.right,
        plotHeight: height - padding.top - padding.bottom,
    };
}

export function computeNumericRange(values: readonly number[], minPad = 10): NumericRange {
    if (values.length === 0) {
        return { min: -minPad, max: minPad };
    }
    const minRaw = Math.min(0, ...values);
    const maxRaw = Math.max(0, ...values);
    const span = maxRaw - minRaw;
    const pad = span > 0 ? span * 0.14 : minPad;
    return {
        min: Math.floor(minRaw - pad),
        max: Math.ceil(maxRaw + pad),
    };
}

export function computeTightNumericRange(
    values: readonly number[],
    minPad = 10,
    clampMinZero = true
): NumericRange {
    const finite = values.filter((v) => Number.isFinite(v));
    if (finite.length === 0) {
        return { min: 0, max: minPad };
    }
    const minRaw = Math.min(...finite);
    const maxRaw = Math.max(...finite);
    const span = maxRaw - minRaw;
    const pad = span > 0 ? span * 0.12 : minPad;
    const rawMin = minRaw - pad;
    const min = clampMinZero && minRaw >= 0 ? Math.max(0, Math.floor(rawMin)) : Math.floor(rawMin);
    const max = Math.ceil(maxRaw + pad);
    return max <= min ? { min, max: min + minPad } : { min, max };
}

export function mapXCoord(
    timestamp: number,
    timeRange: NumericRange,
    geom: SvgChartGeometry
): number {
    if (timeRange.max === timeRange.min) {
        return geom.padding.left + geom.plotWidth / 2;
    }
    return (
        geom.padding.left +
        ((timestamp - timeRange.min) / (timeRange.max - timeRange.min)) * geom.plotWidth
    );
}

export function mapYCoord(value: number, valueRange: NumericRange, geom: SvgChartGeometry): number {
    if (valueRange.max === valueRange.min) {
        return geom.padding.top + geom.plotHeight / 2;
    }
    return (
        geom.padding.top +
        geom.plotHeight -
        ((value - valueRange.min) / (valueRange.max - valueRange.min)) * geom.plotHeight
    );
}

export function buildEvenNumericTicks(range: NumericRange, count = 4): number[] {
    const step = (range.max - range.min) / Math.max(1, count);
    const ticks: number[] = [];
    for (let i = 0; i <= count; i++) {
        ticks.push(Math.round(range.min + step * i));
    }
    return ticks;
}

export function buildSvgLinePath<T>(
    points: readonly T[],
    getXValue: (pt: T) => number,
    getYValue: (pt: T) => number,
    xMapper: (ts: number) => number,
    yMapper: (val: number) => number
): string {
    if (points.length === 0) return "";
    return points
        .map(
            (pt, i) =>
                `${i === 0 ? "M" : "L"} ${xMapper(getXValue(pt)).toFixed(1)} ${yMapper(getYValue(pt)).toFixed(1)}`
        )
        .join(" ");
}

export function buildTimeAxisTicks(
    timeRange: NumericRange,
    period: TimeFilterPeriod,
    geom: SvgChartGeometry,
    count = 4
): Array<{ time: number; x: number; label: string }> {
    const span = timeRange.max - timeRange.min;
    const step = span / Math.max(1, count);
    const ticks: Array<{ time: number; x: number; label: string }> = [];
    for (let i = 0; i <= count; i++) {
        const time = timeRange.min + step * i;
        ticks.push({
            time,
            x: mapXCoord(time, timeRange, geom),
            label: formatXTickLabel(new Date(time), period, span),
        });
    }
    return ticks;
}

export function formatCompactAxisUsd(val: number, signed = true): string {
    const abs = Math.abs(val);
    const sign = val < 0 ? "-" : signed && val > 0 ? "+" : "";
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
    if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}k`;
    return `${sign}$${abs}`;
}

export function formatCompactAxisPercent(val: number): string {
    return `${val > 0 ? "+" : ""}${val}%`;
}
