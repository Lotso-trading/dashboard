/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert";
import { createPinia, setActivePinia } from "pinia";
import { api } from "../src/api/http-client.ts";
import { buildDashboardWebSocketUrl } from "../src/api/websocket-client.ts";
import { useAuthStore } from "../src/stores/use-auth.store.ts";

Deno.test("buildDashboardWebSocketUrl - cible /ws en same-origin http/https", () => {
    assertEquals(
        buildDashboardWebSocketUrl({ protocol: "http:", host: "188.245.173.61:5173" }),
        "ws://188.245.173.61:5173/ws"
    );
    assertEquals(
        buildDashboardWebSocketUrl({ protocol: "https:", host: "copy.example.com" }),
        "wss://copy.example.com/ws"
    );
});

Deno.test("HttpClient & useAuthStore - gèrent session HttpOnly, login, logout et 401", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();

    const originalFetch = globalThis.fetch;
    const capturedRequests: Array<{ url: string; init?: RequestInit }> = [];

    try {
        globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
            const urlStr = String(url);
            capturedRequests.push({ url: urlStr, init });

            if (urlStr === "/api/auth/session") {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({ success: true, data: { authenticated: false } }),
                        {
                            status: 200,
                        }
                    )
                );
            }
            if (urlStr === "/api/auth/login") {
                const body = JSON.parse(String(init?.body || "{}")) as { password?: string };
                if (body.password === "valid-pass") {
                    return Promise.resolve(
                        new Response(
                            JSON.stringify({
                                success: true,
                                data: {
                                    authenticated: true,
                                    role: "dashboard",
                                    tokenType: "Bearer",
                                    accessToken: "jwt-token",
                                    expiresAt: Date.now() + 3600_000,
                                },
                            }),
                            { status: 200 }
                        )
                    );
                }
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: false,
                            error: {
                                code: "UnauthorizedException",
                                message: "Mot de passe invalide",
                            },
                        }),
                        { status: 401 }
                    )
                );
            }
            if (urlStr === "/api/auth/logout") {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({ success: true, data: { authenticated: false } }),
                        { status: 200 }
                    )
                );
            }
            if (urlStr === "/api/config") {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: false,
                            error: { code: "UnauthorizedException", message: "Session expirée" },
                        }),
                        { status: 401 }
                    )
                );
            }

            return Promise.resolve(
                new Response(JSON.stringify({ success: true, data: {} }), { status: 200 })
            );
        }) as typeof fetch;

        // 1. Session initiale false
        const initialAuth = await authStore.checkSession();
        assertEquals(initialAuth, false);
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(capturedRequests[0]?.init?.credentials, "include");

        // 2. Mauvais mot de passe -> erreur capturée
        const badLogin = await authStore.login("bad-pass");
        assertEquals(badLogin, false);
        assertEquals(authStore.error, "Mot de passe invalide");

        // 3. Connexion réussie
        const okLogin = await authStore.login("valid-pass");
        assertEquals(okLogin, true);
        assertEquals(authStore.isAuthenticated, true);
        assertEquals(authStore.error, null);

        // 4. Un 401 sur route protégée expire la session côté store
        let threwOn401 = false;
        try {
            await api.getConfig();
        } catch {
            threwOn401 = true;
        }
        assertEquals(threwOn401, true);
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(authStore.error, "Votre session a expiré. Veuillez vous reconnecter.");

        // 5. Reconnexion puis logout propre
        assertEquals(await authStore.login("valid-pass"), true);
        await authStore.logout();
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(authStore.expiresAt, null);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
