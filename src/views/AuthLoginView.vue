<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import ThemeToggle from "../components/ThemeToggle.vue";
import AppBadge from "../components/ui/AppBadge.vue";
import AppIcon, { type IconName } from "../components/ui/AppIcon.vue";
import { useAuthStore } from "../stores/use-auth.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import {
    evaluatePasswordRules,
    validateLoginForm,
    validateSetupAdminForm,
    validateTwoFactorCodeForm,
} from "../utils/auth-forms.ts";

const authStore = useAuthStore();
const toastsStore = useToastsStore();

const localError = ref<string | null>(null);

// Login state
const loginUsername = ref("");
const loginPassword = ref("");
const showLoginPassword = ref(false);

// 2FA Challenge state
const twoFactorCode = ref("");

// Initial Admin Setup state
const setupUsername = ref("");
const setupDisplayName = ref("");
const setupEmail = ref("");
const setupPassword = ref("");
const setupConfirmPassword = ref("");
const showSetupPassword = ref(false);
const showSetupConfirmPassword = ref(false);

const mode = computed<"TWO_FACTOR" | "SETUP" | "LOGIN">(() => {
    if (authStore.pending2faChallenge !== null) return "TWO_FACTOR";
    if (authStore.setupRequired) return "SETUP";
    return "LOGIN";
});

const pageTitle = computed(() => {
    switch (mode.value) {
        case "TWO_FACTOR":
            return "Vérification en deux étapes";
        case "SETUP":
            return "Configuration initiale";
        default:
            return "Connexion au Terminal";
    }
});

const pageSubtitle = computed(() => {
    switch (mode.value) {
        case "TWO_FACTOR":
            return "Saisissez le code à 6 chiffres de votre application ou un code de secours";
        case "SETUP":
            return "Créez le premier compte Administrateur pour activer le pilotage du bot";
        default:
            return "Authentifiez-vous pour piloter les cibles, le risque et les paramètres";
    }
});

const pageIcon = computed<IconName>(() => {
    switch (mode.value) {
        case "TWO_FACTOR":
            return "shield-check";
        case "SETUP":
            return "key";
        default:
            return "log-in";
    }
});

const displayedError = computed(() => localError.value ?? authStore.error);

const noticeBanner = computed(() => {
    if (displayedError.value || mode.value !== "LOGIN") return null;
    if (authStore.loginNotice === "expired") {
        return {
            tone: "warning" as const,
            icon: "clock" as IconName,
            text: "Votre session a expiré. Veuillez vous reconnecter pour poursuivre.",
        };
    }
    if (authStore.loginNotice === "protected") {
        return {
            tone: "info" as const,
            icon: "lock" as IconName,
            text: "Cette section est protégée. Connectez-vous pour y accéder automatiquement.",
        };
    }
    return null;
});

const passwordRules = computed(() => evaluatePasswordRules(setupPassword.value));
const allPasswordRulesMet = computed(() => passwordRules.value.every((r) => r.satisfied));
const passwordsMatch = computed(
    () =>
        setupConfirmPassword.value.length > 0 && setupPassword.value === setupConfirmPassword.value
);

function clearSensitiveInputs(): void {
    loginPassword.value = "";
    twoFactorCode.value = "";
    setupPassword.value = "";
    setupConfirmPassword.value = "";
    showLoginPassword.value = false;
    showSetupPassword.value = false;
    showSetupConfirmPassword.value = false;
    localError.value = null;
}

watch(mode, () => {
    clearSensitiveInputs();
});

onBeforeUnmount(() => {
    clearSensitiveInputs();
});

function handleClose(): void {
    if (authStore.isLoggingIn) return;
    clearSensitiveInputs();
    authStore.closeLoginPage(true);
}

async function handleLoginSubmit(): Promise<void> {
    localError.value = null;
    const validation = validateLoginForm({
        username: loginUsername.value,
        password: loginPassword.value,
    });
    if (!validation.valid) {
        localError.value = validation.error;
        return;
    }

    const ok = await authStore.login(validation.data);
    if (ok) {
        clearSensitiveInputs();
        toastsStore.pushToast({
            tone: "success",
            title: "Connexion réussie",
            message: authStore.user
                ? `Connecté en tant que ${authStore.user.displayName || authStore.user.username} (${authStore.user.role}).`
                : "Session ouverte.",
        });
    } else if (authStore.pending2faChallenge !== null) {
        loginPassword.value = "";
        twoFactorCode.value = "";
    }
}

async function handleTwoFactorSubmit(): Promise<void> {
    localError.value = null;
    const validation = validateTwoFactorCodeForm(twoFactorCode.value);
    if (!validation.valid) {
        localError.value = validation.error;
        return;
    }

    const ok = await authStore.verifyTwoFactor(validation.code);
    if (ok) {
        clearSensitiveInputs();
        toastsStore.pushToast({
            tone: "success",
            title: "Authentification 2FA validée",
            message: authStore.user
                ? `Bienvenue ${authStore.user.displayName || authStore.user.username} (${authStore.user.role}).`
                : "Session ouverte.",
        });
    }
}

async function handleSetupSubmit(): Promise<void> {
    localError.value = null;
    const validation = validateSetupAdminForm({
        username: setupUsername.value,
        email: setupEmail.value,
        displayName: setupDisplayName.value,
        password: setupPassword.value,
        confirmPassword: setupConfirmPassword.value,
    });

    if (!validation.valid) {
        localError.value = validation.error;
        return;
    }

    const ok = await authStore.setupAdmin(validation.data);
    if (ok) {
        clearSensitiveInputs();
        toastsStore.pushToast({
            tone: "success",
            title: "Administrateur configuré",
            message: "Le compte principal est actif. Vous pouvez désormais piloter Lotso.",
        });
    }
}

function handleCancelTwoFactor(): void {
    if (authStore.isLoggingIn) return;
    twoFactorCode.value = "";
    localError.value = null;
    authStore.cancelTwoFactorChallenge();
}
</script>

<template>
  <div class="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#07090e] dark:text-slate-100 transition-colors duration-200">
    <!-- Barre supérieure minimaliste de la page d'authentification -->
    <header class="border-b border-slate-200/80 dark:border-slate-800/70 bg-white/80 dark:bg-[#070A10]/80 backdrop-blur">
      <div class="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <button
          type="button"
          @click="handleClose"
          :disabled="authStore.isLoggingIn"
          class="flex items-center gap-2.5 group cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 rounded-lg"
        >
          <img
            src="/lotso-avatar.jpg"
            alt="Lotso"
            class="w-7 h-7 rounded-full object-cover border-2 border-rose-500 shadow-xs ring-1 ring-rose-400/30 shrink-0 select-none"
          />
          <span class="font-mono font-black text-sm tracking-wider text-rose-600 dark:text-rose-500">
            LOTSO
          </span>
        </button>

        <div class="flex items-center gap-2.5">
          <button
            type="button"
            @click="handleClose"
            :disabled="authStore.isLoggingIn"
            class="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white hover:bg-slate-100 dark:bg-slate-900/70 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
          >
            <AppIcon name="arrow-left" :size="13" />
            <span class="hidden sm:inline">Retour au tableau de bord</span>
            <span class="sm:hidden">Retour</span>
          </button>
          <ThemeToggle />
        </div>
      </div>
    </header>

    <!-- Contenu centré pleine page -->
    <main class="flex-1 relative flex flex-col items-center justify-center px-4 py-10 sm:py-14 overflow-hidden">
      <!-- Lueur ambiante subtile -->
      <div
        aria-hidden="true"
        class="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[36rem] h-[20rem] rounded-full bg-rose-500/10 dark:bg-rose-600/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        class="pointer-events-none absolute -bottom-24 right-1/4 w-[24rem] h-[16rem] rounded-full bg-blue-500/5 dark:bg-blue-500/10 blur-3xl"
      />

      <section
        :class="[
          'relative w-full rounded-2xl border border-slate-200/90 dark:border-slate-800/80 bg-white dark:bg-[#121721] shadow-xl shadow-slate-900/5 dark:shadow-black/40 p-6 sm:p-8 space-y-6 transition-colors',
          mode === 'SETUP' ? 'max-w-lg' : 'max-w-md',
        ]"
        :aria-labelledby="'auth-page-title'"
      >
        <!-- En-tête de la carte -->
        <div class="flex items-start gap-3.5">
          <div class="w-11 h-11 rounded-xl bg-rose-500/10 dark:bg-rose-500/15 border border-rose-500/20 flex items-center justify-center shrink-0">
            <AppIcon :name="pageIcon" :size="20" class="text-rose-600 dark:text-rose-400" />
          </div>
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h1
                id="auth-page-title"
                class="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white"
              >
                {{ pageTitle }}
              </h1>
              <AppBadge v-if="mode === 'SETUP'" variant="warning" size="xs">
                Setup Admin
              </AppBadge>
              <AppBadge v-else-if="mode === 'TWO_FACTOR'" variant="info" size="xs">
                2FA
              </AppBadge>
            </div>
            <p class="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {{ pageSubtitle }}
            </p>
          </div>
        </div>

        <!-- Notice de redirection (route protégée / session expirée) -->
        <div
          v-if="noticeBanner"
          role="status"
          :class="[
            'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs',
            noticeBanner.tone === 'warning'
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              : 'border-blue-500/25 bg-blue-500/10 text-blue-800 dark:text-blue-200',
          ]"
        >
          <AppIcon
            :name="noticeBanner.icon"
            :size="14"
            :class="[
              'mt-0.5 shrink-0',
              noticeBanner.tone === 'warning'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-blue-500 dark:text-blue-400',
            ]"
          />
          <span>{{ noticeBanner.text }}</span>
        </div>

        <!-- Alerte d'erreur -->
        <div
          v-if="displayedError"
          role="alert"
          class="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
        >
          <AppIcon name="alert-triangle" :size="14" class="mt-0.5 text-rose-500 shrink-0" />
          <span>{{ displayedError }}</span>
        </div>

        <!-- ÉTAPE 2FA -->
        <form
          v-if="mode === 'TWO_FACTOR'"
          @submit.prevent="handleTwoFactorSubmit"
          class="space-y-4"
        >
          <div class="p-3 rounded-xl bg-blue-500/10 border border-blue-500/25 text-[11px] leading-relaxed text-blue-800 dark:text-blue-200 flex items-start gap-2">
            <AppIcon name="qr-code" :size="14" class="mt-0.5 text-blue-500 shrink-0" />
            <span>
              Entrez le code TOTP généré par votre application d'authentification ou l'un de vos codes de secours.
            </span>
          </div>

          <div class="space-y-1.5">
            <label
              for="auth-2fa-code"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Code 2FA ou code de secours
            </label>
            <input
              id="auth-2fa-code"
              v-model="twoFactorCode"
              type="text"
              inputmode="text"
              autocomplete="one-time-code"
              autofocus
              required
              :disabled="authStore.isLoggingIn"
              placeholder="123456 ou XXXX-XXXX"
              class="w-full px-3.5 py-2.5 text-sm font-mono tracking-wider rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
            />
          </div>

          <div class="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              @click="handleCancelTwoFactor"
              :disabled="authStore.isLoggingIn"
              class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <AppIcon name="arrow-left" :size="13" />
              <span>Retour</span>
            </button>

            <button
              type="submit"
              :disabled="authStore.isLoggingIn || !twoFactorCode.trim()"
              class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <AppIcon v-if="authStore.isLoggingIn" name="refresh-cw" :size="14" class="animate-spin" />
              <AppIcon v-else name="shield-check" :size="14" />
              <span>{{ authStore.isLoggingIn ? "Vérification..." : "Valider le code" }}</span>
            </button>
          </div>
        </form>

        <!-- SETUP WIZARD INITIAL -->
        <form
          v-else-if="mode === 'SETUP'"
          @submit.prevent="handleSetupSubmit"
          class="space-y-4"
        >
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1">
              <label
                for="setup-username"
                class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Identifiant *
              </label>
              <input
                id="setup-username"
                v-model="setupUsername"
                type="text"
                autocomplete="username"
                required
                minlength="3"
                maxlength="32"
                :disabled="authStore.isLoggingIn"
                placeholder="admin"
                class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
              />
            </div>

            <div class="space-y-1">
              <label
                for="setup-display-name"
                class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Nom affiché (optionnel)
              </label>
              <input
                id="setup-display-name"
                v-model="setupDisplayName"
                type="text"
                maxlength="64"
                :disabled="authStore.isLoggingIn"
                placeholder="Administrateur"
                class="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
              />
            </div>
          </div>

          <div class="space-y-1">
            <label
              for="setup-email"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Adresse email (optionnel)
            </label>
            <input
              id="setup-email"
              v-model="setupEmail"
              type="email"
              autocomplete="email"
              maxlength="160"
              :disabled="authStore.isLoggingIn"
              placeholder="admin@exemple.com"
              class="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
            />
          </div>

          <div class="space-y-1">
            <label
              for="setup-password"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Mot de passe fort *
            </label>
            <div class="relative">
              <input
                id="setup-password"
                v-model="setupPassword"
                :type="showSetupPassword ? 'text' : 'password'"
                autocomplete="new-password"
                required
                :disabled="authStore.isLoggingIn"
                placeholder="12+ caractères complexes"
                class="w-full pl-3 pr-10 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
              />
              <button
                type="button"
                @click="showSetupPassword = !showSetupPassword"
                :aria-label="showSetupPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
                class="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <AppIcon :name="showSetupPassword ? 'eye-off' : 'eye'" :size="14" />
              </button>
            </div>
          </div>

          <!-- Checklist des règles StrongPasswordSchema -->
          <div
            class="p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-1.5"
          >
            <div class="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span>Exigences de sécurité</span>
              <span :class="allPasswordRulesMet ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'">
                {{ passwordRules.filter((r) => r.satisfied).length }}/{{ passwordRules.length }}
              </span>
            </div>
            <ul class="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
              <li
                v-for="rule in passwordRules"
                :key="rule.id"
                :class="[
                  'flex items-center gap-1.5',
                  rule.satisfied
                    ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                    : 'text-slate-500 dark:text-slate-400',
                ]"
              >
                <AppIcon
                  :name="rule.satisfied ? 'check-circle' : 'minus'"
                  :size="12"
                  class="shrink-0"
                />
                <span>{{ rule.label }}</span>
              </li>
            </ul>
          </div>

          <div class="space-y-1">
            <label
              for="setup-confirm-password"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Confirmer le mot de passe *
            </label>
            <div class="relative">
              <input
                id="setup-confirm-password"
                v-model="setupConfirmPassword"
                :type="showSetupConfirmPassword ? 'text' : 'password'"
                autocomplete="new-password"
                required
                :disabled="authStore.isLoggingIn"
                placeholder="Répétez le mot de passe"
                class="w-full pl-3 pr-10 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
              />
              <button
                type="button"
                @click="showSetupConfirmPassword = !showSetupConfirmPassword"
                :aria-label="showSetupConfirmPassword ? 'Masquer la confirmation' : 'Afficher la confirmation'"
                class="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <AppIcon :name="showSetupConfirmPassword ? 'eye-off' : 'eye'" :size="14" />
              </button>
            </div>
            <p
              v-if="setupConfirmPassword.length > 0 && !passwordsMatch"
              class="text-[11px] text-rose-600 dark:text-rose-400"
            >
              Les mots de passe ne correspondent pas.
            </p>
          </div>

          <div class="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              @click="handleClose"
              :disabled="authStore.isLoggingIn"
              class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
            >
              Plus tard
            </button>
            <button
              type="submit"
              :disabled="authStore.isLoggingIn || !setupUsername.trim() || !allPasswordRulesMet || !passwordsMatch"
              class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <AppIcon v-if="authStore.isLoggingIn" name="refresh-cw" :size="14" class="animate-spin" />
              <AppIcon v-else name="key" :size="14" />
              <span>{{ authStore.isLoggingIn ? "Initialisation..." : "Créer l'administrateur" }}</span>
            </button>
          </div>
        </form>

        <!-- CONNEXION CLASSIQUE -->
        <form v-else @submit.prevent="handleLoginSubmit" class="space-y-4">
          <div class="space-y-1.5">
            <label
              for="login-username"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Identifiant (nom d'utilisateur ou email)
            </label>
            <input
              id="login-username"
              v-model="loginUsername"
              type="text"
              autocomplete="username"
              autofocus
              required
              :disabled="authStore.isLoggingIn"
              placeholder="admin"
              class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
            />
          </div>

          <div class="space-y-1.5">
            <label
              for="login-password"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Mot de passe
            </label>
            <div class="relative">
              <input
                id="login-password"
                v-model="loginPassword"
                :type="showLoginPassword ? 'text' : 'password'"
                autocomplete="current-password"
                required
                :disabled="authStore.isLoggingIn"
                placeholder="••••••••••••"
                class="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
              />
              <button
                type="button"
                @click="showLoginPassword = !showLoginPassword"
                :aria-label="showLoginPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
                class="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <AppIcon :name="showLoginPassword ? 'eye-off' : 'eye'" :size="15" />
              </button>
            </div>
          </div>

          <div class="space-y-2.5 pt-2">
            <button
              type="submit"
              :disabled="authStore.isLoggingIn || !loginUsername.trim() || !loginPassword"
              class="w-full px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs"
            >
              <AppIcon v-if="authStore.isLoggingIn" name="refresh-cw" :size="15" class="animate-spin" />
              <AppIcon v-else name="log-in" :size="15" />
              <span>{{ authStore.isLoggingIn ? "Connexion..." : "Se connecter" }}</span>
            </button>

            <button
              type="button"
              @click="handleClose"
              :disabled="authStore.isLoggingIn"
              class="w-full px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition cursor-pointer disabled:opacity-50"
            >
              Continuer en lecture seule
            </button>
          </div>
        </form>
      </section>

      <p class="relative mt-6 text-center text-[11px] text-slate-500 dark:text-slate-400">
        Le flux temps réel et l'historique restent accessibles en mode lecture seule.
      </p>
    </main>
  </div>
</template>
