<script setup lang="ts">
import { computed } from "vue";
import type { PasswordStrengthAssessment } from "../utils/password-strength.ts";
import AppIcon from "./ui/AppIcon.vue";

const props = withDefaults(
    defineProps<{
        assessment: PasswordStrengthAssessment;
        showBar?: boolean;
    }>(),
    {
        showBar: true,
    }
);

const barClasses = computed(() => {
    switch (props.assessment.level) {
        case "WEAK":
            return "bg-rose-500";
        case "FAIR":
            return "bg-amber-500";
        case "GOOD":
            return "bg-blue-500";
        case "STRONG":
            return "bg-emerald-500";
        default:
            return "bg-slate-300 dark:bg-slate-700";
    }
});

const textClasses = computed(() => {
    switch (props.assessment.level) {
        case "WEAK":
            return "text-rose-600 dark:text-rose-400";
        case "FAIR":
            return "text-amber-600 dark:text-amber-400";
        case "GOOD":
            return "text-blue-600 dark:text-blue-400";
        case "STRONG":
            return "text-emerald-600 dark:text-emerald-400";
        default:
            return "text-slate-400";
    }
});
</script>

<template>
  <div
    class="p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 space-y-2"
  >
    <div class="flex items-center justify-between text-[11px]">
      <span class="font-semibold text-slate-600 dark:text-slate-300">
        Robustesse :
        <span :class="['font-bold', textClasses]">{{ assessment.label }}</span>
      </span>
      <span class="font-mono tabular-nums text-slate-500 dark:text-slate-400">
        {{ assessment.passedCount }}/{{ assessment.totalCount }}
      </span>
    </div>

    <div
      v-if="showBar"
      class="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
    >
      <div
        :class="['h-full transition-all duration-200', barClasses]"
        :style="{ width: `${assessment.scorePercent}%` }"
      />
    </div>

    <ul class="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
      <li
        v-for="rule in assessment.criteria"
        :key="rule.id"
        :class="[
          'flex items-center gap-1.5',
          rule.satisfied
            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
            : 'text-slate-500 dark:text-slate-400',
        ]"
      >
        <AppIcon :name="rule.satisfied ? 'check-circle' : 'minus'" :size="12" />
        <span>{{ rule.label }}</span>
      </li>
    </ul>
  </div>
</template>
