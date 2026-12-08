<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useAuthStore } from "../stores/use-auth.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import {
    evaluatePasswordRules,
    validateLoginForm,
    validateSetupAdminForm,
    validateTwoFactorCodeForm,
} from "../utils/auth-forms.ts";
import AppBadge from "./ui/AppBadge.vue";
import AppIcon, { type IconName } from "./ui/AppIcon.vue";
import AppModal from "./ui/AppModal.vue";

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

const modalTitle = computed(() => {
    switch (mode.value) {
        case "TWO_FACTOR":
            return "Vérification en deux étapes";
        case "SETUP":
            return "Configuration initiale";
        default:
            return "Connexion au Terminal";
    }
});

const modalSubtitle = computed(() => {
    switch (mode.value) {
        case "TWO_FACTOR":
            return "Saisissez le code à 6 chiffres de votre application ou un code de secours";
        case "SETUP":
            return "Créez le premier compte Administrateur pour activer le pilotage du bot";
        default:
            return "Authentifiez-vous pour piloter les cibles, le risque et les paramètres";
    }
});

const modalIcon = computed<IconName>(() => {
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

const passwordRules = computed(() => evaluatePasswordRules(setupPassword.value));
const allPasswordRulesMet = computed(() => passwordRules.value.every((r) => r.satisfied));
const passwordsMatch = computed(
    () =>
        setupConfirmPassword.value.length > 0 && setupPassword.value === setupConfirmPassword.value
);

watch(mode, () => {
    localError.value = null;
});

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

function handleClose(): void {
    if (authStore.isLoggingIn) return;
    clearSensitiveInputs();
    authStore.closeLoginModal();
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
    twoFactorCode.value = "";
    localError.value = null;
    authStore.cancelTwoFactorChallenge();
}
</script>

<template>
  <AppModal
    :title="modalTitle"
    :subtitle="modalSubtitle"
    :icon="modalIcon"
    max-width-class="max-w-md"
    @close="handleClose"
  >
    <template #badge>
      <AppBadge v-if="mode === 'SETUP'" variant="warning" size="xs">
        Setup Admin
      </AppBadge>
      <AppBadge v-else-if="mode === 'TWO_FACTOR'" variant="info" size="xs">
        2FA
      </AppBadge>
    </template>

    <div class="space-y-4">
      <div
        v-if="displayedError"
        role="alert"
        class="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300"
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
        <div class="p-3 rounded-xl bg-blue-500/10 border border-blue-500/25 text-[11px] text-blue-800 dark:text-blue-200 flex items-start gap-2">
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

        <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            @click="handleCancelTwoFactor"
            :disabled="authStore.isLoggingIn"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition inline-flex items-center gap-1.5 cursor-pointer"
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
        class="space-y-3.5"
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

        <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            @click="handleClose"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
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

        <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            @click="handleClose"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            Continuer en lecture seule
          </button>

          <button
            type="submit"
            :disabled="authStore.isLoggingIn || !loginUsername.trim() || !loginPassword"
            class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <AppIcon v-if="authStore.isLoggingIn" name="refresh-cw" :size="14" class="animate-spin" />
            <AppIcon v-else name="log-in" :size="14" />
            <span>{{ authStore.isLoggingIn ? "Connexion..." : "Se connecter" }}</span>
          </button>
        </div>
      </form>
    </div>
  </AppModal>
</template>
