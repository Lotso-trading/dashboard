/// <reference lib="deno.ns" />

import {
    assertEquals,
    assertExists,
    assertMatch,
    assertNotMatch,
    assertRejects,
} from "jsr:@std/assert";
import type {
    NotificationPreferences,
    SystemLogEntry,
    SystemLogStats24h,
    TargetTrader,
    UserProfile,
    WebNotification,
    WebNotificationsListResponse,
} from "@lotso-trading/shared";
import { createPinia, setActivePinia } from "pinia";
import {
    shouldTriggerBrowserNotification,
    useWebNotifications,
} from "../src/composables/use-web-notifications.ts";
import { useAuthStore } from "../src/stores/use-auth.store.ts";
import { useLogsStore } from "../src/stores/use-logs.store.ts";
import { useNotificationsStore } from "../src/stores/use-notifications.store.ts";
import { createTargetFormDraft, validateAndBuildTargetPayload } from "../src/utils/target-form.ts";

function jsonResponse(data: unknown, status = 200): Response {
    return new Response(JSON.stringify({ success: true, data }), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function createSamplePrefs(
    overrides: Partial<NotificationPreferences> = {}
): NotificationPreferences {
    return {
        browserPushEnabled: true,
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
        dailyGainAlertUsdc: 50,
        dailyLossAlertUsdc: 25,
        ...overrides,
    };
}

function createSampleUser(overrides: Partial<UserProfile> = {}): UserProfile {
    return {
        id: "user-1",
        username: "operator1",
        email: "op@example.com",
        displayName: "Operator One",
        role: "OPERATOR",
        isActive: true,
        twoFactorEnabled: false,
        notificationPreferences: createSamplePrefs(),
        lastLoginAt: 1_700_000_000_000,
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
        ...overrides,
    };
}

function createSampleNotification(overrides: Partial<WebNotification> = {}): WebNotification {
    return {
        id: "notif-1",
        category: "TRADE",
        severity: "success",
        title: "Achat copié (Whale Alpha) — 20.00 USDC",
        body: '40.00 parts "Yes" à 0.500 USDC',
        targetAddress: "0x1111111111111111111111111111111111111111",
        targetAlias: "Whale Alpha",
        isDryRun: true,
        metadata: { side: "BUY", status: "FILLED" },
        isRead: false,
        createdAt: 1_700_000_000_000,
        ...overrides,
    };
}

function createSampleLog(overrides: Partial<SystemLogEntry> = {}): SystemLogEntry {
    return {
        id: "log-1",
        level: "INFO",
        source: "TRADING",
        category: "TRADE_EXECUTED",
        message: "Achat simulé exécuté avec succès",
        createdAt: 1_700_000_000_000,
        ...overrides,
    };
}

function createSampleTarget(overrides: Partial<TargetTrader> = {}): TargetTrader {
    return {
        id: "target-1",
        address: "0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E",
        alias: "Whale Alpha",
        enabled: true,
        weightMultiplier: 1.5,
        sizingModeOverride: "PERCENT_BALANCE",
        balancePercentPerTrade: 0.05,
        maxUsdcPerTrade: 40,
        maxSlippagePercent: 3.5,
        rejectWhenOrderbookUnavailable: true,
        buyCooldownSeconds: 120,
        minTradeSizeUsdc: 2.5,
        minTradeBehavior: "SKIP",
        minWhaleTradeUsdc: 25,
        maxExposureUsdc: 250,
        allowMarketAccumulation: false,
        copySellOrders: true,
        sellExitStrategy: "FIXED_PERCENT",
        sellExitPercent: 50,
        autoRedeemEnabled: false,
        minPrice: 0.1,
        maxPrice: 0.85,
        simulationMode: true,
        notifications: {
            webEnabled: true,
            discordEnabled: true,
            notifyOnBuy: true,
            notifyOnSell: false,
            notifyOnReject: true,
            notifyOnClose: true,
            hasCustomDiscordWebhook: true,
        },
        stats: {
            totalCopiedTrades: 12,
            totalCopiedVolumeUsdc: 240,
            realizedPnlUsdc: 35,
            winRatePercent: 75,
            wonTrades: 6,
            lostTrades: 2,
        },
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
        ...overrides,
    };
}

async function readMonorepoFile(relativeFromRoot: string): Promise<string> {
    const fileUrl = new URL(`../../../${relativeFromRoot}`, import.meta.url);
    return await Deno.readTextFile(fileUrl);
}

async function readOptionalMonorepoFile(relativeFromRoot: string): Promise<string | null> {
    try {
        return await readMonorepoFile(relativeFromRoot);
    } catch (error) {
        if (error instanceof Deno.errors.NotFound) {
            return null;
        }
        throw error;
    }
}

Deno.test("useNotificationsStore - bloque le fetch pour les invités, déduplique par id/dedupKey et gère non-lus", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const notificationsStore = useNotificationsStore();
    const originalFetch = globalThis.fetch;
    let fetchCount = 0;

    try {
        globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
            fetchCount++;
            const urlStr = String(url);
            const method = (init?.method ?? "GET").toUpperCase();

            if (urlStr.startsWith("/api/notifications") && method === "GET") {
                return Promise.resolve(
                    jsonResponse({
                        items: [
                            createSampleNotification({ id: "n-1", dedupKey: "k-1", isRead: false }),
                            createSampleNotification({ id: "n-2", dedupKey: "k-2", isRead: true }),
                        ],
                        total: 2,
                        unreadCount: 1,
                        page: 1,
                        limit: 20,
                        totalPages: 1,
                    } satisfies WebNotificationsListResponse)
                );
            }
            if (urlStr === "/api/notifications/n-3/read" && method === "PATCH") {
                return Promise.resolve(
                    jsonResponse(createSampleNotification({ id: "n-3", isRead: true }))
                );
            }
            if (urlStr === "/api/notifications/read-all" && method === "POST") {
                return Promise.resolve(jsonResponse({ updatedCount: 1 }));
            }
            return Promise.resolve(jsonResponse({}));
        }) as typeof fetch;

        // Invité : fetchNotifications ne doit JAMAIS appeler /api/notifications
        authStore.isAuthenticated = false;
        notificationsStore.items = [createSampleNotification({ id: "stale" })];
        notificationsStore.unreadCount = 4;
        await notificationsStore.fetchNotifications();
        assertEquals(fetchCount, 0);
        assertEquals(notificationsStore.items.length, 0);
        assertEquals(notificationsStore.unreadCount, 0);

        // Utilisateur connecté : fetch initial
        authStore.isAuthenticated = true;
        authStore.setUserProfile(createSampleUser());
        await notificationsStore.fetchNotifications();
        assertEquals(fetchCount, 1);
        assertEquals(notificationsStore.items.length, 2);
        assertEquals(notificationsStore.unreadCount, 1);

        // Ajout temps réel WS : nouveau -> déduplication id -> déduplication dedupKey
        const added1 = notificationsStore.prependLiveNotification(
            createSampleNotification({ id: "n-3", dedupKey: "k-3", isRead: false })
        );
        assertEquals(added1, true);
        assertEquals(notificationsStore.items.length, 3);
        assertEquals(notificationsStore.unreadCount, 2);

        const dupById = notificationsStore.prependLiveNotification(
            createSampleNotification({ id: "n-3", dedupKey: "k-other", isRead: false })
        );
        assertEquals(dupById, false);
        assertEquals(notificationsStore.items.length, 3);
        assertEquals(notificationsStore.unreadCount, 2);

        const dupByDedupKey = notificationsStore.prependLiveNotification(
            createSampleNotification({ id: "n-4", dedupKey: "k-3", isRead: false })
        );
        assertEquals(dupByDedupKey, false);
        assertEquals(notificationsStore.items.length, 3);
        assertEquals(notificationsStore.unreadCount, 2);

        // Filtre Toutes / Non lues
        notificationsStore.setFilterMode("UNREAD");
        assertEquals(notificationsStore.visibleItems.length, 2);
        notificationsStore.setFilterMode("ALL");
        assertEquals(notificationsStore.visibleItems.length, 3);

        // Marquer lu unitaire
        await notificationsStore.markRead("n-3");
        assertEquals(notificationsStore.unreadCount, 1);
        assertEquals(notificationsStore.items.find((n) => n.id === "n-3")?.isRead, true);

        // Tout marquer lu
        await notificationsStore.markAllRead();
        assertEquals(notificationsStore.unreadCount, 0);
        assertEquals(
            notificationsStore.items.every((n) => n.isRead),
            true
        );

        // Clear au logout
        notificationsStore.clearNotifications();
        assertEquals(notificationsStore.items.length, 0);
        assertEquals(notificationsStore.unreadCount, 0);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

Deno.test("useNotificationsStore.markRead - rollback retrouve le bon index si une notif WS est ajoutée pendant le PATCH", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const notificationsStore = useNotificationsStore();
    const originalFetch = globalThis.fetch;

    authStore.isAuthenticated = true;
    authStore.setUserProfile(createSampleUser());
    notificationsStore.items = [
        createSampleNotification({ id: "n-target", isRead: false, title: "Cible" }),
        createSampleNotification({ id: "n-older", isRead: true, title: "Ancienne" }),
    ];
    notificationsStore.total = 2;
    notificationsStore.unreadCount = 1;

    try {
        globalThis.fetch = (() => {
            // Simule l'arrivée d'une nouvelle notification WS pendant que le PATCH est en vol
            notificationsStore.prependLiveNotification(
                createSampleNotification({ id: "n-live", isRead: false, title: "Live WS" })
            );
            return Promise.resolve(
                new Response(
                    JSON.stringify({
                        success: false,
                        error: { code: "InternalServerError", message: "Erreur réseau" },
                    }),
                    { status: 500, headers: { "Content-Type": "application/json" } }
                )
            );
        }) as typeof fetch;

        await assertRejects(() => notificationsStore.markRead("n-target"));

        // n-live en index 0 ne doit pas être écrasée ; n-target en index 1 retrouve isRead=false
        assertEquals(notificationsStore.items[0]?.id, "n-live");
        assertEquals(notificationsStore.items[0]?.isRead, false);
        assertEquals(notificationsStore.items[1]?.id, "n-target");
        assertEquals(notificationsStore.items[1]?.isRead, false);
        assertEquals(notificationsStore.unreadCount, 2);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

Deno.test("shouldTriggerBrowserNotification & useWebNotifications - respecte onlyWhenTabHidden, filtres et Notification API", async () => {
    const basePrefs = createSamplePrefs();
    const buyNotif = createSampleNotification({
        id: "b-1",
        category: "TRADE",
        metadata: { side: "BUY", status: "FILLED" },
    });
    const sellNotif = createSampleNotification({
        id: "s-1",
        category: "TRADE",
        metadata: { side: "SELL", status: "FILLED" },
    });
    const rejectNotif = createSampleNotification({
        id: "r-1",
        category: "TRADE",
        severity: "warning",
        metadata: { side: "BUY", status: "REJECTED" },
    });
    const closeNotif = createSampleNotification({ id: "p-1", category: "POSITION" });
    const errNotif = createSampleNotification({ id: "e-1", category: "ERROR", severity: "error" });
    const summaryNotif = createSampleNotification({ id: "d-1", category: "DAILY_SUMMARY" });
    const thresholdNotif = createSampleNotification({ id: "t-1", category: "DAILY_THRESHOLD" });
    const securityNotif = createSampleNotification({ id: "sec-1", category: "SECURITY" });

    // browserPushEnabled=false bloque tout
    assertEquals(
        shouldTriggerBrowserNotification(
            buyNotif,
            createSamplePrefs({ browserPushEnabled: false }),
            true
        ),
        false
    );

    // onlyWhenTabHidden=true -> bloqué si onglet visible, autorisé si caché
    assertEquals(shouldTriggerBrowserNotification(buyNotif, basePrefs, false), false);
    assertEquals(shouldTriggerBrowserNotification(buyNotif, basePrefs, true), true);

    // onlyWhenTabHidden=false -> autorisé même onglet visible
    assertEquals(
        shouldTriggerBrowserNotification(
            buyNotif,
            createSamplePrefs({ onlyWhenTabHidden: false }),
            false
        ),
        true
    );

    // Filtres fins par type d'événement
    assertEquals(shouldTriggerBrowserNotification(rejectNotif, basePrefs, true), false);
    assertEquals(
        shouldTriggerBrowserNotification(
            rejectNotif,
            createSamplePrefs({ notifyOnReject: true }),
            true
        ),
        true
    );
    assertEquals(
        shouldTriggerBrowserNotification(
            sellNotif,
            createSamplePrefs({ notifyOnSell: false }),
            true
        ),
        false
    );
    assertEquals(
        shouldTriggerBrowserNotification(
            closeNotif,
            createSamplePrefs({ notifyOnClose: false }),
            true
        ),
        false
    );
    assertEquals(
        shouldTriggerBrowserNotification(
            errNotif,
            createSamplePrefs({ notifyOnError: false }),
            true
        ),
        false
    );
    assertEquals(
        shouldTriggerBrowserNotification(
            summaryNotif,
            createSamplePrefs({ dailySummaryEnabled: false }),
            true
        ),
        false
    );
    assertEquals(
        shouldTriggerBrowserNotification(
            thresholdNotif,
            createSamplePrefs({ dailyGainAlertUsdc: 0, dailyLossAlertUsdc: 0 }),
            true
        ),
        false
    );
    assertEquals(shouldTriggerBrowserNotification(thresholdNotif, basePrefs, true), true);
    assertEquals(shouldTriggerBrowserNotification(securityNotif, basePrefs, true), true);

    // Test composable avec Mock Notification Browser API
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    authStore.isAuthenticated = true;
    authStore.setUserProfile(createSampleUser());

    const originalNotification = (globalThis as unknown as { Notification?: unknown }).Notification;
    const originalAudioContext = (globalThis as unknown as { AudioContext?: unknown }).AudioContext;
    let audioContextCalls = 0;
    const createdNotifications: Array<{
        title: string;
        options?: NotificationOptions;
        onclick: (() => void) | null;
        closed: boolean;
    }> = [];

    class MockAudioContext {
        currentTime = 0;
        destination = {};
        constructor() {
            audioContextCalls++;
        }
        createOscillator() {
            return {
                type: "sine",
                frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
                connect() {},
                start() {},
                stop() {},
                onended: null as (() => void) | null,
            };
        }
        createGain() {
            return {
                gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
                connect() {},
            };
        }
        async close() {}
    }

    class MockBrowserNotification {
        static permission: NotificationPermission = "default";
        static async requestPermission(): Promise<NotificationPermission> {
            MockBrowserNotification.permission = "granted";
            return "granted";
        }
        onclick: (() => void) | null = null;
        closed = false;

        constructor(
            public readonly title: string,
            public readonly options?: NotificationOptions
        ) {
            createdNotifications.push(this);
        }

        close(): void {
            this.closed = true;
        }
    }

    try {
        (globalThis as unknown as { Notification: unknown }).Notification = MockBrowserNotification;
        (globalThis as unknown as { AudioContext: unknown }).AudioContext = MockAudioContext;
        const webNotifs = useWebNotifications();

        // Permission non accordée + soundEnabled=true : aucun son ne doit être joué
        authStore.setUserProfile(
            createSampleUser({
                notificationPreferences: createSamplePrefs({ soundEnabled: true }),
            })
        );
        assertEquals(webNotifs.permission.value, "default");
        const blockedPermission = webNotifs.notifyIfEligible(buyNotif, { isTabHidden: true });
        assertEquals(blockedPermission, false);
        assertEquals(audioContextCalls, 0);

        const requested = await webNotifs.requestPermission();
        assertEquals(requested, "granted");
        assertEquals(webNotifs.permission.value, "granted");

        // Bloquée si onglet visible avec onlyWhenTabHidden=true
        const blockedVisible = webNotifs.notifyIfEligible(buyNotif, { isTabHidden: false });
        assertEquals(blockedVisible, false);
        assertEquals(createdNotifications.length, 0);
        assertEquals(audioContextCalls, 0);

        // Déclenchée si onglet caché et clic focalise/marque lu (+ son joué uniquement à l'envoi)
        let clickedId: string | null = null;
        const triggered = webNotifs.notifyIfEligible(buyNotif, {
            isTabHidden: true,
            onClick: (n) => {
                clickedId = n.id;
            },
        });
        assertEquals(triggered, true);
        assertEquals(createdNotifications.length, 1);
        assertEquals(audioContextCalls, 1);
        assertEquals(createdNotifications[0]?.title, buyNotif.title);
        createdNotifications[0]?.onclick?.();
        assertEquals(clickedId, "b-1");
        assertEquals(createdNotifications[0]?.closed, true);
    } finally {
        if (originalNotification === undefined) {
            delete (globalThis as unknown as { Notification?: unknown }).Notification;
        } else {
            (globalThis as unknown as { Notification: unknown }).Notification =
                originalNotification;
        }
        if (originalAudioContext === undefined) {
            delete (globalThis as unknown as { AudioContext?: unknown }).AudioContext;
        } else {
            (globalThis as unknown as { AudioContext: unknown }).AudioContext =
                originalAudioContext;
        }
    }
});

Deno.test("useLogsStore - filtre, pagine, ajoute les entrées WS sans doublon et purge les logs", async () => {
    setActivePinia(createPinia());
    const logsStore = useLogsStore();
    const originalFetch = globalThis.fetch;
    const requestedUrls: string[] = [];

    const initialStats: SystemLogStats24h = {
        total: 10,
        debugCount: 1,
        infoCount: 5,
        warnCount: 2,
        errorCount: 1,
        criticalCount: 1,
    };

    try {
        globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
            const urlStr = String(url);
            const method = (init?.method ?? "GET").toUpperCase();
            requestedUrls.push(`${method} ${urlStr}`);

            if (urlStr === "/api/logs/stats" && method === "GET") {
                return Promise.resolve(jsonResponse(initialStats));
            }
            if (urlStr.startsWith("/api/logs/prune") && method === "DELETE") {
                return Promise.resolve(jsonResponse({ deletedCount: 12 }));
            }
            if (urlStr.startsWith("/api/logs") && method === "GET") {
                return Promise.resolve(
                    jsonResponse({
                        items: [
                            createSampleLog({ id: "l-2", level: "ERROR", source: "BOT" }),
                            createSampleLog({ id: "l-1", level: "INFO", source: "TRADING" }),
                        ],
                        total: 2,
                        page: urlStr.includes("page=2") ? 2 : 1,
                        limit: urlStr.includes("limit=2") ? 2 : 20,
                        totalPages: 1,
                    })
                );
            }
            return Promise.resolve(jsonResponse({}));
        }) as typeof fetch;

        await logsStore.setPageSize(2);
        await logsStore.fetchStats();
        assertEquals(logsStore.items.length, 2);
        assertEquals(logsStore.stats24h.errorCount, 1);

        // Changement de filtre -> page 1 + paramètres URL exacts
        await logsStore.setLevelFilter("ERROR");
        await logsStore.setSourceFilter("BOT");
        await logsStore.setSearch("timeout");
        assertEquals(
            requestedUrls.some(
                (u) => u === "GET /api/logs?page=1&limit=2&level=ERROR&source=BOT&search=timeout"
            ),
            true
        );

        // Flux WS temps réel sur page 1 : entrée correspondante ajoutée, page limitée à `limit`
        const addedMatching = logsStore.prependLiveLog(
            createSampleLog({
                id: "l-3",
                level: "ERROR",
                source: "BOT",
                message: "API timeout polymarket",
            }),
            { isAdmin: true }
        );
        assertEquals(addedMatching, true);
        assertEquals(logsStore.items.length, 2);
        assertEquals(logsStore.items[0]?.id, "l-3");
        assertEquals(logsStore.stats24h.errorCount, 2);
        assertEquals(logsStore.stats24h.total, 11);

        // Doublon WS ignoré (ni liste ni stats incrémentées)
        const dup = logsStore.prependLiveLog(
            createSampleLog({
                id: "l-3",
                level: "ERROR",
                source: "BOT",
                message: "API timeout polymarket",
            }),
            { isAdmin: true }
        );
        assertEquals(dup, false);
        assertEquals(logsStore.stats24h.errorCount, 2);
        assertEquals(logsStore.stats24h.total, 11);

        // Entrée AUTH ignorée pour non-ADMIN
        const authIgnored = logsStore.prependLiveLog(
            createSampleLog({
                id: "l-auth",
                level: "ERROR",
                source: "AUTH",
                message: "timeout login",
            }),
            { isAdmin: false }
        );
        assertEquals(authIgnored, false);

        // Pause flux WS
        logsStore.toggleStreamPaused();
        assertEquals(logsStore.streamPaused, true);
        const whilePaused = logsStore.prependLiveLog(
            createSampleLog({
                id: "l-4",
                level: "ERROR",
                source: "BOT",
                message: "timeout ignored while paused",
            }),
            { isAdmin: true }
        );
        assertEquals(whilePaused, false);

        // Purge logs
        const deletedCount = await logsStore.pruneLogs(14);
        assertEquals(deletedCount, 12);
        assertEquals(
            requestedUrls.some((u) => u === "DELETE /api/logs/prune?days=14"),
            true
        );
    } finally {
        globalThis.fetch = originalFetch;
    }
});

Deno.test("target-form helpers - valide tous les champs V2 et préserve/efface le webhook Discord secret sans fuite", () => {
    const globalConfig = { minPrice: 0.05, maxPrice: 0.9 };
    const sampleTarget = createSampleTarget();

    // 1. Draft d'édition ne préremplit jamais le secret webhook Discord
    const editDraft = createTargetFormDraft(sampleTarget);
    assertEquals(editDraft.simulationMode, true);
    assertEquals(editDraft.maxSlippagePercent, "3.5");
    assertEquals(editDraft.buyCooldownSeconds, "120");
    assertEquals(editDraft.balancePercentDisplay, "5");
    assertEquals(editDraft.sellExitStrategy, "FIXED_PERCENT");
    assertEquals(editDraft.sellExitPercent, "50");
    assertEquals(editDraft.notifications.hasCustomDiscordWebhook, true);
    assertEquals(editDraft.notifications.discordWebhookUrl, "");
    assertEquals(editDraft.notifications.clearDiscordWebhook, false);

    // 2. Sauvegarde sans toucher au webhook -> discordWebhookUrl OMIS (préserve le secret en BDD)
    const preserveRes = validateAndBuildTargetPayload(editDraft, {
        isEditMode: true,
        globalConfig,
    });
    assertEquals(preserveRes.valid, true);
    if (preserveRes.valid && preserveRes.updatePayload) {
        assertEquals(preserveRes.updatePayload.simulationMode, true);
        assertEquals(preserveRes.updatePayload.maxSlippagePercent, 3.5);
        assertEquals(preserveRes.updatePayload.buyCooldownSeconds, 120);
        assertEquals(preserveRes.updatePayload.balancePercentPerTrade, 0.05);
        assertEquals(preserveRes.updatePayload.notifications?.notifyOnReject, true);
        assertEquals("discordWebhookUrl" in (preserveRes.updatePayload.notifications ?? {}), false);
    }

    // 3. Suppression explicite du webhook -> discordWebhookUrl: null + réinitialisation champs optionnels -> null
    const clearDraft = {
        ...editDraft,
        notifications: {
            ...editDraft.notifications,
            clearDiscordWebhook: true,
        },
        maxSlippagePercent: "",
        buyCooldownSeconds: "",
    };
    const clearRes = validateAndBuildTargetPayload(clearDraft, {
        isEditMode: true,
        globalConfig,
    });
    assertEquals(clearRes.valid, true);
    if (clearRes.valid && clearRes.updatePayload) {
        assertEquals(clearRes.updatePayload.notifications?.discordWebhookUrl, null);
        assertEquals(clearRes.updatePayload.maxSlippagePercent, null);
        assertEquals(clearRes.updatePayload.buyCooldownSeconds, null);
    }

    // 4. Validation stricte : slippage > 25%, cooldown décimal/négatif, webhook non HTTP(S)
    const badSlippage = validateAndBuildTargetPayload(
        { ...editDraft, maxSlippagePercent: "30" },
        { isEditMode: true, globalConfig }
    );
    assertEquals(badSlippage.valid, false);

    const badCooldown = validateAndBuildTargetPayload(
        { ...editDraft, buyCooldownSeconds: "12.5" },
        { isEditMode: true, globalConfig }
    );
    assertEquals(badCooldown.valid, false);

    const badWebhook = validateAndBuildTargetPayload(
        {
            ...editDraft,
            notifications: {
                ...editDraft.notifications,
                discordWebhookUrl: "ftp://invalid-webhook",
            },
        },
        { isEditMode: true, globalConfig }
    );
    assertEquals(badWebhook.valid, false);

    // 5. Création avec simulationMode + notifications + nouveau webhook
    const createDraft = createTargetFormDraft(null);
    createDraft.address = "0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E";
    createDraft.alias = "Nouvelle Baleine";
    createDraft.simulationMode = true;
    createDraft.maxSlippagePercent = "4";
    createDraft.buyCooldownSeconds = "45";
    createDraft.notifications.discordWebhookUrl = "https://discord.com/api/webhooks/123/abc";
    const createRes = validateAndBuildTargetPayload(createDraft, {
        isEditMode: false,
        globalConfig,
    });
    assertEquals(createRes.valid, true);
    if (createRes.valid && createRes.createPayload) {
        assertEquals(createRes.createPayload.simulationMode, true);
        assertEquals(createRes.createPayload.maxSlippagePercent, 4);
        assertEquals(createRes.createPayload.buyCooldownSeconds, 45);
        assertEquals(
            createRes.createPayload.notifications?.discordWebhookUrl,
            "https://discord.com/api/webhooks/123/abc"
        );
    }
});

Deno.test("Audit Task 4 - NotificationBellMenu, LogsErrorsView, TargetFormModal, TargetsFollowTable, .env & Docker", async () => {
    const [
        headerVue,
        bellVue,
        logsVue,
        dashboardVue,
        targetModalVue,
        targetsTableVue,
        appIconVue,
        envExample,
        dockerCompose,
        dockerSwarm,
    ] = await Promise.all([
        readMonorepoFile("services/dashboard/src/components/HeaderNavbar.vue"),
        readMonorepoFile("services/dashboard/src/components/NotificationBellMenu.vue"),
        readMonorepoFile("services/dashboard/src/views/LogsErrorsView.vue"),
        readMonorepoFile("services/dashboard/src/views/DashboardView.vue"),
        readMonorepoFile("services/dashboard/src/components/TargetFormModal.vue"),
        readMonorepoFile("services/dashboard/src/components/TargetsFollowTable.vue"),
        readMonorepoFile("services/dashboard/src/components/ui/AppIcon.vue"),
        readOptionalMonorepoFile(".env.example"),
        readOptionalMonorepoFile("docker-compose.yml"),
        readOptionalMonorepoFile("docker-compose.swarm.yml"),
    ]);

    for (const [name, content] of [
        ["NotificationBellMenu.vue", bellVue],
        ["LogsErrorsView.vue", logsVue],
        ["TargetFormModal.vue", targetModalVue],
        ["TargetsFollowTable.vue", targetsTableVue],
        ["HeaderNavbar.vue", headerVue],
        ["DashboardView.vue", dashboardVue],
    ] as const) {
        assertNotMatch(content, /\b(?:window\.)?(?:confirm|alert)\s*\(/, `${name} confirm/alert`);
        assertNotMatch(content, /:\s*any\b|\bas\s+any\b/, `${name} any`);
    }

    // HeaderNavbar : NotificationBellMenu STRICTEMENT dans le bloc authentifié
    assertMatch(headerVue, /<NotificationBellMenu\b/);
    const authBlockIdx = headerVue.indexOf("authStore.isAuthenticated && authStore.user");
    const bellIdx = headerVue.indexOf("<NotificationBellMenu");
    assertEquals(authBlockIdx !== -1 && bellIdx > authBlockIdx, true);

    // DashboardView : LogsErrorsView + écouteurs WS notification:created & log:created
    assertMatch(dashboardVue, /<LogsErrorsView\b/);
    assertMatch(dashboardVue, /onNotificationCreated/);
    assertMatch(dashboardVue, /onLogCreated/);

    // LogsErrorsView : garde AUTH pour canAdmin + bouton purge protégé par ActionLockWrapper require-admin + AppConfirmModal
    assertMatch(logsVue, /canAdmin/);
    assertMatch(logsVue, /:require-admin="true"/);
    assertMatch(logsVue, /AppConfirmModal/);

    // TargetFormModal & TargetsFollowTable : novalidate, 4 onglets + tabpanels, simulationMode, webhook secret, toggle Simu ON/OFF protégé
    assertMatch(targetModalVue, /<form[^>]*\bnovalidate\b/);
    assertMatch(targetModalVue, /role="tabpanel"/);
    assertMatch(targetModalVue, /simulationMode/);
    assertMatch(targetModalVue, /maxSlippagePercent/);
    assertMatch(targetModalVue, /buyCooldownSeconds/);
    assertMatch(targetModalVue, /Laisser vide pour conserver/);
    assertMatch(bellVue, /name="bell"/);
    assertNotMatch(bellVue, /:name="notificationsStore\.hasUnread \? 'bell' : 'bell'"/);
    assertMatch(targetsTableVue, /SIMU ON/);
    assertMatch(targetsTableVue, /simulationMode/);
    assertMatch(targetsTableVue, /AppConfirmModal/);

    // Vérification icônes utilisées dans AppIcon.vue
    for (const iconKey of [
        "bell",
        "bell-off",
        "check-check",
        "terminal",
        "trash",
        "webhook",
        "sliders",
        "shield",
        "scale",
    ]) {
        assertExists(
            appIconVue.match(new RegExp(`["']?${iconKey}["']?\\s*:`)),
            `Icône manquante dans AppIcon.vue: ${iconKey}`
        );
    }

    // Nettoyage .env.example, docker-compose.yml, docker-compose.swarm.yml
    const forbiddenLegacyEnvVars = [
        "DASHBOARD_PASSWORD",
        "POLYMARKET_PRIVATE_KEY",
        "POLYMARKET_FUNDER_ADDRESS",
        "POLYMARKET_SIGNATURE_TYPE",
        "POLYMARKET_CLOB_API_URL",
        "POLYMARKET_DATA_API_URL",
        "POLYMARKET_RELAYER_URL",
        "POLYMARKET_RELAYER_API_KEY",
        "POLYMARKET_BUILDER_API_KEY",
        "POLYGON_RPC_URL",
        "POLYGON_WS_RPC_URL",
        "CTF_EXCHANGE_ADDRESS",
        "NEG_RISK_EXCHANGE_ADDRESS",
        "DISCORD_BUY_WEBHOOK_URL",
        "DISCORD_SELL_WEBHOOK_URL",
        "DISCORD_CLOSED_POSITIONS_WEBHOOK_URL",
        "DISCORD_AUTO_REDEEM_WEBHOOK_URL",
        "DISCORD_WEBHOOK_URL",
        "DRY_RUN",
        "SIMULATED_BALANCE_USDC",
        "BALANCE_PERCENT_PER_TRADE",
        "AUTO_SETUP_APPROVALS",
        "POLLING_INTERVAL_MS",
        "ENABLE_POLYGON_RPC_TRACKER",
        "DEBUG_POLYGON_RPC",
    ];

    for (const [fileLabel, content] of [
        [".env.example", envExample],
        ["docker-compose.yml", dockerCompose],
        ["docker-compose.swarm.yml", dockerSwarm],
    ] as const) {
        if (content === null) continue;
        for (const legacyKey of forbiddenLegacyEnvVars) {
            assertEquals(
                content.includes(legacyKey),
                false,
                `${fileLabel} contient encore la variable supprimée ${legacyKey}`
            );
        }
    }

    if (envExample !== null) {
        assertMatch(envExample, /CONFIG_ENCRYPTION_KEY/);
        assertMatch(envExample, /JWT_PRIVATE_KEY/);
        assertMatch(envExample, /BOT_INTERNAL_API_KEY/);
    }
    if (dockerCompose !== null) {
        assertMatch(dockerCompose, /CONFIG_ENCRYPTION_KEY/);
    }
    if (dockerSwarm !== null) {
        assertMatch(dockerSwarm, /CONFIG_ENCRYPTION_KEY/);
    }
});
