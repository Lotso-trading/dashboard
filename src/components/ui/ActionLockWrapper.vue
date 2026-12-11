<script setup lang="ts">
import { computed } from "vue";
import { usePermissions } from "../../composables/use-permissions.ts";
import AppIcon from "./AppIcon.vue";

const props = withDefaults(
    defineProps<{
        locked: boolean;
        reason?: string;
        actionLabel?: string;
        requireAdmin?: boolean;
        inline?: boolean;
        badgePosition?: "corner" | "inline" | "none";
    }>(),
    {
        requireAdmin: false,
        inline: true,
        badgePosition: "corner",
    }
);

const permissions = usePermissions();

const effectiveReason = computed(() => {
    if (props.reason?.trim()) {
        return props.reason.trim();
    }
    if (!permissions.isAuthenticated.value) {
        return props.requireAdmin
            ? "Connexion administrateur requise pour cette action"
            : "Connectez-vous (Opérateur ou Admin) pour effectuer cette action";
    }
    return props.requireAdmin
        ? "Action réservée aux administrateurs"
        : "Action réservée aux opérateurs et administrateurs";
});

function handleLockedClick(): void {
    if (!props.locked) return;
    if (props.requireAdmin) {
        permissions.requireAdmin(props.actionLabel);
        return;
    }
    permissions.requireAction(props.actionLabel);
}
</script>

<template>
  <span
    :class="[
      inline ? 'inline-flex items-center' : 'flex items-center w-full',
      'relative',
      locked && badgePosition === 'inline' ? 'gap-1.5' : '',
    ]"
    :title="locked ? effectiveReason : undefined"
  >
    <slot :locked="locked" :reason="effectiveReason" />

    <button
      v-if="locked"
      type="button"
      @click.stop="handleLockedClick"
      :aria-label="effectiveReason"
      :title="effectiveReason"
      class="absolute inset-0 z-10 cursor-not-allowed rounded-xl bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
    />

    <span
      v-if="locked && badgePosition === 'corner'"
      aria-hidden="true"
      class="pointer-events-none absolute -top-1.5 -right-1.5 z-20 h-4 w-4 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center shadow-xs"
    >
      <AppIcon name="lock" :size="9" />
    </span>

    <span
      v-else-if="locked && badgePosition === 'inline'"
      aria-hidden="true"
      class="pointer-events-none inline-flex items-center justify-center h-5 w-5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 shrink-0"
    >
      <AppIcon name="lock" :size="11" />
    </span>
  </span>
</template>
