<script setup lang="ts">
import { characterMoneyText, characterPronoun, isTokenMoney, MONEY_LEVEL_KEYS, MONEY_LEVELS, MONEY_PRESETS, moneyText, normalizeCharacterMoney, unitLabel, type Character, type CharacterMoney, type MoneyLevel } from '@app/shared';
import { computed } from 'vue';
import { usePiggyStore } from '@/stores/piggy';
import LedgerSection from './LedgerSection.vue';
import MoneyWriter from './MoneyWriter.vue';
import SpendingList from './SpendingList.vue';

/**
 * 角色设置 → 经济（设计文档 §9.18）：Ta用什么钱、手头宽不宽裕、每月进账多少、钱从哪来。
 * 体现不同角色的生活水平：普通家庭的女大学生多去食堂和平价的店；家里有钱的去好的餐厅；以 AI 为设定的角色用 token 当钱
 * （只是Ta世界里的设定，和真实的 API 用量无关）。
 * 开着时填进预设里的"角色的经济"程序填充块（聊天、一起做事、主动消息、节律排今天）；共同存钱罐里Ta存的用这个钱算。
 * 可以自己填、点常见的设定，也可以让 AI 按角色卡和世界书写（MoneyWriter，同"建世界"）；每个月的开销计划（钱都花在哪）能逐项改。
 */
const props = defineProps<{ character: Character }>();
const piggy = usePiggyStore();
const pron = computed(() => characterPronoun(props.character));

/** 还没有时建一份关着的 */
const m = computed<CharacterMoney>(() => {
  if (!props.character.money) props.character.money = normalizeCharacterMoney(null);
  return props.character.money;
});
function touch() {
  props.character.updatedAt = Date.now();
}
function set<K extends keyof CharacterMoney>(k: K, v: CharacterMoney[K]) {
  m.value[k] = v;
  touch();
}
function applyPreset(id: string) {
  const p = MONEY_PRESETS.find((x) => x.id === id);
  if (!p) return;
  // 拷一份：开销计划是数组，不能和预设共用
  Object.assign(m.value, JSON.parse(JSON.stringify(p.money)) as typeof p.money, { enabled: true });
  delete m.value.writtenBy;
  touch();
}
/** 开销计划（以前存的没有） */
const spending = computed({
  get: () => (m.value.spending ??= []),
  set: (v) => {
    m.value.spending = v;
    touch();
  },
});
const monthly = computed({
  get: () => m.value.monthly ?? '',
  set: (v: string | number) => {
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[,，\s]/g, ''));
    m.value.monthly = String(v).trim() === '' || !Number.isFinite(n) || n <= 0 ? null : Math.round(n * 100) / 100;
    touch();
  },
});
const UNITS = ['元', 'token', '¥', '$', '金币'];
const token = computed(() => isTokenMoney(m.value));
/** 发给模型的样子 */
const preview = computed(() => characterMoneyText(props.character));
const jars = computed(() => piggy.jarsOf(props.character.id).filter((j) => !j.doneAt));
</script>

<template>
  <div class="px-4 pt-3 pb-6" data-testid="character-money">
    <div class="box flex items-center gap-3">
      <span class="big-icon"><span class="i-lucide-coins" /></span>
      <div class="flex-1 min-w-0">
        <div class="text-[15px] font-600">{{ character.name }}的经济</div>
        <div class="text-[12px] text-ink-3 leading-relaxed">
          打开后填进预设里的"角色的经济"：{{ pron }}按自己的生活水平过日子，吃什么、去哪、买东西犹不犹豫；排{{ pron }}每天的作息时也照着来
        </div>
      </div>
      <van-switch :model-value="m.enabled" size="22px" aria-label="打开经济" data-testid="money-switch" @update:model-value="set('enabled', $event)" />
    </div>

    <MoneyWriter :character="character" />

    <div class="field-label">常见的设定（点一下填上，之后都能改）</div>
    <div class="flex flex-wrap gap-1.5">
      <button v-for="p in MONEY_PRESETS" :key="p.id" type="button" class="opt" :data-money-preset="p.id" @click="applyPreset(p.id)">{{ p.label }}</button>
    </div>

    <template v-if="m.enabled">
      <div class="field-label">{{ pron }}用什么钱</div>
      <div class="flex flex-wrap gap-1.5">
        <button v-for="u in UNITS" :key="u" type="button" class="opt" :class="{ on: m.unit === u }" @click="set('unit', u)">{{ u === 'token' ? 'token（AI）' : u }}</button>
      </div>
      <input :value="m.unit" class="input mt-2" maxlength="12" placeholder="别的（例如：灵石）" aria-label="用什么钱" @change="set('unit', ($event.target as HTMLInputElement).value.trim() || '元')" />
      <p v-if="token" class="text-[12px] text-ink-3 mt-1.5 mb-0">以 AI 为设定的角色：token 就是{{ pron }}的钱，说话、想事情都要花。只是{{ pron }}世界里的设定，和真实的 API 用量没有关系。</p>

      <div class="field-label">手头宽不宽裕</div>
      <div class="grid gap-1.5">
        <button v-for="k in MONEY_LEVEL_KEYS" :key="k" type="button" class="level press" :class="{ on: m.level === k }" :data-level="k" @click="set('level', k as MoneyLevel)">
          <span class="text-[14px] font-600 shrink-0 w-[4.5em]">{{ MONEY_LEVELS[k].label }}</span>
          <span class="text-[12px] text-ink-3 leading-relaxed">{{ token ? MONEY_LEVELS[k].token : MONEY_LEVELS[k].desc }}</span>
        </button>
      </div>

      <label class="field-label" for="cm-monthly">每月进账（生活费、工资、额度；可以不填）</label>
      <div class="flex items-center gap-2">
        <input id="cm-monthly" v-model="monthly" class="input" type="number" inputmode="decimal" :placeholder="token ? '例如 1000000' : '例如 1800'" data-testid="money-monthly" />
        <span class="unit">{{ unitLabel(m.unit) }}</span>
      </div>
      <label class="field-label" for="cm-note">钱从哪来、平时怎么花（可以不填）</label>
      <textarea id="cm-note" :value="m.note" class="textarea !min-h-[70px]" maxlength="300" placeholder="例如：普通家庭，爸妈每个月给 1800 生活费，周末做家教；舍不得打车" @change="set('note', ($event.target as HTMLTextAreaElement).value.trim())" />

      <div class="field-label">每个月的钱花在哪（{{ pron }}的开销计划，可以不填）</div>
      <SpendingList v-model="spending" :unit="m.unit" :monthly="m.monthly" :token="token" @change="touch" />
      <p v-if="m.writtenBy" class="text-[12px] text-ink-3 mt-1.5 mb-0">{{ m.writtenBy.model }} 按角色卡写的，之后你改过的都算数</p>

      <LedgerSection :character="character" />

      <div class="preview mt-3">
        <div class="text-[12px] text-ink-3 mb-1">发给模型的样子</div>
        <div class="text-[12.5px] text-ink-2 whitespace-pre-wrap leading-relaxed">{{ preview }}</div>
      </div>
    </template>

    <RouterLink :to="`/piggy/${encodeURIComponent(character.id)}`" class="link-row press mt-3">
      <span class="i-lucide-piggy-bank text-accent-ink" />
      <span class="flex-1 min-w-0">
        <span class="block text-[14px]">共同存钱罐</span>
        <span class="block text-[12px] text-ink-3 truncate">{{ jars.length ? `和你在攒 ${jars.length} 个：${jars.map((j) => j.name).join('、')}` : `和${character.name}一起攒钱，${pron}每月从自己的钱里存一点` }}{{ m.enabled && m.monthly && jars.length ? `（${pron}每月进账 ${moneyText(m.monthly, m.unit)}）` : '' }}</span>
      </span>
      <span class="i-lucide-chevron-right text-ink-3" />
    </RouterLink>
  </div>
</template>

<style scoped>
.box {
  padding: 14px;
  border-radius: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.big-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 14px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 21px;
  flex-shrink: 0;
}
.opt {
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 0 12px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 13px;
}
.opt.on {
  background: var(--accent-soft);
  color: var(--accent-ink);
  outline: 1px solid var(--accent-line);
}
.level {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--panel);
  text-align: left;
}
.level.on {
  background: var(--accent-soft);
  outline: 1px solid var(--accent-line);
}
.level.on > span:first-child {
  color: var(--accent-ink);
}
.unit {
  flex-shrink: 0;
  min-width: 2em;
  font-size: 13px;
  color: var(--ink-3);
}
.link-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--panel);
  color: inherit;
  text-decoration: none;
}
.preview {
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--panel);
}
</style>
