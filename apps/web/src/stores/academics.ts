import { rhythmDate, type Academics } from '@app/shared';
import { defineStore } from 'pinia';
import { computed, reactive } from 'vue';
import { autoSave, getOne } from '@/db/idb';
import { demoAcademics } from '@/mock/academics';
import { useEnvironmentStore } from './environment';

/**
 * 学业（设计文档 §9.19）：课程、作业和考试、数学家之路、作品集。
 * 存在本机（settings 表的 academics 一项），多设备同步；第一次打开时放进演示数据。
 */
export const useAcademicsStore = defineStore('academics', () => {
  const state = reactive<{ data: Academics | null }>({ data: null });
  const today = computed(() => rhythmDate(new Date(), useEnvironmentStore().settings.timezone));

  const saver = autoSave('settings', () => (state.data ? [{ key: 'academics', value: state.data }] : []), () => state.data, {
    apply: ([c]) => {
      if (c && !c.deleted && valid(c.value)) state.data = c.value;
    },
  });

  function valid(v: unknown): v is Academics {
    const a = v as Academics | null;
    return !!a && typeof a.goal === 'string' && Array.isArray(a.road) && Array.isArray(a.courses) && Array.isArray(a.proofs);
  }

  async function hydrate() {
    const saved = await getOne<Academics>('settings', 'academics');
    state.data = valid(saved) ? saved : demoAcademics(today.value);
    saver.start();
  }

  function item(courseId: string, itemId: string) {
    return state.data?.courses.find((c) => c.id === courseId)?.items.find((i) => i.id === itemId);
  }

  /** 勾掉 / 取消勾掉一项 */
  function toggleDone(courseId: string, itemId: string) {
    const it = item(courseId, itemId);
    if (!it) return;
    it.done = !it.done;
    if (it.done) it.progress = 1;
  }

  /** 收进作品集 */
  function addProof(title: string) {
    const t = title.trim();
    if (!t || !state.data) return;
    state.data.proofs.unshift({ id: `p${Date.now().toString(36)}`, date: today.value, title: t.slice(0, 80) });
  }

  /** 把证明全文誊进作品集（空的就清掉） */
  function saveProofBody(id: string, body: string) {
    const p = state.data?.proofs.find((x) => x.id === id);
    if (!p) return;
    const t = body.trim();
    if (t) p.body = t.slice(0, 20000);
    else delete p.body;
  }

  return { state, today, hydrate, toggleDone, addProof, saveProofBody };
});
