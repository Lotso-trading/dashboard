<script setup lang="ts">
import { ref } from "vue";
import AppIcon from "./AppIcon.vue";

defineProps<{
    summary: string;
    example?: string;
}>();

const isOpen = ref(false);
</script>

<template>
  <div class="inline-flex flex-col items-end">
    <button
      type="button"
      @click="isOpen = !isOpen"
      :aria-expanded="isOpen"
      class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 hover:bg-blue-500/10 transition cursor-pointer select-none"
      title="Afficher l'explication détaillée"
    >
      <AppIcon name="info" :size="12" />
      <span>{{ isOpen ? "Masquer" : "Comprendre" }}</span>
    </button>
  </div>

  <div
    v-if="isOpen"
    class="mt-2 p-2.5 rounded-lg bg-blue-500/5 border border-blue-500/20 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 space-y-1 w-full"
  >
    <p>{{ summary }}</p>
    <p v-if="example" class="text-[10px] font-mono text-blue-700 dark:text-blue-300">
      Exemple : {{ example }}
    </p>
  </div>
</template>
