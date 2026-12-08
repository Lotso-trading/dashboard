import type { NotificationPreferences, WebNotification } from "@lotso-trading/shared";
import { ref } from "vue";
import { useAuthStore } from "../stores/use-auth.store.ts";

export type BrowserNotificationPermissionState = NotificationPermission | "unsupported";

export interface NotifyBrowserOptions {
    readonly isTabHidden?: boolean;
    readonly onClick?: (notification: WebNotification) => void;
}

export function resolveBrowserNotificationPermission(): BrowserNotificationPermissionState {
    if (typeof Notification === "undefined") {
        return "unsupported";
    }
    return Notification.permission;
}

export function isCurrentTabHidden(): boolean {
    if (typeof document === "undefined") {
        return false;
    }
    return Boolean(document.hidden || document.visibilityState === "hidden");
}

export function shouldTriggerBrowserNotification(
    notification: WebNotification,
    prefs: NotificationPreferences | null | undefined,
    isTabHidden: boolean
): boolean {
    if (!prefs?.browserPushEnabled) {
        return false;
    }
    if (prefs.onlyWhenTabHidden && !isTabHidden) {
        return false;
    }

    switch (notification.category) {
        case "DAILY_SUMMARY":
            return Boolean(prefs.dailySummaryEnabled);
        case "DAILY_THRESHOLD":
            return prefs.dailyGainAlertUsdc > 0 || prefs.dailyLossAlertUsdc > 0;
        case "TRADE": {
            const metadata = notification.metadata;
            const status = typeof metadata?.status === "string" ? metadata.status : undefined;
            if (status === "REJECTED") {
                return Boolean(prefs.notifyOnReject);
            }
            const side = typeof metadata?.side === "string" ? metadata.side : undefined;
            if (side === "SELL") {
                return Boolean(prefs.notifyOnSell);
            }
            return Boolean(prefs.notifyOnBuy);
        }
        case "POSITION":
            return Boolean(prefs.notifyOnClose);
        case "ERROR":
            return Boolean(prefs.notifyOnError);
        case "SECURITY":
            return true;
        default:
            return true;
    }
}

export function playSubtleNotificationChime(): void {
    try {
        const globalObj = globalThis as unknown as {
            AudioContext?: typeof AudioContext;
            webkitAudioContext?: typeof AudioContext;
        };
        const AudioCtx = globalObj.AudioContext ?? globalObj.webkitAudioContext;
        if (!AudioCtx) {
            return;
        }
        const ctx = new AudioCtx();
        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(660, ctx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
        gainNode.gain.setValueAtTime(0.04, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);
        oscillator.start();
        oscillator.stop(ctx.currentTime + 0.19);
        oscillator.onended = () => {
            void ctx.close().catch(() => {});
        };
    } catch {
        // Silencieux en cas de blocage autoplay ou environnement sans audio
    }
}

export function useWebNotifications() {
    const authStore = useAuthStore();
    const permission = ref<BrowserNotificationPermissionState>(
        resolveBrowserNotificationPermission()
    );

    function refreshPermission(): BrowserNotificationPermissionState {
        permission.value = resolveBrowserNotificationPermission();
        return permission.value;
    }

    async function requestPermission(): Promise<BrowserNotificationPermissionState> {
        if (typeof Notification === "undefined") {
            permission.value = "unsupported";
            return "unsupported";
        }
        try {
            const result = await Notification.requestPermission();
            permission.value = result;
            return result;
        } catch {
            return refreshPermission();
        }
    }

    function sendTestNotification(
        title = "Lotso Trading — Alertes actives",
        body = "Les notifications navigateur sont opérationnelles pour votre session."
    ): boolean {
        if (typeof Notification === "undefined" || Notification.permission !== "granted") {
            refreshPermission();
            return false;
        }
        try {
            const instance = new Notification(title, {
                body,
                tag: "lotso-test-notification",
            });
            instance.onclick = () => {
                try {
                    if (typeof window !== "undefined") {
                        window.focus?.();
                    }
                } catch {
                    // Ignoré
                }
                instance.close?.();
            };
            return true;
        } catch {
            return false;
        }
    }

    function notifyIfEligible(
        notification: WebNotification,
        options: NotifyBrowserOptions = {}
    ): boolean {
        if (!authStore.isAuthenticated) {
            return false;
        }
        const prefs = authStore.user?.notificationPreferences;
        const isTabHidden = options.isTabHidden ?? isCurrentTabHidden();
        if (!shouldTriggerBrowserNotification(notification, prefs, isTabHidden)) {
            return false;
        }

        if (typeof Notification === "undefined" || Notification.permission !== "granted") {
            refreshPermission();
            return false;
        }

        try {
            const browserNotif = new Notification(notification.title, {
                body: notification.body,
                tag: notification.dedupKey || notification.id,
            });
            browserNotif.onclick = () => {
                try {
                    if (typeof window !== "undefined") {
                        window.focus?.();
                    }
                } catch {
                    // Ignoré
                }
                options.onClick?.(notification);
                browserNotif.close?.();
            };
            if (prefs?.soundEnabled) {
                playSubtleNotificationChime();
            }
            return true;
        } catch {
            return false;
        }
    }

    return {
        permission,
        refreshPermission,
        requestPermission,
        sendTestNotification,
        notifyIfEligible,
    };
}
