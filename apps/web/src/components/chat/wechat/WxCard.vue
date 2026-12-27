<script setup lang="ts">
import { characterPronoun, getScene, type Character, type MessagePart, type SceneId } from '@app/shared';
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import AssetImg from '@/components/common/AssetImg.vue';
import RichText from '@/components/common/RichText.vue';
import { usePartCard } from '@/composables/usePartCard';
import { clock } from '@/utils/time';
import VideoPicker from '../VideoPicker.vue';

/**
 * 对话专注主题里"一起做"的各种卡片：都是同一种微信分享卡——上面标题，左边几行灰字，右边一张小图，
 * 细线下面写是哪个模块；要你回应的（邀请、来约会）最下面多一排按钮。画的图不放在卡片里，另外一张张发（WxMessage）。
 */
const props = defineProps<{ part: MessagePart; character: Character; mine: boolean }>();
const emit = defineEmits<{ (e: 'open-music', part: MessagePart): void; (e: 'answer-date', ok: boolean): void }>();
const router = useRouter();
const {
  MEAL, mealHow, datePicks, previewPhoto, previewWork, previewMealPhoto, toys, connectToys,
  invite, answerInvite, picking, searching, searchError, hits, chooseVideo, watchWithoutLink,
} = usePartCard(props);

interface Card {
  title: string;
  lines: string[];
  /** 一句引用（划的句子、临别的话），里面可能有公式 */
  quote?: string;
  icon: string;
  tone: string;
  /** 右边放真的图：封面、饭照 */
  photo?: { key?: string | null; url?: string; open?: () => void };
  /** 哪个模块 */
  from: { name: string; icon: string };
  /** 细线下面靠右的一句（已答应、手表……） */
  state?: string;
  /** 点整张卡片 */
  open?: () => void;
  actions?: { label: string; main?: boolean; disabled?: boolean; run: () => void }[];
}
const scene = (id: SceneId) => {
  const s = getScene(id);
  return { icon: s.icon, tone: s.tint, from: { name: s.name, icon: s.icon } };
};
const dot = (...bits: (string | false | null | undefined | 0)[]) => bits.filter(Boolean).join(' · ');

const card = computed((): Card | null => {
  const p = props.part;
  const ta = characterPronoun(props.character);
  switch (p.type) {
    case 'music':
      return { ...scene('music'), title: p.title, lines: [p.artist], ...(p.cover ? { photo: { url: p.cover } } : {}), state: '网易云音乐', open: () => emit('open-music', p) };
    case 'invite': {
      const i = invite.value;
      if (!i) return null;
      const base = { title: i.title, lines: [i.sub], icon: i.icon, tone: i.tone, from: { name: i.head, icon: i.icon } };
      if (p.answer === 'yes') return { ...base, state: '已答应，点开再去', open: () => answerInvite(true) };
      if (p.answer === 'no') return { ...base, state: '这次没去' };
      if (props.mine) return base;
      return { ...base, actions: [{ label: '下次吧', run: () => answerInvite(false) }, { label: i.yes, main: true, run: () => answerInvite(true) }] };
    }
    case 'date':
      if (p.status === 'memory') {
        return { ...scene('date'), title: `约会回忆 · ${p.place}`, lines: [dot(p.when, p.turns && `走了 ${p.turns} 段`, p.minutes && `${p.minutes} 分钟`), datePicks.value].filter(Boolean), ...(p.farewell ? { quote: p.farewell } : {}) };
      }
      return {
        ...scene('date'),
        title: `一起去${p.place}`,
        lines: [p.when],
        from: { name: '约会邀请', icon: getScene('date').icon },
        ...(p.status === 'accepted' ? { state: '已答应' } : p.status === 'declined' ? { state: '这次没去' } : {}),
        ...(p.status === 'invite' && !props.mine ? { actions: [{ label: '再想想', run: () => emit('answer-date', false) }, { label: '答应', main: true, run: () => emit('answer-date', true) }] } : {}),
      };
    case 'toy':
      return {
        ...scene('heart'),
        title: p.text,
        lines: [toys.ready ? `连着玩具，读到这里时执行` : toys.live ? '模拟模式，没有真的玩具' : '玩具没连上，没有执行'],
        actions: toys.live
          ? [{ label: '停下', run: () => void toys.stopAll() }, { label: '再来一次', main: true, run: () => void toys.apply(p.command, 'you') }]
          : [{ label: '设置', run: () => void router.push('/scene/heart') }, { label: toys.status === 'connecting' ? '连接中…' : '连接玩具', main: true, disabled: toys.status === 'connecting', run: () => void connectToys() }],
      };
    case 'workout':
      return {
        ...scene('exercise'),
        title: p.mode === 'plan' && p.plan ? p.plan.title : dot(p.sport, p.distanceKm != null && `${p.distanceKm} 公里`),
        lines: [
          dot(`用时 ${clock(p.durationSec)}`, p.plan && `动作 ${p.plan.done}/${p.plan.total}`),
          dot(p.pace && p.distanceKm && `配速 ${p.pace}`, p.kcal && `${p.kcal} 千卡`, p.steps && `${p.steps.toLocaleString('zh-CN')} 步`),
          p.heartRate?.avg ? `平均心率 ${p.heartRate.avg}${p.heartRate.max ? `，最高 ${p.heartRate.max}` : ''}` : '',
        ].filter(Boolean),
        ...(p.source === 'watch' ? { state: p.watch?.device || '手表' } : {}),
      };
    case 'chore':
      return { ...scene('home'), title: `${p.status === 'done' ? '做完了' : '晚点再做'}：${p.name}`, lines: [dot(p.minutes && `做了 ${p.minutes} 分钟`, p.later && `${p.status === 'done' ? '之前拖' : '拖'}了 ${p.later} 次`), p.note ?? ''].filter(Boolean) };
    case 'meal':
      return {
        ...scene('meal'),
        title: p.food,
        lines: [dot(MEAL[p.meal] ?? '一顿饭', mealHow.value), dot(p.herMeal && `${props.character.pronoun}吃的${p.herMeal}`, p.cheers && `碰了 ${p.cheers} 次杯`)].filter(Boolean),
        ...(p.photo ? { photo: { key: p.photo, open: () => void previewMealPhoto() } } : {}),
      };
    case 'read':
      return { ...scene('read'), title: `《${p.title}》`, lines: [p.chapter, dot(`全书 ${p.progress}%`, p.notes && `${p.notes} 条批注`)].filter(Boolean), ...(p.quote ? { quote: p.quote } : {}) };
    case 'watch':
      return {
        ...scene('watch'),
        title: `《${p.title}》`,
        lines: [`一起看了 ${p.minutes} 分钟`, dot(p.yourScore && `你 ${p.yourScore}/5`, p.herScore && `${props.character.pronoun} ${p.herScore}/5`), ...(p.highlights ?? []).map((h) => `「${h}」`)].filter(Boolean),
        ...(p.link ? { state: '打开原片', open: () => void window.open(p.link, '_blank', 'noopener,noreferrer') } : {}),
      };
    case 'study':
      return {
        ...scene('study'),
        title: `专注了 ${p.minutes} 分钟`,
        lines: [
          dot(!p.timer || p.timer === 'pomodoro' ? `${p.pomodoros} 个番茄` : p.timer === 'countdown' ? '倒计时' : '正计时', p.together === false && '各自专注'),
          dot(p.tasks?.length && `完成 ${p.tasks.filter((t) => t.done).length}/${p.tasks.length} 个任务`, p.promise && `约定${p.promise.kept ? '做到了' : '没做到'}`),
          p.diary ?? '',
        ].filter(Boolean),
      };
    case 'gift':
      return { title: p.name, lines: [`送给${props.mine ? ta : '你'}的礼物`], icon: 'i-lucide-gift', tone: '#f2a65a', from: { name: '礼物', icon: 'i-lucide-gift' } };
    case 'game': {
      const g = scene('game');
      const from = (name: string, icon: string) => ({ ...g, icon, from: { name: `${g.from.name} · ${name}`, icon: g.from.icon } });
      switch (p.game) {
        case 'brawl':
          return { ...from('大乱斗', 'i-lucide-swords'), title: p.result.winner === 'draw' ? '平局' : `${p.result.winner === 'you' ? p.result.you : p.result.opponent}获胜`, lines: [`${p.result.you} vs ${p.result.opponent}，${p.result.seconds} 秒`, `造成 ${p.result.damage} 伤害，最高 ${p.result.combo} 连击`] };
        case 'truthdare': {
          const tally = (who: string, t: typeof p.you) => `${who}：真心话 ${t.truth}，大冒险 ${t.dare}${t.skipped ? `，认罚 ${t.skipped}` : ''}`;
          return { ...from('真心话大冒险', 'i-lucide-bottle-wine'), title: `玩了 ${p.rounds} 轮${p.level ? ` · ${p.level}` : ''}`, lines: [tally('你', p.you), tally(props.character.pronoun, p.her)] };
        }
        case 'decor':
          return { ...from('装修小屋', 'i-lucide-sofa'), title: p.room, lines: [`现在摆了 ${p.items} 件`, dot(p.added && `这次添了 ${p.added} 件`, p.herAdded && `${props.character.pronoun}放了 ${p.herAdded} 件`)].filter(Boolean), ...(p.photo ? { photo: { key: p.photo, open: () => void previewPhoto() } } : {}) };
        case 'workshop':
          return {
            ...from('创意工坊', p.kind === 'image' ? 'i-lucide-palette' : 'i-lucide-feather'),
            title: p.kind === 'image' ? `「${p.title}」` : `《${p.title}》`,
            lines: [p.kind === 'image' ? '一张画' : (p.chapter ?? '小说'), p.excerpt ? `${p.excerpt}…` : ''].filter(Boolean),
            ...(p.verdict ? { state: `想听${p.verdict === 'cheer' ? '夸' : '吐槽'}` } : {}),
            ...(p.photo ? { photo: { key: p.photo, open: () => void previewWork() } } : {}),
          };
        case 'flight':
          return { ...from('飞行棋', 'i-lucide-dice-5'), title: p.board, lines: [dot(`掷了 ${p.turns} 次骰子`, p.winner && `${p.winner === 'you' ? '你' : props.character.pronoun}先到终点`), `你第 ${p.you} 格，${props.character.pronoun}第 ${p.her} 格，共 ${p.size} 格`] };
        default:
          return { ...from('海龟汤', 'i-lucide-puzzle'), title: `《${p.title}》`, lines: [dot({ solved: '猜出来了', partial: '猜对了一半', 'gave-up': '认输了' }[p.result], `问了 ${p.questions} 个问题`, p.hints && `提示 ${p.hints} 次`), p.truth ? `汤底：${p.truth}` : ''].filter(Boolean) };
      }
    }
    default:
      return null;
  }
});
/** 点卡片：有图的看大图，能去的就去 */
const tap = computed(() => card.value?.open ?? card.value?.photo?.open);
</script>

<template>
  <div v-if="card" class="wx-bubble wx-card" :data-card="part.type">
    <component :is="tap ? 'button' : 'div'" :type="tap ? 'button' : undefined" class="main" @click="tap?.()">
      <span class="title">{{ card.title }}</span>
      <span class="body">
        <span class="desc">
          <span v-for="(l, i) in card.lines" :key="i">{{ l }}</span>
          <span v-if="card.quote">「<RichText :text="card.quote" />」</span>
        </span>
        <span class="thumb" :style="{ background: card.tone }">
          <AssetImg v-if="card.photo" :asset-key="card.photo.key" :url="card.photo.url" :alt="card.title" />
          <span v-else :class="card.icon" />
        </span>
      </span>
      <span class="foot"><span :class="card.from.icon" />{{ card.from.name }}<span v-if="card.state" class="state">{{ card.state }}</span></span>
    </component>
    <div v-if="card.actions" class="acts">
      <button v-for="a in card.actions" :key="a.label" type="button" :class="{ go: a.main }" :disabled="a.disabled" @click="a.run()">{{ a.label }}</button>
    </div>
    <VideoPicker v-if="part.type === 'invite' && part.kind === 'watch'" v-model:show="picking" :title="part.title" :searching="searching" :error="searchError" :hits="hits" @choose="chooseVideo" @without-link="watchWithoutLink" />
  </div>
</template>

<style scoped>
.wx-card {
  width: 380px;
  padding: 0;
  white-space: normal;
}
.main {
  display: block;
  width: 100%;
  padding: 11px 12.5px 0;
  border-radius: 4px;
  text-align: left;
}
button.main:active,
.acts button:active {
  background: color-mix(in srgb, currentColor 7%, transparent);
}
.title {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: 17.6px;
  line-height: 1.3;
}
.body {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 6px;
}
.desc {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  color: var(--ink-2);
  font-size: 14.3px;
  line-height: 1.35;
}
.thumb {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 51px;
  height: 51px;
  overflow: hidden;
  border-radius: 3px;
  color: #fff;
  font-size: 26px;
}
.foot {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 9px;
  padding: 6px 0;
  border-top: 0.5px solid color-mix(in srgb, currentColor 14%, transparent);
  color: var(--ink-3);
  font-size: 12.5px;
  line-height: 1.3;
}
.state {
  margin-left: auto;
  padding-left: 8px;
}
.acts {
  display: flex;
  border-top: 0.5px solid color-mix(in srgb, currentColor 14%, transparent);
}
.acts button {
  flex: 1;
  height: 42px;
  color: var(--ink-2);
  font-size: 16px;
}
.acts button + button {
  border-left: 0.5px solid color-mix(in srgb, currentColor 14%, transparent);
}
.acts .go {
  color: var(--wx-link, var(--accent-ink));
  font-weight: 500;
}
</style>
