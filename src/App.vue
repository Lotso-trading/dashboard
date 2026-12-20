<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from "vue";
import FooterStatus from "./components/FooterStatus.vue";
import HeaderNavbar from "./components/HeaderNavbar.vue";
import AppContainer from "./components/ui/AppContainer.vue";
import AppIcon from "./components/ui/AppIcon.vue";
import AppToastContainer from "./components/ui/AppToastContainer.vue";
import { useAuthStore } from "./stores/use-auth.store.ts";
import { useThemeStore } from "./stores/use-theme.store.ts";
import { useToastsStore } from "./stores/use-toasts.store.ts";
import AuthLoginView from "./views/AuthLoginView.vue";
import DashboardView from "./views/DashboardView.vue";

useThemeStore();
const authStore = useAuthStore();
const toastsStore = useToastsStore();

function onHashChange(): void {
    authStore.syncLoginRouteFromLocation();
}

watch(
    () => authStore.error,
    (nextErr) => {
        if (
            nextErr &&
            !authStore.isAuthenticated &&
            !authStore.loginPageOpen &&
            nextErr.includes("expiré")
        ) {
            toastsStore.pushToast({
                tone: "warning",
                title: "Session expirée",
                message: nextErr,
            });
        }
    }
);

onMounted(() => {
    authStore.syncLoginRouteFromLocation();
    if (typeof window !== "undefined") {
        window.addEventListener("hashchange", onHashChange);
    }

    void authStore.checkSession().then((authenticated) => {
        if (authenticated && authStore.loginPageOpen) {
            authStore.closeLoginPage(true);
        } else if (!authenticated && authStore.setupRequired) {
            authStore.openLoginPage();
        }
    });
});

onBeforeUnmount(() => {
    if (typeof window !== "undefined") {
        window.removeEventListener("hashchange", onHashChange);
    }
});
</script>

<template>
  <AuthLoginView v-if="authStore.loginPageOpen" />

  <div
    v-else
    class="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#07090e] dark:text-slate-100 transition-colors duration-200"
  >
    <HeaderNavbar />

    <AppContainer as="main" :padded-y="true" class="flex-1 space-y-4">
      <!-- Bannière Setup Initial -->
      <div
        v-if="!authStore.isAuthenticated && !authStore.isCheckingSession && authStore.setupRequired"
        role="status"
        class="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
      >
        <div class="flex items-center gap-2 text-amber-800 dark:text-amber-200 min-w-0">
          <AppIcon name="key" :size="15" class="text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            <strong>Configuration initiale requise :</strong> créez le compte administrateur principal pour activer le pilotage.
          </span>
        </div>
        <button
          type="button"
          @click="authStore.openLoginPage()"
          class="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
        >
          <AppIcon name="key" :size="13" />
          <span>Configurer l'administrateur</span>
        </button>
      </div>

      <!-- Bannière discrète de consultation (lecture seule publique) -->
      <div
        v-else-if="!authStore.isAuthenticated && !authStore.isCheckingSession"
        role="status"
        class="rounded-xl border border-slate-200/90 dark:border-slate-800/80 bg-white/85 dark:bg-[#121721]/85 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-2xs"
      >
        <div class="flex items-center gap-2 text-slate-600 dark:text-slate-300 min-w-0">
          <AppIcon name="eye" :size="14" class="text-slate-500 dark:text-slate-400 shrink-0" />
          <span>
            Mode consultation (lecture seule) — Flux temps réel actif, actions de pilotage verrouillées.
          </span>
        </div>
        <button
          type="button"
          @click="authStore.openLoginPage()"
          class="px-3 py-1 rounded-lg bg-rose-600/10 hover:bg-rose-600/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-semibold text-xs inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
        >
          <AppIcon name="log-in" :size="13" />
          <span>Se connecter</span>
        </button>
      </div>

      <DashboardView />
    </AppContainer>

    <FooterStatus />
  </div>

  <AppToastContainer />
</template>
