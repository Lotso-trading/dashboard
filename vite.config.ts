import fs from "node:fs";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { parseDenoJsonVersion } from "../../packages/shared/src/utils/version.ts";

function readDashboardVersion(): string {
    try {
        const raw = fs.readFileSync(new URL("./deno.json", import.meta.url), "utf-8");
        return parseDenoJsonVersion(raw, "1.0.0");
    } catch {
        return "1.0.0";
    }
}

export default defineConfig({
    plugins: [vue()],
    resolve: {
        alias: {
            "@lotso-trading/shared": fileURLToPath(
                new URL("../../packages/shared/src/index.ts", import.meta.url)
            ),
        },
    },
    define: {
        __DASHBOARD_VERSION__: JSON.stringify(readDashboardVersion()),
    },
    server: {
        port: 5173,
        host: "0.0.0.0",
        proxy: {
            "/api": {
                target: "http://localhost:3000",
                changeOrigin: true,
            },
            "/ws": {
                target: "ws://localhost:3000",
                ws: true,
            },
        },
    },
});
