/// <reference lib="deno.ns" />
import { assertEquals, assertExists, assertMatch } from "jsr:@std/assert";
import { DEFAULT_RISK_CONFIG, type TargetTrader } from "@lotso-trading/shared";
import { api } from "../src/api/http-client.ts";
import { getClosedPositionOutcome } from "../src/utils/closed-outcome.ts";
import { type RiskFormNumericInputs, validateRiskFormInputs } from "../src/utils/risk-form.ts";
import { createTargetFormDraft, validateAndBuildTargetPayload } from "../src/utils/target-form.ts";

function makeBaseTarget(overrides: Partial<TargetTrader> = {}): TargetTrader {
    return {
        id: "t-ui-1",
        address: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        alias: "AlphaWhale",
        enabled: true,
        weightMultiplier: 1,
        stats: {
            totalCopiedTrades: 20,
            totalCopiedVolumeUsdc: 400,
            realizedPnlUsdc: 35,
            winRatePercent: 65,
        },
        createdAt: Date.now() - 100_000,
        updatedAt: Date.now(),
        ...overrides,
    };
}

Deno.test("Top 8 UI - closed-outcome gère TAKE_PROFIT, STOP_LOSS, TRAILING_STOP et MAX_HOLD", () => {
    const tp = getClosedPositionOutcome({ closeReason: "TAKE_PROFIT", realizedPnlUsdc: 12 });
    assertEquals(tp.label, "Take Profit");
    assertEquals(tp.variant, "success");
    assertEquals(tp.isWin, true);

    const sl = getClosedPositionOutcome({ closeReason: "STOP_LOSS", realizedPnlUsdc: -8 });
    assertEquals(sl.label, "Stop Loss");
    assertEquals(sl.variant, "danger");
    assertEquals(sl.isWin, false);

    const trWin = getClosedPositionOutcome({ closeReason: "TRAILING_STOP", realizedPnlUsdc: 5 });
    assertEquals(trWin.label, "Trailing +");
    assertEquals(trWin.variant, "success");

    const trLoss = getClosedPositionOutcome({ closeReason: "TRAILING_STOP", realizedPnlUsdc: -1 });
    assertEquals(trLoss.label, "Trailing -");
    assertEquals(trLoss.variant, "danger");

    const mh = getClosedPositionOutcome({ closeReason: "MAX_HOLD", realizedPnlUsdc: 0 });
    assertEquals(mh.label, "Max Hold");
    assertEquals(mh.variant, "danger");
});

Deno.test("Top 8 UI - validateRiskFormInputs valide les nouveaux champs numériques et bornes ADAPTIVE", () => {
    const validInputs: RiskFormNumericInputs = {
        balancePercentDisplay: 3,
        fixedTradeAmount: 10,
        whaleProportionPercent: 10,
        adaptiveMinDisplay: 1,
        adaptiveMaxDisplay: 5,
        maxSlippage: 3,
        maxNegativeSlippagePercent: 5,
        maxCap: 10,
        maxExposureMarket: 10,
        maxExposureWhale: 100,
        minCashReserve: 2,
        minTradeSize: 2,
        minWhaleTradeUsdc: 0,
        buyCooldownSeconds: 300,
        maxOpenPositions: 0,
        maxDailyLossUsdc: 120,
        minPrice: 0.15,
        maxPrice: 0.85,
        maxResolutionDays: 14,
        sellExitPercent: 100,
        profitReinvestmentPercent: 75,
        useAllocatedCap: false,
        maxAllocatedCapital: 0,
        maxSignalAgeSeconds: 30,
        maxSpreadPoints: 5,
        minOrderbookLiquidityPercent: 50,
        maxConsecutiveTargetFailures: 3,
        targetFailureCooldownMinutes: 30,
        hybridClobSellMinPrice: 0.99,
        expiredPositionReleaseMinutes: 60,
        makerPriceOffsetTicks: 0,
        makerRestTimeoutSeconds: 30,
        takeProfitPercent: 25,
        stopLossPercent: 15,
        trailingStopPercent: 10,
        maxHoldHours: 48,
        scoringMinTrades: 15,
        scoringMinWinRatePercent: 52,
        scoringMinProfitFactor: 1.2,
        scoringMaxDrawdownPercent: 35,
        scoringMinConsistencyPercent: 50,
        scoringLookbackDays: 30,
        scoringIntervalMinutes: 60,
        adaptiveThresholdUsdc: 250,
        dynamicMinMultiplier: 0.4,
        dynamicMaxMultiplier: 1.5,
        lossReductionPercent: 20,
        lossGraceCount: 2,
        winBoostPercent: 10,
        winGraceCount: 3,
        maxWinBoostSteps: 5,
    };

    assertEquals(validateRiskFormInputs(validInputs).valid, true);

    const badAdaptive = validateRiskFormInputs({
        ...validInputs,
        adaptiveMinDisplay: 8,
        adaptiveMaxDisplay: 3,
    });
    assertEquals(badAdaptive.valid, false);

    const badHybridPrice = validateRiskFormInputs({
        ...validInputs,
        hybridClobSellMinPrice: 1.05,
    });
    assertEquals(badHybridPrice.valid, false);
});

Deno.test("Top 8 UI - target-form supporte ADAPTIVE et toutes les surcharges Top 8 par baleine", () => {
    const target = makeBaseTarget({
        sizingModeOverride: "ADAPTIVE",
        adaptiveMinPercent: 1,
        adaptiveMaxPercent: 6,
        maxResolutionDays: 7,
        maxNegativeSlippagePercent: 4,
        orderExecutionType: "GTC",
        takeProfitPercent: 30,
        stopLossPercent: 15,
        trailingStopPercent: 8,
        maxHoldHours: 24,
        autoScoringExcluded: true,
    });

    const draft = createTargetFormDraft(target);
    assertEquals(draft.sizingModeOverride, "ADAPTIVE");
    assertEquals(draft.adaptiveMinDisplay, "1");
    assertEquals(draft.adaptiveMaxDisplay, "6");
    assertEquals(draft.maxResolutionDays, "7");
    assertEquals(draft.maxNegativeSlippagePercent, "4");
    assertEquals(draft.orderExecutionType, "GTC");
    assertEquals(draft.takeProfitPercent, "30");
    assertEquals(draft.stopLossPercent, "15");
    assertEquals(draft.trailingStopPercent, "8");
    assertEquals(draft.maxHoldHours, "24");
    assertEquals(draft.autoScoringExcluded, true);

    const updated = validateAndBuildTargetPayload(draft, {
        isEditMode: true,
        globalConfig: DEFAULT_RISK_CONFIG,
    });
    assertEquals(updated.valid, true);
    if (updated.valid) {
        assertEquals(updated.updatePayload?.sizingModeOverride, "ADAPTIVE");
        assertEquals(updated.updatePayload?.adaptiveMinPercent, 1);
        assertEquals(updated.updatePayload?.adaptiveMaxPercent, 6);
        assertEquals(updated.updatePayload?.maxResolutionDays, 7);
        assertEquals(updated.updatePayload?.maxNegativeSlippagePercent, 4);
        assertEquals(updated.updatePayload?.orderExecutionType, "GTC");
        assertEquals(updated.updatePayload?.takeProfitPercent, 30);
        assertEquals(updated.updatePayload?.stopLossPercent, 15);
        assertEquals(updated.updatePayload?.trailingStopPercent, 8);
        assertEquals(updated.updatePayload?.maxHoldHours, 24);
        assertEquals(updated.updatePayload?.autoScoringExcluded, true);
    }

    // Effacer en édition remet `null` pour hériter du global
    const clearedDraft = createTargetFormDraft(target);
    clearedDraft.maxResolutionDays = "";
    clearedDraft.orderExecutionType = "";
    clearedDraft.takeProfitPercent = "";
    const clearedRes = validateAndBuildTargetPayload(clearedDraft, {
        isEditMode: true,
        globalConfig: DEFAULT_RISK_CONFIG,
    });
    assertEquals(clearedRes.valid, true);
    if (clearedRes.valid) {
        assertEquals(clearedRes.updatePayload?.maxResolutionDays, null);
        assertEquals(clearedRes.updatePayload?.orderExecutionType, null);
        assertEquals(clearedRes.updatePayload?.takeProfitPercent, null);
    }
});

Deno.test("Top 8 UI - Composants Dashboard exposent tous les contrôles et méthodes API Top 8", async () => {
    assertExists(api.evaluateTargetScores);
    assertExists(api.evaluateTargetScore);
    assertExists(api.resetTargetCircuitBreaker);

    const [riskVue, targetModalVue, targetsTableVue, positionsVue, simulatorVue] =
        await Promise.all([
            Deno.readTextFile(new URL("../src/components/RiskSettingsPanel.vue", import.meta.url)),
            Deno.readTextFile(new URL("../src/components/TargetFormModal.vue", import.meta.url)),
            Deno.readTextFile(new URL("../src/components/TargetsFollowTable.vue", import.meta.url)),
            Deno.readTextFile(new URL("../src/components/PositionsTable.vue", import.meta.url)),
            Deno.readTextFile(
                new URL("../src/components/TradeOrderSimulator.vue", import.meta.url)
            ),
        ]);

    // RiskSettingsPanel : toutes les sections et champs Top 8
    for (const token of [
        "allowExitsWhilePaused",
        "maxSignalAgeSeconds",
        "maxSpreadPoints",
        "minOrderbookLiquidityPercent",
        "maxNegativeSlippagePercent",
        "maxResolutionDays",
        "maxConsecutiveTargetFailures",
        "targetFailureCooldownMinutes",
        "whaleScoringEnabled",
        "autoDisableUnderperforming",
        "ADAPTIVE",
        "dynamicSizingEnabled",
        "sizeTiers",
        "hybridClobSellEnabled",
        "hybridClobSellMinPrice",
        "expiredPositionReleaseMinutes",
        "orderExecutionType",
        "makerPostOnly",
        "makerPriceOffsetTicks",
        "makerRestTimeoutSeconds",
        "takeProfitPercent",
        "stopLossPercent",
        "trailingStopPercent",
        "maxHoldHours",
    ]) {
        assertMatch(
            riskVue,
            new RegExp(token),
            `Champ manquant dans RiskSettingsPanel.vue: ${token}`
        );
    }

    // TargetFormModal : onglets SIZING & RISK_EXIT avec surcharges Top 8
    for (const token of [
        "ADAPTIVE",
        "adaptiveMinDisplay",
        "maxResolutionDays",
        "maxNegativeSlippagePercent",
        "orderExecutionType",
        "takeProfitPercent",
        "stopLossPercent",
        "trailingStopPercent",
        "maxHoldHours",
        "autoScoringExcluded",
    ]) {
        assertMatch(
            targetModalVue,
            new RegExp(token),
            `Champ manquant dans TargetFormModal.vue: ${token}`
        );
    }

    // TargetsFollowTable : score baleine, recalcul, circuit breaker & réarmement
    assertMatch(targetsTableVue, /scoring/);
    assertMatch(targetsTableVue, /evaluateAllScores|Recalculer les scores/);
    assertMatch(targetsTableVue, /circuitBreaker/);
    assertMatch(targetsTableVue, /resetCircuitBreaker|Réarmer/);

    // PositionsTable : peakMarketPrice + triggers TP/SL/Trailing/MaxHold
    assertMatch(positionsVue, /peakMarketPrice/);
    assertMatch(positionsVue, /takeProfitPercent|Take Profit/);

    // TradeOrderSimulator : dynamicSizing / streaks
    assertMatch(simulatorVue, /consecutiveWins/);
    assertMatch(simulatorVue, /consecutiveLosses/);
});
