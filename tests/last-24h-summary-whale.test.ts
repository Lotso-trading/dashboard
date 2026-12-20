/// <reference lib="deno.ns" />
import { assertEquals, assertMatch } from "jsr:@std/assert";

async function readDashboardFile(relativePath: string): Promise<string> {
    const fileUrl = new URL(`../${relativePath}`, import.meta.url);
    return await Deno.readTextFile(fileUrl);
}

Deno.test("Last24hSummarySection - affiche la colonne Baleine via useTargetsStore et truncateAddress", async () => {
    const sfc = await readDashboardFile("src/components/Last24hSummarySection.vue");

    // Imports et résolution de l'alias / adresse tronquée
    assertMatch(
        sfc,
        /import\s+\{\s*useTargetsStore\s*\}\s+from\s+"\.\.\/stores\/use-targets\.store\.ts";/
    );
    assertMatch(sfc, /\btruncateAddress\b/);
    assertMatch(sfc, /const\s+targetsStore\s*=\s*useTargetsStore\(\);/);
    assertMatch(sfc, /function\s+getWhaleName\(address\?:\s*string\):\s*string/);
    assertMatch(sfc, /if\s*\(!address\)\s*return\s*"—";/);
    assertMatch(sfc, /address\.toLowerCase\(\)/);
    assertMatch(sfc, /t\.address\.toLowerCase\(\)\s*===\s*normalized/);
    assertMatch(sfc, /target\.alias/);
    assertMatch(sfc, /truncateAddress\(address\)/);

    // En-tête Baleine placé juste après Marché Résolu et avant Option choisie
    const headerMatch = sfc.match(
        /<th[^>]*>Marché Résolu<\/th>\s*<th class="py-3 px-4 whitespace-nowrap">Baleine<\/th>\s*<th[^>]*>Option choisie<\/th>/
    );
    assertEquals(headerMatch !== null, true);

    // Cellule affichant getWhaleName(pos.targetAddress) avec le style de LiveActivityFeed
    assertMatch(
        sfc,
        /<span\s+class="font-mono font-semibold text-blue-600 dark:text-blue-400 text-\[11px\]"\s+:title="pos\.targetAddress \|\| undefined"\s*>\s*\{\{\s*getWhaleName\(pos\.targetAddress\)\s*\}\}\s*<\/span>/
    );
});
