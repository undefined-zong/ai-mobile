import { academicsCanvasSettings, zonedDateKey, type CanvasCourse, type CanvasSnapshot, type CanvasWork, type ISODate } from '@app/shared';
import { useAcademicsStore } from '@/stores/academics';
import { useEnvironmentStore } from '@/stores/environment';
import { useHubStore } from '@/stores/hub';
import { normalizeBase, useServicesStore } from '@/stores/services';

/**
 * 学业接 Canvas（设计文档 §9.19）：这学期的课、作业的截止和交没交、课程大纲、日历上的考试。
 * Canvas 的接口不让浏览器跨域读，经过你自己的云端 Hub 转一下（/v1/canvas/get）；
 * 访问令牌只存在这台设备（services 的 secrets），每次随请求带给 Hub，Hub 不存。学校 Canvas 的地址存在学业的设置里，多设备同步。
 */

/** Canvas 一页最多给的条数（Canvas 接口的上限） */
const CANVAS_PER_PAGE = 100;
/** Canvas 的日历一次最多查几门课（Canvas 接口的上限） */
const CANVAS_CONTEXT_CODES_MAX = 10;

export type CanvasConnection =
  | { ok: true; base: string; token: string }
  /** configured：地址和令牌填了至少一样（都没填的是没打算接，不算没读到） */
  | { ok: false; configured: boolean; reason: string; fix?: string };

/** 现在能不能读 Canvas；不能时说为什么、去哪儿改（地址和令牌在学业页的 AI 设置里） */
export async function canvasConnection(): Promise<CanvasConnection> {
  const base = normalizeBase(academicsCanvasSettings(useAcademicsStore().state.data?.canvas).base);
  const token = useServicesStore().canvasToken;
  if (!base && !token) return { ok: false, configured: false, reason: '还没接 Canvas' };
  if (!base) return { ok: false, configured: true, reason: '还没填学校 Canvas 的地址' };
  if (!token) return { ok: false, configured: true, reason: '还没填 Canvas 的访问令牌（这台设备上）' };
  const hub = useHubStore();
  if (!hub.connected) return { ok: false, configured: true, reason: 'Canvas 不让浏览器直接读，要经过你的云端 Hub：先连云端', fix: '/me/sync' };
  await hub.ensureStatus();
  if (hub.status && !hub.supportsCanvas) return { ok: false, configured: true, reason: '云端 Hub 的版本太旧，读不了 Canvas：重新部署一次 Hub', fix: '/me/sync' };
  return { ok: true, base, token };
}

type Conn = Extract<CanvasConnection, { ok: true }>;

function canvasError(status: number, data: unknown): string {
  const d = (data && typeof data === 'object' ? data : {}) as { errors?: unknown; message?: unknown; error?: unknown };
  const list = Array.isArray(d.errors) ? d.errors.map((e) => (e && typeof e === 'object' ? (e as { message?: unknown }).message : e)).filter((m) => typeof m === 'string') : [];
  const msg = list.join('；') || (typeof d.message === 'string' ? d.message : '') || (typeof d.error === 'string' ? d.error : '');
  const what = status === 401 ? 'Canvas 不认这个访问令牌（401）' : status === 403 ? 'Canvas 不让读（403）' : `Canvas HTTP ${status}`;
  return msg ? `${what}：${msg}` : what;
}

async function getPage(c: Conn, url: string) {
  const page = await useHubStore().canvasGet(url, c.token);
  if (page.status < 200 || page.status >= 300) throw new Error(canvasError(page.status, page.data));
  return page;
}

/** 一个列表接口的全部（按 Canvas 的分页一页页接着要） */
async function getAll<T>(c: Conn, path: string): Promise<T[]> {
  const out: T[] = [];
  const seen = new Set<string>();
  let url: string | null = `${c.base}${path}${path.includes('?') ? '&' : '?'}per_page=${CANVAS_PER_PAGE}`;
  while (url && !seen.has(url)) {
    seen.add(url);
    const page = await getPage(c, url);
    if (!Array.isArray(page.data)) throw new Error('Canvas 回的不是列表');
    out.push(...(page.data as T[]));
    url = page.next;
  }
  return out;
}

/** 网页格式的说明变成几行字，按设置截短（0 = 不要） */
function plain(html: string | null | undefined, max: number): string {
  if (!html || max <= 0) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  doc.querySelectorAll('p,div,li,tr,h1,h2,h3,h4,h5,h6').forEach((e) => e.append('\n'));
  const t = (doc.body.textContent ?? '').replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

interface RawCourse {
  id: number;
  name?: string;
  course_code?: string;
  term?: { name?: string } | null;
  syllabus_body?: string | null;
}
interface RawAssignment {
  id: number;
  name?: string;
  due_at?: string | null;
  html_url?: string;
  points_possible?: number | null;
  description?: string | null;
  submission?: { submitted_at?: string | null; workflow_state?: string; excused?: boolean | null; missing?: boolean } | null;
}
interface RawEvent {
  id: number | string;
  title?: string;
  start_at?: string | null;
  all_day?: boolean;
  all_day_date?: string | null;
  description?: string | null;
  html_url?: string;
  context_code?: string;
  workflow_state?: string;
}

/** 交了、批了（不是缺交按 0 分批的）、免了 */
function submitted(s: RawAssignment['submission']): boolean {
  if (!s) return false;
  if (s.excused || s.submitted_at) return true;
  return s.workflow_state === 'submitted' || s.workflow_state === 'pending_review' || (s.workflow_state === 'graded' && !s.missing);
}

/**
 * 从 Canvas 拉这学期的课，和截止在 from–to 之间的作业、日历上的事（没写截止、还没交的作业也要）。
 * skip：你删掉过的课和项，不拉回来
 */
export async function fetchCanvas(c: Conn, window: { from: ISODate; to: ISODate }, skip: string[]): Promise<CanvasSnapshot> {
  const settings = academicsCanvasSettings(useAcademicsStore().state.data?.canvas);
  const timeZone = useEnvironmentStore().settings.timezone;
  const dateOf = (iso: string | null | undefined) => (iso && Number.isFinite(Date.parse(iso)) ? zonedDateKey(Date.parse(iso), timeZone) : undefined);
  const inWindow = (d: string) => d >= window.from && d <= window.to;
  const skipped = new Set(skip);

  const raw = await getAll<RawCourse>(c, '/api/v1/courses?enrollment_state=active&include[]=term&include[]=syllabus_body');
  // 还没开放的课只有 id，没有名字
  const courses: CanvasCourse[] = raw
    .filter((r) => r.name && !skipped.has(`course:${r.id}`))
    .map((r) => {
      const syllabus = plain(r.syllabus_body, settings.syllabusChars);
      return {
        ref: `course:${r.id}`,
        name: (r.name as string).trim(),
        ...(r.course_code ? { code: r.course_code.trim() } : {}),
        ...(r.term?.name ? { term: r.term.name } : {}),
        ...(syllabus ? { syllabus } : {}),
        url: `${c.base}/courses/${r.id}`,
      };
    });
  const ids = courses.map((x) => x.ref.slice('course:'.length));

  const assignments = await Promise.all(
    ids.map(async (id) =>
      (await getAll<RawAssignment>(c, `/api/v1/courses/${id}/assignments?include[]=submission&order_by=due_at`)).flatMap((a): CanvasWork[] => {
        const due = dateOf(a.due_at);
        const done = submitted(a.submission);
        if (!a.name || (due ? !inWindow(due) : done)) return [];
        const detail = plain(a.description, settings.detailChars);
        return [{
          ref: `assignment:${a.id}`, kind: 'assignment', courseRef: `course:${id}`, title: a.name.trim(), done,
          ...(due ? { due } : {}), ...(a.points_possible ? { points: a.points_possible } : {}), ...(detail ? { detail } : {}),
          url: a.html_url ?? `${c.base}/courses/${id}/assignments/${a.id}`,
        }];
      }),
    ),
  );

  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += CANVAS_CONTEXT_CODES_MAX) batches.push(ids.slice(i, i + CANVAS_CONTEXT_CODES_MAX));
  const events = await Promise.all(
    batches.map(async (batch) => {
      const codes = batch.map((id) => `context_codes[]=course_${id}`).join('&');
      const list = await getAll<RawEvent>(c, `/api/v1/calendar_events?type=event&${codes}&start_date=${window.from}&end_date=${window.to}`);
      return list.flatMap((e): CanvasWork[] => {
        const due = e.all_day && e.all_day_date ? e.all_day_date : dateOf(e.start_at);
        const course = /^course_(\d+)$/.exec(e.context_code ?? '')?.[1];
        if (!e.title || !due || !course || e.workflow_state === 'deleted' || !inWindow(due)) return [];
        const detail = plain(e.description, settings.detailChars);
        return [{ ref: `event:${e.id}`, kind: 'event', courseRef: `course:${course}`, title: e.title.trim(), due, done: false, ...(detail ? { detail } : {}), url: e.html_url ?? `${c.base}/calendar` }];
      });
    }),
  );

  const works = [...assignments.flat(), ...events.flat()].filter((w) => !skipped.has(w.ref));
  return { courses, works };
}

/** 设置里"测试连接"：读得到你是谁就算连上了 */
export async function testCanvas(): Promise<{ ok: true; name: string } | { ok: false; reason: string; fix?: string }> {
  const c = await canvasConnection();
  if (!c.ok) return c;
  try {
    const page = await getPage(c, `${c.base}/api/v1/users/self`);
    const me = page.data as { name?: unknown; short_name?: unknown } | null;
    return { ok: true, name: typeof me?.short_name === 'string' && me.short_name ? me.short_name : typeof me?.name === 'string' ? me.name : '' };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}
