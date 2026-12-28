import type {
    AddTargetRawInput,
    SortOrder,
    TargetTrader,
    UpdateTargetInput,
} from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import {
    api,
    type TargetPeriodStatRow,
    type TargetsPeriodStatsResponse,
} from "../api/http-client.ts";
import { DEFAULT_PAGE_SIZE, usePagination } from "../composables/use-pagination.ts";
import { readStoredEnum, readStoredPageSize, usePersistedRef } from "../utils/filter-storage.ts";
import {
    computeMaxAbsPnl,
    computeTargetPerformance,
    computeTargetPeriodPerformance,
    sortTargets,
    stepTargetPeriodKey,
    type TargetPerformanceStats,
    type TargetSortField,
    type TargetsPeriodFilter,
} from "../utils/targets-sort.ts";
import { usePositionsStore } from "./use-positions.store.ts";

export type TargetsViewMode = "CARDS" | "TABLE";

const VIEW_MODES: readonly TargetsViewMode[] = ["CARDS", "TABLE"];
const SORT_FIELDS: readonly TargetSortField[] = ["wl", "winRate", "realizedPnl", "trades"];
const SORT_ORDERS: readonly SortOrder[] = ["asc", "desc"];
const PERIOD_FILTERS: readonly TargetsPeriodFilter[] = ["ALL", "day", "week", "month", "year"];

const STORAGE_KEY_VIEW_MODE = "pm_targets_view_mode";
const STORAGE_KEY_SORT_BY = "pm_targets_sort_by";
const STORAGE_KEY_SORT_ORDER = "pm_targets_sort_order";
const STORAGE_KEY_PAGE_SIZE = "pm_targets_page_size";
const STORAGE_KEY_PERIOD_FILTER = "pm_targets_period_filter";

function resolveBrowserTimezone(): string {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
        return "UTC";
    }
}

export const useTargetsStore = defineStore("targets", () => {
    const positionsStore = usePositionsStore();

    const targets = ref<TargetTrader[]>([]);
    const isLoading = ref(false);
    const isEvaluatingScores = ref(false);
    const evaluatingTargetId = ref<string | null>(null);
    const resettingCircuitBreakerId = ref<string | null>(null);

    // Filtre temporel (Tout / Par jour / Par semaine / Par mois / Par an)
    const periodFilter = usePersistedRef<TargetsPeriodFilter>(
        STORAGE_KEY_PERIOD_FILTER,
        readStoredEnum(STORAGE_KEY_PERIOD_FILTER, PERIOD_FILTERS, "ALL")
    );
    const selectedPeriodKey = ref<string | null>(null);
    const periodStats = ref<TargetsPeriodStatsResponse | null>(null);
    const isPeriodStatsLoading = ref(false);
    const periodStatsError = ref<string | null>(null);
    let periodStatsRequestSeq = 0;

    // Filtres, tri & pagination de l'onglet Cibles & Baleines
    const viewMode = usePersistedRef<TargetsViewMode>(
        STORAGE_KEY_VIEW_MODE,
        readStoredEnum(STORAGE_KEY_VIEW_MODE, VIEW_MODES, "CARDS")
    );
    const sortBy = usePersistedRef<TargetSortField>(
        STORAGE_KEY_SORT_BY,
        readStoredEnum(STORAGE_KEY_SORT_BY, SORT_FIELDS, "realizedPnl")
    );
    const sortOrder = usePersistedRef<SortOrder>(
        STORAGE_KEY_SORT_ORDER,
        readStoredEnum(STORAGE_KEY_SORT_ORDER, SORT_ORDERS, "desc")
    );
    const page = ref(1);
    const pageSize = usePersistedRef<number>(
        STORAGE_KEY_PAGE_SIZE,
        readStoredPageSize(STORAGE_KEY_PAGE_SIZE, DEFAULT_PAGE_SIZE)
    );

    const activePeriodStats = computed<TargetsPeriodStatsResponse | null>(() => {
        if (periodFilter.value === "ALL") return null;
        if (!periodStats.value || periodStats.value.granularity !== periodFilter.value) {
            return null;
        }
        return periodStats.value;
    });

    const periodStatsByAddress = computed(() => {
        const map = new Map<string, TargetPeriodStatRow>();
        const active = activePeriodStats.value;
        if (!active) return map;
        for (const item of active.items) {
            map.set(item.targetAddress.toLowerCase(), item);
        }
        return map;
    });

    const targetsPerformance = computed(() => {
        const map = new Map<string, TargetPerformanceStats>();
        if (periodFilter.value === "ALL") {
            for (const t of targets.value) {
                map.set(t.id, computeTargetPerformance(t, positionsStore.closedPositions));
            }
            return map;
        }
        const byAddr = periodStatsByAddress.value;
        for (const t of targets.value) {
            map.set(t.id, computeTargetPeriodPerformance(byAddr.get(t.address.toLowerCase())));
        }
        return map;
    });

    const maxAbsRealizedPnl = computed(() => computeMaxAbsPnl(targetsPerformance.value));

    const bestTargetForCurrentFilter = computed<{
        target: TargetTrader;
        stats: TargetPerformanceStats;
    } | null>(() => {
        let best: { target: TargetTrader; stats: TargetPerformanceStats } | null = null;
        for (const t of targets.value) {
            const stats = targetsPerformance.value.get(t.id);
            if (!stats || stats.realizedPnl <= 0) continue;
            if (!best || stats.realizedPnl > best.stats.realizedPnl) {
                best = { target: t, stats };
            }
        }
        return best;
    });

    const isAtCurrentPeriod = computed(() => {
        const active = activePeriodStats.value;
        if (!active) return true;
        return active.periodKey >= active.currentPeriodKey;
    });

    const sortedTargets = computed(() => {
        return sortTargets(targets.value, targetsPerformance.value, sortBy.value, sortOrder.value);
    });

    const {
        totalItems,
        totalPages,
        paginatedItems: paginatedTargets,
        setPage,
        setPageSize,
    } = usePagination(sortedTargets, { page, pageSize });

    function setViewMode(mode: TargetsViewMode): void {
        viewMode.value = mode;
    }

    function setSortBy(field: TargetSortField): void {
        sortBy.value = field;
        setPage(1);
    }

    function toggleSort(field: TargetSortField): void {
        if (sortBy.value === field) {
            sortOrder.value = sortOrder.value === "desc" ? "asc" : "desc";
        } else {
            sortBy.value = field;
            sortOrder.value = "desc";
        }
        setPage(1);
    }

    function toggleSortDirection(): void {
        sortOrder.value = sortOrder.value === "desc" ? "asc" : "desc";
        setPage(1);
    }

    function resetFilters(): void {
        viewMode.value = "CARDS";
        sortBy.value = "realizedPnl";
        sortOrder.value = "desc";
        periodFilter.value = "ALL";
        selectedPeriodKey.value = null;
        periodStats.value = null;
        periodStatsError.value = null;
        isPeriodStatsLoading.value = false;
        periodStatsRequestSeq++;
        setPage(1);
    }

    async function fetchPeriodStats(options?: { periodKey?: string | null }): Promise<void> {
        const currentFilter = periodFilter.value;
        if (currentFilter === "ALL") {
            periodStatsRequestSeq++;
            isPeriodStatsLoading.value = false;
            periodStatsError.value = null;
            return;
        }

        const seq = ++periodStatsRequestSeq;
        const requestedKey =
            options && "periodKey" in options
                ? (options.periodKey ?? undefined)
                : (selectedPeriodKey.value ?? undefined);

        isPeriodStatsLoading.value = true;
        periodStatsError.value = null;
        try {
            const res = await api.getTargetsPeriodStats({
                granularity: currentFilter,
                ...(requestedKey ? { periodKey: requestedKey } : {}),
                tz: resolveBrowserTimezone(),
            });
            if (seq !== periodStatsRequestSeq || periodFilter.value !== currentFilter) {
                return;
            }
            periodStats.value = res;
            selectedPeriodKey.value = res.periodKey;
        } catch (err: unknown) {
            if (seq !== periodStatsRequestSeq) return;
            periodStatsError.value =
                err instanceof Error ? err.message : "Impossible de charger les gains par période.";
        } finally {
            if (seq === periodStatsRequestSeq) {
                isPeriodStatsLoading.value = false;
            }
        }
    }

    async function setPeriodFilter(next: TargetsPeriodFilter): Promise<void> {
        if (periodFilter.value === next && (next === "ALL" || activePeriodStats.value)) {
            return;
        }
        periodFilter.value = next;
        selectedPeriodKey.value = null;
        periodStatsError.value = null;
        setPage(1);
        if (next === "ALL") {
            periodStatsRequestSeq++;
            periodStats.value = null;
            isPeriodStatsLoading.value = false;
            return;
        }
        if (periodStats.value?.granularity !== next) {
            periodStats.value = null;
        }
        await fetchPeriodStats({ periodKey: null });
    }

    async function selectPeriodKey(periodKey: string): Promise<void> {
        if (periodFilter.value === "ALL" || !periodKey) return;
        selectedPeriodKey.value = periodKey;
        setPage(1);
        await fetchPeriodStats({ periodKey });
    }

    async function stepPeriod(delta: -1 | 1): Promise<void> {
        const currentFilter = periodFilter.value;
        if (currentFilter === "ALL") return;
        const active = activePeriodStats.value;
        if (!active) return;
        if (delta === 1 && active.periodKey >= active.currentPeriodKey) return;
        const nextKey = stepTargetPeriodKey(active.periodKey, currentFilter, delta);
        if (delta === 1 && nextKey > active.currentPeriodKey) {
            await selectPeriodKey(active.currentPeriodKey);
            return;
        }
        await selectPeriodKey(nextKey);
    }

    async function goToCurrentPeriod(): Promise<void> {
        const active = activePeriodStats.value;
        if (!active) return;
        await selectPeriodKey(active.currentPeriodKey);
    }

    async function fetchTargets(): Promise<void> {
        isLoading.value = true;
        try {
            targets.value = await api.getTargets();
        } catch (err: unknown) {
            console.warn("[TargetsStore] Erreur chargement cibles:", err);
        } finally {
            isLoading.value = false;
        }
    }

    async function addTarget(dto: AddTargetRawInput): Promise<TargetTrader> {
        const created = await api.createTarget(dto);
        targets.value.unshift(created);
        return created;
    }

    async function toggleTarget(id: string, enabled: boolean): Promise<void> {
        const target = targets.value.find((t) => t.id === id);
        if (!target) return;

        target.enabled = enabled;
        try {
            await api.updateTarget(id, { enabled });
        } catch (err: unknown) {
            target.enabled = !enabled; // Rollback
            throw err;
        }
    }

    async function updateTarget(id: string, dto: UpdateTargetInput): Promise<void> {
        const updated = await api.updateTarget(id, dto);
        const index = targets.value.findIndex((t) => t.id === id);
        if (index !== -1) {
            targets.value[index] = updated;
        }
    }

    async function removeTarget(id: string): Promise<void> {
        await api.deleteTarget(id);
        targets.value = targets.value.filter((t) => t.id !== id);
    }

    async function evaluateAllScores(): Promise<TargetTrader[]> {
        isEvaluatingScores.value = true;
        try {
            const updated = await api.evaluateTargetScores();
            for (const item of updated) {
                handleTargetUpdated(item);
            }
            return updated;
        } finally {
            isEvaluatingScores.value = false;
        }
    }

    async function evaluateTargetScore(id: string): Promise<TargetTrader> {
        evaluatingTargetId.value = id;
        try {
            const updated = await api.evaluateTargetScore(id);
            handleTargetUpdated(updated);
            return updated;
        } finally {
            evaluatingTargetId.value = null;
        }
    }

    async function resetTargetCircuitBreaker(id: string): Promise<TargetTrader> {
        resettingCircuitBreakerId.value = id;
        try {
            const updated = await api.resetTargetCircuitBreaker(id);
            handleTargetUpdated(updated);
            return updated;
        } finally {
            resettingCircuitBreakerId.value = null;
        }
    }

    function handleTargetUpdated(updated: TargetTrader): void {
        const index = targets.value.findIndex((t) => t.id === updated.id);
        if (index !== -1) {
            targets.value[index] = updated;
        } else {
            targets.value.unshift(updated);
        }
    }

    function handleTargetCreated(created: TargetTrader): void {
        if (!created?.id) return;
        if (!targets.value.some((t) => t.id === created.id)) {
            targets.value.unshift(created);
        }
    }

    function handleTargetDeleted(id: string): void {
        if (!id) return;
        targets.value = targets.value.filter((t) => t.id !== id);
    }

    function handleTargetsListUpdated(nextTargets: TargetTrader[]): void {
        if (Array.isArray(nextTargets)) {
            targets.value = nextTargets;
        }
    }

    return {
        targets,
        isLoading,
        isEvaluatingScores,
        evaluatingTargetId,
        resettingCircuitBreakerId,
        viewMode,
        sortBy,
        sortOrder,
        periodFilter,
        selectedPeriodKey,
        periodStats,
        activePeriodStats,
        isPeriodStatsLoading,
        periodStatsError,
        isAtCurrentPeriod,
        maxAbsRealizedPnl,
        bestTargetForCurrentFilter,
        page,
        pageSize,
        totalItems,
        totalPages,
        targetsPerformance,
        sortedTargets,
        paginatedTargets,
        setViewMode,
        setSortBy,
        toggleSort,
        toggleSortDirection,
        setPeriodFilter,
        selectPeriodKey,
        stepPeriod,
        goToCurrentPeriod,
        fetchPeriodStats,
        setPage,
        setPageSize,
        resetFilters,
        fetchTargets,
        addTarget,
        toggleTarget,
        updateTarget,
        removeTarget,
        evaluateAllScores,
        evaluateTargetScore,
        resetTargetCircuitBreaker,
        handleTargetUpdated,
        handleTargetCreated,
        handleTargetDeleted,
        handleTargetsListUpdated,
    };
});
