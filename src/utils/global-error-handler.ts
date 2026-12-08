import type { App } from "vue";

export interface CapturedGlobalError {
    source: "vue" | "unhandledrejection" | "error";
    title: string;
    message: string;
    error: unknown;
}

export interface GlobalErrorEventTarget {
    addEventListener(type: string, listener: (event: unknown) => void): void;
    removeEventListener(type: string, listener: (event: unknown) => void): void;
}

export interface GlobalErrorHostApp {
    config: {
        errorHandler?: App["config"]["errorHandler"];
    };
}

export function formatCapturedErrorMessage(
    err: unknown,
    fallback = "Une erreur inattendue est survenue."
): string {
    if (err instanceof Error && err.message.trim()) {
        return err.message.trim();
    }
    if (typeof err === "string" && err.trim()) {
        return err.trim();
    }
    if (err && typeof err === "object" && "message" in err) {
        const rawMessage = (err as { message?: unknown }).message;
        if (typeof rawMessage === "string" && rawMessage.trim()) {
            return rawMessage.trim();
        }
    }
    return fallback;
}

export function installGlobalErrorHandlers(
    onError: (captured: CapturedGlobalError) => void,
    target: GlobalErrorEventTarget = globalThis as unknown as GlobalErrorEventTarget,
    app?: GlobalErrorHostApp
): () => void {
    const safeReport = (captured: CapturedGlobalError): void => {
        try {
            onError(captured);
        } catch (_reportErr: unknown) {
            // Évite toute boucle infinie si le rapporteur d'erreurs échoue
        }
    };

    const previousVueHandler = app?.config.errorHandler;
    if (app) {
        app.config.errorHandler = (err: unknown, _instance: unknown, info: string) => {
            console.error("[Vue ErrorHandler]", info, err);
            safeReport({
                source: "vue",
                title: "Erreur d'interface",
                message: formatCapturedErrorMessage(err),
                error: err,
            });
        };
    }

    const onUnhandledRejection = (event: unknown): void => {
        const reason =
            event && typeof event === "object" && "reason" in event
                ? (event as { reason?: unknown }).reason
                : event;
        console.error("[UnhandledRejection]", reason);
        safeReport({
            source: "unhandledrejection",
            title: "Erreur asynchrone",
            message: formatCapturedErrorMessage(reason),
            error: reason,
        });
    };

    const onWindowError = (event: unknown): void => {
        const evt =
            event && typeof event === "object"
                ? (event as { error?: unknown; message?: unknown })
                : undefined;
        const err =
            evt?.error !== undefined && evt.error !== null
                ? evt.error
                : typeof evt?.message === "string" && evt.message.trim()
                  ? evt.message
                  : null;
        if (err === null) {
            return;
        }
        console.error("[GlobalError]", err);
        safeReport({
            source: "error",
            title: "Erreur applicative",
            message: formatCapturedErrorMessage(err),
            error: err,
        });
    };

    target.addEventListener("unhandledrejection", onUnhandledRejection);
    target.addEventListener("error", onWindowError);

    return () => {
        target.removeEventListener("unhandledrejection", onUnhandledRejection);
        target.removeEventListener("error", onWindowError);
        if (app) {
            app.config.errorHandler = previousVueHandler;
        }
    };
}
