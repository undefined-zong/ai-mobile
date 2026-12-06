/** 心理健康里的小工具共用：日期、时间的说法 */

/** YYYY-MM-DD → 12月6日 */
export function dayLabel(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return m && d ? `${m}月${d}日` : date;
}

/** 时刻 → 12月6日 21:30 */
export function timeLabel(at: number): string {
  const t = new Date(at);
  return `${t.getMonth() + 1}月${t.getDate()}日 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
}

/** 秒 → 1:05 */
export function clockText(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 做完一件事交给场景：给Ta看的一句（做了什么、写了什么），计时类的秒数 */
export interface MindDone {
  text: string;
  seconds?: number;
}
