<script setup lang="ts">
import {
  ACADEMICS_AI_LIMITS,
  ACADEMICS_CANVAS_LIMITS,
  ACADEMICS_TASKS,
  bioRows,
  STUDY_WATCH_LIMITS,
  CARD_KINDS,
  cardSuggestion,
  dayLog,
  type CardKind,
  zonedDateKey,
  zonedParts,
  anyBehind,
  lockView,
  newLockCode,
  chapterLabel,
  courseLead,
  currentChapter,
  DEFAULT_ITEM_DAYS,
  itemLead,
  leadLabel,
  monthLabel,
  nextItem,
  proofsInOrder,
  targetDate,
  TARGET_LEAD_DAYS,
  todayPick,
  type AcademicItem,
  type AcademicItemDraft,
  type AcademicItemPatch,
  type AcademicsAiSettings,
  type AcademicsCanvasSettings,
  type AcademicsChange,
  type AcademicsRedo,
  type Course,
  characterPronoun,
} from '@app/shared';
import { showConfirmDialog, showToast } from 'vant';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Avatar from '@/components/common/Avatar.vue';
import RichText from '@/components/common/RichText.vue';
import Segmented from '@/components/common/Segmented.vue';
import PageHeader from '@/layouts/PageHeader.vue';
import { useAcademicsStore } from '@/stores/academics';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useHubStore } from '@/stores/hub';
import { copyText } from '@/utils/errors';
import { useLibraryStore } from '@/stores/library';
import { useMemoryStore } from '@/stores/memory';
import { useEnvironmentStore } from '@/stores/environment';
import { usePersonaStore } from '@/stores/personas';
import { SECRET_IDS, useServicesStore } from '@/stores/services';
import { academicsStatus, academicsWriteStatus, draftAcademicItem, itemFormText, maybeAutoScan, runAcademics, runWriting, type AcademicsRunResult } from '@/services/academics';
import { testCanvas } from '@/services/canvas';
import { noteToHer, recordNote } from '@/services/studyNotes';

/**
 * 我的 → 学业（设计文档 §9.19），分三栏：
 * - 当前：AI 帮你填；你写的大目标和数学家之路，你在哪一站；今天的书桌（领先最少的那门课的下一项，整份摆好，点一下和她去书桌）；
 *   课程（每门课领先几天 / 正在追几天，点开才看日期，App 的目标比真截止早几天）；
 * - 作品集：AI 从材料里找出你证出来的东西，一篇一篇誊成全文摆着，点开看全文（公式用 KaTeX 显示），能让 AI 重写；
 * - 传记：AI 用将来那本传记的口吻一个月写一节，你的名字是书名，数学家之路上的一站是一章；
 *   每节下面是这个月收进作品集的几篇，两篇之间没写的日子是空白页。
 * - 作品集和传记全由 AI 写：收集完、照你给的填完接着写，到点自己写，也能点"让 AI 接着写"；写好的直接放进去，能撤销。
 * - AI 帮你填（「学业」的 API + "学业"预设）：打开这页时离上次超过设置的小时数就自己从程序里收集一遍，也能点"从程序里收集"；
 *   随口说一句、粘一段大纲让 AI 照着填；加一项时让 AI 补全空着的。看出来的先给你挑（AI 设置里开了"直接用上"就直接用上），用上后能撤销。
 * - 接 Canvas（AI 设置里填学校 Canvas 的地址和访问令牌，经过云端 Hub 读）：收集时课、作业、截止、交没交一起拉回来，连着 Canvas 的项能点开 Canvas 上的那一页。
 * 目标、路线、课程、每一项作业和考试也都能自己填、自己改、自己删；没填的地方空着，写着怎么填。
 */
const router = useRouter();
const route = useRoute();
const store = useAcademicsStore();

// —— 三栏：当前、作品集、传记（记在地址里，返回时还在那一栏）——
type Tab = 'now' | 'works' | 'bio';
const TABS: { value: Tab; label: string; icon: string }[] = [
  { value: 'now', label: '当前', icon: 'i-lucide-lamp-desk' },
  { value: 'works', label: '作品集', icon: 'i-lucide-scroll-text' },
  { value: 'bio', label: '传记', icon: 'i-lucide-book-open' },
];
const tab = computed<Tab>({
  get: () => (TABS.some((t) => t.value === route.query.tab) ? (route.query.tab as Tab) : 'now'),
  set: (v) => void router.replace({ query: { ...route.query, tab: v === 'now' ? undefined : v } }),
});
const app = useAppStore();
const chars = useCharacterStore();

onMounted(async () => {
  if (!store.state.data) await store.hydrate();
  maybeAutoScan();
});

const data = computed(() => store.state.data);
const her = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0]);
/** 她 / 他 / Ta：按角色卡选的人称 */
const herP = computed(() => characterPronoun(her.value));
const pick = computed(() => (data.value ? todayPick(data.value.courses, store.today) : null));
const pickLead = computed(() => (pick.value ? leadLabel(itemLead(pick.value.item, store.today)) : null));
const nowStep = computed(() => data.value?.road.findIndex((s) => s.state === 'now') ?? -1);
const me = computed(() => usePersonaStore().defaultPersona);
const rows = computed(() => (data.value ? bioRows(data.value.proofs, data.value.bio ?? [], data.value.road, store.today, dayLog(data.value)) : []));
/** 传记的这一章：数学家之路上现在这一站 */
const chapter = computed(() => {
  const road = data.value?.road ?? [];
  const now = currentChapter(road);
  return now ? chapterLabel(road, now) : '';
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
  /** 进度条被拉过（拉回原处也算）：存的时候按它判断做没做完 */
  pctMoved?: boolean;
}
const itemForm = ref<ItemForm | null>(null);
function newItem(c: Course) {
  itemForm.value = { courseId: c.id, courseName: c.name, id: null, title: '', scope: '', first: '', ref: '', due: '', days: DEFAULT_ITEM_DAYS, pct: 0 };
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
/** 让 AI 补全这一项：写了的不动，空着的补上（新加的一项连要几天也照 AI 估的） */
const itemDrafting = ref(false);
async function aiItem() {
  const f = itemForm.value;
  if (!f || itemDrafting.value) return;
  itemDrafting.value = true;
  const r = await draftAcademicItem(itemFormText(f.courseName, f, !f.id));
  itemDrafting.value = false;
  if (!r.ok) {
    showToast(r.reason);
    return;
  }
  // 等 AI 的时候表单关了或换了一项：不往别的表单里填
  if (itemForm.value !== f) return;
  const x = r.fields;
  let n = 0;
  for (const k of ['title', 'due', 'scope', 'first', 'ref'] as const) {
    const v = x[k];
    if (!f[k].trim() && v) {
      f[k] = v;
      n++;
    }
  }
  if (!f.id && x.days !== undefined && x.days !== f.days) {
    f.days = x.days;
    n++;
  }
  const pct = x.done ? 100 : x.progress !== undefined ? Math.round(x.progress * 100) : 0;
  if (!f.pct && pct) {
    f.pct = pct;
    n++;
  }
  showToast(n ? `补上了 ${n} 处` : '没找到能补的');
}
function saveItem() {
  const f = itemForm.value;
  if (!f || !itemReady.value) return;
  const fields = { title: f.title, scope: f.scope, first: f.first, ref: f.ref, due: f.due, days: f.days, progress: f.pct / 100 };
  const ok = f.id ? store.updateItem(f.courseId, f.id, fields, f.pctMoved) : store.addItem(f.courseId, fields);
  if (!ok) {
    showToast('名字和截止日期要填上');
    return;
  }
  // 录了新作业：传记里那天不是空白（第 7 条）
  if (!f.id) store.logDay(`录了${f.courseName} · ${f.title.trim()}`);
  itemForm.value = null;
}
async function dropItem() {
  const f = itemForm.value;
  if (!f?.id) return;
  if (!(await confirm(`删掉「${f.title || '这一项'}」？`, `从 ${f.courseName} 里删掉。`))) return;
  store.removeItem(f.courseId, f.id);
  itemForm.value = null;
}

/** AI 写的全文、传记一节分成一段一段（按行分；$$…$$ 里的换行不分），每段交给 RichText */
function paragraphs(text: string): string[] {
  const out: string[] = [];
  let open = '';
  const odd = (line: string) => (line.match(/\$\$/g) ?? []).length % 2 === 1;
  for (const line of text.split('\n')) {
    if (open) {
      open += `\n${line}`;
      if (odd(line)) {
        out.push(open);
        open = '';
      }
    } else if (line.trim()) {
      if (odd(line)) open = line;
      else out.push(line);
    }
  }
  if (open) out.push(open);
  return out;
}

function md(date: string) {
  const [, m, d] = date.split('-');
  return `${Number(m)} 月 ${Number(d)} 日`;
}

// —— AI 帮你填 ——
const aiStatus = computed(() => academicsStatus());
const aiPresetName = computed(() => useLibraryStore().presetForUse('academics')?.name ?? '');
const said = ref('');
const pending = computed(() => data.value?.pending ?? null);

function ago(at: number) {
  const min = Math.floor((Date.now() - at) / 60_000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  if (min < 1440) return `${Math.floor(min / 60)} 小时前`;
  return `${Math.floor(min / 1440)} 天前`;
}

/** AI 那一块底下的一行：正在做什么 / 上次怎么样 */
const aiLine = computed(() => {
  if (store.run.task) return { text: `正在${ACADEMICS_TASKS[store.run.task]}${store.run.step ? `：${store.run.step}` : '…'}`, error: false };
  const scan = data.value?.scan;
  if (!scan) return null;
  const head = `上次${ACADEMICS_TASKS[scan.task]} · ${ago(scan.at)}${scan.via === 'auto' ? '（自己看的）' : ''}`;
  if (scan.error) return { text: `${head} · 没看成：${scan.error}`, error: true };
  return { text: `${head} · ${scan.found ? `看出来 ${scan.found} 处` : '没看出要填的'}`, error: false };
});

function report(r: AcademicsRunResult) {
  if (!r.ok) showToast(r.reason);
  else if (!r.found) showToast('没看出要填的');
  else if (r.applied) showToast(`填好了 ${r.found} 处`);
  else openReview();
}
async function collect() {
  report(await runAcademics('academics-scan', { via: 'manual' }));
}
async function fill() {
  const r = await runAcademics('academics-fill', { input: said.value, via: 'manual' });
  if (r.ok) said.value = '';
  report(r);
}
function undo() {
  store.undoApplied();
  showToast('撤销了');
}

// —— AI 看出来的：挑着用 ——
const reviewOpen = ref(false);
const picked = ref<string[]>([]);
function openReview() {
  picked.value = (pending.value?.changes ?? []).filter(alive).map((c) => c.key);
  reviewOpen.value = true;
}
function applyPicked() {
  const addsWork = (pending.value?.changes ?? []).some((c) => c.kind === 'proof-add' && picked.value.includes(c.key));
  const n = store.applyPending(picked.value);
  reviewOpen.value = false;
  showToast(n ? `用上了 ${n} 处` : '一处都没用');
  // 作品集里多了几篇：让 AI 接着把全文写上
  if (addsWork) void runWriting({ via: 'auto' });
}
function dropPending() {
  store.dismissPending();
  reviewOpen.value = false;
}

function courseOf(id: string) {
  return data.value?.courses.find((c) => c.id === id);
}
/** 要改的课、项还在不在（AI 看完以后你可能删掉了） */
function alive(c: AcademicsChange) {
  if (c.kind === 'course-edit' || c.kind === 'item-add') return !!courseOf(c.courseId);
  if (c.kind === 'item-edit') return !!courseOf(c.courseId)?.items.some((i) => i.id === c.itemId);
  if (c.kind === 'proof-body') return !!data.value?.proofs.some((p) => p.id === c.proofId);
  return true;
}
const pctOf = (p: number) => `${Math.round(p * 100)}%`;
function itemLine(d: AcademicItemDraft) {
  return [d.title, `截止 ${md(d.due)}`, `要 ${d.days} 天`, d.done ? '做完了' : d.progress ? `做了 ${pctOf(d.progress)}` : '', d.scope ?? '', d.canvas ? '连着 Canvas' : ''].filter(Boolean).join(' · ');
}
function patchLines(old: AcademicItem, p: AcademicItemPatch) {
  const out: string[] = [];
  if (p.title !== undefined) out.push(`改名：${old.title} → ${p.title}`);
  if (p.due !== undefined) out.push(`截止：${md(old.due)} → ${md(p.due)}`);
  if (p.scope !== undefined) out.push(`包括：${p.scope}`);
  if (p.first !== undefined) out.push(`开头那一题：${p.first}`);
  if (p.ref !== undefined) out.push(`讲义 / 教材位置：${p.ref}`);
  if (p.days !== undefined) out.push(`要几天：${old.days} → ${p.days}`);
  if (p.progress !== undefined) out.push(`做了：${pctOf(old.progress)} → ${pctOf(p.progress)}`);
  if (p.done !== undefined) out.push(p.done ? '勾掉：做完了' : '取消勾掉');
  if (p.canvas !== undefined) out.push('连上 Canvas 上的这一项');
  return out;
}
/** 一处改动写成给你看的：标题和几行 */
function describe(c: AcademicsChange): { head: string; lines: string[] } {
  const gone = { head: '已经不在了', lines: ['这门课或这一项后来删掉了，用不上'] };
  switch (c.kind) {
    case 'goal':
      return { head: '大目标', lines: [c.goal, ...(data.value?.goal ? [`原来：${data.value.goal}`] : [])] };
    case 'road':
      return { head: '数学家之路', lines: [c.stops.map((s, i) => (i === c.now ? `【${s}】` : s)).join(' → ')] };
    case 'course-add':
      return { head: `加一门课：${c.name}${c.incomplete ? '（Incomplete）' : ''}${c.canvas ? '（连着 Canvas）' : ''}`, lines: c.items.map(itemLine) };
    case 'course-edit': {
      const co = courseOf(c.courseId);
      if (!co) return gone;
      const lines = [c.name ? `改名叫 ${c.name}` : '', c.incomplete === undefined ? '' : c.incomplete ? '标成 Incomplete' : '不再是 Incomplete', c.canvas ? '连上 Canvas 上的这门课' : ''].filter(Boolean);
      return { head: `改课：${co.name}`, lines };
    }
    case 'item-add': {
      const co = courseOf(c.courseId);
      return co ? { head: `${co.name} · 加一项`, lines: [itemLine(c.item), ...(c.item.first ? [`开头那一题：${c.item.first}`] : []), ...(c.item.ref ? [`讲义 / 教材位置：${c.item.ref}`] : [])] } : gone;
    }
    case 'item-edit': {
      const co = courseOf(c.courseId);
      const old = co?.items.find((i) => i.id === c.itemId);
      return co && old ? { head: `${co.name} · ${old.title}`, lines: patchLines(old, c.patch) } : gone;
    }
    case 'proof-add':
      return { head: '作品集 · 加一篇', lines: [`${c.title}（${md(c.date)}${c.from ? ` · ${c.from}` : ''}）`] };
    case 'proof-body': {
      const p = data.value?.proofs.find((x) => x.id === c.proofId);
      return p ? { head: '作品集 · 写全文', lines: [p.title] } : gone;
    }
    case 'bio':
      return { head: `传记 · ${monthLabel(c.month)}`, lines: [c.text.length > 80 ? `${c.text.slice(0, 80)}…` : c.text] };
  }
}

// —— AI 设置（连同接 Canvas）——
const aiForm = ref<AcademicsAiSettings | null>(null);
const services = useServicesStore();
const hub = useHubStore();
/** 快捷指令报你打开、关掉了哪个 App（学业第 1 条）：推到哪、上次收到的是什么 */
const appUseReady = computed(() => hub.connected && hub.supportsAppUse);
const appUseUrl = computed(() => `${hub.config.url}/v1/ingest/app`);
const lastApp = computed(() => {
  const e = hub.config.appEvents?.at(-1);
  if (!e) return '';
  const when = new Date(e.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  return `${when} ${e.event === 'open' ? '打开了' : '关掉了'}${e.app}`;
});
async function copyOut(text: string, what: string) {
  showToast((await copyText(text)) ? `${what}已复制` : '复制不了，长按选中手动复制');
}
/** Canvas 的地址、发几个字；访问令牌存在这台设备的 secrets 里 */
const canvasForm = ref<AcademicsCanvasSettings & { token: string }>({ ...store.canvasSettings, token: '' });
const canvasTest = ref<{ ok: boolean; text: string; fix?: string } | null>(null);
const canvasTesting = ref(false);
const hubCanvasState = computed(() => (hub.connected ? (hub.status && !hub.supportsCanvas ? '版本太旧' : '已连接') : '未连接'));
/** 她怎么看出你开始摆烂：词用空格或逗号隔开，变短按百分之几填 */
const watchForm = ref<{ words: string; shortPct: number; awayHours: number }>({ words: '', shortPct: 50, awayHours: 24 });
function openAiSettings() {
  aiForm.value = { ...store.aiSettings };
  const w = store.watchSettings;
  watchForm.value = { words: w.words.join(' '), shortPct: Math.round(w.shortRatio * 100), awayHours: w.awayHours };
  canvasForm.value = { ...store.canvasSettings, token: services.canvasToken };
  canvasTest.value = null;
  void hub.ensureStatus();
}
function saveCanvas() {
  const { token, ...settings } = canvasForm.value;
  store.setCanvasSettings(settings);
  services.setSecret(SECRET_IDS.canvasToken, token);
}
function saveAiSettings() {
  if (aiForm.value) store.setAiSettings(aiForm.value);
  const w = watchForm.value;
  store.setWatchSettings({ words: w.words.split(/[\s,，、]+/).filter(Boolean), shortRatio: w.shortPct / 100, awayHours: w.awayHours });
  saveCanvas();
  aiForm.value = null;
}
/** 测试连接：先存下填的地址和令牌，再读一下你是谁 */
async function testCanvasNow() {
  if (canvasTesting.value) return;
  saveCanvas();
  canvasTesting.value = true;
  const r = await testCanvas();
  canvasTesting.value = false;
  canvasTest.value = r.ok ? { ok: true, text: `连上了${r.name ? `：${r.name}` : ''}` } : { ok: false, text: r.reason, fix: r.fix };
}
function goFix(path: string) {
  aiForm.value = null;
  void router.push(path);
}

// —— 你说过要做的事：记忆里的待跟进（聊天里说过、带日子的），到日子她来等着看结果 ——
const memories = useMemoryStore();
const promised = computed(() =>
  chars.list
    .flatMap((c) => memories.activeOf(c.id).filter((m) => m.type === 'followup' && m.dueAt).map((m) => ({ id: m.id, text: m.content, due: m.dueAt as number, who: c.name })))
    .sort((a, b) => a.due - b.due)
    .slice(0, 12),
);
const promisedWho = computed(() => [...new Set(promised.value.map((p) => p.who))]);
function promiseDay(at: number): { text: string; due: boolean } {
  const tz = useEnvironmentStore().settings.timezone;
  const day = zonedDateKey(at, tz);
  const today = zonedDateKey(Date.now(), tz);
  if (day < today) return { text: `${md(day)} 到日子了`, due: true };
  if (day === today) return { text: '今天', due: true };
  return { text: md(day), due: false };
}

// —— 晚上锁手机（第 2 条）：几点锁你定，密码 App 出；只在早上换密码那一阵、锁着且课都领先时给看（screenLock.ts）——
const env = useEnvironmentStore();
const nowTick = ref(Date.now());
const tick = setInterval(() => {
  nowTick.value = Date.now();
}, 60_000);
onBeforeUnmount(() => clearInterval(tick));
const lock = computed(() => data.value?.lock ?? null);
const wakeTime = computed(() => env.settings.wakeTime);
const nowMin = computed(() => {
  const p = zonedParts(nowTick.value, env.settings.timezone);
  return p.hour * 60 + p.minute;
});
const lockNow = computed(() =>
  lock.value && data.value ? lockView(lock.value, { today: store.today, nowMin: nowMin.value, wakeTime: wakeTime.value, behind: anyBehind(data.value.courses, store.today) }) : null,
);
// 早上那一阵开着学业页也能等到：每分钟看一次该不该出新密码
watch(nowMin, () => store.lockRotate(nowMin.value, wakeTime.value), { immediate: true });
const lockShown = ref(false);
const lockForm = ref<{ at: string; code: string } | null>(null);
function openLock() {
  lockForm.value = { at: lock.value?.at ?? '01:30', code: lock.value?.code ?? newLockCode() };
}
/** 第一次设（或者设了还没点过"设好了"）：密码给你，在 iPhone 上设好再点 */
const lockFirst = computed(() => !lock.value?.setOn);
function saveLock() {
  const f = lockForm.value;
  if (!f) return;
  store.setLockTime(f.at, f.code);
  if (lockFirst.value) store.lockApplied();
  lockForm.value = null;
}
async function stopLock() {
  const code = lock.value?.code ?? '';
  try {
    await showConfirmDialog({ title: '不锁了？', message: `在 iPhone 的设置里关掉停用时间、屏幕使用时间密码要输密码：${code}`, confirmButtonText: '不锁了', cancelButtonText: '算了' });
  } catch {
    return;
  }
  store.clearLock();
  lockForm.value = null;
}

// —— 记一笔（第 6 条）：记在这一项上，她回一句拉你趁热去写 ——
const noteForm = ref<{ courseId: string; itemId: string; title: string; text: string } | null>(null);
const noteItem = computed(() => (noteForm.value ? data.value?.courses.find((c) => c.id === noteForm.value!.courseId)?.items.find((i) => i.id === noteForm.value!.itemId) ?? null : null));
function openNote(c: Course, it: AcademicItem) {
  noteForm.value = { courseId: c.id, itemId: it.id, title: `${c.name} · ${it.title}`, text: '' };
}
function saveNote() {
  const f = noteForm.value;
  if (!f?.text.trim()) return;
  const n = recordNote(f.text, 'item', { courseId: f.courseId, itemId: f.itemId });
  noteForm.value = null;
  if (n) {
    showToast('记下了');
    void noteToHer(n);
  }
}

function itemState(item: AcademicItem) {
  return item.done ? { text: '做完了', tone: 'clear' as const } : leadLabel(itemLead(item, store.today));
}

// —— 卡片和累了也能干（第 7 条）：你挑，她不派活；做了这些，传记里那天不是空白 ——
const cardsOf = ref<string | null>(null);
const cardsCourse = computed(() => data.value?.courses.find((c) => c.id === cardsOf.value) ?? null);
const cardForm = ref<{ id: string | null; kind: CardKind; title: string; body: string; source: string }>({ id: null, kind: 'def', title: '', body: '', source: '' });
const cardKindOptions = (Object.keys(CARD_KINDS) as CardKind[]).map((k) => ({ value: k, label: CARD_KINDS[k] }));
function openCards(c: Course) {
  cardsOf.value = c.id;
  const last = [...(c.cards ?? [])].sort((a, b) => b.at - a.at)[0];
  cardForm.value = { id: null, kind: 'def', title: '', body: '', source: last?.source ?? '' };
}
function editCard(id: string) {
  const k = cardsCourse.value?.cards?.find((x) => x.id === id);
  if (k) cardForm.value = { id: k.id, kind: k.kind, title: k.title, body: k.body, source: k.source ?? '' };
}
function saveCard() {
  const c = cardsCourse.value;
  const f = cardForm.value;
  if (!c) return;
  if (f.id) store.updateCard(c.id, f.id, f);
  else if (!store.addCard(c.id, f)) return showToast('名字或内容写一样');
  cardForm.value = { id: null, kind: f.kind, title: '', body: '', source: f.source };
}
/** 累了也能干那一栏：今天书桌上那门课（没有就第一门）的 */
const shelfCourse = computed(() => pick.value?.course ?? data.value?.courses[0] ?? null);
const shelfNext = computed(() => (shelfCourse.value ? nextItem(shelfCourse.value) : null));
const pickForm = ref<{ courseId: string; itemId: string; title: string; scope: string; ref: string; text: string } | null>(null);
function openPick() {
  const c = shelfCourse.value;
  const it = shelfNext.value;
  if (!c || !it) return;
  pickForm.value = { courseId: c.id, itemId: it.id, title: `${c.name} · ${it.title}`, scope: it.scope ?? '', ref: it.ref ?? '', text: it.first ?? '' };
}
function savePick() {
  const f = pickForm.value;
  if (!f || !store.pickProblem(f.courseId, f.itemId, f.text)) return;
  pickForm.value = null;
  showToast('摆上书桌了');
}
const proofForm = ref<{ title: string; from: string; body: string } | null>(null);
function saveProof() {
  const f = proofForm.value;
  if (!f?.title.trim()) return;
  if (!store.addProof(f.title, { from: f.from, body: f.body })) return showToast('作品集里已经有这个题目了');
  proofForm.value = null;
}

function toDesk() {
  const p = pick.value;
  if (!p) return;
  const task = [p.course.name, p.item.title, p.item.scope].filter(Boolean).join(' · ');
  void router.push({ path: '/scene/study', query: { task } });
}

/** 作品集：新的在前，编号按先后（和给 AI 看的 P1、P2 一样） */
const works = computed(() => proofsInOrder(data.value?.proofs ?? []).map((p, i) => ({ p, no: i + 1 })).reverse());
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
  if (!(await confirm(`删掉「${w.p.title}」？`, '作品集和传记里都不再有这一篇，AI 也不会再把它加回来。'))) return;
  store.removeProof(w.p.id);
  openId.value = null;
}

// —— 作品集和传记由 AI 写 ——
const writeStatus = computed(() => academicsWriteStatus());
const writing = computed(() => store.run.task === 'academics-write');
/** 正在重写的那一篇 / 那一节（按钮转圈用） */
const redoing = ref<AcademicsRedo | null>(null);

/** 作品集、传记最上面那一行：正在写什么 / 上次写得怎么样 */
const writeLine = computed(() => {
  if (store.run.task) return { text: `正在${ACADEMICS_TASKS[store.run.task]}${store.run.step ? `：${store.run.step}` : '…'}`, error: false };
  const w = data.value?.write;
  if (!w) return null;
  const head = `上次写 · ${ago(w.at)}${w.via === 'auto' ? '（自己写的）' : ''}`;
  if (w.error) return { text: `${head} · 没写成：${w.error}`, error: true };
  return { text: `${head} · ${w.found ? `写了 ${w.found} 处` : '都写好了'}`, error: false };
});

async function writeNow(redo?: AcademicsRedo) {
  redoing.value = redo ?? null;
  const r = await runWriting({ via: 'manual', redo });
  redoing.value = null;
  if (!r.ok) showToast(r.reason);
  else showToast(r.written ? `写好了 ${r.written} 处` : '都写好了，有新的再接着写');
}
function undoWrite() {
  store.undoWritten();
  showToast('撤销了');
}
</script>

<template>
  <div class="page" data-page="academics">
    <PageHeader title="学业" :subtitle="data ? `今天 ${md(store.today)}` : ''" :back="false" />
    <div v-if="data" class="page-scroll pb-8">
      <Segmented v-model="tab" :options="TABS" sticky data-testid="academics-tabs" />

      <!-- 当前：AI 帮你填、目标和数学家之路、今天的书桌、课程 -->
      <template v-if="tab === 'now'">
        <!-- AI 帮你填 -->
        <section class="mx-4 mt-3 card-box" data-testid="ai-fill">
          <div class="flex items-center gap-1.5">
            <span class="i-lucide-sparkles text-accent-ink" />
            <span class="flex-1 text-[13.5px] font-600">AI 帮你填</span>
            <button type="button" class="edit-btn" aria-label="AI 设置" data-testid="ai-settings" @click="openAiSettings"><span class="i-lucide-settings-2" /></button>
          </div>
          <form v-if="aiStatus.ok" class="mt-2" @submit.prevent="fill">
            <textarea
              v-model="said"
              class="area tight"
              rows="2"
              placeholder="随口说一句（下周五交 PS6，第 2–5 题），或者把课程大纲、作业要求整段粘进来"
              aria-label="给 AI 的"
            />
            <div class="flex gap-2 mt-2">
              <van-button size="small" round :loading="store.run.task === 'academics-scan'" :disabled="!!store.run.task" data-testid="ai-collect" @click="collect">
                从程序里收集
              </van-button>
              <span class="flex-1" />
              <van-button size="small" round type="primary" native-type="submit" :loading="store.run.task === 'academics-fill'" :disabled="!!store.run.task || !said.trim()">
                照这个填
              </van-button>
            </div>
          </form>
          <div v-else class="text-[12.5px] text-ink-3 mt-2 leading-relaxed">
            {{ aiStatus.reason }}
            <button type="button" class="add-btn" @click="goFix(aiStatus.fix)">去设置<span class="i-lucide-chevron-right" /></button>
          </div>
          <div v-if="aiLine" :class="['ai-line', { err: aiLine.error }]">{{ aiLine.text }}</div>
          <button v-if="pending" type="button" class="pending" data-testid="ai-pending" @click="openReview">
            <span class="flex-1 text-left">AI 看出来 {{ pending.changes.length }} 处可以填</span>
            <span>看看</span><span class="i-lucide-chevron-right" />
          </button>
          <div v-if="store.lastApplied" class="ai-line flex items-center">
            <span class="flex-1">刚才用上了 {{ store.lastApplied.count }} 处</span>
            <button type="button" class="add-btn" data-testid="ai-undo" @click="undo"><span class="i-lucide-undo-2" />撤销</button>
          </div>
        </section>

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
            <RichText :text="pick.item.first" />
          </div>
          <div v-if="pick.item.ref" class="text-[12px] text-ink-3 mt-1">{{ pick.item.ref }}</div>
          <!-- 这一项记过的（最近三笔），和随手再记一笔 -->
          <div v-for="n in (pick.item.notes ?? []).slice(-3)" :key="n.id" class="desk-note" data-testid="desk-note-row">
            <span class="i-lucide-notebook-pen shrink-0 mt-[3px]" />
            <span class="flex-1 min-w-0 line-clamp-2">{{ n.text }}</span>
            <span class="shrink-0 text-ink-3">{{ md(n.date) }}</span>
          </div>
          <button type="button" class="add-btn mt-2" data-testid="desk-note" @click="openNote(pick.course, pick.item)"><span class="i-lucide-notebook-pen" />记一笔</button>
          <van-button type="primary" round block class="mt-3" data-testid="to-desk" @click="toDesk">
            <span class="inline-flex items-center gap-1.5"><span class="i-lucide-lamp-desk" />{{ her ? `和${her.name}去书桌` : '去书桌' }}</span>
          </van-button>
        </section>

        <!-- 累了也能干：你挑一样 -->
        <section v-if="shelfCourse" class="mx-4 mt-3 card-box" data-testid="shelf">
          <div class="text-[13.5px] font-600">累了也能干</div>
          <button type="button" class="shelf-row" data-testid="shelf-cards" @click="openCards(shelfCourse)">
            <span class="i-lucide-layers shrink-0" />
            <span class="flex-1 min-w-0">抄卡片 · {{ shelfCourse.name }}<span class="block text-[12px] text-ink-3 truncate">下一张：{{ cardSuggestion(shelfCourse) }}</span></span>
          </button>
          <button type="button" class="shelf-row" data-testid="shelf-proof" @click="proofForm = { title: '', from: '', body: '' }">
            <span class="i-lucide-scroll-text shrink-0" />
            <span class="flex-1 min-w-0">把证出来的誊干净，收进作品集</span>
          </button>
          <button type="button" class="shelf-row" data-testid="shelf-item" @click="newItem(shelfCourse)">
            <span class="i-lucide-list-plus shrink-0" />
            <span class="flex-1 min-w-0">录新作业</span>
          </button>
          <button v-if="shelfNext" type="button" class="shelf-row" data-testid="shelf-pick" @click="openPick">
            <span class="i-lucide-crosshair shrink-0" />
            <span class="flex-1 min-w-0">读 {{ shelfNext.title }}，挑最想啃的那题</span>
          </button>
        </section>

        <!-- 课程 -->
        <div class="group-title flex items-center">
          <span class="flex-1">课程</span>
          <button type="button" class="add-btn" data-testid="add-course" @click="newCourse"><span class="i-lucide-plus" />加一门课</button>
        </div>
        <section v-if="!data.courses.length" class="mx-4 card-box empty" data-testid="courses-empty">
          这学期的课还没填。点上面「从程序里收集」让 AI 从聊天、日程这些地方找，或者把课程大纲粘进去让 AI 照着填；也可以点右上角「加一门课」自己加。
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
                    <a v-if="it.url" :href="it.url" target="_blank" rel="noopener noreferrer" class="icon-btn" :aria-label="`在 Canvas 上打开${it.title}`"><span class="i-lucide-external-link" /></a>
                    <button type="button" class="icon-btn" :aria-label="`给${it.title}记一笔`" data-testid="note-item" @click="openNote(c, it)"><span class="i-lucide-notebook-pen" /></button>
                    <button type="button" class="icon-btn" :aria-label="`改${it.title}`" @click="editItem(c, it)"><span class="i-lucide-pencil" /></button>
                  </div>
                  <div v-if="it.scope" class="text-[12px] text-ink-2 mt-0.5">{{ it.scope }}</div>
                  <div v-if="it.notes?.length" class="text-[12px] text-ink-3 mt-0.5 truncate">记过 {{ it.notes.length }} 笔 · {{ it.notes.at(-1)!.text }}</div>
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
                <button type="button" class="add-btn" data-testid="course-cards" @click="openCards(c)"><span class="i-lucide-layers" />卡片 {{ c.cards?.length ?? 0 }}</button>
                <span class="flex-1" />
                <button type="button" class="add-btn muted" @click="editCourse(c)"><span class="i-lucide-pencil" />改这门课</button>
              </div>
            </div>
          </div>
        </section>

        <!-- 晚上锁手机 -->
        <section class="mx-4 mt-3 card-box" data-testid="lock">
          <div class="flex items-center gap-2">
            <span class="i-lucide-lock text-[15px]" />
            <span class="text-[13.5px] font-600 flex-1">晚上锁手机</span>
            <button type="button" class="text-accent-ink text-[12.5px]" data-testid="lock-edit" @click="openLock">{{ lock ? '改' : '设一下' }}</button>
          </div>
          <div v-if="!lock || !lockNow" class="text-[12px] text-ink-3 mt-1 leading-relaxed">
            每晚到你定的点锁手机，只留这个 App。密码 App 出，你设上就收起来，白天点哪儿都看不到；每天早上起床后换一个新的。锁着的时候：有课在追看不到，课都领先能看。
          </div>
          <template v-else>
            <div class="text-[12px] text-ink-3 mt-1">每晚 {{ lock.at }} 锁，{{ wakeTime }} 解开<template v-if="lock.nextAt">；明早换密码时改成 {{ lock.nextAt }} 锁</template></div>
            <div v-if="lockNow.kind === 'set'" class="mt-2 text-[13px] leading-relaxed" data-testid="lock-rotate">
              {{ lockNow.until }} 前换个新密码：设置 → 屏幕使用时间 → 更改屏幕使用时间密码。旧的 <b class="num">{{ lockNow.old }}</b>，新的 <b class="num">{{ lockNow.code }}</b>
              <template v-if="lock.nextAt">。停用时间也一起改成 {{ lock.nextAt }} 到 {{ wakeTime }}。</template>
              <div class="mt-1 text-[11.5px] text-ink-3">换好或者过了 {{ lockNow.until }} 就收起来。</div>
              <div class="mt-1.5"><van-button size="small" round type="primary" @click="store.lockApplied()">换好了</van-button></div>
            </div>
            <div v-else-if="lockNow.kind === 'hidden'" class="mt-2 text-[13px]" data-testid="lock-hidden">有课在追，密码锁着的时候看不到；{{ lockNow.until }} 起床后换新的时候给你</div>
            <div v-else-if="lockNow.kind === 'sealed'" class="mt-2 text-[13px] text-ink-2" data-testid="lock-sealed">
              {{ lockNow.changed ? '今天换好了，密码收起来了' : '密码收起来了' }}；明早 {{ lockNow.from }} 起换新的时候再给你
            </div>
            <div v-else class="mt-2 text-[13px] flex items-center gap-2">
              <span>课都领先，想看就看</span>
              <b v-if="lockShown" class="num" data-testid="lock-code">{{ lockNow.code }}</b>
              <button v-else type="button" class="text-accent-ink" @click="lockShown = true">看密码</button>
            </div>
          </template>
        </section>

        <!-- 你说过要做的事 -->
        <section v-if="promised.length" class="mx-4 mt-3 card-box" data-testid="promised">
          <div class="text-[13.5px] font-600">你说过要做的事</div>
          <div class="text-[11.5px] text-ink-3 mt-0.5">聊天里说过、带日子的；到日子{{ promisedWho.length === 1 ? promisedWho[0] : 'Ta' }}会来等着看结果</div>
          <div v-for="p in promised" :key="p.id" class="promise-row">
            <span class="flex-1 min-w-0">{{ p.text }}<span v-if="promisedWho.length > 1" class="text-ink-3"> · 跟{{ p.who }}说的</span></span>
            <span :class="['shrink-0 text-[12px]', promiseDay(p.due).due ? 'text-warn' : 'text-ink-3']">{{ promiseDay(p.due).text }}</span>
          </div>
        </section>
      </template>

      <!-- 作品集和传记的头：全由 AI 写 -->
      <section v-else class="mx-4 mt-1 card-box writer" data-testid="ai-write">
        <div class="flex items-center gap-2">
          <span class="i-lucide-feather text-accent-ink shrink-0" />
          <div class="flex-1 min-w-0">
            <div class="text-[13.5px] font-600">{{ tab === 'works' ? '作品集由 AI 誊写' : '传记由 AI 执笔' }}</div>
            <div class="text-[11.5px] text-ink-3 mt-0.5 leading-snug">
              {{ tab === 'works' ? '从聊天、陪伴学习、你随口说的里找出你证出来的东西，誊成全文' : '一个月一节，用将来那本传记的口吻写；收集完会接着写' }}
            </div>
          </div>
          <van-button v-if="writeStatus.ok" size="small" round type="primary" :loading="writing && !redoing" :disabled="!!store.run.task" data-testid="ai-write-now" @click="writeNow()">
            让 AI 接着写
          </van-button>
        </div>
        <div v-if="!writeStatus.ok" class="text-[12.5px] text-ink-3 mt-2 leading-relaxed">
          {{ writeStatus.reason }}
          <button type="button" class="add-btn" @click="goFix(writeStatus.fix)">去设置<span class="i-lucide-chevron-right" /></button>
        </div>
        <div v-if="writeLine || store.lastWritten" class="ai-line flex items-center gap-2">
          <span :class="['flex-1 min-w-0', { 'text-warn': writeLine?.error }]">{{ writeLine?.text }}</span>
          <button v-if="store.lastWritten && !store.run.task" type="button" class="add-btn shrink-0" data-testid="ai-write-undo" @click="undoWrite"><span class="i-lucide-undo-2" />撤销</button>
        </div>
      </section>

      <!-- 作品集：证出来的东西一篇一篇摆着 -->
      <template v-if="tab === 'works'">
        <div class="group-title">共 {{ works.length }} 篇</div>
        <section v-if="!works.length" class="mx-4 card-box empty" data-testid="works-empty">
          证出来的东西会摆在这里。聊天里、陪伴学习时提一句证出来了什么，AI 收集完就把它誊成全文放进来。
        </section>
        <section v-else class="mx-4 works" data-testid="works">
          <button v-for="w in works" :key="w.p.id" class="work" @click="openWork(w.p.id)">
            <div class="work-no">No. {{ w.no }}</div>
            <RichText class="work-title" :text="w.p.title" />
            <div v-if="w.p.from" class="work-from">{{ w.p.from }}</div>
            <div class="work-foot">
              <span>{{ md(w.p.date) }}</span>
              <span v-if="w.p.body" class="i-lucide-scroll-text text-accent-ink" aria-label="全文写好了" />
              <span v-else class="text-[11px]">AI 待写</span>
            </div>
          </button>
        </section>
      </template>

      <!-- 传记：将来那本传记的样子 -->
      <section v-if="tab === 'bio'" class="mx-4 mt-3 bio" data-testid="bio">
        <div class="bio-name">{{ me.name }}传</div>
        <div v-if="chapter" class="bio-chapter">{{ chapter }}</div>
        <div v-if="!rows.length" class="bio-empty">传记从你证出来的第一样东西写起。AI 每次收集完，会接着写这个月这一节。</div>
        <template v-for="r in rows" :key="r.key">
          <div v-if="r.kind === 'chapter'" class="bio-part">{{ r.label }}</div>
          <div v-else-if="r.kind === 'month'" class="bio-month">
            <span class="flex-1">{{ r.label }}</span>
            <button
              v-if="writeStatus.ok && data.bio?.some((x) => x.month === r.month)"
              type="button"
              class="icon-btn"
              :disabled="!!store.run.task"
              :aria-label="`重写${r.label}这一节`"
              @click="writeNow({ month: r.month })"
            >
              <span :class="writing && redoing?.month === r.month ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-refresh-cw'" />
            </button>
          </div>
          <div v-else-if="r.kind === 'text'" class="bio-text">
            <RichText v-for="(t, i) in paragraphs(r.section.text)" :key="i" class="para" :text="t" block />
          </div>
          <div v-else-if="r.kind === 'unwritten'" class="bio-wait">这一节等 AI 来写</div>
          <div v-else-if="r.kind === 'blank'" class="bio-blank">空白 · {{ r.days }} 天</div>
          <div v-else-if="r.kind === 'day'" class="bio-day" data-testid="bio-day">
            <span class="bio-date">{{ md(r.date) }}</span>
            <span class="flex-1 min-w-0">{{ r.did.join('，') }}</span>
          </div>
          <button v-else type="button" class="bio-entry" @click="openWork(r.entry.id)">
            <span class="bio-date">{{ md(r.entry.date) }}</span>
            <span class="flex-1 min-w-0">
              <RichText class="bio-title" :text="r.entry.title" />
              <span v-if="r.entry.from" class="bio-from">{{ r.entry.from }}</span>
            </span>
            <span class="i-lucide-chevron-right text-ink-3 shrink-0 mt-[3px]" />
          </button>
        </template>
      </section>
    </div>

    <!-- 作品集里的一篇：证明全文 -->
    <van-popup :show="!!opened" position="bottom" round :style="{ height: '86%' }" @update:show="(v: boolean) => !v && (openId = null)">
      <div v-if="opened" class="sheet" data-testid="work-sheet">
        <div class="text-[12px] text-ink-3">No. {{ opened.no }} · {{ md(opened.p.date) }}</div>
        <RichText class="sheet-title" :text="opened.p.title" block />
        <div v-if="opened.p.from" class="text-[12px] text-ink-3 mt-1">{{ opened.p.from }}</div>
        <form v-if="editing" @submit.prevent="saveWork">
          <label class="lbl">题目<input v-model="draft.title" class="box" maxlength="80" placeholder="证出来的是什么" /></label>
          <div class="flex gap-3">
            <label class="lbl flex-1">哪天<input v-model="draft.date" class="box" type="date" /></label>
            <label class="lbl flex-[2]">出处<input v-model="draft.from" class="box" maxlength="120" placeholder="哪门课、哪次作业（可以不填）" /></label>
          </div>
          <label class="lbl">证明全文<textarea v-model="draft.body" class="box" rows="12" placeholder="$…$ 是行内公式，$$…$$ 单独一行" /></label>
          <div class="flex gap-2 mt-3">
            <van-button round block @click="editing = false">算了</van-button>
            <van-button type="primary" round block native-type="submit" :disabled="!draft.title.trim()">存好</van-button>
          </div>
        </form>
        <template v-else>
          <div v-if="opened.p.body" class="proof-body">
            <RichText v-for="(t, i) in paragraphs(opened.p.body)" :key="i" class="para" :text="t" block />
          </div>
          <div v-else class="text-[13px] text-ink-3 mt-4 leading-relaxed">
            <template v-if="writeStatus.ok">全文等 AI 来写：点下面"让 AI 写全文"，或者等它下次收集完接着写。</template>
            <template v-else>全文等 AI 来写。{{ writeStatus.reason }}</template>
          </div>
          <div class="flex gap-2 mt-4">
            <van-button
              v-if="writeStatus.ok"
              type="primary"
              round
              block
              :loading="writing && redoing?.proof === opened.p.id"
              :disabled="!!store.run.task"
              data-testid="redo-work"
              @click="writeNow({ proof: opened.p.id })"
            >
              {{ opened.p.body ? '让 AI 重写' : '让 AI 写全文' }}
            </van-button>
            <van-button round block data-testid="edit-work" @click="startEditWork">改一改</van-button>
          </div>
        </template>
        <button type="button" class="del-link" @click="dropWork">删掉这一篇</button>
      </div>
    </van-popup>

    <!-- AI 看出来的：挑着用 -->
    <van-popup :show="reviewOpen && !!pending" position="bottom" round :style="{ maxHeight: '88%' }" @update:show="(v: boolean) => !v && (reviewOpen = false)">
      <div v-if="pending" class="sheet" data-testid="review-sheet">
        <div class="text-[12px] text-ink-3">{{ ACADEMICS_TASKS[pending.task] }} · {{ ago(pending.at) }} · {{ pending.model }}</div>
        <div class="sheet-title">AI 看出来的</div>
        <div v-if="pending.note" class="text-[13px] text-ink-2 mt-1 leading-relaxed">{{ pending.note }}</div>
        <div class="mt-3">
          <label v-for="c in pending.changes" :key="c.key" :class="['change', { gone: !alive(c) }]">
            <input v-model="picked" type="checkbox" :value="c.key" :disabled="!alive(c)" />
            <div class="flex-1 min-w-0">
              <div class="change-head">{{ describe(c).head }}</div>
              <div v-for="(l, i) in describe(c).lines" :key="i" class="change-line">{{ l }}</div>
              <div v-if="c.why" class="change-why">{{ c.why }}</div>
            </div>
          </label>
        </div>
        <div class="flex gap-2 mt-4">
          <van-button round block @click="dropPending">都不要</van-button>
          <van-button type="primary" round block :disabled="!picked.length" data-testid="apply-picked" @click="applyPicked">用上选中的 {{ picked.length }} 处</van-button>
        </div>
      </div>
    </van-popup>

    <!-- AI 设置 -->
    <!-- 一门课的卡片 -->
    <van-popup :show="!!cardsCourse" position="bottom" round :style="{ height: '86%' }" @update:show="(v: boolean) => !v && (cardsOf = null)">
      <div v-if="cardsCourse" class="sheet" data-testid="cards-sheet">
        <div class="sheet-title">{{ cardsCourse.name }}的卡片 · {{ cardsCourse.cards?.length ?? 0 }} 张</div>
        <div class="text-[12px] text-ink-3">下一张抄：{{ cardSuggestion(cardsCourse) }}</div>
        <form class="mt-2" @submit.prevent="saveCard">
          <Segmented v-model="cardForm.kind" :options="cardKindOptions" />
          <input v-model="cardForm.title" class="box mt-2" placeholder="名字：紧集、Heine–Borel 定理" aria-label="卡片名字" />
          <textarea v-model="cardForm.body" class="box mt-2" rows="4" placeholder="内容，公式用 $…$" aria-label="卡片内容" />
          <input v-model="cardForm.source" class="box mt-2" placeholder="出处：讲义 §3.2、Rudin Thm 2.41" aria-label="出处" />
          <van-button type="primary" round block native-type="submit" class="!mt-2">{{ cardForm.id ? '存好' : '抄下这一张' }}</van-button>
        </form>
        <div v-for="k in [...(cardsCourse.cards ?? [])].reverse()" :key="k.id" class="study-card">
          <div class="flex items-center gap-2">
            <span class="text-[11.5px] text-accent-ink">{{ CARD_KINDS[k.kind] }}</span>
            <RichText class="flex-1 min-w-0 font-600 text-[13.5px]" :text="k.title" />
            <button type="button" class="icon-btn" :aria-label="`改${k.title}`" @click="editCard(k.id)"><span class="i-lucide-pencil" /></button>
            <button type="button" class="icon-btn" :aria-label="`删掉${k.title}`" @click="store.removeCard(cardsCourse.id, k.id)"><span class="i-lucide-x" /></button>
          </div>
          <RichText v-if="k.body" class="text-[13px] mt-1" :text="k.body" block />
          <div class="text-[11.5px] text-ink-3 mt-1">{{ k.source ? `${k.source} · ` : '' }}{{ md(k.date) }}</div>
        </div>
      </div>
    </van-popup>

    <!-- 读下一份作业，挑最想啃的那题 -->
    <van-popup :show="!!pickForm" position="bottom" round :style="{ maxHeight: '80%' }" @update:show="(v: boolean) => !v && (pickForm = null)">
      <form v-if="pickForm" class="sheet" data-testid="pick-sheet" @submit.prevent="savePick">
        <div class="sheet-title">{{ pickForm.title }}</div>
        <div v-if="pickForm.scope" class="text-[13px]">{{ pickForm.scope }}</div>
        <div v-if="pickForm.ref" class="text-[12px] text-ink-3 mt-1">{{ pickForm.ref }}</div>
        <label class="lbl mt-2">
          最想啃的那题（摆成书桌上开头那一题）
          <textarea v-model="pickForm.text" class="box" rows="3" aria-label="最想啃的那题" />
        </label>
        <van-button type="primary" round block native-type="submit" class="!mt-2" :disabled="!pickForm.text.trim()">就它了</van-button>
      </form>
    </van-popup>

    <!-- 誊一篇证明，收进作品集 -->
    <van-popup :show="!!proofForm" position="bottom" round :style="{ maxHeight: '90%' }" @update:show="(v: boolean) => !v && (proofForm = null)">
      <form v-if="proofForm" class="sheet" data-testid="proof-sheet" @submit.prevent="saveProof">
        <div class="sheet-title">誊一篇，收进作品集</div>
        <input v-model="proofForm.title" class="box mt-3" placeholder="题目：证明紧集上的连续函数一致连续" aria-label="题目" />
        <input v-model="proofForm.from" class="box mt-2" placeholder="出处：实分析 HW5 第 3 题" aria-label="出处" />
        <textarea v-model="proofForm.body" class="box mt-2" rows="8" placeholder="证明，公式用 $…$" aria-label="证明" />
        <van-button type="primary" round block native-type="submit" class="!mt-2" :disabled="!proofForm.title.trim()">收进作品集</van-button>
      </form>
    </van-popup>

    <!-- 记一笔 -->
    <van-popup :show="!!noteForm" position="bottom" round :style="{ maxHeight: '92%' }" @update:show="(v: boolean) => !v && (noteForm = null)">
      <form v-if="noteForm" class="sheet" data-testid="note-sheet" @submit.prevent="saveNote">
        <div class="sheet-title">记一笔 · {{ noteForm.title }}</div>
        <div v-for="n in noteItem?.notes ?? []" :key="n.id" class="promise-row">
          <span class="flex-1 min-w-0">{{ n.text }}</span>
          <span class="shrink-0 text-[12px] text-ink-3">{{ md(n.date) }}</span>
          <button type="button" class="icon-btn shrink-0" aria-label="删掉这一笔" @click="store.removeNote(noteForm.courseId, noteForm.itemId, n.id)"><span class="i-lucide-x" /></button>
        </div>
        <textarea v-model="noteForm.text" class="box mt-2 note-text" rows="12" maxlength="4000" placeholder="想到的思路、要查的东西，写多长都行" aria-label="记一笔" />
        <van-button type="primary" round block native-type="submit" class="!mt-3" :disabled="!noteForm.text.trim()">记下</van-button>
      </form>
    </van-popup>

    <!-- 晚上锁手机：几点锁、在 iPhone 上怎么设 -->
    <van-popup :show="!!lockForm" position="bottom" round :style="{ maxHeight: '92%' }" @update:show="(v: boolean) => !v && (lockForm = null)">
      <form v-if="lockForm" class="sheet" data-testid="lock-sheet" @submit.prevent="saveLock">
        <div class="sheet-title">晚上锁手机</div>
        <label class="lbl">
          几点锁
          <input v-model="lockForm.at" class="box" type="time" required />
        </label>
        <div class="text-[11.5px] text-ink-3">到起床时间（{{ wakeTime }}，环境设置里改）解开。<template v-if="!lockFirst">设好以后改几点锁要在 iPhone 上输密码，所以明早换密码的时候一起改。</template></div>
        <div class="lbl mt-3">在 iPhone 上设</div>
        <ol class="text-[12.5px] leading-relaxed pl-4 list-decimal">
          <li>设置 → 屏幕使用时间 → 停用时间：按计划，从 {{ lockForm.at }} 到 {{ wakeTime }}，打开"停用期间阻止"。</li>
          <li>始终允许：只留这个 App。加到主屏的网页 App 能不能出现在这个列表里说不准，找不到就只留"电话"。</li>
          <li v-if="lockFirst">"使用屏幕使用时间密码"，输入 <b class="num">{{ lockForm.code }}</b>，设好后点下面的"设好了"，密码就藏起来。</li>
          <li v-else>改了几点锁：明早换密码时，停用时间也照着改。</li>
        </ol>
        <div class="text-[11.5px] text-ink-3 mt-1">设密码、换密码的时候新密码你是看得到的；设密码时它还会问 Apple ID，知道 Apple ID 密码就能重设。这把锁拦的是半夜顺手打开。</div>
        <van-button type="primary" round block native-type="submit" class="!mt-3">{{ lockFirst ? '设好了' : '保存' }}</van-button>
        <van-button v-if="lock && (lockNow?.kind === 'set' || lockNow?.kind === 'open')" round block class="!mt-2" @click="stopLock">不锁了</van-button>
        <div v-else-if="lock" class="text-[11.5px] text-ink-3 mt-2 text-center">想不锁了：明早 {{ wakeTime }} 起换密码的时候能点「不锁了」</div>
      </form>
    </van-popup>

    <van-popup :show="!!aiForm" position="bottom" round :style="{ maxHeight: '92%' }" @update:show="(v: boolean) => !v && (aiForm = null)">
      <form v-if="aiForm" class="sheet" data-testid="ai-settings-sheet" @submit.prevent="saveAiSettings">
        <div class="sheet-title">AI 帮你填</div>
        <label class="lbl">
          打开学业页时，离上次收集超过几小时就自己再收集一遍（0 = 不自动）
          <input v-model.number="aiForm.autoHours" class="box" type="number" :min="ACADEMICS_AI_LIMITS.autoHours.min" :max="ACADEMICS_AI_LIMITS.autoHours.max" step="1" />
        </label>
        <label class="check"><input v-model="aiForm.autoApply" type="checkbox" />AI 看出来的直接用上，不先给我看（用上后能撤销）</label>
        <div class="flex gap-3">
          <label class="lbl flex-1">
            聊天、陪伴学习、一起看书往前看几天
            <input v-model.number="aiForm.pastDays" class="box" type="number" :min="ACADEMICS_AI_LIMITS.pastDays.min" :max="ACADEMICS_AI_LIMITS.pastDays.max" step="1" />
          </label>
          <label class="lbl flex-1">
            平行时空、Google 日历往后看几天
            <input v-model.number="aiForm.aheadDays" class="box" type="number" :min="ACADEMICS_AI_LIMITS.aheadDays.min" :max="ACADEMICS_AI_LIMITS.aheadDays.max" step="1" />
          </label>
        </div>
        <div class="text-[11.5px] text-ink-3 mt-3 leading-relaxed">从哪些地方收集、怎么认作业和截止日期，都在"学业"预设里改：关掉哪块程序填充块，程序就不去读那块。</div>
        <button type="button" class="link-row mt-3" @click="goFix('/me/api?feature=academics')">
          <span class="i-lucide-plug" /><span class="flex-1">学业的 API</span><span class="text-ink-3">{{ aiStatus.ok ? '接通了' : '没接通' }}</span><span class="i-lucide-chevron-right text-ink-3" />
        </button>
        <button type="button" class="link-row" @click="goFix('/me/presets?cat=academics')">
          <span class="i-lucide-scroll-text" /><span class="flex-1">学业预设</span><span class="text-ink-3 truncate max-w-[50%]">{{ aiPresetName || '没有' }}</span><span class="i-lucide-chevron-right text-ink-3" />
        </button>
        <div class="sheet-title mt-5">看出你开始摆烂</div>
        <div class="text-[11.5px] text-ink-3 leading-relaxed">
          每天看这几样：哪门课在追、每一项的三样（到了该动手的时候、进度是 0、一笔还空着，有一样就记）、欠着这些还打开了 B 站游戏（下面接了快捷指令的话）、你说了下面这些词、今天回话比平时短、好久没来、昨晚过了睡觉时间一个钟头还没睡。看出来当天就来找你（主动消息"看出你开始摆烂了"）；{{ herP }}怎么说写在对话、通话、主动消息预设的"学业"那几块里。
        </div>
        <label class="lbl">
          你说了这些词就当回事（空格或逗号隔开）
          <input v-model="watchForm.words" class="box" autocomplete="off" data-testid="watch-words" />
        </label>
        <div class="flex gap-3">
          <label class="lbl flex-1">
            今天回话平均只有平时的百分之几算变短
            <input v-model.number="watchForm.shortPct" class="box" type="number" :min="STUDY_WATCH_LIMITS.shortRatio.min * 100" :max="STUDY_WATCH_LIMITS.shortRatio.max * 100" step="5" />
          </label>
          <label class="lbl flex-1">
            多少小时没来算好久没来
            <input v-model.number="watchForm.awayHours" class="box" type="number" :min="STUDY_WATCH_LIMITS.awayHours.min" :max="STUDY_WATCH_LIMITS.awayHours.max" step="1" />
          </label>
        </div>
        <div class="sheet-title mt-5">打开 B 站、游戏时告诉{{ herP }}</div>
        <div class="text-[11.5px] text-ink-3 leading-relaxed" data-testid="app-use-help">
          欠着作业时，你第一次打开 B 站、游戏、小说这类 App，{{ herP }}马上来（"在看什么？带上我"）；关掉时拉你去书桌。什么都不欠时随便玩，{{ herP }}不提学习。网页 App 收不到快捷指令发来的东西，所以快捷指令发到你在「我的 → 云端与同步」里连的那个云端（不用另外再弄一个），App 同步时拿回来：
          <ol class="pl-4 mt-1 list-decimal">
            <li>快捷指令 → 自动化 → 新建 → App，选 B 站这些，勾"已打开"，选"立即运行"。</li>
            <li>动作加"获取 URL 内容"：网址填下面的，方法 POST；头部加 Authorization，值是 Bearer、一个空格、上报令牌；请求体 JSON，加两项文本：app 填 App 的名字（例如 哔哩哔哩），event 填 open。</li>
            <li>再建一个一样的，勾"已关闭"，event 填 close。几个 App 放在一个自动化里也行，app 那一项就写个总称。</li>
          </ol>
        </div>
        <template v-if="appUseReady">
          <div class="flex items-center gap-2 mt-1.5 text-[12px]">
            <span class="flex-1 min-w-0 truncate num">{{ appUseUrl }}</span>
            <button type="button" class="text-accent-ink shrink-0" @click="copyOut(appUseUrl, '网址')">复制网址</button>
            <button v-if="hub.config.ingestToken" type="button" class="text-accent-ink shrink-0" @click="copyOut(hub.config.ingestToken, '上报令牌')">复制令牌</button>
          </div>
          <div class="text-[11.5px] text-ink-3 mt-1">
            <template v-if="!hub.status?.ingestConfigured">还没有上报令牌：在 <RouterLink to="/me/workout-data" class="text-accent-ink">我的 → 手表数据</RouterLink> 建一个（和手表数据共用）。</template>
            <template v-else-if="!hub.config.ingestToken">令牌建在别的设备上：去那台复制，或者在 <RouterLink to="/me/workout-data" class="text-accent-ink">手表数据</RouterLink> 换一个（旧的马上失效）。</template>
            <template v-if="lastApp">上次收到：{{ lastApp }}</template>
          </div>
        </template>
        <div v-else class="text-[11.5px] text-warn mt-1">要先连上云端（我的 → 云端与同步），并部署最新的 Worker。</div>
        <div class="sheet-title mt-5">说一句记一笔</div>
        <div class="text-[11.5px] text-ink-3 leading-relaxed" data-testid="voice-note-help">
          走在路上想到个思路，说一句就记下，{{ herP }}马上回你。聊天里 ＋ → 记一笔、打"记一笔：…"，今天的书桌上、课下面每一项的笔记图标也能记。说的这条同样发到「云端与同步」连的那个云端。记在说到的那一项上，没说到就记在今天的书桌上那一项。
          快捷指令新建一个：动作"听写文本"，再加"获取 URL 内容"：网址 <span class="num">{{ hub.config.url }}/v1/ingest/note</span>，方法 POST，头部和上面一样，请求体 JSON 加一项文本 text，值选"听写的文本"。放到主屏或者叫 Siri 运行。
        </div>
        <button v-if="appUseReady && hub.supportsVoiceNotes" type="button" class="text-accent-ink text-[12px] mt-1" @click="copyOut(`${hub.config.url}/v1/ingest/note`, '网址')">复制记一笔的网址</button>
        <div class="sheet-title mt-5">接 Canvas</div>
        <label class="lbl">
          学校 Canvas 的地址
          <input v-model="canvasForm.base" class="box" inputmode="url" autocomplete="off" placeholder="https://canvas.你的学校.edu" />
        </label>
        <label class="lbl">
          访问令牌（只存在这台设备）
          <input v-model="canvasForm.token" class="box" type="password" autocomplete="off" placeholder="Canvas → 账户 → 设置 → 新访问许可证" />
        </label>
        <div class="flex gap-3">
          <label class="lbl flex-1">
            每项作业的说明最多发几个字（0 = 不发）
            <input v-model.number="canvasForm.detailChars" class="box" type="number" :min="ACADEMICS_CANVAS_LIMITS.detailChars.min" :max="ACADEMICS_CANVAS_LIMITS.detailChars.max" step="100" />
          </label>
          <label class="lbl flex-1">
            每门课的大纲最多发几个字（0 = 不发）
            <input v-model.number="canvasForm.syllabusChars" class="box" type="number" :min="ACADEMICS_CANVAS_LIMITS.syllabusChars.min" :max="ACADEMICS_CANVAS_LIMITS.syllabusChars.max" step="500" />
          </label>
        </div>
        <div class="text-[11.5px] text-ink-3 mt-3 leading-relaxed">
          令牌在 Canvas 左边的"账户 → 设置"里，"已批准的集成"下面点"新访问许可证"生成（英文界面是 Account → Settings → New Access Token）。
          Canvas 不让浏览器直接读，经过你的云端（我的 → 云端与同步，就是那一个）转一下，令牌只随每次请求带过去，云端不存。
          接上以后，从程序里收集时把 Canvas 上的课、作业、截止、交没交、课程大纲和日历上的考试一起交给 AI（往前、往后看几天按上面的设置）；截止日期和交没交以 Canvas 为准，AI 漏掉的还没交的作业程序自己补上。
        </div>
        <div class="flex items-center gap-3 mt-3">
          <button type="button" class="add-btn" :disabled="canvasTesting" @click="testCanvasNow">
            <span :class="canvasTesting ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-plug-zap'" />测试连接
          </button>
          <span v-if="canvasTest" :class="['text-[12px] flex-1 min-w-0', canvasTest.ok ? 'text-ink-2' : 'text-warn']">{{ canvasTest.text }}</span>
        </div>
        <button type="button" class="link-row mt-2" @click="goFix('/me/sync')">
          <span class="i-lucide-cloud" /><span class="flex-1">云端与同步</span><span class="text-ink-3">{{ hubCanvasState }}</span><span class="i-lucide-chevron-right text-ink-3" />
        </button>
        <div v-if="data?.canvasSkip?.length" class="src-row items-center">
          <span class="flex-1">你删掉过的 {{ data.canvasSkip.length }} 门课和项，程序不再从 Canvas 补回来</span>
          <button type="button" class="text-accent-ink" @click="store.clearCanvasSkip()">清空</button>
        </div>
        <template v-if="data?.scan?.sources.length">
          <div class="text-[12px] text-ink-3 mt-4">上次发给 AI 的材料</div>
          <div v-for="src in data.scan.sources" :key="src.name" class="src-row">
            <span class="flex-1 min-w-0 truncate">{{ src.name }}</span><span>{{ src.chars ? `${src.chars} 字` : '没有内容' }}</span>
          </div>
          <div v-for="(n, i) in data.scan.notes ?? []" :key="i" class="src-note">{{ n }}</div>
        </template>
        <van-button type="primary" round block class="mt-5" native-type="submit">存好</van-button>
      </form>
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
        <button v-if="aiStatus.ok" type="button" class="add-btn mt-2" :disabled="itemDrafting" data-testid="ai-item" @click="aiItem">
          <span :class="itemDrafting ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-sparkles'" />{{ itemDrafting ? 'AI 在找…' : '让 AI 补全空着的' }}
        </button>
        <label class="lbl">名字<input v-model="itemForm.title" class="box" maxlength="60" placeholder="作业、考试或 project 的名字" /></label>
        <label class="lbl">截止日期<input v-model="itemForm.due" class="box" type="date" /></label>
        <label class="lbl">包括什么<input v-model="itemForm.scope" class="box" maxlength="400" placeholder="哪几题、哪几章，照原样写" /></label>
        <label class="lbl">开头那一题<textarea v-model="itemForm.first" class="box" rows="2" maxlength="400" placeholder="摆在书桌上的第一题（可以不填）" /></label>
        <label class="lbl">讲义 / 教材位置<input v-model="itemForm.ref" class="box" maxlength="400" placeholder="可以不填" /></label>
        <div class="flex gap-3">
          <label class="lbl flex-1">大概要几天<input v-model.number="itemForm.days" class="box" type="number" min="0" max="60" step="1" /></label>
          <label class="lbl flex-1">做了 {{ itemForm.pct }}%<input v-model.number="itemForm.pct" class="range" type="range" min="0" max="100" step="5" @input="itemForm.pctMoved = true" /></label>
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
.note-text {
  min-height: 42vh;
}
.desk-note {
  display: flex;
  gap: 6px;
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ink-2);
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
.shelf-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  width: 100%;
  padding: 9px 0 0;
  text-align: left;
  font-size: 13.5px;
  line-height: 1.45;
}
.study-card {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--bg-2);
}
.bio-day {
  display: flex;
  gap: 10px;
  padding: 6px 0;
  font-size: 12.5px;
  color: var(--ink-2);
}
.promise-row {
  display: flex;
  gap: 10px;
  align-items: baseline;
  padding: 8px 0 0;
  font-size: 13px;
  line-height: 1.5;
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
  display: block;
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
.ai-line {
  margin-top: 8px;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ink-3);
}
.ai-line.err {
  color: var(--warn);
}
.pending {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  margin-top: 10px;
  padding: 9px 12px;
  border-radius: 12px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-line);
  color: var(--accent-ink);
  font-size: 13px;
  font-weight: 600;
}
.change {
  display: flex;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--panel);
}
.change + .change {
  margin-top: 6px;
}
.change input {
  margin-top: 3px;
  accent-color: var(--accent);
}
.change.gone {
  opacity: 0.5;
}
.change-head {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink);
}
.change-line {
  margin-top: 2px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--ink-2);
}
.change-why {
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--ink-3);
}
.link-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
  font-size: 13.5px;
  color: var(--ink);
  text-align: left;
}
.src-row {
  display: flex;
  gap: 8px;
  padding: 5px 0;
  font-size: 12px;
  color: var(--ink-2);
}
.src-note {
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--warn);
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
.writer {
  background: linear-gradient(150deg, var(--accent-soft), transparent 70%), var(--surface);
  border-color: var(--accent-line);
}
.work-from {
  margin-top: 4px;
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--ink-3);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.bio-empty {
  margin: 18px 4px 10px;
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 1.6;
  text-align: center;
  color: var(--ink-3);
}
.bio-part {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 26px 0 6px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--accent-ink);
}
.bio-part::before,
.bio-part::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--accent-line);
}
.bio-month {
  display: flex;
  align-items: center;
  margin: 20px 0 6px;
  font-size: 12px;
  color: var(--ink-3);
  letter-spacing: 0.04em;
}
.bio-text {
  font-size: 15px;
  line-height: 1.9;
  color: var(--ink);
}
.bio-text .para {
  text-indent: 2em;
}
.bio-text .para + .para,
.proof-body .para + .para {
  margin-top: 0.6em;
}
.bio-wait {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px dashed var(--accent-line);
  font-family: var(--font-sans);
  font-size: 12.5px;
  color: var(--accent-ink);
}
.bio-entry {
  display: flex;
  gap: 12px;
  width: 100%;
  padding: 8px 0;
  text-align: left;
  color: inherit;
}
.bio-text + .bio-entry,
.bio-wait + .bio-entry {
  margin-top: 8px;
  border-top: 1px solid var(--border);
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
  display: block;
  font-family: var(--font-serif);
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--ink-2);
}
.bio-from {
  display: block;
  margin-top: 2px;
  font-size: 11.5px;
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
