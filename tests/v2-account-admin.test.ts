/// <reference lib="deno.ns" />

import {
    assertEquals,
    assertExists,
    assertMatch,
    assertNotEquals,
    assertNotMatch,
    assertRejects,
} from "jsr:@std/assert";
import {
    type PublicSystemConfigView,
    StrongPasswordSchema,
    type UserProfile,
} from "@lotso-trading/shared";
import { createPinia, setActivePinia } from "pinia";
import { useAuthStore } from "../src/stores/use-auth.store.ts";
import {
    buildSystemConfigPatch,
    createSystemConfigDraft,
    getSecretFieldStatus,
    SECRET_SYSTEM_CONFIG_KEYS,
    useSystemConfigStore,
} from "../src/stores/use-system-config.store.ts";
import { useUsersStore } from "../src/stores/use-users.store.ts";
import {
    evaluatePasswordStrength,
    generateStrongPassword,
} from "../src/utils/password-strength.ts";

function jsonResponse(data: unknown, status = 200): Response {
    return new Response(JSON.stringify({ success: true, data }), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function errorResponse(message: string, status = 400, code = "BadRequestException"): Response {
    return new Response(JSON.stringify({ success: false, error: { code, message } }), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function createSampleUser(overrides: Partial<UserProfile> = {}): UserProfile {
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

function createSamplePublicSystemConfig(
    overrides: Partial<PublicSystemConfigView> = {}
): PublicSystemConfigView {
    return {
        hasPolymarketPrivateKey: true,
        maskedPolymarketPrivateKey: "0x1234...abcd",
        hasPolymarketFunderAddress: true,
        maskedFunderAddress: "0x9999...8888",
        polymarketSignatureType: 1,
        polymarketClobApiUrl: "https://clob.polymarket.com",
        polymarketDataApiUrl: "https://data-api.polymarket.com",
        polymarketRelayerUrl: "https://relayer-v2.polymarket.com",
        hasPolymarketRelayerApiKey: true,
        maskedPolymarketRelayerApiKey: "rel_12...9999",
        polymarketRelayerApiKeyAddress: "0x1111111111111111111111111111111111111111",
        hasPolymarketBuilderApiKey: false,
        maskedPolymarketBuilderApiKey: null,
        hasPolymarketBuilderSecret: true,
        hasPolymarketBuilderPassphrase: false,
        polygonRpcUrl: "https://polygon-bor-rpc.publicnode.com",
        hasPolygonWsRpcUrl: true,
        maskedPolygonWsRpcUrl: "wss://...key1",
        ctfExchangeAddress: "0xE111180000d2663C0091e4f400237545B87B996B",
        negRiskExchangeAddress: "0xe2222d279d744050d28e00520010520000310F59",
        autoSetupApprovals: true,
        pollingIntervalMs: 500,
        enablePolygonRpcTracker: false,
        debugPolygonRpc: false,
        hasDiscordBuyWebhook: true,
        maskedDiscordBuyWebhookUrl: "https:...hook",
        hasDiscordSellWebhook: false,
        maskedDiscordSellWebhookUrl: null,
        hasDiscordClosedPositionsWebhook: false,
        maskedDiscordClosedPositionsWebhookUrl: null,
        hasDiscordAutoRedeemWebhook: false,
        maskedDiscordAutoRedeemWebhookUrl: null,
        hasDiscordWebhook: false,
        maskedDiscordWebhookUrl: null,
        requireTwoFactorForAdmins: false,
        logRetentionDays: 30,
        updatedAt: 1_700_000_000_000,
        updatedBy: "boss",
        ...overrides,
    };
}

async function readDashboardFile(relativePath: string): Promise<string> {
    const fileUrl = new URL(`../${relativePath}`, import.meta.url);
    return await Deno.readTextFile(fileUrl);
}

Deno.test("password-strength - évalue les règles, exclut le username et génère un mot de passe fort", () => {
    const empty = evaluatePasswordStrength("", "alice");
    assertEquals(empty.level, "EMPTY");
    assertEquals(empty.scorePercent, 0);
    assertEquals(empty.isValid, false);

    const weak = evaluatePasswordStrength("abc", "alice");
    assertEquals(weak.level, "WEAK");
    assertEquals(weak.isValid, false);

    const outerSpaces = evaluatePasswordStrength(" Lotso$ecure2026! ", "alice");
    assertEquals(outerSpaces.criteria.find((c) => c.id === "noOuterSpaces")?.satisfied, false);
    assertEquals(outerSpaces.isValid, false);

    const containsUser = evaluatePasswordStrength("MyALICEpass!2026", "alice");
    assertEquals(containsUser.containsUsername, true);
    assertEquals(containsUser.criteria.find((c) => c.id === "noUsername")?.satisfied, false);
    assertEquals(containsUser.isValid, false);
    assertNotEquals(containsUser.level, "STRONG");

    // Username trop court (< 3 caractères) ne doit pas bloquer
    const shortUser = evaluatePasswordStrength("ValidPass!2026", "ab");
    assertEquals(shortUser.containsUsername, false);
    assertEquals(shortUser.isValid, true);

    const good = evaluatePasswordStrength("Lotso$ecure26!", "alice");
    assertEquals(good.isValid, true);
    assertEquals(good.level, "GOOD");

    const strong = evaluatePasswordStrength("Lotso$ecure2026!Extra", "alice");
    assertEquals(strong.isValid, true);
    assertEquals(strong.level, "STRONG");
    assertEquals(strong.scorePercent, 100);

    // Générateur aléatoire fort
    const generated1 = generateStrongPassword(16, "alice");
    const generated2 = generateStrongPassword(20, "alice");
    assertEquals(generated1.length, 16);
    assertEquals(generated2.length, 20);
    assertNotEquals(generated1, generated2);
    assertEquals(StrongPasswordSchema.safeParse(generated1).success, true);
    assertEquals(StrongPasswordSchema.safeParse(generated2).success, true);
    assertEquals(evaluatePasswordStrength(generated1, "alice").isValid, true);
    assertEquals(evaluatePasswordStrength(generated2, "alice").isValid, true);
});

Deno.test("useUsersStore - CRUD utilisateurs, états de chargement et gestion d'erreurs RBAC", async () => {
    setActivePinia(createPinia());
    const usersStore = useUsersStore();
    const originalFetch = globalThis.fetch;

    const alice = createSampleUser({ id: "u-1", username: "alice", role: "ADMIN" });
    const bob = createSampleUser({ id: "u-2", username: "bob", role: "OPERATOR" });

    try {
        globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
            const urlStr = String(url);
            const method = (init?.method ?? "GET").toUpperCase();

            if (urlStr === "/api/users" && method === "GET") {
                return Promise.resolve(jsonResponse([alice]));
            }
            if (urlStr === "/api/users" && method === "POST") {
                const body = JSON.parse(String(init?.body || "{}")) as { username?: string };
                if (body.username === "alice") {
                    return Promise.resolve(
                        errorResponse(
                            "Le nom d'utilisateur 'alice' est déjà utilisé",
                            409,
                            "ConflictException"
                        )
                    );
                }
                return Promise.resolve(jsonResponse(bob, 201));
            }
            if (urlStr === "/api/users/u-2" && method === "PATCH") {
                const body = JSON.parse(String(init?.body || "{}")) as {
                    role?: UserProfile["role"];
                    isActive?: boolean;
                };
                return Promise.resolve(
                    jsonResponse({
                        ...bob,
                        ...(body.role ? { role: body.role } : {}),
                        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
                    })
                );
            }
            if (urlStr === "/api/users/u-1" && method === "DELETE") {
                return Promise.resolve(
                    errorResponse("Impossible de supprimer le dernier administrateur actif", 400)
                );
            }
            if (urlStr === "/api/users/u-2" && method === "DELETE") {
                return Promise.resolve(jsonResponse({ deleted: true, id: "u-2" }));
            }
            return Promise.resolve(jsonResponse({}));
        }) as typeof fetch;

        const fetched = await usersStore.fetchUsers();
        assertEquals(fetched.length, 1);
        assertEquals(usersStore.users.length, 1);
        assertEquals(usersStore.isLoading, false);
        assertEquals(usersStore.error, null);

        // Conflit création utilisateur existant
        await assertRejects(() =>
            usersStore.createUser({
                username: "alice",
                password: "StrongPassword!2026",
                role: "VIEWER",
            })
        );
        assertEquals(usersStore.error, "Le nom d'utilisateur 'alice' est déjà utilisé");
        assertEquals(usersStore.isSubmitting, false);

        usersStore.clearError();
        assertEquals(usersStore.error, null);

        // Création réussie
        const created = await usersStore.createUser({
            username: "bob",
            password: "StrongPassword!2026",
            role: "OPERATOR",
        });
        assertEquals(created.username, "bob");
        assertEquals(usersStore.users.length, 2);

        // Mise à jour rôle & statut
        const updated = await usersStore.updateUser("u-2", {
            role: "VIEWER",
            isActive: false,
        });
        assertEquals(updated.role, "VIEWER");
        assertEquals(updated.isActive, false);
        assertEquals(usersStore.users.find((u) => u.id === "u-2")?.role, "VIEWER");

        // Erreur suppression dernier ADMIN
        await assertRejects(() => usersStore.deleteUser("u-1"));
        assertEquals(usersStore.error, "Impossible de supprimer le dernier administrateur actif");

        // Suppression réussie
        const deleted = await usersStore.deleteUser("u-2");
        assertEquals(deleted, { deleted: true, id: "u-2" });
        assertEquals(usersStore.users.length, 1);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

Deno.test("useSystemConfigStore - draft sans fuite de secrets masqués, patch diff & validation stricte", async () => {
    setActivePinia(createPinia());
    const store = useSystemConfigStore();
    const originalFetch = globalThis.fetch;
    const capturedBodies: unknown[] = [];

    const initialView = createSamplePublicSystemConfig();

    try {
        globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
            const urlStr = String(url);
            const method = (init?.method ?? "GET").toUpperCase();
            if (urlStr === "/api/system-config" && method === "GET") {
                return Promise.resolve(jsonResponse(initialView));
            }
            if (urlStr === "/api/system-config" && method === "PUT") {
                const parsed = JSON.parse(String(init?.body || "{}"));
                capturedBodies.push(parsed);
                return Promise.resolve(
                    jsonResponse({
                        ...initialView,
                        hasPolymarketBuilderSecret: false,
                        hasPolygonWsRpcUrl: true,
                        maskedPolygonWsRpcUrl: "wss://...new1",
                        pollingIntervalMs: 750,
                        requireTwoFactorForAdmins: true,
                        updatedAt: 1_700_000_500_000,
                    } satisfies PublicSystemConfigView)
                );
            }
            return Promise.resolve(jsonResponse({}));
        }) as typeof fetch;

        const loaded = await store.fetchConfig();
        assertEquals(loaded.pollingIntervalMs, 500);
        assertEquals(store.config?.hasPolymarketPrivateKey, true);
        assertEquals(store.isLoading, false);

        // Statuts masqués vs configurés sans fuite
        assertEquals(getSecretFieldStatus(loaded, "polymarketPrivateKey"), {
            configured: true,
            maskedValue: "0x1234...abcd",
        });
        assertEquals(getSecretFieldStatus(loaded, "polymarketBuilderSecret"), {
            configured: true,
            maskedValue: null,
        });
        assertEquals(getSecretFieldStatus(loaded, "polymarketBuilderPassphrase"), {
            configured: false,
            maskedValue: null,
        });

        // Le brouillon ne préremplit JAMAIS les champs secrets avec les valeurs masquées
        const draft = createSystemConfigDraft(loaded);
        for (const secretKey of SECRET_SYSTEM_CONFIG_KEYS) {
            assertEquals(draft[secretKey].value, "");
            assertEquals(draft[secretKey].clear, false);
        }
        assertEquals(draft.polymarketClobApiUrl, loaded.polymarketClobApiUrl);
        assertEquals(draft.pollingIntervalMs, 500);

        // Sans modification -> aucun changement, aucun secret envoyé
        const untouchedResult = buildSystemConfigPatch(loaded, draft);
        assertEquals(untouchedResult.valid, true);
        if (untouchedResult.valid) {
            assertEquals(untouchedResult.hasChanges, false);
            assertEquals(untouchedResult.changedCount, 0);
            assertEquals(untouchedResult.patch, {});
        }

        // Validation stricte : clé privée invalide, WS URL invalide, polling hors bornes
        const invalidDraft = createSystemConfigDraft(loaded);
        invalidDraft.polymarketPrivateKey.value = "not-a-hex-key";
        invalidDraft.polygonWsRpcUrl.value = "https://wrong-protocol.example";
        invalidDraft.pollingIntervalMs = 50;
        const invalidRes = buildSystemConfigPatch(loaded, invalidDraft);
        assertEquals(invalidRes.valid, false);
        if (!invalidRes.valid) {
            assertExists(invalidRes.fieldErrors.polymarketPrivateKey);
            assertExists(invalidRes.fieldErrors.polygonWsRpcUrl);
            assertExists(invalidRes.fieldErrors.pollingIntervalMs);
        }

        // Refuse de soumettre une valeur masquée collée
        const maskedPasteDraft = createSystemConfigDraft(loaded);
        maskedPasteDraft.polymarketRelayerApiKey.value = "rel_12...9999";
        const maskedPasteRes = buildSystemConfigPatch(loaded, maskedPasteDraft);
        assertEquals(maskedPasteRes.valid, false);

        // Modification ciblée : effacement explicite d'un secret + nouveau secret + scalaires + effacement adresse optionnelle
        const validDraft = createSystemConfigDraft(loaded);
        validDraft.polymarketBuilderSecret.clear = true;
        validDraft.polygonWsRpcUrl.value = "wss://polygon-mainnet.g.alchemy.com/v2/newkey";
        validDraft.polymarketRelayerApiKeyAddress = "";
        validDraft.pollingIntervalMs = 750;
        validDraft.requireTwoFactorForAdmins = true;

        const validPatchRes = buildSystemConfigPatch(loaded, validDraft);
        assertEquals(validPatchRes.valid, true);
        if (validPatchRes.valid) {
            assertEquals(validPatchRes.hasChanges, true);
            assertEquals(validPatchRes.patch, {
                polymarketBuilderSecret: null,
                polygonWsRpcUrl: "wss://polygon-mainnet.g.alchemy.com/v2/newkey",
                polymarketRelayerApiKeyAddress: null,
                pollingIntervalMs: 750,
                requireTwoFactorForAdmins: true,
            });
            // Les secrets non touchés (comme polymarketPrivateKey ou discordBuyWebhookUrl) restent absents du patch
            assertEquals("polymarketPrivateKey" in validPatchRes.patch, false);
            assertEquals("discordBuyWebhookUrl" in validPatchRes.patch, false);

            const updated = await store.updateConfig(validPatchRes.patch);
            assertEquals(updated.pollingIntervalMs, 750);
            assertEquals(updated.requireTwoFactorForAdmins, true);
            assertEquals(store.isSaving, false);
            assertEquals(capturedBodies.length, 1);
            assertEquals(capturedBodies[0], validPatchRes.patch);
        }
    } finally {
        globalThis.fetch = originalFetch;
    }
});

Deno.test("Audit vues Task 3 - QR local sans fuite, zéro dialogue natif, zéro any, câblage DashboardView", async () => {
    const [accountVue, usersVue, sysCfgVue, secretFieldVue, meterVue, dashboardVue, appIconVue] =
        await Promise.all([
            readDashboardFile("src/views/AccountSettingsView.vue"),
            readDashboardFile("src/views/UsersAdminView.vue"),
            readDashboardFile("src/views/SystemConfigView.vue"),
            readDashboardFile("src/components/SystemConfigSecretField.vue"),
            readDashboardFile("src/components/PasswordStrengthMeter.vue"),
            readDashboardFile("src/views/DashboardView.vue"),
            readDashboardFile("src/components/ui/AppIcon.vue"),
        ]);

    for (const [name, content] of [
        ["AccountSettingsView.vue", accountVue],
        ["UsersAdminView.vue", usersVue],
        ["SystemConfigView.vue", sysCfgVue],
        ["SystemConfigSecretField.vue", secretFieldVue],
        ["PasswordStrengthMeter.vue", meterVue],
    ] as const) {
        assertNotMatch(
            content,
            /\b(?:window\.)?(?:confirm|alert)\s*\(/,
            `${name} ne doit pas utiliser alert/confirm natifs`
        );
        assertNotMatch(content, /:\s*any\b|\bas\s+any\b/, `${name} ne doit pas utiliser any`);
    }

    // AccountSettingsView : QR local qrcode, pas d'URL externe, pas de v-html, codes de secours, sessions, notifications
    assertMatch(accountVue, /from\s+["']qrcode["']/);
    assertMatch(accountVue, /toDataURL/);
    assertNotMatch(accountVue, /v-html/);
    assertNotMatch(accountVue, /https:\/\/.*qr|chart\.googleapis|api\.qrserver/i);
    assertMatch(accountVue, /backupCodes/);
    assertMatch(accountVue, /AppConfirmModal/);
    assertMatch(accountVue, /Notification\.requestPermission/);
    assertMatch(accountVue, /await\s+authStore\.logout\(\)/);
    assertMatch(accountVue, /authStore\.openLoginPage\("#synthesis"\)/);
    assertMatch(accountVue, /authStore\.user\?\.id/);

    // UsersAdminView : pas de reset 2FA admin inexistant, génération mot de passe fort, modals AppModal/AppConfirmModal, aria-label recherche
    assertMatch(usersVue, /generateStrongPassword/);
    assertMatch(usersVue, /evaluatePasswordStrength/);
    assertMatch(usersVue, /AppModal/);
    assertMatch(usersVue, /AppConfirmModal/);
    assertMatch(usersVue, /aria-label="Rechercher un utilisateur"/);
    assertNotMatch(usersVue, /reset.*2fa|2fa.*reset/i);

    // SystemConfigView & SystemConfigSecretField : badges Configuré / Non configuré, masquage, buildSystemConfigPatch et fetchAndReset boolean
    assertMatch(sysCfgVue, /buildSystemConfigPatch/);
    assertMatch(sysCfgVue, /SystemConfigSecretField/);
    assertMatch(sysCfgVue, /async function fetchAndReset\(\): Promise<boolean>/);
    assertMatch(secretFieldVue, /Configuré/);
    assertMatch(secretFieldVue, /Non configuré/);
    assertMatch(secretFieldVue, /Laisser vide pour conserver/);

    // DashboardView : câblage des 3 vues Task 3, maintien de LOGS placeholder pour Task 4
    assertMatch(dashboardVue, /<AccountSettingsView\b/);
    assertMatch(dashboardVue, /<UsersAdminView\b/);
    assertMatch(dashboardVue, /<SystemConfigView\b/);
    assertMatch(dashboardVue, /currentTab === 'LOGS'/);

    // AppIcon : vérifie présence des icônes utilisées
    for (const iconKey of [
        "copy",
        "user-plus",
        "save",
        "smartphone",
        "volume-2",
        "dices",
        "shield-off",
        "webhook",
    ]) {
        assertExists(
            appIconVue.match(new RegExp(`["']?${iconKey}["']?\\s*:`)),
            `Icône manquante dans AppIcon.vue: ${iconKey}`
        );
    }
});

Deno.test("useAuthStore.logout - un 401 sur /auth/logout après révocation ne déclenche pas d'erreur Session expirée", async () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const originalFetch = globalThis.fetch;

    try {
        authStore.isAuthenticated = true;
        authStore.setUserProfile(createSampleUser());
        globalThis.fetch = (() => {
            return Promise.resolve(errorResponse("Session révoquée", 401, "UnauthorizedException"));
        }) as typeof fetch;

        await authStore.logout();
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(authStore.user, null);
        assertEquals(authStore.error, null);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
