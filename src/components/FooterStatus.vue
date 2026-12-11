<script setup lang="ts">
import { formatDisplayVersion } from "@lotso-trading/shared";
import { computed, ref } from "vue";
import { wsClient } from "../api/websocket-client.ts";
import { usePermissions } from "../composables/use-permissions.ts";
import { useConfigStore } from "../stores/use-config.store.ts";
import { useSystemStore } from "../stores/use-system.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import ActionLockWrapper from "./ui/ActionLockWrapper.vue";
import AppBadge, { type BadgeVariant } from "./ui/AppBadge.vue";
import AppContainer from "./ui/AppContainer.vue";
import AppIcon from "./ui/AppIcon.vue";

const configStore = useConfigStore();
const systemStore = useSystemStore();
const toastsStore = useToastsStore();
const permissions = usePermissions();
const { canOperate } = permissions;

const isTogglingBot = ref(false);

const isApiOnline = computed(() => wsClient.isConnected.value);
const isBotOnline = computed(
    () => Boolean(configStore.config?.isBotOnline) || Boolean(systemStore.versions.botOnline)
);
const isBotRunning = computed(() => Boolean(configStore.config?.isBotRunning));
const isDryRun = computed(() => Boolean(configStore.config?.dryRun));

const apiVersionLabel = computed(() => formatDisplayVersion(systemStore.versions.api));
const botVersionLabel = computed(() => formatDisplayVersion(systemStore.versions.bot));
const sharedVersionLabel = computed(() => formatDisplayVersion(systemStore.versions.shared) || "—");
const dashboardVersionLabel = computed(() => formatDisplayVersion(systemStore.dashboardVersion));

const botStatusLabel = computed(() => {
    if (!isBotOnline.value) return "Bot : Hors ligne";
    if (!isBotRunning.value) return "Bot : Pause";
    return "Bot : Actif";
});

const botVariant = computed<BadgeVariant>(() => {
    if (!isBotOnline.value) return "neutral";
    if (!isBotRunning.value) return "danger";
    return "success";
});

async function toggleBot(): Promise<void> {
    if (!permissions.requireAction("mettre le bot en pause ou le réactiver")) {
        return;
    }
    const current = configStore.config?.isBotRunning ?? true;
    const nextState = !current;
    isTogglingBot.value = true;
    try {
        await configStore.updateConfig({
            isBotRunning: nextState,
        });
        toastsStore.pushToast({
            tone: nextState ? "success" : "info",
            title: nextState ? "Bot réactivé" : "Bot mis en pause",
            message: nextState
                ? "La copie automatique des signaux est active."
                : "Les nouveaux signaux sont temporairement ignorés.",
        });
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Impossible de modifier l'état du bot",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    } finally {
        isTogglingBot.value = false;
    }
}
</script>

<template>
  <footer
    class="border-t border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#070A10]/80 backdrop-blur py-2.5 sm:py-3 font-mono transition-colors text-xs"
  >
    <AppContainer class="flex flex-col lg:flex-row items-center justify-between gap-2.5 sm:gap-3">
      <!-- Statuts & Versions des services -->
      <div class="flex flex-wrap items-center justify-center lg:justify-start gap-2">
        <!-- API Status + Version -->
        <AppBadge
          :variant="isApiOnline ? 'success' : 'danger'"
          size="sm"
          rounded="md"
          :dot="true"
          :pulse="isApiOnline"
        >
          API : {{ isApiOnline ? "En ligne" : "Hors ligne" }}
          <template v-if="apiVersionLabel"> · {{ apiVersionLabel }}</template>
        </AppBadge>

        <!-- Bot Status + Version (Toggle interactif protégé RBAC) -->
        <ActionLockWrapper
          :locked="!canOperate"
          action-label="basculer l'état du bot"
          badge-position="corner"
        >
          <button
            type="button"
            @click="toggleBot"
            :disabled="!canOperate || isTogglingBot"
            class="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 rounded-md disabled:opacity-75 disabled:cursor-not-allowed cursor-pointer"
            :title="
              !canOperate
                ? 'Action réservée aux opérateurs et administrateurs'
                : !isBotOnline
                  ? 'Conteneur bot arrêté. Cliquer bascule la préférence d\'activation.'
                  : isBotRunning
                    ? 'Cliquer pour mettre le bot en pause'
                    : 'Cliquer pour réactiver le bot'
            "
          >
            <AppBadge
              :variant="botVariant"
              size="sm"
              rounded="md"
              :dot="true"
              :pulse="isBotOnline && isBotRunning"
            >
              {{ botStatusLabel }}
              <template v-if="botVersionLabel"> · {{ botVersionLabel }}</template>
            </AppBadge>
          </button>
        </ActionLockWrapper>

        <!-- Shared Version -->
        <AppBadge variant="indigo" size="sm" rounded="md" icon="package">
          Shared : {{ sharedVersionLabel }}
        </AppBadge>

        <!-- Mode d'exécution -->
        <AppBadge
          :variant="isDryRun ? 'warning' : 'success'"
          size="sm"
          rounded="md"
          :dot="true"
          :pulse="!isDryRun"
        >
          Mode : {{ isDryRun ? "Simu" : "Live" }}
        </AppBadge>
      </div>

      <!-- Version du Dashboard à droite -->
      <div
        class="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-[11px] font-semibold whitespace-nowrap"
      >
        <AppIcon name="cpu" :size="13" class="text-rose-500" />
        <span>Lotso - {{ dashboardVersionLabel }}</span>
      </div>
    </AppContainer>
  </footer>
</template>
