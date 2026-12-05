import { watch } from 'vue';
import { chatNote, noteTarget, type AcademicItem, type Course, type StudyNote } from '@app/shared';
import { useAcademicsStore } from '@/stores/academics';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';

/**
 * 记一笔（设计文档 §9.19 第 6 条，packages/shared/src/studyNotes.ts）：聊天里打"记一笔：…"、学业页那一项的"记一笔"、
 * 快捷指令说一句（云端收着，同步时记进来）。记在说到的那一项上，没说到就记在今天的书桌上那一项。
 * 记了她回一句，拉你趁热去写：触发条件 study-note（预设"你记了一笔"），记的内容就是聊天里你那条消息。
 */

export interface Noted {
  course: Course;
  item: AcademicItem;
  note: StudyNote;
}

/** 记下来；没有课可记为 null */
export function recordNote(text: string, from: StudyNote['from'], target?: { courseId: string; itemId: string }, at?: number, id?: string): Noted | null {
  const store = useAcademicsStore();
  const data = store.state.data;
  if (!data) return null;
  const hit = target
    ? (() => {
        const course = data.courses.find((c) => c.id === target.courseId);
        const item = course?.items.find((i) => i.id === target.itemId);
        return course && item ? { course, item } : null;
      })()
    : noteTarget(data.courses, text, store.today);
  if (!hit) return null;
  const note = store.addNote(hit.course.id, hit.item.id, text, from, at, id);
  return note ? { ...hit, note } : null;
}

/** 聊天里打的"记一笔：…"：记下来，返回这一轮要打开的触发条件；不是记一笔、没有课可记时为空 */
export function chatNoteFlags(text: string): string[] {
  const body = chatNote(text);
  return body && recordNote(body, 'chat') ? ['study-note'] : [];
}

/** 学业页、聊天 ＋ 里点的记一笔：在聊天里发出你记的"记一笔 · 课 · 项：…"，她回一句（chatId 不给时发给现在的她） */
export async function noteToHer(n: Noted, chatId?: string): Promise<void> {
  const chat = useChatStore();
  const ch = chatId ? chat.chatById(chatId) : (() => {
    const app = useAppStore();
    const chars = useCharacterStore();
    const her = chars.byId(app.activeCharacterId) ?? chars.list[0];
    return her ? (chat.chatOfCharacter(her.id) ?? chat.startChat(her)) : undefined;
  })();
  if (!ch) return;
  chat.push(ch.id, 'user', [{ type: 'text', text: `记一笔 · ${n.course.name} · ${n.item.title}：${n.note.text}` }]);
  // 她还在回上一句：等她说完再接你这条，不然这一笔她就不接话了
  if (chat.streams[ch.id]) {
    await new Promise<void>((done) => {
      const stopWatch = watch(() => chat.streams[ch.id], (s) => { if (!s) { stopWatch(); done(); } });
    });
  }
  await chat.generate(ch.id, undefined, { flags: ['study-note'] });
}

/** 去书桌时（陪伴学习带着"课 · 项"进来）：那一项记过的都摆出来；不是学业里的一项为 null */
export function notesForTask(task: string): { title: string; notes: StudyNote[] } | null {
  const [courseName, itemTitle] = task.split(' · ').map((s) => s.trim());
  const course = useAcademicsStore().state.data?.courses.find((c) => c.name.trim() === courseName);
  const item = course?.items.find((i) => i.title.trim() === itemTitle);
  return course && item?.notes?.length ? { title: `${course.name} · ${item.title}`, notes: item.notes } : null;
}
