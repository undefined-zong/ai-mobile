import { applyRegexScripts, type Character, type Message, type MessagePart, type RegexNames, type RegexScript } from '@app/shared';
import { showToast } from 'vant';
import { computed, ref } from 'vue';
import { saveFiles, type SaveTarget } from '@/services/download';
import { useMessageSettingsStore } from '@/stores/messageSettings';

/** 聊天里的一条消息要的东西。样子有两份：MessageItem.vue（平时）、wechat/WxMessage.vue（对话专注主题），聊天页按主题换 */
export interface MessageProps {
  message: Message;
  character: Character;
  isLast: boolean;
  streaming: boolean;
  thinking: boolean;
  /** 点了头像：在头像旁边展开重试 / 编辑 / 复制 / 删除 */
  toolsOpen?: boolean;
  /** 正在就地改这条 */
  editing?: boolean;
  /** 这个角色的对话预设里的正则（这里只跑"只改显示"的） */
  regex?: readonly RegexScript[];
  /** 正则里 {{char}} {{user}} 换成谁 */
  names?: RegexNames;
  /** 这一条是第几条（从 0 数）、最后一条是第几条：正则的深度、HTML 界面只在最后几条里运行 */
  index?: number;
  lastIndex?: number;
}
export type MessageEmits = {
  (e: 'toggle-tools'): void;
  (e: 'swipe', dir: 1 | -1): void;
  (e: 'regenerate'): void;
  (e: 'edit'): void;
  (e: 'copy', text: string): void;
  (e: 'delete'): void;
  (e: 'save-edit', text: string): void;
  (e: 'cancel-edit'): void;
  (e: 'choose', text: string): void;
  (e: 'open-music', part: MessagePart): void;
  (e: 'open-image', part: MessagePart): void;
  (e: 'answer-date', ok: boolean): void;
};

/** 两份样子共用的：点头像展开的操作（重试、编辑、复制、下载、删除）、显示用的正则、HTML 和代码块怎么处理 */
export function useMessageView(props: MessageProps) {
  const mine = computed(() => props.message.role === 'user');
  const narrator = computed(() => props.message.role === 'narrator' || props.message.role === 'system');
  const textParts = computed(() => props.message.parts.filter((p) => p.type === 'text' && p.text));
  const editText = computed(() => textParts.value.map((p) => (p.type === 'text' ? p.text : '')).join('\n'));
  /** 复制用的文字：文字部分；只有语音时是转出来的文字 */
  const copyText = computed(
    () =>
      editText.value.trim() ||
      props.message.parts
        .map((p) => (p.type === 'voice' ? p.transcript : ''))
        .filter(Boolean)
        .join('\n'),
  );

  // —— 消息操作平时藏着（沉浸），点头像在头像旁边展开 ——
  /** 只有最后一条能重试：她的回复是再出一个备选；你的消息（她还没回）是让她回一条 */
  const canRetry = computed(() => props.isLast);

  /** 这条消息里能存下来的素材：画的图、拍的照片、语音、饭照、学习 / 约会时画的、小屋照片、工坊的画 */
  const downloads = computed((): SaveTarget[] => {
    const out: SaveTarget[] = [];
    const day = new Date(props.message.createdAt).toISOString().slice(0, 10);
    const add = (key: string | null | undefined, name: string, url?: string) => {
      if (key || url) out.push({ key, url, name: `${name}_${day}` });
    };
    for (const p of props.message.parts) {
      if (p.type === 'image' && (p.generated || p.photo)) add(p.assetKey, p.title || p.caption || (p.photo ? '照片' : '配图'));
      else if (p.type === 'voice') add(p.assetKey, '语音');
      else if (p.type === 'meal' || p.type === 'study' || p.type === 'date') {
        if (p.type === 'meal' && p.photo) add(p.photo, `饭照_${p.food}`);
        for (const i of p.images ?? []) add(i.assetKey, i.title || '画', i.url);
      } else if (p.type === 'game' && (p.game === 'decor' || p.game === 'workshop') && p.photo) add(p.photo, p.game === 'decor' ? `小屋_${p.room}` : p.title);
    }
    return out;
  });
  const saving = ref(false);
  async function saveAssets() {
    if (saving.value) return;
    saving.value = true;
    try {
      const { saved, missing } = await saveFiles(downloads.value);
      if (missing && !saved) showToast('找不到这条消息里的图片或语音了');
      else if (missing) showToast(`有 ${missing} 个找不到了，其余的存好了`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e));
    } finally {
      saving.value = false;
    }
  }
  /** 回复失败、被打断时自动展开，好直接点重试 */
  const open = computed(() => !props.editing && (!!props.toolsOpen || (!mine.value && props.isLast && !props.streaming && !!(props.message.meta.error || props.message.meta.interrupted))));

  // —— 显示：预设里"只改显示"的正则、HTML 界面（沙盒小窗） ——
  const msgSettings = useMessageSettingsStore();
  /** 倒数第几条（0 = 最后一条） */
  const depth = computed(() => (props.index !== undefined && props.lastIndex !== undefined ? props.lastIndex - props.index : undefined));
  const htmlOn = computed(() => msgSettings.settings.html);
  /** HTML 界面只在最后几条消息里运行 */
  const framesOn = computed(() => htmlOn.value && depth.value !== undefined && depth.value < msgSettings.settings.frameLast);

  function shown(text: string): string {
    if (!props.regex?.length || !props.names || narrator.value) return text;
    return applyRegexScripts(props.regex, text, { target: 'display', placement: mine.value ? 'user_input' : 'ai_output', depth: depth.value, ...props.names });
  }

  /** 折叠的 HTML 页面未渲染的原因（我的 → 消息设置） */
  function codeNote(closed: boolean): string {
    if (!htmlOn.value) return 'HTML 渲染已关闭';
    if (!closed) return props.streaming ? '生成中' : '代码块不完整';
    if (props.streaming) return '生成完成后渲染';
    const n = msgSettings.settings.frameLast;
    return n ? `仅渲染最近 ${n} 条` : '已设为不渲染';
  }

  return { mine, narrator, textParts, editText, copyText, canRetry, downloads, saving, saveAssets, open, msgSettings, depth, htmlOn, framesOn, shown, codeNote };
}
