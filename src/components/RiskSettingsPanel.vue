<script setup lang="ts">
import {
    DEFAULT_RISK_CONFIG,
    DEFAULT_WHALE_SCORING_CONFIG,
    type MinTradeBehavior,
    type OrderExecutionType,
    type RiskConfig,
    type SellExitStrategy,
    type SizeMultiplierTier,
    type SizingMode,
    validateRiskConfigCoherence,
} from "@lotso-trading/shared";
import { computed, ref, watch } from "vue";
import { usePermissions } from "../composables/use-permissions.ts";
import {
    computeBotBudgetBreakdown,
    usePortfolioMetrics,
} from "../composables/use-portfolio-metrics.ts";
import { useConfigStore } from "../stores/use-config.store.ts";
import { useMetricsStore } from "../stores/use-metrics.store.ts";
import { usePositionsStore } from "../stores/use-positions.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import { formatCurrency } from "../utils/formatters.ts";
import {
    formatFixedNumber,
    hasEmptyRiskNumericInputs,
    type RiskFormNumericInputs,
    toFiniteNumberOr,
    validateRiskFormInputs,
} from "../utils/risk-form.ts";
import { RISK_PRESETS, type RiskPresetDefinition } from "../utils/risk-presets.ts";
import TradeOrderSimulator from "./TradeOrderSimulator.vue";
import ActionLockWrapper from "./ui/ActionLockWrapper.vue";
import AppBadge from "./ui/AppBadge.vue";
import AppConfirmModal from "./ui/AppConfirmModal.vue";
import AppIcon from "./ui/AppIcon.vue";
import AppPageHeader from "./ui/AppPageHeader.vue";
import AppSegmentedFilter from "./ui/AppSegmentedFilter.vue";
import AppToggle from "./ui/AppToggle.vue";
import ParamHelpTip from "./ui/ParamHelpTip.vue";
import WalletAdjustmentModal from "./WalletAdjustmentModal.vue";

const configStore = useConfigStore();
const metricsStore = useMetricsStore();
const positionsStore = usePositionsStore();
const toastsStore = useToastsStore();
const permissions = usePermissions();
const { canOperate, canAdmin } = permissions;
const {
    initialCapitalUsdc,
    totalInvestedUsdc,
    realizedPnlUsdc,
    peakRealizedPnlUsdc,
    availableCashUsdc,
} = usePortfolioMetrics();

const isWalletModalOpen = ref(false);
const walletModalAction = ref<"DEPOSIT" | "WITHDRAW">("DEPOSIT");
const uiMode = computed(() => configStore.uiMode);
const showPriorityOrder = computed(() => configStore.showPriorityOrder);
const isTogglingBot = ref(false);
const isTogglingDryRun = ref(false);
const showLiveConfirmModal = ref(false);

const uiModeOptions = [
    { value: "SIMPLE" as const, label: "Essentiel", icon: "sparkles" as const },
    { value: "EXPERT" as const, label: "Expert (tout personnaliser)", icon: "sliders" as const },
];

// État local éditable
const sizingMode = ref<SizingMode>(DEFAULT_RISK_CONFIG.sizingMode);
const balancePercentDisplay = ref<number>(3); // en % (ex: 3 = 3%, 0.5 = 0.5%)
const fixedTradeAmount = ref<number>(DEFAULT_RISK_CONFIG.fixedTradeAmountUsdc);
const whaleProportionPercent = ref<number>(DEFAULT_RISK_CONFIG.whaleProportionPercent);
const adaptiveMinDisplay = ref<number>(DEFAULT_RISK_CONFIG.adaptiveMinPercent ?? 5);
const adaptiveMaxDisplay = ref<number>(DEFAULT_RISK_CONFIG.adaptiveMaxPercent ?? 20);
const adaptiveThresholdUsdc = ref<number>(DEFAULT_RISK_CONFIG.adaptiveThresholdUsdc ?? 250);
const sizeTiers = ref<SizeMultiplierTier[]>([]);
const dynamicSizingEnabled = ref<boolean>(DEFAULT_RISK_CONFIG.dynamicSizingEnabled ?? false);
const dynamicMinMultiplier = ref<number>(DEFAULT_RISK_CONFIG.dynamicMinMultiplier ?? 0.4);
const dynamicMaxMultiplier = ref<number>(DEFAULT_RISK_CONFIG.dynamicMaxMultiplier ?? 1.5);
const lossReductionPercent = ref<number>(DEFAULT_RISK_CONFIG.lossReductionPercent ?? 20);
const lossGraceCount = ref<number>(DEFAULT_RISK_CONFIG.lossGraceCount ?? 2);
const winBoostPercent = ref<number>(DEFAULT_RISK_CONFIG.winBoostPercent ?? 10);
const winGraceCount = ref<number>(DEFAULT_RISK_CONFIG.winGraceCount ?? 3);
const maxWinBoostSteps = ref<number>(DEFAULT_RISK_CONFIG.maxWinBoostSteps ?? 5);
const maxSlippage = ref<number>(DEFAULT_RISK_CONFIG.maxSlippagePercent);
const maxNegativeSlippagePercent = ref<number>(DEFAULT_RISK_CONFIG.maxNegativeSlippagePercent ?? 5);
const maxResolutionDays = ref<number>(DEFAULT_RISK_CONFIG.maxResolutionDays ?? 0);
const maxSignalAgeSeconds = ref<number>(DEFAULT_RISK_CONFIG.maxSignalAgeSeconds ?? 0);
const maxSpreadPoints = ref<number>(DEFAULT_RISK_CONFIG.maxSpreadPoints ?? 0);
const minOrderbookLiquidityPercent = ref<number>(
    DEFAULT_RISK_CONFIG.minOrderbookLiquidityPercent ?? 0
);
const rejectWhenOrderbookUnavailable = ref<boolean>(
    DEFAULT_RISK_CONFIG.rejectWhenOrderbookUnavailable
);
const maxCap = ref<number>(DEFAULT_RISK_CONFIG.maxCapPerTradeUsdc);
const maxExposureMarket = ref<number>(DEFAULT_RISK_CONFIG.maxExposurePerMarketUsdc);
const maxExposureWhale = ref<number>(DEFAULT_RISK_CONFIG.maxExposurePerTargetUsdc);
const minCashReserve = ref<number>(DEFAULT_RISK_CONFIG.minCashReserveUsdc);
const minTradeSize = ref<number>(DEFAULT_RISK_CONFIG.minTradeSizeUsdc);
const minTradeBehavior = ref<MinTradeBehavior>(DEFAULT_RISK_CONFIG.minTradeBehavior);
const minWhaleTradeUsdc = ref<number>(DEFAULT_RISK_CONFIG.minWhaleTradeUsdc);
const buyCooldownSeconds = ref<number>(DEFAULT_RISK_CONFIG.buyCooldownSeconds);
const maxOpenPositions = ref<number>(DEFAULT_RISK_CONFIG.maxOpenPositions);
const maxDailyLossUsdc = ref<number>(DEFAULT_RISK_CONFIG.maxDailyLossUsdc);
const allowMarketAccumulation = ref<boolean>(DEFAULT_RISK_CONFIG.allowMarketAccumulation);
const allowExitsWhilePaused = ref<boolean>(DEFAULT_RISK_CONFIG.allowExitsWhilePaused ?? true);
const minPrice = ref<number>(DEFAULT_RISK_CONFIG.minPrice);
const maxPrice = ref<number>(DEFAULT_RISK_CONFIG.maxPrice);
const copySellOrders = ref<boolean>(DEFAULT_RISK_CONFIG.copySellOrders);
const sellExitStrategy = ref<SellExitStrategy>(DEFAULT_RISK_CONFIG.sellExitStrategy);
const sellExitPercent = ref<number>(DEFAULT_RISK_CONFIG.sellExitPercent);
const autoRedeemEnabled = ref<boolean>(DEFAULT_RISK_CONFIG.autoRedeemEnabled);
const hybridClobSellEnabled = ref<boolean>(DEFAULT_RISK_CONFIG.hybridClobSellEnabled ?? true);
const hybridClobSellMinPrice = ref<number>(DEFAULT_RISK_CONFIG.hybridClobSellMinPrice ?? 0.99);
const expiredPositionReleaseMinutes = ref<number>(
    DEFAULT_RISK_CONFIG.expiredPositionReleaseMinutes ?? 60
);
const orderExecutionType = ref<OrderExecutionType>(DEFAULT_RISK_CONFIG.orderExecutionType ?? "FAK");
const makerPostOnly = ref<boolean>(DEFAULT_RISK_CONFIG.makerPostOnly ?? true);
const makerPriceOffsetTicks = ref<number>(DEFAULT_RISK_CONFIG.makerPriceOffsetTicks ?? 0);
const makerRestTimeoutSeconds = ref<number>(DEFAULT_RISK_CONFIG.makerRestTimeoutSeconds ?? 30);
const takeProfitPercent = ref<number>(DEFAULT_RISK_CONFIG.takeProfitPercent ?? 0);
const stopLossPercent = ref<number>(DEFAULT_RISK_CONFIG.stopLossPercent ?? 0);
const trailingStopPercent = ref<number>(DEFAULT_RISK_CONFIG.trailingStopPercent ?? 0);
const maxHoldHours = ref<number>(DEFAULT_RISK_CONFIG.maxHoldHours ?? 0);
const maxConsecutiveTargetFailures = ref<number>(
    DEFAULT_RISK_CONFIG.maxConsecutiveTargetFailures ?? 3
);
const targetFailureCooldownMinutes = ref<number>(
    DEFAULT_RISK_CONFIG.targetFailureCooldownMinutes ?? 30
);
const whaleScoringEnabled = ref<boolean>(DEFAULT_WHALE_SCORING_CONFIG.enabled);
const scoringIntervalMinutes = ref<number>(DEFAULT_WHALE_SCORING_CONFIG.evaluationIntervalMinutes);
const scoringLookbackDays = ref<number>(DEFAULT_WHALE_SCORING_CONFIG.lookbackDays);
const scoringMinTrades = ref<number>(DEFAULT_WHALE_SCORING_CONFIG.minTrades);
const scoringMinWinRatePercent = ref<number>(DEFAULT_WHALE_SCORING_CONFIG.minWinRatePercent);
const scoringMinProfitFactor = ref<number>(DEFAULT_WHALE_SCORING_CONFIG.minProfitFactor);
const scoringMaxDrawdownPercent = ref<number>(DEFAULT_WHALE_SCORING_CONFIG.maxDrawdownPercent);
const scoringMinConsistencyPercent = ref<number>(
    DEFAULT_WHALE_SCORING_CONFIG.minConsistencyPercent
);
const autoDisableUnderperforming = ref<boolean>(
    DEFAULT_WHALE_SCORING_CONFIG.autoDisableUnderperforming
);
const useAllocatedCap = ref<boolean>(false);
const maxAllocatedCapital = ref<number>(0);
const profitReinvestmentPercent = ref<number>(DEFAULT_RISK_CONFIG.profitReinvestmentPercent);

const isSaving = ref(false);
const saveSuccess = ref(false);
const saveError = ref("");

const serverDryRun = computed(() => Boolean(configStore.config?.dryRun ?? true));
const isBotRunning = computed(() => Boolean(configStore.config?.isBotRunning ?? true));
const isBotOnline = computed(() => Boolean(configStore.config?.isBotOnline));

function syncFormFromStore(): void {
    const cfg = configStore.config;
    if (!cfg) return;
    sizingMode.value = cfg.sizingMode ?? "PERCENT_BALANCE";
    balancePercentDisplay.value = Math.round((cfg.balancePercentPerTrade ?? 0.03) * 1000) / 10;
    fixedTradeAmount.value = Number(cfg.fixedTradeAmountUsdc ?? 10.0);
    whaleProportionPercent.value = Number(cfg.whaleProportionPercent ?? 10.0);
    adaptiveMinDisplay.value = Number(cfg.adaptiveMinPercent ?? 5.0);
    adaptiveMaxDisplay.value = Number(cfg.adaptiveMaxPercent ?? 20.0);
    adaptiveThresholdUsdc.value = Number(cfg.adaptiveThresholdUsdc ?? 250.0);
    sizeTiers.value = Array.isArray(cfg.sizeTiers)
        ? cfg.sizeTiers.map((t) => ({
              minUsdc: Number(t.minUsdc),
              maxUsdc: t.maxUsdc === null ? null : Number(t.maxUsdc),
              multiplier: Number(t.multiplier),
          }))
        : [];
    dynamicSizingEnabled.value = Boolean(cfg.dynamicSizingEnabled ?? false);
    dynamicMinMultiplier.value = Number(cfg.dynamicMinMultiplier ?? 0.4);
    dynamicMaxMultiplier.value = Number(cfg.dynamicMaxMultiplier ?? 1.5);
    lossReductionPercent.value = Number(cfg.lossReductionPercent ?? 20);
    lossGraceCount.value = Number(cfg.lossGraceCount ?? 2);
    winBoostPercent.value = Number(cfg.winBoostPercent ?? 10);
    winGraceCount.value = Number(cfg.winGraceCount ?? 3);
    maxWinBoostSteps.value = Number(cfg.maxWinBoostSteps ?? 5);
    maxSlippage.value = Number(cfg.maxSlippagePercent ?? 2.0);
    maxNegativeSlippagePercent.value = Number(cfg.maxNegativeSlippagePercent ?? 5.0);
    maxResolutionDays.value = Number(cfg.maxResolutionDays ?? 0);
    maxSignalAgeSeconds.value = Number(cfg.maxSignalAgeSeconds ?? 0);
    maxSpreadPoints.value = Number(cfg.maxSpreadPoints ?? 0);
    minOrderbookLiquidityPercent.value = Number(cfg.minOrderbookLiquidityPercent ?? 0);
    rejectWhenOrderbookUnavailable.value = Boolean(cfg.rejectWhenOrderbookUnavailable ?? false);
    maxCap.value = Number(cfg.maxCapPerTradeUsdc ?? 50.0);
    maxExposureMarket.value = Number(cfg.maxExposurePerMarketUsdc ?? 150.0);
    maxExposureWhale.value = Number(cfg.maxExposurePerTargetUsdc ?? 300.0);
    minCashReserve.value = Number(cfg.minCashReserveUsdc ?? 5.0);
    minTradeSize.value = Number(cfg.minTradeSizeUsdc ?? 2.0);
    minTradeBehavior.value = cfg.minTradeBehavior ?? "CLAMP_TO_MIN";
    minWhaleTradeUsdc.value = Number(cfg.minWhaleTradeUsdc ?? 0);
    buyCooldownSeconds.value = Number(cfg.buyCooldownSeconds ?? 60);
    maxOpenPositions.value = Number(cfg.maxOpenPositions ?? 0);
    maxDailyLossUsdc.value = Number(cfg.maxDailyLossUsdc ?? 0);
    allowMarketAccumulation.value = Boolean(cfg.allowMarketAccumulation ?? true);
    allowExitsWhilePaused.value = Boolean(cfg.allowExitsWhilePaused ?? true);
    minPrice.value = Number(cfg.minPrice ?? 0.05);
    maxPrice.value = Number(cfg.maxPrice ?? 0.9);
    copySellOrders.value = Boolean(cfg.copySellOrders ?? true);
    sellExitStrategy.value = cfg.sellExitStrategy ?? "FULL_EXIT";
    sellExitPercent.value = Number(cfg.sellExitPercent ?? 100);
    autoRedeemEnabled.value = Boolean(cfg.autoRedeemEnabled ?? true);
    hybridClobSellEnabled.value = Boolean(cfg.hybridClobSellEnabled ?? true);
    hybridClobSellMinPrice.value = Number(cfg.hybridClobSellMinPrice ?? 0.99);
    expiredPositionReleaseMinutes.value = Number(cfg.expiredPositionReleaseMinutes ?? 60);
    orderExecutionType.value = cfg.orderExecutionType ?? "FAK";
    makerPostOnly.value = Boolean(cfg.makerPostOnly ?? true);
    makerPriceOffsetTicks.value = Number(cfg.makerPriceOffsetTicks ?? 0);
    makerRestTimeoutSeconds.value = Number(cfg.makerRestTimeoutSeconds ?? 30);
    takeProfitPercent.value = Number(cfg.takeProfitPercent ?? 0);
    stopLossPercent.value = Number(cfg.stopLossPercent ?? 0);
    trailingStopPercent.value = Number(cfg.trailingStopPercent ?? 0);
    maxHoldHours.value = Number(cfg.maxHoldHours ?? 0);
    maxConsecutiveTargetFailures.value = Number(cfg.maxConsecutiveTargetFailures ?? 3);
    targetFailureCooldownMinutes.value = Number(cfg.targetFailureCooldownMinutes ?? 30);
    const sc = cfg.whaleScoringConfig ?? DEFAULT_WHALE_SCORING_CONFIG;
    whaleScoringEnabled.value = Boolean(sc.enabled);
    scoringIntervalMinutes.value = Number(sc.evaluationIntervalMinutes);
    scoringLookbackDays.value = Number(sc.lookbackDays);
    scoringMinTrades.value = Number(sc.minTrades);
    scoringMinWinRatePercent.value = Number(sc.minWinRatePercent);
    scoringMinProfitFactor.value = Number(sc.minProfitFactor);
    scoringMaxDrawdownPercent.value = Number(sc.maxDrawdownPercent);
    scoringMinConsistencyPercent.value = Number(sc.minConsistencyPercent);
    autoDisableUnderperforming.value = Boolean(sc.autoDisableUnderperforming);
    maxAllocatedCapital.value = Number(cfg.maxAllocatedCapitalUsdc ?? 0);
    useAllocatedCap.value = maxAllocatedCapital.value > 0;
    profitReinvestmentPercent.value = Number(cfg.profitReinvestmentPercent ?? 50.0);
}

const numericInputs = computed<RiskFormNumericInputs>(() => ({
    balancePercentDisplay: balancePercentDisplay.value,
    fixedTradeAmount: fixedTradeAmount.value,
    whaleProportionPercent: whaleProportionPercent.value,
    adaptiveMinDisplay: adaptiveMinDisplay.value,
    adaptiveMaxDisplay: adaptiveMaxDisplay.value,
    adaptiveThresholdUsdc: adaptiveThresholdUsdc.value,
    maxSlippage: maxSlippage.value,
    maxNegativeSlippagePercent: maxNegativeSlippagePercent.value,
    maxCap: maxCap.value,
    maxExposureMarket: maxExposureMarket.value,
    maxExposureWhale: maxExposureWhale.value,
    minCashReserve: minCashReserve.value,
    minTradeSize: minTradeSize.value,
    minWhaleTradeUsdc: minWhaleTradeUsdc.value,
    buyCooldownSeconds: buyCooldownSeconds.value,
    maxOpenPositions: maxOpenPositions.value,
    maxDailyLossUsdc: maxDailyLossUsdc.value,
    minPrice: minPrice.value,
    maxPrice: maxPrice.value,
    maxResolutionDays: maxResolutionDays.value,
    sellExitPercent: sellExitPercent.value,
    profitReinvestmentPercent: profitReinvestmentPercent.value,
    useAllocatedCap: useAllocatedCap.value,
    maxAllocatedCapital: maxAllocatedCapital.value,
    maxSignalAgeSeconds: maxSignalAgeSeconds.value,
    maxSpreadPoints: maxSpreadPoints.value,
    minOrderbookLiquidityPercent: minOrderbookLiquidityPercent.value,
    maxConsecutiveTargetFailures: maxConsecutiveTargetFailures.value,
    targetFailureCooldownMinutes: targetFailureCooldownMinutes.value,
    hybridClobSellMinPrice: hybridClobSellMinPrice.value,
    expiredPositionReleaseMinutes: expiredPositionReleaseMinutes.value,
    makerPriceOffsetTicks: makerPriceOffsetTicks.value,
    makerRestTimeoutSeconds: makerRestTimeoutSeconds.value,
    takeProfitPercent: takeProfitPercent.value,
    stopLossPercent: stopLossPercent.value,
    trailingStopPercent: trailingStopPercent.value,
    maxHoldHours: maxHoldHours.value,
    scoringMinTrades: scoringMinTrades.value,
    scoringMinWinRatePercent: scoringMinWinRatePercent.value,
    scoringMinProfitFactor: scoringMinProfitFactor.value,
    scoringMaxDrawdownPercent: scoringMaxDrawdownPercent.value,
    scoringMinConsistencyPercent: scoringMinConsistencyPercent.value,
    scoringLookbackDays: scoringLookbackDays.value,
    scoringIntervalMinutes: scoringIntervalMinutes.value,
    dynamicMinMultiplier: dynamicMinMultiplier.value,
    dynamicMaxMultiplier: dynamicMaxMultiplier.value,
    lossReductionPercent: lossReductionPercent.value,
    lossGraceCount: lossGraceCount.value,
    winBoostPercent: winBoostPercent.value,
    winGraceCount: winGraceCount.value,
    maxWinBoostSteps: maxWinBoostSteps.value,
}));

const effectiveAllocatedCapital = computed(() =>
    useAllocatedCap.value ? Math.max(0, toFiniteNumberOr(maxAllocatedCapital.value, 0)) : 0
);

const draftConfig = computed<RiskConfig>(() => ({
    sizingMode: sizingMode.value,
    balancePercentPerTrade: Math.min(
        0.2,
        Math.max(0.001, toFiniteNumberOr(balancePercentDisplay.value, 0.1) / 100)
    ),
    fixedTradeAmountUsdc: Math.max(1, toFiniteNumberOr(fixedTradeAmount.value, 1)),
    whaleProportionPercent: Math.min(
        1000,
        Math.max(0.1, toFiniteNumberOr(whaleProportionPercent.value, 0.1))
    ),
    adaptiveMinPercent: Math.min(100, Math.max(0.1, toFiniteNumberOr(adaptiveMinDisplay.value, 5))),
    adaptiveMaxPercent: Math.min(
        100,
        Math.max(0.1, toFiniteNumberOr(adaptiveMaxDisplay.value, 20))
    ),
    adaptiveThresholdUsdc: Math.max(1, toFiniteNumberOr(adaptiveThresholdUsdc.value, 250)),
    sizeTiers: sizeTiers.value.map((t) => ({
        minUsdc: Math.max(0, toFiniteNumberOr(t.minUsdc, 0)),
        maxUsdc:
            t.maxUsdc === null || t.maxUsdc === undefined || String(t.maxUsdc) === ""
                ? null
                : Math.max(0.01, toFiniteNumberOr(t.maxUsdc, 100)),
        multiplier: Math.min(10, Math.max(0.01, toFiniteNumberOr(t.multiplier, 1))),
    })),
    dynamicSizingEnabled: dynamicSizingEnabled.value,
    dynamicMinMultiplier: Math.min(
        1,
        Math.max(0.1, toFiniteNumberOr(dynamicMinMultiplier.value, 0.4))
    ),
    dynamicMaxMultiplier: Math.min(
        5,
        Math.max(1, toFiniteNumberOr(dynamicMaxMultiplier.value, 1.5))
    ),
    lossReductionPercent: Math.min(
        50,
        Math.max(0, toFiniteNumberOr(lossReductionPercent.value, 20))
    ),
    lossGraceCount: Math.min(
        10,
        Math.max(0, Math.round(toFiniteNumberOr(lossGraceCount.value, 2)))
    ),
    winBoostPercent: Math.min(50, Math.max(0, toFiniteNumberOr(winBoostPercent.value, 10))),
    winGraceCount: Math.min(10, Math.max(0, Math.round(toFiniteNumberOr(winGraceCount.value, 3)))),
    maxWinBoostSteps: Math.min(
        10,
        Math.max(0, Math.round(toFiniteNumberOr(maxWinBoostSteps.value, 5)))
    ),
    maxSlippagePercent: Math.min(25, Math.max(0.1, toFiniteNumberOr(maxSlippage.value, 0.1))),
    maxNegativeSlippagePercent: Math.min(
        100,
        Math.max(0, toFiniteNumberOr(maxNegativeSlippagePercent.value, 5))
    ),
    maxResolutionDays: Math.min(
        3650,
        Math.max(0, Math.round(toFiniteNumberOr(maxResolutionDays.value, 0)))
    ),
    maxSignalAgeSeconds: Math.min(
        3600,
        Math.max(0, Math.round(toFiniteNumberOr(maxSignalAgeSeconds.value, 0)))
    ),
    maxSpreadPoints: Math.min(100, Math.max(0, toFiniteNumberOr(maxSpreadPoints.value, 0))),
    minOrderbookLiquidityPercent: Math.min(
        100,
        Math.max(0, toFiniteNumberOr(minOrderbookLiquidityPercent.value, 0))
    ),
    rejectWhenOrderbookUnavailable: rejectWhenOrderbookUnavailable.value,
    maxCapPerTradeUsdc: Math.max(0.01, toFiniteNumberOr(maxCap.value, 1)),
    maxExposurePerMarketUsdc: Math.max(0, toFiniteNumberOr(maxExposureMarket.value, 0)),
    maxExposurePerTargetUsdc: Math.max(0, toFiniteNumberOr(maxExposureWhale.value, 0)),
    minCashReserveUsdc: Math.max(0, toFiniteNumberOr(minCashReserve.value, 0)),
    minTradeSizeUsdc: Math.max(0, toFiniteNumberOr(minTradeSize.value, 0)),
    minTradeBehavior: minTradeBehavior.value,
    minWhaleTradeUsdc: Math.max(0, toFiniteNumberOr(minWhaleTradeUsdc.value, 0)),
    buyCooldownSeconds: Math.max(0, Math.round(toFiniteNumberOr(buyCooldownSeconds.value, 0))),
    maxOpenPositions: Math.max(0, Math.round(toFiniteNumberOr(maxOpenPositions.value, 0))),
    maxDailyLossUsdc: Math.max(0, toFiniteNumberOr(maxDailyLossUsdc.value, 0)),
    allowMarketAccumulation: allowMarketAccumulation.value,
    allowExitsWhilePaused: allowExitsWhilePaused.value,
    minPrice: toFiniteNumberOr(minPrice.value, 0.01),
    maxPrice: toFiniteNumberOr(maxPrice.value, 0.99),
    copySellOrders: copySellOrders.value,
    sellExitStrategy: sellExitStrategy.value,
    sellExitPercent: Math.min(100, Math.max(1, toFiniteNumberOr(sellExitPercent.value, 100))),
    autoRedeemEnabled: autoRedeemEnabled.value,
    hybridClobSellEnabled: hybridClobSellEnabled.value,
    hybridClobSellMinPrice: Math.min(
        0.999,
        Math.max(0.9, toFiniteNumberOr(hybridClobSellMinPrice.value, 0.99))
    ),
    expiredPositionReleaseMinutes: Math.min(
        10080,
        Math.max(0, Math.round(toFiniteNumberOr(expiredPositionReleaseMinutes.value, 60)))
    ),
    orderExecutionType: orderExecutionType.value,
    makerPostOnly: makerPostOnly.value,
    makerPriceOffsetTicks: Math.min(
        10,
        Math.max(-10, Math.round(toFiniteNumberOr(makerPriceOffsetTicks.value, 0)))
    ),
    makerRestTimeoutSeconds: Math.min(
        3600,
        Math.max(0, Math.round(toFiniteNumberOr(makerRestTimeoutSeconds.value, 30)))
    ),
    takeProfitPercent: Math.min(1000, Math.max(0, toFiniteNumberOr(takeProfitPercent.value, 0))),
    stopLossPercent: Math.min(99, Math.max(0, toFiniteNumberOr(stopLossPercent.value, 0))),
    trailingStopPercent: Math.min(99, Math.max(0, toFiniteNumberOr(trailingStopPercent.value, 0))),
    maxHoldHours: Math.min(8760, Math.max(0, toFiniteNumberOr(maxHoldHours.value, 0))),
    maxConsecutiveTargetFailures: Math.min(
        50,
        Math.max(0, Math.round(toFiniteNumberOr(maxConsecutiveTargetFailures.value, 3)))
    ),
    targetFailureCooldownMinutes: Math.min(
        10080,
        Math.max(1, Math.round(toFiniteNumberOr(targetFailureCooldownMinutes.value, 30)))
    ),
    whaleScoringConfig: {
        ...DEFAULT_WHALE_SCORING_CONFIG,
        ...(configStore.config?.whaleScoringConfig ?? {}),
        enabled: whaleScoringEnabled.value,
        evaluationIntervalMinutes: Math.min(
            1440,
            Math.max(5, Math.round(toFiniteNumberOr(scoringIntervalMinutes.value, 60)))
        ),
        lookbackDays: Math.min(
            365,
            Math.max(1, Math.round(toFiniteNumberOr(scoringLookbackDays.value, 30)))
        ),
        minTrades: Math.min(
            1000,
            Math.max(1, Math.round(toFiniteNumberOr(scoringMinTrades.value, 15)))
        ),
        minWinRatePercent: Math.min(
            100,
            Math.max(0, toFiniteNumberOr(scoringMinWinRatePercent.value, 52))
        ),
        minProfitFactor: Math.min(
            20,
            Math.max(0, toFiniteNumberOr(scoringMinProfitFactor.value, 1.2))
        ),
        maxDrawdownPercent: Math.min(
            100,
            Math.max(0, toFiniteNumberOr(scoringMaxDrawdownPercent.value, 35))
        ),
        minConsistencyPercent: Math.min(
            100,
            Math.max(0, toFiniteNumberOr(scoringMinConsistencyPercent.value, 50))
        ),
        autoDisableUnderperforming: autoDisableUnderperforming.value,
    },
    dryRun: serverDryRun.value,
    simulatedBalanceUsdc: Number(configStore.config?.simulatedBalanceUsdc ?? 1000),
    maxAllocatedCapitalUsdc: effectiveAllocatedCapital.value,
    profitReinvestmentPercent: Math.min(
        100,
        Math.max(0, toFiniteNumberOr(profitReinvestmentPercent.value, 0))
    ),
    isBotRunning: isBotRunning.value,
    isBotOnline: isBotOnline.value,
}));

const hasUnsavedChanges = computed(() => {
    const cfg = configStore.config;
    if (!cfg) return false;
    if (hasEmptyRiskNumericInputs(numericInputs.value)) return true;
    const d = draftConfig.value;
    return (
        d.sizingMode !== (cfg.sizingMode ?? "PERCENT_BALANCE") ||
        Math.abs(d.balancePercentPerTrade - cfg.balancePercentPerTrade) > 0.0001 ||
        Math.abs(d.fixedTradeAmountUsdc - (cfg.fixedTradeAmountUsdc ?? 10)) > 0.001 ||
        Math.abs(d.whaleProportionPercent - (cfg.whaleProportionPercent ?? 10)) > 0.001 ||
        Math.abs(d.maxSlippagePercent - cfg.maxSlippagePercent) > 0.001 ||
        d.rejectWhenOrderbookUnavailable !== (cfg.rejectWhenOrderbookUnavailable ?? false) ||
        Math.abs(d.maxCapPerTradeUsdc - cfg.maxCapPerTradeUsdc) > 0.001 ||
        Math.abs(d.maxExposurePerMarketUsdc - (cfg.maxExposurePerMarketUsdc ?? 150)) > 0.001 ||
        Math.abs(d.maxExposurePerTargetUsdc - (cfg.maxExposurePerTargetUsdc ?? 300)) > 0.001 ||
        Math.abs(d.minCashReserveUsdc - (cfg.minCashReserveUsdc ?? 5)) > 0.001 ||
        Math.abs(d.minTradeSizeUsdc - (cfg.minTradeSizeUsdc ?? 2)) > 0.001 ||
        d.minTradeBehavior !== (cfg.minTradeBehavior ?? "CLAMP_TO_MIN") ||
        Math.abs(d.minWhaleTradeUsdc - (cfg.minWhaleTradeUsdc ?? 0)) > 0.001 ||
        d.buyCooldownSeconds !== (cfg.buyCooldownSeconds ?? 60) ||
        d.maxOpenPositions !== (cfg.maxOpenPositions ?? 0) ||
        Math.abs(d.maxDailyLossUsdc - (cfg.maxDailyLossUsdc ?? 0)) > 0.001 ||
        d.allowMarketAccumulation !== (cfg.allowMarketAccumulation ?? true) ||
        Math.abs(d.minPrice - cfg.minPrice) > 0.001 ||
        Math.abs(d.maxPrice - cfg.maxPrice) > 0.001 ||
        d.copySellOrders !== cfg.copySellOrders ||
        d.sellExitStrategy !== (cfg.sellExitStrategy ?? "FULL_EXIT") ||
        Math.abs(d.sellExitPercent - (cfg.sellExitPercent ?? 100)) > 0.001 ||
        d.autoRedeemEnabled !== (cfg.autoRedeemEnabled ?? true) ||
        d.allowExitsWhilePaused !== (cfg.allowExitsWhilePaused ?? true) ||
        d.hybridClobSellEnabled !== (cfg.hybridClobSellEnabled ?? true) ||
        Math.abs((d.hybridClobSellMinPrice ?? 0.99) - (cfg.hybridClobSellMinPrice ?? 0.99)) >
            0.0005 ||
        (d.expiredPositionReleaseMinutes ?? 60) !== (cfg.expiredPositionReleaseMinutes ?? 60) ||
        (d.orderExecutionType ?? "FAK") !== (cfg.orderExecutionType ?? "FAK") ||
        (d.makerPostOnly ?? true) !== (cfg.makerPostOnly ?? true) ||
        (d.makerPriceOffsetTicks ?? 0) !== (cfg.makerPriceOffsetTicks ?? 0) ||
        (d.makerRestTimeoutSeconds ?? 30) !== (cfg.makerRestTimeoutSeconds ?? 30) ||
        Math.abs((d.takeProfitPercent ?? 0) - (cfg.takeProfitPercent ?? 0)) > 0.001 ||
        Math.abs((d.stopLossPercent ?? 0) - (cfg.stopLossPercent ?? 0)) > 0.001 ||
        Math.abs((d.trailingStopPercent ?? 0) - (cfg.trailingStopPercent ?? 0)) > 0.001 ||
        Math.abs((d.maxHoldHours ?? 0) - (cfg.maxHoldHours ?? 0)) > 0.001 ||
        (d.maxResolutionDays ?? 0) !== (cfg.maxResolutionDays ?? 0) ||
        Math.abs((d.maxNegativeSlippagePercent ?? 5) - (cfg.maxNegativeSlippagePercent ?? 5)) >
            0.001 ||
        (d.maxSignalAgeSeconds ?? 0) !== (cfg.maxSignalAgeSeconds ?? 0) ||
        Math.abs((d.maxSpreadPoints ?? 0) - (cfg.maxSpreadPoints ?? 0)) > 0.001 ||
        Math.abs((d.minOrderbookLiquidityPercent ?? 0) - (cfg.minOrderbookLiquidityPercent ?? 0)) >
            0.001 ||
        (d.maxConsecutiveTargetFailures ?? 3) !== (cfg.maxConsecutiveTargetFailures ?? 3) ||
        (d.targetFailureCooldownMinutes ?? 30) !== (cfg.targetFailureCooldownMinutes ?? 30) ||
        Math.abs((d.adaptiveMinPercent ?? 5) - (cfg.adaptiveMinPercent ?? 5)) > 0.001 ||
        Math.abs((d.adaptiveMaxPercent ?? 20) - (cfg.adaptiveMaxPercent ?? 20)) > 0.001 ||
        Math.abs((d.adaptiveThresholdUsdc ?? 250) - (cfg.adaptiveThresholdUsdc ?? 250)) > 0.001 ||
        (d.dynamicSizingEnabled ?? false) !== (cfg.dynamicSizingEnabled ?? false) ||
        Math.abs((d.dynamicMinMultiplier ?? 0.4) - (cfg.dynamicMinMultiplier ?? 0.4)) > 0.001 ||
        Math.abs((d.dynamicMaxMultiplier ?? 1.5) - (cfg.dynamicMaxMultiplier ?? 1.5)) > 0.001 ||
        Math.abs((d.lossReductionPercent ?? 20) - (cfg.lossReductionPercent ?? 20)) > 0.001 ||
        (d.lossGraceCount ?? 2) !== (cfg.lossGraceCount ?? 2) ||
        Math.abs((d.winBoostPercent ?? 10) - (cfg.winBoostPercent ?? 10)) > 0.001 ||
        (d.winGraceCount ?? 3) !== (cfg.winGraceCount ?? 3) ||
        (d.maxWinBoostSteps ?? 5) !== (cfg.maxWinBoostSteps ?? 5) ||
        JSON.stringify(d.sizeTiers ?? []) !== JSON.stringify(cfg.sizeTiers ?? []) ||
        JSON.stringify(d.whaleScoringConfig ?? DEFAULT_WHALE_SCORING_CONFIG) !==
            JSON.stringify(cfg.whaleScoringConfig ?? DEFAULT_WHALE_SCORING_CONFIG) ||
        Math.abs(d.maxAllocatedCapitalUsdc - (cfg.maxAllocatedCapitalUsdc ?? 0)) > 0.001 ||
        Math.abs(d.profitReinvestmentPercent - (cfg.profitReinvestmentPercent ?? 50)) > 0.001
    );
});

syncFormFromStore();
watch(
    () => configStore.config,
    () => {
        if (!hasUnsavedChanges.value) {
            syncFormFromStore();
        }
    },
    { deep: true }
);

const previewBudget = computed(() =>
    computeBotBudgetBreakdown({
        dryRun: serverDryRun.value,
        initialCapitalUsdc: initialCapitalUsdc.value,
        maxAllocatedCapitalUsdc: effectiveAllocatedCapital.value,
        profitReinvestmentPercent: Math.min(
            100,
            Math.max(0, toFiniteNumberOr(profitReinvestmentPercent.value, 0))
        ),
        realizedPnlUsdc: realizedPnlUsdc.value,
        peakRealizedPnlUsdc: peakRealizedPnlUsdc.value,
        totalInvestedUsdc: totalInvestedUsdc.value,
        availableCashUsdc: availableCashUsdc.value,
    })
);

const coherenceIssues = computed(() =>
    validateRiskConfigCoherence(draftConfig.value, {
        availableCashUsdc: availableCashUsdc.value,
        initialCapitalUsdc: initialCapitalUsdc.value,
    })
);

const hasBlockingErrors = computed(() =>
    coherenceIssues.value.some((issue) => issue.level === "error")
);

function handleBudgetModeChange(enabled: boolean): void {
    if (!permissions.requireAction("modifier les réglages de risque")) return;
    useAllocatedCap.value = enabled;
    if (enabled && toFiniteNumberOr(maxAllocatedCapital.value, 0) <= 0) {
        maxAllocatedCapital.value = Math.round(metricsStore.metrics.initialCapitalUsdc || 500);
    }
}

function openWalletModal(action: "DEPOSIT" | "WITHDRAW"): void {
    if (!permissions.requireAction("ajuster le capital virtuel")) return;
    walletModalAction.value = action;
    isWalletModalOpen.value = true;
}

function setReinvestmentPreset(percent: number): void {
    if (!permissions.requireAction("modifier le réinvestissement des gains")) return;
    profitReinvestmentPercent.value = percent;
}

function addSizeTier(): void {
    if (!permissions.requireAction("ajouter un palier de taille baleine")) return;
    const last = sizeTiers.value[sizeTiers.value.length - 1];
    const nextMin = last && last.maxUsdc !== null ? last.maxUsdc : 0;
    sizeTiers.value.push({ minUsdc: nextMin, maxUsdc: null, multiplier: 1 });
}

function removeSizeTier(index: number): void {
    if (!permissions.requireAction("supprimer un palier de taille baleine")) return;
    sizeTiers.value.splice(index, 1);
}

function applyProfilePreset(preset: RiskPresetDefinition): void {
    if (!permissions.requireAction("appliquer un profil de risque")) return;
    const p = preset.patch;
    if (p.sizingMode !== undefined) sizingMode.value = p.sizingMode;
    if (p.balancePercentPerTrade !== undefined) {
        balancePercentDisplay.value = Math.round(p.balancePercentPerTrade * 1000) / 10;
    }
    if (p.fixedTradeAmountUsdc !== undefined) fixedTradeAmount.value = p.fixedTradeAmountUsdc;
    if (p.whaleProportionPercent !== undefined)
        whaleProportionPercent.value = p.whaleProportionPercent;
    if (p.maxCapPerTradeUsdc !== undefined) maxCap.value = p.maxCapPerTradeUsdc;
    if (p.maxExposurePerMarketUsdc !== undefined)
        maxExposureMarket.value = p.maxExposurePerMarketUsdc;
    if (p.maxExposurePerTargetUsdc !== undefined)
        maxExposureWhale.value = p.maxExposurePerTargetUsdc;
    if (p.minCashReserveUsdc !== undefined) minCashReserve.value = p.minCashReserveUsdc;
    if (p.minTradeSizeUsdc !== undefined) minTradeSize.value = p.minTradeSizeUsdc;
    if (p.minTradeBehavior !== undefined) minTradeBehavior.value = p.minTradeBehavior;
    if (p.minWhaleTradeUsdc !== undefined) minWhaleTradeUsdc.value = p.minWhaleTradeUsdc;
    if (p.maxSlippagePercent !== undefined) maxSlippage.value = p.maxSlippagePercent;
    if (p.minPrice !== undefined) minPrice.value = p.minPrice;
    if (p.maxPrice !== undefined) maxPrice.value = p.maxPrice;
    if (p.profitReinvestmentPercent !== undefined) {
        profitReinvestmentPercent.value = p.profitReinvestmentPercent;
    }
    if (p.buyCooldownSeconds !== undefined) buyCooldownSeconds.value = p.buyCooldownSeconds;
    if (p.maxOpenPositions !== undefined) maxOpenPositions.value = p.maxOpenPositions;
    if (p.allowMarketAccumulation !== undefined) {
        allowMarketAccumulation.value = p.allowMarketAccumulation;
    }
    if (p.copySellOrders !== undefined) copySellOrders.value = p.copySellOrders;
    if (p.sellExitStrategy !== undefined) sellExitStrategy.value = p.sellExitStrategy;
}

async function applyDryRunMode(nextDryRun: boolean): Promise<void> {
    isTogglingDryRun.value = true;
    try {
        await configStore.updateConfig({ dryRun: nextDryRun });
        toastsStore.pushToast({
            tone: nextDryRun ? "info" : "warning",
            title: nextDryRun ? "Mode Simu (BDD) activé" : "Mode Live (BDD) activé",
            message: nextDryRun
                ? "Les prochains trades seront simulés avec le portefeuille virtuel."
                : "Attention : le moteur exécute désormais des ordres réels sur Polymarket.",
        });
    } catch (err: unknown) {
        const msg =
            err instanceof Error ? err.message : "Impossible de basculer le mode d'exécution.";
        saveError.value = msg;
        toastsStore.pushToast({
            tone: "error",
            title: "Échec du changement de mode",
            message: msg,
        });
    } finally {
        isTogglingDryRun.value = false;
    }
}

async function handleToggleDryRun(nextLiveEnabled: boolean): Promise<void> {
    if (!permissions.requireAdmin("basculer le mode global Simu / Live")) return;
    const nextDryRun = !nextLiveEnabled;
    if (!nextDryRun) {
        showLiveConfirmModal.value = true;
        return;
    }
    await applyDryRunMode(true);
}

async function confirmSwitchToLive(): Promise<void> {
    await applyDryRunMode(false);
    showLiveConfirmModal.value = false;
}

async function handleToggleBotRunning(nextState: boolean): Promise<void> {
    if (!permissions.requireAction("activer ou mettre en pause la copie")) return;
    isTogglingBot.value = true;
    try {
        await configStore.updateConfig({ isBotRunning: nextState });
        toastsStore.pushToast({
            tone: nextState ? "success" : "info",
            title: nextState ? "Copie automatique activée" : "Copie automatique en pause",
        });
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Impossible de changer l'état du bot.";
        saveError.value = msg;
        toastsStore.pushToast({
            tone: "error",
            title: "Erreur d'état du bot",
            message: msg,
        });
    } finally {
        isTogglingBot.value = false;
    }
}

async function handleSave(): Promise<void> {
    if (!permissions.requireAction("enregistrer la configuration de risque")) return;
    saveError.value = "";
    saveSuccess.value = false;

    const inputCheck = validateRiskFormInputs(numericInputs.value);
    if (!inputCheck.valid) {
        saveError.value = inputCheck.error;
        toastsStore.pushToast({
            tone: "error",
            title: "Paramètre invalide",
            message: inputCheck.error,
        });
        return;
    }

    const firstError = coherenceIssues.value.find((i) => i.level === "error");
    if (firstError) {
        saveError.value = firstError.message;
        return;
    }

    isSaving.value = true;
    const d = draftConfig.value;
    try {
        await configStore.updateConfig({
            sizingMode: d.sizingMode,
            balancePercentPerTrade: d.balancePercentPerTrade,
            fixedTradeAmountUsdc: d.fixedTradeAmountUsdc,
            whaleProportionPercent: d.whaleProportionPercent,
            adaptiveMinPercent: d.adaptiveMinPercent,
            adaptiveMaxPercent: d.adaptiveMaxPercent,
            adaptiveThresholdUsdc: d.adaptiveThresholdUsdc,
            sizeTiers: d.sizeTiers,
            dynamicSizingEnabled: d.dynamicSizingEnabled,
            dynamicMinMultiplier: d.dynamicMinMultiplier,
            dynamicMaxMultiplier: d.dynamicMaxMultiplier,
            lossReductionPercent: d.lossReductionPercent,
            lossGraceCount: d.lossGraceCount,
            winBoostPercent: d.winBoostPercent,
            winGraceCount: d.winGraceCount,
            maxWinBoostSteps: d.maxWinBoostSteps,
            maxSlippagePercent: d.maxSlippagePercent,
            maxNegativeSlippagePercent: d.maxNegativeSlippagePercent,
            maxResolutionDays: d.maxResolutionDays,
            maxSignalAgeSeconds: d.maxSignalAgeSeconds,
            maxSpreadPoints: d.maxSpreadPoints,
            minOrderbookLiquidityPercent: d.minOrderbookLiquidityPercent,
            rejectWhenOrderbookUnavailable: d.rejectWhenOrderbookUnavailable,
            maxCapPerTradeUsdc: d.maxCapPerTradeUsdc,
            maxExposurePerMarketUsdc: d.maxExposurePerMarketUsdc,
            maxExposurePerTargetUsdc: d.maxExposurePerTargetUsdc,
            minCashReserveUsdc: d.minCashReserveUsdc,
            minTradeSizeUsdc: d.minTradeSizeUsdc,
            minTradeBehavior: d.minTradeBehavior,
            minWhaleTradeUsdc: d.minWhaleTradeUsdc,
            buyCooldownSeconds: d.buyCooldownSeconds,
            maxOpenPositions: d.maxOpenPositions,
            maxDailyLossUsdc: d.maxDailyLossUsdc,
            allowMarketAccumulation: d.allowMarketAccumulation,
            allowExitsWhilePaused: d.allowExitsWhilePaused,
            minPrice: d.minPrice,
            maxPrice: d.maxPrice,
            copySellOrders: d.copySellOrders,
            sellExitStrategy: d.sellExitStrategy,
            sellExitPercent: d.sellExitPercent,
            autoRedeemEnabled: d.autoRedeemEnabled,
            hybridClobSellEnabled: d.hybridClobSellEnabled,
            hybridClobSellMinPrice: d.hybridClobSellMinPrice,
            expiredPositionReleaseMinutes: d.expiredPositionReleaseMinutes,
            orderExecutionType: d.orderExecutionType,
            makerPostOnly: d.makerPostOnly,
            makerPriceOffsetTicks: d.makerPriceOffsetTicks,
            makerRestTimeoutSeconds: d.makerRestTimeoutSeconds,
            takeProfitPercent: d.takeProfitPercent,
            stopLossPercent: d.stopLossPercent,
            trailingStopPercent: d.trailingStopPercent,
            maxHoldHours: d.maxHoldHours,
            maxConsecutiveTargetFailures: d.maxConsecutiveTargetFailures,
            targetFailureCooldownMinutes: d.targetFailureCooldownMinutes,
            whaleScoringConfig: d.whaleScoringConfig,
            maxAllocatedCapitalUsdc: d.maxAllocatedCapitalUsdc,
            profitReinvestmentPercent: d.profitReinvestmentPercent,
        });
        saveSuccess.value = true;
        toastsStore.pushToast({
            tone: "success",
            title: "Paramètres enregistrés",
            message: "La configuration du risque a été diffusée au bot.",
        });
        setTimeout(() => {
            saveSuccess.value = false;
        }, 3000);
    } catch (err: unknown) {
        const msg =
            err instanceof Error ? err.message : "Erreur lors de la sauvegarde des paramètres.";
        saveError.value = msg;
        toastsStore.pushToast({
            tone: "error",
            title: "Erreur de sauvegarde",
            message: msg,
        });
    } finally {
        isSaving.value = false;
    }
}
</script>

<template>
  <div class="space-y-4 sm:space-y-6">
    <!-- En-tête de la page -->
    <AppPageHeader
      title="Paramètres du Bot & Gestion du Risque"
      subtitle="Personnalisez exactement comment le bot calcule ses mises, filtre les marchés et protège votre capital"
      icon="settings"
    >
      <template #badges>
        <AppBadge v-if="!canOperate" variant="neutral" size="sm" icon="lock">
          Lecture seule
        </AppBadge>
        <AppBadge :variant="serverDryRun ? 'warning' : 'success'" size="sm" :dot="true" :pulse="!serverDryRun">
          {{ serverDryRun ? "Mode Simu (BDD)" : "Mode Live (BDD)" }}
        </AppBadge>
        <AppBadge :variant="isBotRunning ? 'success' : 'danger'" size="sm">
          {{ isBotRunning ? "Copie active" : "Copie en pause" }}
        </AppBadge>
        <AppBadge v-if="hasUnsavedChanges" variant="warning" size="sm">
          Modifications non enregistrées
        </AppBadge>
      </template>

      <template #actions>
        <AppSegmentedFilter
          :model-value="uiMode"
          :options="uiModeOptions"
          size="xs"
          @update:model-value="(val) => configStore.setUiMode(val)"
        />
      </template>
    </AppPageHeader>

    <!-- Bandeau Contrôle Moteur + Profils Rapides -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <!-- Marche / Pause + Mode Serveur Lecture Seule -->
      <div
        class="lg:col-span-5 bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 shadow-xs space-y-3"
      >
        <div class="flex items-center justify-between gap-3">
          <div>
            <div class="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <AppIcon name="cpu" :size="14" class="text-rose-500" />
              <span>Copie Automatique</span>
            </div>
            <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {{
                isBotRunning
                  ? "Le bot réplique les nouveaux trades détectés en temps réel."
                  : "Bot en pause : les signaux détectés sont ignorés sans passer d'ordre."
              }}
            </p>
          </div>
          <ActionLockWrapper
            :locked="!canOperate"
            action-label="activer ou mettre en pause la copie automatique"
            badge-position="corner"
          >
            <AppToggle
              :model-value="isBotRunning"
              :disabled="!canOperate || isTogglingBot"
              active-color="emerald"
              @update:model-value="handleToggleBotRunning"
            />
          </ActionLockWrapper>
        </div>

        <!-- Mode global (BDD) éditable par ADMIN -->
        <div
          :class="[
            'p-3 rounded-xl border text-[11px] space-y-2',
            serverDryRun
              ? 'bg-amber-500/5 border-amber-500/25 text-amber-800 dark:text-amber-300'
              : 'bg-emerald-500/5 border-emerald-500/25 text-emerald-800 dark:text-emerald-300',
          ]"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold flex items-center gap-1.5">
              <AppIcon :name="serverDryRun ? 'wallet' : 'shield'" :size="13" />
              <span>
                Mode global (BDD) : {{ serverDryRun ? "Mode Simu (BDD)" : "Mode Live (BDD)" }}
              </span>
            </span>
            <div class="flex items-center gap-2">
              <span class="text-[10px] font-mono opacity-80">ADMIN</span>
              <ActionLockWrapper
                :locked="!canAdmin"
                :require-admin="true"
                action-label="basculer le mode global Simu / Live"
                badge-position="corner"
              >
                <AppToggle
                  :model-value="!serverDryRun"
                  :disabled="!canAdmin || isTogglingDryRun"
                  active-color="emerald"
                  size="sm"
                  :title="serverDryRun ? 'Passer en Mode Live (BDD)' : 'Revenir en Mode Simu (BDD)'"
                  @update:model-value="handleToggleDryRun"
                />
              </ActionLockWrapper>
            </div>
          </div>
          <p class="text-[10px] opacity-90 leading-snug">
            Piloté en base de données (stocké en BDD) et diffusé en temps réel au moteur. Seul un administrateur peut activer le mode Live.
          </p>

          <div v-if="serverDryRun" class="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/20">
            <span>
              Capital virtuel :
              <strong class="font-mono">{{ formatCurrency(configStore.config?.simulatedBalanceUsdc ?? 1000) }}</strong>
            </span>
            <div class="flex items-center gap-1.5">
              <ActionLockWrapper
                :locked="!canOperate"
                action-label="déposer des fonds virtuels"
                badge-position="corner"
              >
                <button
                  type="button"
                  @click="openWalletModal('DEPOSIT')"
                  :disabled="!canOperate"
                  class="px-2.5 py-1 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-700 dark:text-emerald-300 font-semibold transition inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <AppIcon :name="canOperate ? 'plus' : 'lock'" :size="11" />
                  <span>Dépôt</span>
                </button>
              </ActionLockWrapper>
              <ActionLockWrapper
                :locked="!canOperate"
                action-label="retirer des fonds virtuels"
                badge-position="corner"
              >
                <button
                  type="button"
                  @click="openWalletModal('WITHDRAW')"
                  :disabled="!canOperate"
                  class="px-2.5 py-1 rounded-lg bg-white/70 dark:bg-slate-900 hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-semibold transition inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <AppIcon :name="canOperate ? 'minus' : 'lock'" :size="11" />
                  <span>Retrait</span>
                </button>
              </ActionLockWrapper>
            </div>
          </div>
        </div>
      </div>

      <!-- Profils Prêts à l'Emploi -->
      <div
        class="lg:col-span-7 bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 shadow-xs space-y-3"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <AppIcon name="sparkles" :size="14" class="text-blue-500" />
            <span>Profils Prêts à l'Emploi</span>
          </div>
          <span class="text-[11px] text-slate-500 dark:text-slate-400">
            Pré-remplit vos réglages avant sauvegarde
          </span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          <ActionLockWrapper
            v-for="preset in RISK_PRESETS"
            :key="preset.id"
            :locked="!canOperate"
            :inline="false"
            :action-label="`appliquer le profil ${preset.name}`"
            badge-position="corner"
          >
            <button
              type="button"
              @click="applyProfilePreset(preset)"
              :disabled="!canOperate"
              class="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B0E14] hover:border-blue-500/50 text-left transition cursor-pointer space-y-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <div class="flex items-center justify-between gap-1">
                <span class="text-xs font-bold text-slate-900 dark:text-white">{{ preset.name }}</span>
                <AppBadge :variant="preset.variant" size="xs">{{ preset.badge }}</AppBadge>
              </div>
              <p class="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {{ preset.description }}
              </p>
            </button>
          </ActionLockWrapper>
        </div>
      </div>
    </div>

    <!-- Alertes de Cohérence en Direct -->
    <div v-if="coherenceIssues.length > 0" class="space-y-2">
      <div
        v-for="issue in coherenceIssues"
        :key="issue.code"
        :class="[
          'p-3 rounded-xl border text-xs flex items-start gap-2',
          issue.level === 'error'
            ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300',
        ]"
      >
        <AppIcon :name="issue.level === 'error' ? 'x-circle' : 'alert-triangle'" :size="15" class="shrink-0 mt-0.5" />
        <span>
          <strong>{{ issue.level === "error" ? "Blocage :" : "Attention :" }}</strong>
          {{ issue.message }}
        </span>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
      <!-- COLONNE GAUCHE : Formulaire Structuré -->
      <div class="lg:col-span-8 space-y-4 sm:space-y-5">
        <form id="risk-settings-form" @submit.prevent="handleSave" novalidate class="space-y-4 sm:space-y-5">
        <fieldset :disabled="!canOperate" class="space-y-4 sm:space-y-5 min-w-0 disabled:opacity-80">
        <!-- CARTE 1 : Stratégie de Taille d'Ordre -->
        <section
          class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4"
        >
          <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div class="flex items-center gap-2">
              <AppIcon name="scale" :size="16" class="text-blue-500" />
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">
                1. Calcul de la Mise par Ordre
              </h3>
            </div>
            <AppBadge variant="info" size="xs">
              {{
                sizingMode === "PERCENT_BALANCE"
                  ? `${formatFixedNumber(balancePercentDisplay, 1, 0)}% du cash bot`
                  : sizingMode === "FIXED_USDC"
                    ? `Fixe $${formatFixedNumber(fixedTradeAmount, 0, 0)}`
                    : sizingMode === "ADAPTIVE"
                      ? `Adaptatif ${formatFixedNumber(adaptiveMinDisplay, 1, 0)}%–${formatFixedNumber(adaptiveMaxDisplay, 1, 0)}%`
                      : `${formatFixedNumber(whaleProportionPercent, 1, 0)}% de la baleine`
              }}
            </AppBadge>
          </div>

          <!-- Sélecteur des 4 modes -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <button
              type="button"
              @click="sizingMode = 'PERCENT_BALANCE'"
              :class="[
                'p-3 rounded-xl border text-left transition cursor-pointer space-y-1',
                sizingMode === 'PERCENT_BALANCE'
                  ? 'bg-blue-500/10 border-blue-500 ring-1 ring-blue-500/30'
                  : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 hover:border-blue-500/40',
              ]"
            >
              <div class="text-xs font-bold text-slate-900 dark:text-white">% de votre cash</div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Adapte chaque mise à votre budget disponible.
              </p>
            </button>

            <button
              type="button"
              @click="sizingMode = 'FIXED_USDC'"
              :class="[
                'p-3 rounded-xl border text-left transition cursor-pointer space-y-1',
                sizingMode === 'FIXED_USDC'
                  ? 'bg-blue-500/10 border-blue-500 ring-1 ring-blue-500/30'
                  : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 hover:border-blue-500/40',
              ]"
            >
              <div class="text-xs font-bold text-slate-900 dark:text-white">Montant fixe ($)</div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Mise toujours la même somme en USDC.
              </p>
            </button>

            <button
              type="button"
              @click="sizingMode = 'PROPORTIONAL_TO_WHALE'"
              :class="[
                'p-3 rounded-xl border text-left transition cursor-pointer space-y-1',
                sizingMode === 'PROPORTIONAL_TO_WHALE'
                  ? 'bg-blue-500/10 border-blue-500 ring-1 ring-blue-500/30'
                  : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 hover:border-blue-500/40',
              ]"
            >
              <div class="text-xs font-bold text-slate-900 dark:text-white">% de la baleine</div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Copie une fraction proportionnelle de sa mise.
              </p>
            </button>

            <button
              type="button"
              @click="sizingMode = 'ADAPTIVE'"
              :class="[
                'p-3 rounded-xl border text-left transition cursor-pointer space-y-1',
                sizingMode === 'ADAPTIVE'
                  ? 'bg-blue-500/10 border-blue-500 ring-1 ring-blue-500/30'
                  : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 hover:border-blue-500/40',
              ]"
            >
              <div class="text-xs font-bold text-slate-900 dark:text-white">Adaptatif (ADAPTIVE)</div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Ajuste le % selon la conviction de la mise baleine.
              </p>
            </button>
          </div>

          <!-- Paramètre actif selon le mode choisi -->
          <div
            v-if="sizingMode === 'PERCENT_BALANCE'"
            class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <label class="text-xs font-semibold text-slate-900 dark:text-white">
                Pourcentage du cash utilisable par trade (0.1% à 20%)
              </label>
              <div class="flex items-center gap-2">
                <input
                  v-model.number="balancePercentDisplay"
                  type="number"
                  min="0.1"
                  max="20"
                  step="any"
                  class="w-20 bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-right font-mono font-semibold text-slate-900 dark:text-slate-100"
                />
                <span class="text-xs font-mono text-slate-400">%</span>
              </div>
            </div>
            <input
              v-model.number="balancePercentDisplay"
              type="range"
              min="0.5"
              max="20"
              step="0.5"
              class="w-full accent-blue-500 cursor-pointer"
            />
            <ParamHelpTip
              summary="Multiplie votre cash bot utilisable par ce pourcentage (puis par le poids de la baleine)."
              example="Avec $500 de cash bot, 5% et un poids baleine de 1.0x -> mise brute de $25."
            />
          </div>

          <div
            v-else-if="sizingMode === 'FIXED_USDC'"
            class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <label class="text-xs font-semibold text-slate-900 dark:text-white">
                Montant fixe par ordre (avant poids baleine et plafonds)
              </label>
              <div class="relative w-32">
                <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-mono">$</span>
                <input
                  v-model.number="fixedTradeAmount"
                  type="number"
                  min="1"
                  step="any"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg pl-7 pr-3 py-1.5 text-sm font-mono font-semibold text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="amt in [5, 10, 20, 50]"
                :key="amt"
                type="button"
                @click="fixedTradeAmount = amt"
                class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono hover:border-blue-500 cursor-pointer"
              >
                ${{ amt }}
              </button>
            </div>
            <ParamHelpTip
              summary="Mise toujours ce montant fixe multiplié par le poids de la baleine (si elle a un poids 1.5x, $10 devient $15)."
            />
          </div>

          <div
            v-else-if="sizingMode === 'PROPORTIONAL_TO_WHALE'"
            class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <label class="text-xs font-semibold text-slate-900 dark:text-white">
                Proportion de la mise de la baleine (%)
              </label>
              <div class="flex items-center gap-1.5">
                <input
                  v-model.number="whaleProportionPercent"
                  type="number"
                  min="0.1"
                  max="1000"
                  step="any"
                  class="w-24 bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-right font-mono font-semibold text-slate-900 dark:text-slate-100"
                />
                <span class="text-xs font-mono text-slate-400">%</span>
              </div>
            </div>
            <ParamHelpTip
              summary="Calcule un pourcentage du montant en USDC misé par la baleine, toujours borné par vos plafonds."
              example="À 5%, si la baleine mise $400 -> mise brute de $20. Si elle mise $50 -> $2.50."
            />
          </div>

          <div
            v-else
            class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block text-[11px] font-semibold text-slate-900 dark:text-white mb-1">
                  % Min (petite mise baleine)
                </label>
                <input
                  v-model.number="adaptiveMinDisplay"
                  type="number"
                  min="0.1"
                  max="100"
                  step="0.5"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-900 dark:text-white mb-1">
                  % Max (grosse conviction)
                </label>
                <input
                  v-model.number="adaptiveMaxDisplay"
                  type="number"
                  min="0.1"
                  max="100"
                  step="0.5"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-900 dark:text-white mb-1">
                  Seuil référence baleine ($)
                </label>
                <input
                  v-model.number="adaptiveThresholdUsdc"
                  type="number"
                  min="1"
                  step="10"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            </div>
            <ParamHelpTip
              summary="Interpole linéairement entre % Min et % Max selon la taille du trade de la baleine par rapport au seuil de référence."
            />
          </div>

          <!-- Paliers de taille baleine (sizeTiers) + Sizing Dynamique sur séries -->
          <div
            v-if="uiMode === 'EXPERT'"
            class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div class="flex items-center justify-between gap-2">
              <div>
                <div class="text-xs font-semibold text-slate-900 dark:text-white">
                  Paliers multiplicateurs selon mise baleine ({{ sizeTiers.length }}/10)
                </div>
                <p class="text-[10px] text-slate-500 dark:text-slate-400">
                  Applique un coefficient (ex: 0.5x sur petits trades, 1.5x sur grosses convictions) sans chevauchement.
                </p>
              </div>
              <button
                type="button"
                @click="addSizeTier"
                :disabled="sizeTiers.length >= 10"
                class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:border-blue-500 cursor-pointer disabled:opacity-40"
              >
                + Ajouter un palier
              </button>
            </div>

            <div v-if="sizeTiers.length > 0" class="space-y-2">
              <div
                v-for="(tier, idx) in sizeTiers"
                :key="idx"
                class="grid grid-cols-12 gap-2 items-center"
              >
                <div class="col-span-4">
                  <label class="block text-[10px] text-slate-500">Min ($)</label>
                  <input
                    v-model.number="tier.minUsdc"
                    type="number"
                    min="0"
                    step="10"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div class="col-span-4">
                  <label class="block text-[10px] text-slate-500">Max ($ · vide = ∞)</label>
                  <input
                    :value="tier.maxUsdc ?? ''"
                    @input="(e) => { const v = (e.target as HTMLInputElement).value.trim(); tier.maxUsdc = v === '' ? null : Number(v); }"
                    type="number"
                    min="1"
                    step="10"
                    placeholder="Illimité"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div class="col-span-3">
                  <label class="block text-[10px] text-slate-500">Coeff (x)</label>
                  <input
                    v-model.number="tier.multiplier"
                    type="number"
                    min="0.01"
                    max="10"
                    step="0.05"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div class="col-span-1 pt-4 flex justify-end">
                  <button
                    type="button"
                    @click="removeSizeTier(idx)"
                    class="text-slate-400 hover:text-rose-500 p-1 cursor-pointer"
                    title="Supprimer ce palier"
                  >
                    <AppIcon name="trash" :size="13" />
                  </button>
                </div>
              </div>
            </div>

            <div class="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div class="flex items-center justify-between gap-3">
                <div>
                  <div class="text-xs font-semibold text-slate-900 dark:text-white">
                    Sizing dynamique selon séries (Gains / Pertes consécutifs)
                  </div>
                  <p class="text-[10px] text-slate-500 dark:text-slate-400">
                    Réduit automatiquement les mises après une série de pertes et augmente modérément en série gagnante.
                  </p>
                </div>
                <AppToggle v-model="dynamicSizingEnabled" active-color="indigo" size="sm" />
              </div>

              <div v-if="dynamicSizingEnabled" class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Coeff min (0.1–1)</label>
                  <input
                    v-model.number="dynamicMinMultiplier"
                    type="number"
                    min="0.1"
                    max="1"
                    step="0.05"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Coeff max (1–5)</label>
                  <input
                    v-model.number="dynamicMaxMultiplier"
                    type="number"
                    min="1"
                    max="5"
                    step="0.05"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Réduc/perte (%)</label>
                  <input
                    v-model.number="lossReductionPercent"
                    type="number"
                    min="0"
                    max="50"
                    step="5"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Grâce pertes</label>
                  <input
                    v-model.number="lossGraceCount"
                    type="number"
                    min="0"
                    max="10"
                    step="1"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Bonus/gain (%)</label>
                  <input
                    v-model.number="winBoostPercent"
                    type="number"
                    min="0"
                    max="50"
                    step="5"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Grâce gains</label>
                  <input
                    v-model.number="winGraceCount"
                    type="number"
                    min="0"
                    max="10"
                    step="1"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Paliers bonus max</label>
                  <input
                    v-model.number="maxWinBoostSteps"
                    type="number"
                    min="0"
                    max="10"
                    step="1"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- Plancher d'ordre & Comportement sous le minimum -->
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div class="text-xs font-semibold text-slate-900 dark:text-white">
                  Plancher d'ordre minimum ($0 = désactivé)
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  Polymarket impose un minimum technique de $1.00 par ordre.
                </p>
              </div>
              <div class="relative w-28">
                <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 text-xs font-mono">$</span>
                <input
                  v-model.number="minTradeSize"
                  type="number"
                  min="0"
                  step="any"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg pl-6 pr-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div class="space-y-1.5">
              <span class="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Que faire si le calcul brut est inférieur à ce plancher (${{ formatFixedNumber(minTradeSize, 2, 0) }}) ?
              </span>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  @click="minTradeBehavior = 'CLAMP_TO_MIN'"
                  :class="[
                    'p-2.5 rounded-xl border text-left text-[11px] transition cursor-pointer',
                    minTradeBehavior === 'CLAMP_TO_MIN'
                      ? 'bg-blue-500/10 border-blue-500 text-blue-800 dark:text-blue-200'
                      : 'bg-white dark:bg-[#121721] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400',
                  ]"
                >
                  <div class="font-bold">Forcer au minimum</div>
                  <div class="text-[10px] opacity-85 mt-0.5">
                    Remonte la mise à ${{ formatFixedNumber(minTradeSize, 2, 0) }} (si le cash suffit).
                  </div>
                </button>
                <button
                  type="button"
                  @click="minTradeBehavior = 'SKIP'"
                  :class="[
                    'p-2.5 rounded-xl border text-left text-[11px] transition cursor-pointer',
                    minTradeBehavior === 'SKIP'
                      ? 'bg-blue-500/10 border-blue-500 text-blue-800 dark:text-blue-200'
                      : 'bg-white dark:bg-[#121721] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400',
                  ]"
                >
                  <div class="font-bold">Ignorer le trade</div>
                  <div class="text-[10px] opacity-85 mt-0.5">
                    Ne copie pas le trade s'il reste sous ${{ formatFixedNumber(minTradeSize, 2, 0) }}.
                  </div>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- CARTE 2 : Budget & Protection des Gains -->
        <section
          class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4"
        >
          <div class="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <AppIcon name="shield" :size="16" class="text-emerald-500" />
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">
              2. Capital Confié & Protection des Gains
            </h3>
          </div>

          <div class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3">
            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-xs font-semibold text-slate-900 dark:text-white">
                  Limiter le capital de base confié au bot
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {{
                    useAllocatedCap
                      ? "Plafonne l'enveloppe de départ utilisée par le bot (hors part réinvestie des gains)."
                      : "Le bot peut utiliser tout le capital initial + la part réinvestie des gains."
                  }}
                </p>
              </div>
              <AppToggle
                :model-value="useAllocatedCap"
                active-color="blue"
                size="sm"
                @update:model-value="handleBudgetModeChange"
              />
            </div>

            <div v-if="useAllocatedCap" class="pt-1 space-y-2">
              <div class="flex items-center gap-3">
                <div class="relative max-w-[200px] flex-1">
                  <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-sm font-mono">$</span>
                  <input
                    v-model.number="maxAllocatedCapital"
                    type="number"
                    min="1"
                    step="any"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg pl-7 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 font-mono font-semibold"
                  />
                </div>
                <span class="text-[11px] text-slate-500 dark:text-slate-400">
                  USDC de base max
                </span>
              </div>

              <div
                v-if="previewBudget.isAllocatedCapExceedingInitial"
                class="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-[11px] flex items-start gap-2"
              >
                <AppIcon name="alert-triangle" :size="14" class="shrink-0 mt-0.5" />
                <span>
                  Ce plafond ({{ formatCurrency(effectiveAllocatedCapital) }}) dépasse le capital virtuel initial ({{ formatCurrency(initialCapitalUsdc) }}). La base est automatiquement bornée à <strong>{{ formatCurrency(initialCapitalUsdc) }}</strong> pour ne jamais puiser dans les gains protégés.
                </span>
              </div>
            </div>
          </div>

          <div class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-slate-900 dark:text-white">
                Part des gains réinvestie automatiquement
              </span>
              <div class="flex items-center gap-2">
                <input
                  v-if="uiMode === 'EXPERT'"
                  v-model.number="profitReinvestmentPercent"
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  class="w-16 bg-slate-50 dark:bg-[#0B0E14] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-right font-mono font-semibold"
                />
                <AppBadge variant="success" size="sm">
                  {{ toFiniteNumberOr(profitReinvestmentPercent, 0) }}% réinvesti · {{ 100 - toFiniteNumberOr(profitReinvestmentPercent, 0) }}% protégé
                </AppBadge>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                @click="setReinvestmentPreset(0)"
                :class="[
                  'p-3 rounded-xl border text-left transition cursor-pointer space-y-1',
                  profitReinvestmentPercent === 0
                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-500/30'
                    : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300',
                ]"
              >
                <div class="flex items-center justify-between">
                  <span class="text-xs font-bold">Sécurité Max</span>
                  <AppBadge variant="success" size="xs">0%</AppBadge>
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  100% de vos gains restent intouchables.
                </p>
              </button>

              <button
                type="button"
                @click="setReinvestmentPreset(50)"
                :class="[
                  'p-3 rounded-xl border text-left transition cursor-pointer space-y-1',
                  profitReinvestmentPercent === 50
                    ? 'bg-blue-500/10 border-blue-500 text-blue-700 dark:text-blue-400 ring-1 ring-blue-500/30'
                    : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300',
                ]"
              >
                <div class="flex items-center justify-between">
                  <span class="text-xs font-bold">Équilibré</span>
                  <AppBadge variant="info" size="xs">50%</AppBadge>
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  Moitié mise à l'abri, moitié réinvestie.
                </p>
              </button>

              <button
                type="button"
                @click="setReinvestmentPreset(100)"
                :class="[
                  'p-3 rounded-xl border text-left transition cursor-pointer space-y-1',
                  profitReinvestmentPercent === 100
                    ? 'bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-400 ring-1 ring-indigo-500/30'
                    : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300',
                ]"
              >
                <div class="flex items-center justify-between">
                  <span class="text-xs font-bold">Intérêts Composés</span>
                  <AppBadge variant="indigo" size="xs">100%</AppBadge>
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  Tout est réinjecté pour grossir plus vite.
                </p>
              </button>
            </div>

            <input
              v-model.number="profitReinvestmentPercent"
              type="range"
              min="0"
              max="100"
              step="5"
              class="w-full accent-emerald-500 cursor-pointer"
            />
            <ParamHelpTip
              summary="La part protégée est verrouillée sur votre plus haut niveau de gains réalisés : même si un autre trade perd ensuite, le bot ne touche jamais à cet argent mis de côté."
              example="À 50%, après +$100 de gains, $50 sont bloqués en coffre fort et $50 augmentent le budget du bot."
            />
          </div>
        </section>

        <!-- CARTE 3 : Plafonds d'Exposition & Garde-fous -->
        <section
          class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4"
        >
          <div class="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <AppIcon name="briefcase" :size="16" class="text-indigo-500" />
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">
              3. Plafonds d'Exposition & Garde-fous
            </h3>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label class="block text-xs font-semibold text-slate-900 dark:text-white">
                Max par ordre ($)
              </label>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Plafond absolu d'un seul achat.
              </p>
              <div class="relative">
                <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-mono">$</span>
                <input
                  v-model.number="maxCap"
                  type="number"
                  min="1"
                  step="any"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg pl-7 pr-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
            </div>

            <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label class="block text-xs font-semibold text-slate-900 dark:text-white">
                Max par marché ($0 = illimité)
              </label>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Évite de trop miser sur 1 seule question.
              </p>
              <div class="relative">
                <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-mono">$</span>
                <input
                  v-model.number="maxExposureMarket"
                  type="number"
                  min="0"
                  step="any"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg pl-7 pr-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
            </div>

            <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label class="block text-xs font-semibold text-slate-900 dark:text-white">
                Max par baleine ($0 = illimité)
              </label>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Budget cumulé max par trader suivi.
              </p>
              <div class="relative">
                <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-mono">$</span>
                <input
                  v-model.number="maxExposureWhale"
                  type="number"
                  min="0"
                  step="any"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg pl-7 pr-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
            </div>
          </div>

          <div
            v-if="uiMode === 'EXPERT'"
            class="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 border-t border-slate-100 dark:border-slate-800"
          >
            <div class="p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-1">
              <label class="block text-xs font-semibold text-slate-900 dark:text-white">
                Réserve cash min ($0+)
              </label>
              <p class="text-[10px] text-slate-500 dark:text-slate-400">
                Coupe les achats quand le cash atteint ce seuil.
              </p>
              <div class="relative">
                <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 text-xs font-mono">$</span>
                <input
                  v-model.number="minCashReserve"
                  type="number"
                  min="0"
                  step="any"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg pl-6 pr-2 py-1.5 text-xs font-mono"
                />
              </div>
            </div>

            <div class="p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-1">
              <label class="block text-xs font-semibold text-slate-900 dark:text-white">
                Max positions ouvertes (0 = illimité)
              </label>
              <p class="text-[10px] text-slate-500 dark:text-slate-400">
                Bloque de nouveaux marchés au-delà de N ouverts.
              </p>
              <input
                v-model.number="maxOpenPositions"
                type="number"
                min="0"
                step="1"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
              />
            </div>

            <div class="p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-1">
              <label class="block text-xs font-semibold text-slate-900 dark:text-white">
                Perte max / jour UTC ($0 = off)
              </label>
              <p class="text-[10px] text-slate-500 dark:text-slate-400">
                Stoppe les achats si les pertes du jour atteignent $.
              </p>
              <div class="relative">
                <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 text-xs font-mono">$</span>
                <input
                  v-model.number="maxDailyLossUsdc"
                  type="number"
                  min="0"
                  step="any"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg pl-6 pr-2 py-1.5 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <div
            v-if="uiMode === 'EXPERT'"
            class="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
          >
            <div>
              <div class="text-xs font-semibold text-slate-900 dark:text-white">
                Autoriser le renforcement sur un marché déjà ouvert (DCA)
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Si désactivé, le bot n'achète qu'une seule fois par marché tant que la position est ouverte.
              </p>
            </div>
            <AppToggle v-model="allowMarketAccumulation" active-color="blue" size="sm" />
          </div>
        </section>

        <!-- CARTE 4 : Filtres de Marché, Rythme & Sorties -->
        <section
          class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4"
        >
          <div class="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <AppIcon name="filter" :size="16" class="text-amber-500" />
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">
              4. Filtres de Marché, Rythme & Sorties
            </h3>
          </div>

          <!-- Fourchette de prix / probabilité libre 0.01 - 0.99 -->
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-slate-900 dark:text-white">
                Fourchette de prix acceptée (probabilité implicite)
              </span>
              <AppBadge variant="neutral" size="xs">
                {{ Math.round(toFiniteNumberOr(minPrice, 0) * 100) }}% – {{ Math.round(toFiniteNumberOr(maxPrice, 0) * 100) }}%
              </AppBadge>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Cote minimum ($0.01 – $0.98) · {{ Math.round(toFiniteNumberOr(minPrice, 0) * 100) }}% de chance
                </label>
                <input
                  v-model.number="minPrice"
                  type="number"
                  min="0.01"
                  max="0.98"
                  step="0.01"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Cote maximum ($0.02 – $0.99) · {{ Math.round(toFiniteNumberOr(maxPrice, 0) * 100) }}% de chance
                </label>
                <input
                  v-model.number="maxPrice"
                  type="number"
                  min="0.02"
                  max="0.99"
                  step="0.01"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono"
                />
              </div>
            </div>
            <ParamHelpTip
              summary="Sur Polymarket, $0.25 signifie 25% de probabilité (gain ×4 si victoire), et $0.90 signifie 90%. Vous pouvez librement cibler uniquement les favoris (ex: $0.60–$0.95) ou les outsiders (ex: $0.05–$0.40)."
            />
          </div>

          <!-- Slippage -->
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <label class="text-xs font-semibold text-slate-900 dark:text-white">
                Écart de prix maximum toléré (Slippage)
              </label>
              <div class="flex items-center gap-1.5">
                <input
                  v-model.number="maxSlippage"
                  type="number"
                  min="0.1"
                  max="25"
                  step="any"
                  class="w-16 bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-right font-mono font-semibold"
                />
                <span class="text-xs font-mono text-slate-400">%</span>
              </div>
            </div>
            <input
              v-model.number="maxSlippage"
              type="range"
              min="0.5"
              max="10"
              step="0.5"
              class="w-full accent-amber-500 cursor-pointer"
            />
            <ParamHelpTip
              summary="Ignore l'ordre si le meilleur prix disponible dans le carnet a déjà monté de plus de X% depuis l'achat de la baleine."
              example="Baleine achète à $0.50, slippage max 2% -> le bot refuse d'acheter au-dessus de $0.51."
            />

            <div
              v-if="uiMode === 'EXPERT'"
              class="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3"
            >
              <div>
                <div class="text-[11px] font-semibold text-slate-900 dark:text-white">
                  Rejeter si le prix du carnet CLOB est indisponible
                </div>
                <p class="text-[10px] text-slate-500 dark:text-slate-400">
                  Mode strict : par défaut le bot accepte avec le prix signalé par la baleine.
                </p>
              </div>
              <AppToggle v-model="rejectWhenOrderbookUnavailable" active-color="amber" size="sm" />
            </div>
          </div>

          <!-- Rythme & Filtre Baleine (Expert) -->
          <div
            v-if="uiMode === 'EXPERT'"
            class="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
          >
            <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-2">
              <label class="block text-xs font-semibold text-slate-900 dark:text-white">
                Délai anti-rafale sur un même marché (secondes)
              </label>
              <input
                v-model.number="buyCooldownSeconds"
                type="number"
                min="0"
                max="86400"
                step="5"
                class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono"
              />
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="sec in [0, 15, 60, 300]"
                  :key="sec"
                  type="button"
                  @click="buyCooldownSeconds = sec"
                  class="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-mono cursor-pointer hover:border-blue-500"
                >
                  {{ sec === 0 ? "0s (Off)" : `${sec}s` }}
                </button>
              </div>
            </div>

            <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-2">
              <label class="block text-xs font-semibold text-slate-900 dark:text-white">
                Mise min de la baleine à copier ($0 = tout)
              </label>
              <p class="text-[10px] text-slate-500 dark:text-slate-400">
                Évite de répliquer ses petits ordres de test (ex: $2).
              </p>
              <div class="relative">
                <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 text-xs font-mono">$</span>
                <input
                  v-model.number="minWhaleTradeUsdc"
                  type="number"
                  min="0"
                  step="any"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg pl-6 pr-2 py-1.5 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <!-- Stratégie de Sortie SELL & Auto-Redeem -->
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3">
            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-xs font-semibold text-slate-900 dark:text-white">
                  Répliquer les ventes des baleines (SELL)
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  Permet de sortir avant la fin du marché si la baleine vend (sauf surcharge par cible).
                </p>
              </div>
              <AppToggle v-model="copySellOrders" active-color="emerald" size="sm" />
            </div>

            <div v-if="copySellOrders && uiMode === 'EXPERT'" class="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <label class="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Quantité vendue quand la baleine sort :
              </label>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  @click="sellExitStrategy = 'FULL_EXIT'"
                  :class="[
                    'p-2 rounded-lg border text-left text-[11px] cursor-pointer',
                    sellExitStrategy === 'FULL_EXIT'
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : 'bg-white dark:bg-[#121721] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400',
                  ]"
                >
                  Tout liquider (100%)
                </button>
                <button
                  type="button"
                  @click="sellExitStrategy = 'FIXED_PERCENT'"
                  :class="[
                    'p-2 rounded-lg border text-left text-[11px] cursor-pointer',
                    sellExitStrategy === 'FIXED_PERCENT'
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : 'bg-white dark:bg-[#121721] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400',
                  ]"
                >
                  Pourcentage fixe (%)
                </button>
                <button
                  type="button"
                  @click="sellExitStrategy = 'PROPORTIONAL'"
                  :class="[
                    'p-2 rounded-lg border text-left text-[11px] cursor-pointer',
                    sellExitStrategy === 'PROPORTIONAL'
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : 'bg-white dark:bg-[#121721] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400',
                  ]"
                >
                  Ratio parts baleine
                </button>
              </div>

              <div v-if="sellExitStrategy === 'FIXED_PERCENT'" class="flex items-center gap-3 pt-1">
                <input
                  v-model.number="sellExitPercent"
                  type="range"
                  min="10"
                  max="100"
                  step="5"
                  class="flex-1 accent-emerald-500 cursor-pointer"
                />
                <span class="text-xs font-mono font-semibold w-12 text-right">{{ sellExitPercent }}%</span>
              </div>
            </div>

            <div class="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div class="text-xs font-semibold text-slate-900 dark:text-white">
                  Réclamation automatique des gains (Auto-Redeem)
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  Récupère automatiquement les USDC dès qu'un marché gagnant est résolu.
                </p>
              </div>
              <AppToggle v-model="autoRedeemEnabled" active-color="emerald" size="sm" />
            </div>

            <div class="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div class="text-xs font-semibold text-slate-900 dark:text-white">
                  Pause asymétrique (autoriser les sorties même en pause)
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  Si activé, les ventes baleine, TP/SL/Trailing et Auto-Resolve continuent lorsque le bot est en pause (seuls les achats sont bloqués).
                </p>
              </div>
              <AppToggle v-model="allowExitsWhilePaused" active-color="blue" size="sm" />
            </div>
          </div>

          <!-- Gardes Carnet CLOB, Horizon & Fraîcheur (#3) -->
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3">
            <div class="text-xs font-bold text-slate-900 dark:text-white">
              Gardes Carnet CLOB, Fraîcheur & Horizon (Exécution)
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Âge max du signal (s · 0 = off)
                </label>
                <input
                  v-model.number="maxSignalAgeSeconds"
                  type="number"
                  min="0"
                  max="3600"
                  step="5"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Spread max (points · 0 = off)
                </label>
                <input
                  v-model.number="maxSpreadPoints"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Liquidité min carnet (% · 0 = off)
                </label>
                <input
                  v-model.number="minOrderbookLiquidityPercent"
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Slippage favorable max (% · 0 = off)
                </label>
                <input
                  v-model.number="maxNegativeSlippagePercent"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Horizon max résolution (j · 0 = off)
                </label>
                <input
                  v-model.number="maxResolutionDays"
                  type="number"
                  min="0"
                  max="3650"
                  step="1"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Libération expo expirée (min · 0 = off)
                </label>
                <input
                  v-model.number="expiredPositionReleaseMinutes"
                  type="number"
                  min="0"
                  max="10080"
                  step="10"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <!-- Exécution Maker GTC, Auto-Resolve Hybride & Protections TP/SL/Trailing (#7 & #8) -->
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3">
            <div class="text-xs font-bold text-slate-900 dark:text-white">
              Exécution CLOB (FAK / FOK / Maker GTC), Auto-Resolve & Sorties TP / SL / Trailing
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Type d'exécution BUY par défaut
                </label>
                <select
                  v-model="orderExecutionType"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <option value="FAK">FAK (Taker immédiat avec remplissage partiel)</option>
                  <option value="FOK">FOK (Taker tout ou rien immédiat)</option>
                  <option value="GTC">GTC (Maker passif au carnet)</option>
                </select>
              </div>
              <div class="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800">
                <div>
                  <div class="text-[11px] font-semibold text-slate-900 dark:text-white">
                    Sortie CLOB Hybride (Auto-Resolve)
                  </div>
                  <p class="text-[10px] text-slate-500 dark:text-slate-400">
                    Vend sur CLOB dès que le bid atteint le seuil sans attendre le redeem.
                  </p>
                </div>
                <AppToggle v-model="hybridClobSellEnabled" active-color="emerald" size="sm" />
              </div>
            </div>

            <div v-if="hybridClobSellEnabled || orderExecutionType === 'GTC'" class="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div v-if="hybridClobSellEnabled">
                <label class="block text-[10px] text-slate-500 mb-0.5">Seuil hybride ($0.90–0.999)</label>
                <input
                  v-model.number="hybridClobSellMinPrice"
                  type="number"
                  min="0.9"
                  max="0.999"
                  step="0.005"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                />
              </div>
              <div v-if="orderExecutionType === 'GTC'" class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121721] border border-slate-200 dark:border-slate-800">
                <span class="text-[10px] font-semibold">Post-Only</span>
                <AppToggle v-model="makerPostOnly" active-color="blue" size="sm" />
              </div>
              <div v-if="orderExecutionType === 'GTC'">
                <label class="block text-[10px] text-slate-500 mb-0.5">Offset ticks (-10 à +10)</label>
                <input
                  v-model.number="makerPriceOffsetTicks"
                  type="number"
                  min="-10"
                  max="10"
                  step="1"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                />
              </div>
              <div v-if="orderExecutionType === 'GTC'">
                <label class="block text-[10px] text-slate-500 mb-0.5">Timeout GTC (s)</label>
                <input
                  v-model.number="makerRestTimeoutSeconds"
                  type="number"
                  min="0"
                  max="3600"
                  step="5"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                />
              </div>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <div>
                <label class="block text-[10px] text-slate-500 mb-0.5">Take Profit (% · 0 = off)</label>
                <input
                  v-model.number="takeProfitPercent"
                  type="number"
                  min="0"
                  max="1000"
                  step="5"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[10px] text-slate-500 mb-0.5">Stop Loss (% · 0 = off)</label>
                <input
                  v-model.number="stopLossPercent"
                  type="number"
                  min="0"
                  max="99"
                  step="5"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[10px] text-slate-500 mb-0.5">Trailing Stop (% · 0 = off)</label>
                <input
                  v-model.number="trailingStopPercent"
                  type="number"
                  min="0"
                  max="99"
                  step="2"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[10px] text-slate-500 mb-0.5">Durée max (h · 0 = off)</label>
                <input
                  v-model.number="maxHoldHours"
                  type="number"
                  min="0"
                  max="8760"
                  step="6"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <!-- Circuit Breaker & Scoring Automatique des Baleines (#4 & #5) -->
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-3">
            <div class="text-xs font-bold text-slate-900 dark:text-white">
              Circuit Breaker Technique & Scoring Automatique des Baleines
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Seuil d'échecs techniques consécutifs (0 = désactivé)
                </label>
                <input
                  v-model.number="maxConsecutiveTargetFailures"
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label class="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Cooldown circuit breaker (minutes · 1–10080)
                </label>
                <input
                  v-model.number="targetFailureCooldownMinutes"
                  type="number"
                  min="1"
                  max="10080"
                  step="5"
                  class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            </div>

            <div class="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div class="text-xs font-semibold text-slate-900 dark:text-white">
                    Activer le Scoring des Baleines
                  </div>
                  <p class="text-[10px] text-slate-500 dark:text-slate-400">
                    Calcule le score 0–100 (WR, Profit Factor, Drawdown, Régularité).
                  </p>
                </div>
                <AppToggle v-model="whaleScoringEnabled" active-color="indigo" size="sm" />
              </div>

              <div v-if="whaleScoringEnabled" class="flex items-center justify-between gap-3">
                <div>
                  <div class="text-[11px] font-semibold text-slate-900 dark:text-white">
                    Auto-désactiver les baleines sous le seuil
                  </div>
                  <p class="text-[10px] text-slate-500 dark:text-slate-400">
                    Les cibles marquées « Protégée » ne sont jamais désactivées automatiquement.
                  </p>
                </div>
                <AppToggle v-model="autoDisableUnderperforming" active-color="rose" size="sm" />
              </div>

              <div v-if="whaleScoringEnabled && uiMode === 'EXPERT'" class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Trades min</label>
                  <input
                    v-model.number="scoringMinTrades"
                    type="number"
                    min="1"
                    max="1000"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Fenêtre (jours)</label>
                  <input
                    v-model.number="scoringLookbackDays"
                    type="number"
                    min="1"
                    max="365"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Intervalle (min)</label>
                  <input
                    v-model.number="scoringIntervalMinutes"
                    type="number"
                    min="5"
                    max="1440"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Win-Rate min (%)</label>
                  <input
                    v-model.number="scoringMinWinRatePercent"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Profit Factor min</label>
                  <input
                    v-model.number="scoringMinProfitFactor"
                    type="number"
                    min="0"
                    max="20"
                    step="0.1"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Drawdown max (%)</label>
                  <input
                    v-model.number="scoringMaxDrawdownPercent"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-500 mb-0.5">Régularité min (%)</label>
                  <input
                    v-model.number="scoringMinConsistencyPercent"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    class="w-full bg-white dark:bg-[#121721] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
        </fieldset>
        </form>

        <!-- Encart Pédagogique : Ordre de priorité des règles -->
        <section
          class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 shadow-xs"
        >
          <button
            type="button"
            @click="configStore.togglePriorityOrder()"
            class="w-full flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
          >
            <span class="inline-flex items-center gap-2">
              <AppIcon name="info" :size="15" class="text-blue-500" />
              <span>Dans quel ordre le bot applique-t-il ces règles ?</span>
            </span>
            <AppIcon :name="showPriorityOrder ? 'arrow-up' : 'arrow-down'" :size="14" class="text-slate-400" />
          </button>

          <ol
            v-if="showPriorityOrder"
            class="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 list-decimal list-inside"
          >
            <li><strong>État & Garde-fous globaux</strong> : bot actif, perte max du jour non atteinte, nombre max de positions non atteint, DCA autorisé.</li>
            <li><strong>Filtres Signal Baleine</strong> : mise baleine ≥ minimum, délai anti-rafale écoulé, cote comprise entre Min et Max.</li>
            <li><strong>Budget Bot</strong> : cash utilisable (hors gains protégés) strictement supérieur à la réserve cash minimum.</li>
            <li><strong>Calcul Brut & Plancher</strong> : calcule la mise (% cash, fixe $, ou % baleine × poids), puis force au minimum ou ignore selon votre choix.</li>
            <li><strong>Plafonds Stricts</strong> : retient le plus petit entre le plafond de la baleine, le max par ordre, la capacité restante marché, la capacité restante baleine et le cash disponible (minimum $1 Polymarket).</li>
            <li><strong>Carnet d'Ordres CLOB</strong> : vérifie que le slippage en direct ne dépasse pas votre tolérance.</li>
          </ol>
        </section>
      </div>

      <!-- COLONNE DROITE STICKY : Simulateur + Sauvegarde -->
      <aside class="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
        <TradeOrderSimulator
          :draft-config="draftConfig"
          :budget-breakdown="previewBudget"
          :available-cash-usdc="availableCashUsdc"
          :realized-pnl-usdc="realizedPnlUsdc"
          :peak-realized-pnl-usdc="peakRealizedPnlUsdc"
          :open-positions-count="positionsStore.positions.length"
        />

        <div
          class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-4 shadow-xs space-y-3"
        >
          <div
            v-if="saveError"
            class="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-1.5"
          >
            <AppIcon name="alert-triangle" :size="14" />
            <span>{{ saveError }}</span>
          </div>

          <div
            v-if="saveSuccess"
            class="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-1.5"
          >
            <AppIcon name="check-circle" :size="14" />
            <span>Paramètres enregistrés et diffusés au bot.</span>
          </div>

          <div class="flex flex-col gap-2">
            <ActionLockWrapper
              :locked="!canOperate"
              :inline="false"
              action-label="sauvegarder les paramètres de risque"
              badge-position="corner"
            >
              <button
                type="submit"
                form="risk-settings-form"
                :disabled="!canOperate || isSaving || !hasUnsavedChanges || hasBlockingErrors"
                class="w-full px-4 py-2.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition disabled:opacity-40 disabled:cursor-not-allowed shadow-sm cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <AppIcon v-if="!canOperate" name="lock" :size="14" />
                <AppIcon v-else-if="isSaving" name="refresh-cw" :size="14" class="animate-spin" />
                <AppIcon v-else name="check" :size="14" />
                <span>{{ isSaving ? "Sauvegarde..." : "Sauvegarder les paramètres" }}</span>
              </button>
            </ActionLockWrapper>

            <ActionLockWrapper
              v-if="hasUnsavedChanges"
              :locked="!canOperate"
              :inline="false"
              action-label="annuler les modifications"
              badge-position="none"
            >
              <button
                type="button"
                @click="syncFormFromStore"
                :disabled="!canOperate"
                class="w-full px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <AppIcon name="rotate-ccw" :size="13" />
                <span>Annuler les modifications</span>
              </button>
            </ActionLockWrapper>
          </div>
        </div>
      </aside>
    </div>

    <WalletAdjustmentModal
      v-if="isWalletModalOpen"
      :initial-action="walletModalAction"
      @close="isWalletModalOpen = false"
    />

    <AppConfirmModal
      :open="showLiveConfirmModal"
      title="Passer le bot en Mode Live (BDD) ?"
      subtitle="Action critique — Capital réel engagé"
      message="Vous êtes sur le point de désactiver la simulation et de basculer le moteur en exécution réelle (Live CLOB) sur Polymarket."
      details="Assurez-vous que votre clé Polymarket, vos approbations USDC, vos plafonds par ordre et votre réserve de cash minimale sont correctement configurés."
      confirm-label="Activer le Mode Live"
      tone="danger"
      :loading="isTogglingDryRun"
      @confirm="confirmSwitchToLive"
      @cancel="showLiveConfirmModal = false"
    />
  </div>
</template>
