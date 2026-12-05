import { rhythmDate, type AcademicItem, type Academics, type Course, type RoadStep } from '@app/shared';
import { defineStore } from 'pinia';
import { computed, reactive } from 'vue';
import { autoSave, getOne } from '@/db/idb';
import { useEnvironmentStore } from './environment';

/**
 * 学业（设计文档 §9.19）：课程、作业和考试、数学家之路、作品集。
 * 存在本机（settings 表的 academics 一项），多设备同步；里面只有你自己填的东西。
 */

const empty = (): Academics => ({ goal: '', road: [], courses: [], proofs: [] });

/**
 * 早先的版本第一次打开学业页时塞进去过一份演示数据，还存进了本机、同步到了别的设备。
 * 认出那几样（同样的 id 和名字）就去掉，你自己写的全留着。
 */
const OLD_DEMO_GOAL = '举世闻名的数学家，还要很有钱';
const OLD_DEMO_ROAD = '第一年全 A|资格考|找到导师|第一篇论文|举世闻名';
const OLD_DEMO_COURSES = new Map([
  ['analysis', 'Real Analysis'],
  ['algebra', 'Abstract Algebra'],
  ['topology', 'Topology'],
]);
const OLD_DEMO_PROOFS = new Map([
  ['p1', '用 Baire 纲定理证明一致有界原理'],
  ['p2', '紧度量空间上的连续函数一致连续'],
  ['p3', 'Sylow 第一定理'],
  ['p4', 'Heine–Borel：欧氏空间里的闭有界集是紧的'],
]);

export function dropOldDemo(a: Academics): Academics {
  return {
    goal: a.goal === OLD_DEMO_GOAL ? '' : a.goal,
    road: a.road.map((s) => s.title).join('|') === OLD_DEMO_ROAD ? [] : a.road,
    courses: a.courses.filter((c) => OLD_DEMO_COURSES.get(c.id) !== c.name),
    proofs: a.proofs.filter((p) => OLD_DEMO_PROOFS.get(p.id) !== p.title),
  };
}

const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const useAcademicsStore = defineStore('academics', () => {
  const state = reactive<{ data: Academics | null }>({ data: null });
  const today = computed(() => rhythmDate(new Date(), useEnvironmentStore().settings.timezone));

  const saver = autoSave('settings', () => (state.data ? [{ key: 'academics', value: state.data }] : []), () => state.data, {
    apply: ([c]) => {
      if (c && !c.deleted && valid(c.value)) state.data = dropOldDemo(c.value);
    },
  });

  function valid(v: unknown): v is Academics {
    const a = v as Academics | null;
    return !!a && typeof a.goal === 'string' && Array.isArray(a.road) && Array.isArray(a.courses) && Array.isArray(a.proofs);
  }

  async function hydrate() {
    const saved = await getOne<Academics>('settings', 'academics');
    state.data = valid(saved) ? saved : empty();
    saver.start();
    // 库里还是旧的演示数据：换成去掉演示的那份，自动保存会写回库里、同步出去
    if (valid(saved)) {
      const clean = dropOldDemo(saved);
      if (JSON.stringify(clean) !== JSON.stringify(saved)) state.data = clean;
    }
  }

  function data(): Academics {
    if (!state.data) state.data = empty();
    return state.data;
  }

  function course(courseId: string) {
    return state.data?.courses.find((c) => c.id === courseId);
  }

  function item(courseId: string, itemId: string) {
    return course(courseId)?.items.find((i) => i.id === itemId);
  }

  // —— 大目标、数学家之路 ——

  function setGoal(goal: string) {
    data().goal = goal.trim().slice(0, 120);
  }

  /** 整条路一起存：空名字的站去掉；正好一站是"现在"，它前面的算走过，后面的算还没到 */
  function setRoad(titles: string[], nowIndex: number) {
    const list = titles.map((t) => t.trim().slice(0, 40)).filter(Boolean);
    const at = Math.min(Math.max(nowIndex, 0), list.length - 1);
    data().road = list.map((title, i): RoadStep => ({ title, state: i < at ? 'done' : i === at ? 'now' : 'later' }));
  }

  // —— 课程 ——

  function saveCourse(courseId: string | null, patch: { name: string; incomplete: boolean }) {
    const name = patch.name.trim().slice(0, 60);
    if (!name) return null;
    const existing = courseId ? course(courseId) : undefined;
    if (existing) {
      existing.name = name;
      if (patch.incomplete) existing.incomplete = true;
      else delete existing.incomplete;
      return existing.id;
    }
    const c: Course = { id: newId('c'), name, items: [] };
    if (patch.incomplete) c.incomplete = true;
    data().courses.push(c);
    return c.id;
  }

  function removeCourse(courseId: string) {
    const d = data();
    d.courses = d.courses.filter((c) => c.id !== courseId);
  }

  // —— 作业、考试、project ——

  type ItemPatch = Omit<AcademicItem, 'id' | 'done'>;

  function saveItem(courseId: string, itemId: string | null, patch: ItemPatch) {
    const c = course(courseId);
    const title = patch.title.trim().slice(0, 80);
    if (!c || !title || !/^\d{4}-\d{2}-\d{2}$/.test(patch.due)) return;
    const clean: ItemPatch = {
      title,
      due: patch.due,
      days: Math.min(365, Math.max(0, Math.round(Number(patch.days) || 0))),
      progress: Math.min(1, Math.max(0, Number(patch.progress) || 0)),
    };
    for (const k of ['scope', 'first', 'ref'] as const) {
      const v = patch[k]?.trim();
      if (v) clean[k] = v.slice(0, 400);
    }
    const existing = itemId ? c.items.find((i) => i.id === itemId) : undefined;
    if (existing) {
      const done = existing.done;
      for (const k of ['scope', 'first', 'ref'] as const) delete existing[k];
      Object.assign(existing, clean);
      if (done) existing.done = true;
      return;
    }
    c.items.push({ id: newId('i'), ...clean });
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
    if (!t) return;
    data().proofs.unshift({ id: newId('p'), date: today.value, title: t.slice(0, 80) });
  }

  /** 改一篇的名字和出处 */
  function saveProofMeta(id: string, title: string, from: string) {
    const p = state.data?.proofs.find((x) => x.id === id);
    const t = title.trim();
    if (!p || !t) return;
    p.title = t.slice(0, 80);
    const f = from.trim();
    if (f) p.from = f.slice(0, 120);
    else delete p.from;
  }

  /** 把证明全文誊进作品集（空的就清掉） */
  function saveProofBody(id: string, body: string) {
    const p = state.data?.proofs.find((x) => x.id === id);
    if (!p) return;
    const t = body.trim();
    if (t) p.body = t.slice(0, 20000);
    else delete p.body;
  }

  function removeProof(id: string) {
    const d = data();
    d.proofs = d.proofs.filter((p) => p.id !== id);
  }

  return { state, today, hydrate, setGoal, setRoad, saveCourse, removeCourse, saveItem, removeItem, toggleDone, addProof, saveProofMeta, saveProofBody, removeProof };
});
