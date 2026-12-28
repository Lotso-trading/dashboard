import type {
    AddTargetRawInput,
    ApiResponse,
    AuthSessionStatus,
    BotMetricsSnapshot,
    ChangePasswordInput,
    ClosedPositionsTotals,
    ConfirmTwoFactorInput,
    CreateUserRawInput,
    DisableTwoFactorInput,
    ExecutedTrade,
    LoginInput,
    OpenPosition,
    PerformanceDashboardQuery,
    PerformanceDashboardResponse,
    PerformanceWindow,
    PeriodGranularity,
    PeriodSummaryQueryParsed,
    PeriodSummaryResponse,
    PublicSystemConfigView,
    RejectionCategory,
    RiskConfig,
    ServiceVersions,
    SetupAdminInput,
    SyncRequestResponse,
    SystemConfigUpdateInput,
    SystemLogEntry,
    SystemLogStats24h,
    SystemLogsQueryInput,
    TargetTrader,
    TradesQuery,
    UpdateNotificationPreferencesInput,
    UpdateProfileInput,
    UpdateRiskConfigInput,
    UpdateTargetInput,
    UpdateUserInput,
    UserProfile,
    UserRole,
    UserSessionInfo,
    VerifyTwoFactorInput,
    WebNotification,
    WebNotificationsListResponse,
    WebNotificationsQueryInput,
    WhaleTradeBotAction,
    WhaleTradeResolutionStatus,
} from "@lotso-trading/shared";
import { WsRpcServerError, WsTransportUnavailableError, wsClient } from "./websocket-client.ts";

export interface PaginatedResult<T> {
    items: T[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

export interface ClosedPositionsRequestParams {
    page?: number;
    limit?: number;
    status?: "ALL" | "WIN" | "LOSS" | "CANCELLED";
    since?: number;
}

export interface TargetsPeriodStatsParams {
    granularity: PeriodGranularity;
    periodKey?: string;
    tz?: string;
}

export interface TargetPeriodStatRow {
    readonly targetAddress: string;
    readonly trades: number;
    readonly volumeUsdc: number;
    readonly wins: number;
    readonly losses: number;
    readonly cancelled: number;
    readonly totalClosed: number;
    readonly winRatePercent: number;
    readonly realizedPnlUsdc: number;
    readonly totalInvestedUsdc: number;
    readonly totalPayoutUsdc: number;
    readonly roiPercent: number;
}

export interface TargetAvailablePeriod {
    readonly periodKey: string;
    readonly periodLabel: string;
    readonly startTimestamp: number;
    readonly endTimestamp: number;
    readonly netPnlUsdc: number;
    readonly tradesCount: number;
    readonly closedCount: number;
}

export interface TargetsPeriodStatsTotals {
    readonly netPnlUsdc: number;
    readonly volumeUsdc: number;
    readonly trades: number;
    readonly wins: number;
    readonly losses: number;
    readonly cancelled: number;
    readonly totalClosed: number;
    readonly winRatePercent: number;
    readonly totalInvestedUsdc: number;
    readonly totalPayoutUsdc: number;
    readonly roiPercent: number;
}

export interface TargetsPeriodStatsResponse {
    readonly granularity: PeriodGranularity;
    readonly periodKey: string;
    readonly periodLabel: string;
    readonly currentPeriodKey: string;
    readonly startTimestamp: number;
    readonly endTimestamp: number;
    readonly totals: TargetsPeriodStatsTotals;
    readonly items: readonly TargetPeriodStatRow[];
    readonly availablePeriods: readonly TargetAvailablePeriod[];
}

export interface GlobalMetrics
    extends Partial<Pick<BotMetricsSnapshot, "consecutiveWins" | "consecutiveLosses">> {
    totalTradedVolumeUsdc: number;
    totalCopiedTrades: number;
    totalRejectedTrades: number;
    activePositionsCount: number;
    closedPositionsCount?: number;
    initialCapitalUsdc?: number;
    totalInvestedUsdc: number;
    currentPositionsValueUsdc: number;
    unrealizedPnlUsdc: number;
    realizedPnlUsdc?: number;
    dailyRealizedPnlUsdc?: number;
    peakRealizedPnlUsdc?: number;
    totalSettledPayoutUsdc?: number;
    availableCashUsdc?: number;
    totalPortfolioValueUsdc?: number;
    activeTargetsCount: number;
}

export type PerformanceEventKind =
    | "BASELINE"
    | "REPLICATED"
    | "BOT_CLOSE"
    | "REJECTED"
    | "WHALE_ONLY"
    | "REJECTION_OUTCOME"
    | "LIVE_VALUATION";

export interface PerformancePoint {
    timestamp: number;
    eventKind?: PerformanceEventKind;
    tradeId?: string;
    detectedTradeId?: string;
    side?: "BUY" | "SELL";
    shares?: number;
    price?: number;
    costUsdc?: number;
    targetAddress?: string;
    targetAlias?: string;
    marketQuestion?: string;
    outcomeLabel?: string;
    tradeStatus?: string;
    botAction?: WhaleTradeBotAction;
    rejectionReason?: string;
    rejectionCategory?: RejectionCategory;
    whaleShares?: number;
    whaleSizeUsdc?: number;
    intendedOrderUsdc?: number;
    intendedShares?: number;
    resolutionStatus?: WhaleTradeResolutionStatus;
    potentialPnlUsdc?: number;
    potentialPnlDeltaUsdc?: number;
    isUnrealizedPotential?: boolean;
    whaleTradePnlUsdc?: number;
    whalePnlDeltaUsdc?: number;
    whaleInvestedDeltaUsdc?: number;
    botPnlDeltaUsdc?: number;
    botInvestedDeltaUsdc?: number;
    whaleCumulativePnlUsdc?: number;
    whaleCumulativeInvestedUsdc?: number;
    botCumulativeInvestedUsdc?: number;
    myCumulativePnlUsdc: number;
    portfolioValueUsdc: number;
    whaleCumulativeUsdc: number;
}

export interface OfficialWhalePnlPoint {
    readonly timestamp: number;
    readonly totalPnlUsdc: number;
    readonly realizedPnlUsdc: number;
    readonly unrealizedPnlUsdc: number;
    readonly volumeUsdc: number;
    readonly roiPercent: number;
    readonly positionsValueUsdc: number;
}

export interface OfficialWhaleSummaryRow {
    readonly targetAddress: string;
    readonly targetAlias: string;
    readonly walletAddress: string;
    readonly lastTimestamp: number;
    readonly totalPnlUsdc: number;
    readonly realizedPnlUsdc: number;
    readonly unrealizedPnlUsdc: number | null;
    readonly periodDeltaPnlUsdc: number;
    readonly volumeUsdc: number;
    readonly tradeCount: number;
    readonly roiPercent: number;
    readonly positionsValueUsdc: number | null;
    readonly biggestWinUsdc: number | null;
}

export interface OfficialWhalePnlResponse {
    readonly period: PerformanceWindow;
    readonly targetAddress: string;
    readonly timeRange: {
        readonly min: number;
        readonly max: number;
    };
    readonly totalWhalesWithData: number;
    readonly lastSyncedAt: number | null;
    readonly series: readonly OfficialWhalePnlPoint[];
    readonly whales: readonly OfficialWhaleSummaryRow[];
}

export class ApiError extends Error {
    readonly status: number;
    readonly code?: string;

    constructor(status: number, message: string, code?: string) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.code = code;
    }
}

export function isDefinitiveAuthError(err: unknown): boolean {
    return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

export interface AuthLoginSuccessResult {
    authenticated: true;
    requiresTwoFactor: false;
    role: "dashboard";
    userRole: UserRole;
    sessionId: string;
    tokenType: "Bearer";
    accessToken: string;
    expiresAt: number;
    refreshExpiresAt?: string | number | null;
    user: UserProfile;
    twoFactorSetupRequired?: boolean;
}

export interface AuthRefreshResult {
    authenticated: true;
    user: UserProfile;
    expiresAt: number | string;
    refreshExpiresAt?: string | number | null;
    twoFactorSetupRequired?: boolean;
}

export interface AuthTwoFactorChallengeResult {
    authenticated: false;
    requiresTwoFactor: true;
    challengeToken: string;
    expiresAt: number;
}

export type AuthLoginResult = AuthLoginSuccessResult | AuthTwoFactorChallengeResult;

const NON_SESSION_401_PATHS = new Set([
    "/auth/login",
    "/auth/2fa/verify",
    "/auth/setup",
    "/auth/setup/status",
    "/auth/session",
    "/auth/refresh",
    "/auth/logout",
]);

const CREDENTIAL_CHECK_401_PATHS = new Set([
    "/account/password",
    "/account/2fa/confirm",
    "/account/2fa/disable",
]);

export function shouldNotifySessionExpired(path: string, errorMessage: string): boolean {
    if (NON_SESSION_401_PATHS.has(path)) return false;
    if (CREDENTIAL_CHECK_401_PATHS.has(path)) {
        const isCredentialMismatch =
            errorMessage.includes("Mot de passe") ||
            errorMessage.includes("Code TOTP") ||
            errorMessage.includes("Code 2FA");
        return !isCredentialMismatch;
    }
    return true;
}

class HttpClient {
    private baseUrl = "/api";
    private bearerToken: string | null = null;
    private unauthorizedHandler: (() => void) | null = null;
    private refreshHandler: (() => Promise<boolean>) | null = null;
    private inFlightRefresh: Promise<boolean> | null = null;

    setBearerToken(token: string | null): void {
        this.bearerToken = token?.trim() || null;
    }

    setOnUnauthorized(handler: (() => void) | null): void {
        this.unauthorizedHandler = handler;
    }

    setRefreshHandler(handler: (() => Promise<boolean>) | null): void {
        this.refreshHandler = handler;
    }

    registerRefreshHandler(handler: (() => Promise<boolean>) | null): void {
        this.setRefreshHandler(handler);
    }

    private async attemptRefresh(): Promise<boolean> {
        if (!this.refreshHandler) return false;
        if (!this.inFlightRefresh) {
            const handler = this.refreshHandler;
            let currentPromise: Promise<boolean> | null = null;
            currentPromise = (async () => {
                try {
                    return await handler();
                } finally {
                    if (this.inFlightRefresh === currentPromise) {
                        this.inFlightRefresh = null;
                    }
                }
            })();
            this.inFlightRefresh = currentPromise;
        }
        return await this.inFlightRefresh;
    }

    private async request<T>(path: string, options: RequestInit = {}, retried = false): Promise<T> {
        const url = `${this.baseUrl}${path}`;
        const callerHeaders = (options.headers as Record<string, string> | undefined) || {};
        const hasExplicitContentType = Object.keys(callerHeaders).some(
            (key) => key.toLowerCase() === "content-type"
        );
        const hasBody = options.body !== undefined && options.body !== null && options.body !== "";
        const headers: Record<string, string> = {
            ...(hasBody && !hasExplicitContentType ? { "Content-Type": "application/json" } : {}),
            ...(this.bearerToken ? { Authorization: `Bearer ${this.bearerToken}` } : {}),
            ...callerHeaders,
        };

        const res = await fetch(url, {
            ...options,
            headers,
            credentials: options.credentials ?? "include",
        });

        let json: ApiResponse<T> | null = null;
        try {
            json = (await res.json()) as ApiResponse<T>;
        } catch {
            json = null;
        }

        const rawErrorMessage =
            json && !json.success && json.error?.message ? json.error.message : "";
        const rawErrorCode = json && !json.success ? json.error?.code : undefined;

        if (res.status === 401 && shouldNotifySessionExpired(path, rawErrorMessage)) {
            if (!retried && this.refreshHandler) {
                const refreshed = await this.attemptRefresh();
                if (refreshed) {
                    return await this.request<T>(path, options, true);
                }
                this.unauthorizedHandler?.();
                throw new ApiError(
                    res.status,
                    rawErrorMessage || `Erreur HTTP ${res.status}`,
                    rawErrorCode
                );
            }
            this.unauthorizedHandler?.();
        }

        if (!res.ok || !json?.success) {
            const errorMessage = rawErrorMessage || `Erreur HTTP ${res.status}`;
            throw new ApiError(res.status, errorMessage, rawErrorCode);
        }

        return json.data;
    }

    /**
     * Privilégie la connexion WebSocket persistante pour éviter les aller-retours HTTP.
     * Retombe sur HTTP uniquement si la socket est absente/déconnectée (ex: auth initiale ou tests unitaires).
     */
    private async transportRequest<T>(
        wsAction: string,
        wsData: unknown,
        httpFallback: () => Promise<T>
    ): Promise<T> {
        const canUseWs =
            wsClient.isOpen() || (wsClient.isConnecting() && (await wsClient.waitUntilReady(1500)));

        if (canUseWs) {
            try {
                return await wsClient.request<T>(wsAction, wsData);
            } catch (err: unknown) {
                if (err instanceof WsRpcServerError && err.code === "UNAUTHORIZED") {
                    if (this.refreshHandler) {
                        const refreshed = await this.attemptRefresh();
                        if (refreshed) {
                            const wsReady = await wsClient.waitUntilReady(1500);
                            if (wsReady) {
                                try {
                                    return await wsClient.request<T>(wsAction, wsData);
                                } catch (retryErr: unknown) {
                                    if (
                                        retryErr instanceof WsRpcServerError &&
                                        retryErr.code === "UNAUTHORIZED"
                                    ) {
                                        this.unauthorizedHandler?.();
                                        throw retryErr;
                                    }
                                    if (!(retryErr instanceof WsTransportUnavailableError)) {
                                        throw retryErr;
                                    }
                                    return await httpFallback();
                                }
                            }
                            return await httpFallback();
                        }
                        this.unauthorizedHandler?.();
                        throw err;
                    }
                    this.unauthorizedHandler?.();
                }
                if (!(err instanceof WsTransportUnavailableError)) {
                    throw err;
                }
            }
        }

        return await httpFallback();
    }

    // --- Authentification V2 (HTTP requis pour cookies HttpOnly) ---
    async getSetupStatus(): Promise<{ setupRequired: boolean }> {
        return await this.request<{ setupRequired: boolean }>("/auth/setup/status");
    }

    async setupAdmin(input: SetupAdminInput): Promise<AuthLoginSuccessResult> {
        return await this.request<AuthLoginSuccessResult>("/auth/setup", {
            method: "POST",
            body: JSON.stringify(input),
        });
    }

    async getAuthSession(): Promise<AuthSessionStatus> {
        return await this.request<AuthSessionStatus>("/auth/session");
    }

    async login(input: LoginInput): Promise<AuthLoginResult> {
        return await this.request<AuthLoginResult>("/auth/login", {
            method: "POST",
            body: JSON.stringify(input),
        });
    }

    async verifyTwoFactor(input: VerifyTwoFactorInput): Promise<AuthLoginSuccessResult> {
        return await this.request<AuthLoginSuccessResult>("/auth/2fa/verify", {
            method: "POST",
            body: JSON.stringify(input),
        });
    }

    async refreshSession(): Promise<AuthRefreshResult> {
        return await this.request<AuthRefreshResult>("/auth/refresh", {
            method: "POST",
        });
    }

    async logout(): Promise<{ authenticated: false }> {
        return await this.request<{ authenticated: false }>("/auth/logout", {
            method: "POST",
        });
    }

    // --- Mon Compte & Double Authentification (2FA) ---
    async getMyAccount(): Promise<UserProfile> {
        return await this.request<UserProfile>("/account/me");
    }

    async updateProfile(input: UpdateProfileInput): Promise<UserProfile> {
        return await this.request<UserProfile>("/account/profile", {
            method: "PATCH",
            body: JSON.stringify(input),
        });
    }

    async updateNotificationPrefs(input: UpdateNotificationPreferencesInput): Promise<UserProfile> {
        return await this.request<UserProfile>("/account/notifications", {
            method: "PATCH",
            body: JSON.stringify(input),
        });
    }

    async changePassword(
        input: ChangePasswordInput
    ): Promise<{ passwordChanged: true; sessionsRevoked: true }> {
        return await this.request<{ passwordChanged: true; sessionsRevoked: true }>(
            "/account/password",
            {
                method: "POST",
                body: JSON.stringify(input),
            }
        );
    }

    async getSessions(): Promise<UserSessionInfo[]> {
        return await this.request<UserSessionInfo[]>("/account/sessions");
    }

    async revokeSession(sessionId: string): Promise<{ revoked: true; sessionId: string }> {
        return await this.request<{ revoked: true; sessionId: string }>(
            `/account/sessions/${encodeURIComponent(sessionId)}`,
            { method: "DELETE" }
        );
    }

    async revokeOtherSessions(): Promise<{ revokedCount: number }> {
        return await this.request<{ revokedCount: number }>("/account/sessions", {
            method: "DELETE",
        });
    }

    async begin2fa(): Promise<{ secret: string; otpauthUri: string }> {
        return await this.request<{ secret: string; otpauthUri: string }>("/account/2fa/setup", {
            method: "POST",
        });
    }

    async confirm2fa(
        input: ConfirmTwoFactorInput
    ): Promise<{ twoFactorEnabled: true; backupCodes: string[] }> {
        return await this.request<{ twoFactorEnabled: true; backupCodes: string[] }>(
            "/account/2fa/confirm",
            {
                method: "POST",
                body: JSON.stringify(input),
            }
        );
    }

    async disable2fa(input: DisableTwoFactorInput): Promise<{ twoFactorEnabled: false }> {
        return await this.request<{ twoFactorEnabled: false }>("/account/2fa/disable", {
            method: "POST",
            body: JSON.stringify(input),
        });
    }

    // --- Gestion des Utilisateurs (ADMIN) ---
    async getUsers(): Promise<UserProfile[]> {
        return await this.request<UserProfile[]>("/users");
    }

    async getUser(id: string): Promise<UserProfile> {
        return await this.request<UserProfile>(`/users/${encodeURIComponent(id)}`);
    }

    async createUser(input: CreateUserRawInput): Promise<UserProfile> {
        return await this.request<UserProfile>("/users", {
            method: "POST",
            body: JSON.stringify(input),
        });
    }

    async updateUser(id: string, input: UpdateUserInput): Promise<UserProfile> {
        return await this.request<UserProfile>(`/users/${encodeURIComponent(id)}`, {
            method: "PATCH",
            body: JSON.stringify(input),
        });
    }

    async deleteUser(id: string): Promise<{ deleted: true; id: string }> {
        return await this.request<{ deleted: true; id: string }>(
            `/users/${encodeURIComponent(id)}`,
            { method: "DELETE" }
        );
    }

    // --- Configuration Système & Secrets (ADMIN) ---
    async getSystemConfig(): Promise<PublicSystemConfigView> {
        return await this.request<PublicSystemConfigView>("/system-config");
    }

    async updateSystemConfig(input: SystemConfigUpdateInput): Promise<PublicSystemConfigView> {
        return await this.request<PublicSystemConfigView>("/system-config", {
            method: "PUT",
            body: JSON.stringify(input),
        });
    }

    // --- Journaux Système (OPERATOR / ADMIN) ---
    async getLogs(
        params: Partial<SystemLogsQueryInput> = {}
    ): Promise<PaginatedResult<SystemLogEntry>> {
        const query = new URLSearchParams();
        if (params.page !== undefined) query.set("page", String(params.page));
        if (params.limit !== undefined) query.set("limit", String(params.limit));
        if (params.level) query.set("level", params.level);
        if (params.source) query.set("source", params.source);
        if (params.category?.trim()) query.set("category", params.category.trim());
        if (params.search?.trim()) query.set("search", params.search.trim());
        if (params.since !== undefined) query.set("since", String(params.since));
        if (params.until !== undefined) query.set("until", String(params.until));
        if (params.targetAddress?.trim()) query.set("targetAddress", params.targetAddress.trim());

        const queryString = query.toString() ? `?${query.toString()}` : "";
        return await this.request<PaginatedResult<SystemLogEntry>>(`/logs${queryString}`);
    }

    async getLogsStats(): Promise<SystemLogStats24h> {
        return await this.request<SystemLogStats24h>("/logs/stats");
    }

    async pruneLogs(days = 30): Promise<{ deletedCount: number }> {
        return await this.request<{ deletedCount: number }>(
            `/logs/prune?days=${encodeURIComponent(String(days))}`,
            { method: "DELETE" }
        );
    }

    // --- Notifications Web ---
    async getNotifications(
        params: Partial<WebNotificationsQueryInput> = {}
    ): Promise<WebNotificationsListResponse> {
        const query = new URLSearchParams();
        if (params.page !== undefined) query.set("page", String(params.page));
        if (params.limit !== undefined) query.set("limit", String(params.limit));
        if (params.category) query.set("category", params.category);
        if (params.severity) query.set("severity", params.severity);
        if (params.unreadOnly !== undefined) {
            query.set("unreadOnly", String(params.unreadOnly));
        }

        const queryString = query.toString() ? `?${query.toString()}` : "";
        return await this.request<WebNotificationsListResponse>(`/notifications${queryString}`);
    }

    async markNotificationRead(id: string): Promise<WebNotification> {
        return await this.request<WebNotification>(
            `/notifications/${encodeURIComponent(id)}/read`,
            { method: "PATCH" }
        );
    }

    async markAllNotificationsRead(): Promise<{ updatedCount: number }> {
        return await this.request<{ updatedCount: number }>("/notifications/read-all", {
            method: "POST",
        });
    }

    // --- Système & Versions ---
    async getSystemVersions(): Promise<ServiceVersions> {
        return await this.transportRequest("system:versions", undefined, () =>
            this.request<ServiceVersions>("/system/versions")
        );
    }

    // --- Cibles (Targets / Baleines) ---
    async getTargets(): Promise<TargetTrader[]> {
        return await this.transportRequest("targets:list", undefined, () =>
            this.request<TargetTrader[]>("/targets")
        );
    }

    async createTarget(dto: AddTargetRawInput): Promise<TargetTrader> {
        return await this.transportRequest("targets:create", dto, () =>
            this.request<TargetTrader>("/targets", {
                method: "POST",
                body: JSON.stringify(dto),
            })
        );
    }

    async updateTarget(id: string, dto: UpdateTargetInput): Promise<TargetTrader> {
        return await this.transportRequest("targets:update", { id, ...dto }, () =>
            this.request<TargetTrader>(`/targets/${id}`, {
                method: "PATCH",
                body: JSON.stringify(dto),
            })
        );
    }

    async deleteTarget(id: string): Promise<boolean> {
        const res = await this.transportRequest("targets:delete", { id }, () =>
            this.request<{ deleted: boolean }>(`/targets/${id}`, {
                method: "DELETE",
            })
        );
        return res.deleted;
    }

    async evaluateTargetScores(): Promise<TargetTrader[]> {
        return await this.request<TargetTrader[]>("/targets/evaluate-scores", {
            method: "POST",
        });
    }

    async evaluateTargetScore(id: string): Promise<TargetTrader> {
        return await this.request<TargetTrader>(`/targets/${id}/evaluate-score`, {
            method: "POST",
        });
    }

    async resetTargetCircuitBreaker(id: string): Promise<TargetTrader> {
        return await this.request<TargetTrader>(`/targets/${id}/reset-circuit-breaker`, {
            method: "POST",
        });
    }

    async getTargetsPeriodStats(
        params: TargetsPeriodStatsParams
    ): Promise<TargetsPeriodStatsResponse> {
        const wsPayload: Record<string, unknown> = {
            granularity: params.granularity,
        };
        if (params.periodKey) wsPayload.periodKey = params.periodKey;
        if (params.tz) wsPayload.tz = params.tz;

        return await this.transportRequest("targets:period-stats", wsPayload, () => {
            const query = new URLSearchParams();
            query.set("granularity", params.granularity);
            if (params.periodKey) query.set("periodKey", params.periodKey);
            if (params.tz) query.set("tz", params.tz);

            return this.request<TargetsPeriodStatsResponse>(
                `/targets/period-stats?${query.toString()}`
            );
        });
    }

    // --- Positions Ouvertes & Clôturées ---
    async getPositions(): Promise<OpenPosition[]> {
        return await this.transportRequest("positions:list", undefined, () =>
            this.request<OpenPosition[]>("/positions")
        );
    }

    async getClosedPositions(): Promise<OpenPosition[]> {
        return await this.transportRequest("positions:closed", undefined, () =>
            this.request<OpenPosition[]>("/positions/closed")
        );
    }

    async getClosedSummary(since?: number): Promise<ClosedPositionsTotals> {
        const payload = since && since > 0 ? { since } : {};
        return await this.transportRequest("positions:closed-summary", payload, () => {
            const query = since && since > 0 ? `?since=${encodeURIComponent(String(since))}` : "";
            return this.request<ClosedPositionsTotals>(`/positions/closed-summary${query}`);
        });
    }

    async getClosedPositionsPaginated(params: ClosedPositionsRequestParams = {}): Promise<{
        items: OpenPosition[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        totals: ClosedPositionsTotals;
    }> {
        const wsPayload: Record<string, unknown> = {};
        if (params.page !== undefined) wsPayload.page = params.page;
        if (params.limit !== undefined) wsPayload.limit = params.limit;
        if (params.status && params.status !== "ALL") wsPayload.status = params.status;
        else if (params.status === "ALL") wsPayload.status = "ALL";
        if (params.since !== undefined) wsPayload.since = params.since;

        return await this.transportRequest("positions:closed-paginated", wsPayload, () => {
            const query = new URLSearchParams();
            if (params.page) query.set("page", String(params.page));
            if (params.limit) query.set("limit", String(params.limit));
            if (params.status && params.status !== "ALL") query.set("status", params.status);
            if (params.since) query.set("since", String(params.since));

            const queryString = query.toString() ? `?${query.toString()}` : "";
            return this.request<{
                items: OpenPosition[];
                total: number;
                page: number;
                limit: number;
                totalPages: number;
                totals: ClosedPositionsTotals;
            }>(`/positions/closed${queryString}`);
        });
    }

    async requestPositionSync(): Promise<SyncRequestResponse> {
        return await this.transportRequest("positions:sync-request", undefined, () =>
            this.request<SyncRequestResponse>("/positions/sync-request", {
                method: "POST",
            })
        );
    }

    // --- Historique des Trades ---
    async getTrades(params: Partial<TradesQuery> = {}): Promise<{
        items: ExecutedTrade[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }> {
        const trimmedSearch = params.search?.trim();
        const wsPayload: Record<string, unknown> = {};
        if (params.page !== undefined) wsPayload.page = params.page;
        if (params.limit !== undefined) wsPayload.limit = params.limit;
        if (params.status) wsPayload.status = params.status;
        if (params.side) wsPayload.side = params.side;
        if (params.targetAddress) wsPayload.targetAddress = params.targetAddress;
        if (params.isDryRun && params.isDryRun !== "ALL") wsPayload.isDryRun = params.isDryRun;
        if (trimmedSearch) wsPayload.search = trimmedSearch;
        if (params.sortBy) wsPayload.sortBy = params.sortBy;
        if (params.sortOrder) wsPayload.sortOrder = params.sortOrder;

        return await this.transportRequest("trades:list", wsPayload, () => {
            const query = new URLSearchParams();
            if (params.page) query.set("page", String(params.page));
            if (params.limit) query.set("limit", String(params.limit));
            if (params.status) query.set("status", params.status);
            if (params.side) query.set("side", params.side);
            if (params.targetAddress) query.set("targetAddress", params.targetAddress);
            if (params.isDryRun && params.isDryRun !== "ALL") {
                query.set("isDryRun", params.isDryRun);
            }
            if (trimmedSearch) query.set("search", trimmedSearch);
            if (params.sortBy) query.set("sortBy", params.sortBy);
            if (params.sortOrder) query.set("sortOrder", params.sortOrder);

            const queryString = query.toString() ? `?${query.toString()}` : "";
            return this.request<{
                items: ExecutedTrade[];
                total: number;
                page: number;
                limit: number;
                totalPages: number;
            }>(`/trades${queryString}`);
        });
    }

    // --- Configuration du Risque ---
    async getConfig(): Promise<RiskConfig> {
        return await this.transportRequest("config:get", undefined, () =>
            this.request<RiskConfig>("/config")
        );
    }

    async updateConfig(dto: UpdateRiskConfigInput): Promise<RiskConfig> {
        return await this.transportRequest("config:update", dto, () =>
            this.request<RiskConfig>("/config", {
                method: "PUT",
                body: JSON.stringify(dto),
            })
        );
    }

    // --- Gestion du Portefeuille Virtuel (Dry Run) ---
    async depositVirtualWallet(
        amountUsdc: number
    ): Promise<{ success: boolean; simulatedBalanceUsdc: number; availableCashUsdc: number }> {
        return await this.transportRequest("config:wallet-deposit", { amountUsdc }, () =>
            this.request<{
                success: boolean;
                simulatedBalanceUsdc: number;
                availableCashUsdc: number;
            }>("/config/wallet/deposit", {
                method: "POST",
                body: JSON.stringify({ amountUsdc }),
            })
        );
    }

    async withdrawVirtualWallet(
        amountUsdc: number
    ): Promise<{ success: boolean; simulatedBalanceUsdc: number; availableCashUsdc: number }> {
        return await this.transportRequest("config:wallet-withdraw", { amountUsdc }, () =>
            this.request<{
                success: boolean;
                simulatedBalanceUsdc: number;
                availableCashUsdc: number;
            }>("/config/wallet/withdraw", {
                method: "POST",
                body: JSON.stringify({ amountUsdc }),
            })
        );
    }

    // --- Métriques PnL Globales & Bilans Périodiques ---
    async getMetrics(): Promise<GlobalMetrics> {
        return await this.transportRequest("metrics:get", undefined, () =>
            this.request<GlobalMetrics>("/metrics")
        );
    }

    async getPerformanceHistory(): Promise<PerformancePoint[]> {
        return await this.transportRequest("metrics:performance-history", {}, () =>
            this.request<PerformancePoint[]>("/metrics/performance-history")
        );
    }

    async getPerformanceDashboard(
        params: Partial<PerformanceDashboardQuery> = {}
    ): Promise<PerformanceDashboardResponse> {
        const wsPayload: Record<string, unknown> = {};
        if (params.period) wsPayload.period = params.period;
        if (params.targetAddress) wsPayload.targetAddress = params.targetAddress;
        if (params.categories !== undefined) wsPayload.categories = params.categories;
        if (params.maxPoints !== undefined) wsPayload.maxPoints = params.maxPoints;
        if (params.maxMarkers !== undefined) wsPayload.maxMarkers = params.maxMarkers;

        return await this.transportRequest("metrics:performance-dashboard", wsPayload, () => {
            const query = new URLSearchParams();
            if (params.period) query.set("period", params.period);
            if (params.targetAddress) query.set("targetAddress", params.targetAddress);
            if (params.categories !== undefined) query.set("categories", params.categories);
            if (params.maxPoints !== undefined) query.set("maxPoints", String(params.maxPoints));
            if (params.maxMarkers !== undefined) query.set("maxMarkers", String(params.maxMarkers));

            const queryString = query.toString() ? `?${query.toString()}` : "";
            return this.request<PerformanceDashboardResponse>(
                `/metrics/performance-dashboard${queryString}`
            );
        });
    }

    async getOfficialWhalePnl(
        params: { period?: PerformanceWindow; targetAddress?: string; maxPoints?: number } = {}
    ): Promise<OfficialWhalePnlResponse> {
        const wsPayload: Record<string, unknown> = {};
        if (params.period) wsPayload.period = params.period;
        if (params.targetAddress) wsPayload.targetAddress = params.targetAddress;
        if (params.maxPoints !== undefined) wsPayload.maxPoints = params.maxPoints;

        return await this.transportRequest("whale-snapshots:official-pnl", wsPayload, () => {
            const query = new URLSearchParams();
            if (params.period) query.set("period", params.period);
            if (params.targetAddress) query.set("targetAddress", params.targetAddress);
            if (params.maxPoints !== undefined) query.set("maxPoints", String(params.maxPoints));

            const queryString = query.toString() ? `?${query.toString()}` : "";
            return this.request<OfficialWhalePnlResponse>(
                `/whale-trades/official-pnl${queryString}`
            );
        });
    }

    async getPeriodSummary(
        params: Partial<PeriodSummaryQueryParsed> = {}
    ): Promise<PeriodSummaryResponse> {
        const wsPayload: Record<string, unknown> = {};
        if (params.granularity) wsPayload.granularity = params.granularity;
        if (params.page !== undefined) wsPayload.page = params.page;
        if (params.limit !== undefined) wsPayload.limit = params.limit;
        if (params.sortBy) wsPayload.sortBy = params.sortBy;
        if (params.sortOrder) wsPayload.sortOrder = params.sortOrder;
        if (params.tz) wsPayload.tz = params.tz;

        return await this.transportRequest("metrics:period-summary", wsPayload, () => {
            const query = new URLSearchParams();
            if (params.granularity) query.set("granularity", params.granularity);
            if (params.page) query.set("page", String(params.page));
            if (params.limit) query.set("limit", String(params.limit));
            if (params.sortBy) query.set("sortBy", params.sortBy);
            if (params.sortOrder) query.set("sortOrder", params.sortOrder);
            if (params.tz) query.set("tz", params.tz);

            const queryString = query.toString() ? `?${query.toString()}` : "";
            return this.request<PeriodSummaryResponse>(`/metrics/period-summary${queryString}`);
        });
    }

    // --- Reset Simulation ---
    async resetSimulation(): Promise<{ success: boolean; deletedTradesCount: number }> {
        return await this.transportRequest("trades:reset-simulation", undefined, () =>
            this.request<{ success: boolean; deletedTradesCount: number }>(
                "/trades/reset-simulation",
                { method: "POST" }
            )
        );
    }
}

export const api = new HttpClient();
