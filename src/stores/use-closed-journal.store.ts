import type { ClosedPositionsTotals, OpenPosition } from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { ref } from "vue";
import { api } from "../api/http-client.ts";
import { DEFAULT_PAGE_SIZE } from "../composables/use-pagination.ts";
import { isClosedPositionWin } from "../utils/closed-outcome.ts";
import { readStoredEnum, readStoredPageSize, usePersistedRef } from "../utils/filter-storage.ts";
import {
    createEmptyClosedTotals,
    type PositionFilterStatus,
} from "./use-last-24h-summary.store.ts";

const POSITION_FILTER_STATUSES: readonly PositionFilterStatus[] = [
    "ALL",
    "WIN",
    "LOSS",
    "CANCELLED",
];
const STORAGE_KEY_STATUS_FILTER = "pm_closed_journal_status_filter";
const STORAGE_KEY_PAGE_SIZE = "pm_closed_journal_page_size";

export const useClosedJournalStore = defineStore("closedJournal", () => {
    const items = ref<OpenPosition[]>([]);
    const total = ref(0);
    const page = ref(1);
    const pageSize = usePersistedRef<number>(
        STORAGE_KEY_PAGE_SIZE,
        readStoredPageSize(STORAGE_KEY_PAGE_SIZE, DEFAULT_PAGE_SIZE)
    );
    const totalPages = ref(1);
    const isLoading = ref(false);
    const filterStatus = usePersistedRef<PositionFilterStatus>(
        STORAGE_KEY_STATUS_FILTER,
        readStoredEnum(STORAGE_KEY_STATUS_FILTER, POSITION_FILTER_STATUSES, "ALL")
    );
    const totals = ref<ClosedPositionsTotals>(createEmptyClosedTotals());
    const unfilteredTotals = ref<ClosedPositionsTotals>(createEmptyClosedTotals());
    const unfilteredCount = ref(0);

    async function loadPage(targetPage = page.value, status?: PositionFilterStatus): Promise<void> {
        if (status !== undefined) {
            filterStatus.value = status;
        }
        isLoading.value = true;
        page.value = Math.max(1, targetPage);

        try {
            const needsUnfilteredSummary =
                filterStatus.value !== "ALL" && unfilteredTotals.value.count === 0;
            const summaryPromise = needsUnfilteredSummary
                ? api.getClosedSummary().catch(() => null)
                : Promise.resolve(null);

            const [res, summary] = await Promise.all([
                api.getClosedPositionsPaginated({
                    page: page.value,
                    limit: pageSize.value,
                    status: filterStatus.value,
                }),
                summaryPromise,
            ]);

            items.value = res.items;
            total.value = res.total;
            page.value = res.page;
            totalPages.value = Math.max(1, res.totalPages);
            totals.value = res.totals || createEmptyClosedTotals();
            if (filterStatus.value === "ALL") {
                unfilteredCount.value = res.total;
                unfilteredTotals.value = totals.value;
            } else if (summary) {
                unfilteredCount.value = summary.count;
                unfilteredTotals.value = summary;
            }
        } catch (err: unknown) {
            console.warn("[ClosedJournalStore] Erreur chargement journal clôturé:", err);
        } finally {
            isLoading.value = false;
        }
    }

    async function loadInitial(status?: PositionFilterStatus): Promise<void> {
        await loadPage(1, status);
    }

    async function setPage(nextPage: number): Promise<void> {
        await loadPage(nextPage);
    }

    async function setPageSize(nextSize: number): Promise<void> {
        pageSize.value = Math.min(100, Math.max(1, Math.floor(nextSize)));
        await loadPage(1);
    }

    async function setFilterStatus(status: PositionFilterStatus): Promise<void> {
        await loadPage(1, status);
    }

    async function resetFilters(): Promise<void> {
        await loadPage(1, "ALL");
    }

    function handlePositionClosed(closedPos: OpenPosition): void {
        const isCancelled = closedPos.closeReason === "RESOLVED_CANCELLED";
        const isWin = isClosedPositionWin(closedPos);
        const matchesFilter =
            filterStatus.value === "ALL" ||
            (filterStatus.value === "CANCELLED" && isCancelled) ||
            (filterStatus.value === "WIN" && !isCancelled && isWin) ||
            (filterStatus.value === "LOSS" && !isCancelled && !isWin);

        if (!matchesFilter) return;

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
        unfilteredCount,
        unfilteredTotals,
        page,
        pageSize,
        totalPages,
        isLoading,
        filterStatus,
        totals,
        loadPage,
        loadInitial,
        setPage,
        setPageSize,
        setFilterStatus,
        resetFilters,
        handlePositionClosed,
        handlePositionRedeemed,
    };
});
