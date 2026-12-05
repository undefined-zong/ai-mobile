import { owedSignals, studyBlock, studyFlags, studySignals, todayPick, type AppBlockFill, type Message, type StudyFlag, type StudySignal, type StudySnapshot } from '@app/shared';
import { useAcademicsStore } from '@/stores/academics';
import { useEnvironmentStore } from '@/stores/environment';
import { useHubStore } from '@/stores/hub';
import { studySnapshotNow } from '@/services/studyMoves';

/**
 * "学业"那一块（程序填充块 study，设计文档 §9.19 第 5 条）：你的大目标、每门课领先或正在追几天、今天最该做的，
 * 今天手上动过的，和角色今天留意到的（studyWatch.ts：在追的课、该动手还没动的、起床几个小时学业上一样都没动、好久没来）。
 * 聊天、通话、主动消息都带上（云端按手机上传的学业现算，见 stores/hub.ts）。她拿这些怎么对你写在预设里，
 * 触发条件 study（填了学业）、study-slacking（今天看出你开始摆烂了）。学业页什么都没填时没有这一块。
 */

type Msg = Pick<Message, 'role' | 'text' | 'createdAt' | 'deleted' | 'proactive'>;

export interface StudyWatch {
  snapshot: StudySnapshot | null;
  signals: StudySignal[];
  flags: StudyFlag[];
}

/** 现在的学业和她今天留意到的（history 是和她的聊天记录） */
export function studyWatchOf(history: Msg[], now = Date.now()): StudyWatch {
  const snapshot = studySnapshotNow(now);
  const env = useEnvironmentStore().settings;
  const extra = { apps: useHubStore().config.appEvents, sleepTime: env.sleepTime, wakeTime: env.wakeTime };
  const signals = snapshot ? studySignals(snapshot, history.map((m) => ({ role: m.role, text: m.text, createdAt: m.createdAt, deleted: m.deleted, proactive: m.proactive })), now, env.timezone, extra) : [];
  return { snapshot, signals, flags: studyFlags(snapshot, signals) };
}

/** 欠着的（有课在追、该动手的还一点没动）；不欠是空的。欠着时她才拉你去书桌，不欠时你随便玩 */
export function studyOwed(now = Date.now()): StudySignal[] {
  return owedSignals(studyWatchOf([], now).signals);
}

/** 去书桌时"今天学什么"填的：领先最少的那门课的下一项（同学业页的"今天的书桌"）；没有课为 null */
export function deskTask(): string | null {
  const store = useAcademicsStore();
  const p = store.state.data ? todayPick(store.state.data.courses, store.today) : null;
  return p ? [p.course.name, p.item.title, p.item.scope].filter(Boolean).join(' · ') : null;
}

/** 这一块的内容；没填学业时为 null（不发送） */
export function studyFill(userName: string, watch: StudyWatch, now = Date.now()): AppBlockFill | null {
  if (!watch.snapshot) return null;
  return {
    content: studyBlock(watch.snapshot, userName, now, useEnvironmentStore().settings.timezone, watch.signals),
    source: '学业页（大目标、每门课）和角色今天留意到的',
  };
}
