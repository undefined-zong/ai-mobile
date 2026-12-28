<script setup lang="ts">
import { computed, provide } from 'vue';
import { useRoute } from 'vue-router';
import ChatsPage from '@/pages/ChatsPage.vue';
import MePage from '@/pages/MePage.vue';
import { screenState } from '@/screen';
import { useAppStore } from '@/stores/app';
import NavRail from './NavRail.vue';
import { SPLIT_ROOT } from './split';
import SplitEmpty from './SplitEmpty.vue';

/**
 * App 的骨架，按屏幕分档（screen.ts）排：
 * - 手机：就是路由页面本身（页签页面的底部页签在 TabLayout 里）；
 * - 平板：左边一条导航栏（NavRail），右边是页面；
 * - 宽屏：消息、我的 再分成左右两栏——左边是消息列表 / 我的，右边是点开的聊天 / 设置页，没点开时是一句提示。
 * 通话、一起做的事这类铺满整屏的页面（路由上标了 immersive）、聚焦主题的首页不放导航栏，也不分栏。
 * 对话专注主题：消息列表和聊天不放导航栏，两栏照样有。
 */
const route = useRoute();
const app = useAppStore();

const immersive = computed(() => !!route.meta.immersive || (app.homeTheme === 'focus' && route.path === '/focus'));
const talking = computed(() => app.talkTheme && (route.path === '/chats' || route.path.startsWith('/chat/')));
const showRail = computed(() => screenState.rail && !immersive.value && !talking.value);

type Section = 'chats' | 'me';
/** 现在是不是两栏：在哪一块 */
const section = computed<Section | null>(() => {
  if (!screenState.split || immersive.value) return null;
  const p = route.path;
  if (p === '/chats' || p.startsWith('/chat/')) return 'chats';
  if (p === '/me' || p.startsWith('/me/')) return 'me';
  return null;
});
/** 右边还没点开东西（就在列表页上） */
const detailEmpty = computed(() => (section.value === 'chats' ? route.path === '/chats' : route.path === '/me'));

/**
 * 右边打开的是不是第一层（某个聊天、我的下面某一项）：是的话左边列表就是它的上一层，页头不再放返回（PageHeader 看这个）。
 * 更深的（角色编辑、人设里的家务系统……）照样有返回。
 */
const splitRoot = computed(() => {
  if (!section.value || detailEmpty.value) return false;
  const parts = route.path.split('/').filter(Boolean);
  return parts.length === 2 && (parts[0] === 'chat' || parts[0] === 'me');
});
provide(SPLIT_ROOT, splitRoot);
</script>

<template>
  <div class="shell" :class="{ 'with-rail': showRail, immersive }">
    <NavRail v-if="showRail" />
    <div class="shell-body">
      <template v-if="section">
        <div class="split-master" :data-split="section">
          <ChatsPage v-if="section === 'chats'" />
          <MePage v-else />
        </div>
        <div class="split-detail">
          <SplitEmpty v-if="detailEmpty" :section="section" />
          <!-- 换一个聊天、换一项设置：整页重新打开（同一个页面组件换了参数时，页面里的状态不会自己重置） -->
          <RouterView v-else v-slot="{ Component, route: r }">
            <component :is="Component" :key="r.path" />
          </RouterView>
        </div>
      </template>
      <RouterView v-else />
    </div>
  </div>
</template>

<style scoped>
.shell {
  position: absolute;
  inset: 0;
}
/* 横过来的 iPhone：刘海、圆角那两条（--safe-left / --safe-right）不放内容；铺满整屏的页面那两条是黑的，像看视频 */
.shell.immersive {
  background: #000;
}
.shell-body {
  position: absolute;
  top: 0;
  bottom: 0;
  left: var(--safe-left);
  right: var(--safe-right);
}
.with-rail > .shell-body {
  left: calc(var(--rail-w) + var(--safe-left));
}
.split-master {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: var(--master-w);
  border-right: 1px solid var(--border);
}
.split-detail {
  position: absolute;
  top: 0;
  bottom: 0;
  left: var(--master-w);
  right: 0;
}
</style>
