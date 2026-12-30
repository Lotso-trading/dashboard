import type {
    PerformanceDashboardResponse,
    PerformanceWindow,
    RejectionCategory,
} from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { ref } from "vue";
import {
    api,
    type GlobalMetrics,
    type OfficialWhalePnlResponse,
    type PerformancePoint,
} from "../api/http-client.ts";
import { readStoredEnum, readStoredJson, usePersistedRef } from "../utils/filter-storage.ts";
import {
    ALL_REJECTION_CATEGORIES,
    type PerformanceScaleMode,
} from "../utils/performance-filter.ts";

export interface DashboardChartFilterState {
    period: PerformanceWindow;
    targetAddress: string;
    categories: RejectionCategory[];
}

export interface BotChartFilterState {
    scaleMode: PerformanceScaleMode;
    showBotLine: boolean;
    showWhaleLine: boolean;
    showCapitalLine: boolean;
    showMarkers: boolean;
}

export interface RejectionChartFilterState {
    showBotReal: boolean;
    showCounterfactual: boolean;
    showMarkers: boolean;
}

export type WhaleBreakdownSortKey = "botPnlUsdc" | "replicatedCount" | "rejectedCount";

const PERFORMANCE_WINDOWS: readonly PerformanceWindow[] = ["1H", "24H", "3J", "1M", "ALL"];
const SCALE_MODES: readonly PerformanceScaleMode[] = ["CAPITAL_USD", "PNL_USD", "ROI_PERCENT"];
const WHALE_SORT_KEYS: readonly WhaleBreakdownSortKey[] = [
    "botPnlUsdc",
    "replicatedCount",
    "rejectedCount",
];

const STORAGE_KEY_DASHBOARD_FILTER = "pm_cockpit_dashboard_filter";
const STORAGE_KEY_BOT_CHART_FILTER = "pm_cockpit_bot_chart_filter_v2";
const STORAGE_KEY_REJECTION_CHART_FILTER = "pm_cockpit_rejection_chart_filter";
const STORAGE_KEY_WHALE_SORT = "pm_cockpit_whale_sort_by";

function createDefaultDashboardFilter(): DashboardChartFilterState {
    return {
        period: "ALL",
        targetAddress: "ALL",
        categories: [...ALL_REJECTION_CATEGORIES],
    };
}

function createDefaultBotChartFilter(): BotChartFilterState {
    return {
        scaleMode: "CAPITAL_USD",
        showBotLine: true,
        showWhaleLine: true,
        showCapitalLine: false,
        showMarkers: false,
    };
}

function createDefaultRejectionChartFilter(): RejectionChartFilterState {
    return {
        showBotReal: true,
        showCounterfactual: true,
        showMarkers: true,
    };
}

function sanitizeDashboardFilter(raw: unknown): DashboardChartFilterState | null {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    const period =
        typeof obj.period === "string" &&
        (PERFORMANCE_WINDOWS as readonly string[]).includes(obj.period)
            ? (obj.period as PerformanceWindow)
            : "ALL";
    const targetAddress =
        typeof obj.targetAddress === "string" && obj.targetAddress.trim().length > 0
            ? obj.targetAddress.trim()
            : "ALL";
    const categories = Array.isArray(obj.categories)
        ? Array.from(
              new Set(
                  obj.categories.filter(
                      (c): c is RejectionCategory =>
                          typeof c === "string" &&
                          (ALL_REJECTION_CATEGORIES as readonly string[]).includes(c)
                  )
              )
          )
        : [...ALL_REJECTION_CATEGORIES];
    return { period, targetAddress, categories };
}

function sanitizeBotChartFilter(raw: unknown): BotChartFilterState | null {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    const scaleMode =
        typeof obj.scaleMode === "string" &&
        (SCALE_MODES as readonly string[]).includes(obj.scaleMode)
            ? (obj.scaleMode as PerformanceScaleMode)
            : "CAPITAL_USD";
    return {
        scaleMode,
        showBotLine: typeof obj.showBotLine === "boolean" ? obj.showBotLine : true,
        showWhaleLine: typeof obj.showWhaleLine === "boolean" ? obj.showWhaleLine : true,
        showCapitalLine: typeof obj.showCapitalLine === "boolean" ? obj.showCapitalLine : false,
        showMarkers: typeof obj.showMarkers === "boolean" ? obj.showMarkers : false,
    };
}

function sanitizeRejectionChartFilter(raw: unknown): RejectionChartFilterState | null {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    return {
        showBotReal: typeof obj.showBotReal === "boolean" ? obj.showBotReal : true,
        showCounterfactual:
            typeof obj.showCounterfactual === "boolean" ? obj.showCounterfactual : true,
        showMarkers: typeof obj.showMarkers === "boolean" ? obj.showMarkers : true,
    };
}

export const useMetricsStore = defineStore("metrics", () => {
    const metrics = ref<GlobalMetrics>({
        totalTradedVolumeUsdc: 0,
        totalCopiedTrades: 0,
        totalRejectedTrades: 0,
        activePositionsCount: 0,
        closedPositionsCount: 0,
        initialCapitalUsdc: 100,
        totalInvestedUsdc: 0,
        currentPositionsValueUsdc: 0,
        unrealizedPnlUsdc: 0,
        realizedPnlUsdc: 0,
        totalSettledPayoutUsdc: 0,
        availableCashUsdc: 100,
        totalPortfolioValueUsdc: 100,
        activeTargetsCount: 0,
        consecutiveWins: 0,
        consecutiveLosses: 0,
    });

    const performanceHistory = ref<PerformancePoint[]>([]);
    const performanceDashboard = ref<PerformanceDashboardResponse | null>(null);
    const performanceDashboardError = ref<string | null>(null);
    const officialWhalePnl = ref<OfficialWhalePnlResponse | null>(null);
    const officialWhalePnlError = ref<string | null>(null);
    const isOfficialWhalePnlLoading = ref(false);
    let officialWhaleRequestSeq = 0;
    const dashboardFilter = usePersistedRef<DashboardChartFilterState>(
        STORAGE_KEY_DASHBOARD_FILTER,
        readStoredJson(
            STORAGE_KEY_DASHBOARD_FILTER,
            sanitizeDashboardFilter,
            createDefaultDashboardFilter()
        ),
        JSON.stringify,
        true
    );
    const botChartFilter = usePersistedRef<BotChartFilterState>(
        STORAGE_KEY_BOT_CHART_FILTER,
        readStoredJson(
            STORAGE_KEY_BOT_CHART_FILTER,
            sanitizeBotChartFilter,
            createDefaultBotChartFilter()
        ),
        JSON.stringify,
        true
    );
    const rejectionChartFilter = usePersistedRef<RejectionChartFilterState>(
        STORAGE_KEY_REJECTION_CHART_FILTER,
        readStoredJson(
            STORAGE_KEY_REJECTION_CHART_FILTER,
            sanitizeRejectionChartFilter,
            createDefaultRejectionChartFilter()
        ),
        JSON.stringify,
        true
    );
    const whaleBreakdownSortBy = usePersistedRef<WhaleBreakdownSortKey>(
        STORAGE_KEY_WHALE_SORT,
        readStoredEnum(STORAGE_KEY_WHALE_SORT, WHALE_SORT_KEYS, "botPnlUsdc")
    );

    const isLoading = ref(false);
    const isDashboardLoading = ref(false);
    let dashboardRequestSeq = 0;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    async function fetchMetrics(): Promise<void> {
        isLoading.value = true;
        try {
            metrics.value = await api.getMetrics();
        } catch (err: unknown) {
            console.warn("[MetricsStore] Erreur chargement métriques:", err);
        } finally {
            isLoading.value = false;
        }
    }

    async function fetchPerformanceDashboard(silent = false): Promise<void> {
        const requestSeq = ++dashboardRequestSeq;
        if (!silent) {
            isDashboardLoading.value = true;
            performanceDashboardError.value = null;
        }
        try {
            const nextDashboard = await api.getPerformanceDashboard(
                getActiveDashboardQueryParams()
            );
            if (requestSeq !== dashboardRequestSeq) {
                return;
            }
            performanceDashboard.value = nextDashboard;
            performanceDashboardError.value = null;
        } catch (err: unknown) {
            if (requestSeq !== dashboardRequestSeq) {
                return;
            }
            performanceDashboardError.value =
                err instanceof Error && err.message.trim().length > 0
                    ? err.message
                    : "Impossible de charger le cockpit de performance.";
            console.warn("[MetricsStore] Erreur chargement cockpit agrégé:", err);
        } finally {
            if (requestSeq === dashboardRequestSeq) {
                isDashboardLoading.value = false;
            }
        }
    }

    async function fetchOfficialWhalePnl(silent = false): Promise<void> {
        const requestSeq = ++officialWhaleRequestSeq;
        if (!silent) {
            isOfficialWhalePnlLoading.value = true;
            officialWhalePnlError.value = null;
        }
        try {
            const next = await api.getOfficialWhalePnl({
                period: dashboardFilter.value.period,
                targetAddress: dashboardFilter.value.targetAddress,
                maxPoints: 200,
            });
            if (requestSeq !== officialWhaleRequestSeq) {
                return;
            }
            officialWhalePnl.value = next;
            officialWhalePnlError.value = null;
        } catch (err: unknown) {
            if (requestSeq !== officialWhaleRequestSeq) {
                return;
            }
            officialWhalePnlError.value =
                err instanceof Error && err.message.trim().length > 0
                    ? err.message
                    : "Impossible de charger la courbe officielle des baleines.";
            console.warn("[MetricsStore] Erreur chargement courbe officielle baleines:", err);
        } finally {
            if (requestSeq === officialWhaleRequestSeq) {
                isOfficialWhalePnlLoading.value = false;
            }
        }
    }

    function getActiveDashboardQueryParams(): {
        period: PerformanceWindow;
        targetAddress: string;
        categories?: string;
        maxPoints: number;
        maxMarkers: number;
    } {
        const { period, targetAddress, categories } = dashboardFilter.value;
        const categoriesParam =
            categories.length >= ALL_REJECTION_CATEGORIES.length
                ? undefined
                : categories.length === 0
                  ? "NONE"
                  : categories.join(",");
        return {
            period,
            targetAddress,
            ...(categoriesParam !== undefined ? { categories: categoriesParam } : {}),
            maxPoints: 200,
            maxMarkers: 60,
        };
    }

    function handleMetricsUpdated(updated: GlobalMetrics): void {
        if (updated && typeof updated.totalPortfolioValueUsdc === "number") {
            metrics.value = updated;
        }
    }

    function handlePerformanceDashboardUpdated(updated: PerformanceDashboardResponse): void {
        if (updated && Array.isArray(updated.series)) {
            performanceDashboard.value = updated;
            performanceDashboardError.value = null;
        }
    }

    function scheduleDashboardRefresh(delayMs = 1500): void {
        if (refreshTimer !== null) {
            clearTimeout(refreshTimer);
        }
        refreshTimer = setTimeout(() => {
            refreshTimer = null;
            void fetchPerformanceDashboard(true);
        }, delayMs);
    }

    function cancelScheduledRefresh(): void {
        if (refreshTimer !== null) {
            clearTimeout(refreshTimer);
            refreshTimer = null;
        }
    }

    async function setDashboardPeriod(period: PerformanceWindow): Promise<void> {
        dashboardFilter.value.period = period;
        await Promise.all([fetchPerformanceDashboard(), fetchOfficialWhalePnl(true)]);
    }

    async function setDashboardTarget(targetAddress: string): Promise<void> {
        dashboardFilter.value.targetAddress = targetAddress;
        await Promise.all([fetchPerformanceDashboard(), fetchOfficialWhalePnl(true)]);
    }

    async function toggleDashboardCategory(category: RejectionCategory): Promise<void> {
        const current = dashboardFilter.value.categories;
        if (current.includes(category)) {
            dashboardFilter.value.categories = current.filter((c) => c !== category);
        } else {
            dashboardFilter.value.categories = [...current, category];
        }
        await fetchPerformanceDashboard();
    }

    async function selectAllDashboardCategories(): Promise<void> {
        dashboardFilter.value.categories = [...ALL_REJECTION_CATEGORIES];
        await fetchPerformanceDashboard();
    }

    function setBotChartScaleMode(mode: PerformanceScaleMode): void {
        botChartFilter.value.scaleMode = mode;
    }

    function toggleBotChartLine(line: "bot" | "whale" | "capital"): void {
        if (line === "bot") {
            botChartFilter.value.showBotLine = !botChartFilter.value.showBotLine;
        } else if (line === "whale") {
            botChartFilter.value.showWhaleLine = !botChartFilter.value.showWhaleLine;
        } else {
            botChartFilter.value.showCapitalLine = !botChartFilter.value.showCapitalLine;
        }
    }

    function toggleBotChartMarkers(): void {
        botChartFilter.value.showMarkers = !botChartFilter.value.showMarkers;
    }

    function toggleRejectionChartLine(line: "botReal" | "counterfactual"): void {
        if (line === "botReal") {
            rejectionChartFilter.value.showBotReal = !rejectionChartFilter.value.showBotReal;
        } else {
            rejectionChartFilter.value.showCounterfactual =
                !rejectionChartFilter.value.showCounterfactual;
        }
    }

    function toggleRejectionChartMarkers(): void {
        rejectionChartFilter.value.showMarkers = !rejectionChartFilter.value.showMarkers;
    }

    function setWhaleBreakdownSortBy(sortBy: WhaleBreakdownSortKey): void {
        whaleBreakdownSortBy.value = sortBy;
    }

    async function resetDashboardFilters(): Promise<void> {
        dashboardFilter.value = createDefaultDashboardFilter();
        botChartFilter.value = createDefaultBotChartFilter();
        rejectionChartFilter.value = createDefaultRejectionChartFilter();
        whaleBreakdownSortBy.value = "botPnlUsdc";
        await Promise.all([fetchPerformanceDashboard(), fetchOfficialWhalePnl(true)]);
    }

    async function resetSimulation(): Promise<boolean> {
        try {
            await api.resetSimulation();
            performanceDashboardError.value = null;
            await fetchMetrics();
            if (performanceDashboard.value !== null) {
                await fetchPerformanceDashboard();
            }
            return true;
        } catch (err: unknown) {
            console.error("[MetricsStore] Erreur reset simulation:", err);
            return false;
        }
    }

    return {
        metrics,
        performanceHistory,
        performanceDashboard,
        performanceDashboardError,
        officialWhalePnl,
        officialWhalePnlError,
        isOfficialWhalePnlLoading,
        dashboardFilter,
        botChartFilter,
        rejectionChartFilter,
        whaleBreakdownSortBy,
        isLoading,
        isDashboardLoading,
        fetchMetrics,
        fetchPerformanceDashboard,
        fetchOfficialWhalePnl,
        getActiveDashboardQueryParams,
        handleMetricsUpdated,
        handlePerformanceDashboardUpdated,
        scheduleDashboardRefresh,
        cancelScheduledRefresh,
        setDashboardPeriod,
        setDashboardTarget,
        toggleDashboardCategory,
        selectAllDashboardCategories,
        setBotChartScaleMode,
        toggleBotChartLine,
        toggleBotChartMarkers,
        toggleRejectionChartLine,
        toggleRejectionChartMarkers,
        setWhaleBreakdownSortBy,
        resetDashboardFilters,
        resetSimulation,
    };
});
