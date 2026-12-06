<script setup lang="ts">
import { isMindTool, MIND_TOOLS } from '@app/shared';
import { computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import MindTop from '@/components/mind/MindTop.vue';
import { MIND_TOOL_COMPONENTS } from '@/components/mind/tools';
import '@/components/mind/mind.css';
import { useMindStore } from '@/stores/mind';

/** 心理 → 一个工具：顶栏（返回、名字、添加进每日例行），下面是这个工具自己的页面（components/mind/tools/） */
const route = useRoute();
const mind = useMindStore();
const ready = computed(() => !!mind.state.data);
onMounted(() => void mind.hydrate());
const id = computed(() => (isMindTool(route.params.tool) ? route.params.tool : null));
const def = computed(() => (id.value ? MIND_TOOLS[id.value] : null));
const comp = computed(() => (id.value ? MIND_TOOL_COMPONENTS[id.value] : null));
</script>

<template>
  <div class="mind" :data-page="`mind-${id ?? 'missing'}`">
    <MindTop :title="def?.name">
      <template #right>
        <button v-if="id" class="add-btn" :class="{ on: mind.inRoutine(id) }" :aria-label="mind.inRoutine(id) ? '从每日例行里拿掉' : '添加进每日例行'" @click="mind.toggleRoutine(id)">
          <span :class="mind.inRoutine(id) ? 'i-lucide-circle-check' : 'i-lucide-circle-plus'" class="text-[20px]" />
        </button>
      </template>
    </MindTop>
    <component :is="comp" v-if="comp && ready" />
    <div v-else-if="!comp" class="mind-empty">地址里的工具有误，回心理首页挑一个</div>
  </div>
</template>

<style scoped>
.add-btn {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--m-ink-3);
}
.add-btn.on {
  color: var(--m-green);
}
</style>
