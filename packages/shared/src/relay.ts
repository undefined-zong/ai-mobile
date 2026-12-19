/**
 * 经云端 Hub 转发（POST /v1/relay）：不让浏览器直连的服务（没有 CORS 头，例如 Fish Audio）由 App 发给 Hub、Hub 再发过去。
 * 目标地址、方法、请求头放在这几个请求头里（请求头的值是 encodeURIComponent 过的 JSON），请求体原样就是要转发的请求体。
 */
export const RELAY_HEADERS = { url: 'X-Relay-Url', method: 'X-Relay-Method', headers: 'X-Relay-Headers', job: 'X-Relay-Job', notice: 'X-Relay-Notice' } as const;
/** Hub 的回应带这个头 = 目标服务的原样回应；没有就是 Hub 自己报的错（JSON 的 error） */
export const RELAY_MARK = 'X-Relay';

/**
 * 切到后台也接着回复（POST /v1/relay 带 X-Relay-Job）：Hub 交给一个 Durable Object 去要回复，边收边存；
 * App 切到后台、连接被系统掐断以后它照样收完。回到前台时 App 带着已经收到多少字节来接着读（GET /v1/relay/job?id=&from=），
 * 这一段正文就从断开的地方接上。App 在后台时（POST /v1/relay/job/away）写完了，Hub 用 X-Relay-Notice 里的内容发一条通知。
 */
export interface RelayNotice {
  title: string;
  /** 不显示正文时通知里写的话 */
  body: string;
  tag: string;
  route: string;
  /** 通知里显示回复的正文（通知预览选了"显示内容"） */
  full?: boolean;
}

/** 云端存的回复：任务号的写法（App 生成的 UUID） */
export const RELAY_JOB_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
