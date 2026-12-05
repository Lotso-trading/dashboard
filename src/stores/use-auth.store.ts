import { defineStore } from "pinia";
import { ref } from "vue";
import { api } from "../api/http-client.ts";
import { wsClient } from "../api/websocket-client.ts";

export const useAuthStore = defineStore("auth", () => {
    const isAuthenticated = ref(false);
    const isCheckingSession = ref(true);
    const isLoggingIn = ref(false);
    const error = ref<string | null>(null);
    const expiresAt = ref<number | null>(null);

    api.setOnUnauthorized(() => {
        markSessionExpired();
    });

    async function checkSession(): Promise<boolean> {
        isCheckingSession.value = true;
        try {
            const session = await api.getAuthSession();
            isAuthenticated.value = Boolean(session.authenticated);
            expiresAt.value = session.expiresAt ?? null;
            if (isAuthenticated.value) {
                error.value = null;
            }
            return isAuthenticated.value;
        } catch (_err: unknown) {
            isAuthenticated.value = false;
            expiresAt.value = null;
            return false;
        } finally {
            isCheckingSession.value = false;
        }
    }

    async function login(password: string): Promise<boolean> {
        if (!password.trim()) {
            error.value = "Veuillez saisir le mot de passe.";
            return false;
        }
        isLoggingIn.value = true;
        error.value = null;
        try {
            const res = await api.login(password);
            isAuthenticated.value = true;
            expiresAt.value = res.expiresAt;
            return true;
        } catch (err: unknown) {
            isAuthenticated.value = false;
            expiresAt.value = null;
            error.value = err instanceof Error ? err.message : "Échec de l'authentification.";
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
            isAuthenticated.value = false;
            expiresAt.value = null;
            error.value = null;
            api.setBearerToken(null);
            wsClient.disconnect();
        }
    }

    function markSessionExpired(): void {
        if (!isAuthenticated.value) return;
        isAuthenticated.value = false;
        expiresAt.value = null;
        error.value = "Votre session a expiré. Veuillez vous reconnecter.";
        api.setBearerToken(null);
        wsClient.disconnect();
    }

    return {
        isAuthenticated,
        isCheckingSession,
        isLoggingIn,
        error,
        expiresAt,
        checkSession,
        login,
        logout,
        markSessionExpired,
    };
});
