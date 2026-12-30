<script setup lang="ts">
import { characterPronoun } from '@app/shared';
import { showToast } from 'vant';
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, watch, type Component } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import SceneShell from '@/components/scene/SceneShell.vue';
import FlightChess from '@/components/scene/game/FlightChess.vue';
import TruthDare from '@/components/scene/game/TruthDare.vue';
import TurtleSoup from '@/components/scene/game/TurtleSoup.vue';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useKingdomStore } from '@/stores/kingdom';

/**
 * 一起游戏（设计文档 §9.11）：进来先是游戏列表，点一个进那个游戏（地址上 ?g=游戏），左上角返回回到列表。
 * - 海龟汤（components/scene/game/TurtleSoup.vue）
 * - 真心话大冒险（TruthDare.vue）
 * - 飞行棋（FlightChess.vue）
 * - 装修小屋（decor/DecorGame.vue）：捏你们俩的小人、布置一间 3D 小屋；用到 three.js，点进去时才加载。
 * - 创意工坊（workshop/WorkshopGame.vue）：和 AI 一起写小说、画画，写好画好拿给她看，听她捧场或吐槽。
 * 回到列表不结束游戏（KeepAlive）：玩到一半回列表、换个游戏，再点回来接着玩，列表上标"进行中"。
 * 这一次玩的都算这一段：离开场景页时那一段写"一起玩了…"（玩完的几局和玩到一半的）。
 */
type Game = 'soup' | 'truthdare' | 'flight' | 'decor' | 'workshop' | 'brawl' | 'kingdom';
interface GameInfo {
  id: Game;
  label: string;
  desc: string;
  icon: string;
  tone: string;
  /** 这些阶段算"进行中" */
  busy: string[];
  /** 打开后面板占满（装修要大画面，小人在屋子里；创意工坊要写字、看图），不画立绘 */
  fill?: boolean;
}
const GAMES = computed<GameInfo[]>(() => [
  { id: 'kingdom', label: '王国模拟', desc: '十八岁登基，经营王朝、群臣后宫与十二州天下', icon: 'i-lucide-crown', tone: '#d9b979', busy: ['playing'], fill: true },
  { id: 'brawl', label: '大乱斗', desc: `给角色配专属招式，和${characterPronoun(her.value)}来一场横版格斗`, icon: 'i-lucide-swords', tone: '#d9a75d', busy: ['playing', 'paused'], fill: true },
  { id: 'soup', label: '海龟汤', desc: `${characterPronoun(her.value)}出题你猜、一起猜，或者你出题${characterPronoun(her.value)}猜`, icon: 'i-lucide-puzzle', tone: '#8fb3f0', busy: ['playing'] },
  { id: 'truthdare', label: '真心话大冒险', desc: '转瓶子定谁先，轮流问、轮流做', icon: 'i-lucide-bottle-wine', tone: '#e88fa6', busy: ['spin', 'playing'] },
  { id: 'flight', label: '飞行棋', desc: '双人 128 格，走到哪一格做哪一格', icon: 'i-lucide-dice-5', tone: '#b9a3e6', busy: ['playing'] },
  { id: 'decor', label: '装修小屋', desc: '捏你们俩的小人，一起布置一间 3D 小屋', icon: 'i-lucide-sofa', tone: '#e7b46a', busy: ['playing'], fill: true },
  { id: 'workshop', label: '创意工坊', desc: `和 AI 写小说、画画，拿给${characterPronoun(her.value)}看听${characterPronoun(her.value)}捧场或吐槽`, icon: 'i-lucide-palette', tone: '#7fc8a9', busy: ['novel', 'draw'], fill: true },
]);
const COMPONENTS: Record<Game, Component> = {
  kingdom: defineAsyncComponent(() => import('@/components/scene/game/kingdom/KingdomGame.vue')),
  brawl: defineAsyncComponent(() => import('@/components/scene/game/brawl/BrawlGame.vue')),
  soup: TurtleSoup,
  truthdare: TruthDare,
  flight: FlightChess,
  // three.js 有点大：点进装修小屋才加载
  decor: defineAsyncComponent(() => import('@/components/scene/game/decor/DecorGame.vue')),
  workshop: defineAsyncComponent(() => import('@/components/scene/game/workshop/WorkshopGame.vue')),
};

const app = useAppStore();
const chars = useCharacterStore();
const chat = useChatStore();
const kingdom = useKingdomStore();
const route = useRoute();
const router = useRouter();
const her = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0]!);
const chatId = computed(() => chat.chatOfCharacter(her.value?.id)?.id ?? '');
const replying = computed(() => !!chat.streams[chatId.value]);

const game = computed<GameInfo | null>(() => GAMES.value.find((g) => g.id === route.query.g) ?? null);
/** 每个游戏自己的那句话和阶段（回列表再回来还在） */
const lines = reactive<Record<Game, string>>({ soup: '', truthdare: '', flight: '', decor: '', workshop: '', brawl: '', kingdom: '' });
const phases = reactive<Record<Game, string>>({ soup: 'menu', truthdare: 'menu', flight: 'menu', decor: 'menu', workshop: 'menu', brawl: 'menu', kingdom: 'menu' });
/** 那句话是聊天里的哪条：编辑、重做、删除了，画面上跟着变 */
const lineIds = reactive<Partial<Record<Game, string | null>>>({});
function setLine(g: Game, text: string) {
  lines[g] = text;
  lineIds[g] = null;
}
const lineId = computed(() => (game.value ? (lineIds[game.value.id] ?? null) : null));
const herLine = computed(() => {
  if (!game.value) return '';
  const text = lineId.value ? (chat.find(chatId.value, lineId.value)?.text ?? '') : lines[game.value.id];
  // 真心话大冒险她出的题在下面的卡片上，气泡里只放她说的那句；只有题目时照样显示（要点得到）
  return text.replace(/\n【(?:真心话|大冒险)】[\s\S]*$/, '');
});
// 重做你那句时她可能是新回一条：她的气泡跟着换过去
watch(
  () => chat.redone,
  (r) => {
    if (r && game.value && r.chatId === chatId.value) lineIds[game.value.id] = r.id;
  },
);
const busy = (g: GameInfo) => g.id === 'kingdom' ? kingdom.runs.some(r => !r.result) : g.busy.includes(phases[g.id]);

const notConnected = ref('');
function fail(r: { reason: string; notConnected?: boolean }) {
  if (r.notConnected) notConnected.value = r.reason;
  else showToast(r.reason);
}

function open(g: Game) {
  void router.push({ query: { ...route.query, g } });
}
/** 回列表：从列表点进来的就退一步（系统返回键也是这样），直接打开某个游戏的换成列表 */
function backToList() {
  const back: unknown = window.history.state?.back;
  const fromList = typeof back === 'string' && back.split('?')[0] === route.path && !/[?&]g=/.test(back);
  if (import.meta.env.MODE !== 'preview' && fromList) router.back();
  else {
    const { g: _g, ...rest } = route.query;
    void router.replace({ query: rest });
  }
}

/** 这一次玩完的几局，和玩到一半的（真心话大冒险、飞行棋、装修）：离开时那一段写"一起玩了…" */
const played = ref<string[]>([]);
const progress = reactive<Partial<Record<Game, string | null>>>({});
onMounted(() => {
  if (!her.value) return;
  chat.setLeaveSummary(her.value.id, () => {
    const all = [...played.value, ...Object.values(progress).filter((s): s is string => !!s)];
    return all.length ? `一起玩了${all.join('、')}` : undefined;
  });
});
onBeforeUnmount(() => {
  // 离开时那一段的总结已经在离开前取走了（ScenePage 的 onBeforeRouteLeave）
  if (her.value) chat.setLeaveSummary(her.value.id, null);
});
</script>

<template>
  <div v-if="game?.id === 'kingdom' || !her" class="page kingdom-shell" data-page="scene-game">
    <header v-if="!game" class="kingdom-top"><button type="button" aria-label="返回游戏列表" @click="router.push(app.mapPath)"><span class="i-lucide-chevron-left" /></button><h1>一起游戏</h1></header>
    <component v-if="game?.id === 'kingdom'" :is="COMPONENTS.kingdom" v-model:line="lines.kingdom" v-model:phase="phases.kingdom" @exit="backToList" @progress="(s: string | null) => (progress.kingdom = s)" @done="(s: string) => played.push(s)" @fail="fail" />
    <div v-else class="solo-menu"><p>从十八岁起，写下四十二年的王朝故事。</p><button type="button" class="game press" data-game="kingdom" @click="open('kingdom')"><span class="i-lucide-crown" /><span class="name">王国模拟</span><span class="desc">不加入聊天角色也能开局</span></button></div>
  </div>
  <SceneShell
    v-if="her"
    v-show="game?.id !== 'kingdom'"
    scene-id="game"
    pose="sit"
    :line="herLine"
    :line-id="lineId"
    :typing="!!game && replying && !herLine"
    :title="game?.label"
    :fill="!!game?.fill"
    :hide-figure="!!game?.fill"
    :cap-line="game?.id === 'truthdare'"
    :back="game ? backToList : null"
  >
    <div v-if="notConnected" class="notice">
      <span class="i-lucide-plug-zap shrink-0" />
      <span class="flex-1 min-w-0">{{ notConnected }}</span>
      <button class="text-accent-ink shrink-0" @click="router.push('/me/api?feature=game')">去设置</button>
    </div>

    <KeepAlive>
      <component
        :is="COMPONENTS[game.id]"
        v-if="game && game.id !== 'kingdom'"
        :key="game.id"
        :line="lines[game.id]"
        :line-id="lineIds[game.id] ?? null"
        @update:line="(t: string) => setLine(game!.id, t)"
        @update:line-id="(id: string | null) => (lineIds[game!.id] = id)"
        v-model:phase="phases[game.id]"
        @fail="fail"
        @progress="(s: string | null) => (progress[game!.id] = s)"
        @done="(s: string) => played.push(s)"
      />
    </KeepAlive>

    <!-- 游戏列表 -->
    <template v-if="!game">
      <div class="text-[15px] font-600">玩点什么？</div>
      <div class="text-[12.5px] text-ink-3 mt-0.5">点一个开始；玩到一半回来换一个，回去还能接着玩</div>
      <div class="games">
        <button v-for="g in GAMES" :key="g.id" type="button" class="game press" :style="{ '--tone': g.tone }" :data-game="g.id" @click="open(g.id)">
          <span class="icon"><span :class="g.icon" /></span>
          <span class="name">{{ g.label }}</span>
          <span class="desc">{{ g.desc }}</span>
          <span v-if="busy(g)" class="badge">进行中</span>
        </button>
      </div>
    </template>
  </SceneShell>
</template>

<style scoped>
.kingdom-shell { padding: 0; background: #28362f; }
.kingdom-top { padding: calc(var(--safe-top) + 10px) 16px 0; display: flex; align-items: center; gap: 10px; margin-bottom: 18px; flex: none; }
.kingdom-top button { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 12px; background: var(--panel); font-size: 20px; }
.kingdom-top h1 { margin: 0; font-size: 15px; font-weight: 600; }
.solo-menu { padding: 16px; background: var(--bg); flex: 1; }
.solo-menu p { font-size: 14px; color: var(--ink-2); margin: 0 0 18px; }
.solo-menu .game { width: 100%; }
.notice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 12.5px;
}
.games {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
}
.game {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
  padding: 12px;
  border-radius: 18px;
  background: var(--panel);
  border: 1px solid var(--border);
  text-align: left;
}
.icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  margin-bottom: 4px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--tone) 22%, transparent);
  color: var(--tone);
  font-size: 20px;
}
@supports not (background: color-mix(in srgb, red 10%, transparent)) {
  .icon {
    background: var(--accent-soft);
  }
}
.name {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--ink);
}
.desc {
  font-size: 12px;
  line-height: 1.45;
  color: var(--ink-3);
}
.badge {
  position: absolute;
  top: 10px;
  right: 10px;
  padding: 1px 8px;
  border-radius: 99px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 11px;
}
</style>
