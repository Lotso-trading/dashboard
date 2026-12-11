import {
    type LoginInput,
    LoginInputSchema,
    type SetupAdminInput,
    SetupAdminInputSchema,
    TwoFactorCodeSchema,
} from "@lotso-trading/shared";

export interface PasswordRuleCheck {
    id: string;
    label: string;
    satisfied: boolean;
}

export function evaluatePasswordRules(password: string): PasswordRuleCheck[] {
    return [
        {
            id: "minLength",
            label: "12 à 128 caractères",
            satisfied: password.length >= 12 && password.length <= 128,
        },
        {
            id: "uppercase",
            label: "Au moins une majuscule (A-Z)",
            satisfied: /[A-Z]/.test(password),
        },
        {
            id: "lowercase",
            label: "Au moins une minuscule (a-z)",
            satisfied: /[a-z]/.test(password),
        },
        {
            id: "digit",
            label: "Au moins un chiffre (0-9)",
            satisfied: /[0-9]/.test(password),
        },
        {
            id: "special",
            label: "Au moins un caractère spécial (!@#$...)",
            satisfied: /[^A-Za-z0-9]/.test(password),
        },
        {
            id: "noOuterSpaces",
            label: "Aucun espace au début ou à la fin",
            satisfied: password.length > 0 && password === password.trim(),
        },
    ];
}

export function validateSetupAdminForm(input: {
    username: string;
    email?: string;
    displayName?: string;
    password: string;
    confirmPassword: string;
}):
    | { valid: true; data: SetupAdminInput }
    | { valid: false; error: string; fieldErrors: Record<string, string> } {
    const fieldErrors: Record<string, string> = {};
    const trimmedEmail = input.email?.trim() ?? "";
    const trimmedDisplayName = input.displayName?.trim() ?? "";

    const parsed = SetupAdminInputSchema.safeParse({
        username: input.username,
        ...(trimmedEmail ? { email: trimmedEmail } : {}),
        ...(trimmedDisplayName ? { displayName: trimmedDisplayName } : {}),
        password: input.password,
    });

    if (!parsed.success) {
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? "form");
            if (!fieldErrors[key]) {
                fieldErrors[key] = issue.message;
            }
        }
        const firstMsg = parsed.error.issues[0]?.message ?? "Formulaire invalide.";
        return { valid: false, error: firstMsg, fieldErrors };
    }

    if (input.password !== input.confirmPassword) {
        fieldErrors.confirmPassword = "Les mots de passe ne correspondent pas.";
        return {
            valid: false,
            error: fieldErrors.confirmPassword,
            fieldErrors,
        };
    }

    return { valid: true, data: parsed.data };
}

export function validateLoginForm(input: {
    username: string;
    password: string;
}): { valid: true; data: LoginInput } | { valid: false; error: string } {
    const parsed = LoginInputSchema.safeParse(input);
    if (!parsed.success) {
        return {
            valid: false,
            error: parsed.error.issues[0]?.message ?? "Identifiants invalides.",
        };
    }
    return { valid: true, data: parsed.data };
}

export function validateTwoFactorCodeForm(
    code: string
): { valid: true; code: string } | { valid: false; error: string } {
    const parsed = TwoFactorCodeSchema.safeParse(code);
    if (!parsed.success) {
        return {
            valid: false,
            error: parsed.error.issues[0]?.message ?? "Code 2FA invalide.",
        };
    }
    return { valid: true, code: parsed.data };
}
