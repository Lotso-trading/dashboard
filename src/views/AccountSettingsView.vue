<script setup lang="ts">
import {
    ChangePasswordInputSchema,
    EmailSchema,
    type NotificationPreferences,
    TwoFactorCodeSchema,
    UpdateNotificationPreferencesInputSchema,
    UpdateProfileInputSchema,
    type UserSessionInfo,
} from "@lotso-trading/shared";
import QRCode from "qrcode";
import { computed, onMounted, reactive, ref, watch } from "vue";
import { api } from "../api/http-client.ts";
import PasswordStrengthMeter from "../components/PasswordStrengthMeter.vue";
import AppBadge, { type BadgeVariant } from "../components/ui/AppBadge.vue";
import AppConfirmModal from "../components/ui/AppConfirmModal.vue";
import AppIcon from "../components/ui/AppIcon.vue";
import AppPageHeader from "../components/ui/AppPageHeader.vue";
import AppToggle from "../components/ui/AppToggle.vue";
import { useAuthStore } from "../stores/use-auth.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import { copyTextToClipboard } from "../utils/clipboard.ts";
import { formatTimestampDateTime } from "../utils/formatters.ts";
import { evaluatePasswordStrength } from "../utils/password-strength.ts";

type BrowserNotificationPermissionState = NotificationPermission | "unsupported";

const authStore = useAuthStore();
const toastsStore = useToastsStore();

const user = computed(() => authStore.user);

const roleBadgeVariant = computed<BadgeVariant>(() => {
    switch (user.value?.role) {
        case "ADMIN":
            return "brand";
        case "OPERATOR":
            return "info";
        default:
            return "neutral";
    }
});

// --- Section 1 : Profil ---
const profileDisplayName = ref("");
const profileEmail = ref("");
const profileError = ref<string | null>(null);
const isSavingProfile = ref(false);

function syncProfileFormFromUser(): void {
    const current = authStore.user;
    if (!current) return;
    profileDisplayName.value = current.displayName ?? "";
    profileEmail.value = current.email ?? "";
}

async function handleSaveProfile(): Promise<void> {
    const current = authStore.user;
    if (!current) return;

    profileError.value = null;
    const trimmedName = profileDisplayName.value.trim();
    const trimmedEmail = profileEmail.value.trim();

    if (trimmedEmail.length > 0) {
        const emailCheck = EmailSchema.safeParse(trimmedEmail);
        if (!emailCheck.success) {
            profileError.value = emailCheck.error.issues[0]?.message ?? "Adresse email invalide.";
            return;
        }
    }

    const payload: { displayName?: string | null; email?: string | null } = {
        displayName: trimmedName.length > 0 ? trimmedName : null,
        email:
            trimmedEmail.length > 0 ? trimmedEmail.toLowerCase() : current.email ? null : undefined,
    };

    const parsed = UpdateProfileInputSchema.safeParse(payload);
    if (!parsed.success) {
        profileError.value = parsed.error.issues[0]?.message ?? "Données de profil invalides.";
        return;
    }

    isSavingProfile.value = true;
    try {
        const updated = await api.updateProfile(parsed.data);
        authStore.setUserProfile(updated);
        syncProfileFormFromUser();
        toastsStore.pushToast({
            tone: "success",
            title: "Profil mis à jour",
            message: "Vos informations personnelles ont été enregistrées.",
        });
    } catch (err: unknown) {
        profileError.value =
            err instanceof Error ? err.message : "Impossible de mettre à jour le profil.";
    } finally {
        isSavingProfile.value = false;
    }
}

// --- Section 2 : Mot de passe & jauge ---
const currentPassword = ref("");
const newPassword = ref("");
const confirmNewPassword = ref("");
const showCurrentPassword = ref(false);
const showNewPassword = ref(false);
const showConfirmNewPassword = ref(false);
const passwordError = ref<string | null>(null);
const isChangingPassword = ref(false);

const passwordStrength = computed(() =>
    evaluatePasswordStrength(newPassword.value, user.value?.username)
);

const passwordsMatch = computed(
    () => confirmNewPassword.value.length > 0 && newPassword.value === confirmNewPassword.value
);

async function handleChangePassword(): Promise<void> {
    passwordError.value = null;

    if (!currentPassword.value) {
        passwordError.value = "Veuillez saisir votre mot de passe actuel.";
        return;
    }
    if (passwordStrength.value.containsUsername) {
        passwordError.value = "Le mot de passe ne doit pas contenir votre nom d'utilisateur.";
        return;
    }
    if (!passwordStrength.value.isValid) {
        passwordError.value = "Le nouveau mot de passe ne respecte pas toutes les exigences.";
        return;
    }
    if (newPassword.value !== confirmNewPassword.value) {
        passwordError.value = "La confirmation du mot de passe ne correspond pas.";
        return;
    }
    if (newPassword.value === currentPassword.value) {
        passwordError.value = "Le nouveau mot de passe doit être différent de l'actuel.";
        return;
    }

    const parsed = ChangePasswordInputSchema.safeParse({
        currentPassword: currentPassword.value,
        newPassword: newPassword.value,
    });
    if (!parsed.success) {
        passwordError.value = parsed.error.issues[0]?.message ?? "Mot de passe invalide.";
        return;
    }

    isChangingPassword.value = true;
    try {
        await api.changePassword(parsed.data);
        currentPassword.value = "";
        newPassword.value = "";
        confirmNewPassword.value = "";
        showCurrentPassword.value = false;
        showNewPassword.value = false;
        showConfirmNewPassword.value = false;
        sessions.value = [];
        toastsStore.pushToast({
            tone: "success",
            title: "Mot de passe modifié",
            message:
                "Toutes vos sessions actives (y compris celle-ci) ont été révoquées par sécurité. Veuillez vous reconnecter.",
        });
        await authStore.logout();
        authStore.openLoginPage("#synthesis");
    } catch (err: unknown) {
        passwordError.value =
            err instanceof Error ? err.message : "Échec de la modification du mot de passe.";
    } finally {
        isChangingPassword.value = false;
    }
}

// --- Section 3 : Double Authentification 2FA (QR Code local + codes de secours) ---
const isBeginning2fa = ref(false);
const isConfirming2fa = ref(false);
const setupSecret = ref<string | null>(null);
const qrDataUrl = ref<string | null>(null);
const totpConfirmCode = ref("");
const twoFactorError = ref<string | null>(null);

const oneTimeBackupCodes = ref<string[]>([]);
const backupCodesSavedAck = ref(false);

const disableModalOpen = ref(false);
const disablePassword = ref("");
const disableCode = ref("");
const disableError = ref<string | null>(null);
const isDisabling2fa = ref(false);

async function handleBegin2fa(): Promise<void> {
    twoFactorError.value = null;
    isBeginning2fa.value = true;
    try {
        const res = await api.begin2fa();
        setupSecret.value = res.secret;
        qrDataUrl.value = await QRCode.toDataURL(res.otpauthUri, {
            width: 220,
            margin: 1,
        });
        totpConfirmCode.value = "";
    } catch (err: unknown) {
        twoFactorError.value =
            err instanceof Error ? err.message : "Impossible d'initialiser la configuration 2FA.";
    } finally {
        isBeginning2fa.value = false;
    }
}

function handleCancel2faSetup(): void {
    setupSecret.value = null;
    qrDataUrl.value = null;
    totpConfirmCode.value = "";
    twoFactorError.value = null;
}

async function handleCopySecret(): Promise<void> {
    if (!setupSecret.value) return;
    const copied = await copyTextToClipboard(setupSecret.value);
    toastsStore.pushToast({
        tone: copied ? "success" : "warning",
        title: copied ? "Clé secrète copiée" : "Copie manuelle requise",
        message: copied
            ? "La clé Base32 a été copiée dans le presse-papiers."
            : "Votre navigateur bloque l'accès au presse-papiers.",
    });
}

async function handleEnable2faSubmit(): Promise<void> {
    twoFactorError.value = null;
    const parsed = TwoFactorCodeSchema.safeParse(totpConfirmCode.value);
    if (!parsed.success) {
        twoFactorError.value = parsed.error.issues[0]?.message ?? "Code TOTP invalide.";
        return;
    }

    isConfirming2fa.value = true;
    try {
        const res = await api.confirm2fa({ code: parsed.data });
        if (authStore.user) {
            authStore.setUserProfile({
                ...authStore.user,
                twoFactorEnabled: true,
            });
        }
        setupSecret.value = null;
        qrDataUrl.value = null;
        totpConfirmCode.value = "";
        oneTimeBackupCodes.value = res.backupCodes;
        backupCodesSavedAck.value = false;
        toastsStore.pushToast({
            tone: "success",
            title: "Double authentification activée",
            message: "Conservez immédiatement vos codes de secours à usage unique.",
        });
    } catch (err: unknown) {
        twoFactorError.value = err instanceof Error ? err.message : "Code TOTP invalide ou expiré.";
    } finally {
        isConfirming2fa.value = false;
    }
}

async function handleCopyAllBackupCodes(): Promise<void> {
    if (oneTimeBackupCodes.value.length === 0) return;
    const copied = await copyTextToClipboard(oneTimeBackupCodes.value.join("\n"));
    toastsStore.pushToast({
        tone: copied ? "success" : "warning",
        title: copied ? "Codes de secours copiés" : "Copie manuelle requise",
        message: copied
            ? `${oneTimeBackupCodes.value.length} codes copiés dans le presse-papiers.`
            : "Sélectionnez et copiez les codes manuellement.",
    });
}

function handleDismissBackupCodes(): void {
    if (!backupCodesSavedAck.value) return;
    oneTimeBackupCodes.value = [];
    backupCodesSavedAck.value = false;
}

function openDisable2faModal(): void {
    disablePassword.value = "";
    disableCode.value = "";
    disableError.value = null;
    disableModalOpen.value = true;
}

function closeDisable2faModal(): void {
    if (isDisabling2fa.value) return;
    disableModalOpen.value = false;
    disablePassword.value = "";
    disableCode.value = "";
    disableError.value = null;
}

async function handleExecuteDisable2fa(): Promise<void> {
    disableError.value = null;
    if (!disablePassword.value) {
        disableError.value = "Le mot de passe actuel est requis.";
        return;
    }
    const parsedCode = TwoFactorCodeSchema.safeParse(disableCode.value);
    if (!parsedCode.success) {
        disableError.value = parsedCode.error.issues[0]?.message ?? "Code 2FA invalide.";
        return;
    }

    isDisabling2fa.value = true;
    try {
        await api.disable2fa({
            password: disablePassword.value,
            code: parsedCode.data,
        });
        if (authStore.user) {
            authStore.setUserProfile({
                ...authStore.user,
                twoFactorEnabled: false,
            });
        }
        disableModalOpen.value = false;
        disablePassword.value = "";
        disableCode.value = "";
        toastsStore.pushToast({
            tone: "info",
            title: "Double authentification désactivée",
            message: "Vous pourrez la réactiver à tout moment depuis cette page.",
        });
    } catch (err: unknown) {
        disableError.value =
            err instanceof Error ? err.message : "Impossible de désactiver la 2FA.";
    } finally {
        isDisabling2fa.value = false;
    }
}

// --- Section 4 : Sessions actives ---
const sessions = ref<UserSessionInfo[]>([]);
const isLoadingSessions = ref(false);
const sessionsError = ref<string | null>(null);
const sessionPendingRevoke = ref<UserSessionInfo | null>(null);
const revokeOthersModalOpen = ref(false);
const isRevokingSession = ref(false);

const sortedSessions = computed(() =>
    [...sessions.value].sort((a, b) => {
        if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
        return b.lastSeenAt - a.lastSeenAt;
    })
);

const otherSessionsCount = computed(() => sessions.value.filter((s) => !s.isCurrent).length);

function summarizeUserAgent(ua?: string | null): string {
    if (!ua?.trim()) return "Navigateur ou client inconnu";
    const cleaned = ua.trim();
    return cleaned.length > 68 ? `${cleaned.slice(0, 65)}...` : cleaned;
}

async function loadSessions(silent = false): Promise<void> {
    isLoadingSessions.value = true;
    if (!silent) {
        sessionsError.value = null;
    }
    try {
        sessions.value = await api.getSessions();
    } catch (err: unknown) {
        if (!silent) {
            sessionsError.value =
                err instanceof Error ? err.message : "Impossible de charger les sessions actives.";
        }
    } finally {
        isLoadingSessions.value = false;
    }
}

function promptRevokeSession(session: UserSessionInfo): void {
    if (session.isCurrent) return;
    sessionPendingRevoke.value = session;
}

function cancelRevokeSession(): void {
    if (isRevokingSession.value) return;
    sessionPendingRevoke.value = null;
}

async function executeRevokeSession(): Promise<void> {
    const target = sessionPendingRevoke.value;
    if (!target) return;

    isRevokingSession.value = true;
    try {
        await api.revokeSession(target.sessionId);
        sessions.value = sessions.value.filter((s) => s.sessionId !== target.sessionId);
        sessionPendingRevoke.value = null;
        toastsStore.pushToast({
            tone: "success",
            title: "Session révoquée",
            message: `La session (${target.ipAddress || "IP inconnue"}) a été déconnectée.`,
        });
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Échec de révocation",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    } finally {
        isRevokingSession.value = false;
    }
}

function cancelRevokeOthers(): void {
    if (isRevokingSession.value) return;
    revokeOthersModalOpen.value = false;
}

async function executeRevokeOtherSessions(): Promise<void> {
    isRevokingSession.value = true;
    try {
        const res = await api.revokeOtherSessions();
        sessions.value = sessions.value.filter((s) => s.isCurrent);
        revokeOthersModalOpen.value = false;
        toastsStore.pushToast({
            tone: "success",
            title: "Autres sessions révoquées",
            message: `${res.revokedCount} autre(s) session(s) ont été fermées.`,
        });
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Échec de révocation",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    } finally {
        isRevokingSession.value = false;
    }
}

// --- Section 5 : Préférences Notifications Web & Seuils ---
const browserPermission = ref<BrowserNotificationPermissionState>(
    typeof Notification !== "undefined" ? Notification.permission : "unsupported"
);
const isSavingNotifPrefs = ref(false);
const notifPrefsError = ref<string | null>(null);

const notifDraft = reactive<NotificationPreferences>({
    browserPushEnabled: false,
    onlyWhenTabHidden: true,
    soundEnabled: false,
    notifyOnBuy: true,
    notifyOnSell: true,
    notifyOnReject: false,
    notifyOnClose: true,
    notifyOnError: true,
    dailySummaryEnabled: true,
    dailySummaryHourUtc: 21,
    dailySummaryMinuteUtc: 0,
    dailyGainAlertUsdc: 0,
    dailyLossAlertUsdc: 0,
});

function syncNotificationPrefsFromUser(): void {
    const prefs = authStore.user?.notificationPreferences;
    if (!prefs) return;
    notifDraft.browserPushEnabled = prefs.browserPushEnabled;
    notifDraft.onlyWhenTabHidden = prefs.onlyWhenTabHidden;
    notifDraft.soundEnabled = prefs.soundEnabled;
    notifDraft.notifyOnBuy = prefs.notifyOnBuy;
    notifDraft.notifyOnSell = prefs.notifyOnSell;
    notifDraft.notifyOnReject = prefs.notifyOnReject;
    notifDraft.notifyOnClose = prefs.notifyOnClose;
    notifDraft.notifyOnError = prefs.notifyOnError;
    notifDraft.dailySummaryEnabled = prefs.dailySummaryEnabled;
    notifDraft.dailySummaryHourUtc = prefs.dailySummaryHourUtc;
    notifDraft.dailySummaryMinuteUtc = prefs.dailySummaryMinuteUtc;
    notifDraft.dailyGainAlertUsdc = prefs.dailyGainAlertUsdc;
    notifDraft.dailyLossAlertUsdc = prefs.dailyLossAlertUsdc;
}

const permissionBadgeInfo = computed<{ label: string; variant: BadgeVariant }>(() => {
    switch (browserPermission.value) {
        case "granted":
            return { label: "Navigateur : Accordée", variant: "success" };
        case "denied":
            return { label: "Navigateur : Bloquée", variant: "danger" };
        case "default":
            return { label: "Navigateur : En attente", variant: "warning" };
        default:
            return { label: "Navigateur : Non supportée", variant: "neutral" };
    }
});

async function handleRequestBrowserNotifications(): Promise<void> {
    if (typeof Notification === "undefined") {
        browserPermission.value = "unsupported";
        toastsStore.pushToast({
            tone: "warning",
            title: "Notifications non supportées",
            message: "Ce navigateur ne prend pas en charge l'API Notification.",
        });
        return;
    }

    try {
        const result = await Notification.requestPermission();
        browserPermission.value = result;
        if (result === "granted") {
            notifDraft.browserPushEnabled = true;
            new Notification("Lotso Trading — Alertes actives", {
                body: "Les notifications navigateur sont opérationnelles pour votre session.",
            });
            toastsStore.pushToast({
                tone: "success",
                title: "Notifications navigateur activées",
                message: "Une notification de test vient d'être envoyée.",
            });
        } else if (result === "denied") {
            toastsStore.pushToast({
                tone: "warning",
                title: "Permission refusée",
                message: "Autorisez les notifications dans les réglages de votre navigateur.",
            });
        }
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Impossible d'activer les notifications",
            message: err instanceof Error ? err.message : "Erreur navigateur.",
        });
    }
}

const notificationEventToggles = [
    { key: "notifyOnBuy", label: "Achats répliqués (BUY)" },
    { key: "notifyOnSell", label: "Ventes répliquées (SELL)" },
    { key: "notifyOnReject", label: "Trades rejetés par le garde-fou" },
    { key: "notifyOnClose", label: "Positions clôturées & rachats" },
    { key: "notifyOnError", label: "Erreurs système & alertes critiques" },
] as const;

async function handleSaveNotificationPrefs(): Promise<void> {
    notifPrefsError.value = null;

    const hour = Math.trunc(Number(notifDraft.dailySummaryHourUtc));
    const minute = Math.trunc(Number(notifDraft.dailySummaryMinuteUtc));
    const gainAlert = Number(notifDraft.dailyGainAlertUsdc);
    const lossAlert = Number(notifDraft.dailyLossAlertUsdc);

    const parsed = UpdateNotificationPreferencesInputSchema.safeParse({
        browserPushEnabled: notifDraft.browserPushEnabled,
        onlyWhenTabHidden: notifDraft.onlyWhenTabHidden,
        soundEnabled: notifDraft.soundEnabled,
        notifyOnBuy: notifDraft.notifyOnBuy,
        notifyOnSell: notifDraft.notifyOnSell,
        notifyOnReject: notifDraft.notifyOnReject,
        notifyOnClose: notifDraft.notifyOnClose,
        notifyOnError: notifDraft.notifyOnError,
        dailySummaryEnabled: notifDraft.dailySummaryEnabled,
        dailySummaryHourUtc: hour,
        dailySummaryMinuteUtc: minute,
        dailyGainAlertUsdc: gainAlert,
        dailyLossAlertUsdc: lossAlert,
    });

    if (!parsed.success) {
        notifPrefsError.value =
            parsed.error.issues[0]?.message ?? "Préférences de notification invalides.";
        return;
    }

    isSavingNotifPrefs.value = true;
    try {
        const updated = await api.updateNotificationPrefs(parsed.data);
        authStore.setUserProfile(updated);
        syncNotificationPrefsFromUser();
        toastsStore.pushToast({
            tone: "success",
            title: "Préférences enregistrées",
            message: "Vos paramètres de notification et seuils journaliers sont à jour.",
        });
    } catch (err: unknown) {
        notifPrefsError.value =
            err instanceof Error ? err.message : "Échec de l'enregistrement des préférences.";
    } finally {
        isSavingNotifPrefs.value = false;
    }
}

watch(
    () => authStore.user?.id ?? null,
    (nextUserId, prevUserId) => {
        if (nextUserId && nextUserId !== prevUserId) {
            syncProfileFormFromUser();
            syncNotificationPrefsFromUser();
        }
    },
    { immediate: true }
);

onMounted(async () => {
    try {
        const fresh = await api.getMyAccount();
        authStore.setUserProfile(fresh);
    } catch {
        // Garde le profil en mémoire si la synchronisation échoue
    }
    await loadSessions();
});
</script>

<template>
  <div class="space-y-4 sm:space-y-6">
    <AppPageHeader
      title="Mon Compte & Sécurité"
      subtitle="Gérez votre profil, votre mot de passe, la double authentification TOTP, vos sessions actives et vos notifications."
      icon="user"
    >
      <template #badges>
        <AppBadge v-if="user" :variant="roleBadgeVariant" size="sm" rounded="md">
          {{ user.role }}
        </AppBadge>
        <AppBadge
          v-if="user"
          :variant="user.twoFactorEnabled ? 'success' : 'warning'"
          size="sm"
          :icon="user.twoFactorEnabled ? 'shield-check' : 'shield-alert'"
        >
          {{ user.twoFactorEnabled ? "2FA Active" : "2FA Inactive" }}
        </AppBadge>
      </template>
    </AppPageHeader>

    <!-- Alerte si 2FA obligatoire pour ADMIN -->
    <div
      v-if="authStore.twoFactorSetupRequired && !user?.twoFactorEnabled"
      role="alert"
      class="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-200"
    >
      <AppIcon name="shield-alert" :size="18" class="text-amber-500 shrink-0 mt-0.5" />
      <div class="space-y-1">
        <p class="font-bold">Configuration 2FA recommandée / requise pour votre rôle Administrateur</p>
        <p class="opacity-90">
          La politique de sécurité actuelle demande aux administrateurs d'activer la double authentification TOTP ci-dessous.
        </p>
      </div>
    </div>

    <div class="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6 items-start">
      <!-- 1. Profil utilisateur -->
      <section
        class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4"
      >
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 gap-2">
          <div class="flex items-center gap-2">
            <AppIcon name="user" :size="16" class="text-rose-500" />
            <h3 class="text-base font-bold text-slate-900 dark:text-white">Profil utilisateur</h3>
          </div>
          <span v-if="user" class="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            @{{ user.username }}
          </span>
        </div>

        <div
          v-if="user"
          class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200/80 dark:border-slate-800 text-[11px]"
        >
          <div>
            <div class="text-slate-400 uppercase font-semibold text-[10px]">Rôle</div>
            <div class="font-mono font-bold text-slate-800 dark:text-slate-200 mt-0.5">
              {{ user.role }}
            </div>
          </div>
          <div>
            <div class="text-slate-400 uppercase font-semibold text-[10px]">Dernière connexion</div>
            <div class="font-mono text-slate-700 dark:text-slate-300 mt-0.5 tabular-nums">
              {{ user.lastLoginAt ? formatTimestampDateTime(user.lastLoginAt) : "—" }}
            </div>
          </div>
          <div>
            <div class="text-slate-400 uppercase font-semibold text-[10px]">Créé le</div>
            <div class="font-mono text-slate-700 dark:text-slate-300 mt-0.5 tabular-nums">
              {{ formatTimestampDateTime(user.createdAt) }}
            </div>
          </div>
        </div>

        <div
          v-if="profileError"
          role="alert"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
        >
          <AppIcon name="alert-triangle" :size="14" class="text-rose-500 shrink-0" />
          <span>{{ profileError }}</span>
        </div>

        <form @submit.prevent="handleSaveProfile" novalidate class="space-y-3.5">
          <div class="space-y-1">
            <label
              for="account-display-name"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Nom affiché
            </label>
            <input
              id="account-display-name"
              v-model="profileDisplayName"
              type="text"
              maxlength="64"
              :disabled="isSavingProfile"
              placeholder="Nom d'affichage public"
              class="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
            />
          </div>

          <div class="space-y-1">
            <label
              for="account-email"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Adresse email
            </label>
            <input
              id="account-email"
              v-model="profileEmail"
              type="email"
              maxlength="160"
              :disabled="isSavingProfile"
              placeholder="trader@exemple.com"
              class="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
            />
          </div>

          <div class="flex justify-end pt-1">
            <button
              type="submit"
              :disabled="isSavingProfile"
              class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
            >
              <AppIcon v-if="isSavingProfile" name="refresh-cw" :size="14" class="animate-spin" />
              <AppIcon v-else name="save" :size="14" />
              <span>{{ isSavingProfile ? "Enregistrement..." : "Enregistrer le profil" }}</span>
            </button>
          </div>
        </form>
      </section>

      <!-- 2. Mot de passe & jauge de robustesse en temps réel -->
      <section
        class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4"
      >
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 gap-2">
          <div class="flex items-center gap-2">
            <AppIcon name="key" :size="16" class="text-rose-500" />
            <h3 class="text-base font-bold text-slate-900 dark:text-white">
              Mot de passe & Robustesse
            </h3>
          </div>
          <AppBadge variant="neutral" size="xs">12+ car. requis</AppBadge>
        </div>

        <div
          class="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2"
        >
          <AppIcon name="info" :size="14" class="text-amber-500 shrink-0 mt-0.5" />
          <span>
            Par sécurité, la modification du mot de passe révoque immédiatement toutes vos sessions actives (y compris celle-ci) et impose une reconnexion.
          </span>
        </div>

        <div
          v-if="passwordError"
          role="alert"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
        >
          <AppIcon name="alert-triangle" :size="14" class="text-rose-500 shrink-0" />
          <span>{{ passwordError }}</span>
        </div>

        <form @submit.prevent="handleChangePassword" novalidate class="space-y-3">
          <div class="space-y-1">
            <label
              for="account-current-pwd"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Mot de passe actuel
            </label>
            <div class="relative">
              <input
                id="account-current-pwd"
                v-model="currentPassword"
                :type="showCurrentPassword ? 'text' : 'password'"
                autocomplete="current-password"
                :disabled="isChangingPassword"
                placeholder="••••••••••••"
                class="w-full pl-3.5 pr-10 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
              />
              <button
                type="button"
                @click="showCurrentPassword = !showCurrentPassword"
                aria-label="Afficher ou masquer le mot de passe actuel"
                class="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <AppIcon :name="showCurrentPassword ? 'eye-off' : 'eye'" :size="14" />
              </button>
            </div>
          </div>

          <div class="space-y-1">
            <label
              for="account-new-pwd"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Nouveau mot de passe
            </label>
            <div class="relative">
              <input
                id="account-new-pwd"
                v-model="newPassword"
                :type="showNewPassword ? 'text' : 'password'"
                autocomplete="new-password"
                :disabled="isChangingPassword"
                placeholder="12+ caractères complexes"
                class="w-full pl-3.5 pr-10 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
              />
              <button
                type="button"
                @click="showNewPassword = !showNewPassword"
                aria-label="Afficher ou masquer le nouveau mot de passe"
                class="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <AppIcon :name="showNewPassword ? 'eye-off' : 'eye'" :size="14" />
              </button>
            </div>
          </div>

          <!-- Jauge de robustesse en temps réel -->
          <PasswordStrengthMeter :assessment="passwordStrength" />

          <div class="space-y-1">
            <label
              for="account-confirm-pwd"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Confirmer le nouveau mot de passe
            </label>
            <div class="relative">
              <input
                id="account-confirm-pwd"
                v-model="confirmNewPassword"
                :type="showConfirmNewPassword ? 'text' : 'password'"
                autocomplete="new-password"
                :disabled="isChangingPassword"
                placeholder="Répétez le mot de passe"
                class="w-full pl-3.5 pr-10 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
              />
              <button
                type="button"
                @click="showConfirmNewPassword = !showConfirmNewPassword"
                aria-label="Afficher ou masquer la confirmation"
                class="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <AppIcon :name="showConfirmNewPassword ? 'eye-off' : 'eye'" :size="14" />
              </button>
            </div>
            <p
              v-if="confirmNewPassword.length > 0 && !passwordsMatch"
              class="text-[11px] text-rose-600 dark:text-rose-400"
            >
              Les mots de passe ne correspondent pas.
            </p>
          </div>

          <div class="flex justify-end pt-1">
            <button
              type="submit"
              :disabled="
                isChangingPassword ||
                !currentPassword ||
                !passwordStrength.isValid ||
                !passwordsMatch
              "
              class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
            >
              <AppIcon
                v-if="isChangingPassword"
                name="refresh-cw"
                :size="14"
                class="animate-spin"
              />
              <AppIcon v-else name="lock" :size="14" />
              <span>{{ isChangingPassword ? "Mise à jour..." : "Changer le mot de passe" }}</span>
            </button>
          </div>
        </form>
      </section>

      <!-- 3. Double Authentification (2FA TOTP) -->
      <section
        class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4"
      >
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 gap-2">
          <div class="flex items-center gap-2">
            <AppIcon name="qr-code" :size="16" class="text-rose-500" />
            <h3 class="text-base font-bold text-slate-900 dark:text-white">
              Double Authentification (2FA TOTP)
            </h3>
          </div>
          <AppBadge
            :variant="user?.twoFactorEnabled ? 'success' : 'neutral'"
            size="xs"
          >
            {{ user?.twoFactorEnabled ? "Activée" : "Désactivée" }}
          </AppBadge>
        </div>

        <div
          v-if="twoFactorError"
          role="alert"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
        >
          <AppIcon name="alert-triangle" :size="14" class="text-rose-500 shrink-0" />
          <span>{{ twoFactorError }}</span>
        </div>

        <!-- Codes de secours à usage unique affichés une seule fois après confirmation -->
        <div
          v-if="oneTimeBackupCodes.length > 0"
          class="rounded-xl border-2 border-amber-500/50 bg-amber-500/10 p-4 space-y-3"
        >
          <div class="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AppIcon name="shield-alert" :size="18" class="text-amber-500 shrink-0 mt-0.5" />
            <div class="space-y-1">
              <p class="font-bold">Codes de secours à usage unique (affichage unique)</p>
              <p class="opacity-90">
                Ces codes ne seront plus jamais affichés après fermeture de cet encart. Enregistrez-les immédiatement dans votre gestionnaire de mots de passe.
              </p>
            </div>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div
              v-for="code in oneTimeBackupCodes"
              :key="code"
              class="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0B0E14] border border-amber-500/30 text-center font-mono text-xs font-bold tracking-wider text-slate-900 dark:text-white tabular-nums select-all"
            >
              {{ code }}
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              @click="handleCopyAllBackupCodes"
              class="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-500/40 hover:bg-amber-500/10 text-xs font-semibold text-amber-900 dark:text-amber-200 inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <AppIcon name="copy" :size="13" />
              <span>Copier tous les codes</span>
            </button>

            <div class="flex flex-wrap items-center gap-3">
              <label class="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  v-model="backupCodesSavedAck"
                  type="checkbox"
                  class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span>J'ai sauvegardé ces codes</span>
              </label>

              <button
                type="button"
                :disabled="!backupCodesSavedAck"
                @click="handleDismissBackupCodes"
                class="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold cursor-pointer transition"
              >
                Fermer après sauvegarde
              </button>
            </div>
          </div>
        </div>

        <!-- Cas 1 : 2FA déjà activée -->
        <div v-else-if="user?.twoFactorEnabled" class="space-y-4">
          <div
            class="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5"
          >
            <AppIcon name="shield-check" :size="18" class="text-emerald-500 shrink-0 mt-0.5" />
            <div class="space-y-1">
              <p class="font-semibold">Votre compte est protégé par 2FA TOTP.</p>
              <p class="opacity-90">
                Un code temporaire à 6 chiffres (ou un code de secours) est requis à chaque connexion.
              </p>
            </div>
          </div>

          <div class="flex justify-end">
            <button
              type="button"
              @click="openDisable2faModal"
              class="px-3.5 py-2 rounded-xl bg-rose-600/10 hover:bg-rose-600/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <AppIcon name="shield-off" :size="14" />
              <span>Désactiver la 2FA</span>
            </button>
          </div>
        </div>

        <!-- Cas 2 : Setup 2FA en cours (QR Code généré localement) -->
        <div v-else-if="setupSecret && qrDataUrl" class="space-y-4">
          <div class="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
            <img
              :src="qrDataUrl"
              alt="QR Code de configuration 2FA"
              width="220"
              height="220"
              class="w-[180px] h-[180px] sm:w-[200px] sm:h-[200px] rounded-xl bg-white p-2 border border-slate-200 dark:border-slate-700 shrink-0"
            />

            <div class="space-y-3 min-w-0 flex-1 w-full">
              <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Scannez ce QR code généré localement avec votre application (Google Authenticator, 1Password, Bitwarden, Authy) ou saisissez la clé manuellement :
              </p>

              <div class="space-y-1">
                <span class="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Clé secrète Base32
                </span>
                <div class="flex items-center gap-2">
                  <code
                    class="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white break-all select-all"
                  >
                    {{ setupSecret }}
                  </code>
                  <button
                    type="button"
                    @click="handleCopySecret"
                    title="Copier la clé secrète"
                    class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition"
                  >
                    <AppIcon name="copy" :size="13" />
                    <span>Copier</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <form @submit.prevent="handleEnable2faSubmit" novalidate class="space-y-3">
            <div class="space-y-1">
              <label
                for="account-2fa-confirm-code"
                class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Code TOTP à 6 chiffres pour valider
              </label>
              <input
                id="account-2fa-confirm-code"
                v-model="totpConfirmCode"
                type="text"
                inputmode="numeric"
                autocomplete="one-time-code"
                :disabled="isConfirming2fa"
                placeholder="123456"
                class="w-full px-3.5 py-2 text-sm font-mono tracking-widest rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
              />
            </div>

            <div class="flex items-center justify-end gap-2">
              <button
                type="button"
                @click="handleCancel2faSetup"
                :disabled="isConfirming2fa"
                class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
              >
                Annuler
              </button>
              <button
                type="submit"
                :disabled="isConfirming2fa || !totpConfirmCode.trim()"
                class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition shadow-xs"
              >
                <AppIcon v-if="isConfirming2fa" name="refresh-cw" :size="14" class="animate-spin" />
                <AppIcon v-else name="shield-check" :size="14" />
                <span>{{ isConfirming2fa ? "Activation..." : "Activer la 2FA" }}</span>
              </button>
            </div>
          </form>
        </div>

        <!-- Cas 3 : 2FA non configurée -->
        <div v-else class="space-y-4">
          <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Ajoutez une seconde couche de sécurité via code TOTP (RFC 6238). Le QR code est généré localement dans votre navigateur sans aucun appel externe.
          </p>
          <div class="flex justify-end">
            <button
              type="button"
              :disabled="isBeginning2fa"
              @click="handleBegin2fa"
              class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition shadow-xs"
            >
              <AppIcon v-if="isBeginning2fa" name="refresh-cw" :size="14" class="animate-spin" />
              <AppIcon v-else name="qr-code" :size="14" />
              <span>{{ isBeginning2fa ? "Préparation..." : "Configurer la 2FA" }}</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 4. Préférences Notifications Web & Seuils Journaliers -->
      <section
        class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4"
      >
        <div class="flex flex-wrap items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 gap-2">
          <div class="flex items-center gap-2">
            <AppIcon name="bell" :size="16" class="text-rose-500" />
            <h3 class="text-base font-bold text-slate-900 dark:text-white">
              Notifications Web & Seuils
            </h3>
          </div>
          <AppBadge :variant="permissionBadgeInfo.variant" size="xs">
            {{ permissionBadgeInfo.label }}
          </AppBadge>
        </div>

        <div
          class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-xs"
        >
          <div class="text-slate-600 dark:text-slate-300">
            Testez et autorisez les alertes natives du navigateur sur ce poste.
          </div>
          <button
            type="button"
            @click="handleRequestBrowserNotifications"
            class="px-3 py-1.5 rounded-xl bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 dark:text-blue-400 border border-blue-500/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition shrink-0"
          >
            <AppIcon name="bell" :size="13" />
            <span>Activer / Tester dans ce navigateur</span>
          </button>
        </div>

        <div
          v-if="notifPrefsError"
          role="alert"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
        >
          <AppIcon name="alert-triangle" :size="14" class="text-rose-500 shrink-0" />
          <span>{{ notifPrefsError }}</span>
        </div>

        <form @submit.prevent="handleSaveNotificationPrefs" novalidate class="space-y-4">
          <div class="space-y-2.5">
            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Push navigateur
                </div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400">
                  Affiche une notification système lors des événements sélectionnés
                </div>
              </div>
              <AppToggle v-model="notifDraft.browserPushEnabled" size="sm" />
            </div>

            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Uniquement si l'onglet est masqué
                </div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400">
                  Évite les doublons lorsque vous consultez déjà le terminal
                </div>
              </div>
              <AppToggle v-model="notifDraft.onlyWhenTabHidden" size="sm" />
            </div>

            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-1.5">
                <AppIcon name="volume-2" :size="14" class="text-slate-400" />
                <span class="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Alertes sonores
                </span>
              </div>
              <AppToggle v-model="notifDraft.soundEnabled" size="sm" />
            </div>
          </div>

          <div class="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Événements suivis
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div
                v-for="item in notificationEventToggles"
                :key="item.key"
                class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50/70 dark:bg-[#0B0E14] border border-slate-200/70 dark:border-slate-800"
              >
                <span class="text-xs text-slate-700 dark:text-slate-300">{{ item.label }}</span>
                <AppToggle v-model="notifDraft[item.key]" size="sm" />
              </div>
            </div>
          </div>

          <div class="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-3">
            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Résumé journalier automatique (UTC)
                </div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400">
                  Bilan quotidien envoyé à l'heure UTC définie
                </div>
              </div>
              <AppToggle v-model="notifDraft.dailySummaryEnabled" size="sm" />
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div class="space-y-1">
                <label
                  for="notif-hour-utc"
                  class="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Heure UTC (0-23)
                </label>
                <input
                  id="notif-hour-utc"
                  v-model.number="notifDraft.dailySummaryHourUtc"
                  type="number"
                  min="0"
                  max="23"
                  step="1"
                  :disabled="!notifDraft.dailySummaryEnabled"
                  class="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white disabled:opacity-50"
                />
              </div>

              <div class="space-y-1">
                <label
                  for="notif-min-utc"
                  class="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Minute UTC (0-59)
                </label>
                <input
                  id="notif-min-utc"
                  v-model.number="notifDraft.dailySummaryMinuteUtc"
                  type="number"
                  min="0"
                  max="59"
                  step="1"
                  :disabled="!notifDraft.dailySummaryEnabled"
                  class="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white disabled:opacity-50"
                />
              </div>

              <div class="space-y-1">
                <label
                  for="notif-gain-alert"
                  class="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Seuil gain ($/j)
                </label>
                <input
                  id="notif-gain-alert"
                  v-model.number="notifDraft.dailyGainAlertUsdc"
                  type="number"
                  min="0"
                  step="any"
                  class="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
                />
              </div>

              <div class="space-y-1">
                <label
                  for="notif-loss-alert"
                  class="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Seuil perte ($/j)
                </label>
                <input
                  id="notif-loss-alert"
                  v-model.number="notifDraft.dailyLossAlertUsdc"
                  type="number"
                  min="0"
                  step="any"
                  class="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <p class="text-[11px] text-slate-400">
              Laissez 0 $ sur un seuil journalier pour désactiver l'alerte correspondante.
            </p>
          </div>

          <div class="flex justify-end pt-1">
            <button
              type="submit"
              :disabled="isSavingNotifPrefs"
              class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition shadow-xs"
            >
              <AppIcon
                v-if="isSavingNotifPrefs"
                name="refresh-cw"
                :size="14"
                class="animate-spin"
              />
              <AppIcon v-else name="save" :size="14" />
              <span>{{ isSavingNotifPrefs ? "Enregistrement..." : "Enregistrer les préférences" }}</span>
            </button>
          </div>
        </form>
      </section>
    </div>

    <!-- 5. Sessions actives & révocation -->
    <section
      class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4"
    >
      <div class="flex flex-wrap items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 gap-3">
        <div class="flex items-center gap-2">
          <AppIcon name="monitor" :size="16" class="text-rose-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white">
            Sessions actives
          </h3>
          <AppBadge variant="neutral" size="xs">{{ sessions.length }}</AppBadge>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            :disabled="isLoadingSessions"
            @click="loadSessions()"
            class="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <AppIcon
              name="refresh-cw"
              :size="13"
              :class="isLoadingSessions ? 'animate-spin' : ''"
            />
            <span>Actualiser</span>
          </button>

          <button
            type="button"
            :disabled="otherSessionsCount === 0 || isRevokingSession"
            @click="revokeOthersModalOpen = true"
            class="px-3 py-1.5 rounded-xl bg-rose-600/10 hover:bg-rose-600/20 disabled:opacity-40 disabled:cursor-not-allowed text-rose-600 dark:text-rose-400 border border-rose-500/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <AppIcon name="log-out" :size="13" />
            <span>Révoquer toutes les autres sessions ({{ otherSessionsCount }})</span>
          </button>
        </div>
      </div>

      <div
        v-if="sessionsError"
        role="alert"
        class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
      >
        <AppIcon name="alert-triangle" :size="14" class="text-rose-500 shrink-0" />
        <span>{{ sessionsError }}</span>
      </div>

      <div
        v-if="!isLoadingSessions && sortedSessions.length === 0"
        class="text-center py-8 text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl"
      >
        Aucune session active détectée.
      </div>

      <div v-else class="space-y-2.5">
        <div
          v-for="sess in sortedSessions"
          :key="sess.sessionId"
          :class="[
            'rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition',
            sess.isCurrent
              ? 'border-emerald-500/40 bg-emerald-500/[0.04]'
              : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0E14]',
          ]"
        >
          <div class="space-y-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <AppIcon
                :name="sess.isCurrent ? 'smartphone' : 'monitor'"
                :size="14"
                :class="sess.isCurrent ? 'text-emerald-500' : 'text-slate-400'"
              />
              <span class="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                {{ sess.ipAddress || "IP inconnue" }}
              </span>
              <AppBadge v-if="sess.isCurrent" variant="success" size="xs" dot>
                Session actuelle
              </AppBadge>
            </div>
            <div
              class="text-[11px] text-slate-600 dark:text-slate-300 truncate"
              :title="sess.userAgent || undefined"
            >
              {{ summarizeUserAgent(sess.userAgent) }}
            </div>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-400 tabular-nums">
              <span>Dernière activité : {{ formatTimestampDateTime(sess.lastSeenAt) }}</span>
              <span>Expire le : {{ formatTimestampDateTime(sess.expiresAt) }}</span>
            </div>
          </div>

          <div class="flex items-center justify-end shrink-0">
            <span
              v-if="sess.isCurrent"
              class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 px-2.5 py-1"
            >
              Session en cours
            </span>
            <button
              v-else
              type="button"
              @click="promptRevokeSession(sess)"
              class="px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <AppIcon name="trash" :size="13" />
              <span>Révoquer</span>
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Modale de confirmation : désactivation 2FA -->
    <AppConfirmModal
      :open="disableModalOpen"
      title="Désactiver la double authentification"
      subtitle="Validation sécurisée requise"
      message="La désactivation du TOTP réduit la protection de votre compte. Confirmez votre identité avec votre mot de passe et un code 2FA valide."
      confirm-label="Désactiver la 2FA"
      tone="danger"
      icon="shield-alert"
      :loading="isDisabling2fa"
      @cancel="closeDisable2faModal"
      @close="closeDisable2faModal"
      @confirm="handleExecuteDisable2fa"
    >
      <div class="space-y-3">
        <div
          v-if="disableError"
          role="alert"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          {{ disableError }}
        </div>

        <div class="space-y-1">
          <label
            for="disable-2fa-password"
            class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Mot de passe actuel
          </label>
          <input
            id="disable-2fa-password"
            v-model="disablePassword"
            type="password"
            autocomplete="current-password"
            :disabled="isDisabling2fa"
            placeholder="••••••••••••"
            class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
          />
        </div>

        <div class="space-y-1">
          <label
            for="disable-2fa-code"
            class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Code TOTP ou code de secours
          </label>
          <input
            id="disable-2fa-code"
            v-model="disableCode"
            type="text"
            autocomplete="one-time-code"
            :disabled="isDisabling2fa"
            placeholder="123456 ou XXXX-XXXX"
            class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
          />
        </div>
      </div>
    </AppConfirmModal>

    <!-- Modale de confirmation : révoquer une session -->
    <AppConfirmModal
      :open="sessionPendingRevoke !== null"
      title="Révoquer cette session"
      message="L'appareil associé sera immédiatement déconnecté et devra s'authentifier à nouveau."
      :details="
        sessionPendingRevoke
          ? `IP : ${sessionPendingRevoke.ipAddress || 'Inconnue'} · ${summarizeUserAgent(sessionPendingRevoke.userAgent)}`
          : undefined
      "
      confirm-label="Révoquer la session"
      tone="warning"
      :loading="isRevokingSession"
      @cancel="cancelRevokeSession"
      @close="cancelRevokeSession"
      @confirm="executeRevokeSession"
    />

    <!-- Modale de confirmation : révoquer toutes les autres sessions -->
    <AppConfirmModal
      :open="revokeOthersModalOpen"
      title="Révoquer toutes les autres sessions"
      :message="`Confirmez-vous la fermeture immédiate de ${otherSessionsCount} autre(s) session(s) active(s) ?`"
      details="Votre session actuelle restera ouverte."
      confirm-label="Tout révoquer"
      tone="danger"
      :loading="isRevokingSession"
      @cancel="cancelRevokeOthers"
      @close="cancelRevokeOthers"
      @confirm="executeRevokeOtherSessions"
    />
  </div>
</template>
