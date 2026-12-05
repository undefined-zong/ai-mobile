import { rhythmDate, type AcademicItem, type Academics } from '@app/shared';
import { defineStore } from 'pinia';
import { computed, reactive } from 'vue';
import { autoSave, getOne } from '@/db/idb';
import { uid } from '@/utils/id';
import { useEnvironmentStore } from './environment';

/**
 * 学业（设计文档 §9.19）：课程、作业和考试、数学家之路、作品集。
 * 存在本机（settings 表的 academics 一项），多设备同步。全部由你自己填：没填的地方是空的。
 */

/** 早先版本放进去的演示内容（按 id 和名字一起认，你自己加的不会碰到） */
const DEMO_COURSES: Record<string, string> = { analysis: 'Real Analysis', algebra: 'Abstract Algebra', topology: 'Topology' };
const DEMO_PROOFS: Record<string, string> = {
  p1: '用 Baire 纲定理证明一致有界原理',
  p2: '紧度量空间上的连续函数一致连续',
  p3: 'Sylow 第一定理',
  p4: 'Heine–Borel：欧氏空间里的闭有界集是紧的',
};
const DEMO_ROAD = ['第一年全 A', '资格考', '找到导师', '第一篇论文', '举世闻名'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type ItemFields = Omit<AcademicItem, 'id' | 'done'>;

function clamp01(n: number) {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

/** 演示内容清掉，你填的原样留着 */
function withoutDemo(a: Academics): Academics {
  const demoRoad = a.road.length === DEMO_ROAD.length && a.road.every((s, i) => s.title === DEMO_ROAD[i]);
  return {
    ...a,
    road: demoRoad ? [] : a.road,
    courses: a.courses.filter((c) => DEMO_COURSES[c.id] !== c.name),
    proofs: a.proofs.filter((p) => DEMO_PROOFS[p.id] !== p.title),
  };
}

export const useAcademicsStore = defineStore('academics', () => {
  const state = reactive<{ data: Academics | null }>({ data: null });
  const today = computed(() => rhythmDate(new Date(), useEnvironmentStore().settings.timezone));

  const saver = autoSave('settings', () => (state.data ? [{ key: 'academics', value: state.data }] : []), () => state.data, {
    apply: ([c]) => {
      if (c && !c.deleted && valid(c.value)) state.data = withoutDemo(c.value);
    },
  });

  function valid(v: unknown): v is Academics {
    const a = v as Academics | null;
    return !!a && typeof a.goal === 'string' && Array.isArray(a.road) && Array.isArray(a.courses) && Array.isArray(a.proofs);
  }

  async function hydrate() {
    const saved = await getOne<Academics>('settings', 'academics');
    state.data = valid(saved) ? withoutDemo(saved) : { goal: '', road: [], courses: [], proofs: [] };
    saver.start();
  }

  function course(courseId: string) {
    return state.data?.courses.find((c) => c.id === courseId);
  }

  function item(courseId: string, itemId: string) {
    return course(courseId)?.items.find((i) => i.id === itemId);
  }

  // —— 大目标和数学家之路 ——

  function setGoal(text: string) {
    if (state.data) state.data.goal = text.trim().slice(0, 120);
  }

  /** 整条路换成这几站；now 是你现在在的那一站（之前的算走过了） */
  function setRoad(titles: string[], now: number) {
    if (!state.data) return;
    const list = titles.map((t, i) => ({ title: t.trim().slice(0, 30), i })).filter((s) => s.title);
    // 空着的那几站去掉以后，"现在这一站"落在原来那站或它后面第一站上
    const at = list.findIndex((s) => s.i >= now);
    state.data.road = list.map((s, k) => ({ title: s.title, state: k < at ? 'done' : k === at ? 'now' : 'later' }));
  }

  // —— 课程 ——

  function addCourse(name: string, incomplete: boolean): string | null {
    const n = name.trim().slice(0, 60);
    if (!n || !state.data) return null;
    const id = uid('c');
    state.data.courses.push({ id, name: n, ...(incomplete ? { incomplete: true } : {}), items: [] });
    return id;
  }

  function updateCourse(courseId: string, name: string, incomplete: boolean) {
    const c = course(courseId);
    const n = name.trim().slice(0, 60);
    if (!c || !n) return;
    c.name = n;
    if (incomplete) c.incomplete = true;
    else delete c.incomplete;
  }

  function removeCourse(courseId: string) {
    if (state.data) state.data.courses = state.data.courses.filter((c) => c.id !== courseId);
  }

  // —— 作业、考试、project ——

  function clean(f: ItemFields): ItemFields | null {
    const title = f.title.trim().slice(0, 60);
    if (!title || !DATE_RE.test(f.due)) return null;
    const out: ItemFields = { title, due: f.due, days: Math.max(0, Math.min(60, Math.round(Number(f.days) || 0))), progress: clamp01(Number(f.progress)) };
    for (const k of ['scope', 'first', 'ref'] as const) {
      const v = f[k]?.trim();
      if (v) out[k] = v.slice(0, 400);
    }
    return out;
  }

  function addItem(courseId: string, fields: ItemFields): boolean {
    const c = course(courseId);
    const f = clean(fields);
    if (!c || !f) return false;
    c.items.push({ id: uid('i'), ...f, ...(f.progress >= 1 ? { done: true } : {}) });
    return true;
  }

  function updateItem(courseId: string, itemId: string, fields: ItemFields): boolean {
    const c = course(courseId);
    const f = clean(fields);
    const i = c?.items.findIndex((x) => x.id === itemId) ?? -1;
    if (!c || !f || i < 0) return false;
    const old = c.items[i] as AcademicItem;
    // 进度动了：到 100% 算做完；没动：照旧（勾掉又取消的那项，改个名字不会自己变回做完）
    const done = f.progress !== old.progress ? f.progress >= 1 : !!old.done;
    c.items[i] = { id: old.id, ...f, ...(done ? { done } : {}) };
    return true;
  }

  function removeItem(courseId: string, itemId: string) {
    const c = course(courseId);
    if (c) c.items = c.items.filter((i) => i.id !== itemId);
  }

  /** 勾掉 / 取消勾掉一项 */
  function toggleDone(courseId: string, itemId: string) {
    const it = item(courseId, itemId);
    if (!it) return;
    it.done = !it.done;
    if (it.done) it.progress = 1;
  }

  // —— 作品集 ——

  /** 收进作品集 */
  function addProof(title: string) {
    const t = title.trim();
    if (!t || !state.data) return;
    state.data.proofs.unshift({ id: `p${Date.now().toString(36)}`, date: today.value, title: t.slice(0, 80) });
  }

  /** 改作品集里的一篇：题目、哪天、出处、誊干净的全文（出处和全文空着就清掉） */
  function updateProof(id: string, f: { title: string; date: string; from: string; body: string }) {
    const p = state.data?.proofs.find((x) => x.id === id);
    const title = f.title.trim().slice(0, 80);
    if (!p || !title) return false;
    p.title = title;
    if (DATE_RE.test(f.date)) p.date = f.date;
    const from = f.from.trim().slice(0, 120);
    if (from) p.from = from;
    else delete p.from;
    const body = f.body.trim().slice(0, 20000);
    if (body) p.body = body;
    else delete p.body;
    return true;
  }

  function removeProof(id: string) {
    if (state.data) state.data.proofs = state.data.proofs.filter((p) => p.id !== id);
  }

  return {
    state,
    today,
    hydrate,
    setGoal,
    setRoad,
    addCourse,
    updateCourse,
    removeCourse,
    addItem,
    updateItem,
    removeItem,
    toggleDone,
    addProof,
    updateProof,
    removeProof,
  };
});

