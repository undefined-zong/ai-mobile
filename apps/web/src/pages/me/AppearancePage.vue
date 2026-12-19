<script setup lang="ts">
import { showToast } from 'vant';
import { computed, ref } from 'vue';
import { APP_ICONS, appIconUrl, type AppIconId } from '@/appIcon';
import { platform } from '@/pwa';
import letterIconPreview from '/icons/letter-192.png?inline';
import catIconPreview from '/icons/cat-192.png?inline';
import catLineIconPreview from '/icons/cat-line-192.png?inline';
import nightIconPreview from '/icons/icon-192.png?inline';
import dayIconPreview from '/icons/icon-day-192.png?inline';
import Avatar from '@/components/common/Avatar.vue';
import HScroll from '@/components/common/HScroll.vue';
import ImagePick from '@/components/common/ImagePick.vue';
import PersonaAvatar from '@/components/common/PersonaAvatar.vue';
import Segmented from '@/components/common/Segmented.vue';
import Wallpaper from '@/components/common/Wallpaper.vue';
import BackgroundEditor from '@/components/settings/BackgroundEditor.vue';
import PageHeader from '@/layouts/PageHeader.vue';
import { usePersonaStore } from '@/stores/personas';
import { useAppStore, type ThemeSetting } from '@/stores/app';
import { FONT_SCALE_RANGE, useAppearanceStore, type AvatarOwner } from '@/stores/appearance';
import { useCharacterStore } from '@/stores/characters';
import { PALETTES, type Palette, type PaletteId } from '@/theme/palettes';
import { screenState, setEinkSetting, setLayoutMode, type EinkSetting, type LayoutMode } from '@/screen';

/**
 * 外观（参考 math-reader 的主题设置）：日 / 夜 / 跟随系统 + 6 套配色，每套都有白天、夜里两版；
 * 也可以白天、夜里分开选。另有点缀色来源、聊天背景图、自己上传的头像。
 * 真实风格：界面参考微信（绿气泡、圆角方头像、居中标题），开着时配色、点缀色用微信的。
 * 字号：90%–140%，整个 App 的字跟着变（<html> 上的 --font-scale，构建时改写 font-size，见 fontScale.ts）。
 * 屏幕（src/screen.ts）：界面跟着屏幕宽度排还是固定手机宽度；墨水屏模式（Boox 等）自动 / 开 / 关。
 */
const app = useAppStore();
const chars = useCharacterStore();
const looks = useAppearanceStore();
const os = platform();
// 单文件 Artifact 也能显示选择项；正式 PWA 用可缓存的静态图标。
const previewIcons: Record<AppIconId, string> | null =
  import.meta.env.MODE === 'preview'
    ? { letter: letterIconPreview, cat: catIconPreview, 'cat-line': catLineIconPreview, night: nightIconPreview, day: dayIconPreview }
    : null;
function chooseAppIcon(id: AppIconId) {
  if (looks.settings.appIcon === id) return;
  const saved = looks.setAppIcon(id);
  const name = APP_ICONS.find((icon) => icon.id === id)!.name;
  showToast(saved ? `已选择${name}图标` : '已切换，但本机存储不可用，重新打开后会恢复');
}
const theme = computed<ThemeSetting>({ get: () => app.themeSetting, set: (v) => app.setTheme(v) });
const accentFrom = computed({ get: () => looks.settings.accentFrom, set: (v) => looks.setAccentFrom(v) });
const split = computed({ get: () => looks.settings.splitPalettes, set: (v: boolean) => looks.setSplit(v) });
const realStyle = computed({ get: () => looks.settings.realStyle, set: (v: boolean) => looks.setRealStyle(v) });
const realNote = computed(() =>
  realStyle.value
    ? '开着：聊天、消息列表、顶栏、底栏按微信的样子——你的气泡是绿色，她的是白色（夜里深灰），头像是圆角方块，标题居中。配色、点缀色用微信的；下面选的配色、点缀色都保留，关掉真实风格后恢复。'
    : '关着：用下面选的配色和点缀色。打开后界面参考微信：绿色气泡、圆角方头像、标题居中的顶栏、白底的消息列表。',
);
const fontScale = computed({ get: () => looks.settings.fontScale, set: (v: number) => looks.setFontScale(v) });
const fontScaleTitle = computed(() => (fontScale.value === FONT_SCALE_RANGE.normal ? '字号 · 标准' : `字号 · ${fontScale.value}%`));
const personaStore = usePersonaStore();
const me = computed(() => personaStore.defaultPersona);
const her = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0]!);

type Which = 'both' | 'day' | 'night';
function isOn(p: Palette, which: Which) {
  if (which === 'night') return looks.settings.nightPalette === p.id;
  if (which === 'day') return looks.settings.dayPalette === p.id;
  return looks.settings.dayPalette === p.id && looks.settings.nightPalette === p.id;
}
function choose(id: PaletteId, which: Which) {
  looks.setPalette(id, which);
}
const ROWS = computed<{ which: Which; label?: string }[]>(() =>
  split.value ? [{ which: 'day', label: '白天' }, { which: 'night', label: '夜里' }] : [{ which: 'both' }],
);

/** 配色一行放不下时横着滑（手指、鼠标滚轮、拖动、箭头都行）；这一行选中的变了就把它滑到看得见的地方 */
function activeOf(which: Which): string {
  if (which === 'night') return looks.settings.nightPalette;
  if (which === 'day') return looks.settings.dayPalette;
  return `${looks.settings.dayPalette}|${looks.settings.nightPalette}`;
}

function hasAvatar(owner: AvatarOwner, id: string) {
  return !!looks.imageUrl(looks.avatarKey(owner, id));
}
async function pickAvatar(owner: AvatarOwner, id: string, file: File) {
  try {
    const saved = await looks.pickAvatar(owner, id, file);
    showToast(saved ? '头像换好了' : '换好了，但本机存储不够，下次打开会恢复原样');
  } catch {
    showToast('这张图读不出来，换一张试试');
  }
}

// —— 屏幕 ——
const layout = computed<LayoutMode>({ get: () => screenState.layout, set: (v) => setLayoutMode(v) });
const eink = computed<EinkSetting>({ get: () => screenState.einkSetting, set: (v) => setEinkSetting(v) });
/** 这块屏幕（窗口）现在按哪一档排 */
const layoutNote = computed(() => {
  if (layout.value === 'phone') return '不管屏幕多宽都按手机排：宽屏上居中一条手机那么宽的列，两边留空（以前的样子）。';
  if (screenState.wider) return '这块屏幕够宽：左边是导航栏，消息、我的 左右两栏并排（列表一直在，点开的聊天、设置页在右边）。';
  if (screenState.wide) return '这块屏幕是平板的宽度：左边是导航栏，内容在中间一列。再宽一点（横过来、电脑窗口拉大）消息和聊天会并排。';
  return '这块屏幕是手机的宽度：一栏铺满，底部是页签。平板、电脑上会换成左边导航栏，消息和聊天并排。';
});
const einkNote = computed(() => {
  const model = screenState.model ? `（${screenState.model}）` : '';
  if (eink.value === 'on') return '开着：纸白底、黑字，不放动画，不用毛玻璃和阴影，滚动、翻页不留残影。';
  if (eink.value === 'off') return '关着：按普通屏幕显示。';
  return screenState.einkDetected
    ? `自动：认出这台是墨水屏${model}，已经按墨水屏显示（纸白底、黑字、不放动画）。`
    : `自动：Boox（文石）等墨水屏打开时会自己认出来；这台${model}按普通屏幕显示。墨水屏没认出来就选"开"。`;
});

const defaultMode = ref<'im' | 'stage'>('im');
const reduceMotion = ref(false);
</script>

<template>
  <div class="page" data-page="appearance">
    <PageHeader title="外观" fallback="/me" />
    <div class="page-scroll pb-10">
      <!-- 预览：当前配色 + 通用背景 + 头像 -->
      <div class="preview mx-4 mt-2">
        <Wallpaper :background="looks.backgroundOf(null)" />
        <div class="relative grid gap-2.5 p-3.5">
          <div class="flex items-end gap-2">
            <Avatar :character="her" :size="30" />
            <span class="bubble ai">今天也辛苦了。</span>
          </div>
          <div class="flex items-end justify-end gap-2">
            <span class="bubble me">嗯，想你了</span>
            <PersonaAvatar v-if="realStyle || hasAvatar('persona', me.id)" :persona="me" :size="30" />
          </div>
        </div>
      </div>

      <div class="group-title">风格</div>
      <van-cell-group inset>
        <van-cell title="真实风格" label="参考微信" center>
          <template #right-icon><van-switch v-model="realStyle" size="22px" aria-label="真实风格" data-testid="real-style" /></template>
        </van-cell>
      </van-cell-group>
      <p class="note" data-testid="real-style-note">{{ realNote }}</p>

      <div class="group-title">字号</div>
      <van-cell-group inset>
        <van-cell :title="fontScaleTitle" center data-testid="font-scale-title">
          <template #right-icon>
            <button v-if="fontScale !== FONT_SCALE_RANGE.normal" class="mini-btn" data-testid="font-scale-reset" @click="fontScale = FONT_SCALE_RANGE.normal">
              恢复标准
            </button>
          </template>
        </van-cell>
        <div class="font-scale">
          <span class="fs-a" aria-hidden="true">A</span>
          <van-slider
            v-model="fontScale"
            :min="FONT_SCALE_RANGE.min"
            :max="FONT_SCALE_RANGE.max"
            :step="FONT_SCALE_RANGE.step"
            bar-height="4px"
            button-size="22px"
            class="flex-1"
            aria-label="字号"
            data-testid="font-scale"
          />
          <span class="fs-a big" aria-hidden="true">A</span>
        </div>
      </van-cell-group>
      <p class="note">往右拖字变大，上面的预览就是调好后的样子。聊天、消息列表、设置里的字都跟着变；计时数字、大标题这些本来就很大的字不变。存在本机，每台设备分开调。</p>

      <div class="group-title">模式</div>
      <div class="px-4">
        <Segmented
          v-model="theme"
          :options="[
            { value: 'system', label: '跟随系统', icon: 'i-lucide-sun-moon' },
            { value: 'dark', label: '夜', icon: 'i-lucide-moon' },
            { value: 'light', label: '日', icon: 'i-lucide-sun' },
          ]"
        />
      </div>
      <p v-if="screenState.eink" class="note">墨水屏模式开着：固定白底黑字，这里的模式和下面的配色、点缀色关掉墨水屏模式后生效。</p>

      <div class="group-title">屏幕</div>
      <div class="pal-label">界面布局</div>
      <div class="px-4">
        <Segmented
          v-model="layout"
          :options="[
            { value: 'auto', label: '跟着屏幕', icon: 'i-lucide-monitor-smartphone' },
            { value: 'phone', label: '手机宽度', icon: 'i-lucide-smartphone' },
          ]"
        />
      </div>
      <p class="note" data-testid="layout-note">{{ layoutNote }}</p>
      <div class="pal-label" style="margin-top: 14px">墨水屏模式</div>
      <div class="px-4">
        <Segmented
          v-model="eink"
          :options="[
            { value: 'auto', label: '自动' },
            { value: 'on', label: '开' },
            { value: 'off', label: '关' },
          ]"
        />
      </div>
      <p class="note" data-testid="eink-note">{{ einkNote }}</p>

      <div class="group-title">App 图标</div>
      <div class="app-icon-options px-4" role="group" aria-label="App 图标" aria-describedby="app-icon-hint">
        <button
          v-for="icon in APP_ICONS"
          :key="icon.id"
          type="button"
          class="app-icon-choice press"
          :class="{ selected: looks.settings.appIcon === icon.id }"
          :aria-label="`${icon.name} App 图标`"
          :aria-pressed="looks.settings.appIcon === icon.id"
          :data-app-icon="icon.id"
          @click="chooseAppIcon(icon.id)"
        >
          <span class="app-icon-preview">
            <img :src="previewIcons?.[icon.id] ?? appIconUrl(icon.preview)" alt="" width="56" height="56" />
            <span v-if="looks.settings.appIcon === icon.id" class="check" aria-hidden="true"><span class="i-lucide-check" /></span>
          </span>
          <span class="app-icon-name">{{ icon.name }}</span>
          <span class="app-icon-description">{{ icon.description }}</span>
        </button>
      </div>
      <p id="app-icon-hint" class="note">图标单独选择，不随界面日夜模式切换；下次打开会保留。</p>
      <p v-if="os === 'ios'" class="note">
        iPhone / iPad 已有的主屏幕图标不会立即改变。可在 Safari 中选好图标，再通过分享菜单添加到主屏幕；新添加的 App 可能使用独立数据，请先备份。
      </p>
      <p v-else class="note">浏览器图标会立即切换。已安装的主屏幕图标由系统更新，可能需要重新打开 App 并确认图标更新。</p>
      <RouterLink to="/me/install" class="app-icon-help">查看安装说明 <span class="i-lucide-chevron-right" aria-hidden="true" /></RouterLink>

      <div class="group-title">配色</div>
      <template v-for="row in ROWS" :key="row.which">
        <div v-if="row.label" class="pal-label">{{ row.label }}</div>
        <HScroll :active="activeOf(row.which)" class="gap-2.5 px-4 pt-1 pb-1" :aria-label="`${row.label ?? ''}配色`">
          <button
            v-for="p in PALETTES"
            :key="p.id"
            class="pal press"
            :class="{ on: isOn(p, row.which) }"
            :aria-label="`${row.label ?? ''}配色 ${p.name}`"
            :aria-pressed="isOn(p, row.which)"
            :data-palette="p.id"
            @click="choose(p.id, row.which)"
          >
            <span class="pal-swatch">
              <span v-for="m in row.which === 'both' ? (['day', 'night'] as const) : [row.which]" :key="m" class="half" :style="{ background: p[m].bg }">
                <i class="bub-l" :style="{ background: p[m].surface, borderColor: p[m].border }" />
                <i class="bub-r" :style="{ background: p[m].accent }" />
              </span>
              <span v-if="isOn(p, row.which)" class="check"><span class="i-lucide-check" /></span>
            </span>
            <span class="pal-name">{{ p.name }}</span>
          </button>
        </HScroll>
      </template>
      <van-cell-group inset class="!mt-2">
        <van-cell title="白天和夜里用不同配色" center>
          <template #right-icon><van-switch v-model="split" size="22px" /></template>
        </van-cell>
      </van-cell-group>
      <p v-if="realStyle" class="note">真实风格开着：现在用的是微信的配色，这里选的关掉真实风格后生效。</p>
      <p v-else class="note">每套配色都有白天、夜里两版，跟着上面的"模式"切换。</p>

      <div class="group-title">点缀色</div>
      <div class="px-4">
        <Segmented
          v-model="accentFrom"
          :options="[
            { value: 'character', label: '跟随角色' },
            { value: 'palette', label: '跟随配色' },
          ]"
        />
      </div>
      <template v-if="accentFrom === 'character'">
        <div class="px-4 grid gap-2 mt-2.5">
          <RouterLink v-for="c in chars.list" :key="c.id" :to="`/me/characters/${c.id}`" class="opt-row">
            <Avatar :character="c" :size="34" />
            <span class="flex-1">{{ c.name }}</span>
            <span class="swatch" :style="{ background: c.accent }" />
            <span class="i-lucide-chevron-right text-ink-3" />
          </RouterLink>
        </div>
        <p class="note">和谁聊天，按钮、你的气泡就是谁的颜色。</p>
      </template>
      <p v-else class="note">按钮、你的气泡都用配色自带的颜色，不随聊天对象变。</p>
      <p v-if="realStyle" class="note">真实风格开着：按钮、开关是微信绿，你的气泡是绿色；这里选的关掉真实风格后生效。</p>

      <div class="group-title">聊天背景</div>
      <div class="px-4">
        <BackgroundEditor scope="global" />
      </div>
      <p class="note">单个聊天可以另设：聊天页右上角 ⋯ → 聊天背景。</p>

      <van-cell-group inset>
        <van-cell title="场景素材库" label="按地点、世界观和时段自动匹配 · 查看全部背景" to="/me/backgrounds" is-link />
      </van-cell-group>

      <div class="group-title">头像</div>
      <div class="px-4 grid gap-2">
        <div class="opt-row">
          <PersonaAvatar :persona="me" :size="40" />
          <div class="flex-1 min-w-0">
            <div class="text-[15px] font-600 truncate">我 · {{ me.name }}</div>
            <div class="text-[12px] text-ink-3 truncate">上传后，聊天里你的消息旁也会显示</div>
          </div>
          <button v-if="hasAvatar('persona', me.id)" class="mini-btn" @click="looks.resetAvatar('persona', me.id)">恢复</button>
          <ImagePick class="mini-btn primary" :data-upload="`persona-${me.id}`" @pick="(f) => pickAvatar('persona', me.id, f)">上传</ImagePick>
        </div>
        <div v-for="c in chars.list" :key="c.id" class="opt-row">
          <Avatar :character="c" :size="40" />
          <div class="flex-1 min-w-0">
            <div class="text-[15px] font-600 truncate">{{ c.name }}</div>
            <div class="text-[12px] text-ink-3 truncate">{{ hasAvatar('character', c.id) ? '用的是你上传的图' : c.portraits?.portraits.length ? '用的是立绘（按头像框裁，跟着表情换）' : '用的是占位立绘的头像' }}</div>
          </div>
          <button v-if="hasAvatar('character', c.id)" class="mini-btn" @click="looks.resetAvatar('character', c.id)">恢复</button>
          <ImagePick class="mini-btn primary" :data-upload="`character-${c.id}`" @pick="(f) => pickAvatar('character', c.id, f)">上传</ImagePick>
        </div>
      </div>
      <p class="note">上传的头像会居中裁成正方形。没上传时用立绘按头像框裁（在角色卡 → 立绘里导入、拖头像框）。</p>

      <div class="group-title">阅读</div>
      <van-cell-group inset>
        <van-cell title="聊天默认模式">
          <template #label>
            <Segmented
              v-model="defaultMode"
              class="mt-2"
              :options="[
                { value: 'im', label: '聊天气泡' },
                { value: 'stage', label: '剧场立绘' },
              ]"
            />
          </template>
        </van-cell>
        <van-cell title="减少动效" label="关掉呼吸、淡入淡出等动画" center>
          <template #right-icon><van-switch v-model="reduceMotion" size="22px" /></template>
        </van-cell>
      </van-cell-group>
    </div>
  </div>
</template>

<style scoped>
.preview {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: 18px;
  background: var(--bg);
  border: 1px solid var(--border);
}
.bubble {
  max-width: 70%;
  padding: 8px 12px;
  border-radius: 16px;
  font-size: 14.5px;
}
.bubble.ai {
  border-bottom-left-radius: 6px;
  background: var(--bubble-ai);
  border: 1px solid var(--border);
}
.bubble.me {
  border-bottom-right-radius: 6px;
  background: var(--bubble-me);
  color: var(--on-bubble-me);
}
/* 真实风格：小圆角方块的气泡带小尖角，和聊天里一样（MessageItem.vue） */
.real-style .bubble {
  position: relative;
  z-index: 0;
  border-radius: 4px;
}
.real-style .bubble.ai {
  border: 0;
}
.real-style .bubble::before {
  content: '';
  position: absolute;
  z-index: -1;
  bottom: 8px;
  width: 9px;
  height: 9px;
  border-radius: 2px;
  background: inherit;
  transform: rotate(45deg);
}
.real-style .bubble.ai::before {
  left: -4px;
}
.real-style .bubble.me::before {
  right: -4px;
}
/* 字号的滑条这一行不跟着字号变：拖的时候两头的 A 和滑条不挪位置 */
.font-scale {
  --font-scale: 1;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 6px 18px 16px;
}
.fs-a {
  width: 20px;
  text-align: center;
  font-size: 13px;
  line-height: 1;
  color: var(--ink-2);
}
.fs-a.big {
  font-size: 22px;
  color: var(--ink);
}
.pal-label {
  margin: 4px 16px 6px;
  font-size: 12.5px;
  color: var(--ink-3);
}
.app-icon-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.app-icon-choice {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 8px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  color: var(--ink);
}
.app-icon-choice.selected {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.app-icon-choice:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}
.app-icon-preview {
  position: relative;
  display: block;
}
.app-icon-preview img {
  display: block;
  border-radius: 13px;
  border: 1px solid var(--border);
}
.app-icon-preview .check {
  top: 2px;
  right: 2px;
  width: 15px;
  height: 15px;
  font-size: 10px;
}
.app-icon-name { font-size: 14px; font-weight: 600; }
.app-icon-description { font-size: 12px; color: var(--ink-3); }
.app-icon-help {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin: 0 16px 4px;
  font-size: 13px;
  color: var(--accent-ink);
}
.pal {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
  width: 76px;
}
.pal-swatch {
  position: relative;
  display: flex;
  width: 76px;
  height: 56px;
  overflow: hidden;
  border-radius: 14px;
  border: 1px solid var(--border);
}
.pal.on .pal-swatch {
  border-color: transparent;
  box-shadow:
    0 0 0 2px var(--bg),
    0 0 0 4px var(--accent);
}
.half {
  position: relative;
  flex: 1;
}
.half i {
  position: absolute;
  height: 9px;
  border-radius: 5px;
}
.half .bub-l {
  top: 12px;
  left: 6px;
  width: 62%;
  border: 1px solid;
}
.half .bub-r {
  bottom: 12px;
  right: 6px;
  width: 46%;
}
.check {
  position: absolute;
  top: 4px;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 12px;
}
.pal-name {
  font-size: 13px;
  color: var(--ink-2);
}
.pal.on .pal-name {
  color: var(--ink);
  font-weight: 600;
}
.opt-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: inherit;
  text-decoration: none;
}
.swatch {
  width: 22px;
  height: 22px;
  border-radius: 50%;
}
.mini-btn {
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink);
  font-size: 13px;
  white-space: nowrap;
  flex-shrink: 0;
}
.mini-btn.primary {
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
</style>
