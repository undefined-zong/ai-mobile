<script setup lang="ts">
import Avatar from '@/components/common/Avatar.vue';
import { screenState } from '@/screen';
import { useNavTabs } from './navTabs';

/**
 * 平板、电脑上的主导航：底部页签换成左侧一条竖着的导航栏（AppShell 放它）。
 * 和底部页签同一份页签（navTabs.ts）；二级页面也一直在（通话、一起做的事这类铺满整屏的页面不放）。
 */
const { tabs, isActive } = useNavTabs();
</script>

<template>
  <nav class="rail hide-scrollbar" :class="{ 'is-short': screenState.short }" aria-label="主导航">
    <RouterLink v-for="t in tabs" :key="t.to" :to="t.to" class="rail-item" :class="{ 'is-active': isActive(t) }" :aria-current="isActive(t) ? 'page' : undefined">
      <span class="rail-icon">
        <Avatar v-if="t.avatar" :character="t.avatar" :size="26" class="rail-avatar" />
        <span v-else :class="t.icon" class="text-[22px]" />
        <span v-if="t.badge" class="badge num">{{ t.badge > 99 ? '99+' : t.badge }}</span>
        <span v-else-if="t.dot" class="dot" />
      </span>
      <span class="rail-label">{{ t.label }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.rail {
  position: absolute;
  z-index: 30;
  top: 0;
  bottom: 0;
  left: 0;
  width: calc(var(--rail-w) + var(--safe-left));
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  padding: calc(var(--safe-top) + 14px) 0 calc(var(--safe-bottom) + 12px) var(--safe-left);
  overflow-y: auto;
  background: var(--glass-strong);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-right: 1px solid var(--glass-line);
}
.rail-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 6px 4px;
  color: var(--ink-3);
  text-decoration: none;
  transition: color 0.2s;
}
.rail-icon {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 32px;
  border-radius: 99px;
  transition: background 0.2s;
}
.rail-item.is-active {
  color: var(--accent-ink);
}
.rail-item.is-active .rail-icon {
  background: var(--accent-soft);
}
/* 真实风格（参考微信，<html>.real-style）：实色侧栏，没选中的是深色、选中的是绿色 */
.real-style .rail {
  background: var(--bar-2, var(--glass-strong));
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.real-style .rail-item {
  color: var(--ink-2);
}
.real-style .rail-item.is-active {
  color: var(--accent);
}
@media (hover: hover) {
  .rail-item:not(.is-active):hover .rail-icon {
    background: var(--panel);
  }
  .rail-item:hover {
    color: var(--ink-2);
  }
  .rail-item.is-active:hover {
    color: var(--accent-ink);
  }
}
.rail-avatar {
  display: block;
  opacity: 0.72;
  transition: opacity 0.2s;
}
.is-active .rail-avatar {
  opacity: 1;
  box-shadow: 0 0 0 1.5px var(--accent);
}
.rail-label {
  max-width: 100%;
  padding: 0 2px;
  overflow: hidden;
  font-size: 11.5px;
  line-height: 1.3;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.badge {
  position: absolute;
  top: -3px;
  left: 30px;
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
  top: 3px;
  right: 11px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
}
/* 横过来的手机：一屏放不下六个就收紧，再不够就上下滑 */
.rail.is-short {
  gap: 0;
  padding-top: calc(var(--safe-top) + 6px);
  padding-bottom: calc(var(--safe-bottom) + 6px);
}
.rail.is-short .rail-item {
  padding-top: 3px;
  padding-bottom: 3px;
  gap: 1px;
}
.rail.is-short .rail-icon {
  height: 28px;
}
</style>
