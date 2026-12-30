<script setup lang="ts">
import type { SystemLogEntry, SystemLogLevel, SystemLogSource } from "@lotso-trading/shared";
import { computed, onMounted, ref } from "vue";
import BotTelemetryCard from "../components/BotTelemetryCard.vue";
import ActionLockWrapper from "../components/ui/ActionLockWrapper.vue";
import AppBadge, { type BadgeVariant } from "../components/ui/AppBadge.vue";
import AppConfirmModal from "../components/ui/AppConfirmModal.vue";
import AppEmptyState from "../components/ui/AppEmptyState.vue";
import AppIcon from "../components/ui/AppIcon.vue";
import AppPageHeader from "../components/ui/AppPageHeader.vue";
import AppPagination from "../components/ui/AppPagination.vue";
import { usePermissions } from "../composables/use-permissions.ts";
import { useLogsStore } from "../stores/use-logs.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import { copyTextToClipboard } from "../utils/clipboard.ts";
import { formatTimestampDateTime, formatTimestampTime } from "../utils/formatters.ts";

const logsStore = useLogsStore();
const toastsStore = useToastsStore();
const permissions = usePermissions();
const { canAdmin } = permissions;

const searchInput = ref(logsStore.search);
const categoryInput = ref(logsStore.category);
const expandedLogId = ref<string | null>(null);
const pruneModalOpen = ref(false);
const pruneDays = ref(30);

const LEVEL_OPTIONS: ReadonlyArray<{ value: "" | SystemLogLevel; label: string }> = [
    { value: "", label: "Tous les niveaux" },
    { value: "CRITICAL", label: "CRITICAL" },
    { value: "ERROR", label: "ERROR" },
    { value: "WARN", label: "WARN" },
    { value: "INFO", label: "INFO" },
    { value: "DEBUG", label: "DEBUG" },
];

const sourceOptions = computed<ReadonlyArray<{ value: "" | SystemLogSource; label: string }>>(
    () => {
        const base: Array<{ value: "" | SystemLogSource; label: string }> = [
            { value: "", label: "Toutes les sources" },
            { value: "TRADING", label: "TRADING" },
            { value: "BOT", label: "BOT" },
            { value: "API", label: "API" },
            { value: "SYSTEM", label: "SYSTEM" },
        ];
        if (canAdmin.value) {
            base.push({ value: "AUTH", label: "AUTH (Audit)" });
        }
        return base;
    }
);

const kpiCards = computed(() => [
    {
        level: "CRITICAL" as SystemLogLevel,
        label: "Critiques (24h)",
        count: logsStore.stats24h.criticalCount,
        accentClass: "border-rose-600/40 bg-rose-600/10 text-rose-700 dark:text-rose-300",
        countClass: "text-rose-600 dark:text-rose-400",
    },
    {
        level: "ERROR" as SystemLogLevel,
        label: "Erreurs (24h)",
        count: logsStore.stats24h.errorCount,
        accentClass: "border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-300",
        countClass: "text-rose-600 dark:text-rose-400",
    },
    {
        level: "WARN" as SystemLogLevel,
        label: "Avertissements (24h)",
        count: logsStore.stats24h.warnCount,
        accentClass: "border-amber-500/30 bg-amber-500/5 text-amber-800 dark:text-amber-300",
        countClass: "text-amber-600 dark:text-amber-400",
    },
    {
        level: "INFO" as SystemLogLevel,
        label: "Infos (24h)",
        count: logsStore.stats24h.infoCount,
        accentClass: "border-blue-500/30 bg-blue-500/5 text-blue-800 dark:text-blue-300",
        countClass: "text-blue-600 dark:text-blue-400",
    },
]);

function levelBadgeVariant(level: SystemLogLevel): BadgeVariant {
    switch (level) {
        case "CRITICAL":
        case "ERROR":
            return "danger";
        case "WARN":
            return "warning";
        case "INFO":
            return "info";
        default:
            return "neutral";
    }
}

function sourceBadgeVariant(source: SystemLogSource): BadgeVariant {
    switch (source) {
        case "AUTH":
            return "brand";
        case "TRADING":
            return "success";
        case "BOT":
            return "indigo";
        case "API":
            return "info";
        default:
            return "neutral";
    }
}

function toggleExpand(id: string): void {
    expandedLogId.value = expandedLogId.value === id ? null : id;
}

async function handleKpiToggle(level: SystemLogLevel): Promise<void> {
    const next = logsStore.level === level ? "" : level;
    await logsStore.setLevelFilter(next);
}

async function handleLevelChange(event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement | null;
    if (!select) return;
    await logsStore.setLevelFilter(select.value as "" | SystemLogLevel);
}

async function handleSourceChange(event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement | null;
    if (!select) return;
    await logsStore.setSourceFilter(select.value as "" | SystemLogSource);
}

async function handleApplyFilters(): Promise<void> {
    logsStore.category = categoryInput.value.trim();
    logsStore.search = searchInput.value.trim();
    await logsStore.fetchLogs(1);
}

async function handleResetFilters(): Promise<void> {
    searchInput.value = "";
    categoryInput.value = "";
    await logsStore.resetFilters();
}

async function handleRefresh(): Promise<void> {
    await logsStore.refreshAll();
}

function formatEntryContextJson(entry: SystemLogEntry): string {
    return JSON.stringify(
        {
            id: entry.id,
            level: entry.level,
            source: entry.source,
            category: entry.category,
            message: entry.message,
            ...(entry.actorUsername ? { actorUsername: entry.actorUsername } : {}),
            ...(entry.targetAddress ? { targetAddress: entry.targetAddress } : {}),
            ...(entry.conditionId ? { conditionId: entry.conditionId } : {}),
            ...(entry.requestId ? { requestId: entry.requestId } : {}),
            ...(entry.details ? { details: entry.details } : {}),
            createdAt: entry.createdAt,
        },
        null,
        2
    );
}

async function handleCopyLogJson(entry: SystemLogEntry): Promise<void> {
    const ok = await copyTextToClipboard(formatEntryContextJson(entry));
    toastsStore.pushToast({
        tone: ok ? "success" : "warning",
        title: ok ? "Entrée copiée (JSON)" : "Copie manuelle requise",
    });
}

function openPruneModal(): void {
    if (!permissions.requireAdmin("purger les journaux système")) return;
    pruneDays.value = 30;
    pruneModalOpen.value = true;
}

function cancelPruneModal(): void {
    if (logsStore.isPruning) return;
    pruneModalOpen.value = false;
}

async function confirmPruneLogs(): Promise<void> {
    const safeDays = Math.min(365, Math.max(1, Math.trunc(Number(pruneDays.value) || 30)));
    try {
        const deletedCount = await logsStore.pruneLogs(safeDays);
        pruneModalOpen.value = false;
        toastsStore.pushToast({
            tone: "success",
            title: "Purge des journaux effectuée",
            message: `${deletedCount} entrée(s) antérieure(s) à ${safeDays} jour(s) supprimée(s).`,
        });
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Échec de la purge",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    }
}

onMounted(() => {
    void logsStore.refreshAll(1);
});
</script>

<template>
  <div class="space-y-4 sm:space-y-6">
    <AppPageHeader
      title="Journaux & Erreurs Système"
      subtitle="Audit temps réel des exécutions API, moteur bot, erreurs trading et événements de sécurité."
      icon="terminal"
    >
      <template #badges>
        <AppBadge
          :variant="logsStore.streamPaused ? 'warning' : 'success'"
          size="sm"
          :dot="true"
          :pulse="!logsStore.streamPaused"
        >
          {{ logsStore.streamPaused ? "Flux en pause" : "Flux temps réel" }}
        </AppBadge>
        <AppBadge variant="neutral" size="sm">
          {{ logsStore.stats24h.total }} logs / 24h
        </AppBadge>
      </template>

      <template #actions>
        <button
          type="button"
          @click="logsStore.toggleStreamPaused()"
          :class="[
            'px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition',
            logsStore.streamPaused
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20',
          ]"
        >
          <AppIcon name="clock" :size="13" />
          <span>{{ logsStore.streamPaused ? "Reprendre le flux" : "Mettre en pause" }}</span>
        </button>

        <button
          type="button"
          :disabled="logsStore.isLoading || logsStore.isLoadingStats"
          @click="handleRefresh"
          class="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
        >
          <AppIcon
            name="refresh-cw"
            :size="13"
            :class="logsStore.isLoading || logsStore.isLoadingStats ? 'animate-spin' : ''"
          />
          <span>Actualiser</span>
        </button>

        <ActionLockWrapper
          :locked="!canAdmin"
          :require-admin="true"
          action-label="purger les journaux système"
          badge-position="corner"
        >
          <button
            type="button"
            :disabled="!canAdmin || logsStore.isPruning"
            @click="openPruneModal"
            class="px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <AppIcon :name="canAdmin ? 'trash' : 'lock'" :size="13" />
            <span>Purger les logs</span>
          </button>
        </ActionLockWrapper>
      </template>
    </AppPageHeader>

    <!-- Télémétrie Latence Bot -->
    <BotTelemetryCard />

    <!-- KPIs 24h -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <button
        v-for="kpi in kpiCards"
        :key="kpi.level"
        type="button"
        @click="handleKpiToggle(kpi.level)"
        :class="[
          'text-left rounded-2xl border p-4 transition cursor-pointer shadow-xs',
          logsStore.level === kpi.level
            ? `${kpi.accentClass} ring-2 ring-rose-500/40`
            : 'bg-white dark:bg-[#121721] border-slate-200/90 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700',
        ]"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {{ kpi.label }}
          </span>
          <AppBadge :variant="levelBadgeVariant(kpi.level)" size="xs" rounded="md">
            {{ kpi.level }}
          </AppBadge>
        </div>
        <div :class="['text-2xl font-mono font-black tabular-nums mt-2', kpi.countClass]">
          {{ kpi.count }}
        </div>
      </button>
    </div>

    <!-- Barre de filtres + Tableau -->
    <div
      class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl overflow-hidden shadow-xs"
    >
      <form
        @submit.prevent="handleApplyFilters"
        class="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2.5 bg-slate-50/60 dark:bg-[#0B0E14]/50"
      >
        <select
          :value="logsStore.level"
          @change="handleLevelChange"
          aria-label="Filtrer par niveau de log"
          class="bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
        >
          <option v-for="opt in LEVEL_OPTIONS" :key="opt.value || 'ALL'" :value="opt.value">
            {{ opt.label }}
          </option>
        </select>

        <select
          :value="logsStore.source"
          @change="handleSourceChange"
          aria-label="Filtrer par source de log"
          class="bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
        >
          <option v-for="opt in sourceOptions" :key="opt.value || 'ALL'" :value="opt.value">
            {{ opt.label }}
          </option>
        </select>

        <input
          v-model="categoryInput"
          type="text"
          maxlength="100"
          placeholder="Catégorie (ex: TRADE_REJECTED)"
          aria-label="Filtrer par catégorie de log"
          class="w-full sm:w-48 bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400"
        />

        <div class="relative flex-1 min-w-[200px]">
          <AppIcon
            name="search"
            :size="13"
            class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            v-model="searchInput"
            type="text"
            maxlength="120"
            placeholder="Rechercher message, utilisateur, adresse, conditionId..."
            aria-label="Rechercher dans les logs"
            class="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121721] text-slate-900 dark:text-white placeholder:text-slate-400"
          />
        </div>

        <button
          type="submit"
          class="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <AppIcon name="filter" :size="13" />
          <span>Filtrer</span>
        </button>

        <button
          type="button"
          @click="handleResetFilters"
          class="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer transition"
        >
          Réinitialiser
        </button>
      </form>

      <div
        v-if="logsStore.error"
        role="alert"
        class="mx-4 mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
      >
        <AppIcon name="alert-triangle" :size="14" class="text-rose-500 shrink-0" />
        <span>{{ logsStore.error }}</span>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr
              class="border-b border-slate-200 dark:border-slate-800/60 bg-slate-50/70 dark:bg-[#0B0E14]/50 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[11px]"
            >
              <th class="py-3 px-4 whitespace-nowrap">Heure</th>
              <th class="py-3 px-3 whitespace-nowrap">Niveau</th>
              <th class="py-3 px-3 whitespace-nowrap">Source</th>
              <th class="py-3 px-3 whitespace-nowrap">Catégorie</th>
              <th class="py-3 px-4">Message</th>
              <th class="py-3 px-3 whitespace-nowrap">Contexte</th>
              <th class="py-3 px-4 text-right whitespace-nowrap">Détails</th>
            </tr>
          </thead>

          <tbody class="divide-y divide-slate-100 dark:divide-slate-800/40 text-slate-700 dark:text-slate-200">
            <template v-for="entry in logsStore.items" :key="entry.id">
              <tr
                @click="toggleExpand(entry.id)"
                :class="[
                  'hover:bg-slate-50/80 dark:hover:bg-slate-800/20 transition cursor-pointer',
                  expandedLogId === entry.id ? 'bg-slate-50/90 dark:bg-slate-800/30' : '',
                ]"
              >
                <td
                  class="py-2.5 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums"
                  :title="formatTimestampDateTime(entry.createdAt)"
                >
                  {{ formatTimestampTime(entry.createdAt, true) }}
                </td>
                <td class="py-2.5 px-3 whitespace-nowrap">
                  <AppBadge :variant="levelBadgeVariant(entry.level)" size="xs" rounded="md">
                    {{ entry.level }}
                  </AppBadge>
                </td>
                <td class="py-2.5 px-3 whitespace-nowrap">
                  <AppBadge :variant="sourceBadgeVariant(entry.source)" size="xs" rounded="md">
                    {{ entry.source }}
                  </AppBadge>
                </td>
                <td class="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  {{ entry.category }}
                </td>
                <td class="py-2.5 px-4 max-w-[420px]">
                  <div class="truncate font-medium text-slate-900 dark:text-white" :title="entry.message">
                    {{ entry.message }}
                  </div>
                </td>
                <td class="py-2.5 px-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                  <span v-if="entry.actorUsername">@{{ entry.actorUsername }}</span>
                  <span v-else-if="entry.targetAddress">{{ entry.targetAddress.slice(0, 8) }}...</span>
                  <span v-else>—</span>
                </td>
                <td class="py-2.5 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    @click.stop="toggleExpand(entry.id)"
                    :aria-expanded="expandedLogId === entry.id"
                    class="px-2 py-1 rounded-lg text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <AppIcon name="eye" :size="12" />
                    <span>{{ expandedLogId === entry.id ? "Masquer" : "Inspecter" }}</span>
                  </button>
                </td>
              </tr>

              <!-- Ligne d'inspection détaillée -->
              <tr v-if="expandedLogId === entry.id" class="bg-slate-50/90 dark:bg-[#0B0E14]">
                <td colspan="7" class="p-4 space-y-3 border-t border-slate-200/70 dark:border-slate-800">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <span>Date : {{ formatTimestampDateTime(entry.createdAt) }}</span>
                      <span v-if="entry.requestId">• Req : {{ entry.requestId }}</span>
                      <span v-if="entry.targetAddress">• Cible : {{ entry.targetAddress }}</span>
                      <span v-if="entry.conditionId">• Marché : {{ entry.conditionId }}</span>
                    </div>

                    <button
                      type="button"
                      @click.stop="handleCopyLogJson(entry)"
                      class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121721] hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <AppIcon name="copy" :size="12" />
                      <span>Copier JSON</span>
                    </button>
                  </div>

                  <div class="p-3 rounded-xl bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                    {{ entry.message }}
                  </div>

                  <div v-if="entry.details" class="space-y-1">
                    <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Détails JSON
                    </div>
                    <pre
                      class="p-3 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-60"
                    >{{ JSON.stringify(entry.details, null, 2) }}</pre>
                  </div>

                  <div v-if="entry.stack" class="space-y-1">
                    <div class="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                      Stack Trace
                    </div>
                    <pre
                      class="p-3 rounded-xl bg-rose-950/80 text-rose-100 border border-rose-500/30 text-[11px] font-mono overflow-x-auto max-h-60"
                    >{{ entry.stack }}</pre>
                  </div>
                </td>
              </tr>
            </template>

            <tr v-if="!logsStore.isLoading && logsStore.items.length === 0">
              <td colspan="7">
                <AppEmptyState
                  icon="terminal"
                  title="Aucun journal correspondant"
                  description="Modifiez vos filtres ou attendez les prochains événements du bot et de l'API."
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <AppPagination
        v-if="logsStore.total > 0"
        :page="logsStore.page"
        :page-size="logsStore.limit"
        :total-items="logsStore.total"
        :total-pages="logsStore.totalPages"
        item-label="journaux"
        @update:page="(p) => logsStore.setPage(p)"
        @update:page-size="(s) => logsStore.setPageSize(s)"
      />
    </div>

    <!-- Modale Purge Logs (ADMIN uniquement) -->
    <AppConfirmModal
      :open="pruneModalOpen"
      title="Purger les anciens journaux"
      subtitle="Action réservée aux administrateurs"
      message="Supprime définitivement les entrées de log antérieures à la fenêtre de rétention choisie."
      confirm-label="Purger les logs"
      tone="danger"
      icon="trash"
      :loading="logsStore.isPruning"
      @cancel="cancelPruneModal"
      @close="cancelPruneModal"
      @confirm="confirmPruneLogs"
    >
      <div class="space-y-2.5">
        <label
          for="logs-prune-days"
          class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          Conserver les derniers jours (1 à 365) :
        </label>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="preset in [7, 14, 30, 90]"
            :key="preset"
            type="button"
            @click="pruneDays = preset"
            :class="[
              'px-2.5 py-1 rounded-lg border text-xs font-mono cursor-pointer transition',
              pruneDays === preset
                ? 'bg-rose-500/15 border-rose-500 text-rose-700 dark:text-rose-300 font-bold'
                : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300',
            ]"
          >
            {{ preset }} j
          </button>
        </div>
        <input
          id="logs-prune-days"
          v-model.number="pruneDays"
          type="number"
          min="1"
          max="365"
          step="1"
          class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
        />
      </div>
    </AppConfirmModal>
  </div>
</template>
