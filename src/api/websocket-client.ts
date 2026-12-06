import { ref } from "vue";

export type WsEventHandler = (data: unknown) => void;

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
    private shouldReconnect = true;
    private requestCounter = 0;
    public readonly isConnected = ref(false);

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

    connect(): void {
        this.shouldReconnect = true;
        if (
            this.socket &&
            (this.socket.readyState === WebSocket.OPEN ||
                this.socket.readyState === WebSocket.CONNECTING)
        ) {
            return;
        }

        const wsUrl = buildDashboardWebSocketUrl();

        try {
            this.socket = new WebSocket(wsUrl);

            this.socket.onopen = () => {
                this.isConnected.value = true;
                if (this.lastSubscription) {
                    this.sendRaw({ event: "ws:subscribe", data: this.lastSubscription });
                }
                this.resolveReadyWaiters(true);
                console.log("[WebSocket] Connecté au flux temps réel de l'API");
            };

            this.socket.onmessage = (event) => {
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
                        this.emit(payload.event, payload.data);
                    }
                } catch (_err: unknown) {
                    // Ignoré
                }
            };

            this.socket.onclose = () => {
                this.isConnected.value = false;
                this.socket = null;
                this.resolveReadyWaiters(false);
                this.rejectAllPending("Connexion WebSocket fermée");
                this.scheduleReconnect();
            };

            this.socket.onerror = () => {
                this.isConnected.value = false;
                this.resolveReadyWaiters(false);
                this.socket?.close();
            };
        } catch (_err: unknown) {
            this.isConnected.value = false;
            this.resolveReadyWaiters(false);
            this.scheduleReconnect();
        }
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

    on(event: string, handler: WsEventHandler): () => void {
        if (!this.handlers.has(event)) {
            this.handlers.set(event, new Set());
        }
        this.handlers.get(event)?.add(handler);

        return () => {
            this.handlers.get(event)?.delete(handler);
        };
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
        this.lastSubscription = null;
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        this.resolveReadyWaiters(false);
        this.rejectAllPending("Déconnexion WebSocket");
        if (this.socket) {
            try {
                this.socket.close();
            } catch (_err: unknown) {
                // Ignoré
            }
            this.socket = null;
        }
        this.isConnected.value = false;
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
