/**
 * Vérifie si un événement WebSocket temps réel correspond au mode d'exécution actif du dashboard.
 * Les payloads sans indicateur booléen `isDryRun` explicite restent acceptés par compatibilité ascendante.
 */
export function matchesDashboardExecutionMode(
    eventIsDryRun: unknown,
    activeDryRun: boolean | undefined
): boolean {
    if (typeof eventIsDryRun !== "boolean" || typeof activeDryRun !== "boolean") {
        return true;
    }
    return eventIsDryRun === activeDryRun;
}
