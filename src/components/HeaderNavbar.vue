<script setup lang="ts">
import { computed } from "vue";
import { usePortfolioMetrics } from "../composables/use-portfolio-metrics.ts";
import { useAuthStore } from "../stores/use-auth.store.ts";
import { useConfigStore } from "../stores/use-config.store.ts";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import { formatCurrency, formatSignedCurrency } from "../utils/formatters.ts";
import NotificationBellMenu from "./NotificationBellMenu.vue";
import ThemeToggle from "./ThemeToggle.vue";
import AppBadge, { type BadgeVariant } from "./ui/AppBadge.vue";
import AppContainer from "./ui/AppContainer.vue";
import AppIcon from "./ui/AppIcon.vue";

interface TelemetryItem {
    key: string;
    label: string;
    value: string;
    valueClass: string;
    title?: string;
}

const authStore = useAuthStore();
const configStore = useConfigStore();
const metricsStore = useMetricsStore();
const toastsStore = useToastsStore();

const {
    availableCashUsdc,
    botUsableCashUsdc,
    sanctuarizedProfitUsdc,
    totalPortfolioValueUsdc,
    overallNetGainUsdc,
    realizedPnlUsdc,
    unrealizedPnlUsdc,
} = usePortfolioMetrics();

const minCashReserve = computed(() => Number(configStore.config?.minCashReserveUsdc ?? 5.0));
const isBotCashConstrained = computed(
    () =>
        sanctuarizedProfitUsdc.value > 0 || botUsableCashUsdc.value < availableCashUsdc.value - 0.01
);

const roleBadgeVariant = computed<BadgeVariant>(() => {
    switch (authStore.userRole) {
        case "ADMIN":
            return "brand";
        case "OPERATOR":
            return "info";
        default:
            return "neutral";
    }
});

const userDisplayLabel = computed(() => {
    const user = authStore.user;
    if (!user) return "";
    return user.displayName || user.username;
});

function navigateToAccount(): void {
    if (typeof window !== "undefined") {
        window.location.hash = "#account";
    }
}

async function handleLogout(): Promise<void> {
    await authStore.logout();
    toastsStore.pushToast({
        tone: "info",
        title: "Déconnexion effectuée",
        message: "Vous êtes revenu en mode consultation publique (lecture seule).",
    });
}

const telemetryItems = computed<TelemetryItem[]>(() => {
    const items: TelemetryItem[] = [
        {
            key: "val",
            label: "VAL",
            value: formatCurrency(totalPortfolioValueUsdc.value),
            valueClass: "font-bold text-slate-900 dark:text-white",
        },
        {
            key: "cash",
            label: "CASH",
            value: formatCurrency(availableCashUsdc.value),
            valueClass: "font-semibold text-emerald-600 dark:text-emerald-400",
            title: `Portefeuille : ${formatCurrency(availableCashUsdc.value)} · Utilisable bot : ${formatCurrency(botUsableCashUsdc.value)} · Protégé : ${formatCurrency(sanctuarizedProfitUsdc.value)}`,
        },
    ];

    if (isBotCashConstrained.value) {
        items.push({
            key: "bot",
            label: "BOT",
            value: formatCurrency(botUsableCashUsdc.value),
            valueClass:
                botUsableCashUsdc.value > minCashReserve.value
                    ? "font-semibold text-blue-600 dark:text-blue-400"
                    : "font-semibold text-amber-600 dark:text-amber-400",
            title: `Cash utilisable par le bot (hors ${formatCurrency(sanctuarizedProfitUsdc.value)} protégés)`,
        });
    }

    items.push(
        {
            key: "pnl",
            label: "PNL",
            value: formatSignedCurrency(overallNetGainUsdc.value),
            valueClass:
                overallNetGainUsdc.value >= 0
                    ? "font-semibold text-emerald-600 dark:text-emerald-400"
                    : "font-semibold text-rose-600 dark:text-rose-400",
            title: `Réalisé : ${formatSignedCurrency(realizedPnlUsdc.value)} · Latent : ${formatSignedCurrency(unrealizedPnlUsdc.value)}`,
        },
        {
            key: "targets",
            label: "CIBLES",
            value: String(metricsStore.metrics.activeTargetsCount),
            valueClass: "font-bold text-rose-600 dark:text-rose-400",
        }
    );

    return items;
});
</script>

<template>
  <header
    class="border-b border-slate-200 dark:border-rose-950/40 bg-white/95 dark:bg-[#070A10]/95 backdrop-blur sticky top-0 z-40 py-2 transition-colors"
  >
    <AppContainer class="space-y-2 lg:space-y-0">
      <div class="flex items-center justify-between gap-2 sm:gap-3">
        <!-- Logo Lotso Officiel & Statut -->
        <div class="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <div class="relative shrink-0 flex items-center">
            <img
              src="/lotso-avatar.jpg"
              alt="Lotso"
              class="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover border-2 border-rose-500 shadow-xs ring-1 ring-rose-400/30 shrink-0 select-none"
            />
            <span
              class="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-white dark:border-[#070A10]"
              :class="
                !configStore.config?.isBotOnline
                  ? 'bg-slate-400'
                  : configStore.config?.isBotRunning
                    ? 'bg-emerald-500 animate-pulse'
                    : 'bg-rose-500'
              "
            />
          </div>

          <div class="flex items-center gap-1.5 sm:gap-2">
            <span class="font-mono font-black text-sm tracking-wider text-rose-600 dark:text-rose-500">
              LOTSO
            </span>
            <AppBadge
              :variant="configStore.config?.dryRun ? 'warning' : 'success'"
              size="xs"
              rounded="md"
            >
              {{ configStore.config?.dryRun ? "DRY-RUN" : "LIVE" }}
            </AppBadge>
          </div>
        </div>

        <!-- Bandeau Télémétrie Monoligne (Desktop / Tablette paysage) -->
        <div
          class="hidden lg:flex items-center gap-3 text-xs font-mono bg-slate-100/80 dark:bg-slate-900/60 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-800 whitespace-nowrap"
        >
          <template v-for="(item, idx) in telemetryItems" :key="item.key">
            <span v-if="idx > 0" class="text-slate-300 dark:text-slate-700">|</span>
            <div class="flex items-center gap-1.5" :title="item.title">
              <span class="text-slate-400 dark:text-slate-500 text-[10px] uppercase font-semibold">
                {{ item.label }}
              </span>
              <span :class="item.valueClass">{{ item.value }}</span>
            </div>
          </template>
        </div>

        <!-- Thème Toggle & Compte / Connexion -->
        <div class="flex items-center gap-2 shrink-0">
          <ThemeToggle />

          <template v-if="authStore.isAuthenticated && authStore.user">
            <NotificationBellMenu />

            <button
              type="button"
              @click="navigateToAccount"
              title="Accéder à Mon Compte"
              class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/60 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
            >
              <AppIcon name="user" :size="14" class="text-rose-500" />
              <span class="hidden md:inline max-w-[110px] truncate font-semibold">
                {{ userDisplayLabel }}
              </span>
              <AppBadge :variant="roleBadgeVariant" size="xs" rounded="md">
                {{ authStore.user.role }}
              </AppBadge>
            </button>

            <button
              type="button"
              @click="handleLogout"
              title="Se déconnecter"
              aria-label="Se déconnecter"
              class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/60 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
            >
              <AppIcon name="log-out" :size="14" />
              <span class="hidden sm:inline">Déconnexion</span>
            </button>
          </template>

          <button
            v-else
            type="button"
            @click="authStore.openLoginModal()"
            :title="authStore.setupRequired ? 'Configurer le compte administrateur' : 'Se connecter au terminal'"
            class="px-2.5 sm:px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
          >
            <AppIcon :name="authStore.setupRequired ? 'key' : 'log-in'" :size="14" />
            <span>{{ authStore.setupRequired ? "Setup Admin" : "Se connecter" }}</span>
          </button>
        </div>
      </div>

      <!-- Bandeau Télémétrie Compact (Mobile & Tablette portrait) -->
      <div
        class="lg:hidden flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] sm:text-xs font-mono bg-slate-100/80 dark:bg-slate-900/60 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800"
      >
        <div
          v-for="item in telemetryItems"
          :key="`compact-${item.key}`"
          class="flex items-center gap-1 whitespace-nowrap"
          :title="item.title"
        >
          <span class="text-slate-400 dark:text-slate-500 text-[10px] uppercase font-semibold">
            {{ item.label }}
          </span>
          <span :class="item.valueClass">{{ item.value }}</span>
        </div>
      </div>
    </AppContainer>
  </header>
</template>
