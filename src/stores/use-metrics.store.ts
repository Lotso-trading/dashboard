import type {
    PerformanceDashboardResponse,
    PerformanceWindow,
    RejectionCategory,
} from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { ref } from "vue";
import { api, type GlobalMetrics, type PerformancePoint } from "../api/http-client.ts";
import { ALL_REJECTION_CATEGORIES } from "../utils/performance-filter.ts";

export interface DashboardChartFilterState {
    period: PerformanceWindow;
    targetAddress: string;
    categories: RejectionCategory[];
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
    });

    const performanceHistory = ref<PerformancePoint[]>([]);
    const performanceDashboard = ref<PerformanceDashboardResponse | null>(null);
    const dashboardFilter = ref<DashboardChartFilterState>({
        period: "ALL",
        targetAddress: "ALL",
        categories: [...ALL_REJECTION_CATEGORIES],
    });
    const isLoading = ref(false);
    const isDashboardLoading = ref(false);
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
        if (!silent) {
            isDashboardLoading.value = true;
        }
        try {
            const { period, targetAddress, categories } = dashboardFilter.value;
            const categoriesParam =
                categories.length >= ALL_REJECTION_CATEGORIES.length
                    ? undefined
                    : categories.length === 0
                      ? "NONE"
                      : categories.join(",");

            performanceDashboard.value = await api.getPerformanceDashboard({
                period,
                targetAddress,
                categories: categoriesParam,
                maxPoints: 200,
                maxMarkers: 60,
            });
        } catch (err: unknown) {
            console.warn("[MetricsStore] Erreur chargement cockpit agrégé:", err);
        } finally {
            if (!silent) {
                isDashboardLoading.value = false;
            }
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
        await fetchPerformanceDashboard();
    }

    async function setDashboardTarget(targetAddress: string): Promise<void> {
        dashboardFilter.value.targetAddress = targetAddress;
        await fetchPerformanceDashboard();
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

    async function resetSimulation(): Promise<boolean> {
        try {
            await api.resetSimulation();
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
        dashboardFilter,
        isLoading,
        isDashboardLoading,
        fetchMetrics,
        fetchPerformanceDashboard,
        scheduleDashboardRefresh,
        cancelScheduledRefresh,
        setDashboardPeriod,
        setDashboardTarget,
        toggleDashboardCategory,
        selectAllDashboardCategories,
        resetSimulation,
    };
});
