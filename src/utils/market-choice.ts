export type ChoiceBadgeVariant =
    | "success"
    | "danger"
    | "warning"
    | "info"
    | "neutral"
    | "brand"
    | "indigo";

export interface MarketChoiceInput {
    marketQuestion?: string | null;
    eventTitle?: string | null;
    groupItemTitle?: string | null;
    marketSlug?: string | null;
    eventSlug?: string | null;
    outcomeLabel?: string | null;
    outcomeOptions?: readonly string[] | null;
}

export interface ResolvedMarketChoice {
    optionLabel: string;
    stanceLabel: "Oui" | "Non" | null;
    stanceVariant: ChoiceBadgeVariant;
    optionVariant: ChoiceBadgeVariant;
    displayTitle: string;
    subtitle: string | null;
    compactText: string;
    tooltip: string;
}

const GENERIC_SUBJECTS = new Set([
    "it",
    "there",
    "this",
    "that",
    "the match",
    "match",
    "the game",
    "game",
    "anyone",
    "any team",
]);

function cleanText(value?: string | null): string {
    return typeof value === "string" ? value.trim() : "";
}

function normalizeForComparison(text: string): string {
    return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Extraction prudente d'une option depuis l'intitulé de la sous-question Polymarket
 * uniquement lorsque groupItemTitle n'est pas encore renseigné (ex: anciens documents ou fallback hors ligne).
 */
function inferOptionFromQuestion(item: MarketChoiceInput): string {
    const question = cleanText(item.marketQuestion);
    if (!question) return "";

    if (/\bend in a draw\b|\bend in a tie\b/i.test(question)) {
        return "Draw";
    }

    const marketSlug = cleanText(item.marketSlug).toLowerCase();
    const eventSlug = cleanText(item.eventSlug).toLowerCase();
    const isGroupedMultiMarket = Boolean(eventSlug && marketSlug && eventSlug !== marketSlug);
    const hasExplicitMatchDateSuffix = /\bwin on \d{4}-\d{2}-\d{2}\??$/i.test(question);

    if (!isGroupedMultiMarket && !hasExplicitMatchDateSuffix) {
        return "";
    }

    const winMatch =
        /^Will\s+(.+?)\s+win(?:\s+(?:on\s+\d{4}-\d{2}-\d{2}|against\s+.+|vs\.?\s+.+|the\s+.+|in\s+.+))?\??$/i.exec(
            question
        );
    if (!winMatch?.[1]) return "";

    let candidate = winMatch[1]
        .trim()
        .replace(/^the\s+/i, "")
        .trim();
    if (!candidate || candidate.length > 42) return "";
    if (GENERIC_SUBJECTS.has(candidate.toLowerCase())) return "";
    // Évite de capturer des sous-phrases verbales ambiguës
    if (/^(a|an|any|at least|more than|over|under)\s+/i.test(candidate)) return "";
    candidate = candidate.replace(/[?!.,]+$/, "").trim();
    return candidate;
}

export function resolveMarketChoice(item: MarketChoiceInput): ResolvedMarketChoice {
    const marketQuestion = cleanText(item.marketQuestion);
    const eventTitle = cleanText(item.eventTitle);
    const explicitGroup = cleanText(item.groupItemTitle);
    const rawOutcome = cleanText(item.outcomeLabel);
    const lowerOutcome = rawOutcome.toLowerCase();

    const isYes = lowerOutcome === "yes" || lowerOutcome === "oui";
    const isNo = lowerOutcome === "no" || lowerOutcome === "non";
    const isUp = lowerOutcome === "up";
    const isDown = lowerOutcome === "down";
    const isBinaryYesNo = isYes || isNo;

    const stanceLabel: "Oui" | "Non" | null = isYes ? "Oui" : isNo ? "Non" : null;
    const stanceVariant: ChoiceBadgeVariant =
        isYes || isUp ? "success" : isNo || isDown ? "danger" : "info";

    const inferredOption = !explicitGroup && isBinaryYesNo ? inferOptionFromQuestion(item) : "";
    const groupOption = explicitGroup || inferredOption;

    let optionLabel = "";
    let optionVariant: ChoiceBadgeVariant = "info";

    if (groupOption && isBinaryYesNo) {
        optionLabel = groupOption;
        optionVariant = "indigo";
    } else if (!isBinaryYesNo && rawOutcome) {
        if (
            groupOption &&
            normalizeForComparison(groupOption) !== normalizeForComparison(rawOutcome)
        ) {
            optionLabel = `${groupOption} · ${rawOutcome}`;
        } else {
            optionLabel = rawOutcome;
        }
        optionVariant = isUp ? "success" : isDown ? "danger" : "info";
    } else if (groupOption) {
        optionLabel = groupOption;
        optionVariant = "indigo";
    }

    const hasDistinctEventTitle =
        Boolean(eventTitle) &&
        Boolean(marketQuestion) &&
        normalizeForComparison(eventTitle) !== normalizeForComparison(marketQuestion);

    const displayTitle =
        (hasDistinctEventTitle ? eventTitle : marketQuestion || eventTitle) || "Marché Polymarket";
    const subtitle = hasDistinctEventTitle && marketQuestion ? marketQuestion : null;

    let compactText = "—";
    if (optionLabel && stanceLabel) {
        compactText = `${optionLabel} · ${stanceLabel}`;
    } else if (optionLabel) {
        compactText = optionLabel;
    } else if (stanceLabel) {
        compactText = stanceLabel;
    } else if (rawOutcome) {
        compactText = rawOutcome;
    }

    const availableOptions = Array.isArray(item.outcomeOptions)
        ? item.outcomeOptions.map((o) => o.trim()).filter((o) => o.length > 0)
        : [];
    const nonBinaryOptions = availableOptions.filter(
        (o) => o.toLowerCase() !== "yes" && o.toLowerCase() !== "no"
    );
    const optionsSuffix =
        nonBinaryOptions.length > 1 ? ` · Possibilités : ${nonBinaryOptions.join(", ")}` : "";

    let tooltip: string;
    if (optionLabel && stanceLabel) {
        const prefix =
            stanceLabel === "Oui"
                ? `Choix de la baleine : Oui sur « ${optionLabel} »`
                : `Choix de la baleine : Non (contre « ${optionLabel} »)`;
        tooltip = marketQuestion ? `${prefix} — ${marketQuestion}` : prefix;
    } else if (optionLabel) {
        tooltip = `Choix de la baleine : ${optionLabel}${optionsSuffix}`;
    } else if (stanceLabel) {
        tooltip = `Choix de la baleine : ${stanceLabel} (${rawOutcome || stanceLabel})${optionsSuffix}`;
    } else {
        tooltip = marketQuestion || "Option non spécifiée";
    }

    return {
        optionLabel,
        stanceLabel,
        stanceVariant,
        optionVariant,
        displayTitle,
        subtitle,
        compactText,
        tooltip,
    };
}
