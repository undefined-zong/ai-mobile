<script setup lang="ts">
import { characterPronoun, isTokenMoney, MONEY_LEVEL_KEYS, MONEY_LEVELS, type Character, type CharacterMoney, type MoneySpend } from '@app/shared';
import { showToast } from 'vant';
import { computed, ref } from 'vue';
import ErrorDetails from '@/components/common/ErrorDetails.vue';
import { useAiStore } from '@/stores/ai';
import { useLibraryStore } from '@/stores/library';
import { useRhythmStore } from '@/stores/rhythm';
import SpendingList from './SpendingList.vue';

/**
 * 让 AI 写Ta的钱（节律预设的 build-money 任务，「节律」的 API；同"建世界"、写外观 tags 的做法）：
 * 从角色卡、世界书（有小世界时也看）里推出Ta用什么钱、生活水平、每月进账、钱从哪来，和每个月的开销计划（钱都花在哪）。
 * 先给你看、都能改，"就用这个"才存到角色上（顺带打开"钱"）。
 */
const props = defineProps<{ character: Character }>();
const rhythm = useRhythmStore();
const ai = useAiStore();
const pron = computed(() => characterPronoun(props.character));
const status = computed(() => ai.status('rhythm'));
const presetName = computed(() => useLibraryStore().presetForUse('rhythm', props.character)?.name ?? '');
const has = computed(() => !!props.character.money?.spending?.length || !!props.character.money?.writtenBy);

type Draft = Omit<CharacterMoney, 'enabled' | 'writtenBy' | 'spending'> & { spending: MoneySpend[]; model: string };
const draft = ref<Draft | null>(null);
const busy = computed(() => rhythm.busy[props.character.id] === 'money');
const error = ref<{ reason: string; detail: string } | null>(null);

async function ask() {
  if (busy.value) return;
  error.value = null;
  const r = await rhythm.buildMoney(props.character.id);
  if (!r.ok) {
    error.value = { reason: r.reason, detail: r.detail ?? r.reason };
    return;
  }
  const money = JSON.parse(JSON.stringify(r.value.money)) as typeof r.value.money;
  draft.value = { ...money, spending: money.spending ?? [], model: r.value.model };
}
const monthly = computed({
  get: () => draft.value?.monthly ?? '',
  set: (v: string | number) => {
    if (!draft.value) return;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[,，\s]/g, ''));
    draft.value.monthly = String(v).trim() === '' || !Number.isFinite(n) || n <= 0 ? null : Math.round(n * 100) / 100;
  },
});
const token = computed(() => !!draft.value && isTokenMoney(draft.value));

function use() {
  const d = draft.value;
  if (!d) return;
  const { model, ...money } = d;
  props.character.money = { ...money, unit: money.unit.trim() || '元', spending: money.spending.filter((x) => x.name.trim()), enabled: true, writtenBy: { model, at: Date.now() } };
  props.character.updatedAt = Date.now();
  draft.value = null;
  showToast(`${props.character.name}的钱存好了`);
}
</script>

<template>
  <div class="mw">
    <div v-if="!draft" class="flex items-center flex-wrap gap-2">
      <van-button size="small" round :type="has ? 'default' : 'primary'" :loading="busy" loading-text="在写…" :disabled="!status.live" data-testid="money-ai" @click="ask">
        <span class="i-lucide-sparkles mr-1" />{{ has ? '让 AI 按角色卡重写' : '让 AI 按角色卡写' }}
      </van-button>
      <span class="text-[12px] text-ink-3 flex-1 min-w-[10em]">从角色卡、世界书里推出{{ pron }}的家境、钱从哪来、每个月的钱花在哪</span>
    </div>
    <p v-if="!status.live && !draft" class="mw-note">
      写{{ pron }}的钱用「节律」的 API（{{ status.reason }}）。<RouterLink to="/me/api?feature=rhythm" class="text-accent-ink">去设置</RouterLink>
    </p>
    <ErrorDetails v-if="error" :title="error.reason" :detail="error.detail" max-height="30vh" class="mt-2" />

    <div v-if="draft" class="mw-card" data-testid="money-ai-preview">
      <div class="text-[14px] font-600">AI 写的{{ character.name }}的钱（都能改）</div>
      <div class="grid grid-cols-[1fr_1fr] gap-x-2">
        <div>
          <label class="field-label" for="mw-unit">用什么钱</label>
          <input id="mw-unit" v-model="draft.unit" class="input" maxlength="12" />
        </div>
        <div>
          <label class="field-label" for="mw-monthly">每月进账</label>
          <input id="mw-monthly" v-model="monthly" class="input num" type="number" inputmode="decimal" />
        </div>
      </div>
      <div class="field-label">生活水平</div>
      <div class="flex flex-wrap gap-1.5">
        <button v-for="k in MONEY_LEVEL_KEYS" :key="k" type="button" class="opt" :class="{ on: draft.level === k }" @click="draft.level = k">{{ MONEY_LEVELS[k].label }}</button>
      </div>
      <p class="text-[12px] text-ink-3 mt-1.5 mb-0 leading-relaxed">{{ token ? MONEY_LEVELS[draft.level].token : MONEY_LEVELS[draft.level].desc }}</p>
      <label class="field-label" for="mw-note">钱从哪来、平时怎么花</label>
      <textarea id="mw-note" v-model="draft.note" class="textarea !min-h-[64px]" maxlength="300" />
      <div class="field-label">每个月的钱花在哪</div>
      <SpendingList v-model="draft.spending" :unit="draft.unit" :monthly="draft.monthly" :token="token" />
      <div class="text-[12px] text-ink-3 mt-2">{{ draft.model }} 写的，按节律预设「{{ presetName }}」</div>
      <div class="flex gap-2 mt-2.5">
        <van-button round block size="small" :loading="busy" @click="ask">再写一次</van-button>
        <van-button round block size="small" type="primary" data-testid="money-ai-use" @click="use">就用这个</van-button>
      </div>
      <button type="button" class="mw-skip" @click="draft = null">先不用</button>
    </div>
  </div>
</template>

<style scoped>
.mw {
  margin-top: 12px;
}
.mw-note {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--ink-3);
}
.mw-card {
  margin-top: 10px;
  padding: 12px;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid var(--accent-line);
}
.mw-skip {
  display: block;
  margin: 8px auto 0;
  font-size: 12.5px;
  color: var(--ink-3);
}
.opt {
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 11px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 12.5px;
}
.opt.on {
  background: var(--accent-soft);
  color: var(--accent-ink);
  outline: 1px solid var(--accent-line);
}
</style>
