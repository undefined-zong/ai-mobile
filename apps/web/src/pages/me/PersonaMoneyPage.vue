<script setup lang="ts">
import { CURRENCY_PRESETS, dailyFood, moneyText, unitLabel, type BudgetSettings } from '@app/shared';
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import PageHeader from '@/layouts/PageHeader.vue';
import { useAppStore } from '@/stores/app';
import { useHealthStore } from '@/stores/health';
import { usePersonaStore } from '@/stores/personas';

/**
 * 人设 → 钱和预算（设计文档 §9.18）：每个月能花多少、其中吃饭多少、补一句。
 * - 「健康计划」排饭时照它挑价位：一天的饭钱不超过每天的预算，外食挑价位合适的店，每顿写大概多少钱；
 * - 开着"让Ta知道"时，聊天、一起做事、主动消息里Ta也知道你这个月的预算（"家务和健康"那一块），按对话预设"钱：你怎么反应"来；
 * - 共同存钱罐（和Ta一起攒钱）入口也在这里。
 * 存在本机（人设上），同步时跟着人设走。
 */
const route = useRoute();
const store = usePersonaStore();
const persona = computed(() => store.byId(route.params.id as string) ?? store.defaultPersona);
const b = computed(() => store.budget(persona.value));
const app = useAppStore();
function touch() {
  store.touch(persona.value);
}

type NumKey = 'monthly' | 'food';
/** 数字输入框：清空 = 不填（null） */
function numModel(k: NumKey) {
  return computed({
    get: () => b.value[k] ?? '',
    set: (v: string | number) => {
      const n = typeof v === 'number' ? v : Number(String(v).replace(/[,，\s]/g, ''));
      b.value[k] = String(v).trim() === '' || !Number.isFinite(n) || n <= 0 ? null : Math.round(n * 100) / 100;
      touch();
    },
  });
}
const monthly = numModel('monthly');
const food = numModel('food');
const today = computed(() => useHealthStore().today());
const perDay = computed(() => dailyFood(b.value, today.value));
const foodShare = computed(() => (b.value.monthly && b.value.food ? Math.round((b.value.food / b.value.monthly) * 100) : null));

function setCurrency(c: string) {
  b.value.currency = c;
  touch();
}
function setField<K extends keyof BudgetSettings>(k: K, v: BudgetSettings[K]) {
  b.value[k] = v;
  touch();
}
</script>

<template>
  <div class="page" data-page="persona-money">
    <PageHeader title="钱和预算" :subtitle="`${persona.name} · 健康计划排饭照它挑价位`" fallback="/me/personas" />
    <div class="page-scroll pb-8">
      <div class="mx-4 mt-3 card-box flex items-center gap-3">
        <span class="big-icon"><span class="i-lucide-wallet" /></span>
        <div class="flex-1 min-w-0">
          <div class="text-[15px] font-600">打开钱和预算</div>
          <div class="text-[12px] text-ink-3 leading-relaxed">「健康计划」排饭照着预算来：外食挑价位合适的店，每顿写大概多少钱，一天的饭钱不超支</div>
        </div>
        <van-switch v-model="b.enabled" size="22px" data-testid="budget-switch" @change="touch" />
      </div>

      <template v-if="b.enabled">
        <div class="group-title">用什么钱</div>
        <div class="mx-4 card-box">
          <div class="flex flex-wrap gap-1.5">
            <button v-for="c in CURRENCY_PRESETS" :key="c" type="button" class="opt" :class="{ on: b.currency === c }" @click="setCurrency(c)">{{ c }}</button>
          </div>
          <input :value="b.currency" class="input mt-2.5" placeholder="别的（例如：韩元）" aria-label="货币" maxlength="8" @change="setCurrency(($event.target as HTMLInputElement).value.trim() || '元')" />
        </div>

        <div class="group-title">每个月</div>
        <div class="mx-4 card-box">
          <label class="field-label !mt-0" for="b-monthly">能花多少（房租、话费这类固定的以外；可以不填）</label>
          <div class="flex items-center gap-2">
            <input id="b-monthly" v-model="monthly" class="input" type="number" inputmode="decimal" placeholder="例如 3000" data-testid="budget-monthly" />
            <span class="unit">{{ unitLabel(b.currency) }}</span>
          </div>
          <label class="field-label" for="b-food">其中吃饭（可以不填：按每月能花的估一个比例）</label>
          <div class="flex items-center gap-2">
            <input id="b-food" v-model="food" class="input" type="number" inputmode="decimal" placeholder="例如 1200" data-testid="budget-food" />
            <span class="unit">{{ unitLabel(b.currency) }}</span>
          </div>
          <p v-if="perDay" class="text-[12.5px] text-ink-2 mt-2 mb-0" data-testid="budget-per-day">
            这个月平均每天吃饭 {{ moneyText(perDay, b.currency) }}{{ foodShare !== null ? `，占每月能花的 ${foodShare}%` : '' }}
          </p>
          <label class="field-label" for="b-note">补一句（可以不填）</label>
          <input id="b-note" :value="b.note" class="input" placeholder="例如：月底手头紧；15 号发工资；想省钱攒旅行" @change="setField('note', ($event.target as HTMLInputElement).value.trim())" />
        </div>

        <div class="mx-4 mt-3 card-box flex items-center gap-3">
          <div class="flex-1 min-w-0">
            <div class="text-[14px]">让Ta知道</div>
            <div class="text-[12px] text-ink-3 leading-relaxed">聊天、一起做事、主动消息里Ta知道你这个月的预算：约会挑店会顾着你的钱包，看你乱花会说你两句</div>
          </div>
          <van-switch :model-value="b.inChat" size="20px" data-testid="budget-in-chat" @update:model-value="setField('inChat', $event)" />
        </div>
        <RouterLink v-if="persona.health?.enabled" to="/me/health" class="go mx-4 mt-3"><span class="i-lucide-arrow-right" />去看健康计划（重新排一次就按预算来）</RouterLink>
        <RouterLink v-else :to="`/me/personas/${persona.id}/health`" class="go mx-4 mt-3"><span class="i-lucide-arrow-right" />健康系统还没开：开了以后饮食计划按预算排</RouterLink>
      </template>

      <div class="group-title">和Ta一起攒钱</div>
      <RouterLink :to="`/piggy/${encodeURIComponent(app.activeCharacterId)}`" class="mx-4 card-box flex items-center gap-3 press no-underline text-inherit" data-testid="to-piggy">
        <span class="big-icon"><span class="i-lucide-piggy-bank" /></span>
        <span class="flex-1 min-w-0">
          <span class="block text-[14.5px] font-600">共同存钱罐</span>
          <span class="block text-[12px] text-ink-3 leading-relaxed">攒钱一起去旅行、买点什么：你记你存的，Ta每个月也从自己的钱里存一点</span>
        </span>
        <span class="i-lucide-chevron-right text-ink-3 shrink-0" />
      </RouterLink>
      <p class="note">这些只存在这台设备上（同步时跟着人设走）；排健康计划时发给「健康计划」用的模型，开着"让Ta知道"时聊天里也发。</p>
    </div>
  </div>
</template>

<style scoped>
.card-box {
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
.go {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--accent-ink);
  text-decoration: none;
}
.opt {
  display: inline-flex;
  align-items: center;
  gap: 4px;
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
.unit {
  flex-shrink: 0;
  min-width: 2em;
  font-size: 13px;
  color: var(--ink-3);
}
.no-underline {
  text-decoration: none;
}
.text-inherit {
  color: inherit;
}
</style>
