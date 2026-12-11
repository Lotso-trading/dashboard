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
    } finally {
        globalThis.fetch = originalFetch;
    }
});
