import fs from "node:fs";
import { parseDenoJsonVersion } from "@lotso-trading/shared";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

function readDashboardVersion(): string {
    try {
        const raw = fs.readFileSync(new URL("./deno.json", import.meta.url), "utf-8");
        return parseDenoJsonVersion(raw, "1.0.0");
    } catch {
        return "1.0.0";
    }
}

export default defineConfig({
    plugins: [vue(), tailwindcss()],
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
                target: "ws://localhost:3001",
                ws: true,
                changeOrigin: false,
            },
        },
    },
});
