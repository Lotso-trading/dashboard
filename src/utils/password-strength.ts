import { StrongPasswordSchema } from "@lotso-trading/shared";

export type PasswordStrengthLevel = "EMPTY" | "WEAK" | "FAIR" | "GOOD" | "STRONG";

export interface PasswordStrengthCriterion {
    id:
        | "minLength"
        | "uppercase"
        | "lowercase"
        | "digit"
        | "special"
        | "noOuterSpaces"
        | "noUsername";
    label: string;
    satisfied: boolean;
}

export interface PasswordStrengthAssessment {
    level: PasswordStrengthLevel;
    label: string;
    scorePercent: number;
    passedCount: number;
    totalCount: number;
    isValid: boolean;
    containsUsername: boolean;
    criteria: PasswordStrengthCriterion[];
}

export function hasUsernameInPassword(password: string, username?: string | null): boolean {
    const normalizedUsername = username?.trim().toLowerCase();
    if (!normalizedUsername || normalizedUsername.length < 3) {
        return false;
    }
    return password.toLowerCase().includes(normalizedUsername);
}

export function evaluatePasswordStrength(
    password: string,
    username?: string | null
): PasswordStrengthAssessment {
    const normalizedUsername = username?.trim().toLowerCase() ?? "";
    const checksUsername = normalizedUsername.length >= 3;
    const containsUsername = hasUsernameInPassword(password, normalizedUsername);

    const criteria: PasswordStrengthCriterion[] = [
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
            label: "Aucun espace en début ou fin",
            satisfied: password.length > 0 && password === password.trim(),
        },
    ];

    if (checksUsername) {
        criteria.push({
            id: "noUsername",
            label: "Ne contient pas le nom d'utilisateur",
            satisfied: password.length > 0 && !containsUsername,
        });
    }

    const passedCount = criteria.filter((c) => c.satisfied).length;
    const totalCount = criteria.length;

    if (password.length === 0) {
        return {
            level: "EMPTY",
            label: "Non saisi",
            scorePercent: 0,
            passedCount: 0,
            totalCount,
            isValid: false,
            containsUsername: false,
            criteria,
        };
    }

    const schemaValid = StrongPasswordSchema.safeParse(password).success;
    const isValid = schemaValid && !containsUsername;

    let level: PasswordStrengthLevel;
    let label: string;
    let scorePercent: number;

    if (!isValid) {
        if (passedCount <= 3 || password.length < 8) {
            level = "WEAK";
            label = "Faible";
            scorePercent = 25;
        } else {
            level = "FAIR";
            label = "Moyen";
            scorePercent = 50;
        }
    } else if (password.length >= 16) {
        level = "STRONG";
        label = "Robuste";
        scorePercent = 100;
    } else {
        level = "GOOD";
        label = "Bon";
        scorePercent = 75;
    }

    return {
        level,
        label,
        scorePercent,
        passedCount,
        totalCount,
        isValid,
        containsUsername,
        criteria,
    };
}

const UPPERCASE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWERCASE_CHARS = "abcdefghijkmnopqrstuvwxyz";
const DIGIT_CHARS = "23456789";
const SPECIAL_CHARS = "!@#$%^&*()-_=+[]{}?";
const ALL_PASSWORD_CHARS = `${UPPERCASE_CHARS}${LOWERCASE_CHARS}${DIGIT_CHARS}${SPECIAL_CHARS}`;

function getRandomInt(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    const maxUint32 = 0x1_0000_0000;
    const limit = maxUint32 - (maxUint32 % maxExclusive);
    const buffer = new Uint32Array(1);
    while (true) {
        crypto.getRandomValues(buffer);
        const value = buffer[0] ?? 0;
        if (value < limit) {
            return value % maxExclusive;
        }
    }
}

function pickRandomChar(charset: string): string {
    return charset.charAt(getRandomInt(charset.length));
}

export function generateStrongPassword(length = 16, excludedUsername?: string | null): string {
    const safeLength = Math.min(64, Math.max(12, Math.floor(length)));

    for (let attempt = 0; attempt < 20; attempt++) {
        const chars: string[] = [
            pickRandomChar(UPPERCASE_CHARS),
            pickRandomChar(UPPERCASE_CHARS),
            pickRandomChar(LOWERCASE_CHARS),
            pickRandomChar(LOWERCASE_CHARS),
            pickRandomChar(DIGIT_CHARS),
            pickRandomChar(DIGIT_CHARS),
            pickRandomChar(SPECIAL_CHARS),
            pickRandomChar(SPECIAL_CHARS),
        ];

        while (chars.length < safeLength) {
            chars.push(pickRandomChar(ALL_PASSWORD_CHARS));
        }

        // Mélange Fisher-Yates cryptographique
        for (let i = chars.length - 1; i > 0; i--) {
            const j = getRandomInt(i + 1);
            const current = chars[i] ?? "";
            chars[i] = chars[j] ?? "";
            chars[j] = current;
        }

        const candidate = chars.join("");
        if (
            StrongPasswordSchema.safeParse(candidate).success &&
            !hasUsernameInPassword(candidate, excludedUsername)
        ) {
            return candidate;
        }
    }

    throw new Error("Impossible de générer un mot de passe fort conforme.");
}
