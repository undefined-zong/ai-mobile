/**
 * 从别的页面去聊天（场景的聊天记录、回聊天、地图、回忆里翻到某一条……）：进聊天气泡，at 是翻到哪条消息。
 * 剧场只从聊天页里自己切过去，别的入口都不进剧场；消息列表和通知照旧打开上次用的那种看法。
 */
export function chatRoute(chatId: string, at?: string | null): string {
  return `/chat/${chatId}?mode=im${at ? `&at=${encodeURIComponent(at)}` : ''}`;
}
