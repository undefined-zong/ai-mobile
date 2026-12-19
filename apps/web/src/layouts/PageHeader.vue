<script setup lang="ts">
import { computed } from 'vue';
import { screenState } from '@/screen';
import { useSplitRoot } from './split';
import { goBack as navBack } from '@/router';

/**
 * 二级页面的顶栏：返回 + 标题（可带副标题）+ 右侧按钮插槽。
 * 真实风格（外观 → 真实风格，参考微信）：实色顶栏，标题居中（左右两边一样宽）。
 */
const props = withDefaults(
  defineProps<{ title?: string; subtitle?: string; back?: boolean; fallback?: string; transparent?: boolean }>(),
  { back: true, fallback: '/chats', transparent: false },
);

/** 宽屏两栏里、右边的第一层：左边的列表就是上一层，不放返回 */
const splitRoot = useSplitRoot();
const showBack = computed(() => props.back && !splitRoot?.value);

function goBack() {
  navBack(props.fallback);
}
</script>

<template>
  <header class="page-header" :class="{ 'is-transparent': transparent, 'is-wide': screenState.rail }">
    <!-- 最矮 48px；外观里字号调大时跟着变高，标题不顶到边 -->
    <div class="page-header-row flex items-center gap-1 min-h-12 px-1.5 py-0.5">
      <div class="ph-left">
        <button v-if="showBack" class="icon-btn" aria-label="返回" @click="goBack">
          <span class="i-lucide-chevron-left text-[22px]" />
        </button>
      </div>
      <div class="ph-title flex-1 min-w-0" :class="{ 'pl-3': !showBack }">
        <slot name="title">
          <div class="ph-main text-[16px] font-600 truncate leading-tight">{{ title }}</div>
          <div v-if="subtitle" class="text-[12px] text-ink-3 truncate leading-tight mt-0.5">{{ subtitle }}</div>
        </slot>
      </div>
      <div class="ph-right flex items-center">
        <slot name="right" />
      </div>
    </div>
  </header>
</template>

<style scoped>
.page-header {
  position: relative;
  z-index: 20;
  flex-shrink: 0;
  padding-top: var(--safe-top);
  background: var(--glass);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border-bottom: 1px solid var(--glass-line);
}
/* 平板、电脑：标题、按钮和下面居中的那一列对齐（底色还是整个宽度） */
.page-header.is-wide .page-header-row {
  max-width: calc(var(--read-max) + 12px);
  margin: 0 auto;
}
/* 平时：返回键直接排在行里（没有返回键时不占地方） */
.ph-left {
  display: contents;
}
/*
 * 真实风格：实色顶栏（不透明、不模糊）；左右两块一样宽，标题就在正中间。
 * 右边按钮多、标题很长时左右各自先保住自己的按钮，标题截断
 */
.real-style .page-header:not(.is-transparent) {
  background: var(--bar, var(--glass-strong));
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.real-style .ph-left,
.real-style .ph-right {
  display: flex;
  align-items: center;
  flex: 1 1 0;
}
.real-style .ph-right {
  justify-content: flex-end;
}
.real-style .ph-title {
  flex: 0 1 auto;
  padding-left: 0;
  text-align: center;
}
.real-style .ph-main {
  font-size: 17px;
  font-weight: 500;
}
.page-header.is-transparent {
  background: transparent;
  border-bottom-color: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
</style>
