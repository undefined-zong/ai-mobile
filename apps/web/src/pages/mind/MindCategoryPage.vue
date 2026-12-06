<script setup lang="ts">
import { MIND_CATEGORIES } from '@app/shared';
import { computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import MindTop from '@/components/mind/MindTop.vue';
import ToolCard from '@/components/mind/ToolCard.vue';
import '@/components/mind/mind.css';
import { useMindStore } from '@/stores/mind';

/** 心理 → 应对抑郁 / 缓解压力 / 缓解焦虑 / 自我成长感：一张张工具卡，右上角"添加"进每日例行 */
const route = useRoute();
const mind = useMindStore();
onMounted(() => void mind.hydrate());
const cat = computed(() => MIND_CATEGORIES.find((c) => c.id === route.params.cat));
</script>

<template>
  <div class="mind" data-page="mind-category">
    <MindTop />
    <div class="mind-scroll">
      <template v-if="cat">
        <div class="mind-hero">
          <div class="mind-title">{{ cat.name }}</div>
          <div class="mind-sub">{{ cat.desc }}</div>
        </div>
        <ToolCard v-for="t in cat.tools" :key="t" :tool="t" />
      </template>
      <div v-else class="mind-empty">地址里的分类有误，回心理首页挑一个</div>
    </div>
  </div>
</template>
