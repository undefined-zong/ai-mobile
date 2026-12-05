<script setup lang="ts">
import { bioRows, courseLead, itemLead, leadLabel, nextItem, targetDate, TARGET_LEAD_DAYS, todayPick, type AcademicItem, type Course } from '@app/shared';
import { showConfirmDialog, showToast } from 'vant';
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import Avatar from '@/components/common/Avatar.vue';
import RichText from '@/components/common/RichText.vue';
import PageHeader from '@/layouts/PageHeader.vue';
import { useAcademicsStore } from '@/stores/academics';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { usePersonaStore } from '@/stores/personas';

/**
 * 我的 → 学业（设计文档 §9.19）：
 * - 最上面是你写的大目标和数学家之路，你在哪一站；
 * - 今天的书桌：领先最少的那门课的下一项，整份摆好（全部题目、开头那题、讲义位置），点一下和她去书桌；
 * - 课程：每门课领先几天 / 正在追几天，点开才看日期（App 的目标比真截止早几天）；
 * - 作品集：证出来的东西一篇一篇摆着，点开看誊干净的证明全文（公式用 KaTeX 显示），没誊的点开就誊；
 * - 传记：同一批东西按将来那本传记的样子排，你的名字是书名，数学家之路上的这一站是这一章；
 *   按月分节，两条之间没写的日子是空白页。
 * 目标、路线、课程、每一项作业和考试都是你自己填、自己改、自己删的；没填的地方空着，写着怎么填。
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
  if (!course.items.length) return { text: '还没加作业', tone: 'clear' as const };
  return leadLabel(courseLead(course, store.today));
}

/** 课下面的各项按截止日期排 */
function byDue(course: Course) {
  return [...course.items].sort((a, b) => a.due.localeCompare(b.due));
}

function nextText(course: Course) {
  if (!course.items.length) return '还没加';
  return nextItem(course)?.title ?? '都做完了';
}

async function confirm(title: string, message: string) {
  return showConfirmDialog({ title, message, confirmButtonText: '删掉' }).then(
    () => true,
    () => false,
  );
}

// —— 大目标 ——
const goalEditing = ref(false);
const goalDraft = ref('');
function startGoal() {
  goalDraft.value = data.value?.goal ?? '';
  goalEditing.value = true;
}
function saveGoal() {
  store.setGoal(goalDraft.value);
  goalEditing.value = false;
}

// —— 数学家之路 ——
const roadEditing = ref(false);
const roadDraft = ref<string[]>([]);
const roadNow = ref(0);
const newStop = ref('');
function startRoad() {
  roadDraft.value = data.value?.road.map((s) => s.title) ?? [];
  roadNow.value = Math.max(0, nowStep.value);
  newStop.value = '';
  roadEditing.value = true;
}
function addStop() {
  const t = newStop.value.trim();
  if (!t) return;
  roadDraft.value.push(t);
  newStop.value = '';
}
function dropStop(i: number) {
  roadDraft.value.splice(i, 1);
  if (roadNow.value > i || roadNow.value >= roadDraft.value.length) roadNow.value = Math.max(0, roadNow.value - 1);
}
function moveStop(i: number, d: -1 | 1) {
  const j = i + d;
  const list = roadDraft.value;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j] as string, list[i] as string];
  if (roadNow.value === i) roadNow.value = j;
  else if (roadNow.value === j) roadNow.value = i;
}
function saveRoad() {
  // 输入框里还没点"加"的那一站也算上
  if (newStop.value.trim()) addStop();
  store.setRoad(roadDraft.value, roadNow.value);
  roadEditing.value = false;
}

// —— 课程 ——
const courseForm = ref<{ id: string | null; name: string; incomplete: boolean } | null>(null);
function newCourse() {
  courseForm.value = { id: null, name: '', incomplete: false };
}
function editCourse(c: Course) {
  courseForm.value = { id: c.id, name: c.name, incomplete: !!c.incomplete };
}
function saveCourse() {
  const f = courseForm.value;
  if (!f || !f.name.trim()) return;
  if (f.id) store.updateCourse(f.id, f.name, f.incomplete);
  else {
    const id = store.addCourse(f.name, f.incomplete);
    if (id) open.value = id;
  }
  courseForm.value = null;
}
async function dropCourse() {
  const f = courseForm.value;
  const c = f?.id ? data.value?.courses.find((x) => x.id === f.id) : undefined;
  if (!c) return;
  const n = c.items.length;
  if (!(await confirm(`删掉「${c.name}」？`, n ? `下面的 ${n} 项作业和考试一起删掉。` : '这门课下面还没有东西。'))) return;
  store.removeCourse(c.id);
  courseForm.value = null;
}

// —— 一项作业 / 考试 / project ——
interface ItemForm {
  courseId: string;
  courseName: string;
  id: string | null;
  title: string;
  scope: string;
  first: string;
  ref: string;
  due: string;
  days: number;
  /** 0–100 */
  pct: number;
}
const itemForm = ref<ItemForm | null>(null);
function newItem(c: Course) {
  itemForm.value = { courseId: c.id, courseName: c.name, id: null, title: '', scope: '', first: '', ref: '', due: '', days: 1, pct: 0 };
}
function editItem(c: Course, it: AcademicItem) {
  itemForm.value = {
    courseId: c.id,
    courseName: c.name,
    id: it.id,
    title: it.title,
    scope: it.scope ?? '',
    first: it.first ?? '',
    ref: it.ref ?? '',
    due: it.due,
    days: it.days,
    pct: Math.round(it.progress * 100),
  };
}
const itemReady = computed(() => !!itemForm.value?.title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(itemForm.value.due));
function saveItem() {
  const f = itemForm.value;
  if (!f || !itemReady.value) return;
  const fields = { title: f.title, scope: f.scope, first: f.first, ref: f.ref, due: f.due, days: f.days, progress: f.pct / 100 };
  const ok = f.id ? store.updateItem(f.courseId, f.id, fields) : store.addItem(f.courseId, fields);
  if (!ok) {
    showToast('名字和截止日期要填上');
    return;
  }
  itemForm.value = null;
}
async function dropItem() {
  const f = itemForm.value;
  if (!f?.id) return;
  if (!(await confirm(`删掉「${f.title || '这一项'}」？`, `从 ${f.courseName} 里删掉。`))) return;
  store.removeItem(f.courseId, f.id);
  itemForm.value = null;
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
const draft = ref({ title: '', date: '', from: '', body: '' });
function startEditWork() {
  const p = opened.value?.p;
  if (!p) return;
  draft.value = { title: p.title, date: p.date, from: p.from ?? '', body: p.body ?? '' };
  editing.value = true;
}
function openWork(id: string) {
  openId.value = id;
  editing.value = false;
  // 还没誊全文的，点开直接是誊写的样子
  if (!opened.value?.p.body) startEditWork();
}
function saveWork() {
  if (!opened.value || !draft.value.title.trim()) return;
  if (!store.updateProof(opened.value.p.id, draft.value)) return;
  editing.value = false;
  showToast('存好了');
}

async function dropWork() {
  const w = opened.value;
  if (!w) return;
  if (!(await confirm(`删掉「${w.p.title}」？`, '作品集和传记里都不再有这一篇。'))) return;
  store.removeProof(w.p.id);
  openId.value = null;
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
        <div class="flex items-center">
          <div class="flex-1 text-[12px] text-ink-3 tracking-wide">我的目标</div>
          <button v-if="!goalEditing" type="button" class="edit-btn" aria-label="改目标" data-testid="edit-goal" @click="startGoal">
            <span class="i-lucide-pencil" />
          </button>
        </div>
        <form v-if="goalEditing" class="mt-2" @submit.prevent="saveGoal">
          <textarea v-model="goalDraft" class="area tight" rows="2" maxlength="120" placeholder="写下你的大目标" aria-label="我的目标" />
          <div class="flex gap-2 mt-2 justify-end">
            <van-button size="small" round @click="goalEditing = false">算了</van-button>
            <van-button size="small" round type="primary" native-type="submit">存好</van-button>
          </div>
        </form>
        <button v-else-if="!data.goal" type="button" class="blank-btn mt-2" @click="startGoal">写下你的大目标</button>
        <div v-else class="goal-text">{{ data.goal }}</div>

        <div class="flex items-center mt-4">
          <div class="flex-1 text-[12px] text-ink-3 tracking-wide">数学家之路</div>
          <button v-if="!roadEditing" type="button" class="edit-btn" aria-label="改路线" data-testid="edit-road" @click="startRoad">
            <span class="i-lucide-pencil" />
          </button>
        </div>
        <div v-if="roadEditing" class="road-edit" data-testid="road-edit">
          <div v-for="(_, i) in roadDraft" :key="i" class="road-row">
            <input v-model="roadNow" type="radio" name="road-now" :value="i" :aria-label="`现在在第 ${i + 1} 站`" />
            <input v-model="roadDraft[i]" class="field" maxlength="30" :aria-label="`第 ${i + 1} 站`" />
            <button type="button" class="icon-btn" :disabled="i === 0" aria-label="往前挪" @click="moveStop(i, -1)"><span class="i-lucide-arrow-up" /></button>
            <button type="button" class="icon-btn" aria-label="删掉这一站" @click="dropStop(i)"><span class="i-lucide-x" /></button>
          </div>
          <form class="road-row" @submit.prevent="addStop">
            <span class="w-[13px] shrink-0" />
            <input v-model="newStop" class="field" maxlength="30" placeholder="加一站" aria-label="加一站" />
            <van-button size="small" round native-type="submit" :disabled="!newStop.trim()">加</van-button>
          </form>
          <div class="text-[11.5px] text-ink-3 mt-1">左边圆点点的是你现在在的那一站，前面的算走过了。</div>
          <div class="flex gap-2 mt-2 justify-end">
            <van-button size="small" round @click="roadEditing = false">算了</van-button>
            <van-button size="small" round type="primary" @click="saveRoad">存好</van-button>
          </div>
        </div>
        <button v-else-if="!data.road.length" type="button" class="blank-btn mt-2" @click="startRoad">写下要经过的几站</button>
        <ol v-else class="road" aria-label="数学家之路">
          <li v-for="(s, i) in data.road" :key="i" :class="['stop', s.state, { passed: i < nowStep }]">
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
        <button type="button" class="add-btn" data-testid="add-course" @click="newCourse"><span class="i-lucide-plus" />加一门课</button>
      </div>
      <section v-if="!data.courses.length" class="mx-4 card-box empty" data-testid="courses-empty">
        这学期的课还没填。点右上角「加一门课」，再把作业、考试和截止日期一项项加在课下面。
      </section>
      <section v-else class="mx-4 card-box py-1">
        <div v-for="c in data.courses" :key="c.id" class="course">
          <button class="course-head" :aria-expanded="open === c.id" @click="toggle(c.id)">
            <div class="flex-1 min-w-0 text-left">
              <div class="flex items-center gap-1.5">
                <span class="text-[14.5px] font-600 truncate">{{ c.name }}</span>
                <span v-if="c.incomplete" class="tag">Incomplete</span>
              </div>
              <div class="text-[12px] text-ink-3 truncate mt-0.5">下一项：{{ nextText(c) }}</div>
            </div>
            <span :class="['lead', lead(c).tone]">{{ lead(c).text }}</span>
            <span :class="['i-lucide-chevron-down chev', { up: open === c.id }]" />
          </button>
          <div v-if="open === c.id" class="items">
            <div v-for="it in byDue(c)" :key="it.id" :class="['item', { done: it.done }]">
              <input type="checkbox" :checked="!!it.done" :aria-label="`${it.title} 做完了`" @change="store.toggleDone(c.id, it.id)" />
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2">
                  <span class="title text-[13.5px] flex-1 min-w-0 truncate">{{ it.title }}</span>
                  <span :class="['lead sm', itemState(it).tone]">{{ itemState(it).text }}</span>
                  <button type="button" class="icon-btn" :aria-label="`改${it.title}`" @click="editItem(c, it)"><span class="i-lucide-pencil" /></button>
                </div>
                <div v-if="it.scope" class="text-[12px] text-ink-2 mt-0.5">{{ it.scope }}</div>
                <div class="bar"><span :style="{ width: `${Math.round(it.progress * 100)}%` }" /></div>
                <div class="dates">
                  <span>App 的目标 {{ md(targetDate(it)) }}</span>
                  <span>截止 {{ md(it.due) }}</span>
                </div>
              </div>
            </div>
            <div v-if="!c.items.length" class="text-[12.5px] text-ink-3 px-1 py-2">还没加作业或考试。</div>
            <div class="flex gap-2 mt-2">
              <button type="button" class="add-btn" data-testid="add-item" @click="newItem(c)"><span class="i-lucide-plus" />加一项作业 / 考试</button>
              <span class="flex-1" />
              <button type="button" class="add-btn muted" @click="editCourse(c)"><span class="i-lucide-pencil" />改这门课</button>
            </div>
          </div>
        </div>
      </section>

      <!-- 作品集：证出来的东西一篇一篇摆着 -->
      <div class="group-title">作品集 · {{ works.length }} 篇</div>
      <section v-if="!works.length" class="mx-4 card-box empty">还没有。证出来一个，在下面传记的「今天这一页」写进去，就会摆在这里。</section>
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
        <div class="sheet-title">{{ opened.p.title }}</div>
        <div v-if="opened.p.from" class="text-[12px] text-ink-3 mt-1">{{ opened.p.from }}</div>
        <form v-if="editing" @submit.prevent="saveWork">
          <label class="lbl">题目<input v-model="draft.title" class="box" maxlength="80" placeholder="证出来的是什么" /></label>
          <div class="flex gap-3">
            <label class="lbl flex-1">哪天<input v-model="draft.date" class="box" type="date" /></label>
            <label class="lbl flex-[2]">出处<input v-model="draft.from" class="box" maxlength="120" placeholder="哪门课、哪次作业（可以不填）" /></label>
          </div>
          <label class="lbl">证明全文<textarea v-model="draft.body" class="box" rows="12" placeholder="把证明誊干净：$…$ 是行内公式，$$…$$ 单独一行" /></label>
          <div class="flex gap-2 mt-3">
            <van-button round block @click="editing = false">算了</van-button>
            <van-button type="primary" round block native-type="submit" :disabled="!draft.title.trim()">存好</van-button>
          </div>
        </form>
        <template v-else>
          <RichText v-if="opened.p.body" class="proof-body" :text="opened.p.body" block />
          <div v-else class="text-[13px] text-ink-3 mt-4">全文还没誊。</div>
          <van-button round block class="mt-4" data-testid="edit-work" @click="startEditWork">改一改</van-button>
        </template>
        <button type="button" class="del-link" @click="dropWork">删掉这一篇</button>
      </div>
    </van-popup>

    <!-- 加 / 改一门课 -->
    <van-popup :show="!!courseForm" position="bottom" round @update:show="(v: boolean) => !v && (courseForm = null)">
      <form v-if="courseForm" class="sheet" data-testid="course-sheet" @submit.prevent="saveCourse">
        <div class="sheet-title">{{ courseForm.id ? '改这门课' : '加一门课' }}</div>
        <label class="lbl">课名<input v-model="courseForm.name" class="box" maxlength="60" placeholder="课程名或课号" /></label>
        <label class="check"><input v-model="courseForm.incomplete" type="checkbox" />这门是 Incomplete，要补完</label>
        <div class="flex gap-2 mt-5">
          <van-button v-if="courseForm.id" round block @click="dropCourse">删掉这门课</van-button>
          <van-button type="primary" round block native-type="submit" :disabled="!courseForm.name.trim()">存好</van-button>
        </div>
      </form>
    </van-popup>

    <!-- 加 / 改一项作业、考试、project -->
    <van-popup :show="!!itemForm" position="bottom" round :style="{ maxHeight: '92%' }" @update:show="(v: boolean) => !v && (itemForm = null)">
      <form v-if="itemForm" class="sheet" data-testid="item-sheet" @submit.prevent="saveItem">
        <div class="text-[12px] text-ink-3">{{ itemForm.courseName }}</div>
        <div class="sheet-title">{{ itemForm.id ? '改这一项' : '加一项' }}</div>
        <label class="lbl">名字<input v-model="itemForm.title" class="box" maxlength="60" placeholder="作业、考试或 project 的名字" /></label>
        <label class="lbl">截止日期<input v-model="itemForm.due" class="box" type="date" /></label>
        <label class="lbl">包括什么<input v-model="itemForm.scope" class="box" maxlength="400" placeholder="哪几题、哪几章，照原样写" /></label>
        <label class="lbl">开头那一题<textarea v-model="itemForm.first" class="box" rows="2" maxlength="400" placeholder="摆在书桌上的第一题（可以不填）" /></label>
        <label class="lbl">讲义 / 教材位置<input v-model="itemForm.ref" class="box" maxlength="400" placeholder="可以不填" /></label>
        <div class="flex gap-3">
          <label class="lbl flex-1">大概要几天<input v-model.number="itemForm.days" class="box" type="number" min="0" max="60" step="1" /></label>
          <label class="lbl flex-1">做了 {{ itemForm.pct }}%<input v-model.number="itemForm.pct" class="range" type="range" min="0" max="100" step="5" /></label>
        </div>
        <div class="text-[11.5px] text-ink-3 mt-2">「领先 / 正在追几天」按截止日期往前 {{ TARGET_LEAD_DAYS }} 天、减去还要的功夫算。</div>
        <div class="flex gap-2 mt-4">
          <van-button v-if="itemForm.id" round block @click="dropItem">删掉</van-button>
          <van-button type="primary" round block native-type="submit" :disabled="!itemReady">存好</van-button>
        </div>
      </form>
    </van-popup>
  </div>
</template>

<style scoped>
.edit-btn,
.icon-btn {
  flex-shrink: 0;
  padding: 2px 4px;
  font-size: 14px;
  color: var(--ink-3);
}
.icon-btn:disabled {
  opacity: 0.3;
}
.blank-btn {
  display: block;
  width: 100%;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px dashed var(--accent-line);
  font-size: 13.5px;
  color: var(--accent-ink);
  text-align: left;
}
.add-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12.5px;
  color: var(--accent-ink);
}
.add-btn.muted {
  color: var(--ink-3);
}
.empty {
  font-size: 13px;
  line-height: 1.6;
  color: var(--ink-3);
}
.road-edit {
  margin-top: 6px;
}
.road-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
}
.road-row input[type='radio'] {
  accent-color: var(--accent);
}
.lbl {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 12px;
  font-size: 12.5px;
  color: var(--ink-3);
}
.box {
  width: 100%;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--panel);
  color: var(--ink);
  font-size: 14px;
  font-family: inherit;
  resize: vertical;
}
.range {
  width: 100%;
  margin-top: 8px;
  accent-color: var(--accent);
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  font-size: 13.5px;
  color: var(--ink);
}
.check input {
  accent-color: var(--accent);
}
.del-link {
  display: block;
  margin: 18px auto 0;
  font-size: 12.5px;
  color: var(--ink-3);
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
.area.tight {
  margin-top: 0;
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
