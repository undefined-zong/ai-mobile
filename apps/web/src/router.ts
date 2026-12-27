import { createMemoryHistory, createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router';
import TabLayout from '@/layouts/TabLayout.vue';
import CallPage from '@/pages/CallPage.vue';
import ChatPage from '@/pages/ChatPage.vue';
import ChatsPage from '@/pages/ChatsPage.vue';
import ImportPage from '@/pages/ImportPage.vue';
import MemoriesPage from '@/pages/MemoriesPage.vue';
import CommunitiesPage from '@/pages/CommunitiesPage.vue';
import CommunityPage from '@/pages/CommunityPage.vue';
import MomentsPage from '@/pages/MomentsPage.vue';
import SocialPage from '@/pages/SocialPage.vue';
import MePage from '@/pages/MePage.vue';
import PromptInspectorPage from '@/pages/PromptInspectorPage.vue';
import MapPage from '@/pages/MapPage.vue';
import ParallelPage from '@/pages/ParallelPage.vue';
import WorldPage from '@/pages/WorldPage.vue';
import FocusPage from '@/pages/FocusPage.vue';
import { useAppStore } from '@/stores/app';
import ScenePage from '@/pages/ScenePage.vue';
import ApiPage from '@/pages/me/ApiPage.vue';
import AppearancePage from '@/pages/me/AppearancePage.vue';
import AssistantPage from '@/pages/me/AssistantPage.vue';
import CharacterEditPage from '@/pages/me/CharacterEditPage.vue';
import CharactersPage from '@/pages/me/CharactersPage.vue';
import EnvironmentPage from '@/pages/me/EnvironmentPage.vue';
import InstallPage from '@/pages/me/InstallPage.vue';
import LorebookEditPage from '@/pages/me/LorebookEditPage.vue';
import LorebooksPage from '@/pages/me/LorebooksPage.vue';
import MessagesPage from '@/pages/me/MessagesPage.vue';
import StickersPage from '@/pages/me/StickersPage.vue';
import ObfuscationPage from '@/pages/me/ObfuscationPage.vue';
import PersonasPage from '@/pages/me/PersonasPage.vue';
import PersonaHealthPage from '@/pages/me/PersonaHealthPage.vue';
import PersonaHouseworkPage from '@/pages/me/PersonaHouseworkPage.vue';
import PersonaMoneyPage from '@/pages/me/PersonaMoneyPage.vue';
import PiggyPage from '@/pages/PiggyPage.vue';
import HealthPlanPage from '@/pages/me/HealthPlanPage.vue';
import AcademicsPage from '@/pages/me/AcademicsPage.vue';
import MindPage from '@/pages/mind/MindPage.vue';
import MindCategoryPage from '@/pages/mind/MindCategoryPage.vue';
import MindToolPage from '@/pages/mind/MindToolPage.vue';
import MindTalkPage from '@/pages/mind/MindTalkPage.vue';
import PersonaPlannerPage from '@/pages/me/PersonaPlannerPage.vue';
import PersonaImagePage from '@/pages/me/PersonaImagePage.vue';
import PlannerPage from '@/pages/me/PlannerPage.vue';
import PresetEditPage from '@/pages/me/PresetEditPage.vue';
import PresetsPage from '@/pages/me/PresetsPage.vue';
import ProactivePage from '@/pages/me/ProactivePage.vue';
import RhythmPage from '@/pages/me/RhythmPage.vue';
import ServicesPage from '@/pages/me/ServicesPage.vue';
import SyncPage from '@/pages/me/SyncPage.vue';
import BackupPage from '@/pages/me/BackupPage.vue';
import CachePage from '@/pages/me/CachePage.vue';
import VoicePage from '@/pages/me/VoicePage.vue';
import WatchSettingsPage from '@/pages/me/WatchSettingsPage.vue';
import WorkoutDataPage from '@/pages/me/WorkoutDataPage.vue';
import ReadSettingsPage from '@/pages/me/ReadSettingsPage.vue';
import RequestLogPage from '@/pages/me/RequestLogPage.vue';

/** 社媒上次停在哪一页（朋友圈 / 社群）：从别的页签回来时还在那一页 */
let lastSocial = '/social/moments';

export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: TabLayout,
    // 首页跟着主题走：经典是消息页，像素小镇是世界页，聚焦是她，对话专注是最近聊的那个聊天
    redirect: () => useAppStore().homePath,
    children: [
      { path: 'world', component: WorldPage, meta: { title: '地图' } },
      { path: 'focus', component: FocusPage, meta: { title: 'Ta' } },
      { path: 'chats', component: ChatsPage, meta: { title: '消息' } },
      // 学业是一个页签，紧挨着消息
      { path: 'academics', component: AcademicsPage, meta: { title: '学业' } },
      {
        path: 'social',
        component: SocialPage,
        redirect: () => lastSocial,
        children: [
          { path: 'moments', component: MomentsPage, meta: { title: '朋友圈' } },
          { path: 'communities', component: CommunitiesPage, meta: { title: '社群' } },
        ],
      },
      { path: 'map', component: MapPage, meta: { title: '地图' } },
      { path: 'memories', component: MemoriesPage, meta: { title: '回忆' } },
      { path: 'me', component: MePage, meta: { title: '我的' } },
    ],
  },
  { path: '/together', redirect: () => useAppStore().mapPath },
  // 以前的朋友圈页签（旧通知里的链接）
  { path: '/moments', redirect: '/social/moments' },
  { path: '/community/:id', component: CommunityPage, meta: { title: '社群' } },
  { path: '/chat/:id', component: ChatPage, meta: { title: '聊天' } },
  // 对话专注主题的首页：就是聊天页，聊的是当前陪着你的角色（本机数据读完才知道是谁，所以不写在地址里）。换回别的主题后再退到这里就去那个主题的首页
  { path: '/talk', component: ChatPage, meta: { title: '对话' }, beforeEnter: () => useAppStore().talkOnly || useAppStore().homePath },
  { path: '/chat/:id/inspect', component: PromptInspectorPage, meta: { title: '查看提示词' } },
  // busy：正在通话、在场景里、在导入的页面，别的弹窗（每天"看一眼今天"）不在这里弹出来
  // immersive：铺满整屏，平板、电脑上也不放左侧导航栏、不分栏（layouts/AppShell.vue）
  { path: '/call/:charId', component: CallPage, meta: { title: '语音通话', busy: true, immersive: true } },
  { path: '/scene/:sceneId', component: ScenePage, meta: { title: '场景', busy: true, immersive: true } },
  // 平行时空：她今天的节律和你今天的安排一左一右（地图上她的世界"一起做点什么"里紧挨着心跳）
  { path: '/parallel/:charId', component: ParallelPage, meta: { title: '平行时空' } },
  // 共同存钱罐：你和她一起攒钱（地图上她的世界"一起做点什么"里、"我的 → 我的人设 → 经济系统"里）
  { path: '/piggy/:charId?', component: PiggyPage, meta: { title: '共同存钱罐' } },
  // 心理（设计文档 §9.20）：一个模块，从"一起做点什么"的格子和聊天的＋面板进来（?with=角色 id：找Ta聊聊的就是Ta）
  { path: '/mind', component: MindPage, meta: { title: '心理' } },
  { path: '/mind/c/:cat', component: MindCategoryPage, meta: { title: '心理' } },
  { path: '/mind/t/:tool', component: MindToolPage, meta: { title: '心理' } },
  { path: '/mind/talk', component: MindTalkPage, meta: { title: '找Ta聊聊' } },
  { path: '/me/characters', component: CharactersPage, meta: { title: '角色卡' } },
  { path: '/me/characters/:id', component: CharacterEditPage, meta: { title: '编辑角色' } },
  { path: '/me/personas', component: PersonasPage, meta: { title: '我的人设' } },
  { path: '/me/personas/:id/housework', component: PersonaHouseworkPage, meta: { title: '家务系统' } },
  { path: '/me/personas/:id/health', component: PersonaHealthPage, meta: { title: '健康系统' } },
  { path: '/me/personas/:id/economy', component: PersonaMoneyPage, meta: { title: '经济系统' } },
  { path: '/me/health', component: HealthPlanPage, meta: { title: '健康计划' } },
  { path: '/me/academics', redirect: '/academics' },
  { path: '/me/workout-data', component: WorkoutDataPage, meta: { title: '手表数据' } },
  { path: '/me/personas/:id/planner', component: PersonaPlannerPage, meta: { title: '日程系统' } },
  { path: '/me/personas/:id/image', component: PersonaImagePage, meta: { title: '生图' } },
  { path: '/me/planner', component: PlannerPage, meta: { title: '日程计划' } },
  { path: '/me/lorebooks', component: LorebooksPage, meta: { title: '世界书' } },
  { path: '/me/lorebooks/:id', component: LorebookEditPage, meta: { title: '编辑世界书' } },
  { path: '/me/presets', component: PresetsPage, meta: { title: '预设' } },
  { path: '/me/presets/:id', component: PresetEditPage, meta: { title: '编辑预设' } },
  { path: '/me/messages', component: MessagesPage, meta: { title: '消息设置' } },
  { path: '/me/stickers', component: StickersPage, meta: { title: '表情包' } },
  { path: '/me/obfuscation', component: ObfuscationPage, meta: { title: '混淆设置' } },
  { path: '/me/api', component: ApiPage, meta: { title: 'API 设置' } },
  { path: '/me/requests', component: RequestLogPage, meta: { title: '请求记录' } },
  { path: '/me/voice', component: VoicePage, meta: { title: '语音' } },
  { path: '/me/proactive', component: ProactivePage, meta: { title: '主动消息' } },
  { path: '/me/rhythm', component: RhythmPage, meta: { title: '节律' } },
  { path: '/me/environment', component: EnvironmentPage, meta: { title: '环境与作息' } },
  { path: '/me/services', component: ServicesPage, meta: { title: '地图、天气、音乐' } },
  { path: '/me/watch', component: WatchSettingsPage, meta: { title: '观影设置' } },
  { path: '/me/read', component: ReadSettingsPage, meta: { title: '看书设置' } },
  { path: '/me/sync', component: SyncPage, meta: { title: '云端与同步' } },
  { path: '/me/backup', component: BackupPage, meta: { title: '导出与导入' } },
  { path: '/me/cache', component: CachePage, meta: { title: '图片缓存' } },
  { path: '/me/install', component: InstallPage, meta: { title: '装成 App' } },
  { path: '/me/appearance', component: AppearancePage, meta: { title: '外观' } },
  // 随主程序加载，避免发布后旧页面请求已被替换的助手分块而打不开。
  { path: '/me/assistant', component: AssistantPage, meta: { title: '助手' } },
  { path: '/me/backgrounds', component: () => import('@/pages/me/BackgroundLibraryPage.vue'), meta: { title: '场景素材库' } },
  { path: '/import', component: ImportPage, meta: { title: '导入', busy: true } },
  { path: '/:pathMatch(.*)*', redirect: () => useAppStore().homePath },
];

/** 预览页（Claude Artifact）不支持 #/path 形式的地址，改用内存路由；正式版用 hash 路由 */
const isPreview = import.meta.env.MODE === 'preview';

export const router = createRouter({
  history: isPreview ? createMemoryHistory() : createWebHashHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

/**
 * 内存路由没有"上一页"信息，自己记一个栈：
 * 同一路径只改查询参数（例如切换 IM / 剧场模式）时替换栈顶，返回时出栈。
 */
const stack: string[] = [];
let goingBack = false;

router.afterEach((to, _from, failure) => {
  if (failure) return;
  if (to.path.startsWith('/social/')) lastSocial = to.path;
  if (goingBack) {
    goingBack = false;
    return;
  }
  const top = stack.at(-1);
  if (top && top.split('?')[0] === to.path) stack[stack.length - 1] = to.fullPath;
  else stack.push(to.fullPath);
});

/** 返回上一页；没有上一页（例如从通知直接打开）时去逻辑上的父页面 */
export function goBack(fallback: string) {
  if (isPreview) {
    if (stack.length > 1) {
      stack.pop();
      goingBack = true;
      void router.replace(stack.at(-1) as string);
    } else {
      void router.replace(fallback);
    }
    return;
  }
  if (window.history.state?.back) router.back();
  else void router.replace(fallback);
}

/**
 * 离开这一页去 to，这一页不留在历史里：约会结束后去聊天、回地图，再返回时不会回到约会里又开始一次。
 * 上一页的路径就在 same 里（默认就是 to 的路径）时直接返回上一页，不在历史里多叠一层。
 */
export function leaveTo(to: string, same: string[] = [pathOf(to)]) {
  const prev = isPreview ? stack.at(-2) : (window.history.state?.back as string | null | undefined);
  if (prev && same.includes(pathOf(prev))) {
    goBack(to);
    return;
  }
  // 内存路由：先把这一页出栈，替换过去以后栈顶就是 to
  if (isPreview) stack.pop();
  void router.replace(to);
}
const pathOf = (fullPath: string) => fullPath.split('?')[0] as string;

/** 截图脚本和"关于"页用：列出所有可访问的页面 */
export function listRoutePaths(): string[] {
  return router
    .getRoutes()
    .filter((r) => !r.redirect)
    .map((r) => r.path)
    .filter((p) => p !== '/' && !p.includes('pathMatch'));
}
