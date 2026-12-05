import type { OpenPosition, SortOrder, SyncRequestResponse } from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { api } from "../api/http-client.ts";
import { DEFAULT_PAGE_SIZE, usePagination } from "../composables/use-pagination.ts";
import { isClosedPositionWin } from "../utils/closed-outcome.ts";
import { readStoredEnum, readStoredPageSize, usePersistedRef } from "../utils/filter-storage.ts";
import {
    type OpenPositionSortField,
    type PositionsViewMode,
    sortOpenPositions,
} from "../utils/positions-sort.ts";

export type { OpenPositionSortField, PositionsViewMode };

const VIEW_MODES: readonly PositionsViewMode[] = ["CARDS", "TABLE"];
const SORT_FIELDS: readonly OpenPositionSortField[] = [
    "expiry",
    "invested",
    "payout",
    "currentValue",
    "openedAt",
];
const SORT_ORDERS: readonly SortOrder[] = ["asc", "desc"];

const STORAGE_KEY_VIEW_MODE = "pm_positions_view_mode";
const STORAGE_KEY_SORT_FIELD = "pm_positions_sort_field";
const STORAGE_KEY_SORT_ORDER = "pm_positions_sort_order";
const STORAGE_KEY_PAGE_SIZE = "pm_positions_page_size";

export const usePositionsStore = defineStore("positions", () => {
    const positions = ref<OpenPosition[]>([]);
    const closedPositions = ref<OpenPosition[]>([]);
    const isLoading = ref(false);
    const isSettling = ref(false);
    const lastRefreshedAt = ref<number | null>(null);
    const lastSyncFeedback = ref<string | null>(null);

    // Filtres, tri & pagination de l'inventaire des positions ouvertes
    const viewMode = usePersistedRef<PositionsViewMode>(
        STORAGE_KEY_VIEW_MODE,
        readStoredEnum(STORAGE_KEY_VIEW_MODE, VIEW_MODES, "CARDS")
    );
    const sortField = usePersistedRef<OpenPositionSortField>(
        STORAGE_KEY_SORT_FIELD,
        readStoredEnum(STORAGE_KEY_SORT_FIELD, SORT_FIELDS, "expiry")
    );
    const sortOrder = usePersistedRef<SortOrder>(
        STORAGE_KEY_SORT_ORDER,
        readStoredEnum(STORAGE_KEY_SORT_ORDER, SORT_ORDERS, "asc")
    );
    const page = ref(1);
    const pageSize = usePersistedRef<number>(
        STORAGE_KEY_PAGE_SIZE,
        readStoredPageSize(STORAGE_KEY_PAGE_SIZE, DEFAULT_PAGE_SIZE)
    );

    const totalUnrealizedPnlUsdc = computed(() => {
        return positions.value.reduce((acc, pos) => acc + (pos.unrealizedPnlUsdc || 0), 0);
    });

    const totalPositionsValueUsdc = computed(() => {
        return positions.value.reduce((acc, pos) => acc + (pos.currentMarketValueUsdc || 0), 0);
    });

    const totalInvestedUsdc = computed(() => {
        return positions.value.reduce((acc, pos) => acc + (pos.totalInvestedUsdc || 0), 0);
    });

    const totalPayoutPotentialUsdc = computed(() => {
        return positions.value.reduce((acc, pos) => acc + (pos.totalShares || 0), 0);
    });

    const totalRealizedPnlUsdc = computed(() => {
        return closedPositions.value.reduce((acc, pos) => acc + (pos.realizedPnlUsdc || 0), 0);
    });

    const totalSettledPayoutUsdc = computed(() => {
        return closedPositions.value.reduce((acc, pos) => acc + (pos.settledPayoutUsdc || 0), 0);
    });

    const totalInvestedClosedUsdc = computed(() => {
        return closedPositions.value.reduce((acc, pos) => acc + (pos.totalInvestedUsdc || 0), 0);
    });

    const winsCount = computed(() => {
        return closedPositions.value.filter((p) => isClosedPositionWin(p)).length;
    });

    const lossesCount = computed(() => {
        return closedPositions.value.filter((p) => !isClosedPositionWin(p)).length;
    });

    const winRatePercent = computed(() => {
        if (closedPositions.value.length === 0) return 0;
        return (winsCount.value / closedPositions.value.length) * 100;
    });

    const roiClosedPercent = computed(() => {
        if (totalInvestedClosedUsdc.value === 0) return 0;
        return (
            ((totalSettledPayoutUsdc.value - totalInvestedClosedUsdc.value) /
                totalInvestedClosedUsdc.value) *
            100
        );
    });

    const openPositionsSortedByExpiry = computed(() => {
        return sortOpenPositions(positions.value, "expiry", "asc");
    });

    const sortedPositions = computed(() => {
        return sortOpenPositions(positions.value, sortField.value, sortOrder.value);
    });

    const {
        totalItems,
        totalPages,
        paginatedItems: paginatedPositions,
        setPage,
        setPageSize,
    } = usePagination(sortedPositions, { page, pageSize });

    function setViewMode(mode: PositionsViewMode): void {
        viewMode.value = mode;
    }

    function setSortField(field: OpenPositionSortField): void {
        sortField.value = field;
        setPage(1);
    }

    function toggleSort(field: OpenPositionSortField): void {
        if (sortField.value === field) {
            sortOrder.value = sortOrder.value === "asc" ? "desc" : "asc";
        } else {
            sortField.value = field;
            sortOrder.value = field === "expiry" ? "asc" : "desc";
        }
        setPage(1);
    }

    function toggleSortOrder(): void {
        sortOrder.value = sortOrder.value === "asc" ? "desc" : "asc";
        setPage(1);
    }

    function resetFilters(): void {
        viewMode.value = "CARDS";
        sortField.value = "expiry";
        sortOrder.value = "asc";
        setPage(1);
    }

    async function fetchPositions(): Promise<void> {
        isLoading.value = true;
        try {
            positions.value = await api.getPositions();
            lastRefreshedAt.value = Date.now();
        } catch (err: unknown) {
            console.warn("[PositionsStore] Erreur chargement positions ouvertes:", err);
        } finally {
            isLoading.value = false;
        }
    }

    async function fetchClosedPositions(): Promise<void> {
        try {
            closedPositions.value = await api.getClosedPositions();
        } catch (err: unknown) {
            console.warn("[PositionsStore] Erreur chargement positions fermées:", err);
        }
    }

    async function requestBotSyncAndRefresh(): Promise<SyncRequestResponse> {
        if (isSettling.value) {
            return {
                requested: false,
                botOnline: false,
                message: "Actualisation déjà en cours.",
                requestedAt: Date.now(),
            };
        }

        isSettling.value = true;
        try {
            const res = await api.requestPositionSync();
            lastSyncFeedback.value = res.message;
            await Promise.all([fetchPositions(), fetchClosedPositions()]);
            lastRefreshedAt.value = Date.now();
            return res;
        } catch (err: unknown) {
            console.warn("[PositionsStore] Erreur lors de la demande de synchronisation:", err);
            const fallback: SyncRequestResponse = {
                requested: false,
                botOnline: false,
                message: "Impossible de contacter l'API pour actualiser.",
                requestedAt: Date.now(),
            };
            lastSyncFeedback.value = fallback.message;
            return fallback;
        } finally {
            isSettling.value = false;
        }
    }

    function handlePositionUpdated(updated: OpenPosition): void {
        if (updated.status === "CLOSED" || updated.totalShares <= 0) {
            handlePositionClosed(updated.conditionId, updated, updated.id);
            return;
        }

        const index = positions.value.findIndex(
            (p) =>
                p.id === updated.id ||
                (p.conditionId === updated.conditionId && p.assetAddress === updated.assetAddress)
        );
        if (index !== -1) {
            positions.value[index] = updated;
        } else {
            positions.value.unshift(updated);
        }
        lastRefreshedAt.value = Date.now();
    }

    function handlePositionClosed(
        conditionId: string,
        closedPos?: OpenPosition,
        positionId?: string
    ): void {
        const targetPosId = positionId || closedPos?.id;
        positions.value = targetPosId
            ? positions.value.filter((p) => p.id !== targetPosId)
            : positions.value.filter((p) => p.conditionId !== conditionId);
        if (closedPos) {
            const existingIdx = closedPositions.value.findIndex((p) =>
                targetPosId ? p.id === targetPosId : p.conditionId === conditionId
            );
            if (existingIdx !== -1) {
                closedPositions.value[existingIdx] = closedPos;
            } else {
                closedPositions.value.unshift(closedPos);
            }
        } else {
            fetchClosedPositions();
        }
        lastRefreshedAt.value = Date.now();
    }

    function handleClosedPositionsUpdated(nextClosed: OpenPosition[]): void {
        if (Array.isArray(nextClosed)) {
            closedPositions.value = nextClosed;
        }
    }

    function handlePositionRedeemed(payload: {
        conditionId?: string;
        positionId?: string;
        txHash?: string;
        position?: OpenPosition;
    }): void {
        if (payload.position) {
            const idx = closedPositions.value.findIndex((p) => p.id === payload.position?.id);
            if (idx !== -1) {
                closedPositions.value[idx] = payload.position;
            }
            return;
        }
        if (payload.txHash) {
            for (const pos of closedPositions.value) {
                if (
                    (payload.positionId && pos.id === payload.positionId) ||
                    (payload.conditionId && pos.conditionId === payload.conditionId)
                ) {
                    pos.settleTxHash = payload.txHash;
                }
            }
        }
    }

    function clearOpenPositions(): void {
        positions.value = [];
        lastRefreshedAt.value = Date.now();
    }

    return {
        positions,
        closedPositions,
        isLoading,
        isSettling,
        lastRefreshedAt,
        lastSyncFeedback,
        viewMode,
        sortField,
        sortOrder,
        page,
        pageSize,
        totalItems,
        totalPages,
        sortedPositions,
        paginatedPositions,
        totalUnrealizedPnlUsdc,
        totalPositionsValueUsdc,
        totalInvestedUsdc,
        totalPayoutPotentialUsdc,
        totalRealizedPnlUsdc,
        totalSettledPayoutUsdc,
        totalInvestedClosedUsdc,
        winsCount,
        lossesCount,
        winRatePercent,
        roiClosedPercent,
        openPositionsSortedByExpiry,
        setViewMode,
        setSortField,
        toggleSort,
        toggleSortOrder,
        setPage,
        setPageSize,
        resetFilters,
        fetchPositions,
        fetchClosedPositions,
        requestBotSyncAndRefresh,
        handlePositionUpdated,
        handlePositionClosed,
        handleClosedPositionsUpdated,
        handlePositionRedeemed,
        clearOpenPositions,
    };
});
