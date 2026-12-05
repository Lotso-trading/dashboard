<script setup lang="ts">
import { onMounted } from "vue";
import AuthLoginGate from "./components/AuthLoginGate.vue";
import FooterStatus from "./components/FooterStatus.vue";
import HeaderNavbar from "./components/HeaderNavbar.vue";
import AppContainer from "./components/ui/AppContainer.vue";
import { useAuthStore } from "./stores/use-auth.store.ts";
import { useThemeStore } from "./stores/use-theme.store.ts";
import DashboardView from "./views/DashboardView.vue";

useThemeStore();
const authStore = useAuthStore();

onMounted(() => {
    void authStore.checkSession();
});
</script>

<template>
  <div class="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#07090e] dark:text-slate-100 transition-colors duration-200">
    <div
      v-if="authStore.isCheckingSession"
      class="min-h-screen flex items-center justify-center text-xs font-mono text-slate-500 dark:text-slate-400"
    >
      Vérification de la session...
    </div>

    <AuthLoginGate v-else-if="!authStore.isAuthenticated" />

    <template v-else>
      <HeaderNavbar />
      <AppContainer as="main" :padded-y="true" class="flex-1">
        <DashboardView />
      </AppContainer>
      <FooterStatus />
    </template>
  </div>
</template>
