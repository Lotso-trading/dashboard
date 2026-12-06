import type { ClosedPositionsTotals, OpenPosition } from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { ref } from "vue";
import { api } from "../api/http-client.ts";
import { DEFAULT_PAGE_SIZE } from "../composables/use-pagination.ts";
import { isClosedPositionWin } from "../utils/closed-outcome.ts";
import { readStoredEnum, readStoredPageSize, usePersistedRef } from "../utils/filter-storage.ts";
import { getTimeWindowSinceMs, type TimeWindowScope, toMs } from "../utils/positions-summary.ts";

export type { TimeWindowScope };
export type PositionFilterStatus = "ALL" | "WIN" | "LOSS" | "CANCELLED";

const DEFAULT_TIME_WINDOW: TimeWindowScope = "TODAY";
const TIME_WINDOWS: readonly TimeWindowScope[] = ["24H", "TODAY", "ALL_TIME"];
const POSITION_FILTER_STATUSES: readonly PositionFilterStatus[] = [
    "ALL",
    "WIN",
    "LOSS",
    "CANCELLED",
];

const STORAGE_KEY_TABLE_WINDOW = "pm_synthesis_table_window";
const STORAGE_KEY_SUMMARY_WINDOW = "pm_synthesis_summary_window";
const STORAGE_KEY_LEDGER_WINDOW = "pm_synthesis_ledger_window";
const STORAGE_KEY_STATUS_FILTER = "pm_synthesis_status_filter";
const STORAGE_KEY_PAGE_SIZE = "pm_synthesis_page_size";

export function createEmptyClosedTotals(): ClosedPositionsTotals {
    return {
        count: 0,
        totalInvested: 0,
        totalPayout: 0,
        totalGains: 0,
        totalLosses: 0,
        netPnl: 0,
        totalShares: 0,
        avgEntryPrice: 0,
        winCount: 0,
        lossCount: 0,
        cancelledCount: 0,
        winRate: 0,
        roiPercent: 0,
    };
}

export const useLast24hSummaryStore = defineStore("last24hSummary", () => {
    const items = ref<OpenPosition[]>([]);
    const total = ref(0);
    const page = ref(1);
    const pageSize = usePersistedRef<number>(
        STORAGE_KEY_PAGE_SIZE,
        readStoredPageSize(STORAGE_KEY_PAGE_SIZE, DEFAULT_PAGE_SIZE)
    );
    const totalPages = ref(1);
    const isLoading = ref(false);

    const timeWindow = usePersistedRef<TimeWindowScope>(
        STORAGE_KEY_TABLE_WINDOW,
        readStoredEnum(STORAGE_KEY_TABLE_WINDOW, TIME_WINDOWS, DEFAULT_TIME_WINDOW)
    );
    const summaryWindow = usePersistedRef<TimeWindowScope>(
        STORAGE_KEY_SUMMARY_WINDOW,
        readStoredEnum(STORAGE_KEY_SUMMARY_WINDOW, TIME_WINDOWS, DEFAULT_TIME_WINDOW)
    );
    const ledgerWindow = usePersistedRef<TimeWindowScope>(
        STORAGE_KEY_LEDGER_WINDOW,
        readStoredEnum(STORAGE_KEY_LEDGER_WINDOW, TIME_WINDOWS, DEFAULT_TIME_WINDOW)
    );
    const filterStatus = usePersistedRef<PositionFilterStatus>(
        STORAGE_KEY_STATUS_FILTER,
        readStoredEnum(STORAGE_KEY_STATUS_FILTER, POSITION_FILTER_STATUSES, "ALL")
    );

    // Agrégations globales exactes (non plafonnées à 100) pour 24h / Aujourd'hui / Tout
    const totals24h = ref<ClosedPositionsTotals>(createEmptyClosedTotals());
    const totalsToday = ref<ClosedPositionsTotals>(createEmptyClosedTotals());
    const totalsAll = ref<ClosedPositionsTotals>(createEmptyClosedTotals());
    const currentTotals = ref<ClosedPositionsTotals>(createEmptyClosedTotals());

    function getSinceTimestamp(): number | undefined {
        return getTimeWindowSinceMs(timeWindow.value);
    }

    function getTotalsForWindow(window: TimeWindowScope): ClosedPositionsTotals {
        if (window === "24H") return totals24h.value;
        if (window === "TODAY") return totalsToday.value;
        return totalsAll.value;
    }

    async function loadClosedSummaries(): Promise<void> {
        try {
            const nowMs = Date.now();
            const since24h = getTimeWindowSinceMs("24H", nowMs);
            const sinceToday = getTimeWindowSinceMs("TODAY", nowMs);
            const [res24h, resToday, resAll] = await Promise.all([
                api.getClosedSummary(since24h),
                api.getClosedSummary(sinceToday),
                api.getClosedSummary(),
            ]);
            totals24h.value = res24h;
            totalsToday.value = resToday;
            totalsAll.value = resAll;
        } catch (err: unknown) {
            console.warn(
                "[Last24hSummaryStore] Erreur chargement bilans 24h/Aujourd'hui/Tout:",
                err
            );
        }
    }

    async function loadPage(
        targetPage = page.value,
        window?: TimeWindowScope,
        status?: PositionFilterStatus
    ): Promise<void> {
        if (window !== undefined) {
            timeWindow.value = window;
        }
        if (status !== undefined) {
            filterStatus.value = status;
        }

        isLoading.value = true;
        page.value = Math.max(1, targetPage);

        try {
            const since = getSinceTimestamp();
            const res = await api.getClosedPositionsPaginated({
                page: page.value,
                limit: pageSize.value,
                status: filterStatus.value,
                since,
            });

            items.value = res.items;
            total.value = res.total;
            page.value = res.page;
            totalPages.value = Math.max(1, res.totalPages);
            currentTotals.value = res.totals || createEmptyClosedTotals();

            if (filterStatus.value === "ALL") {
                if (timeWindow.value === "24H") {
                    totals24h.value = currentTotals.value;
                } else if (timeWindow.value === "TODAY") {
                    totalsToday.value = currentTotals.value;
                } else {
                    totalsAll.value = currentTotals.value;
                }
            }
        } catch (err: unknown) {
            console.warn("[Last24hSummaryStore] Erreur chargement page:", err);
        } finally {
            isLoading.value = false;
        }
    }

    async function loadInitial(
        window?: TimeWindowScope,
        status?: PositionFilterStatus
    ): Promise<void> {
        await Promise.all([loadPage(1, window, status), loadClosedSummaries()]);
    }

    async function setPage(nextPage: number): Promise<void> {
        await loadPage(nextPage);
    }

    async function setPageSize(nextSize: number): Promise<void> {
        pageSize.value = Math.min(100, Math.max(1, Math.floor(nextSize)));
        await loadPage(1);
    }

    async function setTimeWindow(newWindow: TimeWindowScope): Promise<void> {
        if (timeWindow.value === newWindow) return;
        await loadPage(1, newWindow, filterStatus.value);
    }

    function setSummaryWindow(newWindow: TimeWindowScope): void {
        if (summaryWindow.value === newWindow) return;
        summaryWindow.value = newWindow;
    }

    function setLedgerWindow(newWindow: TimeWindowScope): void {
        if (ledgerWindow.value === newWindow) return;
        ledgerWindow.value = newWindow;
    }

    async function setFilterStatus(newStatus: PositionFilterStatus): Promise<void> {
        if (filterStatus.value === newStatus) return;
        await loadPage(1, timeWindow.value, newStatus);
    }

    async function resetFilters(): Promise<void> {
        summaryWindow.value = DEFAULT_TIME_WINDOW;
        ledgerWindow.value = DEFAULT_TIME_WINDOW;
        await loadPage(1, DEFAULT_TIME_WINDOW, "ALL");
    }

    function handlePositionClosed(closedPos: OpenPosition): void {
        const isCancelled = closedPos.closeReason === "RESOLVED_CANCELLED";
        const isWin = isClosedPositionWin(closedPos);
        const matchesStatus =
            filterStatus.value === "ALL" ||
            (filterStatus.value === "CANCELLED" && isCancelled) ||
            (filterStatus.value === "WIN" && !isCancelled && isWin) ||
            (filterStatus.value === "LOSS" && !isCancelled && !isWin);

        if (!matchesStatus) return;

        const sinceMs = getTimeWindowSinceMs(timeWindow.value);
        if (sinceMs !== undefined) {
            const timeMs = toMs(closedPos.closedAt) || toMs(closedPos.updatedAt);
            if (timeMs < sinceMs) return;
        }

        if (page.value !== 1) {
            total.value += 1;
            totalPages.value = Math.max(1, Math.ceil(total.value / pageSize.value));
            return;
        }

        const existingIdx = items.value.findIndex((p) => p.id === closedPos.id);
        if (existingIdx !== -1) {
            items.value[existingIdx] = closedPos;
        } else {
            items.value.unshift(closedPos);
            if (items.value.length > pageSize.value) {
                items.value.pop();
            }
            total.value += 1;
            totalPages.value = Math.max(1, Math.ceil(total.value / pageSize.value));
        }
    }

    function handleClosedSummariesUpdated(payload: {
        totals24h: ClosedPositionsTotals;
        totalsToday: ClosedPositionsTotals;
        totalsAll: ClosedPositionsTotals;
    }): void {
        if (payload?.totals24h) totals24h.value = payload.totals24h;
        if (payload?.totalsToday) totalsToday.value = payload.totalsToday;
        if (payload?.totalsAll) totalsAll.value = payload.totalsAll;
        if (filterStatus.value === "ALL") {
            currentTotals.value = getTotalsForWindow(timeWindow.value);
        }
    }

    function handlePositionRedeemed(payload: {
        conditionId?: string;
        positionId?: string;
        txHash?: string;
        position?: OpenPosition;
    }): void {
        for (const item of items.value) {
            if (
                (payload.positionId && item.id === payload.positionId) ||
                (payload.conditionId && item.conditionId === payload.conditionId)
            ) {
                item.settleTxHash = payload.txHash ?? payload.position?.settleTxHash;
            }
        }
    }

    return {
        items,
        total,
        page,
        pageSize,
        totalPages,
        isLoading,
        timeWindow,
        summaryWindow,
        ledgerWindow,
        filterStatus,
        totals24h,
        totalsToday,
        totalsAll,
        currentTotals,
        getTotalsForWindow,
        loadClosedSummaries,
        loadPage,
        loadInitial,
        setPage,
        setPageSize,
        setTimeWindow,
        setSummaryWindow,
        setLedgerWindow,
        setFilterStatus,
        resetFilters,
        handlePositionClosed,
        handleClosedSummariesUpdated,
        handlePositionRedeemed,
    };
});
