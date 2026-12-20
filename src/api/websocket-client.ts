import type { SystemLogEntry, UserRole, WebNotification } from "@lotso-trading/shared";
import { ref } from "vue";

export type WsEventHandler = (data: unknown) => void;

export interface WsConnectedPayload {
    role: "guest" | "user";
    userRole?: UserRole;
}

export interface WsSystemConfigUpdatedPayload {
    updatedAt: number;
}

interface WsServerMessage {
    event?: string;
    data?: unknown;
    requestId?: string;
    ok?: boolean;
    error?: { code?: string; message?: string };
}

interface PendingWsRequest {
    resolve: (data: unknown) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
}

export class WsTransportUnavailableError extends Error {
    constructor(message = "WebSocket non connecté") {
        super(message);
        this.name = "WsTransportUnavailableError";
    }
}

export class WsRpcServerError extends Error {
    readonly code: string;

    constructor(code: string, message: string) {
        super(message);
        this.name = "WsRpcServerError";
        this.code = code;
    }
}

export function buildDashboardWebSocketUrl(
    loc: Pick<Location, "protocol" | "host"> = (
        globalThis as unknown as { location?: Pick<Location, "protocol" | "host"> }
    ).location ?? { protocol: "http:", host: "localhost:5173" }
): string {
    const protocol = loc.protocol === "https:" ? "wss:" : "ws:";
    const host = loc.host || "localhost:5173";
    return `${protocol}//${host}/ws`;
}

class WebSocketClient {
    private socket: WebSocket | null = null;
    private handlers: Map<string, Set<WsEventHandler>> = new Map();
    private pendingRequests: Map<string, PendingWsRequest> = new Map();
    private readyWaiters: Set<(connected: boolean) => void> = new Set();
    private lastSubscription: Record<string, unknown> | null = null;
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private unauthorizedHandler: (() => Promise<boolean> | boolean | undefined) | null = null;
    private consecutiveUnauthorizedCloses = 0;
    private shouldReconnect = true;
    private activated = false;
    private requestCounter = 0;
    public readonly isConnected = ref(false);

    setOnUnauthorized(handler: (() => Promise<boolean> | boolean | undefined) | null): void {
        this.unauthorizedHandler = handler;
    }

    isOpen(): boolean {
        return Boolean(this.socket && this.socket.readyState === WebSocket.OPEN);
    }

    isConnecting(): boolean {
        return Boolean(this.socket && this.socket.readyState === WebSocket.CONNECTING);
    }

    private resolveReadyWaiters(connected: boolean): void {
        if (this.readyWaiters.size === 0) return;
        for (const waiter of this.readyWaiters) {
            waiter(connected);
        }
        this.readyWaiters.clear();
    }

    private rejectAllPending(reason: string): void {
        if (this.pendingRequests.size === 0) return;
        for (const [reqId, pending] of this.pendingRequests.entries()) {
            clearTimeout(pending.timer);
            pending.reject(new WsTransportUnavailableError(reason));
            this.pendingRequests.delete(reqId);
        }
    }

    private teardownCurrentSocket(reason: string): void {
        const oldSocket = this.socket;
        this.socket = null;
        this.isConnected.value = false;
        this.resolveReadyWaiters(false);
        this.rejectAllPending(reason);

        if (oldSocket) {
            oldSocket.onopen = null;
            oldSocket.onmessage = null;
            oldSocket.onclose = null;
            oldSocket.onerror = null;
            try {
                oldSocket.close();
            } catch (_err: unknown) {
                // Ignoré
            }
        }
    }

    connect(): void {
        this.shouldReconnect = true;
        this.activated = true;
        if (
            this.socket &&
            (this.socket.readyState === WebSocket.OPEN ||
                this.socket.readyState === WebSocket.CONNECTING)
        ) {
            return;
        }

        const wsUrl = buildDashboardWebSocketUrl();

        try {
            const socket = new WebSocket(wsUrl);
            this.socket = socket;

            socket.onopen = () => {
                if (this.socket !== socket) return;
                this.isConnected.value = true;
                if (this.lastSubscription) {
                    this.sendRaw({ event: "ws:subscribe", data: this.lastSubscription });
                }
                this.resolveReadyWaiters(true);
                console.log("[WebSocket] Connecté au flux temps réel de l'API");
            };

            socket.onmessage = (event) => {
                if (this.socket !== socket) return;
                try {
                    const payload = JSON.parse(event.data) as WsServerMessage;
                    if (payload?.event === "ws:response" && typeof payload.requestId === "string") {
                        const pending = this.pendingRequests.get(payload.requestId);
                        if (pending) {
                            this.pendingRequests.delete(payload.requestId);
                            clearTimeout(pending.timer);
                            if (payload.ok) {
                                pending.resolve(payload.data);
                            } else {
                                pending.reject(
                                    new WsRpcServerError(
                                        payload.error?.code || "WS_ERROR",
                                        payload.error?.message || "Erreur WebSocket"
                                    )
                                );
                            }
                        }
                        return;
                    }
                    if (payload?.event) {
                        if (payload.event === "connected") {
                            const connData = payload.data as WsConnectedPayload | undefined;
                            if (connData?.role === "user") {
                                this.consecutiveUnauthorizedCloses = 0;
                            }
                        }
                        this.emit(payload.event, payload.data);
                    }
                } catch (_err: unknown) {
                    // Ignoré
                }
            };

            socket.onclose = (event?: { code?: number }) => {
                if (this.socket !== socket) return;
                this.isConnected.value = false;
                this.socket = null;
                this.resolveReadyWaiters(false);
                this.rejectAllPending("Connexion WebSocket fermée");

                if (
                    event?.code === 4001 &&
                    this.unauthorizedHandler &&
                    this.shouldReconnect &&
                    this.consecutiveUnauthorizedCloses < 2
                ) {
                    this.consecutiveUnauthorizedCloses++;
                    void this.handleUnauthorizedClose();
                    return;
                }
                this.scheduleReconnect();
            };

            socket.onerror = () => {
                if (this.socket !== socket) return;
                this.isConnected.value = false;
                this.resolveReadyWaiters(false);
                socket.close();
            };
        } catch (_err: unknown) {
            this.isConnected.value = false;
            this.resolveReadyWaiters(false);
            this.scheduleReconnect();
        }
    }

    private async handleUnauthorizedClose(): Promise<void> {
        try {
            await this.unauthorizedHandler?.();
        } catch (_err: unknown) {
            // Erreur réseau transitoire lors du rafraîchissement : conserver l'état et réessayer
        }
        if (this.shouldReconnect && !this.socket) {
            this.scheduleReconnect();
        }
    }

    /**
     * Ferme la socket courante sans désactiver le flux et ouvre une nouvelle connexion
     * pour prendre en compte le changement de session HTTP (user <-> guest).
     */
    reconnectWithSession(options?: { onlyIfActive?: boolean }): void {
        if (options?.onlyIfActive && !this.activated && !this.socket && !this.reconnectTimer) {
            return;
        }
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        this.teardownCurrentSocket("Reconnexion WebSocket avec nouvelle session");
        this.connect();
    }

    async connectAndWait(timeoutMs = 2000): Promise<boolean> {
        this.connect();
        return await this.waitUntilReady(timeoutMs);
    }

    waitUntilReady(timeoutMs = 1500): Promise<boolean> {
        if (this.isOpen()) return Promise.resolve(true);
        if (!this.isConnecting()) return Promise.resolve(false);

        return new Promise<boolean>((resolve) => {
            const onReady = (connected: boolean) => {
                clearTimeout(timer);
                resolve(connected);
            };
            const timer = setTimeout(() => {
                this.readyWaiters.delete(onReady);
                resolve(this.isOpen());
            }, timeoutMs);
            this.readyWaiters.add(onReady);
        });
    }

    private sendRaw(payload: unknown): boolean {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            return false;
        }
        this.socket.send(JSON.stringify(payload));
        return true;
    }

    subscribe(subscription: Record<string, unknown>): void {
        this.lastSubscription = subscription;
        if (this.isOpen()) {
            this.sendRaw({ event: "ws:subscribe", data: subscription });
        }
    }

    request<T>(action: string, data?: unknown, timeoutMs = 10_000): Promise<T> {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            return Promise.reject(new WsTransportUnavailableError());
        }

        const requestId = `ws_${Date.now()}_${++this.requestCounter}`;
        return new Promise<T>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pendingRequests.delete(requestId);
                reject(new WsTransportUnavailableError(`Timeout WebSocket RPC: ${action}`));
            }, timeoutMs);

            this.pendingRequests.set(requestId, {
                resolve: resolve as (data: unknown) => void,
                reject,
                timer,
            });

            const sent = this.sendRaw({
                event: "ws:request",
                requestId,
                action,
                ...(data !== undefined ? { data } : {}),
            });
            if (!sent) {
                clearTimeout(timer);
                this.pendingRequests.delete(requestId);
                reject(new WsTransportUnavailableError());
            }
        });
    }

    on<T = unknown>(event: string, handler: (data: T) => void): () => void {
        if (!this.handlers.has(event)) {
            this.handlers.set(event, new Set());
        }
        const wrapped: WsEventHandler = (data: unknown) => {
            handler(data as T);
        };
        this.handlers.get(event)?.add(wrapped);

        return () => {
            this.handlers.get(event)?.delete(wrapped);
        };
    }

    onConnected(handler: (payload: WsConnectedPayload) => void): () => void {
        return this.on<WsConnectedPayload>("connected", handler);
    }

    onNotificationCreated(handler: (notification: WebNotification) => void): () => void {
        return this.on<WebNotification>("notification:created", handler);
    }

    onLogCreated(handler: (entry: SystemLogEntry) => void): () => void {
        return this.on<SystemLogEntry>("log:created", handler);
    }

    onSystemConfigUpdated(handler: (payload: WsSystemConfigUpdatedPayload) => void): () => void {
        return this.on<WsSystemConfigUpdatedPayload>("system-config:updated", handler);
    }

    private emit(event: string, data: unknown): void {
        const listeners = this.handlers.get(event);
        if (listeners) {
            for (const listener of listeners) {
                try {
                    listener(data);
                } catch (err: unknown) {
                    console.error(`[WebSocket] Erreur handler ${event}:`, err);
                }
            }
        }
    }

    disconnect(): void {
        this.shouldReconnect = false;
        this.activated = false;
        this.lastSubscription = null;
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        this.teardownCurrentSocket("Déconnexion WebSocket");
    }

    private scheduleReconnect(): void {
        if (!this.shouldReconnect || this.reconnectTimer) return;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.connect();
        }, 4000);
    }
}

export const wsClient = new WebSocketClient();
