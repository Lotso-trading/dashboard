import type { RejectionCategory } from "@lotso-trading/shared";
import type { PerformancePoint } from "../api/http-client.ts";

export type TimeFilterPeriod = "1H" | "24H" | "3J" | "1M" | "ALL";
export type PerformanceScaleMode = "CAPITAL_USD" | "PNL_USD" | "ROI_PERCENT";

export const ALL_REJECTION_CATEGORIES: readonly RejectionCategory[] = [
    "CAPITAL_BALANCE",
    "SLIPPAGE",
    "RISK_LIMITS",
    "COOLDOWN_PRICE",
    "OTHER",
];

export const REJECTION_CATEGORY_META: Record<
    RejectionCategory,
    { label: string; shortLabel: string; color: string; pillClass: string }
> = {
    CAPITAL_BALANCE: {
        label: "Solde / Capital",
        shortLabel: "Capital",
        color: "#f59e0b",
        pillClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
    },
    SLIPPAGE: {
        label: "Slippage / Carnet",
        shortLabel: "Slippage",
        color: "#f97316",
        pillClass: "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30",
    },
    RISK_LIMITS: {
        label: "Risque / Exposition",
        shortLabel: "Risque",
        color: "#fb7185",
        pillClass: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
    },
    COOLDOWN_PRICE: {
        label: "Cooldown / Cotes / Pause",
        shortLabel: "Cooldown / Cotes",
        color: "#94a3b8",
        pillClass: "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30",
    },
    OTHER: {
        label: "Autres motifs",
        shortLabel: "Autre",
        color: "#64748b",
        pillClass: "bg-slate-500/15 text-slate-500 dark:text-slate-400 border-slate-500/30",
    },
};

export interface EnrichedChartPoint extends PerformancePoint {
    readonly key: string;
    readonly botPnlUsdc: number;
    readonly counterfactualPnlUsdc: number;
    readonly whalePnlUsdc: number;
    readonly botRoiPercent: number;
    readonly counterfactualRoiPercent: number;
    readonly whaleRoiPercent: number;
}

export interface RejectionCategoryStats {
    readonly category: RejectionCategory;
    readonly label: string;
    readonly shortLabel: string;
    readonly count: number;
    readonly resolvedCount: number;
    readonly pendingCount: number;
    readonly intendedStakeUsdc: number;
    readonly missedGainsUsdc: number;
    readonly avoidedLossesUsdc: number;
    readonly netImpactUsdc: number;
    readonly latentPnlUsdc: number;
}

export interface RejectionImpactSummary {
    readonly categories: readonly RejectionCategoryStats[];
    readonly totalCount: number;
    readonly resolvedCount: number;
    readonly pendingCount: number;
    readonly intendedStakeUsdc: number;
    readonly missedGainsUsdc: number;
    readonly avoidedLossesUsdc: number;
    readonly netImpactUsdc: number;
    readonly latentPnlUsdc: number;
}

export const PERIOD_DURATIONS_MS: Record<Exclude<TimeFilterPeriod, "ALL">, number> = {
    "1H": 60 * 60 * 1000,
    "24H": 24 * 60 * 60 * 1000,
    "3J": 3 * 24 * 60 * 60 * 1000,
    "1M": 30 * 24 * 60 * 60 * 1000,
};

export interface FilterPerformanceResult {
    points: PerformancePoint[];
    timeRange: { min: number; max: number };
}

/**
 * Filtre et interpole les points de performance selon la période et la baleine sélectionnées.
 */
export function filterPerformancePoints(
    rawPoints: PerformancePoint[],
    period: TimeFilterPeriod,
    selectedWhaleAddress: string,
    initialCapital: number,
    referenceTimeMs: number = Date.now()
): FilterPerformanceResult {
    // 1. Filtrer d'abord par baleine
    const whaleFiltered =
        selectedWhaleAddress === "ALL"
            ? rawPoints
            : rawPoints.filter(
                  (p) =>
                      !p.targetAddress ||
                      p.targetAddress.toLowerCase() === selectedWhaleAddress.toLowerCase()
              );

    // 2. Si aucun point disponible, générer un repère par défaut
    if (whaleFiltered.length === 0) {
        const duration = period === "ALL" ? 3600000 : PERIOD_DURATIONS_MS[period];
        const min = referenceTimeMs - duration;
        const max = referenceTimeMs;
        return {
            points: [
                {
                    timestamp: min,
                    myCumulativePnlUsdc: 0,
                    portfolioValueUsdc: initialCapital,
                    whaleCumulativeUsdc: 0,
                },
                {
                    timestamp: max,
                    myCumulativePnlUsdc: 0,
                    portfolioValueUsdc: initialCapital,
                    whaleCumulativeUsdc: 0,
                },
            ],
            timeRange: { min, max },
        };
    }

    const sorted = [...whaleFiltered].sort((a, b) => a.timestamp - b.timestamp);

    // 3. Cas ALL : tout l'historique étendu jusqu'à l'instant présent
    if (period === "ALL") {
        const firstPoint = sorted[0];
        const min = firstPoint ? firstPoint.timestamp : referenceTimeMs - 3600000;
        const lastPoint = sorted[sorted.length - 1];
        const max = Math.max(referenceTimeMs, lastPoint ? lastPoint.timestamp : referenceTimeMs);

        const points = [...sorted];
        if (lastPoint && lastPoint.timestamp < referenceTimeMs) {
            points.push({
                timestamp: referenceTimeMs,
                myCumulativePnlUsdc: lastPoint.myCumulativePnlUsdc,
                portfolioValueUsdc: lastPoint.portfolioValueUsdc,
                whaleCumulativeUsdc: lastPoint.whaleCumulativeUsdc,
            });
        }

        return {
            points,
            timeRange: { min, max: max === min ? min + 1 : max },
        };
    }

    // 4. Cas périodique (1H, 24H, 3J, 1M)
    const duration = PERIOD_DURATIONS_MS[period];
    const cutoff = referenceTimeMs - duration;
    const timeRange = { min: cutoff, max: referenceTimeMs };

    const pointsBefore = sorted.filter((p) => p.timestamp < cutoff);
    const pointsInWindow = sorted.filter(
        (p) => p.timestamp >= cutoff && p.timestamp <= referenceTimeMs
    );
    const lastBefore = pointsBefore[pointsBefore.length - 1];

    const points: PerformancePoint[] = [];

    // Report de l'état précédent à la frontière gauche (cutoff)
    if (lastBefore) {
        points.push({
            timestamp: cutoff,
            myCumulativePnlUsdc: lastBefore.myCumulativePnlUsdc,
            portfolioValueUsdc: lastBefore.portfolioValueUsdc,
            whaleCumulativeUsdc: lastBefore.whaleCumulativeUsdc,
        });
    } else {
        points.push({
            timestamp: cutoff,
            myCumulativePnlUsdc: 0,
            portfolioValueUsdc: initialCapital,
            whaleCumulativeUsdc: 0,
        });
    }

    // Ajout des points intrajournaliers
    for (const pt of pointsInWindow) {
        if (pt.timestamp === cutoff) {
            points[0] = pt;
        } else {
            points.push(pt);
        }
    }

    // Prolongement jusqu'à l'instant présent (frontière droite)
    const latest = points[points.length - 1];
    if (latest && latest.timestamp < referenceTimeMs) {
        points.push({
            timestamp: referenceTimeMs,
            myCumulativePnlUsdc: latest.myCumulativePnlUsdc,
            portfolioValueUsdc: latest.portfolioValueUsdc,
            whaleCumulativeUsdc: latest.whaleCumulativeUsdc,
        });
    }

    return {
        points,
        timeRange,
    };
}

/**
 * Formate les libellés de l'axe X selon la période sélectionnée et l'étendue de temps.
 */
export function formatXTickLabel(date: Date, period: TimeFilterPeriod, spanMs: number): string {
    if (period === "1H" || period === "24H") {
        return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    }

    if (period === "3J") {
        return date.toLocaleDateString("fr-FR", {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
        });
    }

    if (period === "1M") {
        return date.toLocaleDateString("fr-FR", {
            day: "numeric",
            month: "short",
        });
    }

    // ALL : adaptatif
    if (spanMs <= 86_400_000) {
        return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    }
    if (spanMs <= 7 * 86_400_000) {
        return date.toLocaleDateString("fr-FR", {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
        });
    }
    return date.toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
    });
}

/**
 * Formate l'horodatage pour le tooltip interactif selon la période.
 */
export function formatTooltipDate(timestamp: number, period: TimeFilterPeriod): string {
    const d = new Date(timestamp);
    if (period === "1H" || period === "24H") {
        return d.toLocaleTimeString("fr-FR", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });
    }
    return d.toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });
}

function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

function calcRoiPercent(pnl: number, invested: number): number {
    if (invested <= 0.01) return 0;
    return round2((pnl / invested) * 100);
}

function buildPointKey(pt: PerformancePoint, idx: number): string {
    if (pt.detectedTradeId) return `wt_${pt.detectedTradeId}_${pt.eventKind ?? idx}`;
    if (pt.tradeId) return `tr_${pt.tradeId}_${pt.eventKind ?? idx}`;
    return `pt_${pt.timestamp}_${pt.eventKind ?? "ev"}_${idx}`;
}

/**
 * Construit les séries temporelles comparatives (PnL Bot, Potentiel avec rejets filtrés, PnL Baleines et ROI %).
 */
export function buildEnhancedPerformanceSeries(params: {
    rawPoints: readonly PerformancePoint[];
    period: TimeFilterPeriod;
    selectedWhaleAddress: string;
    activeRejectionCategories: readonly RejectionCategory[];
    initialCapital: number;
    referenceTimeMs?: number;
}): { points: EnrichedChartPoint[]; timeRange: { min: number; max: number } } {
    const referenceTimeMs = params.referenceTimeMs ?? Date.now();
    const activeSet = new Set<RejectionCategory>(params.activeRejectionCategories);
    const isAllWhales = params.selectedWhaleAddress === "ALL";
    const normWhale = params.selectedWhaleAddress.toLowerCase();

    const matchesWhale = (p: PerformancePoint): boolean => {
        if (isAllWhales) return true;
        return !p.targetAddress || p.targetAddress.toLowerCase() === normWhale;
    };

    const sortedAll = [...params.rawPoints].sort((a, b) => a.timestamp - b.timestamp);
    const hasDeltaTracking = sortedAll.some(
        (p) =>
            p.botPnlDeltaUsdc !== undefined ||
            p.whalePnlDeltaUsdc !== undefined ||
            p.potentialPnlDeltaUsdc !== undefined
    );

    const enrichedAll: EnrichedChartPoint[] = [];
    let whaleFilteredBotPnl = 0;
    let whaleFilteredBotInvested = 0;
    let whaleFilteredWhalePnl = 0;
    let whaleFilteredWhaleInvested = 0;
    let runningRejPnlDelta = 0;
    let runningRejStaked = 0;

    for (let i = 0; i < sortedAll.length; i++) {
        const pt = sortedAll[i];
        if (!pt || !matchesWhale(pt)) continue;

        const isRejMarker = pt.eventKind === "REJECTED" || pt.tradeStatus === "REJECTED";
        const isRejOutcome = pt.eventKind === "REJECTION_OUTCOME";

        if (isRejMarker) {
            const cat = pt.rejectionCategory ?? "OTHER";
            if (activeSet.has(cat)) {
                runningRejStaked += Number(pt.intendedOrderUsdc || 0);
            }
        }
        if (isRejOutcome) {
            const cat = pt.rejectionCategory ?? "OTHER";
            if (activeSet.has(cat)) {
                runningRejPnlDelta += Number(pt.potentialPnlDeltaUsdc || 0);
            }
        }

        let botPnl: number;
        let botInvested: number;
        let whalePnl: number;
        let whaleInvested: number;

        if (!isAllWhales && hasDeltaTracking) {
            if (pt.targetAddress?.toLowerCase() === normWhale) {
                whaleFilteredBotPnl += Number(pt.botPnlDeltaUsdc || 0);
                whaleFilteredBotInvested += Number(pt.botInvestedDeltaUsdc || 0);
                whaleFilteredWhalePnl += Number(pt.whalePnlDeltaUsdc || 0);
                whaleFilteredWhaleInvested += Number(pt.whaleInvestedDeltaUsdc || 0);
            }
            botPnl = round2(whaleFilteredBotPnl);
            botInvested = round2(whaleFilteredBotInvested);
            whalePnl = round2(whaleFilteredWhalePnl);
            whaleInvested = round2(whaleFilteredWhaleInvested);
        } else {
            botPnl = round2(pt.myCumulativePnlUsdc);
            botInvested = round2(pt.botCumulativeInvestedUsdc ?? 0);
            whalePnl = round2(pt.whaleCumulativePnlUsdc ?? 0);
            whaleInvested = round2(pt.whaleCumulativeInvestedUsdc ?? 0);
        }

        const counterfactualPnl = round2(botPnl + runningRejPnlDelta);
        const totalCounterfactualStake = botInvested + runningRejStaked;

        enrichedAll.push({
            ...pt,
            key: buildPointKey(pt, i),
            myCumulativePnlUsdc: botPnl,
            portfolioValueUsdc:
                isAllWhales || !hasDeltaTracking
                    ? pt.portfolioValueUsdc
                    : Math.max(0, round2(params.initialCapital + botPnl)),
            botPnlUsdc: botPnl,
            counterfactualPnlUsdc: counterfactualPnl,
            whalePnlUsdc: whalePnl,
            botRoiPercent: calcRoiPercent(botPnl, botInvested),
            counterfactualRoiPercent: calcRoiPercent(counterfactualPnl, totalCounterfactualStake),
            whaleRoiPercent: calcRoiPercent(whalePnl, whaleInvested),
        });
    }

    if (enrichedAll.length === 0) {
        const duration = params.period === "ALL" ? 3_600_000 : PERIOD_DURATIONS_MS[params.period];
        const min = referenceTimeMs - duration;
        const max = referenceTimeMs;
        return {
            points: [
                {
                    key: "empty_start",
                    timestamp: min,
                    eventKind: "BASELINE",
                    myCumulativePnlUsdc: 0,
                    portfolioValueUsdc: params.initialCapital,
                    whaleCumulativeUsdc: 0,
                    botPnlUsdc: 0,
                    counterfactualPnlUsdc: 0,
                    whalePnlUsdc: 0,
                    botRoiPercent: 0,
                    counterfactualRoiPercent: 0,
                    whaleRoiPercent: 0,
                },
                {
                    key: "empty_end",
                    timestamp: max,
                    eventKind: "LIVE_VALUATION",
                    myCumulativePnlUsdc: 0,
                    portfolioValueUsdc: params.initialCapital,
                    whaleCumulativeUsdc: 0,
                    botPnlUsdc: 0,
                    counterfactualPnlUsdc: 0,
                    whalePnlUsdc: 0,
                    botRoiPercent: 0,
                    counterfactualRoiPercent: 0,
                    whaleRoiPercent: 0,
                },
            ],
            timeRange: { min, max },
        };
    }

    if (params.period === "ALL") {
        const firstPoint = enrichedAll[0];
        const lastPoint = enrichedAll[enrichedAll.length - 1];
        const min = firstPoint ? firstPoint.timestamp : referenceTimeMs - 3_600_000;
        const max = Math.max(referenceTimeMs, lastPoint ? lastPoint.timestamp : referenceTimeMs);
        const points = [...enrichedAll];
        if (lastPoint && lastPoint.timestamp < referenceTimeMs) {
            points.push({
                ...lastPoint,
                key: "tail_now",
                timestamp: referenceTimeMs,
                eventKind: "LIVE_VALUATION",
                side: undefined,
                tradeId: undefined,
                detectedTradeId: undefined,
            });
        }
        return { points, timeRange: { min, max: max === min ? min + 1 : max } };
    }

    const duration = PERIOD_DURATIONS_MS[params.period];
    const cutoff = referenceTimeMs - duration;
    const pointsBefore = enrichedAll.filter((p) => p.timestamp < cutoff);
    const pointsInWindow = enrichedAll.filter(
        (p) => p.timestamp >= cutoff && p.timestamp <= referenceTimeMs
    );
    const lastBefore = pointsBefore[pointsBefore.length - 1];

    const windowPoints: EnrichedChartPoint[] = [];
    if (lastBefore) {
        windowPoints.push({
            ...lastBefore,
            key: "cutoff_carry",
            timestamp: cutoff,
            eventKind: "BASELINE",
            side: undefined,
            tradeId: undefined,
            detectedTradeId: undefined,
        });
    } else {
        windowPoints.push({
            key: "cutoff_zero",
            timestamp: cutoff,
            eventKind: "BASELINE",
            myCumulativePnlUsdc: 0,
            portfolioValueUsdc: params.initialCapital,
            whaleCumulativeUsdc: 0,
            botPnlUsdc: 0,
            counterfactualPnlUsdc: 0,
            whalePnlUsdc: 0,
            botRoiPercent: 0,
            counterfactualRoiPercent: 0,
            whaleRoiPercent: 0,
        });
    }

    for (const pt of pointsInWindow) {
        if (pt.timestamp === cutoff) {
            windowPoints[0] = pt;
        } else {
            windowPoints.push(pt);
        }
    }

    const latest = windowPoints[windowPoints.length - 1];
    if (latest && latest.timestamp < referenceTimeMs) {
        windowPoints.push({
            ...latest,
            key: "window_tail_now",
            timestamp: referenceTimeMs,
            eventKind: "LIVE_VALUATION",
            side: undefined,
            tradeId: undefined,
            detectedTradeId: undefined,
        });
    }

    return { points: windowPoints, timeRange: { min: cutoff, max: referenceTimeMs } };
}

/**
 * Calcule le récapitulatif "Gains manqués vs Pertes évitées" par catégorie de rejet
 * sur la fenêtre temporelle et la baleine sélectionnées.
 */
export function computeRejectionImpactSummary(
    rawPoints: readonly PerformancePoint[],
    period: TimeFilterPeriod,
    selectedWhaleAddress: string,
    referenceTimeMs: number = Date.now()
): RejectionImpactSummary {
    const cutoff =
        period === "ALL" ? Number.NEGATIVE_INFINITY : referenceTimeMs - PERIOD_DURATIONS_MS[period];
    const normWhale = selectedWhaleAddress.toLowerCase();

    const buckets = new Map<
        RejectionCategory,
        {
            count: number;
            resolvedCount: number;
            pendingCount: number;
            intendedStakeUsdc: number;
            missedGainsUsdc: number;
            avoidedLossesUsdc: number;
            latentPnlUsdc: number;
        }
    >();

    for (const cat of ALL_REJECTION_CATEGORIES) {
        buckets.set(cat, {
            count: 0,
            resolvedCount: 0,
            pendingCount: 0,
            intendedStakeUsdc: 0,
            missedGainsUsdc: 0,
            avoidedLossesUsdc: 0,
            latentPnlUsdc: 0,
        });
    }

    for (const pt of rawPoints) {
        const isRej = pt.eventKind === "REJECTED" || pt.tradeStatus === "REJECTED";
        if (!isRej) continue;
        if (pt.timestamp < cutoff || pt.timestamp > referenceTimeMs) continue;
        if (selectedWhaleAddress !== "ALL" && pt.targetAddress?.toLowerCase() !== normWhale) {
            continue;
        }

        const cat = pt.rejectionCategory ?? "OTHER";
        const b = buckets.get(cat);
        if (!b) continue;

        b.count += 1;
        b.intendedStakeUsdc += Number(pt.intendedOrderUsdc || 0);

        const isResolved =
            pt.resolutionStatus !== undefined &&
            pt.resolutionStatus !== "OPEN" &&
            !pt.isUnrealizedPotential &&
            pt.potentialPnlUsdc !== undefined;

        if (isResolved && pt.potentialPnlUsdc !== undefined) {
            b.resolvedCount += 1;
            if (pt.potentialPnlUsdc > 0) {
                b.missedGainsUsdc += pt.potentialPnlUsdc;
            } else if (pt.potentialPnlUsdc < 0) {
                b.avoidedLossesUsdc += Math.abs(pt.potentialPnlUsdc);
            }
        } else {
            b.pendingCount += 1;
            if (pt.potentialPnlUsdc !== undefined) {
                b.latentPnlUsdc += pt.potentialPnlUsdc;
            }
        }
    }

    let totalCount = 0;
    let resolvedCount = 0;
    let pendingCount = 0;
    let intendedStakeUsdc = 0;
    let missedGainsUsdc = 0;
    let avoidedLossesUsdc = 0;
    let latentPnlUsdc = 0;

    const categories: RejectionCategoryStats[] = ALL_REJECTION_CATEGORIES.map((cat) => {
        const meta = REJECTION_CATEGORY_META[cat];
        const b = buckets.get(cat) ?? {
            count: 0,
            resolvedCount: 0,
            pendingCount: 0,
            intendedStakeUsdc: 0,
            missedGainsUsdc: 0,
            avoidedLossesUsdc: 0,
            latentPnlUsdc: 0,
        };
        totalCount += b.count;
        resolvedCount += b.resolvedCount;
        pendingCount += b.pendingCount;
        intendedStakeUsdc += b.intendedStakeUsdc;
        missedGainsUsdc += b.missedGainsUsdc;
        avoidedLossesUsdc += b.avoidedLossesUsdc;
        latentPnlUsdc += b.latentPnlUsdc;

        return {
            category: cat,
            label: meta.label,
            shortLabel: meta.shortLabel,
            count: b.count,
            resolvedCount: b.resolvedCount,
            pendingCount: b.pendingCount,
            intendedStakeUsdc: round2(b.intendedStakeUsdc),
            missedGainsUsdc: round2(b.missedGainsUsdc),
            avoidedLossesUsdc: round2(b.avoidedLossesUsdc),
            netImpactUsdc: round2(b.missedGainsUsdc - b.avoidedLossesUsdc),
            latentPnlUsdc: round2(b.latentPnlUsdc),
        };
    });

    return {
        categories,
        totalCount,
        resolvedCount,
        pendingCount,
        intendedStakeUsdc: round2(intendedStakeUsdc),
        missedGainsUsdc: round2(missedGainsUsdc),
        avoidedLossesUsdc: round2(avoidedLossesUsdc),
        netImpactUsdc: round2(missedGainsUsdc - avoidedLossesUsdc),
        latentPnlUsdc: round2(latentPnlUsdc),
    };
}
