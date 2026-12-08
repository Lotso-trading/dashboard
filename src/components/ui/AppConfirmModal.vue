<script setup lang="ts">
import { computed } from "vue";
import AppIcon, { type IconName } from "./AppIcon.vue";
import AppModal from "./AppModal.vue";

const props = withDefaults(
    defineProps<{
        open?: boolean;
        title: string;
        subtitle?: string;
        message: string;
        details?: string;
        confirmLabel?: string;
        cancelLabel?: string;
        tone?: "danger" | "warning" | "info";
        icon?: IconName;
        loading?: boolean;
    }>(),
    {
        open: true,
        confirmLabel: "Confirmer",
        cancelLabel: "Annuler",
        tone: "danger",
        loading: false,
    }
);

const emit = defineEmits<{
    (e: "confirm"): void;
    (e: "cancel"): void;
    (e: "close"): void;
}>();

const resolvedIcon = computed<IconName>(() => {
    if (props.icon) return props.icon;
    if (props.tone === "info") return "info";
    return "alert-triangle";
});

const bannerClasses = computed(() => {
    switch (props.tone) {
        case "warning":
            return "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200";
        case "info":
            return "bg-blue-500/10 border-blue-500/30 text-blue-800 dark:text-blue-200";
        default:
            return "bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200";
    }
});

const confirmButtonClasses = computed(() => {
    switch (props.tone) {
        case "warning":
            return "bg-amber-500 hover:bg-amber-600 text-slate-950 focus-visible:ring-amber-500/50";
        case "info":
            return "bg-blue-600 hover:bg-blue-500 text-white focus-visible:ring-blue-500/50";
        default:
            return "bg-rose-600 hover:bg-rose-500 text-white focus-visible:ring-rose-500/50";
    }
});

function handleCancel(): void {
    if (props.loading) return;
    emit("cancel");
    emit("close");
}

function handleConfirm(): void {
    if (props.loading) return;
    emit("confirm");
}
</script>

<template>
  <AppModal
    v-if="open"
    :title="title"
    :subtitle="subtitle"
    :icon="resolvedIcon"
    max-width-class="max-w-md"
    @close="handleCancel"
  >
    <div role="alertdialog" aria-modal="true" class="space-y-4">
      <div :class="['rounded-xl border p-3.5 text-xs leading-relaxed space-y-1.5', bannerClasses]">
        <p class="font-semibold">{{ message }}</p>
        <p v-if="details" class="text-[11px] opacity-90">{{ details }}</p>
      </div>

      <slot />

      <div class="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
        <button
          type="button"
          :disabled="loading"
          @click="handleCancel"
          class="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          {{ cancelLabel }}
        </button>

        <button
          type="button"
          :disabled="loading"
          @click="handleConfirm"
          :class="[
            'px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer disabled:opacity-50 shadow-xs inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2',
            confirmButtonClasses,
          ]"
        >
          <AppIcon v-if="loading" name="refresh-cw" :size="13" class="animate-spin" />
          <AppIcon v-else name="check" :size="13" />
          <span>{{ loading ? "Traitement..." : confirmLabel }}</span>
        </button>
      </div>
    </div>
  </AppModal>
</template>
