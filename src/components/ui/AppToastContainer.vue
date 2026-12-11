<script setup lang="ts">
import { type ToastTone, useToastsStore } from "../../stores/use-toasts.store.ts";
import AppIcon, { type IconName } from "./AppIcon.vue";

const toastsStore = useToastsStore();

const TONE_META: Record<
    ToastTone,
    {
        icon: IconName;
        containerClass: string;
        iconBoxClass: string;
        titleClass: string;
        role: "status" | "alert";
    }
> = {
    success: {
        icon: "check-circle",
        containerClass:
            "border-emerald-500/35 bg-white/95 dark:bg-[#121721]/95 text-slate-900 dark:text-slate-100",
        iconBoxClass:
            "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
        titleClass: "text-emerald-700 dark:text-emerald-300",
        role: "status",
    },
    info: {
        icon: "info",
        containerClass:
            "border-blue-500/35 bg-white/95 dark:bg-[#121721]/95 text-slate-900 dark:text-slate-100",
        iconBoxClass: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/25",
        titleClass: "text-blue-700 dark:text-blue-300",
        role: "status",
    },
    warning: {
        icon: "alert-triangle",
        containerClass:
            "border-amber-500/40 bg-white/95 dark:bg-[#121721]/95 text-slate-900 dark:text-slate-100",
        iconBoxClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25",
        titleClass: "text-amber-700 dark:text-amber-300",
        role: "alert",
    },
    error: {
        icon: "x-circle",
        containerClass:
            "border-rose-500/45 bg-white/95 dark:bg-[#121721]/95 text-slate-900 dark:text-slate-100",
        iconBoxClass: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/25",
        titleClass: "text-rose-700 dark:text-rose-300",
        role: "alert",
    },
};
</script>

<template>
  <div
    aria-live="polite"
    aria-label="Notifications système"
    class="fixed bottom-4 right-4 z-[70] flex flex-col gap-2.5 w-[calc(100vw-2rem)] sm:w-full max-w-sm pointer-events-none"
  >
    <TransitionGroup
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0 translate-y-2 scale-95"
      enter-to-class="opacity-100 translate-y-0 scale-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0 scale-100"
      leave-to-class="opacity-0 translate-y-1 scale-95"
    >
      <div
        v-for="toast in toastsStore.toasts"
        :key="toast.id"
        :role="TONE_META[toast.tone].role"
        :class="[
          'pointer-events-auto rounded-xl border p-3.5 shadow-xl backdrop-blur-md flex items-start gap-3 transition-colors',
          TONE_META[toast.tone].containerClass,
        ]"
      >
        <div
          :class="[
            'h-7 w-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5',
            TONE_META[toast.tone].iconBoxClass,
          ]"
        >
          <AppIcon :name="TONE_META[toast.tone].icon" :size="15" />
        </div>

        <div class="min-w-0 flex-1 space-y-0.5">
          <div :class="['text-xs font-bold leading-snug', TONE_META[toast.tone].titleClass]">
            {{ toast.title }}
          </div>
          <p
            v-if="toast.message"
            class="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed break-words"
          >
            {{ toast.message }}
          </p>
        </div>

        <button
          type="button"
          @click="toastsStore.dismissToast(toast.id)"
          aria-label="Fermer la notification"
          class="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
        >
          <AppIcon name="x" :size="14" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
