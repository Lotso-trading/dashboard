import type { LoginInput, SetupAdminInput, UserProfile, UserRole } from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { type AuthLoginSuccessResult, api } from "../api/http-client.ts";
import { wsClient } from "../api/websocket-client.ts";

export interface PendingTwoFactorChallenge {
    challengeToken: string;
    expiresAt: number;
}

export const useAuthStore = defineStore("auth", () => {
    const isAuthenticated = ref(false);
    const isCheckingSession = ref(true);
    const isLoggingIn = ref(false);
    const error = ref<string | null>(null);
    const expiresAt = ref<number | null>(null);
    const setupRequired = ref(false);
    const pending2faChallenge = ref<PendingTwoFactorChallenge | null>(null);
    const twoFactorSetupRequired = ref(false);
    const user = ref<UserProfile | null>(null);
    const loginModalOpen = ref(false);

    const userRole = computed<UserRole | null>(() =>
        isAuthenticated.value ? (user.value?.role ?? null) : null
    );
    const role = computed<UserRole | null>(() => userRole.value);

    api.setOnUnauthorized(() => {
        markSessionExpired();
    });

    function clearAuthenticatedState(nextError: string | null = null): void {
        isAuthenticated.value = false;
        user.value = null;
        expiresAt.value = null;
        pending2faChallenge.value = null;
        twoFactorSetupRequired.value = false;
        error.value = nextError;
    }

    function applyLoginSuccess(res: AuthLoginSuccessResult): void {
        isAuthenticated.value = true;
        setupRequired.value = false;
        user.value = res.user;
        expiresAt.value = res.expiresAt;
        pending2faChallenge.value = null;
        twoFactorSetupRequired.value = Boolean(res.twoFactorSetupRequired);
        loginModalOpen.value = false;
        error.value = null;
        wsClient.reconnectWithSession({ onlyIfActive: true });
    }

    function openLoginModal(): void {
        loginModalOpen.value = true;
    }

    function closeLoginModal(): void {
        loginModalOpen.value = false;
        pending2faChallenge.value = null;
        error.value = null;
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

    async function checkSession(): Promise<boolean> {
        isCheckingSession.value = true;
        try {
            const session = await api.getAuthSession();
            setupRequired.value = Boolean(session.setupRequired);
            const authenticated = Boolean(session.authenticated);
            if (authenticated) {
                isAuthenticated.value = true;
                user.value = session.user ?? null;
                expiresAt.value = session.expiresAt ?? null;
                pending2faChallenge.value = null;
                twoFactorSetupRequired.value = Boolean(session.twoFactorSetupRequired);
                error.value = null;
            } else {
                clearAuthenticatedState(null);
            }
            return isAuthenticated.value;
        } catch (_err: unknown) {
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
                isAuthenticated.value = false;
                user.value = null;
                expiresAt.value = null;
                pending2faChallenge.value = {
                    challengeToken: res.challengeToken,
                    expiresAt: res.expiresAt,
                };
                return false;
            }
            applyLoginSuccess(res);
            return true;
        } catch (err: unknown) {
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
        try {
            await api.logout();
        } catch (_err: unknown) {
            // Déconnexion locale maintenue même si l'API est injoignable
        } finally {
            clearAuthenticatedState(null);
            api.setBearerToken(null);
            wsClient.reconnectWithSession({ onlyIfActive: true });
        }
    }

    function markSessionExpired(): void {
        if (!isAuthenticated.value) return;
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
        setupRequired,
        pending2faChallenge,
        twoFactorSetupRequired,
        user,
        role,
        userRole,
        loginModalOpen,
        openLoginModal,
        closeLoginModal,
        cancelTwoFactorChallenge,
        setUserProfile,
        refreshSetupStatus,
        checkSession,
        setupAdmin,
        login,
        verifyTwoFactor,
        logout,
        markSessionExpired,
    };
});
