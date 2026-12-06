<script setup lang="ts">
import { ref } from "vue";
import { useAuthStore } from "../stores/use-auth.store.ts";
import ThemeToggle from "./ThemeToggle.vue";
import AppIcon from "./ui/AppIcon.vue";

const authStore = useAuthStore();
const password = ref("");

async function handleSubmit(): Promise<void> {
    const ok = await authStore.login(password.value);
    if (ok) {
        password.value = "";
    }
}
</script>

<template>
  <div class="min-h-screen flex flex-col items-center justify-center px-4 py-8 relative">
    <div class="absolute top-4 right-4">
      <ThemeToggle />
    </div>

    <div
      class="w-full max-w-md bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6 transition-colors"
    >
      <div class="flex flex-col items-center text-center space-y-3">
        <img
          src="/lotso-avatar.jpg"
          alt="Lotso"
          class="w-14 h-14 rounded-full object-cover border-2 border-rose-500 shadow-xs ring-2 ring-rose-400/30 select-none"
        />
        <div>
          <div class="flex items-center justify-center gap-2">
            <span class="font-mono font-black text-base tracking-wider text-rose-600 dark:text-rose-500">
              LOTSO
            </span>
            <span
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20"
            >
              <AppIcon name="lock" :size="11" />
              Accès protégé
            </span>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            Connectez-vous pour accéder au cockpit de copy-trading.
          </p>
        </div>
      </div>

      <form @submit.prevent="handleSubmit" class="space-y-4">
        <div class="space-y-1.5">
          <label
            for="dashboard-password"
            class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Mot de passe administrateur
          </label>
          <input
            id="dashboard-password"
            v-model="password"
            type="password"
            autocomplete="current-password"
            required
            :disabled="authStore.isLoggingIn"
            placeholder="••••••••••••"
            class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
          />
        </div>

        <div
          v-if="authStore.error"
          role="alert"
          class="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300"
        >
          <AppIcon name="alert-triangle" :size="14" class="mt-0.5 text-rose-500" />
          <span>{{ authStore.error }}</span>
        </div>

        <button
          type="submit"
          :disabled="authStore.isLoggingIn || !password.trim()"
          class="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs"
        >
          <AppIcon name="shield" :size="15" />
          <span>{{ authStore.isLoggingIn ? "Connexion..." : "Se connecter" }}</span>
        </button>
      </form>
    </div>
  </div>
</template>
