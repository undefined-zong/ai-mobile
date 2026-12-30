import { showLoadingToast, showToast } from 'vant';
import { imageProblemText } from './image';

/** 换头像、换背景共用的提示：读图时转圈，成了说一声，读不了写清楚原因。run 返回 false 表示本机存不下 */
export async function applyPickedImage(done: string, run: () => Promise<boolean>): Promise<void> {
  showLoadingToast({ message: '正在读图…', duration: 0, forbidClick: true });
  try {
    showToast((await run()) ? done : '换好了，但本机存储不够，下次打开会恢复原样');
  } catch (e) {
    showToast({ message: imageProblemText(e), duration: 4000 });
  }
}
