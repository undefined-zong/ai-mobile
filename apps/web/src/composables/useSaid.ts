import type { Message } from '@app/shared';
import { computed, onScopeDispose, reactive, ref, watch, type ComputedRef } from 'vue';
import { useChatStore, type RedoResult } from '@/stores/chat';

/**
 * 场景里气泡显示的一句话，和它是聊天里的哪条消息。
 * 有 id 的气泡点一下就能编辑、重做、删除（components/scene/SaidLine.vue）；
 * 没有 id 的是界面自己写的字（"戳戳看？""今晚想怎么睡？"），不在聊天记录里。
 */
export interface Said {
  text: string;
  id: string | null;
  chatId: string;
  /** 她正在念（连麦）：先只显示念出口的这些，念完再换成整条 */
  live?: boolean;
  /** 气泡里只放这条的一部分时（学完那句不带日记、散场不带评分）：从整条里取出来；编辑时改的是整条 */
  pick?: (text: string) => string;
  /** 不存在聊天里的对话（创意工坊和写作助手商量、王国里和臣子说话）：编辑、重做、删除由那边自己来；id 只用来认是哪一句 */
  own?: { edit(text: string): void; redo(): Promise<RedoResult>; remove(): void; busy: boolean };
}

export const NOTHING: Said = { text: '', id: null, chatId: '' };

/**
 * 现在点开的是哪条（同一时间只点开一条）；editing：正在就地改。点开着时气泡不会自己收掉。
 * by：是哪个气泡点开的（同一条消息可能在气泡和"说过的话"里各有一份，只在点的那份上展开）
 */
export const openSaid = reactive({ id: null as string | null, by: 0, editing: false });
export function closeSaid() {
  openSaid.id = null;
  openSaid.editing = false;
}

let keys = 0;
/** 给一个气泡一个号（openSaid.by） */
export function useSaidKey(): number {
  return (keys += 1);
}

export function saidOf(m: Message, pick?: (text: string) => string): Said {
  return { text: pick ? pick(m.text) : m.text, id: m.id, chatId: m.chatId, ...(pick ? { pick } : {}) };
}

/** 语音里的一句字幕（连麦、通话）在气泡里怎么显示：还在念时只到念出口的地方，念完是整条；聊天里删掉了就空着 */
export function captionSaid(c: SpokenCaption, chatId: string): Said {
  if (!c.messageId) return { ...NOTHING, text: c.text, chatId };
  const m = useChatStore().list(chatId).find((x) => x.id === c.messageId);
  if (!m) return { ...NOTHING, chatId };
  return c.live && !captionEdited(c, m) ? { text: c.text, id: m.id, chatId, live: true } : saidOf(m);
}
export interface SpokenCaption {
  text: string;
  /** 是聊天里的哪条消息（点字幕、气泡能编辑、重做、删除） */
  messageId?: string;
  /** 她还在念：text 只到念出口的地方，念完以后显示整条 */
  live?: boolean;
  /** 这条写完时的整条正文；聊天里的和它不一样就是念着的时候你改过了 */
  full?: string;
}
/** 念着的时候你改过这条：显示改过的，打断时也不再截成"说出口的部分" */
export function captionEdited(c: SpokenCaption | undefined, m: Message | undefined): boolean {
  return !!c?.live && c.full !== undefined && !!m && m.text !== c.full;
}

export interface SaidLine {
  /** 现在显示的字：接着聊天里的那条时跟着它变（改了、换了备选、删了）；赋值就是换成界面自己写的字 */
  value: string;
  readonly said: ComputedRef<Said>;
  /** 接到聊天里的一条消息上 */
  show(m: Message | string): void;
}

/**
 * 场景里的一个气泡：她最近说的那句，或者你刚说的那句（who: 'you'）。
 * - ttl：过多久自己收掉（毫秒），点开着、正在改时不收；
 * - changed：这句改了、换了备选、重做好了：场景里用到这句话的地方（她问的问题、日记……）照新的来；
 * - redone：重做好了一句（在 changed 之后）：开着声音的场景把新的念出来。
 */
export function useSaidLine(
  chatId: () => string | null | undefined,
  opts: { who?: 'her' | 'you'; ttl?: number; changed?(m: Message): void; redone?(m: Message): void } = {},
): SaidLine {
  const chat = useChatStore();
  const plain = ref('');
  const id = ref<string | null>(null);
  const expired = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** 场景已经知道的那一版 */
  let known = '';

  const message = computed(() => (id.value ? chat.list(chatId() ?? '').find((m) => m.id === id.value) : undefined));
  const text = computed(() => (expired.value && openSaid.id !== id.value ? '' : id.value ? (message.value?.text ?? '') : plain.value));
  const said = computed<Said>(() => ({ text: text.value, id: text.value && message.value ? id.value : null, chatId: chatId() ?? '' }));

  function arm() {
    clearTimeout(timer);
    expired.value = false;
    if (opts.ttl) timer = setTimeout(() => (expired.value = true), opts.ttl);
  }
  onScopeDispose(() => clearTimeout(timer));

  function show(m: Message | string) {
    id.value = typeof m === 'string' ? m : m.id;
    plain.value = '';
    known = message.value?.text ?? '';
    arm();
  }

  /** 正在写、正在重做：写到一半的不算 */
  const writing = computed(() => !!id.value && (chat.redoing === id.value || chat.streams[chatId() ?? '']?.messageId === id.value));
  watch([() => message.value?.text, writing], () => {
    const m = message.value;
    if (!m || writing.value || m.text === known) return;
    known = m.text;
    opts.changed?.(m);
  });

  if (opts.who !== 'you') {
    watch(() => chat.redone, (r) => {
      if (!r || r.chatId !== chatId() || (!r.fresh && r.id !== id.value)) return;
      if (r.fresh) show(r.id);
      const m = message.value;
      if (!m) return;
      if (r.fresh) opts.changed?.(m);
      opts.redone?.(m);
    });
  }
  // 点开过的收起来以后，再留一会儿
  watch(() => openSaid.id, (now, was) => {
    if (opts.ttl && was && was === id.value && now !== was) arm();
  });

  return {
    get value() {
      return text.value;
    },
    set value(t: string) {
      id.value = null;
      plain.value = t;
      known = '';
      arm();
    },
    said,
    show,
  };
}
