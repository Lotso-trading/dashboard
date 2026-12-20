import type { UserRole } from "@lotso-trading/shared";

export type DashboardTab =
    | "SYNTHESIS"
    | "PERIOD_SUMMARY"
    | "OVERVIEW"
    | "TARGETS"
    | "POSITIONS"
    | "CLOSED_JOURNAL"
    | "FEED"
    | "RISK"
    | "ACCOUNT"
    | "LOGS"
    | "USERS"
    | "SYSTEM_CONFIG";

export type DashboardTabIcon =
    | "gem"
    | "calendar-range"
    | "bar-chart"
    | "target"
    | "layers"
    | "scroll-text"
    | "zap"
    | "settings"
    | "user"
    | "terminal"
    | "users"
    | "database";

export type TabAccessRequirement = "PUBLIC" | "AUTHENTICATED" | "OPERATOR_OR_ADMIN" | "ADMIN";

export interface NavigationAuthContext {
    isAuthenticated: boolean;
    role: UserRole | null;
}

export interface DashboardTabDefinition {
    id: DashboardTab;
    hash: string;
    label: string;
    shortLabel: string;
    icon: DashboardTabIcon;
    access: TabAccessRequirement;
}

export const DASHBOARD_TAB_DEFINITIONS: readonly DashboardTabDefinition[] = [
    {
        id: "SYNTHESIS",
        hash: "synthesis",
        label: "Synthèse",
        shortLabel: "Synthèse",
        icon: "gem",
        access: "PUBLIC",
    },
    {
        id: "PERIOD_SUMMARY",
        hash: "period-summary",
        label: "Bilans Périodiques",
        shortLabel: "Bilans",
        icon: "calendar-range",
        access: "PUBLIC",
    },
    {
        id: "OVERVIEW",
        hash: "overview",
        label: "Cockpit",
        shortLabel: "Cockpit",
        icon: "bar-chart",
        access: "PUBLIC",
    },
    {
        id: "TARGETS",
        hash: "targets",
        label: "Radars & Cibles",
        shortLabel: "Cibles",
        icon: "target",
        access: "PUBLIC",
    },
    {
        id: "POSITIONS",
        hash: "positions",
        label: "Positions Infiltrées",
        shortLabel: "Positions",
        icon: "layers",
        access: "PUBLIC",
    },
    {
        id: "CLOSED_JOURNAL",
        hash: "closed-journal",
        label: "Journal Clôturé",
        shortLabel: "Clôturées",
        icon: "scroll-text",
        access: "PUBLIC",
    },
    {
        id: "FEED",
        hash: "feed",
        label: "Journal Furtif",
        shortLabel: "Activité",
        icon: "zap",
        access: "PUBLIC",
    },
    {
        id: "RISK",
        hash: "risk",
        label: "Protocole & Risque",
        shortLabel: "Risque",
        icon: "settings",
        access: "PUBLIC",
    },
    {
        id: "ACCOUNT",
        hash: "account",
        label: "Mon Compte",
        shortLabel: "Compte",
        icon: "user",
        access: "AUTHENTICATED",
    },
    {
        id: "LOGS",
        hash: "logs",
        label: "Journaux",
        shortLabel: "Logs",
        icon: "terminal",
        access: "OPERATOR_OR_ADMIN",
    },
    {
        id: "USERS",
        hash: "users",
        label: "Utilisateurs",
        shortLabel: "Équipe",
        icon: "users",
        access: "ADMIN",
    },
    {
        id: "SYSTEM_CONFIG",
        hash: "system-config",
        label: "Config Système",
        shortLabel: "Système",
        icon: "database",
        access: "ADMIN",
    },
] as const;

const HASH_ALIASES: Record<string, DashboardTab> = {
    "#synthesis": "SYNTHESIS",
    "#period-summary": "PERIOD_SUMMARY",
    "#recap": "PERIOD_SUMMARY",
    "#calendar": "PERIOD_SUMMARY",
    "#overview": "OVERVIEW",
    "#targets": "TARGETS",
    "#positions": "POSITIONS",
    "#closed-journal": "CLOSED_JOURNAL",
    "#closed": "CLOSED_JOURNAL",
    "#history": "CLOSED_JOURNAL",
    "#journal": "CLOSED_JOURNAL",
    "#feed": "FEED",
    "#risk": "RISK",
    "#account": "ACCOUNT",
    "#logs": "LOGS",
    "#users": "USERS",
    "#system-config": "SYSTEM_CONFIG",
};

const TAB_HASH_MAP: Record<DashboardTab, string> = {
    SYNTHESIS: "#synthesis",
    PERIOD_SUMMARY: "#period-summary",
    OVERVIEW: "#overview",
    TARGETS: "#targets",
    POSITIONS: "#positions",
    CLOSED_JOURNAL: "#closed-journal",
    FEED: "#feed",
    RISK: "#risk",
    ACCOUNT: "#account",
    LOGS: "#logs",
    USERS: "#users",
    SYSTEM_CONFIG: "#system-config",
};

export function canAccessTab(tab: DashboardTab, auth: NavigationAuthContext): boolean {
    const def = DASHBOARD_TAB_DEFINITIONS.find((item) => item.id === tab);
    if (!def) return false;

    switch (def.access) {
        case "PUBLIC":
            return true;
        case "AUTHENTICATED":
            return auth.isAuthenticated && auth.role !== null;
        case "OPERATOR_OR_ADMIN":
            return auth.isAuthenticated && (auth.role === "OPERATOR" || auth.role === "ADMIN");
        case "ADMIN":
            return auth.isAuthenticated && auth.role === "ADMIN";
    }
}

export function getVisibleTabDefinitions(auth: NavigationAuthContext): DashboardTabDefinition[] {
    return DASHBOARD_TAB_DEFINITIONS.filter((def) => canAccessTab(def.id, auth));
}

export function getVisibleTabs(auth: NavigationAuthContext): DashboardTab[] {
    return getVisibleTabDefinitions(auth).map((def) => def.id);
}

export function parseHashToTab(hash: string): DashboardTab {
    const normalized = hash.trim().toLowerCase();
    return HASH_ALIASES[normalized] ?? "SYNTHESIS";
}

export function getTabHash(tab: DashboardTab): string {
    return TAB_HASH_MAP[tab] ?? "#synthesis";
}

export const LOGIN_HASH = "#login";

export function isLoginLocation(hash: string, pathname = "/"): boolean {
    const normalizedHash = hash.trim().toLowerCase();
    const normalizedPath = pathname.trim().toLowerCase().replace(/\/+$/, "") || "/";
    return normalizedHash === LOGIN_HASH || normalizedPath === "/login";
}

export function isProtectedHash(hash: string): boolean {
    const normalized = hash.trim().toLowerCase();
    if (!normalized || normalized === LOGIN_HASH) return false;
    const tab = parseHashToTab(normalized);
    const def = DASHBOARD_TAB_DEFINITIONS.find((item) => item.id === tab);
    return Boolean(def && def.access !== "PUBLIC");
}

export function sanitizeReturnToHash(returnTo?: string | null): string {
    const trimmed = returnTo?.trim() ?? "";
    if (!trimmed || !trimmed.startsWith("#")) return "#synthesis";
    if (trimmed.toLowerCase() === LOGIN_HASH) return "#synthesis";
    return trimmed;
}

export function resolveCancelLoginHash(returnTo?: string | null): string {
    const sanitized = sanitizeReturnToHash(returnTo);
    return isProtectedHash(sanitized) ? "#synthesis" : sanitized;
}

export function resolveTabNavigation(
    requestedTab: DashboardTab,
    auth: NavigationAuthContext
): {
    tab: DashboardTab;
    redirected: boolean;
    reason: "unauthenticated" | "forbidden" | null;
} {
    if (canAccessTab(requestedTab, auth)) {
        return {
            tab: requestedTab,
            redirected: false,
            reason: null,
        };
    }

    return {
        tab: "OVERVIEW",
        redirected: true,
        reason: auth.isAuthenticated ? "forbidden" : "unauthenticated",
    };
}
