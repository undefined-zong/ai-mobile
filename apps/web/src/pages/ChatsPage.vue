<script setup lang="ts">
import { getLocation, isRealPlace, type Character } from '@app/shared';
import { showToast } from 'vant';
import { computed } from 'vue';
import ChatListItem from '@/components/chat/ChatListItem.vue';
import WxIcon from '@/components/chat/wechat/WxIcon.vue';
import Avatar from '@/components/common/Avatar.vue';
import { useAppStore } from '@/stores/app';
import { useAppearanceStore } from '@/stores/appearance';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useWeatherStore } from '@/stores/weather';
import { weekday } from '@/utils/time';

const chat = useChatStore();
const app = useAppStore();
const chars = useCharacterStore();
/**
 * 真实风格（外观 → 真实风格，参考微信）：顶上是实色的一条，正中写"消息"（有未读时带条数），右边搜索、＋；
 * 下面整块白底，她们在哪那一行和聊天一样是一行，不写星期天气
 */
const looks = useAppearanceStore();
const real = computed(() => looks.real);

/** 对话专注主题：只剩这一页和聊天。左上角一个淡淡的小开关是唯一的出口，退出后换回进来之前的主题 */
function leaveChatOnly() {
  app.leaveChatOnly();
  showToast('已退出对话专注，在「我的 → 主题」里能再打开');
}

/** 消息页只放"像真人"的东西：她们在哪、聊天。主动消息的排期在"我的 → 主动消息"里看，这里不提，免得出戏 */
const shown = computed(() => chars.list.slice(0, 2));
const more = computed(() => chars.list.length - shown.value.length);
/** 她在自己小世界里的哪儿；被你带出门时写"在你那边" */
function whereOf(c: Character) {
  const loc = getLocation(c.locationId);
  if (!loc) return '';
  return isRealPlace(loc) ? '在你那边' : loc.name;
}
/** 今天：星期 + 你那边的天气（真实的；还不知道你在哪时提示去设置） */
const weather = useWeatherStore();
const today = computed(() => {
  const w = weather.mine;
  const day = weekday(Date.now());
  if (w) return `${day} · ${weather.line(w)}`;
  if (weather.mineEntry.loading) return `${day} · 天气加载中…`;
  return weather.mineEntry.error ? `${day} · 天气没取到` : day;
});
</script>

<template>
  <div class="page" data-page="chats">
    <header v-if="real" class="real-nav">
      <div class="real-nav-row">
        <span class="real-nav-side">
          <button v-if="app.chatOnly" type="button" class="leave" role="switch" aria-checked="true" aria-label="对话专注主题，关掉回到原来的主题" data-testid="leave-chat-only" @click="leaveChatOnly"><span /></button>
        </span>
        <h1 class="real-nav-title">消息<template v-if="chat.totalUnread">({{ chat.totalUnread > 99 ? '99+' : chat.totalUnread }})</template></h1>
        <div v-if="app.chatOnly" class="real-nav-side justify-end">
          <RouterLink to="/import" class="icon-btn" aria-label="导入角色卡"><WxIcon name="plus" class="add" /></RouterLink>
        </div>
        <div v-else class="real-nav-side justify-end">
          <button class="icon-btn" aria-label="搜索聊天记录"><span class="i-lucide-search text-[20px]" /></button>
          <RouterLink to="/import" class="icon-btn" aria-label="导入角色卡"><span class="i-lucide-circle-plus text-[21px]" /></RouterLink>
        </div>
      </div>
    </header>
    <header v-else class="gutter pt-[calc(var(--safe-top)+14px)] pb-1 flex items-end gap-2">
      <div class="flex-1 min-w-0">
        <h1 class="m-0 text-[28px] font-700 leading-tight">消息</h1>
        <div class="flex items-center gap-1 text-[12.5px] text-ink-3 mt-0.5 whitespace-nowrap">
          <span :class="weather.mine?.icon ?? 'i-lucide-calendar'" class="shrink-0" /><span class="truncate">{{ today }}</span>
          <RouterLink v-if="!weather.mine && !weather.mineEntry.loading" to="/me/environment" class="text-accent-ink shrink-0">设置城市</RouterLink>
          <span class="i-lucide-cloud-check text-good shrink-0 ml-0.5" role="img" aria-label="已同步" title="已同步" />
        </div>
      </div>
      <div class="flex shrink-0">
        <button class="icon-btn" aria-label="搜索聊天记录"><span class="i-lucide-search text-[20px]" /></button>
        <RouterLink to="/import" class="icon-btn" aria-label="导入角色卡"><span class="i-lucide-user-plus text-[20px]" /></RouterLink>
      </div>
    </header>

    <div class="page-scroll" :class="{ 'real-list': real }">
      <!-- 她们在哪：每人一行（各自小世界里的位置），点开进地图 -->
      <RouterLink v-if="!app.chatOnly" :to="app.mapPath" class="where-card press" aria-label="打开地图，看Ta们在哪">
        <span class="thumb"><span class="i-lucide-map" /></span>
        <div class="flex-1 min-w-0 grid gap-1.5">
          <div v-for="c in shown" :key="c.id" class="flex items-center gap-1.5 min-w-0 text-[13px] leading-tight">
            <Avatar :character="c" :size="20" />
            <span class="truncate"
              ><b class="font-600">{{ c.name }}</b><span class="text-ink-3"> · {{ whereOf(c) }} · {{ c.status }}</span></span
            >
          </div>
        </div>
        <span v-if="more > 0" class="text-[12px] text-ink-3 shrink-0">+{{ more }}</span>
        <span class="i-lucide-chevron-right text-ink-3 shrink-0" />
      </RouterLink>

      <div :class="real ? '' : 'mt-1'">
        <ChatListItem
          v-for="c in chat.sortedChats"
          :key="c.id"
          :chat="c"
          :character="chars.byId(c.characterId)!"
          :last="chat.list(c.id).at(-1)"
          :unread="chat.unread(c.id)"
          :typing="!!chat.streams[c.id]"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.where-card {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 10px 16px 4px;
  padding: 7px 10px 7px 7px;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: inherit;
  text-decoration: none;
}
/* —— 真实风格 —— */
.real-nav {
  position: relative;
  z-index: 20;
  flex-shrink: 0;
  padding-top: var(--safe-top);
  background: var(--bar, var(--glass-strong));
}
.real-nav-row {
  display: flex;
  align-items: center;
  height: 48px;
  padding: 0 6px;
}
/* 两边一样宽，标题正好在中间 */
.real-nav-side {
  display: flex;
  flex: 1 1 0;
}
.real-nav-title {
  margin: 0;
  font-size: 17px;
  font-weight: 500;
  white-space: nowrap;
}
/* —— 对话专注主题 —— */
.chat-only .real-nav {
  border-bottom: 0.5px solid var(--bar-line, var(--border));
}
.chat-only .real-nav-row {
  min-height: 44px;
  height: auto;
}
.chat-only .real-nav-title {
  font-size: 18.8px;
  line-height: 1.3;
}
.add {
  width: 23px;
  height: 23px;
}
.leave {
  display: flex;
  align-items: center;
  height: 44px;
  padding: 0 12px 0 10px;
  opacity: 0.38;
}
.leave span {
  position: relative;
  width: 24px;
  height: 14px;
  border-radius: 7px;
  background: var(--ink-3);
}
.leave span::after {
  content: '';
  position: absolute;
  top: 2px;
  right: 2px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--bar, var(--surface));
}
/* 平板、电脑：标题、按钮和下面居中的那一列对齐 */
.has-rail .real-nav-row {
  max-width: calc(var(--read-max) + 12px);
  margin: 0 auto;
}
.real-list {
  background: var(--surface);
}
.real-list .where-card {
  position: relative;
  gap: 12px;
  margin: 0;
  padding: 12px 16px;
  border: 0;
  border-radius: 0;
  background: var(--surface);
}
.real-list .where-card::after {
  content: '';
  position: absolute;
  left: 76px;
  right: 0;
  bottom: 0;
  height: 1px;
  background: var(--border);
  transform: scaleY(0.6);
}
.real-list .thumb {
  width: 48px;
  height: 48px;
  border-radius: 10%;
  background: var(--accent);
  color: #fff;
}
.thumb {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 22px;
  flex-shrink: 0;
}
</style>
