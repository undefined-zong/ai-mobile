<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import Avatar from '@/components/common/Avatar.vue';
import MindArt from '@/components/mind/MindArt.vue';
import MindSheet from '@/components/mind/MindSheet.vue';
import MindTop from '@/components/mind/MindTop.vue';
import '@/components/mind/mind.css';
import { counselorOf, detectiveShare, takeShare, talk, talkHow, talkMessages, type TalkShare, type TalkTask } from '@/services/mind';
import { useAiStore } from '@/stores/ai';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useMindStore } from '@/stores/mind';
import { splitActions } from '@/utils/messagePreview';
import SaidLine from '@/components/scene/SaidLine.vue';
import { saidOf } from '@/composables/useSaid';

/**
 * 心理 → 找Ta聊聊（AI 心理咨询，设计文档 §9.20）：和你选的那个角色说话，Ta看得到你在心理里记下的一切。
 * 说的话记在和Ta的那条聊天里；离上次在这里说话超过 6 小时（或者从没说过），进来时Ta先开口。
 */
const router = useRouter();
const mind = useMindStore();
const chat = useChatStore();
const chars = useCharacterStore();
const ai = useAiStore();

const her = computed(() => counselorOf());
const chatId = computed(() => (her.value ? chat.chatOfCharacter(her.value.id)?.id : undefined));
const msgs = computed(() => (her.value ? talkMessages(her.value.id).slice(-80) : []));
const stream = computed(() => (chatId.value ? chat.streams[chatId.value] : undefined));
const busy = ref(false);
const error = ref<{ text: string; api: boolean } | null>(null);
const draft = ref('');
const list = ref<HTMLElement | null>(null);

async function run(task: TalkTask, opts: { text?: string; share?: TalkShare } = {}) {
  const c = her.value;
  if (!c || busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    const r = await talk(c, task, opts);
    if (!r.ok) error.value = { text: r.reason, api: !!r.notConnected };
  } finally {
    busy.value = false;
  }
}

function send() {
  const text = draft.value.trim();
  if (!text || busy.value) return;
  draft.value = '';
  void run('mind-talk', { text });
}

function scrollDown() {
  void nextTick(() => list.value?.scrollTo({ top: list.value.scrollHeight, behavior: 'smooth' }));
}
watch(() => [msgs.value.length, msgs.value.at(-1)?.text], scrollDown);

onMounted(async () => {
  await mind.hydrate();
  scrollDown();
  const shared = takeShare();
  if (shared) return void run(shared.task, { share: shared.share });
  const last = msgs.value.at(-1);
  if (her.value && ai.isLive('mind') && (!last || Date.now() - last.createdAt > 6 * 3600_000)) void run('mind-open');
});

// —— 换人 ——
const picking = ref(false);
function pick(id: string) {
  mind.setCounselor(id);
  picking.value = false;
}

function shareRecent() {
  void run('mind-share', { share: { tool: null, text: '这些天在心理里记下的全部，就是上面那些。' } });
}
</script>

<template>
  <div class="mind" data-page="mind-talk">
    <MindTop :title="her ? `找${her.name}聊聊` : '心理咨询'">
      <template #right>
        <button v-if="chars.list.length > 1" class="mind-back" aria-label="换一个人" @click="picking = true"><span class="i-lucide-users-round text-[21px]" /></button>
      </template>
    </MindTop>

    <div ref="list" class="mind-scroll talk-list">
      <div v-if="!her" class="mind-empty">角色卡还空着。去"我的 → 角色卡"导入一个，再回来找Ta说话。</div>
      <template v-else>
        <div class="talk-hero">
          <Avatar :character="her" :size="72" />
          <div class="text-[15px] font-800 mt-2">{{ her.name }}</div>
          <div class="mind-muted text-center mt-1">你在心理里记下的心情、日志、烦恼和练习，{{ her.name }}都看得到。</div>
        </div>
        <div v-for="m in msgs" :key="m.id" class="talk-row" :class="m.role === 'user' ? 'mine' : 'her'">
          <Avatar v-if="m.role !== 'user'" :character="her" :size="34" class="talk-av" />
          <SaidLine v-slot="{ text, waiting, can, open, tap }" :said="saidOf(m)" :side="m.role === 'user' ? 'me' : 'her'" :how="talkHow" class="talk-said">
            <div class="bubble" :role="can ? 'button' : undefined" :tabindex="can ? 0 : undefined" :aria-expanded="can ? open : undefined" @click="tap" @keydown.enter="tap">
              <span v-if="!text || waiting" class="dots"><i /><i /><i /></span>
              <template v-else>
                <span v-for="(s, i) in splitActions(text)" :key="i" :class="{ act: s.action }">{{ s.text }}</span>
              </template>
            </div>
          </SaidLine>
        </div>
        <div v-if="stream?.thinking && !msgs.some((m) => m.id === stream?.messageId)" class="talk-row her">
          <Avatar :character="her" :size="34" class="talk-av" />
          <div class="bubble"><span class="dots"><i /><i /><i /></span></div>
        </div>
        <div v-if="error" class="talk-error">
          {{ error.text }}
          <button v-if="error.api" class="mind-btn soft small mt-2" @click="router.push('/me/api')">去 API 设置</button>
        </div>
      </template>
    </div>

    <footer v-if="her" class="talk-foot">
      <div class="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
        <button class="mind-chip shrink-0" :disabled="busy" @click="shareRecent"><span class="i-lucide-notebook-text" />给{{ her.name }}看我最近记的</button>
        <button class="mind-chip shrink-0" :disabled="busy" @click="run('mind-detective', { share: detectiveShare() })"><span class="i-lucide-search" />交给{{ her.name }}破案</button>
      </div>
      <form class="talk-compose" @submit.prevent="send">
        <textarea v-model="draft" class="mind-field talk-input" rows="1" maxlength="2000" :placeholder="`跟${her.name}说…`" enterkeyhint="send" @keydown.enter.exact.prevent="send" />
        <button type="submit" class="send" :disabled="!draft.trim() || busy" aria-label="发送"><span class="i-lucide-arrow-up text-[22px]" /></button>
      </form>
    </footer>

    <MindSheet v-model:open="picking" title="找谁聊">
      <button v-for="c in chars.list" :key="c.id" class="pick-row" @click="pick(c.id)">
        <Avatar :character="c" :size="44" />
        <span class="flex-1 text-left text-[16px] font-700">{{ c.name }}</span>
        <span v-if="her?.id === c.id" class="i-lucide-check text-[20px] text-[var(--m-green)]" />
      </button>
      <div class="flex justify-center mt-3"><MindArt name="talk" :size="60" /></div>
    </MindSheet>
  </div>
</template>

<style scoped>
.talk-list {
  padding-top: 4px;
}
.talk-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px 24px 22px;
}
.talk-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  margin: 10px 0;
}
.talk-row.mine {
  justify-content: flex-end;
}
.talk-av {
  flex-shrink: 0;
}
.talk-said {
  max-width: 78%;
}
.bubble {
  max-width: 100%;
  padding: 11px 15px;
  border-radius: 22px;
  font-size: 16px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.her .bubble {
  background: var(--m-paper);
  border-bottom-left-radius: 8px;
  box-shadow: 0 2px 0 var(--m-line);
}
.mine .bubble {
  background: var(--m-ink);
  color: var(--m-bg);
  border-bottom-right-radius: 8px;
}
.act {
  color: var(--m-ink-3);
}
.mine .act {
  color: #cfcabd;
}
.dots {
  display: inline-flex;
  gap: 4px;
  padding: 6px 2px;
}
.dots i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--m-ink-3);
  animation: talk-dot 1.2s infinite ease-in-out;
}
.dots i:nth-child(2) {
  animation-delay: 0.15s;
}
.dots i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes talk-dot {
  0%,
  60%,
  100% {
    transform: translateY(0);
    opacity: 0.5;
  }
  30% {
    transform: translateY(-4px);
    opacity: 1;
  }
}
.talk-error {
  margin: 12px 0;
  padding: 14px 16px;
  border-radius: 20px;
  background: #fbe4da;
  color: #8a3b1e;
  font-size: 14px;
  line-height: 1.6;
}
.talk-foot {
  flex-shrink: 0;
  padding: 10px 14px calc(12px + var(--safe-bottom));
  border-top: 2px solid var(--m-line);
  background: var(--m-bg);
}
.talk-compose {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}
.talk-input {
  flex: 1;
  max-height: 140px;
  padding: 11px 16px;
  border-radius: 24px;
  field-sizing: content;
}
.send {
  width: 46px;
  height: 46px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--m-ink);
  color: var(--m-bg);
  display: flex;
  align-items: center;
  justify-content: center;
}
.send:disabled {
  opacity: 0.3;
}
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
.pick-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 4px;
}
</style>
