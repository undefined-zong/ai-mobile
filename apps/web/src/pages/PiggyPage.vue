<script setup lang="ts">
import { characterPronoun, isTokenMoney, moneyText, piggyOtherText, piggyTotals, unitLabel, type PiggyEntry, type PiggyJar } from '@app/shared';
import { showConfirmDialog, showToast } from 'vant';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import PersonTabs from '@/components/common/PersonTabs.vue';
import PageHeader from '@/layouts/PageHeader.vue';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { usePersonaStore } from '@/stores/personas';
import { usePiggyStore } from '@/stores/piggy';
import { chatRoute } from '@/utils/chatRoute';

/**
 * 共同存钱罐（设计文档 §9.18）：你和一个角色一起攒钱做一件事。
 * - 不用先开罐子、定目标：一个罐子都没有时直接点存一笔 / 替Ta记一笔，点的时候开好一个（openJarOf）；
 * - 开一个罐子：攒来做什么、目标、用什么钱、Ta每月自动存多少（从Ta自己的钱里出，按Ta的钱算），都可以不填；
 * - 存一笔 / 取出来 / 替Ta记一笔（Ta在聊天里说要存的时候）；存完可以在聊天里告诉Ta（发一句你的话，Ta照常回）；
 * - 攒够了收起来，明细里每一笔能删。
 * 聊天、一起做事、主动消息里Ta都知道罐子攒到哪了（"家务和健康"那一块，按对话预设"钱：你怎么反应"来）。
 */
const route = useRoute();
const router = useRouter();
const app = useAppStore();
const chars = useCharacterStore();
const chats = useChatStore();
const personas = usePersonaStore();
const piggy = usePiggyStore();

const pickedId = ref<string>((route.params.charId as string) || app.activeCharacterId || chars.list[0]?.id || '');
watch(pickedId, (id) => {
  if (id && id !== route.params.charId) void router.replace(`/piggy/${encodeURIComponent(id)}`);
});
// 从别处点进另一个角色的存钱罐（同一个页面，只换了地址）：跟着换
watch(
  () => route.params.charId,
  (id) => {
    if (typeof id === 'string' && id && id !== pickedId.value) pickedId.value = id;
  },
);
const character = computed(() => chars.byId(pickedId.value) ?? chars.list[0]);
const pron = computed(() => characterPronoun(character.value));
const me = computed(() => personas.defaultPersona);
const myUnit = computed(() => (me.value.budget?.enabled ? me.value.budget.currency : '元'));
const herMoney = computed(() => (character.value?.money?.enabled ? character.value.money : undefined));
const jars = computed(() => (character.value ? piggy.jarsOf(character.value.id) : []));
const openJars = computed(() => jars.value.filter((j) => !j.doneAt));
const doneJars = computed(() => jars.value.filter((j) => j.doneAt));
onMounted(() => piggy.runMonthly());

function totals(j: PiggyJar) {
  return piggyTotals(j);
}
function otherLine(j: PiggyJar) {
  return piggyOtherText(piggyTotals(j), character.value?.name ?? 'Ta');
}
function charUnit(j: PiggyJar) {
  return piggy.charUnitOf(j);
}
function whenText(at: number) {
  const d = new Date(at);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}
function entryLine(j: PiggyJar, e: PiggyEntry) {
  const who = e.who === 'char' ? character.value?.name ?? 'Ta' : '你';
  return `${who}${e.amount > 0 ? '存了' : '取出'} ${moneyText(Math.abs(e.amount), e.unit || j.unit)}`;
}

// —— 开一个罐子 ——
const IDEAS = ['一起去旅行', '看一场演唱会', '纪念日礼物', '养一只猫', '搬家基金', '买一台相机'];
const newOpen = ref(false);
const draft = reactive({ name: '', target: '' as string | number, unit: '', charMonthly: '' as string | number });
function openNew() {
  draft.name = '';
  draft.target = '';
  draft.unit = myUnit.value;
  draft.charMonthly = '';
  newOpen.value = true;
}
const num = (v: string | number) => {
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,，\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
};
/** 建罐子时Ta每月存的用什么钱：开了Ta的钱用Ta的，没开用罐子的 */
const draftCharUnit = computed(() => herMoney.value?.unit ?? (draft.unit.trim() || '元'));
function createJar() {
  const c = character.value;
  if (!c) return;
  piggy.add({ characterId: c.id, name: draft.name, unit: draft.unit || myUnit.value, target: num(draft.target) || null, charMonthly: num(draft.charMonthly) });
  newOpen.value = false;
  showToast(num(draft.charMonthly) ? `开好了，${c.name}这个月先存了一笔` : '开好了');
}

// —— 存一笔 / 取出来 / 替Ta记 ——
type Mode = 'save' | 'take' | 'char';
const recOpen = ref(false);
const rec = reactive({ jarId: '', mode: 'save' as Mode, amount: '' as string | number, note: '', tell: true });
const recJar = computed(() => piggy.byId(rec.jarId));
/** 还没有罐子时直接存：先开好一个（不用写攒来做什么、目标） */
function startRecord(mode: Mode) {
  const c = character.value;
  if (c) openRecord(piggy.openJarOf(c.id, myUnit.value), mode);
}
function openRecord(j: PiggyJar, mode: Mode = 'save') {
  rec.jarId = j.id;
  rec.mode = mode;
  rec.amount = '';
  rec.note = '';
  rec.tell = !!character.value && !!chats.chatOfCharacter(character.value.id);
  recOpen.value = true;
}
const recUnit = computed(() => (recJar.value ? (rec.mode === 'char' ? charUnit(recJar.value) : recJar.value.unit) : '元'));
/** 存完在聊天里告诉Ta的那句（你的口吻） */
const tellText = computed(() => {
  const j = recJar.value;
  const n = num(rec.amount);
  if (!j || !n) return '';
  const after = totals(j).total + (rec.mode === 'save' ? n : rec.mode === 'take' ? -n : recUnit.value === j.unit ? n : 0);
  const progress = j.target ? `，现在 ${moneyText(after, j.unit)} / ${moneyText(j.target, j.unit)} 啦` : `，现在一共 ${moneyText(after, j.unit)} 啦`;
  const note = rec.note.trim() ? `（${rec.note.trim()}）` : '';
  if (rec.mode === 'take') return `我从存钱罐「${j.name}」里取了 ${moneyText(n, j.unit)}${note}${progress}`;
  if (rec.mode === 'char') return `你说要存的 ${moneyText(n, recUnit.value)} 我帮你记进「${j.name}」了${note}${progress}`;
  return `我往存钱罐「${j.name}」里存了 ${moneyText(n, j.unit)}${note}${progress}`;
});
function saveRecord() {
  const j = recJar.value;
  const c = character.value;
  const n = num(rec.amount);
  if (!j || !c) return;
  if (!n) {
    showToast('写一下多少');
    return;
  }
  const said = tellText.value;
  piggy.record(j.id, rec.mode === 'char' ? 'char' : 'user', rec.mode === 'take' ? -n : n, rec.note, recUnit.value);
  recOpen.value = false;
  const after = totals(j);
  const reached = !!j.target && after.total >= j.target;
  const chat = chats.chatOfCharacter(c.id);
  if (rec.tell && chat && said) {
    void chats.send(chat.id, said);
    void router.push(chatRoute(chat.id));
    return;
  }
  showToast(reached ? `攒够啦！${moneyText(after.total, j.unit)}` : '记上了');
}

// —— 改罐子 ——
const editOpen = ref(false);
const edit = reactive({ jarId: '', name: '', target: '' as string | number, charMonthly: '' as string | number });
function openEdit(j: PiggyJar) {
  edit.jarId = j.id;
  edit.name = j.name;
  edit.target = j.target ?? '';
  edit.charMonthly = j.charMonthly || '';
  editOpen.value = true;
}
const editJar = computed(() => piggy.byId(edit.jarId));
function saveEdit() {
  const j = editJar.value;
  if (!j) return;
  j.name = edit.name.trim().slice(0, 30) || piggy.unnamedJar;
  j.target = num(edit.target) || null;
  j.charMonthly = num(edit.charMonthly);
  piggy.touch(j);
  piggy.runMonthly();
  editOpen.value = false;
}
async function removeJar(j: PiggyJar) {
  const ok = await showConfirmDialog({ title: `删掉「${j.name}」？`, message: '这个罐子和里面每一笔的记录一起删掉。', confirmButtonText: '删掉', confirmButtonColor: 'var(--bad)' }).then(() => true, () => false);
  if (!ok) return;
  piggy.remove(j.id);
  editOpen.value = false;
}

// —— 明细 ——
const expanded = reactive<Record<string, boolean>>({});
function entriesOf(j: PiggyJar) {
  return [...j.entries].reverse();
}
</script>

<template>
  <div class="page" data-page="piggy">
    <PageHeader title="共同存钱罐" :subtitle="character ? `你和${character.name}一起攒的` : ''" :fallback="app.mapPath" />
    <div class="page-scroll pb-10">
      <PersonTabs v-if="chars.list.length > 1" v-model="pickedId" :characters="chars.list" label="和谁一起攒" class="px-4 pt-3" />

      <template v-if="character">
        <RouterLink :to="{ path: `/me/characters/${character.id}`, query: { tab: 'money' } }" class="her-money mx-4 mt-3 press" data-testid="her-money">
          <span class="i-lucide-coins text-accent-ink text-[18px] shrink-0" />
          <span class="flex-1 min-w-0 text-[12.5px] leading-relaxed">
            <template v-if="herMoney">
              {{ character.name }}用{{ isTokenMoney(herMoney) ? ' token 当钱' : unitLabel(herMoney.unit) }}{{ herMoney.monthly ? `，每月进账约 ${moneyText(herMoney.monthly, herMoney.unit)}` : '' }}；{{ pron }}存多少照{{ pron }}自己的钱来
            </template>
            <template v-else>还没给{{ character.name }}设经济：可以让 AI 按角色卡写（钱从哪来、每个月花在哪），设了以后{{ pron }}存多少、怎么花更像{{ pron }}</template>
          </span>
          <span class="i-lucide-chevron-right text-ink-3 shrink-0" />
        </RouterLink>

        <div v-if="!openJars.length" class="jar mx-4 mt-3" data-testid="piggy-empty">
          <div class="flex items-center gap-2">
            <span class="jar-icon"><span class="i-lucide-piggy-bank" /></span>
            <div class="flex-1 min-w-0">
              <div class="text-[16px] font-600 truncate">{{ piggy.unnamedJar }}</div>
              <div class="text-[12px] text-ink-3">不用先定目标，直接存；攒来做什么、目标、{{ character.name }}每月存多少点右边设置</div>
            </div>
            <button type="button" class="gear press" aria-label="设置这个罐子" data-testid="piggy-new" @click="openNew"><span class="i-lucide-settings-2 text-[18px]" /></button>
          </div>
          <div class="amount num mt-3">{{ moneyText(0, myUnit) }}</div>
          <div class="flex gap-2 mt-3">
            <van-button round type="primary" size="small" class="flex-1" data-testid="piggy-save" @click="startRecord('save')">存一笔</van-button>
            <van-button round size="small" class="flex-1" @click="startRecord('char')">替{{ pron }}记一笔</van-button>
          </div>
        </div>

        <div v-for="j in openJars" :key="j.id" class="jar mx-4 mt-3" :data-jar="j.id">
          <div class="flex items-center gap-2">
            <span class="jar-icon"><span class="i-lucide-piggy-bank" /></span>
            <div class="flex-1 min-w-0">
              <div class="text-[16px] font-600 truncate">{{ j.name }}</div>
              <div class="text-[12px] text-ink-3">{{ j.charMonthly ? `${character.name}每月存 ${moneyText(j.charMonthly, charUnit(j))}` : `${character.name}还没设每月存多少` }}</div>
            </div>
            <button type="button" class="gear press" :aria-label="`设置「${j.name}」`" @click="openEdit(j)"><span class="i-lucide-settings-2 text-[18px]" /></button>
          </div>
          <div class="amount num mt-3">
            {{ moneyText(totals(j).total, j.unit) }}<span v-if="j.target" class="text-ink-3 text-[14px] font-500"> / {{ moneyText(j.target, j.unit) }}</span>
          </div>
          <div v-if="j.target" class="bar mt-2" role="progressbar" :aria-valuenow="totals(j).percent ?? 0" aria-valuemin="0" aria-valuemax="100">
            <span :style="{ width: `${totals(j).percent}%` }" />
          </div>
          <div class="split mt-2">
            <span><span class="dot me" />你 {{ moneyText(totals(j).user, j.unit) }}</span>
            <span><span class="dot her" />{{ character.name }} {{ moneyText(totals(j).char, j.unit) }}</span>
            <span v-if="j.target" class="ml-auto text-ink-3">{{ totals(j).percent }}%</span>
          </div>
          <p v-if="otherLine(j)" class="text-[12px] text-ink-3 mt-1.5 mb-0">{{ otherLine(j) }}</p>
          <div class="flex gap-2 mt-3">
            <van-button round type="primary" size="small" class="flex-1" data-testid="piggy-save" @click="openRecord(j, 'save')">存一笔</van-button>
            <van-button round size="small" class="flex-1" @click="openRecord(j, 'char')">替{{ pron }}记一笔</van-button>
            <van-button round size="small" @click="openRecord(j, 'take')">取出</van-button>
          </div>
          <button type="button" class="detail-toggle mt-2.5" @click="expanded[j.id] = !expanded[j.id]">
            <span :class="expanded[j.id] ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" />{{ j.entries.length ? `明细（${j.entries.length} 笔）` : '还没有存过' }}
          </button>
          <div v-if="expanded[j.id] && j.entries.length" class="entries">
            <div v-for="e in entriesOf(j)" :key="e.id" class="entry">
              <span class="dot" :class="e.who === 'char' ? 'her' : 'me'" />
              <span class="flex-1 min-w-0">
                <span class="block text-[13.5px]" :class="{ 'text-bad': e.amount < 0 }">{{ entryLine(j, e) }}</span>
                <span class="block text-[11.5px] text-ink-3 truncate">{{ whenText(e.at) }}{{ e.note ? ` · ${e.note}` : '' }}</span>
              </span>
              <button type="button" class="text-[12px] text-ink-3 shrink-0" :aria-label="`删掉这一笔`" @click="piggy.removeEntry(j.id, e.id)">删</button>
            </div>
          </div>
          <button v-if="j.target && totals(j).total >= j.target" type="button" class="reached mt-3" @click="piggy.setDone(j.id, true)">
            <span class="i-lucide-party-popper" />攒够啦！收起来
          </button>
        </div>

        <button v-if="openJars.length" type="button" class="add mx-4 mt-3" @click="openNew"><span class="i-lucide-plus" />再开一个罐子</button>

        <template v-if="doneJars.length">
          <div class="group-title">攒好的</div>
          <div v-for="j in doneJars" :key="j.id" class="done-row mx-4 mb-2">
            <span class="i-lucide-check-circle-2 text-good" />
            <span class="flex-1 min-w-0 truncate text-[14px]">{{ j.name }} · {{ moneyText(totals(j).total, j.unit) }}</span>
            <button type="button" class="text-[12.5px] text-accent-ink" @click="piggy.setDone(j.id, false)">接着攒</button>
            <button type="button" class="text-[12.5px] text-ink-3" @click="removeJar(j)">删</button>
          </div>
        </template>
        <p class="note">只记账：真的钱在你那儿。{{ character.name }}每个月 1 号自动存的那一笔用{{ pron }}自己的钱算；用别的钱（比如 token）存进来的另外列出来，不算进目标。</p>
      </template>
    </div>

    <!-- 开一个罐子 -->
    <van-popup v-model:show="newOpen" position="bottom" round teleport="body">
      <div class="sheet" data-sheet="piggy-new">
        <div class="sheet-title">开一个罐子</div>
        <label class="field-label" for="pg-name">攒来做什么（可以不填）</label>
        <input id="pg-name" v-model="draft.name" class="input" maxlength="30" placeholder="例如：一起去海边" data-testid="piggy-name" />
        <div class="flex flex-wrap gap-1.5 mt-2">
          <button v-for="i in IDEAS" :key="i" type="button" class="opt" :class="{ on: draft.name === i }" @click="draft.name = i">{{ i }}</button>
        </div>
        <div class="grid grid-cols-[1fr_auto] gap-x-2 items-end">
          <div>
            <label class="field-label" for="pg-target">目标（可以不填）</label>
            <input id="pg-target" v-model="draft.target" class="input" type="number" inputmode="decimal" placeholder="例如 3000" data-testid="piggy-target" />
          </div>
          <div>
            <label class="field-label" for="pg-unit">用什么钱</label>
            <input id="pg-unit" v-model="draft.unit" class="input !w-[84px]" maxlength="8" />
          </div>
        </div>
        <label class="field-label" for="pg-monthly">{{ character?.name }}每月存多少（{{ unitLabel(draftCharUnit) }}，可以不填）</label>
        <input id="pg-monthly" v-model="draft.charMonthly" class="input" type="number" inputmode="decimal" :placeholder="herMoney?.monthly ? `${character?.name}每月进账约 ${moneyText(herMoney.monthly, herMoney.unit)}` : '例如 200'" data-testid="piggy-monthly" />
        <p v-if="herMoney && herMoney.unit !== (draft.unit.trim() || '元')" class="text-[12px] text-ink-3 mt-1.5 mb-0">{{ character?.name }}用 {{ unitLabel(herMoney.unit) }}，和罐子的钱不一样：{{ pron }}存的另外列出来，不算进目标。</p>
        <van-button round block type="primary" class="!mt-4" data-testid="piggy-create" @click="createJar">开好了</van-button>
      </div>
    </van-popup>

    <!-- 存一笔 -->
    <van-popup v-model:show="recOpen" position="bottom" round teleport="body">
      <div v-if="recJar" class="sheet" data-sheet="piggy-record">
        <div class="sheet-title">{{ rec.mode === 'take' ? '取出来' : rec.mode === 'char' ? `替${character?.name}记一笔` : '存一笔' }} · {{ recJar.name }}</div>
        <label class="field-label" for="pg-amount">多少（{{ unitLabel(recUnit) }}）</label>
        <input id="pg-amount" v-model="rec.amount" class="input" type="number" inputmode="decimal" placeholder="例如 200" data-testid="piggy-amount" />
        <label class="field-label" for="pg-note">补一句（可以不填）</label>
        <input id="pg-note" v-model="rec.note" class="input" maxlength="120" :placeholder="rec.mode === 'take' ? '例如：先订了酒店' : '例如：这周没点外卖省下的'" />
        <div v-if="character && chats.chatOfCharacter(character.id)" class="flex items-center gap-3 mt-3.5">
          <div class="flex-1 min-w-0">
            <div class="text-[14px]">记好后在聊天里告诉{{ pron }}</div>
            <div v-if="rec.tell && tellText" class="text-[12px] text-ink-3 leading-relaxed mt-0.5">你会发："{{ tellText }}"</div>
          </div>
          <van-switch v-model="rec.tell" size="20px" />
        </div>
        <van-button round block type="primary" class="!mt-4" data-testid="piggy-record-save" @click="saveRecord">{{ rec.tell && tellText ? '记上，去告诉Ta' : '记上' }}</van-button>
      </div>
    </van-popup>

    <!-- 改罐子 -->
    <van-popup v-model:show="editOpen" position="bottom" round teleport="body">
      <div v-if="editJar" class="sheet" data-sheet="piggy-edit">
        <div class="sheet-title">设置「{{ editJar.name }}」</div>
        <label class="field-label" for="pe-name">攒来做什么（可以不填）</label>
        <input id="pe-name" v-model="edit.name" class="input" maxlength="30" />
        <label class="field-label" for="pe-target">目标（{{ unitLabel(editJar.unit) }}，可以不填）</label>
        <input id="pe-target" v-model="edit.target" class="input" type="number" inputmode="decimal" />
        <label class="field-label" for="pe-monthly">{{ character?.name }}每月存多少（{{ unitLabel(charUnit(editJar)) }}，0 = 不自动存）</label>
        <input id="pe-monthly" v-model="edit.charMonthly" class="input" type="number" inputmode="decimal" />
        <div class="flex gap-2 mt-4">
          <van-button round class="flex-1" @click="piggy.setDone(editJar.id, true), (editOpen = false)">收起来</van-button>
          <van-button round class="flex-1" @click="removeJar(editJar)">删掉</van-button>
          <van-button round type="primary" class="flex-1" @click="saveEdit">好了</van-button>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.her-money {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--panel);
  color: var(--ink-2);
  text-decoration: none;
}
.jar {
  padding: 14px;
  border-radius: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.gear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  color: var(--ink-3);
}
.jar-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 13px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 20px;
  flex-shrink: 0;
}
.amount {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.2;
  word-break: break-all;
}
.bar {
  height: 8px;
  border-radius: 99px;
  background: var(--panel);
  overflow: hidden;
}
.bar > span {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--accent);
  transition: width 0.3s;
}
.split {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
  font-size: 12.5px;
  color: var(--ink-2);
}
.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 5px;
  vertical-align: 1px;
  flex-shrink: 0;
}
.dot.me {
  background: var(--accent);
}
.dot.her {
  background: var(--ink-3);
}
.detail-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  color: var(--ink-3);
}
.entries {
  margin-top: 6px;
  border-top: 1px solid var(--border);
}
.entry {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px solid var(--border);
}
.reached {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 38px;
  border-radius: 12px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 14px;
}
.add {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: calc(100% - 32px);
  height: 44px;
  border-radius: 14px;
  border: 1px dashed var(--border);
  color: var(--ink-2);
  font-size: 14px;
}
.done-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--border);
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
