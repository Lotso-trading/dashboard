<script setup lang="ts">
import type {
    WebNotification,
    WebNotificationCategory,
    WebNotificationSeverity,
} from "@lotso-trading/shared";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useWebNotifications } from "../composables/use-web-notifications.ts";
import { useNotificationsStore } from "../stores/use-notifications.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import { formatTimestampDateTime } from "../utils/formatters.ts";
import AppBadge, { type BadgeVariant } from "./ui/AppBadge.vue";
import AppIcon, { type IconName } from "./ui/AppIcon.vue";

const notificationsStore = useNotificationsStore();
const toastsStore = useToastsStore();
const webNotifications = useWebNotifications();

const isOpen = ref(false);
const containerRef = ref<HTMLElement | null>(null);

function categoryLabel(category: WebNotificationCategory): string {
    switch (category) {
        case "DAILY_SUMMARY":
            return "Bilan jour";
        case "DAILY_THRESHOLD":
            return "Seuil PnL";
        case "TRADE":
            return "Trade";
        case "POSITION":
            return "Position";
        case "ERROR":
            return "Erreur";
        case "SECURITY":
            return "Sécurité";
    }
}

function severityBadgeVariant(severity: WebNotificationSeverity): BadgeVariant {
    switch (severity) {
        case "success":
            return "success";
        case "warning":
            return "warning";
        case "error":
            return "danger";
        default:
            return "info";
    }
}

function severityIcon(severity: WebNotificationSeverity): IconName {
    switch (severity) {
        case "success":
            return "check-circle";
        case "warning":
            return "alert-triangle";
        case "error":
            return "x-circle";
        default:
            return "info";
    }
}

function severityIconClass(severity: WebNotificationSeverity): string {
    switch (severity) {
        case "success":
            return "text-emerald-500";
        case "warning":
            return "text-amber-500";
        case "error":
            return "text-rose-500";
        default:
            return "text-blue-500";
    }
}

function toggleMenu(): void {
    isOpen.value = !isOpen.value;
    if (isOpen.value) {
        webNotifications.refreshPermission();
        if (notificationsStore.items.length === 0 && !notificationsStore.isLoading) {
            void notificationsStore.fetchNotifications();
        }
    }
}

function closeMenu(): void {
    isOpen.value = false;
}

function openAccountNotificationsSettings(): void {
    closeMenu();
    if (typeof window !== "undefined") {
        window.location.hash = "#account";
    }
}

async function handleItemClick(item: WebNotification): Promise<void> {
    if (item.isRead) return;
    try {
        await notificationsStore.markRead(item.id);
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Impossible de marquer comme lue",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    }
}

async function handleMarkAllRead(): Promise<void> {
    try {
        await notificationsStore.markAllRead();
        toastsStore.pushToast({
            tone: "success",
            title: "Notifications marquées comme lues",
        });
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Échec de mise à jour",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    }
}

async function handleRefresh(): Promise<void> {
    await notificationsStore.fetchNotifications();
}

function handleDocumentPointerDown(event: PointerEvent): void {
    if (!isOpen.value) return;
    const target = event.target as Node | null;
    if (containerRef.value && target && !containerRef.value.contains(target)) {
        closeMenu();
    }
}

function handleDocumentKeydown(event: KeyboardEvent): void {
    if (isOpen.value && event.key === "Escape") {
        closeMenu();
    }
}

onMounted(() => {
    if (typeof document !== "undefined") {
        document.addEventListener("pointerdown", handleDocumentPointerDown);
        document.addEventListener("keydown", handleDocumentKeydown);
    }
});

onBeforeUnmount(() => {
    if (typeof document !== "undefined") {
        document.removeEventListener("pointerdown", handleDocumentPointerDown);
        document.removeEventListener("keydown", handleDocumentKeydown);
    }
});
</script>

<template>
  <div ref="containerRef" class="relative">
    <button
      type="button"
      @click="toggleMenu"
      aria-label="Notifications"
      aria-haspopup="true"
      :aria-expanded="isOpen"
      title="Centre de notifications"
      class="relative p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/60 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
    >
      <AppIcon
        :name="notificationsStore.hasUnread ? 'bell' : 'bell'"
        :size="15"
        :class="notificationsStore.hasUnread ? 'text-rose-500' : 'text-slate-500 dark:text-slate-300'"
      />
      <span
        v-if="notificationsStore.unreadCount > 0"
        class="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white font-mono text-[10px] font-bold leading-none tabular-nums shadow-xs"
      >
        {{ notificationsStore.unreadCount > 99 ? "99+" : notificationsStore.unreadCount }}
      </span>
    </button>

    <div
      v-if="isOpen"
      role="dialog"
      aria-label="Centre de notifications"
      class="absolute right-0 mt-2 w-[min(92vw,390px)] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] shadow-2xl z-50 overflow-hidden"
    >
      <!-- En-tête -->
      <div
        class="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-[#0B0E14]/70"
      >
        <div class="flex items-center gap-2">
          <AppIcon name="bell" :size="15" class="text-rose-500" />
          <span class="text-xs font-bold text-slate-900 dark:text-white">
            Notifications
          </span>
          <AppBadge
            v-if="notificationsStore.unreadCount > 0"
            variant="brand"
            size="xs"
          >
            {{ notificationsStore.unreadCount }} non lue(s)
          </AppBadge>
        </div>

        <div class="flex items-center gap-1">
          <button
            type="button"
            @click="handleRefresh"
            :disabled="notificationsStore.isLoading"
            title="Actualiser les notifications"
            aria-label="Actualiser les notifications"
            class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            <AppIcon
              name="refresh-cw"
              :size="13"
              :class="notificationsStore.isLoading ? 'animate-spin' : ''"
            />
          </button>
          <button
            type="button"
            @click="closeMenu"
            aria-label="Fermer le menu notifications"
            class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <AppIcon name="x" :size="13" />
          </button>
        </div>
      </div>

      <!-- Filtres & Tout marquer lu -->
      <div
        class="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2"
      >
        <div class="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            @click="notificationsStore.setFilterMode('ALL')"
            :class="[
              'px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer',
              notificationsStore.filterMode === 'ALL'
                ? 'bg-white dark:bg-[#121721] text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
            ]"
          >
            Toutes ({{ notificationsStore.items.length }})
          </button>
          <button
            type="button"
            @click="notificationsStore.setFilterMode('UNREAD')"
            :class="[
              'px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer',
              notificationsStore.filterMode === 'UNREAD'
                ? 'bg-white dark:bg-[#121721] text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
            ]"
          >
            Non lues ({{ notificationsStore.unreadCount }})
          </button>
        </div>

        <button
          type="button"
          :disabled="notificationsStore.unreadCount === 0 || notificationsStore.isMutating"
          @click="handleMarkAllRead"
          class="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition cursor-pointer"
        >
          <AppIcon name="check-check" :size="13" />
          <span>Tout marquer lu</span>
        </button>
      </div>

      <!-- Erreur éventuelle -->
      <div
        v-if="notificationsStore.error"
        class="px-4 py-2 bg-rose-500/10 border-b border-rose-500/20 text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-1.5"
      >
        <AppIcon name="alert-triangle" :size="13" class="shrink-0" />
        <span>{{ notificationsStore.error }}</span>
      </div>

      <!-- Liste des notifications -->
      <div class="max-h-[340px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
        <div
          v-if="notificationsStore.isLoading && notificationsStore.items.length === 0"
          class="py-10 px-4 text-center text-xs text-slate-400 inline-flex items-center justify-center gap-2 w-full"
        >
          <AppIcon name="refresh-cw" :size="14" class="animate-spin" />
          <span>Chargement des notifications...</span>
        </div>

        <div
          v-else-if="notificationsStore.visibleItems.length === 0"
          class="py-10 px-4 text-center space-y-2"
        >
          <div class="mx-auto w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
            <AppIcon name="bell-off" :size="16" />
          </div>
          <div class="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {{
              notificationsStore.filterMode === "UNREAD"
                ? "Aucune notification non lue"
                : "Aucune notification enregistrée"
            }}
          </div>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            Les alertes de trades, seuils journaliers et bilans apparaîtront ici en temps réel.
          </p>
        </div>

        <button
          v-for="item in notificationsStore.visibleItems"
          :key="item.id"
          type="button"
          @click="handleItemClick(item)"
          :class="[
            'w-full text-left px-4 py-3 transition flex items-start gap-2.5 cursor-pointer',
            item.isRead
              ? 'bg-transparent hover:bg-slate-50/70 dark:hover:bg-white/[0.02] opacity-80'
              : 'bg-rose-500/[0.04] hover:bg-rose-500/[0.08]',
          ]"
        >
          <AppIcon
            :name="severityIcon(item.severity)"
            :size="15"
            :class="['mt-0.5 shrink-0', severityIconClass(item.severity)]"
          />

          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 flex-wrap">
                <AppBadge :variant="severityBadgeVariant(item.severity)" size="xs" rounded="md">
                  {{ categoryLabel(item.category) }}
                </AppBadge>
                <AppBadge v-if="item.isDryRun" variant="warning" size="xs" rounded="md">
                  SIMU
                </AppBadge>
                <span
                  v-if="item.targetAlias"
                  class="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[120px]"
                >
                  {{ item.targetAlias }}
                </span>
              </div>

              <span
                v-if="!item.isRead"
                class="h-2 w-2 rounded-full bg-rose-500 shrink-0"
                title="Non lue"
              />
            </div>

            <div class="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
              {{ item.title }}
            </div>
            <p class="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed break-words">
              {{ item.body }}
            </p>
            <div class="text-[10px] font-mono text-slate-400 tabular-nums">
              {{ formatTimestampDateTime(item.createdAt) }}
            </div>
          </div>
        </button>
      </div>

      <!-- Pied de menu : lien vers Mon Compte -> Notifications -->
      <div
        class="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0E14]/70 flex items-center justify-between gap-2"
      >
        <span class="text-[10px] text-slate-500 dark:text-slate-400">
          Push navigateur :
          <strong class="font-mono">
            {{
              webNotifications.permission.value === "granted"
                ? "Actif"
                : webNotifications.permission.value === "denied"
                  ? "Bloqué"
                  : webNotifications.permission.value === "default"
                    ? "Non autorisé"
                    : "N/A"
            }}
          </strong>
        </span>

        <button
          type="button"
          @click="openAccountNotificationsSettings"
          class="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          <AppIcon name="settings" :size="12" />
          <span>Préférences & seuils</span>
        </button>
      </div>
    </div>
  </div>
</template>
