import type { LoginInput, SetupAdminInput, UserProfile, UserRole } from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { computed, getCurrentScope, onScopeDispose, ref } from "vue";
import {
    type AuthLoginSuccessResult,
    type AuthRefreshResult,
    api,
    isDefinitiveAuthError,
} from "../api/http-client.ts";
import { wsClient } from "../api/websocket-client.ts";
import {
    isLoginLocation,
    LOGIN_HASH,
    resolveCancelLoginHash,
    sanitizeReturnToHash,
} from "../utils/navigation-permissions.ts";

export interface PendingTwoFactorChallenge {
    challengeToken: string;
    expiresAt: number;
}

export type LoginNotice = "expired" | "protected" | null;

export const SESSION_HINT_KEY = "lotso_has_session";

const MAX_TIMEOUT_MS = 2_147_483_647;
const MIN_PROACTIVE_DELAY_MS = 5_000;
const MAX_PROACTIVE_LEAD_MS = 120_000;
const MIN_PROACTIVE_LEAD_MS = 15_000;
const TRANSIENT_RETRY_DELAY_MS = 30_000;

export function computeProactiveRefreshDelayMs(
    expiresAtMs: number,
    nowMs: number = Date.now()
): number {
    const remainingMs = expiresAtMs - nowMs;
    const leadMs = Math.min(
        MAX_PROACTIVE_LEAD_MS,
        Math.max(MIN_PROACTIVE_LEAD_MS, Math.round(remainingMs * 0.2))
    );
    const rawDelay = remainingMs - leadMs;
    return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_PROACTIVE_DELAY_MS, rawDelay));
}

function parseExpiryTimestamp(value: number | string | null | undefined): number | null {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === "string" && value.trim().length > 0) {
        const parsed = Date.parse(value);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
}

function parseIsoExpiry(value: number | string | null | undefined): string | null {
    if (typeof value === "string" && value.trim().length > 0) {
        return value;
    }
    if (typeof value === "number" && Number.isFinite(value)) {
        return new Date(value).toISOString();
    }
    return null;
}

function setSessionHint(active: boolean): void {
    try {
        if (typeof localStorage === "undefined") return;
        if (active) {
            localStorage.setItem(SESSION_HINT_KEY, "1");
        } else {
            localStorage.removeItem(SESSION_HINT_KEY);
        }
    } catch (_err: unknown) {
        // Stockage local indisponible (ex: mode privé strict)
    }
}

function hasSessionHint(): boolean {
    try {
        if (typeof localStorage === "undefined") return false;
        return localStorage.getItem(SESSION_HINT_KEY) === "1";
    } catch (_err: unknown) {
        return false;
    }
}

function navigateToHash(targetHash: string): void {
    if (typeof window === "undefined") return;
    const normalized = targetHash.startsWith("#") ? targetHash : `#${targetHash}`;
    const pathname = window.location.pathname.trim().toLowerCase().replace(/\/+$/, "") || "/";
    if (pathname === "/login") {
        window.history.replaceState(null, "", `/${normalized}`);
        if (window.location.hash !== normalized) {
            window.location.hash = normalized;
        }
        return;
    }
    if (window.location.hash !== normalized) {
        window.location.hash = normalized;
    }
}

export const useAuthStore = defineStore("auth", () => {
    const isAuthenticated = ref(false);
    const isCheckingSession = ref(true);
    const isLoggingIn = ref(false);
    const error = ref<string | null>(null);
    const expiresAt = ref<number | null>(null);
    const refreshExpiresAt = ref<string | null>(null);
    const setupRequired = ref(false);
    const pending2faChallenge = ref<PendingTwoFactorChallenge | null>(null);
    const twoFactorSetupRequired = ref(false);
    const user = ref<UserProfile | null>(null);
    const loginPageOpen = ref(false);
    const returnToHash = ref<string | null>(null);
    const loginNotice = ref<LoginNotice>(null);

    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    let inFlightRefresh: Promise<boolean> | null = null;
    let sessionEpoch = 0;

    const userRole = computed<UserRole | null>(() =>
        isAuthenticated.value ? (user.value?.role ?? null) : null
    );
    const role = computed<UserRole | null>(() => userRole.value);

    function clearRefreshTimer(): void {
        if (refreshTimer !== null) {
            clearTimeout(refreshTimer);
            refreshTimer = null;
        }
    }

    function scheduleProactiveRefresh(): void {
        clearRefreshTimer();
        if (!isAuthenticated.value || expiresAt.value === null) return;
        const delayMs = computeProactiveRefreshDelayMs(expiresAt.value);
        refreshTimer = setTimeout(() => {
            refreshTimer = null;
            if (!isAuthenticated.value) return;
            void refreshSession().catch(() => {
                // Erreur transitoire gérée par scheduleTransientRetry()
            });
        }, delayMs);
    }

    function scheduleTransientRetry(): void {
        clearRefreshTimer();
        if (!isAuthenticated.value) return;
        refreshTimer = setTimeout(() => {
            refreshTimer = null;
            if (!isAuthenticated.value) return;
            void refreshSession().catch(() => {
                // Conserve la session et replanifie si toujours authentifié
            });
        }, TRANSIENT_RETRY_DELAY_MS);
    }

    function handleVisibilityChange(): void {
        if (typeof document === "undefined" || document.visibilityState !== "visible") return;
        if (!isAuthenticated.value || expiresAt.value === null) return;
        if (expiresAt.value - Date.now() < MAX_PROACTIVE_LEAD_MS) {
            void refreshSession().catch(() => {
                // Erreur transitoire gérée par scheduleTransientRetry()
            });
        }
    }

    if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
        document.addEventListener("visibilitychange", handleVisibilityChange);
        if (getCurrentScope()) {
            onScopeDispose(() => {
                clearRefreshTimer();
                document.removeEventListener("visibilitychange", handleVisibilityChange);
            });
        }
    } else if (getCurrentScope()) {
        onScopeDispose(() => {
            clearRefreshTimer();
        });
    }

    api.setOnUnauthorized(() => {
        markSessionExpired();
    });

    api.setRefreshHandler(async () => {
        if (!isAuthenticated.value && !hasSessionHint()) {
            return false;
        }
        return await refreshSession();
    });

    wsClient.setOnUnauthorized(async () => {
        if (!isAuthenticated.value) {
            return false;
        }
        return await refreshSession();
    });

    function clearAuthenticatedState(nextError: string | null = null): void {
        isAuthenticated.value = false;
        user.value = null;
        expiresAt.value = null;
        refreshExpiresAt.value = null;
        pending2faChallenge.value = null;
        twoFactorSetupRequired.value = false;
        error.value = nextError;
    }

    function applyLoginSuccess(res: AuthLoginSuccessResult): void {
        sessionEpoch++;
        const nextExpiresAt = parseExpiryTimestamp(res.expiresAt);
        const nextRefreshExpiresAt = parseIsoExpiry(res.refreshExpiresAt);
        const destinationHash = sanitizeReturnToHash(returnToHash.value);

        isAuthenticated.value = true;
        setupRequired.value = false;
        user.value = res.user;
        expiresAt.value = nextExpiresAt;
        refreshExpiresAt.value = nextRefreshExpiresAt;
        pending2faChallenge.value = null;
        twoFactorSetupRequired.value = Boolean(res.twoFactorSetupRequired);
        loginPageOpen.value = false;
        returnToHash.value = null;
        loginNotice.value = null;
        error.value = null;
        setSessionHint(true);
        scheduleProactiveRefresh();

        if (
            typeof window !== "undefined" &&
            isLoginLocation(window.location.hash, window.location.pathname)
        ) {
            navigateToHash(destinationHash);
        }

        wsClient.reconnectWithSession({ onlyIfActive: true });
    }

    function applyRefreshSuccess(res: AuthRefreshResult): void {
        const nextExpiresAt = parseExpiryTimestamp(res.expiresAt);
        const nextRefreshExpiresAt = parseIsoExpiry(res.refreshExpiresAt);

        isAuthenticated.value = true;
        setupRequired.value = false;
        user.value = res.user;
        expiresAt.value = nextExpiresAt;
        refreshExpiresAt.value = nextRefreshExpiresAt;
        pending2faChallenge.value = null;
        twoFactorSetupRequired.value = Boolean(res.twoFactorSetupRequired);
        error.value = null;
        setSessionHint(true);
        scheduleProactiveRefresh();
        wsClient.reconnectWithSession({ onlyIfActive: true });
    }

    function openLoginPage(returnTo?: string, options?: { notice?: LoginNotice }): void {
        const explicitReturnTo = returnTo?.trim();
        if (explicitReturnTo && explicitReturnTo.toLowerCase() !== LOGIN_HASH) {
            returnToHash.value = sanitizeReturnToHash(explicitReturnTo);
        } else if (!loginPageOpen.value && typeof window !== "undefined") {
            const currentHash = window.location.hash.trim();
            if (currentHash && currentHash.toLowerCase() !== LOGIN_HASH) {
                returnToHash.value = sanitizeReturnToHash(currentHash);
            }
        }

        if (options?.notice !== undefined) {
            loginNotice.value = options.notice;
        } else if (error.value?.includes("expiré")) {
            loginNotice.value = "expired";
        } else if (!loginPageOpen.value) {
            loginNotice.value = null;
        }

        loginPageOpen.value = true;

        if (
            typeof window !== "undefined" &&
            !isLoginLocation(window.location.hash, window.location.pathname)
        ) {
            navigateToHash(LOGIN_HASH);
        }
    }

    function closeLoginPage(navigateBack = true): void {
        const targetHash = isAuthenticated.value
            ? sanitizeReturnToHash(returnToHash.value)
            : resolveCancelLoginHash(returnToHash.value);

        loginPageOpen.value = false;
        pending2faChallenge.value = null;
        error.value = null;
        loginNotice.value = null;
        returnToHash.value = null;

        if (navigateBack) {
            navigateToHash(targetHash);
        }
    }

    function syncLoginRouteFromLocation(): void {
        if (typeof window === "undefined") return;
        const onLoginRoute = isLoginLocation(window.location.hash, window.location.pathname);
        if (onLoginRoute) {
            if (isAuthenticated.value && !isCheckingSession.value) {
                closeLoginPage(true);
                return;
            }
            loginPageOpen.value = true;
            return;
        }
        if (loginPageOpen.value) {
            loginPageOpen.value = false;
            pending2faChallenge.value = null;
            error.value = null;
            loginNotice.value = null;
            returnToHash.value = null;
        }
    }

    function cancelTwoFactorChallenge(): void {
        pending2faChallenge.value = null;
        error.value = null;
    }

    function setUserProfile(profile: UserProfile): void {
        user.value = profile;
        if (profile.twoFactorEnabled) {
            twoFactorSetupRequired.value = false;
        }
    }

    async function refreshSetupStatus(): Promise<boolean> {
        try {
            const status = await api.getSetupStatus();
            setupRequired.value = Boolean(status.setupRequired);
        } catch (_err: unknown) {
            // Conserve l'état courant si l'API est temporairement injoignable
        }
        return setupRequired.value;
    }

    async function refreshSession(): Promise<boolean> {
        if (inFlightRefresh) {
            return await inFlightRefresh;
        }

        const requestEpoch = sessionEpoch;
        let currentPromise: Promise<boolean> | null = null;
        currentPromise = (async (): Promise<boolean> => {
            try {
                const res = await api.refreshSession();
                if (requestEpoch !== sessionEpoch) {
                    return false;
                }
                applyRefreshSuccess(res);
                return true;
            } catch (err: unknown) {
                if (requestEpoch !== sessionEpoch) {
                    return false;
                }
                if (isDefinitiveAuthError(err)) {
                    setSessionHint(false);
                    clearRefreshTimer();
                    if (isAuthenticated.value) {
                        markSessionExpired();
                    } else {
                        clearAuthenticatedState(null);
                    }
                    return false;
                }
                // Erreur réseau / 5xx transitoire : zéro déconnexion forcée
                if (isAuthenticated.value) {
                    scheduleTransientRetry();
                }
                throw err;
            } finally {
                if (inFlightRefresh === currentPromise) {
                    inFlightRefresh = null;
                }
            }
        })();

        inFlightRefresh = currentPromise;
        return await currentPromise;
    }

    async function checkSession(): Promise<boolean> {
        isCheckingSession.value = true;
        try {
            const session = await api.getAuthSession();
            setupRequired.value = Boolean(session.setupRequired);
            const authenticated = Boolean(session.authenticated);
            if (authenticated) {
                const sessionWithRefresh = session as typeof session & {
                    refreshExpiresAt?: string | number | null;
                };
                isAuthenticated.value = true;
                user.value = session.user ?? null;
                expiresAt.value = parseExpiryTimestamp(session.expiresAt ?? null);
                refreshExpiresAt.value = parseIsoExpiry(sessionWithRefresh.refreshExpiresAt);
                pending2faChallenge.value = null;
                twoFactorSetupRequired.value = Boolean(session.twoFactorSetupRequired);
                error.value = null;
                setSessionHint(true);
                scheduleProactiveRefresh();
            } else if (hasSessionHint()) {
                try {
                    const refreshed = await refreshSession();
                    if (refreshed) {
                        return true;
                    }
                } catch (_refreshErr: unknown) {
                    // Réseau transitoire au démarrage : conserve l'indice pour la prochaine tentative
                    clearRefreshTimer();
                    clearAuthenticatedState(null);
                }
            } else {
                clearRefreshTimer();
                clearAuthenticatedState(null);
            }
            return isAuthenticated.value;
        } catch (_err: unknown) {
            clearRefreshTimer();
            clearAuthenticatedState(null);
            return false;
        } finally {
            isCheckingSession.value = false;
        }
    }

    async function setupAdmin(input: SetupAdminInput): Promise<boolean> {
        if (!input.username.trim() || !input.password) {
            error.value = "Veuillez remplir l'identifiant et le mot de passe administrateur.";
            return false;
        }
        isLoggingIn.value = true;
        error.value = null;
        try {
            const res = await api.setupAdmin(input);
            applyLoginSuccess(res);
            return true;
        } catch (err: unknown) {
            clearRefreshTimer();
            clearAuthenticatedState(
                err instanceof Error ? err.message : "Échec de la configuration initiale."
            );
            return false;
        } finally {
            isLoggingIn.value = false;
        }
    }

    async function login(input: LoginInput): Promise<boolean> {
        if (!input.username.trim() || !input.password) {
            error.value = "Veuillez saisir votre identifiant et votre mot de passe.";
            return false;
        }
        isLoggingIn.value = true;
        error.value = null;
        try {
            const res = await api.login(input);
            if (res.requiresTwoFactor) {
                clearRefreshTimer();
                isAuthenticated.value = false;
                user.value = null;
                expiresAt.value = null;
                refreshExpiresAt.value = null;
                pending2faChallenge.value = {
                    challengeToken: res.challengeToken,
                    expiresAt: res.expiresAt,
                };
                return false;
            }
            applyLoginSuccess(res);
            return true;
        } catch (err: unknown) {
            clearRefreshTimer();
            clearAuthenticatedState(
                err instanceof Error ? err.message : "Échec de l'authentification."
            );
            return false;
        } finally {
            isLoggingIn.value = false;
        }
    }

    async function verifyTwoFactor(code: string): Promise<boolean> {
        const challenge = pending2faChallenge.value;
        if (!challenge) {
            error.value = "Aucun challenge 2FA en attente.";
            return false;
        }
        const trimmedCode = code.trim();
        if (!trimmedCode) {
            error.value = "Veuillez saisir votre code 2FA.";
            return false;
        }

        isLoggingIn.value = true;
        error.value = null;
        try {
            const res = await api.verifyTwoFactor({
                challengeToken: challenge.challengeToken,
                code: trimmedCode,
            });
            applyLoginSuccess(res);
            return true;
        } catch (err: unknown) {
            error.value = err instanceof Error ? err.message : "Code 2FA invalide.";
            return false;
        } finally {
            isLoggingIn.value = false;
        }
    }

    async function logout(): Promise<void> {
        sessionEpoch++;
        clearRefreshTimer();
        setSessionHint(false);
        inFlightRefresh = null;
        try {
            await api.logout();
        } catch (_err: unknown) {
            // Déconnexion locale maintenue même si l'API est injoignable
        } finally {
            clearRefreshTimer();
            clearAuthenticatedState(null);
            api.setBearerToken(null);
            wsClient.reconnectWithSession({ onlyIfActive: true });
        }
    }

    function markSessionExpired(): void {
        if (!isAuthenticated.value) return;
        sessionEpoch++;
        setSessionHint(false);
        clearRefreshTimer();
        clearAuthenticatedState("Votre session a expiré. Veuillez vous reconnecter.");
        api.setBearerToken(null);
        wsClient.reconnectWithSession({ onlyIfActive: true });
    }

    return {
        isAuthenticated,
        isCheckingSession,
        isLoggingIn,
        error,
        expiresAt,
        refreshExpiresAt,
        setupRequired,
        pending2faChallenge,
        twoFactorSetupRequired,
        user,
        role,
        userRole,
        loginPageOpen,
        returnToHash,
        loginNotice,
        openLoginPage,
        closeLoginPage,
        syncLoginRouteFromLocation,
        cancelTwoFactorChallenge,
        setUserProfile,
        refreshSetupStatus,
        refreshSession,
        clearRefreshTimer,
        checkSession,
        setupAdmin,
        login,
        verifyTwoFactor,
        logout,
        markSessionExpired,
    };
});
