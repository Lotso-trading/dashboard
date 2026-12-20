import { formatDisplayVersion } from "@lotso-trading/shared";
import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";
import "./style.css";
import { getDashboardVersion } from "./stores/use-system.store.ts";
import { useToastsStore } from "./stores/use-toasts.store.ts";
import { installGlobalErrorHandlers } from "./utils/global-error-handler.ts";

export function bootstrapDashboard(): void {
    console.info(`[Lotso Dashboard] Démarrage ${formatDisplayVersion(getDashboardVersion())}`);
    const app = createApp(App);
    const pinia = createPinia();
    app.use(pinia);

    const toastsStore = useToastsStore(pinia);
    installGlobalErrorHandlers(
        ({ title, message }) => {
            toastsStore.pushToast({
                tone: "error",
                title,
                message,
            });
        },
        globalThis as unknown as Parameters<typeof installGlobalErrorHandlers>[1],
        app
    );

    app.mount("#app");
}

if (typeof document !== "undefined") {
    bootstrapDashboard();
}
