import type { Character } from '@app/shared';
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useCommunityStore } from '@/stores/community';
import { useSocialStore } from '@/stores/social';

export interface NavTab {
  to: string;
  label: string;
  icon: string;
  badge: number;
  dot?: boolean;
  /** 页签图标换成她的头像（聚焦主题的第一个页签） */
  avatar?: Character;
  /** 除了自己的路径，这些路径也算在这个页签下 */
  also?: string[];
}

/**
 * 主导航的几个页签：手机上是底部页签（TabLayout），平板、电脑上是左侧导航栏（NavRail），两处用同一份。
 * 宽屏上导航栏在二级页面也一直在，所以聊天、我的下面各页、社群也算在对应的页签下（亮着）。
 */
export function useNavTabs() {
  const route = useRoute();
  const app = useAppStore();
  const chars = useCharacterStore();
  const chat = useChatStore();
  const social = useSocialStore();
  const community = useCommunityStore();

  const focused = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0]);
  const tabs = computed((): NavTab[] => {
    const chats: NavTab = { to: '/chats', label: '消息', icon: 'i-lucide-message-circle', badge: chat.totalUnread, also: ['/chat'] };
    // 社媒（朋友圈 + 社群）：有没看过的（她们新发的、新回你的，你加入的社群里的新帖）时显示条数
    const socialTab: NavTab = { to: '/social', label: '社媒', icon: 'i-lucide-aperture', badge: social.unread + community.unread, also: ['/community'] };
    // 学业：一个页签，紧挨着消息
    const study: NavTab = { to: '/academics', label: '学业', icon: 'i-lucide-school', badge: 0 };
    const tail: NavTab[] = [
      { to: '/memories', label: '回忆', icon: 'i-lucide-book-heart', badge: 0, dot: true },
      { to: '/me', label: '我的', icon: 'i-lucide-user-round', badge: 0 },
    ];
    // 主题（我的 → 主题）：三种主题页签顺序一样；"地图"去哪见 app.mapPath
    const map: NavTab = { to: app.mapPath, label: '地图', icon: 'i-lucide-map', badge: 0, also: ['/map', '/world'] };
    // 对话专注：只留「消息」
    if (app.homeTheme === 'talk') return [chats];
    // 聚焦：第一个页签是她（头像 + 名字），消息列表收在她页面的"换人"面板里，也算在这个页签下
    if (app.homeTheme === 'focus') {
      const her: NavTab = { to: '/focus', label: focused.value?.name ?? '消息', icon: 'i-lucide-message-circle', badge: chat.totalUnread, avatar: focused.value, also: ['/chats', '/chat'] };
      return [her, study, socialTab, map, ...tail];
    }
    return [chats, study, socialTab, map, ...tail];
  });

  function isActive(t: NavTab): boolean {
    return [t.to, ...(t.also ?? [])].some((p) => route.path === p || route.path.startsWith(`${p}/`));
  }

  /** 聚焦主题的首页铺满整屏：两侧的按钮代替页签 */
  const immersive = computed(() => app.homeTheme === 'focus' && route.path === '/focus');

  return { tabs, isActive, immersive };
}
