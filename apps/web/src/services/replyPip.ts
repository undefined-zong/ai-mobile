import { showToast } from 'vant';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';

/**
 * 回复悬浮窗（画中画）：把她正在写的回复画在一块画布上，画布当视频放进系统的画中画小窗，
 * 切到别的 App 也看得到她在写什么、写完了没有。网页只能这样做悬浮窗（iOS 上网页 App 没有别的悬浮窗）。
 *
 * - 画中画要在点按钮的那一下打开，视频得已经在播：进聊天页（开了"回复时开悬浮窗"）、打开 ⋯ 菜单时先准备好；
 * - 支持：iPhone / iPad 的 Safari 和装到主屏幕的网页 App（webkitSetPresentationMode），电脑上的 Chrome / Edge（requestPictureInPicture）；
 *   画布做的视频在一部分 iOS 版本上进不了画中画，进不去时提示一句；
 * - 回复交给云端 Hub 接着要（切到后台接着回复），小窗里的字是 App 收到多少画多少：系统暂停了 App 时小窗停在那里，回到 App 就接上。
 */

type PipVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
};

const W = 640;
const H = 400;
const SCALE = 2;

let video: PipVideo | null = null;
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let stream: MediaStream | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let current = '';
let open = false;
/** 聊天页开着（准备好的视频留着，随时能开） */
let held = false;

/** 这个浏览器能不能开回复悬浮窗 */
export function pipSupported(): boolean {
  if (typeof document === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return false;
  const v = document.createElement('video') as PipVideo;
  return (!!document.pictureInPictureEnabled && typeof v.requestPictureInPicture === 'function')
    || (typeof v.webkitSupportsPresentationMode === 'function' && v.webkitSupportsPresentationMode('picture-in-picture'));
}

export function pipOpen(): boolean {
  return open;
}

function css(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** 按画布宽度折行（中文一个字一个字地量，英文按词） */
function wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) {
      if (lines.length && lines.at(-1) !== '') lines.push('');
      continue;
    }
    let line = '';
    for (const token of para.match(/[A-Za-z0-9'’.,!?:;\-_/]+\s*|\s+|./gu) ?? []) {
      if (c.measureText(line + token).width <= width) {
        line += token;
        continue;
      }
      if (line) lines.push(line.trimEnd());
      line = token.trimStart();
      // 一个词就比一行长：硬切
      while (c.measureText(line).width > width && line.length > 1) {
        let n = line.length - 1;
        while (n > 1 && c.measureText(line.slice(0, n)).width > width) n--;
        lines.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    if (line.trim()) lines.push(line.trimEnd());
  }
  while (lines.at(-1) === '') lines.pop();
  return lines;
}

function draw() {
  if (!ctx || !current) return;
  const chats = useChatStore();
  const chat = chats.chatById(current);
  const name = useCharacterStore().byId(chat?.characterId)?.name ?? '';
  const st = chats.streams[current];
  const last = chats.list(current).filter((m) => !m.deleted).at(-1);
  const reply = last?.role === 'assistant' ? last : undefined;
  const text = (reply?.text ?? '').trim();
  const c = ctx;
  const bg = css('--surface', '#ffffff');
  const ink = css('--ink', '#251b2e');
  const dim = css('--ink-3', '#8a7f93');
  const accent = css('--accent', '#f5b8a6');
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  const pad = 26;
  // 顶上：名字 + 现在在干什么
  c.textBaseline = 'alphabetic';
  c.font = `600 26px -apple-system, "PingFang SC", "Helvetica Neue", system-ui, sans-serif`;
  c.fillStyle = ink;
  c.fillText(name || '回复', pad, pad + 24);
  const status = st ? (st.thinking && !text ? '正在输入…' : '正在写…') : reply?.meta.error ? '没写出来' : reply?.meta.interrupted ? '被打断了' : text ? '写完了' : '';
  c.font = `500 20px -apple-system, "PingFang SC", system-ui, sans-serif`;
  const sw = c.measureText(status).width;
  if (status) {
    c.fillStyle = st ? accent : dim;
    c.beginPath();
    c.arc(W - pad - sw - 14, pad + 17, 6, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = dim;
    c.fillText(status, W - pad - sw, pad + 24);
  }
  c.fillStyle = css('--border', 'rgba(0,0,0,0.08)');
  c.fillRect(pad, pad + 44, W - pad * 2, 1.5);
  // 正文：放不下时显示最后几行（跟着她写到哪）
  c.font = `400 25px -apple-system, "PingFang SC", "Helvetica Neue", system-ui, sans-serif`;
  const lineH = 37;
  const top = pad + 64;
  const rows = Math.floor((H - top - pad + 8) / lineH);
  const body = reply?.meta.error && !text ? reply.meta.error : text || (st ? '…' : '还没有回复');
  const lines = wrap(c, body, W - pad * 2);
  const shown = lines.length > rows ? lines.slice(lines.length - rows) : lines;
  c.fillStyle = text ? ink : dim;
  shown.forEach((l, i) => c.fillText(l, pad, top + 26 + i * lineH));
  if (lines.length > rows) {
    // 上面还有：淡出
    const g = c.createLinearGradient(0, top - 4, 0, top + lineH);
    g.addColorStop(0, bg);
    g.addColorStop(1, 'transparent');
    c.fillStyle = g;
    c.fillRect(0, top - 4, W, lineH);
  }
}

/** 准备好画布和视频（打开要在点按钮的那一下，视频得已经在播） */
export function preparePip(chatId: string) {
  if (!pipSupported()) return;
  current = chatId;
  held = true;
  if (video) {
    draw();
    return;
  }
  canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  ctx = canvas.getContext('2d');
  draw();
  stream = canvas.captureStream(8);
  const v = document.createElement('video') as PipVideo;
  v.muted = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('aria-hidden', 'true');
  v.disablePictureInPicture = false;
  // 留在页面上（完全隐藏的视频 Safari 不让进画中画），小到看不见
  Object.assign(v.style, { position: 'fixed', left: '0', bottom: '0', width: '2px', height: '2px', opacity: '0.01', pointerEvents: 'none', zIndex: '-1' });
  v.srcObject = stream;
  v.addEventListener('enterpictureinpicture', () => setOpen(true));
  v.addEventListener('leavepictureinpicture', () => setOpen(false));
  v.addEventListener('webkitpresentationmodechanged', () => setOpen(v.webkitPresentationMode === 'picture-in-picture'));
  document.body.appendChild(v);
  video = v;
  void v.play().catch(() => undefined);
}

function setOpen(on: boolean) {
  open = on;
  if (on && !timer) {
    // 开着时一秒画几次（字在变；系统也要有新的画面才不把小窗当成卡住了）
    timer = setInterval(draw, 250);
  } else if (!on && timer) {
    clearInterval(timer);
    timer = null;
  }
  if (!on && !held) dispose();
}

/**
 * 打开回复悬浮窗（要在点按钮的那一下调用）。quiet：发消息时自动开的，开不了不提示
 */
export function openPip(chatId: string, quiet = false): boolean {
  if (!pipSupported()) {
    if (!quiet) showToast('这个浏览器开不了悬浮窗（画中画）');
    return false;
  }
  preparePip(chatId);
  const v = video;
  if (!v) return false;
  draw();
  if (v.paused) void v.play().catch(() => undefined);
  const fail = (e: unknown) => {
    if (quiet) return;
    const why = e instanceof Error && e.name === 'NotAllowedError' ? '系统没让开（要直接点按钮打开）' : e instanceof Error && e.name === 'InvalidStateError' ? '还没准备好，再点一次' : '这台设备上画布做的视频进不了画中画';
    showToast(`悬浮窗没打开：${why}`);
  };
  try {
    if (document.pictureInPictureEnabled && typeof v.requestPictureInPicture === 'function') {
      v.requestPictureInPicture().catch((e: unknown) => {
        // iOS 上标准的写法不行时换 webkit 的
        if (v.webkitSetPresentationMode) {
          try {
            v.webkitSetPresentationMode('picture-in-picture');
            return;
          } catch {
            // 落到下面的提示
          }
        }
        fail(e);
      });
    } else if (v.webkitSetPresentationMode) {
      v.webkitSetPresentationMode('picture-in-picture');
    }
  } catch (e) {
    fail(e);
    return false;
  }
  return true;
}

export function closePip() {
  const v = video;
  if (!v || !open) return;
  if (document.pictureInPictureElement === v) void document.exitPictureInPicture().catch(() => undefined);
  else if (v.webkitSetPresentationMode && v.webkitPresentationMode === 'picture-in-picture') v.webkitSetPresentationMode('inline');
}

/** 离开聊天页：悬浮窗没开着就收起来；开着的话留着（到别的页面也接着显示，关掉时再收） */
export function releasePip() {
  held = false;
  if (!open) dispose();
}

function dispose() {
  if (!video) return;
  video.remove();
  stream?.getTracks().forEach((t) => t.stop());
  video = null;
  canvas = null;
  ctx = null;
  stream = null;
}

// 回到 App、她也写完了：小窗没用了，收起来
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !open || !current) return;
    if (!useChatStore().streams[current]) setTimeout(closePip, 1500);
  });
}
