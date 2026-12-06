<script setup lang="ts">
/** 心理页从底下升起来的一张纸：点外面关掉 */
const open = defineModel<boolean>('open', { required: true });
defineProps<{ title?: string }>();
</script>

<template>
  <div v-if="open" class="mind-sheet-mask" @click.self="open = false">
    <div class="mind-sheet" role="dialog" :aria-label="title">
      <div class="mind-sheet-grip" />
      <div v-if="title" class="text-[20px] font-800 mb-3">{{ title }}</div>
      <slot />
    </div>
  </div>
</template>
