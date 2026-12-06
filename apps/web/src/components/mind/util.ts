import { daysBetween, shiftDate, weekdayOf } from '@app/shared';

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** "今天 / 昨天 / 明天 / 12月3日 周三" */
export function dayLabel(date: string, today: string): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return '今天';
  if (diff === -1) return '昨天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日 ${WEEK[weekdayOf(date)]}`;
}

/** 12月3日 */
export const shortDay = (date: string) => `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`;

/** 21:05 */
export function clock(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 03:07 */
export function mmss(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** 最近 n 天（从旧到新） */
export function lastDays(today: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => shiftDate(today, i - n + 1));
}

/** 这周一 */
export function mondayOf(date: string): string {
  return shiftDate(date, -((weekdayOf(date) + 6) % 7));
}
