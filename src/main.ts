import { formatDisplayVersion } from "@lotso-trading/shared";
import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";
import { getDashboardVersion } from "./stores/use-system.store.ts";

export function bootstrapDashboard(): void {
    console.info(`[Lotso Dashboard] Démarrage ${formatDisplayVersion(getDashboardVersion())}`);
    const app = createApp(App);
    app.use(createPinia());
    app.mount("#app");
}

if (typeof document !== "undefined") {
    bootstrapDashboard();
}
