<script setup lang="ts">
import FooterStatus from "./components/FooterStatus.vue";
import HeaderNavbar from "./components/HeaderNavbar.vue";
import AppContainer from "./components/ui/AppContainer.vue";
import DashboardView from "./views/DashboardView.vue";
</script>

<template>
  <div class="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#07090e] dark:text-slate-100 transition-colors duration-200">
    <HeaderNavbar />
    <AppContainer as="main" :padded-y="true" class="flex-1">
      <DashboardView />
    </AppContainer>
    <FooterStatus />
  </div>
</template>
