/// <reference lib="deno.ns" />

import { assertEquals, assertExists } from "jsr:@std/assert";
import type {
    PublicSystemConfigView,
    SystemLogEntry,
    SystemLogStats24h,
    UserProfile,
    UserSessionInfo,
    WebNotification,
    WebNotificationsListResponse,
} from "@lotso-trading/shared";
import { createPinia, setActivePinia } from "pinia";
import { api, shouldNotifySessionExpired } from "../src/api/http-client.ts";
import { wsClient } from "../src/api/websocket-client.ts";
import { usePermissions } from "../src/composables/use-permissions.ts";
import { computeProactiveRefreshDelayMs, useAuthStore } from "../src/stores/use-auth.store.ts";
import { useToastsStore } from "../src/stores/use-toasts.store.ts";
import { installGlobalErrorHandlers } from "../src/utils/global-error-handler.ts";

function createMockUser(overrides: Partial<UserProfile> = {}): UserProfile {
    return {
        id: "user-1",
        username: "alice",
        email: "alice@example.com",
        displayName: "Alice",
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
        ...overrides,
    };
}

function jsonResponse(data: unknown, status = 200): Response {
    return new Response(JSON.stringify({ success: true, data }), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function errorResponse(message: string, status = 401, code = "UnauthorizedException"): Response {
    return new Response(JSON.stringify({ success: false, error: { code, message } }), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

Deno.test("useAuthStore & usePermissions - état non connecté par défaut (lecture seule publique)", () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const toastsStore = useToastsStore();
    const permissions = usePermissions();

    try {
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(authStore.user, null);
        assertEquals(authStore.role, null);
        assertEquals(authStore.userRole, null);
        assertEquals(authStore.setupRequired, false);
        assertEquals(authStore.pending2faChallenge, null);
        assertEquals(authStore.loginPageOpen, false);

        assertEquals(permissions.isAuthenticated.value, false);
        assertEquals(permissions.canOperate.value, false);
        assertEquals(permissions.canAdmin.value, false);
        assertEquals(permissions.canViewLogs.value, false);
        assertEquals(permissions.isReadOnly.value, true);

        const allowed = permissions.requireAction("ajouter une baleine");
        assertEquals(allowed, false);
        assertEquals(authStore.loginPageOpen, true);
        assertEquals(toastsStore.toasts.length, 1);
        assertEquals(toastsStore.toasts[0]?.tone, "info");
    } finally {
        toastsStore.clearToasts();
    }
});

Deno.test("useAuthStore - gère setupAdmin puis login 2FA (requiresTwoFactor -> verifyTwoFactor)", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const toastsStore = useToastsStore();
    const originalFetch = globalThis.fetch;

    const adminUser = createMockUser({
        id: "admin-1",
        username: "boss",
        role: "ADMIN",
        twoFactorEnabled: true,
    });

    try {
        globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
            const urlStr = String(url);
            if (urlStr === "/api/auth/session") {
                return Promise.resolve(jsonResponse({ authenticated: false, setupRequired: true }));
            }
            if (urlStr === "/api/auth/setup") {
                const body = JSON.parse(String(init?.body || "{}")) as { username?: string };
                return Promise.resolve(
                    jsonResponse({
                        authenticated: true,
                        requiresTwoFactor: false,
                        role: "dashboard",
                        userRole: "ADMIN",
                        sessionId: "sess-setup",
                        tokenType: "Bearer",
                        accessToken: "jwt-setup",
                        expiresAt: Date.now() + 3600_000,
                        user: createMockUser({
                            id: "admin-1",
                            username: body.username ?? "boss",
                            role: "ADMIN",
                        }),
                    })
                );
            }
            if (urlStr === "/api/auth/logout") {
                return Promise.resolve(jsonResponse({ authenticated: false }));
            }
            if (urlStr === "/api/auth/login") {
                return Promise.resolve(
                    jsonResponse({
                        authenticated: false,
                        requiresTwoFactor: true,
                        challengeToken: "chg-2fa-token",
                        expiresAt: Date.now() + 300_000,
                    })
                );
            }
            if (urlStr === "/api/auth/2fa/verify") {
                const body = JSON.parse(String(init?.body || "{}")) as {
                    challengeToken?: string;
                    code?: string;
                };
                if (body.challengeToken === "chg-2fa-token" && body.code === "654321") {
                    return Promise.resolve(
                        jsonResponse({
                            authenticated: true,
                            requiresTwoFactor: false,
                            role: "dashboard",
                            userRole: "ADMIN",
                            sessionId: "sess-2fa",
                            tokenType: "Bearer",
                            accessToken: "jwt-2fa",
                            expiresAt: Date.now() + 3600_000,
                            user: adminUser,
                        })
                    );
                }
                return Promise.resolve(errorResponse("Code 2FA invalide ou déjà utilisé", 401));
            }
            return Promise.resolve(jsonResponse({}));
        }) as typeof fetch;

        // 1. Session initiale avec setupRequired = true
        assertEquals(await authStore.checkSession(), false);
        assertEquals(authStore.setupRequired, true);

        // 2. Setup initial admin
        const setupOk = await authStore.setupAdmin({
            username: "boss",
            email: "boss@example.com",
            displayName: "Boss",
            password: "StrongPassword!123",
        });
        assertEquals(setupOk, true);
        assertEquals(authStore.isAuthenticated, true);
        assertEquals(authStore.setupRequired, false);
        assertEquals(authStore.user?.role, "ADMIN");

        await authStore.logout();
        assertEquals(authStore.isAuthenticated, false);

        // 3. Login qui déclenche un challenge 2FA
        authStore.openLoginPage();
        const loginDone = await authStore.login({
            username: "boss",
            password: "StrongPassword!123",
        });
        assertEquals(loginDone, false);
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(authStore.error, null);
        assertExists(authStore.pending2faChallenge);
        assertEquals(authStore.pending2faChallenge.challengeToken, "chg-2fa-token");

        // 4. Mauvais code 2FA : reste sur le challenge pour réessayer
        const bad2fa = await authStore.verifyTwoFactor("000000");
        assertEquals(bad2fa, false);
        assertEquals(authStore.error, "Code 2FA invalide ou déjà utilisé");
        assertExists(authStore.pending2faChallenge);

        // 5. Bon code 2FA : finalise la connexion
        const ok2fa = await authStore.verifyTwoFactor("654321");
        assertEquals(ok2fa, true);
        assertEquals(authStore.isAuthenticated, true);
        assertEquals(authStore.pending2faChallenge, null);
        assertEquals(authStore.loginPageOpen, false);
        assertEquals(authStore.user?.role, "ADMIN");
        assertEquals(authStore.role, "ADMIN");
    } finally {
        authStore.clearRefreshTimer();
        globalThis.fetch = originalFetch;
        toastsStore.clearToasts();
    }
});

Deno.test("usePermissions - matrice RBAC VIEWER / OPERATOR / ADMIN et requireAction/requireAdmin", () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const toastsStore = useToastsStore();
    const permissions = usePermissions();

    try {
        // VIEWER
        authStore.isAuthenticated = true;
        authStore.setUserProfile(createMockUser({ role: "VIEWER" }));
        assertEquals(permissions.canOperate.value, false);
        assertEquals(permissions.canAdmin.value, false);
        assertEquals(permissions.canViewLogs.value, false);
        assertEquals(permissions.isReadOnly.value, true);

        assertEquals(permissions.requireAction("modifier une cible"), false);
        assertEquals(authStore.loginPageOpen, false);
        assertEquals(toastsStore.toasts.length, 1);
        assertEquals(toastsStore.toasts[0]?.tone, "warning");
        assertEquals(
            toastsStore.toasts[0]?.message?.includes(
                "Action réservée aux opérateurs et administrateurs"
            ) ||
                toastsStore.toasts[0]?.title.includes(
                    "Action réservée aux opérateurs et administrateurs"
                ),
            true
        );

        // OPERATOR
        toastsStore.clearToasts();
        authStore.setUserProfile(createMockUser({ role: "OPERATOR" }));
        assertEquals(permissions.canOperate.value, true);
        assertEquals(permissions.canAdmin.value, false);
        assertEquals(permissions.canViewLogs.value, true);
        assertEquals(permissions.isReadOnly.value, false);
        assertEquals(permissions.requireAction("modifier une cible"), true);
        assertEquals(permissions.requireAdmin("basculer le mode LIVE"), false);
        assertEquals(toastsStore.toasts.length, 1);
        assertEquals(toastsStore.toasts[0]?.tone, "warning");

        // ADMIN
        toastsStore.clearToasts();
        authStore.setUserProfile(createMockUser({ role: "ADMIN" }));
        assertEquals(permissions.canOperate.value, true);
        assertEquals(permissions.canAdmin.value, true);
        assertEquals(permissions.canViewLogs.value, true);
        assertEquals(permissions.isReadOnly.value, false);
        assertEquals(permissions.requireAction(), true);
        assertEquals(permissions.requireAdmin(), true);
        assertEquals(toastsStore.toasts.length, 0);
    } finally {
        toastsStore.clearToasts();
    }
});

Deno.test("WebSocketClient - reconnexion en mode guest après logout() et réception d'événements V2 typés", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const originalFetch = globalThis.fetch;
    const originalLocation = (globalThis as unknown as { location?: unknown }).location;
    const originalWebSocket = globalThis.WebSocket;
    const sockets: MockBrowserWebSocket[] = [];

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
        closedCount = 0;
        private openTimer: ReturnType<typeof setTimeout>;

        constructor(public readonly url: string) {
            sockets.push(this);
            this.openTimer = setTimeout(() => {
                if (this.readyState === MockBrowserWebSocket.CLOSED) return;
                this.readyState = MockBrowserWebSocket.OPEN;
                this.onopen?.();
            }, 0);
        }

        send(raw: string): void {
            this.sentFrames.push(raw);
        }

        close(): void {
            clearTimeout(this.openTimer);
            this.closedCount++;
            this.readyState = MockBrowserWebSocket.CLOSED;
            this.onclose?.();
        }
    }

    try {
        (globalThis as unknown as { location: { protocol: string; host: string } }).location = {
            protocol: "http:",
            host: "localhost:5173",
        };
        (globalThis as unknown as { WebSocket: unknown }).WebSocket = MockBrowserWebSocket;
        globalThis.fetch = ((url: string | URL | Request) => {
            const urlStr = String(url);
            if (urlStr === "/api/auth/login") {
                return Promise.resolve(
                    jsonResponse({
                        authenticated: true,
                        requiresTwoFactor: false,
                        role: "dashboard",
                        userRole: "OPERATOR",
                        sessionId: "sess-ws",
                        tokenType: "Bearer",
                        accessToken: "jwt-ws",
                        expiresAt: Date.now() + 3600_000,
                        user: createMockUser(),
                    })
                );
            }
            if (urlStr === "/api/auth/logout") {
                return Promise.resolve(jsonResponse({ authenticated: false }));
            }
            return Promise.resolve(jsonResponse({}));
        }) as typeof fetch;

        // 1. Connexion initiale (guest) + souscription dashboard
        const initialOk = await wsClient.connectAndWait(1000);
        assertEquals(initialOk, true);
        assertEquals(sockets.length, 1);
        wsClient.subscribe({ overviewActive: true });

        // 2. Login -> reconnexion WS authentifiée en conservant la souscription
        const loggedIn = await authStore.login({
            username: "alice",
            password: "ValidPassword!123",
        });
        assertEquals(loggedIn, true);
        assertEquals(sockets[0]?.closedCount, 1);
        assertEquals(sockets.length, 2);
        assertEquals(await wsClient.waitUntilReady(1000), true);
        assertEquals(
            sockets[1]?.sentFrames.some(
                (f) => f.includes("ws:subscribe") && f.includes("overviewActive")
            ),
            true
        );

        // 3. Abonnements typés V2 (notification:created, log:created, system-config:updated)
        const receivedNotifications: WebNotification[] = [];
        const receivedLogs: SystemLogEntry[] = [];
        const receivedConfigUpdates: Array<{ updatedAt: number }> = [];

        const offNotif = wsClient.onNotificationCreated((n) => receivedNotifications.push(n));
        const offLog = wsClient.onLogCreated((l) => receivedLogs.push(l));
        const offSysCfg = wsClient.onSystemConfigUpdated((c) => receivedConfigUpdates.push(c));

        sockets[1]?.onmessage?.({
            data: JSON.stringify({
                event: "notification:created",
                data: {
                    id: "notif-1",
                    category: "TRADE",
                    severity: "success",
                    title: "Trade exécuté",
                    body: "Achat 10 USDC",
                    isRead: false,
                    createdAt: 1_700_000_000_000,
                } satisfies WebNotification,
            }),
        });
        sockets[1]?.onmessage?.({
            data: JSON.stringify({
                event: "log:created",
                data: {
                    id: "log-1",
                    level: "INFO",
                    source: "TRADING",
                    category: "TRADE_EXECUTED",
                    message: "Ordre exécuté",
                    createdAt: 1_700_000_000_000,
                } satisfies SystemLogEntry,
            }),
        });
        sockets[1]?.onmessage?.({
            data: JSON.stringify({
                event: "system-config:updated",
                data: { updatedAt: 1_700_000_001_000 },
            }),
        });

        assertEquals(receivedNotifications.length, 1);
        assertEquals(receivedNotifications[0]?.id, "notif-1");
        assertEquals(receivedLogs.length, 1);
        assertEquals(receivedLogs[0]?.id, "log-1");
        assertEquals(receivedConfigUpdates, [{ updatedAt: 1_700_000_001_000 }]);

        offNotif();
        offLog();
        offSysCfg();

        // 4. Logout -> reconnexion WS en mode guest (pas de disconnect définitif)
        await authStore.logout();
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(sockets[1]?.closedCount, 1);
        assertEquals(sockets.length, 3);
        assertEquals(await wsClient.waitUntilReady(1000), true);
        assertEquals(wsClient.isConnected.value, true);
    } finally {
        wsClient.disconnect();
        globalThis.fetch = originalFetch;
        (globalThis as unknown as { WebSocket: unknown }).WebSocket = originalWebSocket;
        if (originalLocation !== undefined) {
            (globalThis as unknown as { location: unknown }).location = originalLocation;
        }
    }
});

Deno.test("HttpClient V2 - endpoints account, users, system-config, logs, notifications et AddTargetRawInput", async () => {
    const originalFetch = globalThis.fetch;
    const requests: Array<{ method: string; url: string; body: unknown; hasContentType: boolean }> =
        [];
    const sampleUser = createMockUser();
    const sampleSession: UserSessionInfo = {
        sessionId: "sess-1",
        ipAddress: "127.0.0.1",
        userAgent: "DenoTest",
        isCurrent: true,
        createdAt: 1_700_000_000_000,
        lastSeenAt: 1_700_000_000_000,
        expiresAt: 1_700_003_600_000,
        revokedAt: null,
    };

    try {
        globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
            const urlStr = String(url);
            const method = (init?.method ?? "GET").toUpperCase();
            const parsedBody = init?.body ? JSON.parse(String(init.body)) : undefined;
            const hasContentType = new Headers(init?.headers).has("content-type");
            requests.push({ method, url: urlStr, body: parsedBody, hasContentType });

            if (urlStr === "/api/auth/setup/status") {
                return Promise.resolve(jsonResponse({ setupRequired: false }));
            }
            if (urlStr === "/api/account/me") {
                return Promise.resolve(jsonResponse(sampleUser));
            }
            if (urlStr === "/api/account/profile" || urlStr === "/api/account/notifications") {
                return Promise.resolve(jsonResponse(sampleUser));
            }
            if (urlStr === "/api/account/password") {
                return Promise.resolve(
                    jsonResponse({ passwordChanged: true, sessionsRevoked: true })
                );
            }
            if (urlStr === "/api/account/sessions" && method === "GET") {
                return Promise.resolve(jsonResponse([sampleSession]));
            }
            if (urlStr === "/api/account/sessions/sess-2" && method === "DELETE") {
                return Promise.resolve(jsonResponse({ revoked: true, sessionId: "sess-2" }));
            }
            if (urlStr === "/api/account/sessions" && method === "DELETE") {
                return Promise.resolve(jsonResponse({ revokedCount: 2 }));
            }
            if (urlStr === "/api/account/2fa/setup") {
                return Promise.resolve(
                    jsonResponse({ secret: "ABC", otpauthUri: "otpauth://totp/Lotso" })
                );
            }
            if (urlStr === "/api/account/2fa/confirm") {
                return Promise.resolve(
                    jsonResponse({ twoFactorEnabled: true, backupCodes: ["1111-2222"] })
                );
            }
            if (urlStr === "/api/account/2fa/disable") {
                return Promise.resolve(jsonResponse({ twoFactorEnabled: false }));
            }
            if (urlStr === "/api/users" && method === "GET") {
                return Promise.resolve(jsonResponse([sampleUser]));
            }
            if (urlStr === "/api/users/user-1" && method === "GET") {
                return Promise.resolve(jsonResponse(sampleUser));
            }
            if (urlStr === "/api/users" && method === "POST") {
                return Promise.resolve(jsonResponse(sampleUser));
            }
            if (urlStr === "/api/users/user-1" && method === "PATCH") {
                return Promise.resolve(jsonResponse(sampleUser));
            }
            if (urlStr === "/api/users/user-1" && method === "DELETE") {
                return Promise.resolve(jsonResponse({ deleted: true, id: "user-1" }));
            }
            if (urlStr === "/api/system-config") {
                return Promise.resolve(
                    jsonResponse({
                        hasPolymarketPrivateKey: true,
                        hasPolymarketFunderAddress: false,
                        polymarketSignatureType: 1,
                        polymarketClobApiUrl: "https://clob.polymarket.com",
                        polymarketDataApiUrl: "https://data-api.polymarket.com",
                        polymarketRelayerUrl: "https://relayer-v2.polymarket.com",
                        hasPolymarketRelayerApiKey: false,
                        hasPolymarketBuilderApiKey: false,
                        hasPolymarketBuilderSecret: false,
                        hasPolymarketBuilderPassphrase: false,
                        polygonRpcUrl: "https://polygon-rpc.example",
                        hasPolygonWsRpcUrl: false,
                        ctfExchangeAddress: "0xE111180000d2663C0091e4f400237545B87B996B",
                        negRiskExchangeAddress: "0xe2222d279d744050d28e00520010520000310F59",
                        autoSetupApprovals: true,
                        pollingIntervalMs: 500,
                        enablePolygonRpcTracker: false,
                        debugPolygonRpc: false,
                        hasDiscordBuyWebhook: false,
                        hasDiscordSellWebhook: false,
                        hasDiscordClosedPositionsWebhook: false,
                        hasDiscordAutoRedeemWebhook: false,
                        hasDiscordWebhook: false,
                        requireTwoFactorForAdmins: false,
                        logRetentionDays: 30,
                    } satisfies PublicSystemConfigView)
                );
            }
            if (urlStr.startsWith("/api/logs/stats")) {
                return Promise.resolve(
                    jsonResponse({
                        total: 10,
                        debugCount: 1,
                        infoCount: 6,
                        warnCount: 2,
                        errorCount: 1,
                        criticalCount: 0,
                    } satisfies SystemLogStats24h)
                );
            }
            if (urlStr.startsWith("/api/logs/prune")) {
                return Promise.resolve(jsonResponse({ deletedCount: 5 }));
            }
            if (urlStr.startsWith("/api/logs")) {
                return Promise.resolve(
                    jsonResponse({ items: [], total: 0, page: 1, limit: 20, totalPages: 1 })
                );
            }
            if (urlStr === "/api/notifications/read-all") {
                return Promise.resolve(jsonResponse({ updatedCount: 3 }));
            }
            if (urlStr === "/api/notifications/notif-1/read") {
                return Promise.resolve(
                    jsonResponse({
                        id: "notif-1",
                        category: "ERROR",
                        severity: "error",
                        title: "Erreur",
                        body: "Détails",
                        isRead: true,
                        createdAt: 1_700_000_000_000,
                    } satisfies WebNotification)
                );
            }
            if (urlStr.startsWith("/api/notifications")) {
                return Promise.resolve(
                    jsonResponse({
                        items: [],
                        total: 0,
                        unreadCount: 0,
                        page: 1,
                        limit: 20,
                        totalPages: 1,
                    } satisfies WebNotificationsListResponse)
                );
            }
            if (urlStr === "/api/targets" && method === "POST") {
                return Promise.resolve(jsonResponse({ id: "t-1" }));
            }
            return Promise.resolve(jsonResponse({}));
        }) as typeof fetch;

        assertEquals((await api.getSetupStatus()).setupRequired, false);
        assertEquals((await api.getMyAccount()).id, "user-1");
        await api.updateProfile({ displayName: "Alice 2" });
        await api.updateNotificationPrefs({ soundEnabled: true });
        assertEquals(
            (
                await api.changePassword({
                    currentPassword: "Old!",
                    newPassword: "NewStrongPassword!123",
                })
            ).sessionsRevoked,
            true
        );
        assertEquals((await api.getSessions()).length, 1);
        assertEquals((await api.revokeSession("sess-2")).revoked, true);
        assertEquals((await api.revokeOtherSessions()).revokedCount, 2);
        assertEquals((await api.begin2fa()).secret, "ABC");
        assertEquals((await api.confirm2fa({ code: "123456" })).twoFactorEnabled, true);
        assertEquals(
            (await api.disable2fa({ password: "NewStrongPassword!123", code: "123456" }))
                .twoFactorEnabled,
            false
        );

        assertEquals((await api.getUsers()).length, 1);
        assertEquals((await api.getUser("user-1")).username, "alice");
        await api.createUser({
            username: "bob",
            password: "StrongPassword!123",
        });
        await api.updateUser("user-1", { role: "ADMIN" });
        assertEquals((await api.deleteUser("user-1")).deleted, true);

        assertEquals((await api.getSystemConfig()).logRetentionDays, 30);
        await api.updateSystemConfig({ logRetentionDays: 60 });

        await api.getLogs({
            page: 2,
            limit: 50,
            level: "ERROR",
            source: "TRADING",
            since: 0,
            search: "timeout",
        });
        assertEquals((await api.getLogsStats()).errorCount, 1);
        assertEquals((await api.pruneLogs(14)).deletedCount, 5);

        await api.getNotifications({ page: 1, limit: 10, unreadOnly: false, severity: "warning" });
        assertEquals((await api.markNotificationRead("notif-1")).isRead, true);
        assertEquals((await api.markAllNotificationsRead()).updatedCount, 3);

        await api.createTarget({
            address: "0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E",
            alias: "Whale Alpha",
        });

        assertEquals(
            requests.some(
                (r) =>
                    r.method === "GET" &&
                    r.url ===
                        "/api/logs?page=2&limit=50&level=ERROR&source=TRADING&search=timeout&since=0"
            ),
            true
        );
        assertEquals(
            requests.some(
                (r) =>
                    r.method === "GET" &&
                    r.url === "/api/notifications?page=1&limit=10&severity=warning&unreadOnly=false"
            ),
            true
        );
        assertEquals(
            requests.some((r) => r.method === "DELETE" && r.url === "/api/logs/prune?days=14"),
            true
        );
        for (const req of requests) {
            if (req.body === undefined) {
                assertEquals(
                    req.hasContentType,
                    false,
                    `Bodyless ${req.method} ${req.url} must not set Content-Type`
                );
            } else {
                assertEquals(
                    req.hasContentType,
                    true,
                    `JSON ${req.method} ${req.url} must set Content-Type`
                );
            }
        }
    } finally {
        globalThis.fetch = originalFetch;
    }
});

Deno.test("useToastsStore & installGlobalErrorHandlers - capture les erreurs Vue, Promise et Window vers des toasts", () => {
    setActivePinia(createPinia());
    const toastsStore = useToastsStore();
    const listeners = new Map<string, Set<(evt: unknown) => void>>();

    const mockTarget = {
        addEventListener(type: string, fn: (evt: unknown) => void): void {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type)?.add(fn);
        },
        removeEventListener(type: string, fn: (evt: unknown) => void): void {
            listeners.get(type)?.delete(fn);
        },
    };
    const mockApp = {
        config: {} as { errorHandler?: (err: unknown, instance: unknown, info: string) => void },
    };

    const cleanup = installGlobalErrorHandlers(
        ({ title, message }) => {
            toastsStore.pushToast({ tone: "error", title, message });
        },
        mockTarget,
        mockApp
    );

    try {
        mockApp.config.errorHandler?.(new Error("Crash composant"), null, "setup");
        for (const fn of listeners.get("unhandledrejection") ?? []) {
            fn({ reason: new Error("Promesse rejetée") });
        }
        for (const fn of listeners.get("error") ?? []) {
            fn({ error: new Error("Erreur globale") });
        }

        assertEquals(toastsStore.toasts.length, 3);
        assertEquals(toastsStore.toasts[0]?.tone, "error");
        assertEquals(toastsStore.toasts[0]?.message, "Crash composant");
        assertEquals(toastsStore.toasts[1]?.message, "Promesse rejetée");
        assertEquals(toastsStore.toasts[2]?.message, "Erreur globale");

        const firstId = toastsStore.toasts[0]?.id;
        assertExists(firstId);
        toastsStore.dismissToast(firstId);
        assertEquals(toastsStore.toasts.length, 2);

        cleanup();
        assertEquals(listeners.get("unhandledrejection")?.size ?? 0, 0);
        assertEquals(listeners.get("error")?.size ?? 0, 0);
    } finally {
        cleanup();
        toastsStore.clearToasts();
    }
});

Deno.test("Final Fix Wave - useToastsStore (MAX_VISIBLE_TOASTS=5, durationMs=0), checkSession(twoFactorSetupRequired) et shouldNotifySessionExpired", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const toastsStore = useToastsStore();
    const originalFetch = globalThis.fetch;

    try {
        // 1. Toasts: plafond MAX_VISIBLE_TOASTS=5 + durationMs=0 persistant
        const persistentId = toastsStore.pushToast({
            tone: "warning",
            title: "Toast persistant",
            durationMs: 0,
        });
        assertEquals(toastsStore.toasts[0]?.durationMs, 0);
        for (let i = 1; i <= 5; i++) {
            toastsStore.pushToast({ tone: "info", title: `Toast #${i}`, durationMs: 0 });
        }
        assertEquals(toastsStore.toasts.length, 5);
        assertEquals(
            toastsStore.toasts.some((t) => t.id === persistentId),
            false
        );
        assertEquals(toastsStore.toasts[0]?.title, "Toast #1");
        assertEquals(toastsStore.toasts[4]?.title, "Toast #5");
        toastsStore.clearToasts();

        // 2. shouldNotifySessionExpired sur CREDENTIAL_CHECK_401_PATHS
        assertEquals(
            shouldNotifySessionExpired("/account/password", "Mot de passe actuel invalide"),
            false
        );
        assertEquals(
            shouldNotifySessionExpired(
                "/account/2fa/confirm",
                "Code TOTP de confirmation invalide"
            ),
            false
        );
        assertEquals(
            shouldNotifySessionExpired("/account/2fa/disable", "Mot de passe invalide"),
            false
        );
        assertEquals(
            shouldNotifySessionExpired("/account/2fa/disable", "Code 2FA invalide"),
            false
        );
        // Toute autre erreur 401 (session expirée, token révoqué, message inconnu) DOIT déconnecter
        assertEquals(shouldNotifySessionExpired("/account/password", "Jeton JWT expiré"), true);
        assertEquals(
            shouldNotifySessionExpired("/account/password", "Authentification requise"),
            true
        );
        assertEquals(shouldNotifySessionExpired("/account/2fa/confirm", ""), true);
        assertEquals(shouldNotifySessionExpired("/account/2fa/disable", "Session révoquée"), true);

        // 3. checkSession() restaure twoFactorSetupRequired au rechargement
        const adminUser = createMockUser({ role: "ADMIN", twoFactorEnabled: false });
        globalThis.fetch = ((url: string | URL | Request) => {
            if (String(url) === "/api/auth/session") {
                return Promise.resolve(
                    jsonResponse({
                        authenticated: true,
                        setupRequired: false,
                        twoFactorSetupRequired: true,
                        expiresAt: Date.now() + 3600_000,
                        user: adminUser,
                    })
                );
            }
            return Promise.resolve(errorResponse("Mot de passe actuel invalide", 401));
        }) as typeof fetch;

        const restored = await authStore.checkSession();
        assertEquals(restored, true);
        assertEquals(authStore.twoFactorSetupRequired, true);

        // Vérifie via api.changePassword qu'un 401 mot de passe invalide n'expire pas la session
        let rejectedPassword = false;
        try {
            await api.changePassword({
                currentPassword: "wrong",
                newPassword: "NewStrong!Password12",
            });
        } catch {
            rejectedPassword = true;
        }
        assertEquals(rejectedPassword, true);
        assertEquals(authStore.isAuthenticated, true);

        // Tandis qu'un 401 générique sur /account/2fa/confirm expire bien la session
        globalThis.fetch = (() =>
            Promise.resolve(errorResponse("Session expirée ou invalide", 401))) as typeof fetch;
        let rejectedSession = false;
        try {
            await api.confirm2fa({ code: "123456" });
        } catch {
            rejectedSession = true;
        }
        assertEquals(rejectedSession, true);
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(authStore.twoFactorSetupRequired, false);
    } finally {
        authStore.clearRefreshTimer();
        toastsStore.clearToasts();
        globalThis.fetch = originalFetch;
    }
});

Deno.test("Login page navigation (#login + returnTo + /login + délai refresh proactif)", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const originalFetch = globalThis.fetch;
    const originalWindow = (globalThis as unknown as { window?: unknown }).window;
    const replacedUrls: string[] = [];

    const mockWindow = {
        location: { hash: "#synthesis", pathname: "/" },
        history: {
            replaceState: (_data: unknown, _unused: string, url: string) => {
                replacedUrls.push(url);
                const hashIdx = url.indexOf("#");
                mockWindow.location.pathname = hashIdx >= 0 ? url.slice(0, hashIdx) || "/" : url;
                mockWindow.location.hash = hashIdx >= 0 ? url.slice(hashIdx) : "";
            },
        },
    };

    try {
        (globalThis as unknown as { window: unknown }).window = mockWindow;
        globalThis.fetch = ((url: string | URL | Request) => {
            if (String(url) === "/api/auth/login") {
                return Promise.resolve(
                    jsonResponse({
                        authenticated: true,
                        requiresTwoFactor: false,
                        role: "dashboard",
                        userRole: "ADMIN",
                        sessionId: "sess-nav",
                        tokenType: "Bearer",
                        accessToken: "jwt-nav",
                        expiresAt: Date.now() + 3600_000,
                        user: createMockUser({ role: "ADMIN" }),
                    })
                );
            }
            if (String(url) === "/api/auth/logout") {
                return Promise.resolve(jsonResponse({ authenticated: false }));
            }
            return Promise.resolve(jsonResponse({}));
        }) as typeof fetch;

        // 1. Redirection depuis route protégée #users -> #login puis retour sur #users après login
        authStore.openLoginPage("#users", { notice: "protected" });
        assertEquals(authStore.loginPageOpen, true);
        assertEquals(authStore.returnToHash, "#users");
        assertEquals(authStore.loginNotice, "protected");
        assertEquals(mockWindow.location.hash, "#login");

        assertEquals(
            await authStore.login({ username: "alice", password: "ValidPassword!123" }),
            true
        );
        assertEquals(authStore.loginPageOpen, false);
        assertEquals(authStore.returnToHash, null);
        assertEquals(mockWindow.location.hash, "#users");

        // 2. Logout puis annulation depuis route protégée -> #synthesis (pas de boucle vers #login)
        await authStore.logout();
        authStore.openLoginPage("#users");
        authStore.closeLoginPage(true);
        assertEquals(authStore.loginPageOpen, false);
        assertEquals(mockWindow.location.hash, "#synthesis");

        // 3. Annulation depuis route publique -> restaure la route publique (#targets)
        mockWindow.location.hash = "#targets";
        authStore.openLoginPage();
        assertEquals(mockWindow.location.hash, "#login");
        authStore.closeLoginPage(true);
        assertEquals(mockWindow.location.hash, "#targets");

        // 4. Accès direct via pathname /login -> remplace l'URL en /#synthesis à la sortie
        mockWindow.location.pathname = "/login";
        mockWindow.location.hash = "";
        authStore.syncLoginRouteFromLocation();
        assertEquals(authStore.loginPageOpen, true);
        authStore.closeLoginPage(true);
        assertEquals(replacedUrls.includes("/#synthesis"), true);
        assertEquals(mockWindow.location.pathname, "/");
        assertEquals(mockWindow.location.hash, "#synthesis");

        // 5. Bornes du timer proactif (anti-overflow 32 bits + lead time)
        const now = 1_700_000_000_000;
        assertEquals(computeProactiveRefreshDelayMs(now - 10_000, now), 5_000);
        assertEquals(computeProactiveRefreshDelayMs(now + 100_000, now), 80_000);
        assertEquals(computeProactiveRefreshDelayMs(now + 3_600_000, now), 3_480_000);
        assertEquals(
            computeProactiveRefreshDelayMs(now + 86_400_000 * 60, now),
            2_147_483_647
        );
    } finally {
        authStore.clearRefreshTimer();
        globalThis.fetch = originalFetch;
        if (originalWindow !== undefined) {
            (globalThis as unknown as { window: unknown }).window = originalWindow;
        } else {
            delete (globalThis as unknown as { window?: unknown }).window;
        }
    }
});
