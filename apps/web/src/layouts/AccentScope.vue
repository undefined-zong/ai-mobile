<script setup lang="ts">
import { computed } from 'vue';
import { screenState } from '@/screen';
import { useAppStore } from '@/stores/app';
import { accentPalette, einkAccentPalette } from '@/utils/color';

/**
 * 把一个角色的点缀色注入到这一块界面里（含 Vant 主色）。
 * 派生色在 JS 里算好，避免"变量在声明处求值"的继承问题。
 */
const props = withDefaults(defineProps<{ accent?: string | null; tag?: string }>(), { accent: null, tag: 'div' });
const app = useAppStore();
// 墨水屏：点缀色一律黑（角色的粉、蓝在墨水屏上都是一片发灰的浅色，字看不清）
const style = computed(() => (screenState.eink ? einkAccentPalette() : props.accent ? accentPalette(props.accent, app.resolvedTheme) : {}));
</script>

<template>
  <component :is="tag" class="accent-scope" :style="style">
    <slot />
  </component>
</template>
