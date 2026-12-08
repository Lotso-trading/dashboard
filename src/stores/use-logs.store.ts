import type {
    SystemLogEntry,
    SystemLogLevel,
    SystemLogSource,
    SystemLogStats24h,
} from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { ref } from "vue";
import { api } from "../api/http-client.ts";

const EMPTY_STATS: SystemLogStats24h = {
    total: 0,
    debugCount: 0,
    infoCount: 0,
    warnCount: 0,
    errorCount: 0,
    criticalCount: 0,
};

const MAX_SEEN_LIVE_IDS = 500;

export const useLogsStore = defineStore("logs", () => {
    const items = ref<SystemLogEntry[]>([]);
    const total = ref(0);
    const page = ref(1);
    const limit = ref(20);
    const totalPages = ref(1);
    const stats24h = ref<SystemLogStats24h>({ ...EMPTY_STATS });

    const level = ref<"" | SystemLogLevel>("");
    const source = ref<"" | SystemLogSource>("");
    const category = ref("");
    const search = ref("");
    const streamPaused = ref(false);

    const isLoading = ref(false);
    const isLoadingStats = ref(false);
    const isPruning = ref(false);
    const error = ref<string | null>(null);

    const seenLiveIds: string[] = [];
    const seenLiveIdSet = new Set<string>();

    function trackSeenId(id: string): boolean {
        if (seenLiveIdSet.has(id) || items.value.some((entry) => entry.id === id)) {
            return false;
        }
        seenLiveIdSet.add(id);
        seenLiveIds.push(id);
        if (seenLiveIds.length > MAX_SEEN_LIVE_IDS) {
            const evicted = seenLiveIds.shift();
            if (evicted) {
                seenLiveIdSet.delete(evicted);
            }
        }
        return true;
    }

    function clearLogs(): void {
        items.value = [];
        total.value = 0;
        page.value = 1;
        totalPages.value = 1;
        stats24h.value = { ...EMPTY_STATS };
        level.value = "";
        source.value = "";
        category.value = "";
        search.value = "";
        streamPaused.value = false;
        error.value = null;
        isLoading.value = false;
        isLoadingStats.value = false;
        isPruning.value = false;
        seenLiveIds.length = 0;
        seenLiveIdSet.clear();
    }

    function matchesCurrentFilters(
        entry: SystemLogEntry,
        options: { isAdmin?: boolean } = {}
    ): boolean {
        if (!options.isAdmin && entry.source === "AUTH") {
            return false;
        }
        if (level.value && entry.level !== level.value) {
            return false;
        }
        if (source.value && entry.source !== source.value) {
            return false;
        }
        const trimmedCategory = category.value.trim();
        if (trimmedCategory && entry.category.toLowerCase() !== trimmedCategory.toLowerCase()) {
            return false;
        }
        const needle = search.value.trim().toLowerCase();
        if (needle) {
            const haystack = [
                entry.message,
                entry.category,
                entry.actorUsername,
                entry.targetAddress,
                entry.conditionId,
                entry.requestId,
            ]
                .filter((val): val is string => typeof val === "string" && val.length > 0)
                .join(" ")
                .toLowerCase();
            if (!haystack.includes(needle)) {
                return false;
            }
        }
        return true;
    }

    function incrementStats24h(entry: SystemLogEntry): void {
        const next: SystemLogStats24h = {
            ...stats24h.value,
            total: stats24h.value.total + 1,
        };
        switch (entry.level) {
            case "DEBUG":
                next.debugCount += 1;
                break;
            case "INFO":
                next.infoCount += 1;
                break;
            case "WARN":
                next.warnCount += 1;
                break;
            case "ERROR":
                next.errorCount += 1;
                break;
            case "CRITICAL":
                next.criticalCount += 1;
                break;
        }
        stats24h.value = next;
    }

    async function fetchLogs(targetPage = page.value): Promise<void> {
        isLoading.value = true;
        error.value = null;
        try {
            const result = await api.getLogs({
                page: Math.max(1, targetPage),
                limit: limit.value,
                ...(level.value ? { level: level.value } : {}),
                ...(source.value ? { source: source.value } : {}),
                ...(category.value.trim() ? { category: category.value.trim() } : {}),
                ...(search.value.trim() ? { search: search.value.trim() } : {}),
            });
            items.value = result.items;
            total.value = result.total;
            page.value = result.page;
            limit.value = result.limit;
            totalPages.value = result.totalPages;
            for (const entry of result.items) {
                trackSeenId(entry.id);
            }
        } catch (err: unknown) {
            error.value =
                err instanceof Error ? err.message : "Impossible de charger les journaux système.";
        } finally {
            isLoading.value = false;
        }
    }

    async function fetchStats(): Promise<void> {
        isLoadingStats.value = true;
        try {
            stats24h.value = await api.getLogsStats();
        } catch (err: unknown) {
            error.value =
                err instanceof Error
                    ? err.message
                    : "Impossible de charger les statistiques 24h des logs.";
        } finally {
            isLoadingStats.value = false;
        }
    }

    async function refreshAll(targetPage = page.value): Promise<void> {
        await Promise.all([fetchLogs(targetPage), fetchStats()]);
    }

    async function setLevelFilter(nextLevel: "" | SystemLogLevel): Promise<void> {
        level.value = nextLevel;
        await fetchLogs(1);
    }

    async function setSourceFilter(nextSource: "" | SystemLogSource): Promise<void> {
        source.value = nextSource;
        await fetchLogs(1);
    }

    async function setCategoryFilter(nextCategory: string): Promise<void> {
        category.value = nextCategory;
        await fetchLogs(1);
    }

    async function setSearch(nextSearch: string): Promise<void> {
        search.value = nextSearch;
        await fetchLogs(1);
    }

    async function setPage(nextPage: number): Promise<void> {
        await fetchLogs(nextPage);
    }

    async function setPageSize(nextLimit: number): Promise<void> {
        limit.value = Math.min(100, Math.max(1, Math.trunc(nextLimit)));
        await fetchLogs(1);
    }

    async function resetFilters(): Promise<void> {
        level.value = "";
        source.value = "";
        category.value = "";
        search.value = "";
        await fetchLogs(1);
    }

    function toggleStreamPaused(): void {
        streamPaused.value = !streamPaused.value;
    }

    function prependLiveLog(entry: SystemLogEntry, options: { isAdmin?: boolean } = {}): boolean {
        if (!entry?.id || streamPaused.value) {
            return false;
        }
        if (!options.isAdmin && entry.source === "AUTH") {
            return false;
        }
        if (!trackSeenId(entry.id)) {
            return false;
        }

        incrementStats24h(entry);

        if (page.value === 1 && matchesCurrentFilters(entry, options)) {
            items.value = [entry, ...items.value].slice(0, limit.value);
            total.value += 1;
            totalPages.value = Math.max(1, Math.ceil(total.value / Math.max(1, limit.value)));
        }

        return true;
    }

    async function pruneLogs(days: number): Promise<number> {
        isPruning.value = true;
        error.value = null;
        try {
            const res = await api.pruneLogs(days);
            await refreshAll(1);
            return res.deletedCount;
        } catch (err: unknown) {
            error.value =
                err instanceof Error ? err.message : "Échec de la purge des journaux système.";
            throw err;
        } finally {
            isPruning.value = false;
        }
    }

    return {
        items,
        total,
        page,
        limit,
        totalPages,
        stats24h,
        level,
        source,
        category,
        search,
        streamPaused,
        isLoading,
        isLoadingStats,
        isPruning,
        error,
        clearLogs,
        fetchLogs,
        fetchStats,
        refreshAll,
        setLevelFilter,
        setSourceFilter,
        setCategoryFilter,
        setSearch,
        setPage,
        setPageSize,
        resetFilters,
        toggleStreamPaused,
        prependLiveLog,
        pruneLogs,
    };
});
