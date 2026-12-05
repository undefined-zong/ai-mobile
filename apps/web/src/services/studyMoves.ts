import { academicsMoves, shiftDate, STUDY_SESSION_MIN, studySnapshot, zonedDateKey, type StudyMove, type StudySnapshot } from '@app/shared';
import { useAcademicsStore } from '@/stores/academics';
import { useChatStore } from '@/stores/chat';
import { useEnvironmentStore } from '@/stores/environment';

/**
 * 学业上动过的（studyWatch.ts 的 StudyMove，第 5 条"起床几个小时还一样都没动"和"学业"那一块的"今天手上动过的"用）：
 * 学业页上记着的（进度、做完、记一笔、卡片、挑题、录作业、作品集），加上所有聊天里陪伴学习的学习卡。只看昨天、今天。
 */
export function studyMoves(now = Date.now()): StudyMove[] {
  const data = useAcademicsStore().state.data;
  const tz = useEnvironmentStore().settings.timezone;
  const since = shiftDate(zonedDateKey(now, tz), -1);
  const from = now - 3 * 86_400_000;
  const chats = useChatStore();
  const sessions: StudyMove[] = chats.chats.flatMap((c) => chats.list(c.id)
    .filter((m) => !m.deleted && m.createdAt >= from)
    .flatMap((m) => m.parts.flatMap((p) => {
      if (p.type !== 'study' || p.minutes < STUDY_SESSION_MIN) return [];
      const date = zonedDateKey(m.createdAt, tz);
      if (date < since) return [];
      const tasks = p.tasks?.length ? `，勾掉 ${p.tasks.filter((t) => t.done).length}/${p.tasks.length} 件` : '';
      const promise = p.promise ? `，约定"${p.promise.text}"${p.promise.kept ? '做到了' : '没做到'}` : '';
      const away = p.away ? `，中途离开 ${p.away} 次` : '';
      return [{ date, at: m.createdAt, what: `陪伴学习专注了 ${p.minutes} 分钟${tasks}${promise}${away}` }];
    })));
  return [...(data ? academicsMoves(data, since) : []), ...sessions];
}

/** 现在的学业（带上昨天、今天动过的）；没填学业时为 null */
export function studySnapshotNow(now = Date.now()): StudySnapshot | null {
  return studySnapshot(useAcademicsStore().state.data, studyMoves(now));
}
