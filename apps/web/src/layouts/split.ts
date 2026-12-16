import { inject, type ComputedRef, type InjectionKey } from 'vue';

/**
 * 宽屏两栏（AppShell）：右边打开的是第一层（某个聊天、我的下面某一项），左边的列表就是它的上一层，
 * 这时页头不放返回（PageHeader、聊天的剧场 / 聚焦样子都看这个）。
 */
export const SPLIT_ROOT: InjectionKey<ComputedRef<boolean>> = Symbol('split-root');

/** 这一页是不是两栏右边的第一层（不在两栏里时是 false） */
export function useSplitRoot(): ComputedRef<boolean> | null {
  return inject(SPLIT_ROOT, null);
}
