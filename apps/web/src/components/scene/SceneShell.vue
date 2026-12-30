<script setup lang="ts">
import { previewImages } from '@/services/imageViewer';
import { getLocation, getScene, hasMath, type BackgroundPlace, type PokeHotspot, type TimeOfDay } from '@app/shared';
import SaidLine from './SaidLine.vue';
import { NOTHING, type Said } from '@/composables/useSaid';
import { showToast } from 'vant';
import { computed, inject, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue';
import Avatar from '@/components/common/Avatar.vue';
import RichText from '@/components/common/RichText.vue';
import StageView from '@/components/stage/StageView.vue';
import { adjustFigureLayout, backdropAt, backgroundPlaceAt, baseFigureLayout, figureSpotLabel, SCENE_LOCATION, titleAt } from './location';
import { goBack } from '@/router';
import { chatRoute } from '@/utils/chatRoute';
import { screenState } from '@/screen';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useRealWorldStore } from '@/stores/realworld';
import { useRhythmStore } from '@/stores/rhythm';

/**
 * 所有场景共用的外壳：背景 + 立绘 + 顶栏 + 她的一句话 + 底部场景面板（插槽）。
 * 场景只需要写面板，并告诉外壳用什么服装、姿势、表情；背景和标题默认跟着地图上的地点走。
 * 回复留在场景里阅读；顶栏的聊天记录进的是聊天气泡（chatRoute），不进剧场。
 * line、mine 给 Said（composables/useSaid.ts）：点气泡编辑、重做、删除（SaidLine）；给字符串的是界面自己写的一句，不在聊天里，点了没有操作。
 * art：这一刻画好的图（生图）。有图时盖在背景和立绘上面、淡入；还没画好时照常显示立绘（设计文档 §10.3）。点图看大图。
 * drawing：正在画（顶栏右边转圈，文字给读屏和长按提示）。
 * bare：外壳只给背景、立绘和顶栏，她的话、面板、画好的图都由场景自己在 overlay 里摆（陪伴学习的分屏和专注画面）。
 * back：左上角返回做什么（一起游戏打开了一个游戏时回游戏列表）；不给时返回上一页。
 * hideMode：右上角不放"连线 / 坐在她旁边"（健身里点了看不出变化，那里用连麦）。
 * capLine：她的那句话最多长到面板最高时的上沿，再长就在气泡里滚动，不盖住面板上的按钮（真心话大冒险、休息、一起听歌）；
 *   你刚说的那句冒得比这还高时（面板很高、屏幕矮）停在它上面，两个气泡不叠在一起。
 * mine：你刚说的那句，浮在面板上沿的右边（同陪伴学习、心跳的"你刚说的"）；面板长高、变矮时跟着走。
 * #backdrop 插槽：换掉素材库的背景（出逃的视频、会动的插画），立绘照样站在上面。
 * 立绘摆在哪：layoutKey 是这个画面的 key（不给就是 sceneId），没给 layout 时按画面表（location.ts 的 SCENE_FIGURE_LAYOUTS）摆，
 * 再叠上这个角色在这个画面的微调；"我的 → 立绘调试"开着时立绘上出现抓手，按这个 key 存。
 */
const props = withDefaults(
  defineProps<{
    sceneId: string;
    backdrop?: string;
    /** 约会选地点等预览，可使用尚未进入的地点选图。 */
    backgroundLocation?: BackgroundPlace;
    tod?: TimeOfDay;
    rain?: boolean;
    dim?: number;
    expression?: string;
    outfit?: string;
    pose?: string;
    line?: string | Said;
    /** 你刚说的那句：浮在面板上沿右边的气泡 */
    mine?: string | Said;
    typing?: boolean;
    hideFigure?: boolean;
    /** 面板占满顶栏以下（一起看书翻开书时）：她的那句话放进面板顶上，不压在书页上 */
    fill?: boolean;
    pokeable?: boolean;
    showHotspots?: boolean;
    /** 戳的时候怎么碰（戳戳乐）：见 StageView */
    pokeAs?: { verb: string; tap: string; long: string };
    /** 立绘框位置；不给时按画面表里 layoutKey 那一条 */
    layout?: { left: number; bottom: number; height: number };
    /** 这是哪个画面（sceneLayouts 的 key）：一个场景有几种画面时各用各的，默认就是 sceneId */
    layoutKey?: string;
    /** 画面表里没登记的画面（哄睡里自己选的地方）抓手下面写什么，前面会加上场景名 */
    layoutLabel?: string;
    title?: string;
    art?: { url: string; title?: string } | null;
    drawing?: string | null;
    bare?: boolean;
    back?: (() => void) | null;
    hideMode?: boolean;
    /** 她的那句话限高：超过面板上沿就在气泡里滚动 */
    capLine?: boolean;
    /** 节律里今天穿哪一套按哪个场景挑（休息的午睡、泡澡按哄睡穿睡衣）；不给就是 sceneId */
    outfitScene?: string;
  }>(),
  { rain: false, dim: 0, typing: false, hideFigure: false, fill: false, pokeable: false, showHotspots: false, art: null, drawing: null, bare: false, back: null, hideMode: false, capLine: false },
);
const emit = defineEmits<{ (e: 'poke', h: PokeHotspot, kind: 'tap' | 'long'): void }>();

const app = useAppStore();
const chars = useCharacterStore();
const chat = useChatStore();
const scene = computed(() => getScene(props.sceneId));
const location = inject(SCENE_LOCATION, ref(null));
const character = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0]!);
const chatLink = computed(() => chatRoute(chat.chatOfCharacter(character.value.id)?.id ?? ''));
const asSaid = (x: string | Said | undefined): Said => (typeof x === 'string' ? { ...NOTHING, text: x } : (x ?? NOTHING));
const herSaid = computed(() => asSaid(props.line));
const mineSaid = computed(() => asSaid(props.mine));

/** 怎么在一起：连线（你在你那儿）/ 去她那（坐她旁边）/ 带她来（她在你那边） */
const real = useRealWorldStore();
const together = computed(() => chat.chatOfCharacter(character.value.id)?.togetherMode ?? null);
const yourPlace = computed(() => getLocation(real.hereId)?.name ?? '家');
const modeText = computed(() => {
  if (together.value === 'remote') return `连线 · 你在${yourPlace.value}`;
  if (together.value === 'visit') return `坐在${character.value.pronoun}旁边`;
  if (together.value === 'bring') return `${character.value.pronoun}在你这边`;
  return '';
});
function toggleMode() {
  if (together.value === 'remote') {
    chat.setTogetherMode(character.value.id, 'visit');
    showToast(`去${character.value.pronoun}那儿，坐到${character.value.pronoun}旁边`);
  } else if (together.value === 'visit') {
    chat.setTogetherMode(character.value.id, 'remote');
    showToast(`回到连线：你在${yourPlace.value}，${character.value.pronoun}在${location.value?.name ?? '那边'}`);
  }
}
const expr = computed(() => props.expression ?? chars.expression[character.value.id] ?? 'smile');
/** 节律里她今天在这个场景穿的那套：有立绘时按它挑服装 */
const rhythm = useRhythmStore();
const dayOutfit = computed(() => rhythm.outfitFor(character.value.id, props.outfitScene ?? props.sceneId));
/** 场景给的位置（没给按画面表）叠上这个角色在这个画面的微调（立绘调试时拖出来的） */
const figureKey = computed(() => props.layoutKey ?? props.sceneId);
const layout = computed(() =>
  adjustFigureLayout(props.layout ?? baseFigureLayout(figureKey.value) ?? { left: 50, bottom: 40, height: 50 }, character.value.portraits?.sceneLayouts?.[figureKey.value]),
);
const figureLabel = computed(() => figureSpotLabel(figureKey.value, props.sceneId, props.layoutLabel));
/** 有画好的图时不画立绘（图里就是她） */
const figureHidden = computed(() => props.hideFigure || !!props.art);
function openArt() {
  if (props.art) previewImages([props.art.url]);
}
/** 面板多高：你那边的气泡停在它上沿；你那边的气泡多高：限了高的她那句停在它上面 */
const panelEl = ref<HTMLElement | null>(null);
const panelH = ref(0);
const mineEl = ref<HTMLElement | null>(null);
const mineH = ref(0);
const sizeObserver =
  typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver((entries) => {
        for (const e of entries) {
          if (e.target === panelEl.value) panelH.value = panelEl.value.offsetHeight;
          else if (e.target === mineEl.value) mineH.value = mineEl.value.offsetHeight;
        }
      });
function track(el: Ref<HTMLElement | null>, h: Ref<number>) {
  watch(el, (now, old) => {
    if (old) sizeObserver?.unobserve(old);
    if (now) {
      h.value = now.offsetHeight;
      sizeObserver?.observe(now);
    }
  });
}
track(panelEl, panelH);
track(mineEl, mineH);
onBeforeUnmount(() => sizeObserver?.disconnect());
/** 限了高的她那句停在哪：面板最高时的上沿，你刚说的那句顶得更高时停在它上面 */
const cappedBottom = computed(() => (mineSaid.value.text && mineH.value ? `max(calc(var(--panel-max) + 10px), ${panelH.value + 10 + mineH.value + 8}px)` : undefined));
/** 限了高的气泡：原本就停在最底下时，流式长出来的字跟着往下滚；往上翻着看的时候不打扰 */
const sayEl = ref<HTMLElement | null>(null);
watch(
  () => herSaid.value.text,
  () => {
    const el = sayEl.value;
    if (!props.capLine || !el || el.scrollHeight - el.scrollTop - el.clientHeight > 8) return;
    void nextTick(() => {
      el.scrollTop = el.scrollHeight;
    });
  },
  { flush: 'pre' },
);
</script>

<template>
  <div class="page scene-shell" :class="{ 'is-wide': screenState.rail }" :data-page="`scene-${sceneId}`" :style="{ '--tint': scene.tint }">
    <StageView
      :character="character"
      :expression="expr"
      :outfit="outfit ?? scene.outfit"
      :pose="pose ?? scene.pose"
      :day-outfit="dayOutfit"
      :backdrop="backdrop ?? backdropAt(location, sceneId)"
      :location="backgroundLocation ?? backgroundPlaceAt(location, sceneId)"
      :background-context="[location?.name, location?.blurb].filter(Boolean).join(' ')"
      :tod="tod"
      :rain="rain"
      :dim="dim"
      :pokeable="pokeable"
      :show-hotspots="showHotspots"
      :poke-as="pokeAs"
      :layout="figureHidden ? { left: 50, bottom: 200, height: 1 } : layout"
      :spot="figureHidden ? null : figureKey"
      :spot-label="figureLabel"
      @poke="(h, k) => emit('poke', h, k)"
    >
      <template v-if="$slots.backdrop" #backdrop><slot name="backdrop" /></template>
      <Transition name="art">
        <button v-if="art" :key="art.url" type="button" class="scene-art" :aria-label="`看大图：${art.title || character.name}`" @click="openArt">
          <img :src="art.url" :alt="art.title || character.name" />
        </button>
      </Transition>
      <div class="tint" />
      <header class="scene-top">
        <button class="pill" aria-label="返回" @click="back ? back() : goBack(app.mapPath)"><span class="i-lucide-chevron-left text-[20px]" /></button>
        <span class="pill title"><span :class="scene.icon" /><span class="truncate">{{ title ?? titleAt(location, sceneId) }}</span></span>
        <span class="flex-1" />
        <button v-if="modeText && !hideMode" class="pill mode" :class="together ?? ''" :disabled="together === 'bring'" :aria-label="`怎么在一起：${modeText}`" @click="toggleMode">
          <span :class="together === 'remote' ? 'i-lucide-link' : together === 'visit' ? 'i-lucide-armchair' : 'i-lucide-navigation'" class="shrink-0" />
          <span class="truncate">{{ modeText }}</span>
        </button>
        <span v-if="drawing" class="pill drawing" role="status" :aria-label="drawing" :title="drawing"><span class="i-lucide-loader-circle spin" /></span>
        <RouterLink v-if="!bare" :to="chatLink" class="pill" :aria-label="`查看和${character.name}的聊天记录`" title="聊天记录"><span class="i-lucide-messages-square" /></RouterLink>
        <slot name="actions" />
      </header>
      <div
        v-if="!bare && !fill && (herSaid.text || typing)"
        class="companion"
        :class="{ capped: capLine }"
        :style="capLine && cappedBottom ? { bottom: cappedBottom } : undefined"
        :aria-busy="typing"
      >
        <Avatar :character="character" :size="30" live />
        <SaidLine v-slot="{ text, waiting, can, open, tap }" :said="herSaid" class="said-col">
          <div
            ref="sayEl"
            class="say"
            :class="{ can }"
            :role="can ? 'button' : undefined"
            :tabindex="can ? 0 : undefined"
            :aria-expanded="can ? open : undefined"
            :title="can ? '点一下编辑、重做、删除' : undefined"
            data-testid="scene-line"
            @click="tap"
            @keydown.enter="tap"
          >
            <template v-if="!waiting">
              <RichText v-if="hasMath(text)" :text="text" />
              <template v-else>{{ text }}</template>
            </template>
            <span v-if="typing || waiting" class="inline-flex gap-1 text-accent-ink" role="status" :aria-label="`${character.name}正在回复`"><span class="typing-dot" /><span class="typing-dot" /><span class="typing-dot" /></span>
          </div>
        </SaidLine>
      </div>
      <div v-if="!bare && !fill && mineSaid.text" ref="mineEl" class="mine" :style="{ bottom: `${panelH + 10}px` }">
        <SaidLine v-slot="{ text, can, open, tap }" :said="mineSaid" side="me">
          <div
            class="say me"
            :class="{ can }"
            aria-label="你刚说的"
            :role="can ? 'button' : undefined"
            :tabindex="can ? 0 : undefined"
            :aria-expanded="can ? open : undefined"
            data-testid="scene-mine"
            @click="tap"
            @keydown.enter="tap"
          >{{ text }}</div>
        </SaidLine>
      </div>
      <slot name="overlay" />
      <section v-if="!bare" ref="panelEl" class="panel" :class="{ fill }">
        <div v-if="fill && (herSaid.text || typing)" class="companion in-panel" :aria-busy="typing">
          <Avatar :character="character" :size="26" live />
          <SaidLine v-slot="{ text, waiting, can, open, tap }" :said="herSaid" class="said-col">
            <div
              class="say"
              :class="{ can }"
              :role="can ? 'button' : undefined"
              :tabindex="can ? 0 : undefined"
              :aria-expanded="can ? open : undefined"
              :title="can ? '点一下编辑、重做、删除' : undefined"
              data-testid="scene-line"
              @click="tap"
              @keydown.enter="tap"
            >
              <template v-if="!waiting">
                <RichText v-if="hasMath(text)" :text="text" />
                <template v-else>{{ text }}</template>
              </template>
              <span v-if="typing || waiting" class="inline-flex gap-1 text-accent-ink" role="status" :aria-label="`${character.name}正在回复`"><span class="typing-dot" /><span class="typing-dot" /><span class="typing-dot" /></span>
            </div>
          </SaidLine>
        </div>
        <slot />
      </section>
    </StageView>
  </div>
</template>

<style scoped>
.scene-shell {
  /* 面板最高多高：限高的气泡（capLine）停在它上面 */
  --panel-max: 64%;
}
.scene-art {
  position: absolute;
  inset: 0;
  display: block;
  padding: 0;
  border: 0;
  background: #000;
  cursor: zoom-in;
}
.scene-art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  /* 竖图的脸多在上面三分之一：面板盖住下半截时也看得到 */
  object-position: 50% 18%;
}
.art-enter-active,
.art-leave-active {
  transition: opacity 0.6s ease;
}
.art-enter-from,
.art-leave-to {
  opacity: 0;
}
.pill.drawing {
  flex-shrink: 0;
  color: var(--accent-ink);
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.tint {
  position: absolute;
  inset: 0;
  background: radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--tint) 18%, transparent), transparent 70%);
  pointer-events: none;
}
@supports not (background: color-mix(in srgb, red 10%, transparent)) {
  .tint {
    display: none;
  }
}
.scene-top {
  position: absolute;
  z-index: 10;
  top: calc(var(--safe-top) + 10px);
  left: 10px;
  right: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 38px;
  height: 38px;
  padding: 0 10px;
  border-radius: 99px;
  background: var(--glass);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  font-size: 14px;
}
.pill.title {
  min-width: 0;
  font-weight: 600;
}
.pill.mode {
  min-width: 0;
  max-width: 46%;
  flex-shrink: 1;
  font-size: 12.5px;
  color: var(--accent-ink);
}
.pill.mode:disabled {
  opacity: 1;
}
.pill.title > span:first-child {
  flex-shrink: 0;
  color: var(--tint);
}
.companion {
  position: absolute;
  z-index: 9;
  top: calc(var(--safe-top) + 60px);
  /* 平板、电脑：和下面的面板一样居中一列（手机上 --col-pad 是 0） */
  left: calc(12px + var(--col-pad, 0px));
  /* 场景在右上角竖着放了按钮时（戳戳乐的音乐、朗读）给它们让出位置 */
  right: calc(var(--companion-right, 12px) + var(--col-pad, 0px));
  color: inherit;
  text-decoration: none;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  animation: rise 0.3s var(--ease) both;
}
/* 气泡和点开以后那一排（SaidLine） */
.said-col {
  max-width: calc(100% - 40px);
}
.say.can {
  cursor: pointer;
}
.say {
  max-width: 100%;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
  -webkit-user-select: text;
  padding: 8px 12px;
  border-radius: 6px 16px 16px 16px;
  background: var(--glass-strong);
  border: 1px solid var(--glass-line);
  font-size: 14.5px;
  line-height: 1.55;
  box-shadow: var(--shadow-sm);
}
/* 你刚说的：面板上沿右边，右下角是尖的 */
.mine {
  position: absolute;
  z-index: 9;
  /* 这一列（手机上就是整个宽度）左边 22% 以后 */
  left: calc(var(--col-pad, 0px) + (100% - 2 * var(--col-pad, 0px)) * 0.22);
  /* 右上角竖着一列按钮长到面板上沿附近时（一起听歌）让出来 */
  right: calc(var(--mine-right, 12px) + var(--col-pad, 0px));
  display: flex;
  justify-content: flex-end;
  animation: rise 0.3s var(--ease) both;
}
.say.me {
  max-width: 100%;
  max-height: 4.8em;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: 16px 16px 6px 16px;
}
/* 上下都定住，气泡最多和这一格一样高；这一格本身不挡点击，只有气泡能点、能滚 */
.companion.capped {
  bottom: calc(var(--panel-max) + 10px);
  pointer-events: none;
}
.companion.capped .said-col {
  /* 屏幕特别矮时也留三行；点开时加上下面那一排 */
  max-height: max(100%, 70px);
}
.companion.capped .said-col.open {
  max-height: max(100%, 110px);
}
.companion.capped .say {
  flex: 0 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  pointer-events: auto;
}
.panel.fill {
  top: calc(var(--safe-top) + 58px);
  max-height: none;
  display: flex;
  flex-direction: column;
}
.companion.in-panel {
  position: static;
  flex: none;
  margin-bottom: 10px;
  animation: none;
}
.companion.in-panel .say {
  max-height: 4.8em;
  overflow-y: auto;
  padding: 6px 10px;
  font-size: 13.5px;
}
.panel {
  position: absolute;
  z-index: 8;
  /* 平板、电脑：面板居中一列，画面露在两边（手机上 --col-pad 是 0，铺满） */
  left: var(--col-pad, 0px);
  right: var(--col-pad, 0px);
  bottom: 0;
  max-height: var(--panel-max);
  overflow-y: auto;
  padding: 16px 16px calc(var(--safe-bottom) + 16px);
  border-radius: 26px 26px 0 0;
  background: var(--glass-strong);
  border-top: 1px solid var(--glass-line);
  backdrop-filter: blur(22px);
  -webkit-backdrop-filter: blur(22px);
}
.is-wide .panel {
  border-left: 1px solid var(--glass-line);
  border-right: 1px solid var(--glass-line);
}
</style>
