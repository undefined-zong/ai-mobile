<script setup lang="ts">
import { goBack } from '@/router';

/** 心理页的顶栏：左边返回，中间可放标题，右边插槽 */
withDefaults(defineProps<{ title?: string; fallback?: string }>(), { fallback: '/mind' });
</script>

<template>
  <header class="mind-top">
    <button class="mind-back" aria-label="返回" @click="goBack(fallback)"><span class="i-lucide-chevron-left text-[28px]" /></button>
    <div class="mind-top-title">{{ title }}</div>
    <div class="min-w-11 flex justify-end"><slot name="right" /></div>
  </header>
</template>
