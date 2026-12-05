<script setup lang="ts">
import { computed } from "vue";
import { type MarketChoiceInput, resolveMarketChoice } from "../../utils/market-choice.ts";
import AppBadge from "./AppBadge.vue";

const props = withDefaults(
    defineProps<{
        item: MarketChoiceInput;
        size?: "xs" | "sm";
        rounded?: "md" | "full";
        maxWidthClass?: string;
    }>(),
    {
        size: "xs",
        rounded: "md",
        maxWidthClass: "max-w-[190px]",
    }
);

const resolved = computed(() => resolveMarketChoice(props.item));
</script>

<template>
  <span class="inline-flex items-center gap-1 min-w-0 max-w-full" :title="resolved.tooltip">
    <span
      v-if="resolved.optionLabel"
      :class="[
        'inline-flex items-center border font-semibold leading-none select-none shrink-0',
        rounded === 'full' ? 'rounded-full' : 'rounded-md',
        size === 'xs' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]',
        resolved.optionVariant === 'success'
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
          : resolved.optionVariant === 'danger'
            ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30'
            : resolved.optionVariant === 'indigo'
              ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
              : 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30',
      ]"
    >
      <span :class="['truncate', maxWidthClass]">{{ resolved.optionLabel }}</span>
    </span>

    <AppBadge
      v-if="resolved.stanceLabel"
      :variant="resolved.stanceVariant"
      :size="size"
      :rounded="rounded"
      :title="resolved.tooltip"
    >
      {{ resolved.stanceLabel }}
    </AppBadge>

    <AppBadge
      v-else-if="!resolved.optionLabel"
      variant="neutral"
      :size="size"
      :rounded="rounded"
    >
      —
    </AppBadge>
  </span>
</template>
