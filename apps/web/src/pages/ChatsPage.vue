<script setup lang="ts">
import { getLocation, isRealPlace, type Character } from '@app/shared';
import { showToast } from 'vant';
import { computed } from 'vue';
import ChatListItem from '@/components/chat/ChatListItem.vue';
import Avatar from '@/components/common/Avatar.vue';
import { HOME_THEME_LABEL, useAppStore } from '@/stores/app';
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
const real = computed(() => looks.settings.realStyle);

/** 对话专注主题（我的 → 主题）：这一页是首页，东西都在，字放大、左右不留边；右上角多一个很淡的按钮退出 */
const full = computed(() => app.talkOnly);
function leaveTalk() {
  app.leaveTalk();
  showToast(`已回到「${HOME_THEME_LABEL[app.homeTheme]}」主题`);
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
  <div class="page" :class="{ full }" data-page="chats">
    <header v-if="real" class="real-nav">
      <div class="real-nav-row">
        <span class="real-nav-side" />
        <h1 class="real-nav-title">消息<template v-if="chat.totalUnread">({{ chat.totalUnread > 99 ? '99+' : chat.totalUnread }})</template></h1>
        <div class="real-nav-side justify-end">
          <button class="icon-btn" aria-label="搜索聊天记录"><span class="i-lucide-search text-[20px]" /></button>
          <RouterLink to="/import" class="icon-btn" aria-label="导入角色卡"><span class="i-lucide-circle-plus text-[21px]" /></RouterLink>
          <button v-if="full" type="button" class="icon-btn leave" aria-label="退出对话专注" title="退出对话专注" data-testid="leave-talk" @click="leaveTalk"><span class="i-lucide-minimize-2 text-[15px]" /></button>
        </div>
      </div>
    </header>
    <header v-else class="gutter pt-[calc(var(--safe-top)+14px)] pb-1 flex items-end gap-2">
      <div class="flex-1 min-w-0">
        <h1 class="m-0 text-[28px] font-700 leading-tight">消息</h1>
        <div class="today flex items-center gap-1 text-[12.5px] text-ink-3 mt-0.5 whitespace-nowrap">
          <span :class="weather.mine?.icon ?? 'i-lucide-calendar'" class="shrink-0" /><span class="truncate">{{ today }}</span>
          <RouterLink v-if="!weather.mine && !weather.mineEntry.loading" to="/me/environment" class="text-accent-ink shrink-0">设置城市</RouterLink>
          <span class="i-lucide-cloud-check text-good shrink-0 ml-0.5" role="img" aria-label="已同步" title="已同步" />
        </div>
      </div>
      <div class="flex shrink-0">
        <button class="icon-btn" aria-label="搜索聊天记录"><span class="i-lucide-search text-[20px]" /></button>
        <RouterLink to="/import" class="icon-btn" aria-label="导入角色卡"><span class="i-lucide-user-plus text-[20px]" /></RouterLink>
        <button v-if="full" type="button" class="icon-btn leave" aria-label="退出对话专注" title="退出对话专注" data-testid="leave-talk" @click="leaveTalk"><span class="i-lucide-minimize-2 text-[15px]" /></button>
      </div>
    </header>

    <div class="page-scroll" :class="{ 'real-list': real }">
      <!-- 她们在哪：每人一行（各自小世界里的位置），点开进地图 -->
      <RouterLink :to="app.mapPath" class="where-card press" aria-label="打开地图，看Ta们在哪">
        <span class="thumb"><span class="i-lucide-map" /></span>
        <div class="flex-1 min-w-0 grid gap-1.5">
          <div v-for="c in shown" :key="c.id" class="who flex items-center gap-1.5 min-w-0 text-[13px] leading-tight">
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
/* —— 对话专注主题：东西都在，字放大，左右不留边（平板、电脑上还是居中一列） —— */
.page.full .gutter {
  padding-left: var(--col-pad, 0px);
  padding-right: var(--col-pad, 0px);
}
.page.full .real-nav-row {
  padding: 0;
}
.page.full .today {
  font-size: 15px;
}
.page.full .page-scroll {
  padding-bottom: var(--safe-bottom);
}
.page.full .where-card {
  gap: 12px;
  margin: 10px 0 4px;
  padding: 10px 0;
  border-left: 0;
  border-right: 0;
  border-radius: 0;
}
.page.full .thumb {
  width: 64px;
  height: 56px;
  border-radius: 0;
  font-size: 26px;
}
.page.full .who {
  font-size: 16px;
}
.leave {
  opacity: 0.4;
}
.leave:active,
.leave:focus-visible {
  opacity: 1;
}
@media (hover: hover) {
  .leave:hover {
    opacity: 1;
  }
}
</style>
