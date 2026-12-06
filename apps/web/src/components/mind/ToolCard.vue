<script setup lang="ts">
import { ABOUT_QUESTIONS, aboutCount, JOURNEY_DAYS, journeyProgress, MIND_TOOLS, type MindToolId } from '@app/shared';
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import MindArt from './MindArt.vue';
import { useMindStore } from '@/stores/mind';

/** 分类页里的一张卡：名字、一句话、右边一张插画，右上角"添加"进每日例行；一段一段做的（焦虑之旅、关于我）旁边多一块橙色小牌子 */
const props = defineProps<{ tool: MindToolId }>();
const router = useRouter();
const mind = useMindStore();
const def = computed(() => MIND_TOOLS[props.tool]);
const added = computed(() => mind.inRoutine(props.tool));
const courseLabel = computed(() => {
  const data = mind.state.data;
  if (!def.value.course || !data) return '';
  if (props.tool === 'about-me') {
    const n = aboutCount(data);
    return n === 0 ? '开始' : n >= ABOUT_QUESTIONS.length ? '写完了' : `${n}/${ABOUT_QUESTIONS.length}`;
  }
  const { done } = journeyProgress(data, mind.today);
  return done === 0 ? '开始' : done >= JOURNEY_DAYS.length ? '走完了' : `第 ${done + 1} 天`;
});
function open() {
  void router.push(`/mind/t/${props.tool}`);
}
</script>

<template>
  <article class="mind-card tool-card mind-tap" role="button" tabindex="0" @click="open" @keydown.enter="open">
    <div class="flex-1 min-w-0 pr-2">
      <div class="mind-card-title">{{ def.name }}</div>
      <div class="mind-card-desc">{{ def.desc }}</div>
    </div>
    <MindArt :name="def.art" :size="104" class="tool-art" />
    <div class="tool-side">
      <span v-if="courseLabel" class="tool-course">{{ courseLabel }}</span>
      <button class="tool-add" :class="{ on: added }" :aria-label="added ? '从每日例行里拿掉' : '添加进每日例行'" @click.stop="mind.toggleRoutine(tool)">
        <span :class="added ? 'i-lucide-circle-check' : 'i-lucide-circle-plus'" class="text-[19px]" />{{ added ? '已添加' : '添加' }}
      </button>
    </div>
  </article>
</template>

<style scoped>
.tool-card {
  display: flex;
  align-items: center;
  min-height: 150px;
  padding: 26px 18px 22px 24px;
  cursor: pointer;
}
.tool-art {
  margin-top: 18px;
}
.tool-side {
  position: absolute;
  top: 14px;
  right: 18px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.tool-add {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 4px 2px;
  color: var(--m-ink-3);
  font-size: 15px;
  font-weight: 700;
}
.tool-add.on {
  color: var(--m-green);
}
.tool-course {
  padding: 3px 10px;
  border-radius: 99px;
  background: var(--m-orange);
  color: #fff;
  font-size: 12.5px;
  font-weight: 700;
}
</style>
