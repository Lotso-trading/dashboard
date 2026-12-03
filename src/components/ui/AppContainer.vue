<script setup lang="ts">
withDefaults(
    defineProps<{
        as?: "div" | "main" | "section";
        paddedY?: boolean;
    }>(),
    {
        as: "div",
        paddedY: false,
    }
);
</script>

<template>
  <component
    :is="as"
    :class="[
      'w-full max-w-8xl mx-auto min-w-0 px-3 sm:px-6 lg:px-8',
      paddedY ? 'py-4 sm:py-6 lg:py-8' : '',
    ]"
  >
    <slot />
  </component>
</template>
