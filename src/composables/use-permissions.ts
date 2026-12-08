import { computed } from "vue";
import { useAuthStore } from "../stores/use-auth.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";

export function usePermissions() {
    const authStore = useAuthStore();
    const toastsStore = useToastsStore();

    const isAuthenticated = computed(() => authStore.isAuthenticated);
    const role = computed(() => authStore.userRole);
    const canOperate = computed(() => role.value === "ADMIN" || role.value === "OPERATOR");
    const canAdmin = computed(() => role.value === "ADMIN");
    const canViewLogs = computed(() => canOperate.value);
    const isReadOnly = computed(() => !canOperate.value);

    function requireAction(actionLabel?: string): boolean {
        if (canOperate.value) {
            return true;
        }

        if (!authStore.isAuthenticated) {
            toastsStore.pushToast({
                tone: "info",
                title: "Connexion requise",
                message: actionLabel
                    ? `Connectez-vous pour ${actionLabel}.`
                    : "Connectez-vous pour effectuer cette action.",
            });
            authStore.openLoginModal();
            return false;
        }

        toastsStore.pushToast({
            tone: "warning",
            title: "Accès en lecture seule",
            message: actionLabel
                ? `Action réservée aux opérateurs et administrateurs (${actionLabel}).`
                : "Action réservée aux opérateurs et administrateurs",
        });
        return false;
    }

    function requireAdmin(actionLabel?: string): boolean {
        if (canAdmin.value) {
            return true;
        }

        if (!authStore.isAuthenticated) {
            toastsStore.pushToast({
                tone: "info",
                title: "Connexion administrateur requise",
                message: actionLabel
                    ? `Connectez-vous en tant qu'administrateur pour ${actionLabel}.`
                    : "Connectez-vous en tant qu'administrateur pour effectuer cette action.",
            });
            authStore.openLoginModal();
            return false;
        }

        toastsStore.pushToast({
            tone: "warning",
            title: "Action réservée aux administrateurs",
            message: actionLabel
                ? `Seul un administrateur peut ${actionLabel}.`
                : "Privilèges administrateur requis pour cette action.",
        });
        return false;
    }

    return {
        isAuthenticated,
        role,
        canOperate,
        canAdmin,
        canViewLogs,
        isReadOnly,
        requireAction,
        requireAdmin,
    };
}
