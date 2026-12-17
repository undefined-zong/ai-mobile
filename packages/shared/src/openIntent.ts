import { SCENES, type SceneId } from './scenes.ts';

/**
 * 快捷指令把 App 打开到某个场景（"一点就哄睡"）：网页 App 在 iPhone 上没有自己的小组件，也收不到带页面的链接，
 * 所以快捷指令分两步：先推到 POST /v1/ingest/open（手表数据那个上报令牌），请求体 {"to": "sleep"}，云端记下"去哪"；
 * 再用"打开 URL"打开 webapp://<App 的地址>，iOS 把主屏幕上的网页 App 叫起来。
 * App 启动、回到前台时用登录令牌取一次 GET /v1/ingest/open（取走就没了），OPEN_INTENT_TTL_MS 以内的就进那个场景。
 * 快捷指令放进主屏幕的"快捷指令"小组件、锁屏、控制中心、操作按钮，就是一点就进哄睡。
 */

export interface OpenIntent {
  to: SceneId;
  at: number;
}

/** 推上来以后多久之内打开 App 算数：快捷指令下一步就是打开 App，冷启动也就几秒；放久了会在你不想的时候跳过去 */
export const OPEN_INTENT_TTL_MS = 2 * 60_000;

/** 能打开到哪些场景：场景 id（sleep），也认场景的名字（哄睡） */
const TARGETS = new Map<string, SceneId>(SCENES.flatMap((s) => [[s.id, s.id], [s.name, s.id]] as [string, SceneId][]));

/** 快捷指令推上来的请求体 → 去哪；不对时是一句说明（快捷指令里"显示结果"能看到） */
export function parseOpenIntent(body: unknown, now: number): OpenIntent | string {
  const b = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const raw = typeof b.to === 'string' ? b.to.trim() : '';
  const to = TARGETS.get(raw) ?? TARGETS.get(raw.toLowerCase());
  if (!to) return `请求体要有 to（去哪个场景），例如 {"to": "sleep"}；能填：${SCENES.map((s) => `${s.id}（${s.name}）`).join('、')}`;
  return { to, at: now };
}

/** 场景的名字（快捷指令里回一句"好，去哄睡"用） */
export const sceneNameOf = (id: SceneId) => SCENES.find((s) => s.id === id)?.name ?? id;
