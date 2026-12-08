<script setup lang="ts">
import { computed } from "vue";
import type {
    SecretFieldStatus,
    SecretInputState,
    SecretSystemConfigKey,
} from "../stores/use-system-config.store.ts";
import AppBadge from "./ui/AppBadge.vue";
import AppIcon from "./ui/AppIcon.vue";

const props = defineProps<{
    fieldKey: SecretSystemConfigKey;
    label: string;
    hint: string;
    emptyPlaceholder: string;
    status: SecretFieldStatus;
    modelValue: SecretInputState;
    revealed: boolean;
    disabled?: boolean;
    error?: string;
}>();

const emit = defineEmits<{
    (e: "update:value", nextValue: string): void;
    (e: "toggle-reveal"): void;
    (e: "toggle-clear"): void;
}>();

const resolvedPlaceholder = computed(() => {
    if (props.modelValue.clear) {
        return "Sera effacé à l'enregistrement";
    }
    return props.status.configured
        ? "Laisser vide pour conserver la valeur actuelle"
        : props.emptyPlaceholder;
});

function handleInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    if (!input) return;
    emit("update:value", input.value);
}
</script>

<template>
  <div
    class="p-3.5 rounded-xl bg-slate-50/70 dark:bg-[#0B0E14] border border-slate-200/80 dark:border-slate-800 space-y-2"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <label
        :for="`syscfg-${fieldKey}`"
        class="text-xs font-bold text-slate-800 dark:text-slate-200"
      >
        {{ label }}
      </label>

      <div class="flex items-center gap-1.5 flex-wrap">
        <AppBadge :variant="status.configured ? 'success' : 'neutral'" size="xs">
          {{ status.configured ? "Configuré" : "Non configuré" }}
        </AppBadge>
        <span
          v-if="status.configured && status.maskedValue"
          class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
        >
          {{ status.maskedValue }}
        </span>
      </div>
    </div>

    <div class="flex items-center gap-1.5">
      <div class="relative flex-1 min-w-0">
        <input
          :id="`syscfg-${fieldKey}`"
          :value="modelValue.value"
          :type="revealed ? 'text' : 'password'"
          autocomplete="off"
          spellcheck="false"
          :disabled="modelValue.clear || disabled"
          :placeholder="resolvedPlaceholder"
          @input="handleInput"
          class="w-full pl-3 pr-9 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121721] text-slate-900 dark:text-white placeholder:text-slate-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
        />
        <button
          type="button"
          :disabled="modelValue.clear"
          @click="emit('toggle-reveal')"
          aria-label="Afficher ou masquer la saisie"
          class="absolute inset-y-0 right-0 px-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer disabled:opacity-40"
        >
          <AppIcon :name="revealed ? 'eye-off' : 'eye'" :size="14" />
        </button>
      </div>

      <button
        v-if="status.configured || modelValue.clear"
        type="button"
        @click="emit('toggle-clear')"
        :class="[
          'px-2.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer shrink-0',
          modelValue.clear
            ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
            : 'border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400',
        ]"
      >
        {{ modelValue.clear ? "Annuler" : "Effacer" }}
      </button>
    </div>

    <p v-if="modelValue.clear" class="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
      Ce secret sera supprimé (null) lors de l'enregistrement.
    </p>
    <p v-else-if="error" class="text-[11px] text-rose-600 dark:text-rose-400">
      {{ error }}
    </p>
    <p v-else class="text-[11px] text-slate-500 dark:text-slate-400">
      {{ hint }}
    </p>
  </div>
</template>
