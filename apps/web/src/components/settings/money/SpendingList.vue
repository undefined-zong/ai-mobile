<script setup lang="ts">
import { moneyText, spendingTotal, unitLabel, type MoneySpend } from '@app/shared';
import { computed } from 'vue';

/**
 * 每个月的开销计划（钱都花在哪）：一项一行，花在哪、每月多少、一句话；能加、能删、能改。
 * 下面写加起来多少、和每月进账比剩多少（超了标出来）。角色的钱和"写Ta的钱"的预览共用。
 */
const props = defineProps<{ unit: string; monthly: number | null; token?: boolean }>();
const list = defineModel<MoneySpend[]>({ required: true });
const emit = defineEmits<{ (e: 'change'): void }>();

const total = computed(() => spendingTotal(list.value));
const left = computed(() => (props.monthly ? Math.round((props.monthly - total.value) * 100) / 100 : null));

function amountOf(v: string): number | null {
  const n = Number(v.replace(/[,，\s]/g, ''));
  return v.trim() === '' || !Number.isFinite(n) || n <= 0 ? null : Math.round(n * 100) / 100;
}
function setName(i: number, v: string) {
  const it = list.value[i];
  if (!it) return;
  it.name = v.trim().slice(0, 20);
  emit('change');
}
function setAmount(i: number, v: string) {
  const it = list.value[i];
  if (!it) return;
  it.amount = amountOf(v);
  emit('change');
}
function setNote(i: number, v: string) {
  const it = list.value[i];
  if (!it) return;
  it.note = v.trim().slice(0, 80);
  emit('change');
}
function remove(i: number) {
  list.value.splice(i, 1);
  emit('change');
}
function add() {
  if (list.value.length >= 12) return;
  list.value.push({ name: '', amount: null, note: '' });
  emit('change');
}
</script>

<template>
  <div class="spend" data-testid="spending-list">
    <div v-for="(it, i) in list" :key="i" class="row">
      <div class="flex items-center gap-1.5">
        <input :value="it.name" class="input !h-[34px] flex-1 min-w-0" maxlength="20" :placeholder="token ? '例如：和你说话' : '例如：伙食'" :aria-label="`第 ${i + 1} 项花在哪`" @change="setName(i, ($event.target as HTMLInputElement).value)" />
        <input :value="it.amount ?? ''" class="input !h-[34px] !w-[92px] shrink-0 num" type="number" inputmode="decimal" placeholder="多少" :aria-label="`第 ${i + 1} 项每月多少`" @change="setAmount(i, ($event.target as HTMLInputElement).value)" />
        <button type="button" class="del press" :aria-label="`删掉${it.name || `第 ${i + 1} 项`}`" @click="remove(i)"><span class="i-lucide-x" /></button>
      </div>
      <input :value="it.note" class="input note-in" maxlength="80" placeholder="一句话（可以不写）" :aria-label="`第 ${i + 1} 项补一句`" @change="setNote(i, ($event.target as HTMLInputElement).value)" />
    </div>
    <button v-if="list.length < 12" type="button" class="add press" @click="add"><span class="i-lucide-plus" />加一项</button>
    <p v-if="list.length" class="sum num" :class="{ over: left !== null && left < 0 }" data-testid="spending-sum">
      加起来 {{ moneyText(total, unit) }}<template v-if="monthly"> / 每月进账 {{ moneyText(monthly, unit) }}{{ left !== null && left < 0 ? `，超了 ${moneyText(-left, unit)}` : left ? `，还剩 ${moneyText(left, unit)}` : '，刚好花完' }}</template>
      <template v-else>（{{ unitLabel(unit) }}）</template>
    </p>
  </div>
</template>

<style scoped>
.spend {
  display: grid;
  gap: 8px;
}
.row {
  display: grid;
  gap: 4px;
  padding: 8px;
  border-radius: 12px;
  background: var(--panel);
}
.row .input {
  background: var(--surface);
}
.note-in {
  height: 30px;
  font-size: 12.5px;
}
.del {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 10px;
  color: var(--ink-3);
  flex-shrink: 0;
}
.add {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 34px;
  border-radius: 12px;
  border: 1px dashed var(--border);
  color: var(--ink-2);
  font-size: 13px;
}
.sum {
  margin: 0;
  font-size: 12.5px;
  color: var(--ink-2);
}
.sum.over {
  color: var(--warn);
}
</style>
