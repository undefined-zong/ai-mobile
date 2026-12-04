import { onBeforeUnmount, type Ref } from 'vue';

/**
 * 知道你点了一下嵌入的播放器（B 站的嵌入播放器不告诉网页在不在播，一起观影靠这个自动计时）。
 * 别的网站的 iframe 里的点击网页收不到，但点进去时焦点会跑进 iframe：这个网页的 window 失焦，
 * document.activeElement 变成那个 iframe。认出来以后过一会儿把焦点拿回来，下一次点还能知道。
 * 切到别的 App / 标签页时 activeElement 不是 iframe，不算点击。
 */
export function useFrameTap(frame: Ref<HTMLIFrameElement | null>, onTap: () => void) {
  let checkTimer: ReturnType<typeof setTimeout> | undefined;
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  /** 焦点还在播放器里就拿回来（不拿回来，下一次点它 window 不会再失焦） */
  function release() {
    const f = frame.value;
    if (!f || document.activeElement !== f) return;
    f.blur();
    window.focus();
  }
  function onBlur() {
    clearTimeout(checkTimer);
    // 有的浏览器失焦的那一刻 activeElement 还没换过来
    checkTimer = setTimeout(() => {
      const f = frame.value;
      if (!f || document.activeElement !== f) return;
      onTap();
      // 这一下点击（抬手、click）还在播放器里进行，等它做完再拿回焦点
      clearTimeout(releaseTimer);
      releaseTimer = setTimeout(release, 400);
    }, 0);
  }
  function onVisible() {
    if (document.visibilityState === 'visible') release();
  }
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisible);
  onBeforeUnmount(() => {
    clearTimeout(checkTimer);
    clearTimeout(releaseTimer);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVisible);
  });
  return { release };
}
