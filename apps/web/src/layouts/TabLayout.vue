<script setup lang="ts">
import { computed } from 'vue';
import Avatar from '@/components/common/Avatar.vue';
import { screenState } from '@/screen';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useNavTabs } from './navTabs';

/**
 * 页签页面的外壳。手机上底部一排页签；平板、电脑上页签在左侧导航栏（AppShell 里的 NavRail），这里就不出底栏。
 * 对话专注主题没有页签：从对话的＋（去哪儿）、横幅进到这些页面时，底下只有一条"回到对话"。
 */
const { tabs, isActive, immersive } = useNavTabs();
const app = useAppStore();
const chars = useCharacterStore();
const talk = computed(() => app.homeTheme === 'talk');
const her = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0]);
</script>

<template>
  <div class="tab-layout">
    <main class="tab-main">
      <RouterView />
    </main>
    <nav v-if="talk" class="talkbar" aria-label="回到对话">
      <RouterLink to="/talk" class="talk-back press">
        <Avatar v-if="her" :character="her" :size="22" />
        <span>回到对话</span>
      </RouterLink>
    </nav>
    <nav v-else-if="!screenState.rail" v-show="!immersive" class="tabbar" aria-label="主导航">
      <RouterLink v-for="t in tabs" :key="t.to" :to="t.to" class="tab-item" :class="{ 'is-active': isActive(t) }">
        <span class="relative">
          <Avatar v-if="t.avatar" :character="t.avatar" :size="24" class="tab-avatar" />
          <span v-else :class="t.icon" class="text-[22px]" />
          <span v-if="t.badge" class="badge num">{{ t.badge > 99 ? '99+' : t.badge }}</span>
          <span v-else-if="t.dot" class="dot" />
        </span>
        <span class="tab-label text-[11px] mt-0.5">{{ t.label }}</span>
      </RouterLink>
    </nav>
  </div>
</template>

<style scoped>
.tab-layout {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
}
.tab-main {
  position: relative;
  flex: 1;
  min-height: 0;
}
.tabbar {
  flex-shrink: 0;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  height: calc(var(--tabbar-h) + var(--safe-bottom));
  padding-bottom: var(--safe-bottom);
  background: var(--glass-strong);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-top: 1px solid var(--glass-line);
}
.talkbar {
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  align-items: center;
  height: calc(44px + var(--safe-bottom));
  padding-bottom: var(--safe-bottom);
  background: var(--glass-strong);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-top: 1px solid var(--glass-line);
}
.talk-back {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 14px 0 8px;
  border-radius: 99px;
  color: var(--ink-2);
  font-size: 13.5px;
  text-decoration: none;
}
.tab-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--ink-3);
  text-decoration: none;
  transition: color 0.2s;
}
.tab-item.is-active {
  color: var(--accent-ink);
}
/* 真实风格（参考微信，<html>.real-style）：实色底栏，没选中的是深色、选中的是绿色 */
.real-style .tabbar {
  background: var(--bar-2, var(--glass-strong));
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.real-style .tab-item {
  color: var(--ink);
}
.real-style .tab-item.is-active {
  color: var(--accent);
}
.tab-avatar {
  display: block;
  opacity: 0.72;
  transition: opacity 0.2s;
}
.is-active .tab-avatar {
  opacity: 1;
  box-shadow: 0 0 0 1.5px var(--accent);
}
.tab-label {
  max-width: 100%;
  padding: 0 2px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.badge {
  position: absolute;
  top: -4px;
  left: 14px;
  min-width: 17px;
  height: 17px;
  padding: 0 5px;
  border-radius: 99px;
  background: var(--bad);
  color: #fff;
  font-size: 10.5px;
  line-height: 17px;
  text-align: center;
}
.dot {
  position: absolute;
  top: -1px;
  right: -3px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
}
</style>
