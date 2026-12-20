/// <reference lib="deno.ns" />
import { assertMatch, assertNotMatch } from "jsr:@std/assert";

async function readDashboardFile(relativePath: string): Promise<string> {
    const fileUrl = new URL(`../${relativePath}`, import.meta.url);
    return await Deno.readTextFile(fileUrl);
}

Deno.test("style.css & index.html - configure maxWidth 8xl en local sans CDN et préserve position: sticky", async () => {
    const [html, css] = await Promise.all([
        readDashboardFile("index.html"),
        readDashboardFile("src/style.css"),
    ]);

    assertNotMatch(html, /cdn\.tailwindcss\.com/);
    assertMatch(css, /@import\s+["']tailwindcss["'];/);
    assertMatch(css, /@custom-variant\s+dark/);
    assertMatch(css, /--container-8xl:\s*120rem;/);
    assertMatch(css, /overflow-x:\s*clip;/);
    assertNotMatch(css, /overflow-x:\s*hidden/);
    assertNotMatch(html, /overflow-x:\s*hidden/);
    assertNotMatch(html, /overflow-x-hidden/);
});

Deno.test("AppContainer.vue - centralise max-w-8xl, min-w-0 et paddings responsives", async () => {
    const container = await readDashboardFile("src/components/ui/AppContainer.vue");

    assertMatch(container, /w-full max-w-8xl mx-auto min-w-0 px-3 sm:px-6 lg:px-8/);
    assertMatch(container, /py-4 sm:py-6 lg:py-8/);
    assertMatch(container, /as\?:\s*"div"\s*\|\s*"main"\s*\|\s*"section"/);
});

Deno.test("Shell (App, HeaderNavbar, FooterStatus) - aligné sur AppContainer sans max-w-7xl", async () => {
    const [app, header, footer] = await Promise.all([
        readDashboardFile("src/App.vue"),
        readDashboardFile("src/components/HeaderNavbar.vue"),
        readDashboardFile("src/components/FooterStatus.vue"),
    ]);

    assertMatch(app, /<AppContainer\s+as="main"\s+:padded-y="true"/);
    assertNotMatch(app, /<main\b/);
    assertNotMatch(app, /overflow-x-hidden/);

    assertMatch(header, /<AppContainer\b/);
    assertNotMatch(header, /max-w-7xl/);
    assertMatch(header, /hidden lg:flex/);
    assertMatch(header, /lg:hidden/);
    assertMatch(header, /telemetryItems/);

    assertMatch(footer, /<AppContainer\b/);
    assertNotMatch(footer, /max-w-7xl/);
});

Deno.test("DashboardView & grilles - responsive mobile, tablette et grand écran (4 colonnes)", async () => {
    const [dashboard, closedJournal, rejectionChart, positions, targets] = await Promise.all([
        readDashboardFile("src/views/DashboardView.vue"),
        readDashboardFile("src/views/ClosedPositionsJournalView.vue"),
        readDashboardFile("src/components/RejectionImpactChart.vue"),
        readDashboardFile("src/components/PositionsTable.vue"),
        readDashboardFile("src/components/TargetsFollowTable.vue"),
    ]);

    assertMatch(dashboard, /md:flex-wrap/);
    assertMatch(dashboard, /xl:flex-nowrap/);
    assertMatch(dashboard, /overflow-x-auto/);
    assertMatch(dashboard, /shortLabel/);

    // Évite les grilles KPI 2 colonnes trop serrées sous 640px
    assertNotMatch(closedJournal, /["'\s]grid-cols-2\s+lg:grid-cols-4/);
    assertMatch(closedJournal, /grid-cols-1 sm:grid-cols-2 lg:grid-cols-4/);

    assertNotMatch(rejectionChart, /["'\s]grid-cols-2\s+lg:grid-cols-4/);
    assertMatch(rejectionChart, /grid-cols-1 sm:grid-cols-2 lg:grid-cols-4/);

    // Exploite les grands écrans jusqu'à 4 colonnes
    assertMatch(positions, /xl:grid-cols-3 2xl:grid-cols-4/);
    assertMatch(targets, /lg:grid-cols-3 2xl:grid-cols-4/);

    // Le Cockpit reste épuré (sans Positions Prioritaires ni LiveActivityFeed compact)
    assertNotMatch(dashboard, /Positions Prioritaires/);
    assertNotMatch(dashboard, /LiveActivityFeed\s+:compact="true"/);
});
