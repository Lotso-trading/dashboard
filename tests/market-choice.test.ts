/// <reference lib="deno.ns" />
import { assertEquals, assertStringIncludes } from "jsr:@std/assert";
import { resolveMarketChoice } from "../src/utils/market-choice.ts";

Deno.test("resolveMarketChoice - match de foot NegRisk (Draw + Yes) affiche Draw · Oui", () => {
    const res = resolveMarketChoice({
        eventTitle: "Arsenal vs. Chelsea",
        marketQuestion: "Will Arsenal vs. Chelsea end in a draw?",
        groupItemTitle: "Draw",
        outcomeLabel: "Yes",
        marketSlug: "epl-ars-che-draw",
        eventSlug: "epl-ars-che",
    });

    assertEquals(res.optionLabel, "Draw");
    assertEquals(res.stanceLabel, "Oui");
    assertEquals(res.stanceVariant, "success");
    assertEquals(res.optionVariant, "indigo");
    assertEquals(res.displayTitle, "Arsenal vs. Chelsea");
    assertEquals(res.subtitle, "Will Arsenal vs. Chelsea end in a draw?");
    assertEquals(res.compactText, "Draw · Oui");
    assertStringIncludes(res.tooltip, "Oui sur « Draw »");
});

Deno.test("resolveMarketChoice - pari NON sur une équipe NegRisk (Arsenal + No) affiche Arsenal · Non en rouge", () => {
    const res = resolveMarketChoice({
        eventTitle: "Arsenal vs. Chelsea",
        marketQuestion: "Will Arsenal win on 2026-12-10?",
        groupItemTitle: "Arsenal",
        outcomeLabel: "No",
    });

    assertEquals(res.optionLabel, "Arsenal");
    assertEquals(res.stanceLabel, "Non");
    assertEquals(res.stanceVariant, "danger");
    assertEquals(res.compactText, "Arsenal · Non");
    assertStringIncludes(res.tooltip, "Non (contre « Arsenal »)");
});

Deno.test("resolveMarketChoice - élection multi-candidats affiche le candidat choisi et Oui/Non", () => {
    const res = resolveMarketChoice({
        eventTitle: "Presidential Election Winner 2028",
        marketQuestion: "Will JD Vance win the 2028 Presidential Election?",
        groupItemTitle: "JD Vance",
        outcomeLabel: "Yes",
    });

    assertEquals(res.optionLabel, "JD Vance");
    assertEquals(res.stanceLabel, "Oui");
    assertEquals(res.displayTitle, "Presidential Election Winner 2028");
    assertEquals(res.compactText, "JD Vance · Oui");
});

Deno.test("resolveMarketChoice - marché multi-issues directes (équipe/candidat) n'apparaît plus en danger rouge", () => {
    const res = resolveMarketChoice({
        marketQuestion: "Hersonissos 3: Michael Geerts vs Sumit Nagal",
        outcomeLabel: "Sumit Nagal",
        outcomeOptions: ["Michael Geerts", "Sumit Nagal"],
    });

    assertEquals(res.optionLabel, "Sumit Nagal");
    assertEquals(res.stanceLabel, null);
    assertEquals(res.optionVariant, "info");
    assertEquals(res.compactText, "Sumit Nagal");
    assertStringIncludes(res.tooltip, "Possibilités : Michael Geerts, Sumit Nagal");
});

Deno.test("resolveMarketChoice - marché binaire autonome reste Oui/Non sans extraction parasite", () => {
    const res = resolveMarketChoice({
        marketQuestion: "Will Bitcoin reach $150,000 by December 2026?",
        marketSlug: "will-bitcoin-reach-150k",
        eventSlug: "will-bitcoin-reach-150k",
        outcomeLabel: "No",
    });

    assertEquals(res.optionLabel, "");
    assertEquals(res.stanceLabel, "Non");
    assertEquals(res.stanceVariant, "danger");
    assertEquals(res.compactText, "Non");
});

Deno.test("resolveMarketChoice - fallback prudent sur question historique multi-marchés sans groupItemTitle", () => {
    const drawFallback = resolveMarketChoice({
        marketQuestion: "Will Real Madrid vs. Barcelona end in a draw?",
        marketSlug: "laliga-rma-fcb-draw",
        eventSlug: "laliga-rma-fcb",
        outcomeLabel: "Yes",
    });
    assertEquals(drawFallback.optionLabel, "Draw");
    assertEquals(drawFallback.stanceLabel, "Oui");
    assertEquals(drawFallback.compactText, "Draw · Oui");

    const winFallback = resolveMarketChoice({
        marketQuestion: "Will Real Madrid win on 2026-12-12?",
        marketSlug: "laliga-rma-fcb-rma",
        eventSlug: "laliga-rma-fcb",
        outcomeLabel: "Yes",
    });
    assertEquals(winFallback.optionLabel, "Real Madrid");
    assertEquals(winFallback.stanceLabel, "Oui");
    assertEquals(winFallback.compactText, "Real Madrid · Oui");
});
