<script setup lang="ts">
import { characterPronoun, dayVerdict, LEDGER_TIME_LABEL, LEDGER_VERDICT_LABEL, ledgerEnabled, moneyText, monthLedger, rhythmDate, type Character, type LedgerEntry } from '@app/shared';
import { showToast } from 'vant';
import { computed, reactive } from 'vue';
import { ledgerStatus, writeLedger } from '@/services/ledger';
import { useEnvironmentStore } from '@/stores/environment';
import { useHubStore } from '@/stores/hub';
import { useLedgerStore } from '@/stores/ledger';

/**
 * 角色设置 → 经济 → 自动记账（设计文档 §9.18）：开着时每晚 21:00 记当天的账（连了云端时云端记，App 关着也记）。
 * 下面是这个月记过的几天花了多少、和该花的比超没超，最近几天的账（点开看每一笔）；也能让Ta现在记今天的。
 */
const props = defineProps<{ character: Character }>();
const store = useLedgerStore();
const hub = useHubStore();
const pron = computed(() => characterPronoun(props.character));
const on = computed(() => ledgerEnabled(props.character));
const m = computed(() => props.character.money!);
const today = computed(() => rhythmDate(new Date(), useEnvironmentStore().settings.timezone));
const list = computed(() => store.of(props.character.id).slice(0, 7));
const month = computed(() => monthLedger(m.value, store.of(props.character.id), today.value));
const status = computed(() => ledgerStatus(props.character));
const open = reactive<Record<string, boolean>>({});
const cloudError = computed(() => hub.ledgerErrors.find((e) => e.characterId === props.character.id)?.reason);

function setOn(v: boolean) {
  m.value.ledger = v;
  props.character.updatedAt = Date.now();
  if (v) showToast(`${props.character.name}今晚 ${LEDGER_TIME_LABEL} 起会记账`);
}
function verdict(e: LedgerEntry) {
  return dayVerdict(e.total, month.value.perDay);
}
async function recordNow() {
  const r = await writeLedger(props.character.id);
  showToast(r.ok ? '记好了' : r.reason);
}
</script>

<template>
  <div class="ledger" data-testid="ledger">
    <div class="flex items-center gap-3">
      <div class="flex-1 min-w-0">
        <div class="text-[14.5px] font-600">自动记账</div>
        <div class="text-[12px] text-ink-3 leading-relaxed">
          每晚 {{ LEDGER_TIME_LABEL }} 按{{ pron }}这一天的作息、{{ pron }}的经济和你们的聊天记当天的账，可以超支、有剩或刚好（连了云端时 App 关着也记）。记下的"最近的经济情况"放进预设里的"角色的经济"
        </div>
      </div>
      <van-switch :model-value="!!m.ledger" size="20px" aria-label="自动记账" data-testid="ledger-switch" @update:model-value="setOn" />
    </div>
    <p v-if="!status.ok" class="text-[12px] text-ink-3 mt-2 mb-0">{{ status.reason }} <RouterLink to="/me/api?feature=economy" class="text-accent-ink">去设置</RouterLink></p>
    <p v-if="cloudError" class="text-[12px] text-warn mt-2 mb-0">{{ cloudError }}</p>

    <template v-if="on || list.length">
      <div v-if="month.days" class="month mt-3" :class="month.verdict ?? ''" data-testid="ledger-month">
        这个月记了 {{ month.days }} 天，花了 {{ moneyText(month.spent, m.unit) }}
        <template v-if="month.expected !== null">，该花 {{ moneyText(month.expected, m.unit) }} 左右</template>
        <span v-if="month.verdict" class="tag-v">{{ LEDGER_VERDICT_LABEL[month.verdict] }}</span>
      </div>
      <div v-for="e in list" :key="e.id" class="day">
        <button type="button" class="day-head" :aria-expanded="!!open[e.id]" @click="open[e.id] = !open[e.id]">
          <span class="text-[13px] text-ink-3 w-[3.2em] shrink-0 num">{{ e.date.slice(5) }}</span>
          <span class="flex-1 min-w-0 text-left">
            <span class="block text-[14px] num">花了 {{ moneyText(e.total, e.unit) }}<span v-if="verdict(e)" class="tag-v" :class="verdict(e)!">{{ LEDGER_VERDICT_LABEL[verdict(e)!] }}</span></span>
            <span v-if="e.note" class="block text-[12px] text-ink-3 truncate">"{{ e.note }}"</span>
          </span>
          <span :class="open[e.id] ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="text-ink-3 shrink-0" />
        </button>
        <div v-if="open[e.id]" class="day-body">
          <div v-for="(x, i) in e.items" :key="`i${i}`" class="row"><span class="flex-1 min-w-0">{{ x.name }}<span v-if="x.note" class="text-ink-3"> · {{ x.note }}</span></span><span class="num">{{ moneyText(x.amount, e.unit) }}</span></div>
          <div v-if="!e.items.length" class="text-ink-3">这一天没花钱</div>
          <div v-for="(x, i) in e.income" :key="`in${i}`" class="row good"><span class="flex-1 min-w-0">进账 · {{ x.name }}</span><span class="num">+{{ moneyText(x.amount, e.unit) }}</span></div>
          <div v-if="e.save" class="row"><span class="flex-1 min-w-0">存进「{{ e.save.jar }}」</span><span class="num">{{ moneyText(e.save.amount, e.unit) }}</span></div>
          <div class="text-[11.5px] text-ink-3 mt-1">{{ e.source === 'hub' ? '云端' : '这台设备' }}记的 · {{ e.model }}</div>
        </div>
      </div>
      <van-button size="small" round class="!mt-2.5" :loading="!!store.busy[character.id]" loading-text="在记…" :disabled="!status.ok" data-testid="ledger-now" @click="recordNow">
        让{{ pron }}现在记今天的账{{ store.byId(`ledger:${character.id}:${today}`) ? '（重记）' : '' }}
      </van-button>
    </template>
  </div>
</template>

<style scoped>
.ledger {
  margin-top: 14px;
  padding: 12px;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.month {
  font-size: 12.5px;
  color: var(--ink-2);
  padding: 8px 10px;
  border-radius: 12px;
  background: var(--panel);
}
.day {
  border-bottom: 1px solid var(--border);
}
.day-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 9px 0;
}
.day-body {
  padding: 0 0 10px 3.2em;
  font-size: 12.5px;
  display: grid;
  gap: 3px;
}
.row {
  display: flex;
  gap: 8px;
}
.row.good {
  color: var(--good);
}
.tag-v {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 99px;
  font-size: 11px;
  background: var(--panel);
  color: var(--ink-2);
  vertical-align: 1px;
}
.over .tag-v,
.tag-v.over {
  color: var(--warn);
}
.under .tag-v,
.tag-v.under {
  color: var(--good);
}
</style>
