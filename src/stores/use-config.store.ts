import {
    DEFAULT_RISK_CONFIG,
    type RiskConfig,
    type UpdateRiskConfigInput,
} from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { ref } from "vue";
import { api } from "../api/http-client.ts";
import {
    readStoredBoolean,
    readStoredEnum,
    readStoredJson,
    usePersistedRef,
} from "../utils/filter-storage.ts";

export type RiskUiMode = "SIMPLE" | "EXPERT";

export interface RiskSimulatorState {
    selectedTargetId: string;
    whaleAmount: number;
    marketPrice: number;
    currentMarketExposure: number;
    currentTargetExposure: number;
    showAdvancedContext: boolean;
}

const RISK_UI_MODES: readonly RiskUiMode[] = ["SIMPLE", "EXPERT"];
const STORAGE_KEY_UI_MODE = "pm_risk_ui_mode";
const STORAGE_KEY_SHOW_PRIORITY_ORDER = "pm_risk_show_priority_order";
const STORAGE_KEY_SIMULATOR_STATE = "pm_risk_simulator_state";

function createDefaultSimulatorState(): RiskSimulatorState {
    return {
        selectedTargetId: "GENERIC",
        whaleAmount: 250,
        marketPrice: 0.45,
        currentMarketExposure: 0,
        currentTargetExposure: 0,
        showAdvancedContext: false,
    };
}

function readFiniteNumber(raw: unknown, fallback: number, min: number, max?: number): number {
    if (typeof raw !== "number" || !Number.isFinite(raw) || raw < min) return fallback;
    if (max !== undefined && raw > max) return max;
    return raw;
}

function sanitizeSimulatorState(raw: unknown): RiskSimulatorState | null {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    const defaults = createDefaultSimulatorState();
    return {
        selectedTargetId:
            typeof obj.selectedTargetId === "string" && obj.selectedTargetId.trim().length > 0
                ? obj.selectedTargetId.trim()
                : defaults.selectedTargetId,
        whaleAmount: readFiniteNumber(obj.whaleAmount, defaults.whaleAmount, 0.1),
        marketPrice: readFiniteNumber(obj.marketPrice, defaults.marketPrice, 0.01, 0.99),
        currentMarketExposure: readFiniteNumber(
            obj.currentMarketExposure,
            defaults.currentMarketExposure,
            0
        ),
        currentTargetExposure: readFiniteNumber(
            obj.currentTargetExposure,
            defaults.currentTargetExposure,
            0
        ),
        showAdvancedContext:
            typeof obj.showAdvancedContext === "boolean"
                ? obj.showAdvancedContext
                : defaults.showAdvancedContext,
    };
}

export const useConfigStore = defineStore("config", () => {
    const config = ref<RiskConfig>({ ...DEFAULT_RISK_CONFIG });

    const isLoading = ref(false);

    // Préférences d'affichage & état du simulateur dans l'onglet Protocole & Risque
    const uiMode = usePersistedRef<RiskUiMode>(
        STORAGE_KEY_UI_MODE,
        readStoredEnum(STORAGE_KEY_UI_MODE, RISK_UI_MODES, "SIMPLE")
    );
    const showPriorityOrder = usePersistedRef<boolean>(
        STORAGE_KEY_SHOW_PRIORITY_ORDER,
        readStoredBoolean(STORAGE_KEY_SHOW_PRIORITY_ORDER, false)
    );
    const simulatorState = usePersistedRef<RiskSimulatorState>(
        STORAGE_KEY_SIMULATOR_STATE,
        readStoredJson(
            STORAGE_KEY_SIMULATOR_STATE,
            sanitizeSimulatorState,
            createDefaultSimulatorState()
        ),
        JSON.stringify,
        true
    );

    function setUiMode(mode: RiskUiMode): void {
        uiMode.value = mode;
    }

    function togglePriorityOrder(): void {
        showPriorityOrder.value = !showPriorityOrder.value;
    }

    function resetSimulatorState(): void {
        simulatorState.value = createDefaultSimulatorState();
    }

    async function fetchConfig(): Promise<void> {
        isLoading.value = true;
        try {
            config.value = await api.getConfig();
        } catch (err: unknown) {
            console.warn("[ConfigStore] Erreur chargement config:", err);
        } finally {
            isLoading.value = false;
        }
    }

    async function updateConfig(dto: UpdateRiskConfigInput): Promise<void> {
        const updated = await api.updateConfig(dto);
        config.value = updated;
    }

    async function depositFunds(
        amount: number
    ): Promise<{ success: boolean; simulatedBalanceUsdc: number; availableCashUsdc: number }> {
        const res = await api.depositVirtualWallet(amount);
        if (config.value) {
            config.value.simulatedBalanceUsdc = res.simulatedBalanceUsdc;
        }
        return res;
    }

    async function withdrawFunds(
        amount: number
    ): Promise<{ success: boolean; simulatedBalanceUsdc: number; availableCashUsdc: number }> {
        const res = await api.withdrawVirtualWallet(amount);
        if (config.value) {
            config.value.simulatedBalanceUsdc = res.simulatedBalanceUsdc;
        }
        return res;
    }

    function handleConfigUpdated(updated: RiskConfig): void {
        config.value = updated;
    }

    return {
        config,
        isLoading,
        uiMode,
        showPriorityOrder,
        simulatorState,
        setUiMode,
        togglePriorityOrder,
        resetSimulatorState,
        fetchConfig,
        updateConfig,
        depositFunds,
        withdrawFunds,
        handleConfigUpdated,
    };
});
