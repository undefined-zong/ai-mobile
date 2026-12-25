<script setup lang="ts">
import { computed } from 'vue';
import PageHeader from '@/layouts/PageHeader.vue';
import { pipSupported } from '@/services/replyPip';
import { useHubStore } from '@/stores/hub';
import { MESSAGE_RANGES, useMessageSettingsStore } from '@/stores/messageSettings';

/**
 * 我的 → 消息设置（stores/messageSettings.ts）：发送给 AI 的条数、显示条数、HTML 渲染、总结。
 * 改动即时保存在本机；发送设置从下一次调用起生效，显示设置立即生效。
 */
const s = useMessageSettingsStore().settings;
const R = MESSAGE_RANGES;

// 切到后台接着回复要连着支持它的云端 Hub（services/replyRelay.ts）
const hub = useHubStore();
const relayState = computed(() => {
  if (!s.backgroundReply) return '';
  if (!hub.connected) return '还没连云端 Hub（我的 → 云端与同步），现在切到后台回复还是会停。';
  if (!hub.status) return '正在问云端 Hub…';
  if (!hub.supportsReplyRelay) return '云端 Hub 是旧版：部署最新 main 的 Hub 以后才能用。';
  return '已接通：切到后台、锁屏也接着写，回来就接上；写完时 App 在后台，按"云端与同步"里的通知设置发通知。';
});
const canPip = pipSupported();
</script>

<template>
  <div class="page" data-page="messages">
    <PageHeader title="消息设置" fallback="/me" />
    <div class="page-scroll pb-10">
      <div class="group-title">发送给 AI</div>
      <van-cell-group inset>
        <van-cell title="限制条数" center>
          <template #right-icon><van-switch v-model="s.sendLimit" size="22px" class="shrink-0" aria-label="限制发送条数" data-testid="send-limit" /></template>
        </van-cell>
        <van-cell title="最近消息数" center :class="{ dim: !s.sendLimit }">
          <template #right-icon>
            <van-stepper v-model="s.sendLast" :min="R.sendLast.min" :max="R.sendLast.max" :disabled="!s.sendLimit" integer input-width="44px" class="shrink-0" data-testid="send-last" />
          </template>
        </van-cell>
      </van-cell-group>
      <p class="note">范围 {{ R.sendLast.min }}–{{ R.sendLast.max }}，0 表示不发送聊天记录。截取后仍受预设上下文长度限制。</p>

      <div class="group-title">注入记忆</div>
      <van-cell-group inset>
        <van-cell title="记忆总预算（tokens）" center>
          <template #right-icon>
            <van-stepper v-model="s.memoryTokens" :min="R.memoryTokens.min" :max="R.memoryTokens.max" :step="100" integer input-width="60px" class="shrink-0" aria-label="记忆总预算" />
          </template>
        </van-cell>
        <van-cell title="最多相关条目" center>
          <template #right-icon>
            <van-stepper v-model="s.memoryItems" :min="R.memoryItems.min" :max="R.memoryItems.max" integer input-width="44px" class="shrink-0" aria-label="最多相关条目" />
          </template>
        </van-cell>
        <van-cell title="语义相似度下限（%）" center>
          <template #right-icon>
            <van-stepper v-model="s.memorySimilarity" :min="R.memorySimilarity.min" :max="R.memorySimilarity.max" :step="5" integer input-width="44px" class="shrink-0" aria-label="语义相似度下限" />
          </template>
        </van-cell>
      </van-cell-group>
      <p class="note">按本轮内容选择画像、时间线和记忆，朋友圈、社群、留言也按相关性选取。置顶记忆优先；所有内容和标题共用总预算，0 表示不注入。相似度越高，语义召回越严格；没接通向量化时按字面搜索。tokens 为估算值。</p>

      <div class="group-title">显示</div>
      <van-cell-group inset>
        <van-cell title="限制条数" center>
          <template #right-icon><van-switch v-model="s.showLimit" size="22px" class="shrink-0" aria-label="限制显示条数" data-testid="show-limit" /></template>
        </van-cell>
        <van-cell title="最近消息数" center :class="{ dim: !s.showLimit }">
          <template #right-icon>
            <van-stepper v-model="s.showLast" :min="R.showLast.min" :max="R.showLast.max" :disabled="!s.showLimit" integer input-width="44px" class="shrink-0" data-testid="show-last" />
          </template>
        </van-cell>
      </van-cell-group>
      <p class="note">范围 {{ R.showLast.min }}–{{ R.showLast.max }}。更早的消息可在聊天顶部展开。</p>

      <div class="group-title">分条显示</div>
      <van-cell-group inset>
        <van-cell title="回复分条显示" center>
          <template #right-icon><van-switch v-model="s.splitBubbles" size="22px" class="shrink-0" aria-label="回复分条显示" data-testid="split-bubbles" /></template>
        </van-cell>
      </van-cell-group>
      <p class="note">角色的回复按空行分成几个气泡，像连着发了几条消息。$$ 公式块、HTML 标签（例如 &lt;details&gt; 折叠块）整块放在一个气泡里，不拆断，其余正文照样分开。</p>

      <div class="group-title">HTML 渲染</div>
      <van-cell-group inset>
        <van-cell title="渲染 HTML" center>
          <template #right-icon><van-switch v-model="s.html" size="22px" class="shrink-0" aria-label="渲染 HTML" data-testid="html-on" /></template>
        </van-cell>
        <van-cell title="前端页面渲染条数" center :class="{ dim: !s.html }">
          <template #right-icon>
            <van-stepper v-model="s.frameLast" :min="R.frameLast.min" :max="R.frameLast.max" :disabled="!s.html" integer input-width="44px" class="shrink-0" data-testid="frame-last" />
          </template>
        </van-cell>
      </van-cell-group>
      <p class="note">范围 {{ R.frameLast.min }}–{{ R.frameLast.max }}。代码块中的完整 HTML 页面仅在最近的消息中渲染，运行于沙盒，无法访问应用数据。</p>

      <div class="group-title">后台</div>
      <van-cell-group inset>
        <van-cell title="切到后台接着回复" center>
          <template #right-icon><van-switch v-model="s.backgroundReply" size="22px" class="shrink-0" aria-label="切到后台接着回复" data-testid="background-reply" /></template>
        </van-cell>
        <van-cell title="回复时开悬浮窗" center :class="{ dim: !canPip }">
          <template #right-icon><van-switch v-model="s.replyPip" :disabled="!canPip" size="22px" class="shrink-0" aria-label="回复时开悬浮窗" data-testid="reply-pip" /></template>
        </van-cell>
      </van-cell-group>
      <p class="note">
        iPhone 会暂停切到后台的网页，回复的连接一断就停了。打开"切到后台接着回复"后，连着云端 Hub 时回复由 Hub 去要、边收边存，App 回来从断开的地方接着显示；App 被系统关掉也能在下次打开时取回来（存一天）。<span v-if="relayState">{{ relayState }}</span>
        <br />
        悬浮窗是系统的画中画小窗：点发送时打开，切到别的 App 也看得到回复写到哪了，回到 App 时写完了就自己收起。聊天页 ⋯ 里也能手动打开。<span v-if="!canPip">这个浏览器开不了画中画。</span>
      </p>

      <div class="group-title">总结</div>
      <van-cell-group inset>
        <van-cell title="每多少条整理一次" center>
          <template #right-icon>
            <van-stepper v-model="s.summaryEvery" :min="R.summaryEvery.min" :max="R.summaryEvery.max" integer input-width="44px" class="shrink-0" data-testid="summary-every" />
          </template>
        </van-cell>
        <van-cell title="自动隐藏已总结的消息" center>
          <template #right-icon><van-switch v-model="s.hideSummarized" size="22px" class="shrink-0" aria-label="自动隐藏已总结的消息" data-testid="hide-summarized" /></template>
        </van-cell>
        <van-cell title="已总结的消息不发送给 AI" center>
          <template #right-icon><van-switch v-model="s.dropSummarized" size="22px" class="shrink-0" aria-label="已总结的消息不发送给 AI" data-testid="drop-summarized" /></template>
        </van-cell>
      </van-cell-group>
      <p class="note">
        范围 {{ R.summaryEvery.min }}–{{ R.summaryEvery.max }}。攒够这么多条已定稿的消息，就用"总结 / 记忆"的 API 写一段梗概、故事片段和记忆（最后 4 条先不整理）。隐藏的消息在聊天顶部可以展开；不发送时，提示词里用时间线和取到的记忆代替。聊天、场景、通话、主动消息都适用。
      </p>
    </div>
  </div>
</template>

<style scoped>
.dim :deep(.van-cell__title) {
  color: var(--ink-3);
}
</style>
