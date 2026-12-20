/// <reference lib="deno.ns" />

import { assertEquals, assertExists, assertMatch, assertNotMatch } from "jsr:@std/assert";
import { createPinia, setActivePinia } from "pinia";
import { usePermissions } from "../src/composables/use-permissions.ts";
import { useAuthStore } from "../src/stores/use-auth.store.ts";
import { useToastsStore } from "../src/stores/use-toasts.store.ts";
import {
    evaluatePasswordRules,
    validateLoginForm,
    validateSetupAdminForm,
    validateTwoFactorCodeForm,
} from "../src/utils/auth-forms.ts";
import {
    canAccessTab,
    getTabHash,
    getVisibleTabs,
    isLoginLocation,
    isProtectedHash,
    parseHashToTab,
    resolveCancelLoginHash,
    resolveTabNavigation,
    sanitizeReturnToHash,
} from "../src/utils/navigation-permissions.ts";
import { matchesDashboardExecutionMode } from "../src/utils/ws-event-mode.ts";

async function readDashboardFile(relativePath: string): Promise<string> {
    const fileUrl = new URL(`../${relativePath}`, import.meta.url);
    return await Deno.readTextFile(fileUrl);
}

async function listSrcFiles(): Promise<string[]> {
    const srcRoot = new URL("../src/", import.meta.url);
    const results: string[] = [];

    async function walk(dirUrl: URL, prefix: string): Promise<void> {
        for await (const entry of Deno.readDir(dirUrl)) {
            const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (entry.isDirectory) {
                await walk(new URL(`${entry.name}/`, dirUrl), rel);
            } else if (
                entry.isFile &&
                (entry.name.endsWith(".ts") || entry.name.endsWith(".vue"))
            ) {
                results.push(`src/${rel}`);
            }
        }
    }

    await walk(srcRoot, "");
    return results.sort();
}

Deno.test("navigation-permissions - visibilité des onglets par rôle (guest / VIEWER / OPERATOR / ADMIN)", () => {
    const guestTabs = getVisibleTabs({ isAuthenticated: false, role: null });
    assertEquals(guestTabs, [
        "SYNTHESIS",
        "PERIOD_SUMMARY",
        "OVERVIEW",
        "TARGETS",
        "POSITIONS",
        "CLOSED_JOURNAL",
        "FEED",
        "RISK",
    ]);

    const viewerTabs = getVisibleTabs({ isAuthenticated: true, role: "VIEWER" });
    assertEquals(viewerTabs, [
        "SYNTHESIS",
        "PERIOD_SUMMARY",
        "OVERVIEW",
        "TARGETS",
        "POSITIONS",
        "CLOSED_JOURNAL",
        "FEED",
        "RISK",
        "ACCOUNT",
    ]);

    const operatorTabs = getVisibleTabs({ isAuthenticated: true, role: "OPERATOR" });
    assertEquals(operatorTabs, [
        "SYNTHESIS",
        "PERIOD_SUMMARY",
        "OVERVIEW",
        "TARGETS",
        "POSITIONS",
        "CLOSED_JOURNAL",
        "FEED",
        "RISK",
        "ACCOUNT",
        "LOGS",
    ]);

    const adminTabs = getVisibleTabs({ isAuthenticated: true, role: "ADMIN" });
    assertEquals(adminTabs, [
        "SYNTHESIS",
        "PERIOD_SUMMARY",
        "OVERVIEW",
        "TARGETS",
        "POSITIONS",
        "CLOSED_JOURNAL",
        "FEED",
        "RISK",
        "ACCOUNT",
        "LOGS",
        "USERS",
        "SYSTEM_CONFIG",
    ]);

    assertEquals(canAccessTab("SYNTHESIS", { isAuthenticated: false, role: null }), true);
    assertEquals(canAccessTab("ACCOUNT", { isAuthenticated: false, role: null }), false);
    assertEquals(canAccessTab("ACCOUNT", { isAuthenticated: true, role: "VIEWER" }), true);
    assertEquals(canAccessTab("LOGS", { isAuthenticated: true, role: "VIEWER" }), false);
    assertEquals(canAccessTab("LOGS", { isAuthenticated: true, role: "OPERATOR" }), true);
    assertEquals(canAccessTab("USERS", { isAuthenticated: true, role: "OPERATOR" }), false);
    assertEquals(canAccessTab("SYSTEM_CONFIG", { isAuthenticated: true, role: "OPERATOR" }), false);
    assertEquals(canAccessTab("USERS", { isAuthenticated: true, role: "ADMIN" }), true);
    assertEquals(canAccessTab("SYSTEM_CONFIG", { isAuthenticated: true, role: "ADMIN" }), true);
});

Deno.test("navigation-permissions - parseHashToTab et redirection sécurisée vers #overview", () => {
    assertEquals(parseHashToTab(""), "SYNTHESIS");
    assertEquals(parseHashToTab("#synthesis"), "SYNTHESIS");
    assertEquals(parseHashToTab("#recap"), "PERIOD_SUMMARY");
    assertEquals(parseHashToTab("#closed"), "CLOSED_JOURNAL");
    assertEquals(parseHashToTab("#account"), "ACCOUNT");
    assertEquals(parseHashToTab("#logs"), "LOGS");
    assertEquals(parseHashToTab("#users"), "USERS");
    assertEquals(parseHashToTab("#system-config"), "SYSTEM_CONFIG");
    assertEquals(parseHashToTab("#inconnu"), "SYNTHESIS");

    assertEquals(getTabHash("SYSTEM_CONFIG"), "#system-config");
    assertEquals(getTabHash("ACCOUNT"), "#account");
    assertEquals(getTabHash("LOGS"), "#logs");
    assertEquals(getTabHash("USERS"), "#users");

    // Invité sur onglet protégé -> redirigé vers OVERVIEW avec motif unauthenticated
    for (const protectedTab of ["ACCOUNT", "LOGS", "USERS", "SYSTEM_CONFIG"] as const) {
        assertEquals(resolveTabNavigation(protectedTab, { isAuthenticated: false, role: null }), {
            tab: "OVERVIEW",
            redirected: true,
            reason: "unauthenticated",
        });
    }

    // VIEWER sur LOGS/USERS/SYSTEM_CONFIG -> redirigé avec motif forbidden
    assertEquals(resolveTabNavigation("LOGS", { isAuthenticated: true, role: "VIEWER" }), {
        tab: "OVERVIEW",
        redirected: true,
        reason: "forbidden",
    });
    assertEquals(resolveTabNavigation("ACCOUNT", { isAuthenticated: true, role: "VIEWER" }), {
        tab: "ACCOUNT",
        redirected: false,
        reason: null,
    });

    // OPERATOR sur USERS -> redirigé, sur LOGS -> autorisé
    assertEquals(resolveTabNavigation("USERS", { isAuthenticated: true, role: "OPERATOR" }), {
        tab: "OVERVIEW",
        redirected: true,
        reason: "forbidden",
    });
    assertEquals(resolveTabNavigation("LOGS", { isAuthenticated: true, role: "OPERATOR" }), {
        tab: "LOGS",
        redirected: false,
        reason: null,
    });

    // ADMIN -> accès complet
    assertEquals(resolveTabNavigation("SYSTEM_CONFIG", { isAuthenticated: true, role: "ADMIN" }), {
        tab: "SYSTEM_CONFIG",
        redirected: false,
        reason: null,
    });

    // Routes #login / /login et assainissement returnTo
    assertEquals(isLoginLocation("#login", "/"), true);
    assertEquals(isLoginLocation("", "/login"), true);
    assertEquals(isLoginLocation("#synthesis", "/"), false);
    assertEquals(isProtectedHash("#account"), true);
    assertEquals(isProtectedHash("#users"), true);
    assertEquals(isProtectedHash("#targets"), false);
    assertEquals(isProtectedHash("#login"), false);
    assertEquals(sanitizeReturnToHash("#logs"), "#logs");
    assertEquals(sanitizeReturnToHash("#login"), "#synthesis");
    assertEquals(sanitizeReturnToHash(""), "#synthesis");
    assertEquals(resolveCancelLoginHash("#users"), "#synthesis");
    assertEquals(resolveCancelLoginHash("#targets"), "#targets");
});

Deno.test("auth-forms - règles de mot de passe fort, Setup Wizard, Login et 2FA", () => {
    const weakRules = evaluatePasswordRules("abc");
    assertEquals(
        weakRules.every((r) => r.satisfied),
        false
    );

    const strongRules = evaluatePasswordRules("Lotso$ecure2026!");
    assertEquals(strongRules.length, 6);
    assertEquals(
        strongRules.every((r) => r.satisfied),
        true
    );

    // Setup Wizard : mot de passe avec espaces aux extrémités
    const spacePwdRules = evaluatePasswordRules(" Lotso$ecure2026! ");
    assertEquals(spacePwdRules.find((r) => r.id === "noOuterSpaces")?.satisfied, false);

    // Setup Wizard : identifiant trop court ou email invalide
    const shortUserRes = validateSetupAdminForm({
        username: "ab",
        password: "Lotso$ecure2026!",
        confirmPassword: "Lotso$ecure2026!",
    });
    assertEquals(shortUserRes.valid, false);

    const badEmailRes = validateSetupAdminForm({
        username: "boss",
        email: "not-an-email",
        password: "Lotso$ecure2026!",
        confirmPassword: "Lotso$ecure2026!",
    });
    assertEquals(badEmailRes.valid, false);

    // Setup Wizard : mot de passe non concordant
    const mismatchRes = validateSetupAdminForm({
        username: "Boss",
        email: "boss@example.com",
        displayName: "Boss Admin",
        password: "Lotso$ecure2026!",
        confirmPassword: "Lotso$ecure2026?",
    });
    assertEquals(mismatchRes.valid, false);

    // Setup Wizard : mot de passe faible
    const weakSetupRes = validateSetupAdminForm({
        username: "boss",
        password: "password123",
        confirmPassword: "password123",
    });
    assertEquals(weakSetupRes.valid, false);

    // Setup Wizard : valide avec normalisation
    const okSetupRes = validateSetupAdminForm({
        username: "Boss_Admin",
        email: " BOSS@Example.COM ",
        displayName: "  ",
        password: "Lotso$ecure2026!",
        confirmPassword: "Lotso$ecure2026!",
    });
    assertEquals(okSetupRes.valid, true);
    if (okSetupRes.valid) {
        assertEquals(okSetupRes.data.username, "boss_admin");
        assertEquals(okSetupRes.data.email, "boss@example.com");
        assertEquals(okSetupRes.data.displayName, undefined);
    }

    // Login
    assertEquals(validateLoginForm({ username: "", password: "secret" }).valid, false);
    assertEquals(validateLoginForm({ username: "alice", password: "" }).valid, false);
    const okLogin = validateLoginForm({ username: " Alice ", password: "secret" });
    assertEquals(okLogin.valid, true);
    if (okLogin.valid) {
        assertEquals(okLogin.data.username, "alice");
    }

    // 2FA (TOTP 6 chiffres et code de secours)
    assertEquals(validateTwoFactorCodeForm("123").valid, false);
    assertEquals(validateTwoFactorCodeForm("123 456").valid, false);
    assertEquals(validateTwoFactorCodeForm(" 654321 ").valid, true);
    assertEquals(validateTwoFactorCodeForm("ABCD-1234").valid, true);
});

Deno.test("Lecture seule publique & verrouillage - store permissions + toasts + pas de blocage au boot", () => {
    setActivePinia(createPinia());
    const authStore = useAuthStore();
    const toastsStore = useToastsStore();
    const permissions = usePermissions();

    try {
        // Un invité déclenche requireAction -> ouvre AuthLoginView + toast info
        assertEquals(authStore.isAuthenticated, false);
        assertEquals(authStore.loginPageOpen, false);
        assertEquals(permissions.requireAction("modifier une cible"), false);
        assertEquals(authStore.loginPageOpen, true);
        assertEquals(toastsStore.toasts.length, 1);
        assertEquals(toastsStore.toasts[0]?.tone, "info");

        // Un VIEWER connecté déclenche requireAction -> toast warning, pas d'ouverture de page login
        authStore.closeLoginPage(false);
        toastsStore.clearToasts();
        authStore.isAuthenticated = true;
        authStore.setUserProfile({
            id: "v-1",
            username: "viewer",
            role: "VIEWER",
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
            createdAt: 1_700_000_000_000,
            updatedAt: 1_700_000_000_000,
        });
        assertEquals(permissions.requireAction("supprimer une cible"), false);
        assertEquals(authStore.loginPageOpen, false);
        assertEquals(toastsStore.toasts[0]?.tone, "warning");

        // Un OPERATOR connecté peut agir mais est bloqué sur requireAdmin (ex: toggle dryRun)
        toastsStore.clearToasts();
        authStore.setUserProfile({
            id: "op-1",
            username: "operator",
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
            createdAt: 1_700_000_000_000,
            updatedAt: 1_700_000_000_000,
        });
        assertEquals(permissions.canOperate.value, true);
        assertEquals(permissions.canAdmin.value, false);
        assertEquals(permissions.requireAction("modifier une cible"), true);
        assertEquals(permissions.requireAdmin("basculer en Mode Live"), false);
        assertEquals(authStore.loginPageOpen, false);
        assertEquals(toastsStore.toasts.length, 1);
        assertEquals(toastsStore.toasts[0]?.tone, "warning");
    } finally {
        toastsStore.clearToasts();
    }
});

Deno.test("UI Foundation & Audit - zéro confirm()/alert() natifs, zéro AuthLoginGate, zéro .env dans RiskSettingsPanel", async () => {
    const srcFiles = await listSrcFiles();
    assertEquals(srcFiles.includes("src/components/AuthLoginGate.vue"), false);
    assertEquals(srcFiles.includes("src/components/AuthLoginModal.vue"), false);
    assertEquals(srcFiles.includes("src/views/AuthLoginView.vue"), true);
    assertEquals(srcFiles.includes("src/components/ui/AppToastContainer.vue"), true);
    assertEquals(srcFiles.includes("src/components/ui/AppConfirmModal.vue"), true);
    assertEquals(srcFiles.includes("src/components/ui/ActionLockWrapper.vue"), true);

    for (const relPath of srcFiles) {
        const content = await readDashboardFile(relPath);
        assertNotMatch(content, /AuthLoginGate/);
        assertNotMatch(content, /\b(?:window\.)?(?:confirm|alert)\s*\(/);
    }

    const [
        appVue,
        appIconVue,
        headerVue,
        footerVue,
        dashboardVue,
        targetsVue,
        positionsVue,
        metricsGridVue,
        riskVue,
        synthesisVue,
    ] = await Promise.all([
        readDashboardFile("src/App.vue"),
        readDashboardFile("src/components/ui/AppIcon.vue"),
        readDashboardFile("src/components/HeaderNavbar.vue"),
        readDashboardFile("src/components/FooterStatus.vue"),
        readDashboardFile("src/views/DashboardView.vue"),
        readDashboardFile("src/components/TargetsFollowTable.vue"),
        readDashboardFile("src/components/PositionsTable.vue"),
        readDashboardFile("src/components/MetricsGrid.vue"),
        readDashboardFile("src/components/RiskSettingsPanel.vue"),
        readDashboardFile("src/components/FinancialSynthesisView.vue"),
    ]);

    // App.vue : shell toujours monté + toast + AuthLoginView + bannière consultation
    assertMatch(appVue, /<DashboardView\b/);
    assertMatch(appVue, /<AppToastContainer\b/);
    assertMatch(appVue, /<AuthLoginView\b/);
    assertNotMatch(appVue, /v-else-if="!authStore\.isAuthenticated"/);
    assertMatch(appVue, /Se connecter/);

    // AppIcon.vue : toutes les nouvelles icônes déclarées
    for (const iconKey of [
        "bell",
        "bell-off",
        "key",
        "users",
        "user",
        "qr-code",
        "terminal",
        "file-warning",
        "eye",
        "eye-off",
        "unlock",
        "check-check",
        "database",
        "log-in",
        "shield-check",
    ]) {
        assertExists(
            appIconVue.match(new RegExp(`["']?${iconKey}["']?\\s*:`)),
            `Icône manquante dans AppIcon.vue: ${iconKey}`
        );
    }

    // HeaderNavbar : bouton Se connecter pour invité
    assertMatch(headerVue, /openLoginPage/);
    assertMatch(headerVue, /Se connecter/);

    // Verrouillage RBAC et AppConfirmModal sur toutes les vues de mutation
    assertMatch(footerVue, /ActionLockWrapper/);
    assertMatch(footerVue, /canOperate/);

    assertMatch(dashboardVue, /navigation-permissions\.ts/);
    assertMatch(dashboardVue, /SYSTEM_CONFIG/);

    assertMatch(targetsVue, /ActionLockWrapper/);
    assertMatch(targetsVue, /AppConfirmModal/);

    assertMatch(positionsVue, /ActionLockWrapper/);
    assertMatch(positionsVue, /canOperate/);

    assertMatch(metricsGridVue, /ActionLockWrapper/);
    assertMatch(metricsGridVue, /AppConfirmModal/);

    assertMatch(riskVue, /ActionLockWrapper/);
    assertMatch(riskVue, /AppConfirmModal/);
    assertMatch(riskVue, /canAdmin/);
    assertMatch(riskVue, /\(BDD\)/);
    assertNotMatch(riskVue, /\.env/);
    assertNotMatch(riskVue, /DRY_RUN=/);

    assertMatch(synthesisVue, /ActionLockWrapper/);
    assertMatch(synthesisVue, /canOperate/);
});

Deno.test("Final Fix Wave - A11y AppModal/AppConfirmModal, guard fermeture AuthLoginView pleine page, nettoyage AppIcon et isolation WS DashboardView", async () => {
    const [appModalVue, appConfirmVue, authLoginVue, appIconVue, dashboardVue] = await Promise.all([
        readDashboardFile("src/components/ui/AppModal.vue"),
        readDashboardFile("src/components/ui/AppConfirmModal.vue"),
        readDashboardFile("src/views/AuthLoginView.vue"),
        readDashboardFile("src/components/ui/AppIcon.vue"),
        readDashboardFile("src/views/DashboardView.vue"),
    ]);

    // AppModal : role, aria-modal, aria-labelledby relié au titre h3
    assertMatch(appModalVue, /role\?:\s*"dialog"\s*\|\s*"alertdialog"/);
    assertMatch(appModalVue, /:role="role"/);
    assertMatch(appModalVue, /:aria-modal="ariaModal"/);
    assertMatch(appModalVue, /:aria-labelledby="titleId"/);
    assertMatch(appModalVue, /<h3\s+:id="titleId"/);

    // AppConfirmModal : délègue role="alertdialog" à AppModal sans doublon interne
    assertMatch(appConfirmVue, /role="alertdialog"/);
    assertEquals(appConfirmVue.match(/role="alertdialog"/g)?.length ?? 0, 1);

    // AuthLoginView : page dédiée sans overlay modal et guard pendant un login/setup en cours
    assertNotMatch(authLoginVue, /fixed\s+inset-0/);
    assertNotMatch(authLoginVue, /role="dialog"/);
    assertNotMatch(authLoginVue, /AppModal/);
    assertMatch(
        authLoginVue,
        /function handleClose\(\): void \{\s*if \(authStore\.isLoggingIn\) return;/
    );

    // AppIcon : suppression de l'icône inutilisée Mail
    assertNotMatch(appIconVue, /\bMail\b/);
    assertNotMatch(appIconVue, /\bmail\s*:\s*Mail/);

    // DashboardView + utilitaire matchesDashboardExecutionMode : filtrage strict par mode d'exécution actif
    assertMatch(dashboardVue, /matchesDashboardExecutionMode/);
    assertEquals(matchesDashboardExecutionMode(false, false), true);
    assertEquals(matchesDashboardExecutionMode(true, true), true);
    assertEquals(matchesDashboardExecutionMode(true, false), false);
    assertEquals(matchesDashboardExecutionMode(false, true), false);
    assertEquals(matchesDashboardExecutionMode(undefined, false), true);
    assertEquals(matchesDashboardExecutionMode(true, undefined), true);
});
