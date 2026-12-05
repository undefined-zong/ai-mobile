<script setup lang="ts">
import { bioRows, courseLead, itemLead, leadLabel, nextItem, targetDate, todayPick, type AcademicItem, type Course } from '@app/shared';
import { showConfirmDialog, showToast } from 'vant';
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import Avatar from '@/components/common/Avatar.vue';
import RichText from '@/components/common/RichText.vue';
import PageHeader from '@/layouts/PageHeader.vue';
import { useAcademicsStore } from '@/stores/academics';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { usePersonaStore } from '@/stores/personas';

/**
 * 学业（设计文档 §9.19，主栏上的页签）：
 * - 最上面是你写的大目标和数学家之路，你在哪一站；
 * - 今天的书桌：领先最少的那门课的下一项，整份摆好（全部题目、开头那题、讲义位置），点一下和她去书桌；
 * - 课程：每门课领先几天 / 正在追几天，点开才看日期（App 的目标比真截止早几天）；
 * - 作品集：证出来的东西一篇一篇摆着，点开看誊干净的证明全文（公式用 KaTeX 显示），没誊的点开就誊；
 * - 传记：同一批东西按将来那本传记的样子排，你的名字是书名，数学家之路上的这一站是这一章；
 *   按月分节，两条之间没写的日子是空白页。
 * 里面全是你自己填的：目标和路、课程、每一项作业考试都在这一页加、改、删。
 */
const router = useRouter();
const store = useAcademicsStore();
const app = useAppStore();
const chars = useCharacterStore();

onMounted(() => {
  if (!store.state.data) void store.hydrate();
});

const data = computed(() => store.state.data);
const her = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0]);
const pick = computed(() => (data.value ? todayPick(data.value.courses, store.today) : null));
const pickLead = computed(() => (pick.value ? leadLabel(itemLead(pick.value.item, store.today)) : null));
const nowStep = computed(() => data.value?.road.findIndex((s) => s.state === 'now') ?? -1);
const me = computed(() => usePersonaStore().defaultPersona);
const rows = computed(() => (data.value ? bioRows(data.value.proofs, store.today) : []));
const CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
/** 传记的这一章：数学家之路上现在这一站 */
const chapter = computed(() => {
  const i = nowStep.value;
  const step = i >= 0 ? data.value?.road[i] : undefined;
  return step ? { no: CN[i] ?? String(i + 1), title: step.title } : null;
});

const open = ref<string | null>(null);
function toggle(id: string) {
  open.value = open.value === id ? null : id;
}

function lead(course: Course) {
  return leadLabel(courseLead(course, store.today));
}

/** 确认框：点了"删掉"才往下走 */
async function confirmed(title: string, message: string) {
  try {
    await showConfirmDialog({ title, message, confirmButtonText: '删掉', confirmButtonColor: 'var(--bad)' });
    return true;
  } catch {
    return false;
  }
}

// —— 大目标和数学家之路 ——
const goalOpen = ref(false);
const goalForm = reactive({ goal: '', steps: [] as string[], now: 0 });
function openGoal() {
  goalForm.goal = data.value?.goal ?? '';
  goalForm.steps = data.value?.road.length ? data.value.road.map((s) => s.title) : [''];
  goalForm.now = Math.max(0, nowStep.value);
  goalOpen.value = true;
}
function addStep() {
  goalForm.steps.push('');
}
function removeStep(i: number) {
  goalForm.steps.splice(i, 1);
  if (!goalForm.steps.length) goalForm.steps.push('');
  if (goalForm.now > i || goalForm.now >= goalForm.steps.length) goalForm.now = Math.max(0, goalForm.now - 1);
}
function saveGoal() {
  store.setGoal(goalForm.goal);
  store.setRoad(goalForm.steps, goalForm.now);
  goalOpen.value = false;
  showToast('存好了');
}

// —— 课程 ——
const courseForm = reactive({ open: false, id: null as string | null, name: '', incomplete: false });
function openCourse(c?: Course) {
  Object.assign(courseForm, { open: true, id: c?.id ?? null, name: c?.name ?? '', incomplete: !!c?.incomplete });
}
function saveCourseForm() {
  const id = store.saveCourse(courseForm.id, { name: courseForm.name, incomplete: courseForm.incomplete });
  if (!id) return void showToast('写上课名');
  courseForm.open = false;
  open.value = id;
}
async function deleteCourse() {
  const c = data.value?.courses.find((x) => x.id === courseForm.id);
  if (!c) return;
  if (!(await confirmed(`删掉「${c.name}」？`, c.items.length ? `这门课的 ${c.items.length} 项作业和考试一起删掉。` : '这门课从学业里拿掉。'))) return;
  store.removeCourse(c.id);
  courseForm.open = false;
}

// —— 作业、考试、project ——
const itemForm = reactive({ open: false, courseId: '', id: null as string | null, title: '', scope: '', first: '', ref: '', due: '', days: 1, progress: 0 });
const itemCourse = computed(() => data.value?.courses.find((c) => c.id === itemForm.courseId));
function openItem(courseId: string, it?: AcademicItem) {
  Object.assign(itemForm, {
    open: true,
    courseId,
    id: it?.id ?? null,
    title: it?.title ?? '',
    scope: it?.scope ?? '',
    first: it?.first ?? '',
    ref: it?.ref ?? '',
    due: it?.due ?? '',
    days: it?.days ?? 1,
    progress: Math.round((it?.progress ?? 0) * 100),
  });
}
function saveItemForm() {
  if (!itemForm.title.trim()) return void showToast('写上这一项叫什么');
  if (!itemForm.due) return void showToast('填上截止日期');
  const { title, scope, first, ref: where, due, days, progress } = itemForm;
  store.saveItem(itemForm.courseId, itemForm.id, { title, scope, first, ref: where, due, days, progress: progress / 100 });
  itemForm.open = false;
}
async function deleteItem() {
  if (!itemForm.id) return;
  if (!(await confirmed(`删掉「${itemForm.title}」？`, '这一项从这门课里拿掉。'))) return;
  store.removeItem(itemForm.courseId, itemForm.id);
  itemForm.open = false;
}

function md(date: string) {
  const [, m, d] = date.split('-');
  return `${Number(m)} 月 ${Number(d)} 日`;
}

function itemState(item: AcademicItem) {
  return item.done ? { text: '做完了', tone: 'clear' as const } : leadLabel(itemLead(item, store.today));
}

function toDesk() {
  const p = pick.value;
  if (!p) return;
  const task = [p.course.name, p.item.title, p.item.scope].filter(Boolean).join(' · ');
  void router.push({ path: '/scene/study', query: { task } });
}

/** 作品集：新的在前，编号按先后 */
const works = computed(() => {
  const list = [...(data.value?.proofs ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  return list.map((p, i) => ({ p, no: i + 1 })).reverse();
});
const openId = ref<string | null>(null);
const opened = computed(() => works.value.find((w) => w.p.id === openId.value) ?? null);
const editing = ref(false);
const draft = ref('');
function openWork(id: string) {
  openId.value = id;
  meta.editing = false;
  const w = works.value.find((x) => x.p.id === id);
  draft.value = w?.p.body ?? '';
  editing.value = !w?.p.body;
}
function saveBody() {
  if (!opened.value) return;
  store.saveProofBody(opened.value.p.id, draft.value);
  editing.value = !opened.value.p.body;
  if (opened.value.p.body) showToast('誊进作品集了');
}
/** 改这一篇的名字和出处 */
const meta = reactive({ editing: false, title: '', from: '' });
function editMeta() {
  if (!opened.value) return;
  Object.assign(meta, { editing: true, title: opened.value.p.title, from: opened.value.p.from ?? '' });
}
function saveMeta() {
  if (!opened.value || !meta.title.trim()) return;
  store.saveProofMeta(opened.value.p.id, meta.title, meta.from);
  meta.editing = false;
}
async function deleteWork() {
  const w = opened.value;
  if (!w) return;
  if (!(await confirmed(`删掉「${w.p.title}」？`, '作品集和传记里的这一条一起拿掉。'))) return;
  openId.value = null;
  store.removeProof(w.p.id);
}

const proof = ref('');
function saveProof() {
  if (!proof.value.trim()) return;
  store.addProof(proof.value);
  proof.value = '';
  showToast('写进传记了');
}
</script>

<template>
  <div class="page" data-page="academics">
    <PageHeader title="学业" :subtitle="data ? `今天 ${md(store.today)}` : ''" :back="false" />
    <div v-if="data" class="page-scroll pb-8">
      <!-- 大目标和数学家之路 -->
      <section class="mx-4 mt-3 goal">
        <div class="flex items-center gap-2">
          <div class="flex-1 text-[12px] text-ink-3 tracking-wide">我的目标</div>
          <button class="icon-btn" aria-label="改目标和数学家之路" data-testid="edit-goal" @click="openGoal"><span class="i-lucide-pencil" /></button>
        </div>
        <div v-if="data.goal" class="goal-text">{{ data.goal }}</div>
        <button v-else class="goal-empty" data-testid="write-goal" @click="openGoal">写下你的大目标，和一路上的几站</button>
        <ol v-if="data.road.length" class="road" aria-label="数学家之路">
          <li v-for="(s, i) in data.road" :key="s.title" :class="['stop', s.state, { passed: i < nowStep }]">
            <span class="dot" />
            <span class="name">{{ s.title }}</span>
          </li>
        </ol>
      </section>

      <!-- 今天的书桌 -->
      <section v-if="pick" class="mx-4 mt-3 card-box desk" data-testid="today-desk">
        <div class="flex items-center gap-2">
          <Avatar v-if="her" :character="her" :size="34" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] text-ink-3">今天的书桌 · {{ pick.course.name }}</div>
            <div class="text-[16px] font-600">{{ pick.item.title }}</div>
          </div>
          <span v-if="pickLead" :class="['lead', pickLead.tone]">{{ pickLead.text }}</span>
        </div>
        <div v-if="pick.item.scope" class="scope">{{ pick.item.scope }}</div>
        <div v-if="pick.item.first" class="first">
          <span class="i-lucide-pen-line shrink-0 mt-[3px]" />
          <span>{{ pick.item.first }}</span>
        </div>
        <div v-if="pick.item.ref" class="text-[12px] text-ink-3 mt-1">{{ pick.item.ref }}</div>
        <van-button type="primary" round block class="mt-3" data-testid="to-desk" @click="toDesk">
          <span class="inline-flex items-center gap-1.5"><span class="i-lucide-lamp-desk" />{{ her ? `和${her.name}去书桌` : '去书桌' }}</span>
        </van-button>
      </section>

      <!-- 课程 -->
      <div class="group-title flex items-center">
        <span class="flex-1">课程</span>
        <button class="add-btn" data-testid="add-course" @click="openCourse()"><span class="i-lucide-plus" />加一门课</button>
      </div>
      <section class="mx-4 card-box py-1">
        <button v-if="!data.courses.length" class="empty" @click="openCourse()">
          把这学期的课加进来，每门课的作业、考试、project 和截止日期写进去，App 算你领先几天、今天书桌上摆哪一份。
        </button>
        <div v-for="c in data.courses" :key="c.id" class="course">
          <button class="course-head" :aria-expanded="open === c.id" @click="toggle(c.id)">
            <div class="flex-1 min-w-0 text-left">
              <div class="flex items-center gap-1.5">
                <span class="text-[14.5px] font-600 truncate">{{ c.name }}</span>
                <span v-if="c.incomplete" class="tag">Incomplete</span>
              </div>
              <div class="text-[12px] text-ink-3 truncate mt-0.5">{{ c.items.length ? `下一项：${nextItem(c)?.title ?? '都做完了'}` : '还没加作业和考试' }}</div>
            </div>
            <span v-if="c.items.length" :class="['lead', lead(c).tone]">{{ lead(c).text }}</span>
            <span :class="['i-lucide-chevron-down chev', { up: open === c.id }]" />
          </button>
          <div v-if="open === c.id" class="items">
            <div v-for="it in c.items" :key="it.id" :class="['item', { done: it.done }]">
              <input type="checkbox" :checked="!!it.done" :aria-label="`${it.title} 做完了`" @change="store.toggleDone(c.id, it.id)" />
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2">
                  <span class="title text-[13.5px] flex-1 min-w-0 truncate">{{ it.title }}</span>
                  <span :class="['lead sm', itemState(it).tone]">{{ itemState(it).text }}</span>
                </div>
                <div v-if="it.scope" class="text-[12px] text-ink-2 mt-0.5">{{ it.scope }}</div>
                <div class="bar"><span :style="{ width: `${Math.round(it.progress * 100)}%` }" /></div>
                <div class="dates">
                  <span>App 的目标 {{ md(targetDate(it)) }}</span>
                  <span>截止 {{ md(it.due) }}</span>
                </div>
              </div>
              <button class="icon-btn" :aria-label="`改「${it.title}」`" @click="openItem(c.id, it)"><span class="i-lucide-pencil" /></button>
            </div>
            <div class="flex gap-2 mt-2">
              <van-button size="small" round type="primary" plain data-testid="add-item" @click="openItem(c.id)">加作业 / 考试</van-button>
              <van-button size="small" round @click="openCourse(c)">改这门课</van-button>
            </div>
          </div>
        </div>
      </section>

      <!-- 作品集：证出来的东西一篇一篇摆着 -->
      <div class="group-title">作品集 · {{ works.length }} 篇</div>
      <p v-if="!works.length" class="mx-5 text-[12.5px] text-ink-3 leading-relaxed">证出来的东西写进下面传记的"今天这一页"，就摆在这里，点开能誊全文。</p>
      <section v-else class="mx-4 works" data-testid="works">
        <button v-for="w in works" :key="w.p.id" class="work" @click="openWork(w.p.id)">
          <div class="work-no">No. {{ w.no }}</div>
          <div class="work-title">{{ w.p.title }}</div>
          <div class="work-foot">
            <span>{{ md(w.p.date) }}</span>
            <span v-if="w.p.body" class="i-lucide-scroll-text text-accent-ink" aria-label="有全文" />
            <span v-else class="text-[11px]">待誊写</span>
          </div>
        </button>
      </section>

      <!-- 传记：将来那本传记的样子 -->
      <div class="group-title">传记 · {{ data.proofs.length }} 条</div>
      <section class="mx-4 bio" data-testid="bio">
        <div class="bio-name">{{ me.name }}传</div>
        <div v-if="chapter" class="bio-chapter">第{{ chapter.no }}章 · {{ chapter.title }}</div>
        <form class="page-today" @submit.prevent="saveProof">
          <div class="text-[11.5px] text-ink-3 mb-1.5">今天这一页 · {{ md(store.today) }}</div>
          <div class="flex gap-2">
            <input v-model="proof" class="field" maxlength="80" placeholder="今天证出来的东西" aria-label="今天证出来的东西" />
            <van-button size="small" round type="primary" native-type="submit" :disabled="!proof.trim()">写进去</van-button>
          </div>
        </form>
        <template v-for="r in rows" :key="r.key">
          <div v-if="r.kind === 'month'" class="bio-month">{{ r.label }}</div>
          <div v-else-if="r.kind === 'blank'" class="bio-blank">空白 · {{ r.days }} 天</div>
          <div v-else class="bio-entry">
            <div class="bio-date">{{ md(r.entry.date) }}</div>
            <div class="flex-1 min-w-0">
              <div class="bio-title">{{ r.entry.title }}</div>
              <div v-if="r.entry.from" class="bio-from">{{ r.entry.from }}</div>
            </div>
          </div>
        </template>
      </section>
    </div>

    <!-- 作品集里的一篇：证明全文 -->
    <van-popup :show="!!opened" position="bottom" round :style="{ height: '86%' }" @update:show="(v: boolean) => !v && (openId = null)">
      <div v-if="opened" class="sheet" data-testid="work-sheet">
        <div class="text-[12px] text-ink-3">No. {{ opened.no }} · {{ md(opened.p.date) }}</div>
        <template v-if="meta.editing">
          <label class="field-label" for="ac-proof-title">名字</label>
          <input id="ac-proof-title" v-model="meta.title" class="input" maxlength="80" />
          <label class="field-label" for="ac-proof-from">出处（哪门课、哪次作业第几题）</label>
          <input id="ac-proof-from" v-model="meta.from" class="input" maxlength="120" />
          <div class="flex gap-2 mt-3">
            <van-button round block @click="meta.editing = false">算了</van-button>
            <van-button type="primary" round block :disabled="!meta.title.trim()" @click="saveMeta">存好</van-button>
          </div>
        </template>
        <template v-else>
          <div class="sheet-title">{{ opened.p.title }}</div>
          <div v-if="opened.p.from" class="text-[12px] text-ink-3 mt-1">{{ opened.p.from }}</div>
          <div class="flex gap-4 mt-2 text-[12.5px]">
            <button class="link" @click="editMeta">改名字和出处</button>
            <button class="link bad" data-testid="delete-work" @click="deleteWork">删掉这篇</button>
          </div>
        </template>
        <template v-if="editing">
          <textarea v-model="draft" class="area" rows="12" placeholder="把证明誊干净：$…$ 是行内公式，$$…$$ 单独一行" aria-label="证明全文" />
          <div class="flex gap-2 mt-3">
            <van-button v-if="opened.p.body" round block @click="editing = false">算了</van-button>
            <van-button type="primary" round block :disabled="!draft.trim()" @click="saveBody">誊进去</van-button>
          </div>
        </template>
        <template v-else>
          <RichText class="proof-body" :text="opened.p.body ?? ''" block />
          <van-button round block class="mt-4" @click="editing = true">改一改</van-button>
        </template>
      </div>
    </van-popup>

    <!-- 大目标和数学家之路 -->
    <van-popup v-model:show="goalOpen" position="bottom" round teleport="body" :style="{ maxHeight: '86%' }">
      <form class="sheet" data-testid="goal-sheet" @submit.prevent="saveGoal">
        <div class="sheet-title">我的目标</div>
        <label class="field-label" for="ac-goal">大目标</label>
        <textarea id="ac-goal" v-model="goalForm.goal" class="textarea !min-h-[64px]" rows="2" maxlength="120" />
        <div class="field-label">数学家之路 · 一路上的几站，点圆点标出你现在在哪一站</div>
        <div v-for="(_, i) in goalForm.steps" :key="i" class="step-row">
          <button type="button" :class="['step-dot', { on: goalForm.now === i, passed: i < goalForm.now }]" :aria-label="`现在在第 ${i + 1} 站`" :aria-pressed="goalForm.now === i" @click="goalForm.now = i" />
          <input v-model="goalForm.steps[i]" class="input flex-1" maxlength="40" :aria-label="`第 ${i + 1} 站`" />
          <button type="button" class="icon-btn" :aria-label="`去掉第 ${i + 1} 站`" @click="removeStep(i)"><span class="i-lucide-x" /></button>
        </div>
        <van-button size="small" round plain type="primary" native-type="button" class="mt-2" @click="addStep">加一站</van-button>
        <van-button type="primary" round block native-type="submit" class="mt-4">存好</van-button>
      </form>
    </van-popup>

    <!-- 一门课 -->
    <van-popup v-model:show="courseForm.open" position="bottom" round teleport="body">
      <form class="sheet" data-testid="course-sheet" @submit.prevent="saveCourseForm">
        <div class="sheet-title">{{ courseForm.id ? '改这门课' : '加一门课' }}</div>
        <label class="field-label" for="ac-course">课名</label>
        <input id="ac-course" v-model="courseForm.name" class="input" maxlength="60" />
        <label class="switch-row">
          <span class="flex-1">这门课是 Incomplete（补完的期限写在它的项目上）</span>
          <van-switch v-model="courseForm.incomplete" size="20px" />
        </label>
        <div class="flex gap-2 mt-4">
          <van-button v-if="courseForm.id" round block type="danger" plain native-type="button" @click="deleteCourse">删掉这门课</van-button>
          <van-button type="primary" round block native-type="submit" :disabled="!courseForm.name.trim()">存好</van-button>
        </div>
      </form>
    </van-popup>

    <!-- 一项作业、考试、project -->
    <van-popup v-model:show="itemForm.open" position="bottom" round teleport="body" :style="{ maxHeight: '90%' }">
      <form class="sheet" data-testid="item-sheet" @submit.prevent="saveItemForm">
        <div class="text-[12px] text-ink-3">{{ itemCourse?.name }}</div>
        <div class="sheet-title">{{ itemForm.id ? '改这一项' : '加作业 / 考试' }}</div>
        <label class="field-label" for="ac-item-title">叫什么</label>
        <input id="ac-item-title" v-model="itemForm.title" class="input" maxlength="80" />
        <label class="field-label" for="ac-item-scope">全部内容（原样写，第几题到第几题、第几章到第几章）</label>
        <input id="ac-item-scope" v-model="itemForm.scope" class="input" maxlength="400" />
        <label class="field-label" for="ac-item-first">开头那一题或那一节（摆在书桌上）</label>
        <textarea id="ac-item-first" v-model="itemForm.first" class="textarea !min-h-[64px]" rows="2" maxlength="400" />
        <label class="field-label" for="ac-item-ref">讲义 / 教材里的位置</label>
        <input id="ac-item-ref" v-model="itemForm.ref" class="input" maxlength="400" />
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="field-label" for="ac-item-due">真截止</label>
            <input id="ac-item-due" v-model="itemForm.due" type="date" class="input" />
          </div>
          <div>
            <label class="field-label" for="ac-item-days">按计划要几天功夫</label>
            <input id="ac-item-days" v-model.number="itemForm.days" type="number" min="0" max="365" inputmode="numeric" class="input" />
          </div>
        </div>
        <label class="field-label" for="ac-item-progress">做了多少 · {{ itemForm.progress }}%</label>
        <input id="ac-item-progress" v-model.number="itemForm.progress" type="range" min="0" max="100" step="5" class="w-full range" />
        <div class="flex gap-2 mt-4">
          <van-button v-if="itemForm.id" round block type="danger" plain native-type="button" @click="deleteItem">删掉</van-button>
          <van-button type="primary" round block native-type="submit" :disabled="!itemForm.title.trim() || !itemForm.due">存好</van-button>
        </div>
      </form>
    </van-popup>
  </div>
</template>

<style scoped>
.icon-btn {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: none;
  border: 0;
  color: var(--ink-3);
  cursor: pointer;
}
.add-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: none;
  border: 0;
  color: var(--accent-ink);
  font-size: 12.5px;
  cursor: pointer;
}
.goal-empty {
  display: block;
  width: 100%;
  margin-top: 6px;
  padding: 10px 0 2px;
  background: none;
  border: 0;
  text-align: left;
  font-family: var(--font-serif);
  font-size: 16px;
  color: var(--accent-ink);
  cursor: pointer;
}
.empty {
  display: block;
  width: 100%;
  padding: 12px 0;
  background: none;
  border: 0;
  text-align: left;
  font-size: 13px;
  line-height: 1.6;
  color: var(--ink-3);
  cursor: pointer;
}
.link {
  padding: 0;
  background: none;
  border: 0;
  color: var(--accent-ink);
  cursor: pointer;
}
.link.bad {
  color: var(--bad);
}
.step-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.step-row + .step-row {
  margin-top: 8px;
}
.step-dot {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  padding: 0;
  border-radius: 50%;
  background: var(--panel-2);
  border: 2px solid var(--border);
  cursor: pointer;
}
.step-dot.passed {
  background: var(--accent);
  border-color: var(--accent);
}
.step-dot.on {
  background: var(--accent);
  border-color: var(--accent-ink);
  box-shadow: 0 0 0 4px var(--accent-soft);
}
.switch-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
  font-size: 13px;
  color: var(--ink-2);
}
.range {
  accent-color: var(--accent);
}
.card-box {
  padding: 14px;
  border-radius: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.group-title {
  margin: 18px 20px 8px;
  font-size: 12.5px;
  color: var(--ink-3);
}
.goal {
  padding: 16px 16px 14px;
  border-radius: 20px;
  background: linear-gradient(150deg, var(--accent-soft), transparent 70%), var(--surface);
  border: 1px solid var(--accent-line);
}
.goal-text {
  margin-top: 4px;
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 700;
  line-height: 1.45;
  color: var(--ink);
}
.road {
  display: flex;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}
.stop {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.stop + .stop::before {
  content: '';
  position: absolute;
  top: 5px;
  right: 50%;
  width: 100%;
  height: 2px;
  background: var(--border);
}
.stop.now::before,
.stop.passed::before,
.stop.done::before {
  background: var(--accent);
}
.dot {
  position: relative;
  z-index: 1;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--panel-2);
  border: 2px solid var(--border);
}
.stop.done .dot,
.stop.passed .dot {
  background: var(--accent);
  border-color: var(--accent);
}
.stop.now .dot {
  background: var(--accent);
  border-color: var(--accent-ink);
  box-shadow: 0 0 0 4px var(--accent-soft), 0 0 12px var(--accent-glow);
}
.stop .name {
  font-size: 11px;
  line-height: 1.3;
  text-align: center;
  color: var(--ink-3);
}
.stop.now .name {
  color: var(--accent-ink);
  font-weight: 600;
}
.stop:last-child .name {
  color: var(--ink-2);
  font-weight: 600;
}
.desk .scope {
  margin-top: 10px;
  font-size: 13.5px;
  color: var(--ink);
}
.desk .first {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--panel);
  font-family: var(--font-serif);
  font-size: 14px;
  line-height: 1.6;
  color: var(--ink);
}
.lead {
  flex-shrink: 0;
  padding: 0 8px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 22px;
  font-weight: 600;
  white-space: nowrap;
}
.lead.sm {
  font-size: 11px;
  line-height: 19px;
  font-weight: 500;
}
.lead.ahead {
  background: color-mix(in srgb, var(--good) 16%, transparent);
  color: var(--good);
}
.lead.even {
  background: var(--accent-soft);
  color: var(--accent-ink);
}
.lead.behind {
  background: color-mix(in srgb, var(--warn) 16%, transparent);
  color: var(--warn);
}
.lead.clear {
  background: var(--panel);
  color: var(--ink-3);
}
.tag {
  flex-shrink: 0;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid var(--warn);
  color: var(--warn);
  font-size: 10.5px;
  line-height: 16px;
}
.course + .course {
  border-top: 1px solid var(--border);
}
.course-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 0;
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
}
.chev {
  flex-shrink: 0;
  color: var(--ink-3);
  transition: transform 0.2s var(--ease);
}
.chev.up {
  transform: rotate(180deg);
}
.items {
  padding: 0 0 8px;
}
.item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 12px;
  background: var(--panel);
}
.item + .item {
  margin-top: 6px;
}
.item input {
  margin-top: 3px;
  accent-color: var(--accent);
}
.item.done .title {
  color: var(--ink-3);
  text-decoration: line-through;
}
.bar {
  height: 4px;
  margin-top: 7px;
  border-radius: 2px;
  background: var(--panel-2);
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  background: var(--accent);
}
.dates {
  display: flex;
  justify-content: space-between;
  margin-top: 5px;
  font-size: 11.5px;
  color: var(--ink-3);
}
.field {
  flex: 1;
  min-width: 0;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--panel);
  color: var(--ink);
  font-size: 13px;
}
.works {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.work {
  display: flex;
  flex-direction: column;
  min-height: 118px;
  padding: 12px;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.work-no {
  font-family: var(--font-num);
  font-size: 11px;
  letter-spacing: 0.06em;
  color: var(--accent-ink);
}
.work-title {
  flex: 1;
  margin-top: 6px;
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--ink);
}
.work-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
  font-size: 11.5px;
  color: var(--ink-3);
}
.sheet {
  padding: 20px 18px calc(20px + var(--safe-bottom));
}
.sheet-title {
  margin-top: 4px;
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 700;
  line-height: 1.45;
}
.proof-body {
  margin-top: 14px;
  font-family: var(--font-serif);
  font-size: 15px;
  line-height: 1.8;
  color: var(--ink);
}
.area {
  width: 100%;
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--panel);
  color: var(--ink);
  font-size: 13.5px;
  line-height: 1.6;
  resize: vertical;
}
.bio {
  padding: 18px 16px 10px;
  border-radius: 18px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 7%, var(--surface)), var(--surface) 140px);
  border: 1px solid var(--border);
  font-family: var(--font-serif);
}
.bio-name {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-align: center;
  color: var(--ink);
}
.bio-chapter {
  margin-top: 4px;
  font-size: 12.5px;
  text-align: center;
  color: var(--accent-ink);
}
.page-today {
  margin: 14px 0 4px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px dashed var(--accent-line);
  font-family: var(--font-sans);
}
.bio-month {
  margin: 16px 0 4px;
  font-size: 12px;
  color: var(--ink-3);
  letter-spacing: 0.04em;
}
.bio-entry {
  display: flex;
  gap: 12px;
  padding: 9px 0;
}
.bio-entry + .bio-entry {
  border-top: 1px solid var(--border);
}
.bio-date {
  flex-shrink: 0;
  width: 64px;
  white-space: nowrap;
  padding-top: 2px;
  font-size: 12px;
  color: var(--ink-3);
}
.bio-title {
  font-size: 15px;
  line-height: 1.55;
  color: var(--ink);
}
.bio-from {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-3);
}
.bio-blank {
  margin: 4px 0;
  padding: 6px 0;
  border-top: 1px dashed var(--border);
  border-bottom: 1px dashed var(--border);
  font-size: 11.5px;
  text-align: center;
  color: var(--ink-3);
  opacity: 0.8;
}
</style>
