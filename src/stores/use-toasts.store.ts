import { defineStore } from "pinia";
import { ref } from "vue";

export type ToastTone = "info" | "success" | "warning" | "error";

export interface ToastInput {
    tone: ToastTone;
    title: string;
    message?: string;
    durationMs?: number;
}

export interface ToastItem {
    id: string;
    tone: ToastTone;
    title: string;
    message?: string;
    createdAt: number;
    durationMs: number;
}

const DEFAULT_TOAST_DURATION_MS = 5000;
const MAX_VISIBLE_TOASTS = 5;

export const useToastsStore = defineStore("toasts", () => {
    const toasts = ref<ToastItem[]>([]);
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    let idCounter = 0;

    function clearTimer(id: string): void {
        const timer = timers.get(id);
        if (timer !== undefined) {
            clearTimeout(timer);
            timers.delete(id);
        }
    }

    function dismissToast(id: string): void {
        clearTimer(id);
        toasts.value = toasts.value.filter((toast) => toast.id !== id);
    }

    function clearToasts(): void {
        for (const timer of timers.values()) {
            clearTimeout(timer);
        }
        timers.clear();
        toasts.value = [];
    }

    function pushToast(input: ToastInput): string {
        const id = `toast_${Date.now()}_${++idCounter}`;
        const rawDuration = input.durationMs ?? DEFAULT_TOAST_DURATION_MS;
        const durationMs =
            Number.isFinite(rawDuration) && rawDuration > 0 ? Math.floor(rawDuration) : 0;

        const item: ToastItem = {
            id,
            tone: input.tone,
            title: input.title,
            ...(input.message ? { message: input.message } : {}),
            createdAt: Date.now(),
            durationMs,
        };

        const nextToasts = [...toasts.value, item];
        while (nextToasts.length > MAX_VISIBLE_TOASTS) {
            const evicted = nextToasts.shift();
            if (evicted) {
                clearTimer(evicted.id);
            }
        }
        toasts.value = nextToasts;

        if (durationMs > 0) {
            const timer = setTimeout(() => {
                dismissToast(id);
            }, durationMs);
            timers.set(id, timer);
        }

        return id;
    }

    return {
        toasts,
        pushToast,
        dismissToast,
        clearToasts,
    };
});
