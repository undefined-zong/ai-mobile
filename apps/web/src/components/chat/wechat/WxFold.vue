<script setup lang="ts">
import { computed, ref } from 'vue';
import HtmlFrame from '../HtmlFrame.vue';
import HtmlText from '../HtmlText.vue';
import { hashText, isFrontendCode, splitHtmlBlocks, type HtmlSegment } from '@/utils/html';

/**
 * 折叠块（<details>、没有渲染的代码）：整个放在一个气泡里，上面一行是标题，点了展开、收起。
 * 里面夹着的 ``` 代码块原样显示；是整页 HTML 的放进沙盒小窗；再套一层折叠也行。
 * 收起时里面的东西还在（只是不占地方）：小窗不重新加载，再展开还是原来的样子。
 */
const props = defineProps<{
  /** 标题，可以带标签 */
  summary: string;
  /** 里面的内容：一段带 HTML 的文字，或者一段代码 */
  body?: string;
  code?: string;
  /** 标题旁边的小字（几行代码、为什么没渲染） */
  note?: string;
  startOpen?: boolean;
  /** HTML 界面能不能运行（我的 → 消息设置） */
  frames: boolean;
  messageIndex: number;
  lastIndex: number;
}>();

const open = ref(!!props.startOpen);
/** 展开过一次才放里面的东西 */
const touched = ref(open.value);
function toggle() {
  open.value = !open.value;
  touched.value = true;
}
const segments = computed<HtmlSegment[]>(() => (props.code !== undefined ? [{ kind: 'code', lang: '', code: props.code, closed: true }] : splitHtmlBlocks(props.body ?? '')));
const runs = (s: HtmlSegment) => s.kind === 'code' && s.closed && props.frames && props.code === undefined && isFrontendCode(s.code);
</script>

<template>
  <div class="wx-fold" :class="{ open }" data-testid="wx-fold">
    <button type="button" class="head" :aria-expanded="open" @click.stop="toggle">
      <span class="name"><HtmlText v-if="summary.includes('<')" :text="summary" /><template v-else>{{ summary || '展开看看' }}</template></span>
      <span v-if="note" class="note">{{ note }}</span>
      <svg class="chev" viewBox="0 0 12 8" aria-hidden="true"><path d="M1.2 1.4 6 6.2l4.8-4.8" /></svg>
    </button>
    <div v-if="touched" class="body" :class="{ shut: !open }" :inert="!open">
      <template v-for="(s, i) in segments" :key="s.kind === 'code' ? `c${hashText(s.code)}` : i">
        <HtmlText v-if="s.kind === 'text' || s.kind === 'block'" :text="s.text.trim()" />
        <WxFold v-else-if="s.kind === 'fold'" class="nested" :summary="s.summary" :body="s.body" :start-open="s.open" :frames="frames" :message-index="messageIndex" :last-index="lastIndex" />
        <HtmlFrame v-else-if="runs(s)" :code="s.code" :message-index="messageIndex" :last-index="lastIndex" />
        <pre v-else>{{ s.code }}</pre>
      </template>
      <div v-if="!segments.length" class="note">里面是空的</div>
    </div>
  </div>
</template>

<style scoped>
.wx-fold {
  width: 100%;
  min-width: 0;
  white-space: normal;
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  text-align: left;
}
.name {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.note {
  flex-shrink: 0;
  color: var(--ink-3);
  font-size: 13px;
  line-height: 1;
}
.chev {
  flex-shrink: 0;
  width: 12px;
  height: 8px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  opacity: 0.5;
  transition: transform 0.18s;
}
.open > .head .chev {
  transform: rotate(180deg);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 0.5px solid color-mix(in srgb, currentColor 16%, transparent);
}
.body > * {
  min-width: 0;
  max-width: 100%;
}
/* 收起：不占高度，宽度留着（里面的小窗量高度要用） */
.body.shut {
  height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  visibility: hidden;
}
.nested {
  padding: 8px 10px;
  border-radius: 4px;
  background: color-mix(in srgb, currentColor 6%, transparent);
}
pre {
  margin: 0;
  max-height: 60vh;
  padding: 8px 10px;
  overflow: auto;
  border-radius: 4px;
  background: color-mix(in srgb, currentColor 6%, transparent);
  font-family: ui-monospace, SFMono-Regular, Menlo, 'PingFang SC', monospace;
  font-size: 14px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  -webkit-overflow-scrolling: touch;
}
</style>
