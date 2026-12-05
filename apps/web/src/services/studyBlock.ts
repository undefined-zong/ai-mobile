import { studyBlock, studyFlags, studySignals, studySnapshot, type AppBlockFill, type Message, type StudyFlag, type StudySignal, type StudySnapshot } from '@app/shared';
import { useAcademicsStore } from '@/stores/academics';
import { useEnvironmentStore } from '@/stores/environment';

/**
 * "学业"那一块（程序填充块 study，设计文档 §9.19 第 5 条）：你的大目标、每门课领先或正在追几天、今天最该做的，
 * 和她今天留意到的（studyWatch.ts：在追的课、该动手还没动的、说了"无所谓"、回话变短、好久没来）。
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
  const snapshot = studySnapshot(useAcademicsStore().state.data);
  const timeZone = useEnvironmentStore().settings.timezone;
  const signals = snapshot ? studySignals(snapshot, history.map((m) => ({ role: m.role, text: m.text, createdAt: m.createdAt, deleted: m.deleted, proactive: m.proactive })), now, timeZone) : [];
  return { snapshot, signals, flags: studyFlags(snapshot, signals) };
}

/** 这一块的内容；没填学业时为 null（不发送） */
export function studyFill(userName: string, watch: StudyWatch, now = Date.now()): AppBlockFill | null {
  if (!watch.snapshot) return null;
  return {
    content: studyBlock(watch.snapshot, userName, now, useEnvironmentStore().settings.timezone, watch.signals),
    source: '学业页（大目标、每门课）和她今天留意到的',
  };
}
