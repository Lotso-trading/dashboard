import type { BadgeVariant } from "../components/ui/AppBadge.vue";
import type { IconName } from "../components/ui/AppIcon.vue";
import type { SegmentedOption } from "../components/ui/AppSegmentedFilter.vue";
import type { TimeWindowScope } from "./positions-summary.ts";

export interface TimeWindowUiMeta {
    readonly shortLabel: string;
    readonly badgeLabel: string;
    readonly badgeVariant: BadgeVariant;
    readonly summaryText: string;
    readonly tableIcon: IconName;
    readonly tableTitle: string;
    readonly tableSubtitle: string;
    readonly emptyTitle: string;
    readonly emptyDescription: string;
}

export const TIME_WINDOW_META: Record<TimeWindowScope, TimeWindowUiMeta> = {
    "24H": {
        shortLabel: "24h",
        badgeLabel: "24H",
        badgeVariant: "success",
        summaryText: "sur les 24 dernières heures",
        tableIcon: "zap",
        tableTitle: "Résolutions des 24 Dernières Heures",
        tableSubtitle: "Marchés résolus par l'oracle Polymarket sur les dernières 24 heures",
        emptyTitle: "Aucune position clôturée sur les 24 dernières heures",
        emptyDescription: "Les marchés résolus par Polymarket apparaîtront automatiquement ici.",
    },
    TODAY: {
        shortLabel: "Aujourd'hui",
        badgeLabel: "AUJOURD'HUI",
        badgeVariant: "indigo",
        summaryText: "aujourd'hui",
        tableIcon: "calendar",
        tableTitle: "Résolutions du Jour",
        tableSubtitle: "Marchés résolus par l'oracle Polymarket depuis minuit (jour en cours)",
        emptyTitle: "Aucune position clôturée aujourd'hui",
        emptyDescription: "Les marchés résolus par Polymarket apparaîtront automatiquement ici.",
    },
    ALL_TIME: {
        shortLabel: "Tout",
        badgeLabel: "HISTORIQUE",
        badgeVariant: "info",
        summaryText: "depuis le début",
        tableIcon: "globe",
        tableTitle: "Historique des Résolutions",
        tableSubtitle: "Historique complet des résolutions paginé",
        emptyTitle: "Aucune position trouvée pour ce filtre",
        emptyDescription: "Modifiez les filtres pour afficher d'autres positions.",
    },
};

const WINDOW_ORDER: readonly TimeWindowScope[] = ["24H", "TODAY", "ALL_TIME"];

export function buildTimeWindowOptions(options?: {
    counts?: Partial<Record<TimeWindowScope, number>>;
    allTimeIcon?: IconName;
}): SegmentedOption<TimeWindowScope>[] {
    const iconByScope: Record<TimeWindowScope, IconName> = {
        "24H": "zap",
        TODAY: "calendar",
        ALL_TIME: options?.allTimeIcon ?? "landmark",
    };

    return WINDOW_ORDER.map((value) => ({
        value,
        label: TIME_WINDOW_META[value].shortLabel,
        icon: iconByScope[value],
        ...(options?.counts?.[value] !== undefined ? { count: options.counts[value] } : {}),
    }));
}
