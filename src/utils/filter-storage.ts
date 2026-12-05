import { type Ref, ref, watch } from "vue";

function getSafeLocalStorage(): Storage | null {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
}

export function readStoredString(key: string): string | null {
    try {
        const storage = getSafeLocalStorage();
        return storage ? storage.getItem(key) : null;
    } catch {
        return null;
    }
}

export function writeStoredString(key: string, value: string): void {
    try {
        const storage = getSafeLocalStorage();
        if (!storage) return;
        storage.setItem(key, value);
    } catch {
        // Ignore les environnements sans localStorage (SSR / Deno sans --location)
    }
}

export function readStoredEnum<T extends string>(
    key: string,
    allowedValues: readonly T[],
    fallback: T
): T {
    const raw = readStoredString(key);
    if (raw !== null && (allowedValues as readonly string[]).includes(raw)) {
        return raw as T;
    }
    return fallback;
}

export function readStoredBoolean(key: string, fallback: boolean): boolean {
    const raw = readStoredString(key);
    if (raw === "true") return true;
    if (raw === "false") return false;
    return fallback;
}

export function readStoredPageSize(key: string, fallback: number): number {
    const raw = readStoredString(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 1) return fallback;
    return Math.min(100, Math.max(1, Math.floor(parsed)));
}

export function readStoredJson<T>(
    key: string,
    sanitize: (raw: unknown) => T | null,
    fallback: T
): T {
    const raw = readStoredString(key);
    if (raw === null) return fallback;
    try {
        const parsed: unknown = JSON.parse(raw);
        return sanitize(parsed) ?? fallback;
    } catch {
        return fallback;
    }
}

export function usePersistedRef<T>(
    key: string,
    initialValue: T,
    serialize: (val: T) => string = (val) => String(val),
    deep = false
): Ref<T> {
    const state = ref(initialValue) as Ref<T>;
    watch(
        state,
        (next) => {
            writeStoredString(key, serialize(next));
        },
        { flush: "sync", deep }
    );
    return state;
}
