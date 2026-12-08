import type { WebNotification, WebNotificationsQueryInput } from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { api } from "../api/http-client.ts";
import { useAuthStore } from "./use-auth.store.ts";

export type NotificationBellFilter = "ALL" | "UNREAD";

const MAX_IN_MEMORY_NOTIFICATIONS = 100;

export const useNotificationsStore = defineStore("notifications", () => {
    const authStore = useAuthStore();

    const items = ref<WebNotification[]>([]);
    const total = ref(0);
    const unreadCount = ref(0);
    const page = ref(1);
    const limit = ref(20);
    const totalPages = ref(1);
    const filterMode = ref<NotificationBellFilter>("ALL");
    const isLoading = ref(false);
    const isMutating = ref(false);
    const error = ref<string | null>(null);

    const seenDedupKeys = new Set<string>();

    const hasUnread = computed(() => unreadCount.value > 0);
    const visibleItems = computed<WebNotification[]>(() =>
        filterMode.value === "UNREAD" ? items.value.filter((item) => !item.isRead) : items.value
    );

    function syncSeenDedupKeys(): void {
        seenDedupKeys.clear();
        for (const item of items.value) {
            if (item.dedupKey) {
                seenDedupKeys.add(item.dedupKey);
            }
        }
    }

    function clearNotifications(): void {
        items.value = [];
        total.value = 0;
        unreadCount.value = 0;
        page.value = 1;
        totalPages.value = 1;
        error.value = null;
        isLoading.value = false;
        isMutating.value = false;
        seenDedupKeys.clear();
    }

    function setFilterMode(mode: NotificationBellFilter): void {
        filterMode.value = mode;
    }

    async function fetchNotifications(
        params: Partial<WebNotificationsQueryInput> = {}
    ): Promise<void> {
        if (!authStore.isAuthenticated) {
            clearNotifications();
            return;
        }

        isLoading.value = true;
        error.value = null;
        try {
            const response = await api.getNotifications({
                page: params.page ?? 1,
                limit: params.limit ?? limit.value,
                ...(params.category ? { category: params.category } : {}),
                ...(params.severity ? { severity: params.severity } : {}),
                ...(params.unreadOnly !== undefined ? { unreadOnly: params.unreadOnly } : {}),
            });
            items.value = response.items;
            total.value = response.total;
            unreadCount.value = response.unreadCount;
            page.value = response.page;
            limit.value = response.limit;
            totalPages.value = response.totalPages;
            syncSeenDedupKeys();
        } catch (err: unknown) {
            error.value =
                err instanceof Error ? err.message : "Impossible de charger les notifications.";
        } finally {
            isLoading.value = false;
        }
    }

    function prependLiveNotification(notification: WebNotification): boolean {
        if (!notification?.id) {
            return false;
        }
        const alreadyById = items.value.some((item) => item.id === notification.id);
        if (alreadyById) {
            return false;
        }
        if (
            notification.dedupKey &&
            (seenDedupKeys.has(notification.dedupKey) ||
                items.value.some((item) => item.dedupKey === notification.dedupKey))
        ) {
            return false;
        }

        const normalized: WebNotification = {
            ...notification,
            isRead: Boolean(notification.isRead),
        };

        items.value = [normalized, ...items.value].slice(0, MAX_IN_MEMORY_NOTIFICATIONS);
        if (normalized.dedupKey) {
            seenDedupKeys.add(normalized.dedupKey);
        }
        total.value += 1;
        if (!normalized.isRead) {
            unreadCount.value += 1;
        }
        return true;
    }

    async function markRead(id: string): Promise<void> {
        if (!authStore.isAuthenticated || !id) {
            return;
        }
        const existingIndex = items.value.findIndex((item) => item.id === id);
        const existing = existingIndex !== -1 ? items.value[existingIndex] : undefined;
        const wasUnread = Boolean(existing && !existing.isRead);

        if (existing && wasUnread) {
            items.value[existingIndex] = { ...existing, isRead: true };
            unreadCount.value = Math.max(0, unreadCount.value - 1);
        }

        isMutating.value = true;
        error.value = null;
        try {
            const updated = await api.markNotificationRead(id);
            const idx = items.value.findIndex((item) => item.id === id);
            if (idx !== -1) {
                items.value[idx] = updated;
            }
        } catch (err: unknown) {
            if (existing && wasUnread) {
                const rollbackIdx = items.value.findIndex((item) => item.id === id);
                if (rollbackIdx !== -1) {
                    items.value[rollbackIdx] = existing;
                }
                unreadCount.value += 1;
            }
            error.value =
                err instanceof Error
                    ? err.message
                    : "Impossible de marquer la notification comme lue.";
            throw err;
        } finally {
            isMutating.value = false;
        }
    }

    async function markAllRead(): Promise<void> {
        if (!authStore.isAuthenticated || unreadCount.value === 0) {
            return;
        }
        isMutating.value = true;
        error.value = null;
        try {
            await api.markAllNotificationsRead();
            items.value = items.value.map((item) =>
                item.isRead ? item : { ...item, isRead: true }
            );
            unreadCount.value = 0;
        } catch (err: unknown) {
            error.value =
                err instanceof Error
                    ? err.message
                    : "Impossible de marquer toutes les notifications comme lues.";
            throw err;
        } finally {
            isMutating.value = false;
        }
    }

    return {
        items,
        total,
        unreadCount,
        page,
        limit,
        totalPages,
        filterMode,
        hasUnread,
        visibleItems,
        isLoading,
        isMutating,
        error,
        clearNotifications,
        setFilterMode,
        fetchNotifications,
        prependLiveNotification,
        markRead,
        markAllRead,
    };
});
