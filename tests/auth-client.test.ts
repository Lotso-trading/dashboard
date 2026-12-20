/// <reference lib="deno.ns" />

import { assertEquals } from "jsr:@std/assert";
import type { UserProfile } from "@lotso-trading/shared";
import { createPinia, setActivePinia } from "pinia";
import { api } from "../src/api/http-client.ts";
import { buildDashboardWebSocketUrl, wsClient } from "../src/api/websocket-client.ts";
import { useAuthStore } from "../src/stores/use-auth.store.ts";

function createTestUserProfile(): UserProfile {
    return {
        id: "user-op-1",
        username: "operator",
        email: "operator@example.com",
        displayName: "Operator",
        role: "OPERATOR",
        isActive: true,
        twoFactorEnabled: false,
        notificationPreferences: {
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
        },
        lastLoginAt: 1_700_000_000_000,
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
    };
}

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

Deno.test("HttpClient - exécute les requêtes via WebSocket RPC quand wsClient est ouvert (0 fetch HTTP)", async () => {
    const originalFetch = globalThis.fetch;
    const originalLocation = (globalThis as unknown as { location?: unknown }).location;
    const originalWebSocket = globalThis.WebSocket;
    let httpCalls = 0;

    class MockBrowserWebSocket {
        static readonly CONNECTING = 0;
        static readonly OPEN = 1;
        static readonly CLOSING = 2;
        static readonly CLOSED = 3;

        readyState = MockBrowserWebSocket.CONNECTING;
        onopen: (() => void) | null = null;
        onmessage: ((evt: { data: string }) => void) | null = null;
        onclose: (() => void) | null = null;
        onerror: (() => void) | null = null;
        sentFrames: string[] = [];

        constructor(public readonly url: string) {
            setTimeout(() => {
                this.readyState = MockBrowserWebSocket.OPEN;
                this.onopen?.();
            }, 0);
        }

        send(raw: string): void {
            this.sentFrames.push(raw);
            const frame = JSON.parse(raw) as {
                event?: string;
                requestId?: string;
                action?: string;
            };
            if (frame.event === "ws:request" && frame.requestId) {
                if (frame.action === "metrics:get") {
                    queueMicrotask(() => {
                        this.onmessage?.({
                            data: JSON.stringify({
                                event: "ws:response",
                                requestId: frame.requestId,
                                ok: true,
                                data: {
                                    totalTradedVolumeUsdc: 250,
                                    totalCopiedTrades: 3,
                                    totalRejectedTrades: 0,
                                    activePositionsCount: 1,
                                    totalInvestedUsdc: 50,
                                    currentPositionsValueUsdc: 60,
                                    unrealizedPnlUsdc: 10,
                                    activeTargetsCount: 2,
                                },
                            }),
                        });
                    });
                } else if (frame.action === "targets:delete") {
                    queueMicrotask(() => {
                        this.onmessage?.({
                            data: JSON.stringify({
                                event: "ws:response",
                                requestId: frame.requestId,
                                ok: false,
                                error: { code: "BAD_REQUEST", message: "ID cible invalide" },
                            }),
                        });
                    });
                }
            }
        }

        close(): void {
            this.readyState = MockBrowserWebSocket.CLOSED;
            this.onclose?.();
        }
    }

    try {
        (globalThis as unknown as { location: { protocol: string; host: string } }).location = {
            protocol: "http:",
            host: "188.245.173.61:5173",
        };
        (globalThis as unknown as { WebSocket: unknown }).WebSocket = MockBrowserWebSocket;
        globalThis.fetch = (() => {
            httpCalls++;
            return Promise.reject(new Error("Ne doit pas appeler fetch HTTP quand WS est ouvert"));
        }) as typeof fetch;

        const connected = await wsClient.connectAndWait(1000);
        assertEquals(connected, true);

        const metrics = await api.getMetrics();
        assertEquals(metrics.totalTradedVolumeUsdc, 250);
        assertEquals(httpCalls, 0);

        let errMsg = "";
        try {
            await api.deleteTarget("bad-id");
        } catch (err: unknown) {
            errMsg = err instanceof Error ? err.message : String(err);
        }
        assertEquals(errMsg, "ID cible invalide");
        assertEquals(httpCalls, 0);
    } finally {
        wsClient.disconnect();
        globalThis.fetch = originalFetch;
        (globalThis as unknown as { WebSocket: unknown }).WebSocket = originalWebSocket;
        if (originalLocation !== undefined) {
            (globalThis as unknown as { location: unknown }).location = originalLocation;
        }
    }
});

Deno.test("HttpClient & useAuthStore - gèrent session HttpOnly, login V2, logout et 401", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();

    const originalFetch = globalThis.fetch;
    const capturedRequests: Array<{ url: string; init?: RequestInit }> = [];
    const testUser = createTestUserProfile();

    try {
        globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
            const urlStr = String(url);
            capturedRequests.push({ url: urlStr, init });

            if (urlStr === "/api/auth/session") {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: true,
                            data: { authenticated: false, setupRequired: false },
                        }),
                        {
                            status: 200,
                        }
                    )
                );
            }
            if (urlStr === "/api/auth/login") {
                const body = JSON.parse(String(init?.body || "{}")) as {
                    username?: string;
                    password?: string;
                };
                if (body.username === "operator" && body.password === "valid-pass") {
                    return Promise.resolve(
                        new Response(
                            JSON.stringify({
                                success: true,
                                data: {
                                    authenticated: true,
                                    requiresTwoFactor: false,
                                    role: "dashboard",
                                    userRole: "OPERATOR",
                                    sessionId: "sess-op-1",
                                    tokenType: "Bearer",
                                    accessToken: "jwt-token",
                                    expiresAt: Date.now() + 3600_000,
                                    user: testUser,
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
                                message: "Identifiant ou mot de passe invalide",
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
        assertEquals(authStore.user, null);
        assertEquals(capturedRequests[0]?.init?.credentials, "include");

        // 1b. Un 401 en invité ne doit pas afficher "Votre session a expiré"
        let guestThrewOn401 = false;
        try {
            await api.getConfig();
        } catch {
            guestThrewOn401 = true;
        }
        assertEquals(guestThrewOn401, true);
        assertEquals(authStore.error, null);

        // 2. Mauvais mot de passe -> erreur capturée
        const badLogin = await authStore.login({ username: "operator", password: "bad-pass" });
        assertEquals(badLogin, false);
        assertEquals(authStore.error, "Identifiant ou mot de passe invalide");

        // 3. Connexion réussie
        const okLogin = await authStore.login({ username: "operator", password: "valid-pass" });
        assertEquals(okLogin, true);
        assertEquals(authStore.isAuthenticated, true);
        assertEquals(authStore.user?.username, "operator");
        assertEquals(authStore.userRole, "OPERATOR");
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
        assertEquals(authStore.user, null);
        assertEquals(authStore.error, "Votre session a expiré. Veuillez vous reconnecter.");

        // 5. Reconnexion puis logout propre
        assertEquals(await authStore.login({ username: "operator", password: "valid-pass" }), true);
        await authStore.logout();
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(authStore.user, null);
        assertEquals(authStore.expiresAt, null);
        assertEquals(authStore.refreshExpiresAt, null);
    } finally {
        authStore.clearRefreshTimer();
        globalThis.fetch = originalFetch;
    }
});

Deno.test("Refresh token - single-flight sur 5 requêtes 401 concurrentes + retry unique", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const originalFetch = globalThis.fetch;
    const testUser = createTestUserProfile();
    let refreshCalls = 0;
    let accessTokenRefreshed = false;
    const requestAttempts = new Map<string, number>();

    try {
        globalThis.fetch = ((url: string | URL | Request) => {
            const urlStr = String(url);
            if (urlStr === "/api/auth/login") {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: true,
                            data: {
                                authenticated: true,
                                requiresTwoFactor: false,
                                role: "dashboard",
                                userRole: "OPERATOR",
                                sessionId: "sess-1",
                                tokenType: "Bearer",
                                accessToken: "old-jwt",
                                expiresAt: Date.now() + 3600_000,
                                refreshExpiresAt: new Date(
                                    Date.now() + 86_400_000 * 30
                                ).toISOString(),
                                user: testUser,
                            },
                        }),
                        { status: 200 }
                    )
                );
            }
            if (urlStr === "/api/auth/refresh") {
                refreshCalls++;
                return new Promise<Response>((resolve) => {
                    setTimeout(() => {
                        accessTokenRefreshed = true;
                        resolve(
                            new Response(
                                JSON.stringify({
                                    success: true,
                                    data: {
                                        authenticated: true,
                                        user: testUser,
                                        expiresAt: Date.now() + 7200_000,
                                        refreshExpiresAt: "2027-01-20T00:00:00.000Z",
                                        twoFactorSetupRequired: false,
                                    },
                                }),
                                { status: 200 }
                            )
                        );
                    }, 20);
                });
            }
            if (urlStr === "/api/auth/logout") {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({ success: true, data: { authenticated: false } }),
                        { status: 200 }
                    )
                );
            }
            const attempt = (requestAttempts.get(urlStr) ?? 0) + 1;
            requestAttempts.set(urlStr, attempt);
            if (!accessTokenRefreshed) {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: false,
                            error: { code: "UnauthorizedException", message: "Token expiré" },
                        }),
                        { status: 401 }
                    )
                );
            }
            return Promise.resolve(
                new Response(
                    JSON.stringify({
                        success: true,
                        data: { id: urlStr, ok: true },
                    }),
                    { status: 200 }
                )
            );
        }) as typeof fetch;

        assertEquals(await authStore.login({ username: "operator", password: "valid-pass" }), true);
        const results = await Promise.all([
            api.getMyAccount(),
            api.getUsers(),
            api.getLogsStats(),
            api.getSessions(),
            api.getSystemConfig(),
        ]);

        assertEquals(results.length, 5);
        assertEquals(refreshCalls, 1);
        assertEquals(authStore.isAuthenticated, true);
        assertEquals(authStore.refreshExpiresAt, "2027-01-20T00:00:00.000Z");
        for (const count of requestAttempts.values()) {
            assertEquals(count, 2);
        }
    } finally {
        await authStore.logout();
        authStore.clearRefreshTimer();
        globalThis.fetch = originalFetch;
    }
});

Deno.test("Refresh token - 401 expire la session une seule fois, erreur transitoire 500/réseau ne déconnecte pas", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const originalFetch = globalThis.fetch;
    const originalLocalStorage = globalThis.localStorage;
    const storageMap = new Map<string, string>();
    const testUser = createTestUserProfile();
    let refreshMode: "500" | "network" | "401" = "500";
    let refreshCalls = 0;

    try {
        Object.defineProperty(globalThis, "localStorage", {
            configurable: true,
            value: {
                getItem: (k: string) => storageMap.get(k) ?? null,
                setItem: (k: string, v: string) => {
                    storageMap.set(k, v);
                },
                removeItem: (k: string) => {
                    storageMap.delete(k);
                },
            },
        });

        globalThis.fetch = ((url: string | URL | Request) => {
            const urlStr = String(url);
            if (urlStr === "/api/auth/login") {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: true,
                            data: {
                                authenticated: true,
                                requiresTwoFactor: false,
                                role: "dashboard",
                                userRole: "OPERATOR",
                                sessionId: "sess-1",
                                tokenType: "Bearer",
                                accessToken: "jwt",
                                expiresAt: Date.now() + 3600_000,
                                refreshExpiresAt: "2027-01-20T00:00:00.000Z",
                                user: testUser,
                            },
                        }),
                        { status: 200 }
                    )
                );
            }
            if (urlStr === "/api/auth/refresh") {
                refreshCalls++;
                if (refreshMode === "500") {
                    return Promise.resolve(
                        new Response(
                            JSON.stringify({
                                success: false,
                                error: { code: "InternalServerError", message: "API indisponible" },
                            }),
                            { status: 500 }
                        )
                    );
                }
                if (refreshMode === "network") {
                    return Promise.reject(new TypeError("Failed to fetch"));
                }
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: false,
                            error: { code: "UnauthorizedException", message: "Refresh révoqué" },
                        }),
                        { status: 401 }
                    )
                );
            }
            return Promise.resolve(
                new Response(
                    JSON.stringify({
                        success: false,
                        error: { code: "UnauthorizedException", message: "Token expiré" },
                    }),
                    { status: 401 }
                )
            );
        }) as typeof fetch;

        assertEquals(await authStore.login({ username: "operator", password: "valid-pass" }), true);
        assertEquals(storageMap.get("lotso_has_session"), "1");

        // 1. Erreur 500 -> utilisateur toujours connecté
        refreshMode = "500";
        let threw500 = false;
        try {
            await api.getMyAccount();
        } catch {
            threw500 = true;
        }
        assertEquals(threw500, true);
        assertEquals(authStore.isAuthenticated, true);
        assertEquals(authStore.error, null);
        assertEquals(storageMap.get("lotso_has_session"), "1");

        // 2. Erreur réseau -> utilisateur toujours connecté
        refreshMode = "network";
        let threwNetwork = false;
        try {
            await api.getMyAccount();
        } catch {
            threwNetwork = true;
        }
        assertEquals(threwNetwork, true);
        assertEquals(authStore.isAuthenticated, true);
        assertEquals(authStore.error, null);

        // 3. Refresh 401 -> session expirée + hint nettoyé (1 seul appel refresh malgré 2 requêtes concurrentes)
        refreshMode = "401";
        refreshCalls = 0;
        const outcomes = await Promise.allSettled([api.getMyAccount(), api.getUsers()]);
        assertEquals(
            outcomes.every((o) => o.status === "rejected"),
            true
        );
        assertEquals(refreshCalls, 1);
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(authStore.refreshExpiresAt, null);
        assertEquals(authStore.error, "Votre session a expiré. Veuillez vous reconnecter.");
        assertEquals(storageMap.has("lotso_has_session"), false);
    } finally {
        authStore.clearRefreshTimer();
        globalThis.fetch = originalFetch;
        Object.defineProperty(globalThis, "localStorage", {
            configurable: true,
            value: originalLocalStorage,
        });
    }
});

Deno.test("checkSession - utilise lotso_has_session pour rafraîchir silencieusement sans bruit invité", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const originalFetch = globalThis.fetch;
    const originalLocalStorage = globalThis.localStorage;
    const storageMap = new Map<string, string>();
    const testUser = createTestUserProfile();
    let refreshCalls = 0;

    try {
        Object.defineProperty(globalThis, "localStorage", {
            configurable: true,
            value: {
                getItem: (k: string) => storageMap.get(k) ?? null,
                setItem: (k: string, v: string) => {
                    storageMap.set(k, v);
                },
                removeItem: (k: string) => {
                    storageMap.delete(k);
                },
            },
        });

        globalThis.fetch = ((url: string | URL | Request) => {
            const urlStr = String(url);
            if (urlStr === "/api/auth/session") {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: true,
                            data: { authenticated: false, setupRequired: false },
                        }),
                        { status: 200 }
                    )
                );
            }
            if (urlStr === "/api/auth/refresh") {
                refreshCalls++;
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: true,
                            data: {
                                authenticated: true,
                                user: testUser,
                                expiresAt: Date.now() + 3600_000,
                                refreshExpiresAt: "2027-01-20T00:00:00.000Z",
                            },
                        }),
                        { status: 200 }
                    )
                );
            }
            return Promise.resolve(
                new Response(JSON.stringify({ success: true, data: {} }), { status: 200 })
            );
        }) as typeof fetch;

        // Sans hint : aucun appel /api/auth/refresh
        assertEquals(await authStore.checkSession(), false);
        assertEquals(refreshCalls, 0);

        // Avec hint : restaure silencieusement la session
        storageMap.set("lotso_has_session", "1");
        assertEquals(await authStore.checkSession(), true);
        assertEquals(refreshCalls, 1);
        assertEquals(authStore.isAuthenticated, true);
        assertEquals(authStore.user?.username, "operator");
    } finally {
        authStore.clearRefreshTimer();
        globalThis.fetch = originalFetch;
        Object.defineProperty(globalThis, "localStorage", {
            configurable: true,
            value: originalLocalStorage,
        });
    }
});

Deno.test("WS UNAUTHORIZED RPC et fermeture 4001 déclenchent refresh single-flight", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const originalFetch = globalThis.fetch;
    const originalLocation = (globalThis as unknown as { location?: unknown }).location;
    const originalWebSocket = globalThis.WebSocket;
    const testUser = createTestUserProfile();
    const sockets: MockWs[] = [];
    let refreshCalls = 0;

    class MockWs {
        static readonly CONNECTING = 0;
        static readonly OPEN = 1;
        static readonly CLOSING = 2;
        static readonly CLOSED = 3;

        readyState = MockWs.CONNECTING;
        onopen: (() => void) | null = null;
        onmessage: ((evt: { data: string }) => void) | null = null;
        onclose: ((evt?: { code?: number }) => void) | null = null;
        onerror: (() => void) | null = null;

        constructor(public readonly url: string) {
            sockets.push(this);
            setTimeout(() => {
                if (this.readyState === MockWs.CLOSED) return;
                this.readyState = MockWs.OPEN;
                this.onopen?.();
            }, 0);
        }

        send(raw: string): void {
            const frame = JSON.parse(raw) as {
                event?: string;
                requestId?: string;
                action?: string;
            };
            if (frame.event === "ws:request" && frame.requestId && frame.action === "metrics:get") {
                queueMicrotask(() => {
                    if (refreshCalls === 0) {
                        this.onmessage?.({
                            data: JSON.stringify({
                                event: "ws:response",
                                requestId: frame.requestId,
                                ok: false,
                                error: { code: "UNAUTHORIZED", message: "JWT expiré" },
                            }),
                        });
                    } else {
                        this.onmessage?.({
                            data: JSON.stringify({
                                event: "ws:response",
                                requestId: frame.requestId,
                                ok: true,
                                data: { totalTradedVolumeUsdc: 999 },
                            }),
                        });
                    }
                });
            }
        }

        triggerServerClose(code: number): void {
            this.readyState = MockWs.CLOSED;
            this.onclose?.({ code });
        }

        close(): void {
            this.readyState = MockWs.CLOSED;
            this.onclose?.({ code: 1000 });
        }
    }

    try {
        (globalThis as unknown as { location: { protocol: string; host: string } }).location = {
            protocol: "http:",
            host: "localhost:5173",
        };
        (globalThis as unknown as { WebSocket: unknown }).WebSocket = MockWs;
        globalThis.fetch = ((url: string | URL | Request) => {
            const urlStr = String(url);
            if (urlStr === "/api/auth/login") {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: true,
                            data: {
                                authenticated: true,
                                requiresTwoFactor: false,
                                role: "dashboard",
                                userRole: "OPERATOR",
                                sessionId: "sess-ws",
                                tokenType: "Bearer",
                                accessToken: "jwt-1",
                                expiresAt: Date.now() + 3600_000,
                                user: testUser,
                            },
                        }),
                        { status: 200 }
                    )
                );
            }
            if (urlStr === "/api/auth/refresh") {
                refreshCalls++;
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            success: true,
                            data: {
                                authenticated: true,
                                user: testUser,
                                expiresAt: Date.now() + 3600_000,
                                refreshExpiresAt: "2027-01-20T00:00:00.000Z",
                            },
                        }),
                        { status: 200 }
                    )
                );
            }
            return Promise.resolve(
                new Response(JSON.stringify({ success: true, data: {} }), { status: 200 })
            );
        }) as typeof fetch;

        assertEquals(await authStore.login({ username: "operator", password: "valid-pass" }), true);
        assertEquals(await wsClient.connectAndWait(1000), true);

        // 1. WS RPC UNAUTHORIZED -> refresh + reconnexion + retry unique
        const metrics = await api.getMetrics();
        assertEquals(metrics.totalTradedVolumeUsdc, 999);
        assertEquals(refreshCalls, 1);
        assertEquals(sockets.length, 2);

        // 2. Fermeture serveur code 4001 -> déclenche refresh
        await wsClient.waitUntilReady(1000);
        sockets[1]?.triggerServerClose(4001);
        await new Promise((resolve) => setTimeout(resolve, 20));
        assertEquals(refreshCalls, 2);
        assertEquals(authStore.isAuthenticated, true);
    } finally {
        wsClient.disconnect();
        authStore.clearRefreshTimer();
        globalThis.fetch = originalFetch;
        (globalThis as unknown as { WebSocket: unknown }).WebSocket = originalWebSocket;
        if (originalLocation !== undefined) {
            (globalThis as unknown as { location: unknown }).location = originalLocation;
        }
    }
});
