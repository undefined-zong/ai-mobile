<script setup lang="ts">
import { showConfirmDialog, showToast } from 'vant';
import { computed, onMounted, ref } from 'vue';
import PageHeader from '@/layouts/PageHeader.vue';
import { installInfo, platform, promptInstall, pwa, resetInstallData } from '@/pwa';
import { useHubStore } from '@/stores/hub';
import { copyText, showErrorDialog } from '@/utils/errors';

/**
 * 装成 App：安装按钮（浏览器给了安装机会时）、各平台怎么装、iPhone 上用快捷指令做"一点就哄睡"的小组件、卸载后装不回去怎么修、排查信息。
 */
const os = platform();
const hub = useHubStore();

// —— 一点就哄睡（packages/shared/src/openIntent.ts）：快捷指令先推 /v1/ingest/open，再用 webapp:// 打开主屏幕上的这个 App ——
const openReady = computed(() => hub.connected && hub.supportsOpenIntent);
const openUrl = computed(() => `${hub.config.url}/v1/ingest/open`);
/** webapp:// 加上 App 的地址（不带 https://）；# 后面那段 iOS 认的话直接落在哄睡，不认时靠云端记下的那一句 */
const webappUrl = `webapp://${new URL('./', location.href).href.replace(/^https?:\/\//, '')}#/scene/sleep`;
async function copyOut(text: string, what: string) {
  showToast((await copyText(text)) ? `${what}已复制` : '复制不了，长按选中手动复制');
}
const info = ref<{ workers: string[]; caches: string[]; manifestId: string } | null>(null);
const resetting = ref(false);

onMounted(async () => {
  info.value = await installInfo().catch(() => null);
});

async function install() {
  try {
    const r = await promptInstall();
    if (r === 'accepted') showToast('正在安装，装好后在主屏幕上找"AI 陪伴"');
    else if (r === 'unavailable') showToast('浏览器现在没给安装机会，用下面的方法装');
  } catch (e) {
    showErrorDialog('安装没成功', e);
  }
}

async function reset() {
  const ok = await showConfirmDialog({
    title: '清理安装数据？',
    message: '注销这个 App 的后台服务、删掉缓存的网页文件，然后刷新。聊天、角色、Key 都不受影响。',
    confirmButtonText: '清理并刷新',
  }).then(
    () => true,
    () => false,
  );
  if (!ok) return;
  resetting.value = true;
  try {
    const r = await resetInstallData();
    showToast(`已清理：${r.workers} 个后台服务、${r.caches} 份缓存，正在刷新`);
    setTimeout(() => location.reload(), 900);
  } catch (e) {
    resetting.value = false;
    showErrorDialog('清理没成功', e);
  }
}
</script>

<template>
  <div class="page" data-page="install">
    <PageHeader title="装成 App" subtitle="添加到主屏幕，全屏打开，断网也能进" fallback="/me" />
    <div class="page-scroll pb-10">
      <div class="card mx-4 mt-3">
        <div class="flex items-center gap-3">
          <span class="big-icon"><span :class="pwa.standalone ? 'i-lucide-circle-check' : 'i-lucide-smartphone'" /></span>
          <div class="flex-1 min-w-0">
            <div class="text-[15px] font-600">{{ pwa.standalone ? '已经装成 App 了' : pwa.justInstalled ? '装好了' : '现在是在浏览器里打开' }}</div>
            <div class="text-[12.5px] text-ink-3">
              {{ pwa.standalone ? '现在就是从主屏幕打开的' : pwa.justInstalled ? '回到主屏幕，从"AI 陪伴"图标打开' : pwa.canPrompt ? '浏览器说可以安装' : '按下面的方法添加到主屏幕' }}
            </div>
          </div>
        </div>
        <van-button v-if="pwa.canPrompt && !pwa.standalone" type="primary" round block class="!mt-3" @click="install">安装到主屏幕</van-button>
      </div>

      <template v-if="!pwa.standalone">
        <div class="group-title">怎么装</div>
        <div class="card mx-4">
          <ol class="steps">
            <template v-if="os === 'ios'">
              <li>用 Safari 打开这个网页（别的浏览器在 iPhone 上不能装）</li>
              <li>点底部的"分享"按钮 → "添加到主屏幕"</li>
              <li>回到主屏幕，从"AI 陪伴"图标打开</li>
            </template>
            <template v-else>
              <li v-if="pwa.canPrompt">点上面的"安装到主屏幕"</li>
              <li>{{ pwa.canPrompt ? '或者：' : '' }}浏览器右上角菜单 ⋮ → "安装应用"（有的浏览器叫"添加到主屏幕"）</li>
              <li>回到主屏幕，从"AI 陪伴"图标打开</li>
            </template>
          </ol>
        </div>
      </template>

      <template v-if="os === 'ios'">
        <div class="group-title">主屏幕小组件：一点就哄睡</div>
        <div class="card mx-4" data-testid="sleep-shortcut">
          <p class="para">
            网页 App 自己带不了小组件，借快捷指令做一个：它先告诉你连的云端"去哄睡"，再把主屏幕上的 AI 陪伴叫起来，App 一到前台就进哄睡。
          </p>
          <ol class="steps">
            <li>快捷指令 → 右上角 ＋ 新建，名字写"哄睡"，图标挑个月亮。</li>
            <li>加动作"获取 URL 内容"：网址填下面第一行，方法 POST；头部加 Authorization，值是 Bearer、一个空格、上报令牌；请求体选 JSON，加一项文本 to，填 sleep。</li>
            <li>再加动作"打开 URL"，填下面第二行。webapp:// 打开的是主屏幕上的 App，不进 Safari。</li>
            <li>长按主屏幕空白处 → 编辑 → 添加小组件 → 快捷指令，选"哄睡"。锁屏、控制中心、操作按钮也能放这个快捷指令。</li>
          </ol>
          <div class="addr">
            <span class="flex-1 min-w-0 truncate num">{{ hub.config.url ? openUrl : '（连上云端后是你的 Worker 地址）/v1/ingest/open' }}</span>
            <button v-if="openReady" type="button" class="text-accent-ink shrink-0" @click="copyOut(openUrl, '网址')">复制网址</button>
            <button v-if="openReady && hub.config.ingestToken" type="button" class="text-accent-ink shrink-0" @click="copyOut(hub.config.ingestToken, '上报令牌')">复制令牌</button>
          </div>
          <div class="addr">
            <span class="flex-1 min-w-0 truncate num">{{ webappUrl }}</span>
            <button type="button" class="text-accent-ink shrink-0" @click="copyOut(webappUrl, '地址')">复制</button>
          </div>
          <p class="note">
            <template v-if="!hub.connected">第 2 步要先连上云端（<RouterLink to="/me/sync" class="text-accent-ink">我的 → 云端与同步</RouterLink>）。没连时只做 1、3、4 步也能把 App 叫起来，进不进哄睡看 iOS 带不带上 # 后面那段。</template>
            <template v-else-if="!openReady">云端的 Worker 是旧版：按 docs/CLOUDFLARE.md 部署最新的再来。</template>
            <template v-else-if="!hub.status?.ingestConfigured">还没有上报令牌：在 <RouterLink to="/me/workout-data" class="text-accent-ink">我的 → 手表数据</RouterLink> 建一个（和手表数据共用）。</template>
            <template v-else-if="!hub.config.ingestToken">令牌建在别的设备上：去那台复制，或者在 <RouterLink to="/me/workout-data" class="text-accent-ink">手表数据</RouterLink> 换一个（旧的马上失效）。</template>
          </p>
          <p class="note">
            to 换成 rest、study、exercise 就是休息、陪伴学习、健身（填中文名也行），中号的快捷指令小组件能并排放四个。点了进的是 Safari：主屏幕上的 AI 陪伴要用 Safari 添加、开着"作为网页 App 打开"。
          </p>
        </div>
      </template>

      <div class="group-title">卸载后装不回去？</div>
      <div class="card mx-4">
        <p class="para">
          以前的版本把 App 的身份（manifest 的 id）写成了"./"，浏览器把它解析成网站根目录 undefined-zong.github.io/，和同一个网址下的其他网页 App 可能撞在一起：卸载后浏览器还以为装着，菜单里只有"打开"、没有"安装"。这一版换成了独立的身份（/ai-mobile/）。按顺序试：
        </p>
        <ol class="steps">
          <li>点下面的"清理安装数据并刷新"（只清后台服务和缓存，聊天、角色、Key 都还在）</li>
          <li v-if="os === 'ios'">确认主屏幕上旧的图标已经删掉，再用 Safari → 分享 → 添加到主屏幕</li>
          <template v-else>
            <li>在手机设置 → 应用里确认旧的"AI 陪伴"已经卸载</li>
            <li>把浏览器从最近任务里划掉，重新打开这个网页，再按"怎么装"安装</li>
          </template>
          <li>
            还不行：浏览器设置 → 网站设置 → undefined-zong.github.io → 清除数据。
            <b class="text-bad">这会删掉这台设备上的聊天和 Key，也会清掉同一个网址下其他网页 App 的数据，先在"同步与备份"里备份。</b>
          </li>
        </ol>
        <van-button round block plain type="danger" class="!mt-3" :loading="resetting" loading-text="清理中" @click="reset">清理安装数据并刷新</van-button>
      </div>

      <div class="group-title">排查信息</div>
      <van-cell-group inset>
        <van-cell title="App 身份（manifest id）" :label="info?.manifestId || '读取中…'" />
        <van-cell title="后台服务" :label="info ? info.workers.join('\n') || '没有注册' : '读取中…'" :value="pwa.swError ? '注册失败' : ''" />
        <van-cell v-if="pwa.swError" title="注册失败的原因" :label="pwa.swError" />
        <van-cell title="缓存" :label="info ? info.caches.join('、') || '没有' : '读取中…'" />
        <van-cell title="打开方式" :value="pwa.standalone ? '主屏幕（全屏）' : '浏览器'" />
      </van-cell-group>
    </div>
  </div>
</template>

<style scoped>
.card {
  padding: 14px 16px;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.big-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 14px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 22px;
  flex-shrink: 0;
}
.para {
  margin: 0;
  font-size: 13px;
  line-height: 1.65;
  color: var(--ink-2);
}
.steps {
  margin: 8px 0 0;
  padding-left: 20px;
  list-style: decimal;
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--ink);
}
.steps li + li {
  margin-top: 4px;
}
.addr {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--bg-2);
  font-size: 12px;
  color: var(--ink-2);
}
.note {
  margin: 8px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--ink-3);
}
:deep(.van-cell__label) {
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
