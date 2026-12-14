<script setup lang="ts">
import type { Character, SceneFigureAdjust } from '@app/shared';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { setSceneFigureAdjust } from '@/components/scene/location';
import { faceOf } from '@/services/portraits';

/**
 * 立绘调试的抓手（"我的 → 立绘调试"打开时出现在每个有立绘的画面上，StageView 和视频通话的立绘都用它）：
 * 虚线框是立绘框；抓手放在她脸上（拖到画面外时收在画面边上，拖得回来），
 * 按住第一个拖着挪位置，按住第二个往右上拖变大、往左下拖变小（电脑上在抓手上滚轮也行），第三个恢复默认。
 * 改的是这个角色在这个画面的那一条（PortraitSet.sceneLayouts[spot]），别的画面、别的角色各记各的；边拖边存。
 * 放在立绘所在的定位容器里（铺满画面），压在这个画面的按钮、面板上面；只有抓手接手指，别处照常能点。
 * 抓手上的按下、松开、点击不往外传：外面的左右滑（聚焦首页换页）、点一下（完整对话上面那一截回去）不会被拖动带着触发。
 */
const props = defineProps<{
  character: Character;
  /** 这个画面的 key（components/scene/location.ts 的 SCENE_FIGURE_LAYOUTS） */
  spot: string;
  /** 抓手下面写的画面名 */
  label: string;
  /** 立绘框的样式（和真正的立绘框一样摆），画虚线框、找脸在哪 */
  frameStyle: Record<string, string>;
}>();
const NONE: SceneFigureAdjust = { x: 0, y: 0, scale: 1 };

const adj = computed<SceneFigureAdjust>(() => props.character.portraits?.sceneLayouts?.[props.spot] ?? NONE);
const adjusted = computed(() => adj.value !== NONE);
const pct = computed(() => Math.round(adj.value.scale * 100));
function set(patch: Partial<SceneFigureAdjust>) {
  setSceneFigureAdjust(props.character, props.spot, { ...adj.value, ...patch });
}
function reset() {
  set({ ...NONE });
}

// —— 抓手放在哪：立绘框里脸的位置，收在画面里 ——
const layer = ref<HTMLElement | null>(null);
const frame = ref<HTMLElement | null>(null);
const pos = ref<{ x: number; y: number } | null>(null);
function place() {
  const l = layer.value?.getBoundingClientRect();
  const f = frame.value?.getBoundingClientRect();
  if (!l || !f || !l.width || !l.height) return;
  const face = faceOf(props.character);
  const clamp = (v: number, lo: number, hi: number) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  pos.value = {
    x: clamp(f.left - l.left + face.x * f.width, 72, l.width - 72),
    y: clamp(f.top - l.top + face.y * f.height, 26, l.height - 58),
  };
}
const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => place());
onMounted(() => {
  if (layer.value) observer?.observe(layer.value);
  place();
});
onBeforeUnmount(() => observer?.disconnect());
watch(
  () => [props.frameStyle, faceOf(props.character)],
  () => void nextTick(place),
  { deep: true },
);

// —— 拖 ——
let grab: { id: number; kind: 'move' | 'scale'; sx: number; sy: number; from: SceneFigureAdjust; w: number; h: number } | null = null;
function down(e: PointerEvent, kind: 'move' | 'scale') {
  const r = layer.value?.getBoundingClientRect();
  if (!r?.width || !r.height) return;
  grab = { id: e.pointerId, kind, sx: e.clientX, sy: e.clientY, from: { ...adj.value }, w: r.width, h: r.height };
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}
function move(e: PointerEvent) {
  if (!grab || e.pointerId !== grab.id) return;
  const dx = e.clientX - grab.sx;
  const dy = e.clientY - grab.sy;
  if (grab.kind === 'move') set({ x: grab.from.x + (dx / grab.w) * 100, y: grab.from.y - (dy / grab.h) * 100 });
  // 往右上拖 180px 大一倍
  else set({ scale: grab.from.scale * 2 ** ((dx - dy) / 180) });
}
function up(e: PointerEvent) {
  if (grab?.id === e.pointerId) grab = null;
}
function wheel(e: WheelEvent) {
  set({ scale: adj.value.scale * (e.deltaY < 0 ? 1.05 : 1 / 1.05) });
}
/** 键盘：挪的抓手上方向键挪 1%（按着 Shift 挪 5%），大小的抓手上上 / 右变大、下 / 左变小 */
function moveKey(e: KeyboardEvent) {
  const step = e.shiftKey ? 5 : 1;
  const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
  if (!d) return;
  e.preventDefault();
  set({ x: adj.value.x + d[0]!, y: adj.value.y + d[1]! });
}
function scaleKey(e: KeyboardEvent) {
  const k = { ArrowUp: 1.05, ArrowRight: 1.05, ArrowDown: 1 / 1.05, ArrowLeft: 1 / 1.05 }[e.key];
  if (!k) return;
  e.preventDefault();
  set({ scale: adj.value.scale * k });
}
</script>

<template>
  <div ref="layer" class="fa-layer" :data-spot="spot" data-testid="figure-adjuster">
    <div ref="frame" class="fa-frame" :class="{ adjusted }" :style="frameStyle" aria-hidden="true" />
    <div v-if="pos" class="fa-tools" :style="{ left: `${pos.x}px`, top: `${pos.y}px` }" role="group" :aria-label="`立绘调试：${label}`" @wheel.prevent="wheel" @pointerdown.stop @pointerup.stop @click.stop>
      <div class="fa-bar">
        <button
          type="button"
          class="fa-grip move"
          :aria-label="`按住拖着挪${character.name}的位置（${label}）`"
          title="拖着挪位置"
          data-testid="figure-adjuster-move"
          @pointerdown="down($event, 'move')"
          @pointermove="move"
          @pointerup="up"
          @pointercancel="up"
          @keydown="moveKey"
          @contextmenu.prevent
        >
          <span class="i-lucide-move" />
        </button>
        <button
          type="button"
          class="fa-grip"
          :aria-label="`按住拖着调大小，现在 ${pct}%：往右上变大，往左下变小`"
          title="往右上拖变大，往左下拖变小"
          data-testid="figure-adjuster-scale"
          @pointerdown="down($event, 'scale')"
          @pointermove="move"
          @pointerup="up"
          @pointercancel="up"
          @keydown="scaleKey"
          @contextmenu.prevent
        >
          <span class="i-lucide-scaling" />
        </button>
        <button type="button" class="fa-grip" :disabled="!adjusted" aria-label="这个画面恢复默认的位置和大小" title="恢复默认" data-testid="figure-adjuster-reset" @click="reset">
          <span class="i-lucide-rotate-ccw" />
        </button>
      </div>
      <div class="fa-cap">{{ label }} · {{ pct }}%</div>
    </div>
  </div>
</template>

<style scoped>
.fa-layer {
  position: absolute;
  inset: 0;
  z-index: 60;
  pointer-events: none;
  overflow: hidden;
}
.fa-frame {
  position: absolute;
  border: 1.5px dashed color-mix(in srgb, var(--accent) 70%, transparent);
  border-radius: 6px;
}
.fa-frame.adjusted {
  border-style: solid;
}
.fa-tools {
  position: absolute;
  /* 抓手那一排的中心对着脸 */
  transform: translate(-50%, -20px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  pointer-events: auto;
}
.fa-bar {
  display: flex;
  gap: 4px;
  padding: 2px;
  border-radius: 99px;
  background: var(--glass-strong);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: var(--shadow-sm);
}
.fa-grip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--panel);
  color: var(--ink);
  font-size: 17px;
  cursor: grab;
  touch-action: none;
  -webkit-touch-callout: none;
  user-select: none;
  -webkit-user-select: none;
}
.fa-grip.move {
  background: var(--accent);
  color: var(--on-accent);
}
.fa-grip:active {
  cursor: grabbing;
}
.fa-grip:disabled {
  opacity: 0.4;
  cursor: default;
}
.fa-cap {
  max-width: 220px;
  padding: 1px 8px;
  border-radius: 8px;
  background: rgba(12, 10, 22, 0.55);
  color: #fff;
  font-size: 11px;
  line-height: 1.6;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
