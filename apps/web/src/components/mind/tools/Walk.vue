<script setup lang="ts">
import { showToast } from 'vant';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import AssetImg from '@/components/common/AssetImg.vue';
import MindArt from '../MindArt.vue';
import ShareToHer from '../ShareToHer.vue';
import WalkScene from '../WalkScene.vue';
import { dayLabel, mmss, mondayOf } from '../util';
import { putAsset } from '@/services/assets';
import { useMindStore } from '@/stores/mind';
import { compressPhoto } from '@/utils/image';

/**
 * 户外散步：点出发，小猫跟着一起走（WalkScene），计时（开着定位时顺便算走了多远），路上随手记看见的、拍一张；回家了存下。
 * 走着的这一趟记在本机（localStorage），切出去、刷新回来还接着算。
 * 从愉快活动里点「带小猫出门」进来（?plan=那一件的 id）：回家时顺手把那一件勾上，路上看见的记成它的一句话。
 */
const mind = useMindStore();
const route = useRoute();
const data = computed(() => mind.state.data!);
const KEY = 'mind:walk';

interface Live {
  startedAt: number;
  meters: number;
  saw: string;
  photoKey?: string;
  gps: boolean;
  /** 带着出门的那件愉快活动 */
  plan?: string;
}

const live = ref<Live | null>(null);
/** 这一趟要顺手勾上的愉快活动：走着的用记下的，没出发时看地址 */
const planId = computed(() => live.value?.plan ?? (typeof route.query.plan === 'string' ? route.query.plan : ''));
const plan = computed(() => (planId.value ? (data.value.pleasant.find((p) => p.id === planId.value && !p.doneAt) ?? null) : null));
const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | undefined;
let watchId: number | null = null;
let last: { lat: number; lon: number } | null = null;
const useGps = ref(true);
const gpsNote = ref('');

function persist() {
  try {
    if (live.value) localStorage.setItem(KEY, JSON.stringify(live.value));
    else localStorage.removeItem(KEY);
  } catch {
    // 无痕模式：只在这一页里算
  }
}
function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371000;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function startGps() {
  if (!navigator.geolocation) {
    gpsNote.value = '这台设备缺定位功能，只计时';
    return;
  }
  watchId = navigator.geolocation.watchPosition(
    (p) => {
      if (!live.value || p.coords.accuracy > 60) return;
      const here = { lat: p.coords.latitude, lon: p.coords.longitude };
      if (last) {
        const d = haversine(last, here);
        // 原地抖动和跳点都去掉
        if (d >= 4 && d < 200) {
          live.value.meters += d;
          persist();
        }
      }
      last = here;
      gpsNote.value = '';
    },
    () => (gpsNote.value = '定位关着，只计时'),
    { enableHighAccuracy: true, maximumAge: 5000 },
  );
}
function tickOn() {
  clearInterval(timer);
  timer = setInterval(() => (now.value = Date.now()), 1000);
}
function start() {
  live.value = { startedAt: Date.now(), meters: 0, saw: '', gps: useGps.value, ...(plan.value ? { plan: plan.value.id } : {}) };
  persist();
  tickOn();
  if (useGps.value) startGps();
}
const seconds = computed(() => (live.value ? (now.value - live.value.startedAt) / 1000 : 0));
const km = computed(() => ((live.value?.meters ?? 0) / 1000).toFixed(2));

const fileInput = ref<HTMLInputElement | null>(null);
async function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  (e.target as HTMLInputElement).value = '';
  if (!file || !live.value) return;
  try {
    const { bytes, mime } = await compressPhoto(file, 1600);
    live.value.photoKey = await putAsset(bytes, mime);
    persist();
  } catch {
    showToast('这张照片读取失败');
  }
}

const finished = ref<{ minutes: number; meters?: number; saw: string; plan?: string } | null>(null);
function stopGps() {
  if (watchId != null) navigator.geolocation?.clearWatch(watchId);
  watchId = null;
  last = null;
}
function finish() {
  const l = live.value;
  if (!l) return;
  const minutes = Math.max(1, Math.round((Date.now() - l.startedAt) / 60000));
  mind.addWalk({ minutes, meters: l.meters || undefined, saw: l.saw, photoKey: l.photoKey }, l.startedAt);
  const p = plan.value;
  if (p) mind.finishPleasant(p.id, undefined, l.saw ? `散步 ${minutes} 分钟，看见${l.saw}` : `散步 ${minutes} 分钟`);
  finished.value = { minutes, meters: l.meters || undefined, saw: l.saw, ...(p ? { plan: p.title } : {}) };
  live.value = null;
  persist();
  stopGps();
  clearInterval(timer);
}

onMounted(() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Live | null;
    if (saved?.startedAt) {
      live.value = saved;
      tickOn();
      if (saved.gps) startGps();
    }
  } catch {
    // 读不出来就当没在走
  }
});
onBeforeUnmount(() => {
  stopGps();
  clearInterval(timer);
});

const weekFrom = computed(() => mondayOf(mind.today));
const weekWalks = computed(() => data.value.walks.filter((w) => w.date >= weekFrom.value));
const weekMinutes = computed(() => weekWalks.value.reduce((a, w) => a + w.minutes, 0));
const recent = computed(() => [...data.value.walks].reverse().slice(0, 20));
const shareText = computed(() => (finished.value ? `刚散步回来：走了 ${finished.value.minutes} 分钟${finished.value.meters ? `、${(finished.value.meters / 1000).toFixed(2)} 公里` : ''}${finished.value.saw ? `。路上看见：${finished.value.saw}` : ''}` : ''));
</script>

<template>
  <div class="mind-scroll">
    <section v-if="live" class="mind-card paper text-center">
      <WalkScene walking />
      <div class="timer">{{ mmss(seconds) }}</div>
      <div v-if="plan" class="plan-tag">回家时顺手勾上「{{ plan.title }}」</div>
      <div v-if="live.gps" class="mind-muted">{{ gpsNote || `${km} 公里` }}</div>
      <textarea v-model="live.saw" class="mind-field mt-4 text-left" rows="2" maxlength="300" placeholder="路上看见了什么：一只猫、一棵开花的树…" @input="persist" />
      <div class="flex gap-2 mt-3">
        <button class="mind-btn soft" @click="fileInput?.click()"><span class="i-lucide-camera" />{{ live.photoKey ? '换一张' : '拍一张' }}</button>
        <button class="mind-btn flex-1" @click="finish">回家了</button>
      </div>
      <div v-if="live.photoKey" class="snap mt-3"><AssetImg :asset-key="live.photoKey" /></div>
      <input ref="fileInput" type="file" accept="image/*" capture="environment" class="hidden" @change="onFile" />
    </section>

    <section v-else-if="finished" class="mind-card paper text-center">
      <MindArt name="steps" :size="96" class="mx-auto" />
      <div class="text-[19px] font-800 mt-2">走了 {{ finished.minutes }} 分钟{{ finished.meters ? ` · ${(finished.meters / 1000).toFixed(2)} 公里` : '' }}</div>
      <div class="mind-muted mt-1">这周一共走了 {{ weekMinutes }} 分钟</div>
      <div v-if="finished.plan" class="plan-tag"><span class="i-lucide-circle-check" />愉快活动「{{ finished.plan }}」勾上了</div>
      <div class="flex gap-2 justify-center mt-4 flex-wrap">
        <ShareToHer tool="walk" :text="shareText" />
        <button class="mind-btn soft" @click="finished = null">好</button>
      </div>
    </section>

    <section v-else class="mind-card paper text-center">
      <WalkScene :walking="false" />
      <div class="text-[19px] font-800 mt-3">出门走一圈</div>
      <div v-if="plan" class="plan-tag">带着愉快活动「{{ plan.title }}」出门，回家时顺手勾上</div>
      <div class="mind-muted mt-1">这周走了 {{ weekWalks.length }} 次、{{ weekMinutes }} 分钟</div>
      <label class="flex items-center justify-center gap-2 mt-3 text-[14px] font-700 text-[var(--m-ink-2)]">
        <input v-model="useGps" type="checkbox" class="w-4.5 h-4.5" />用定位算走了多远
      </label>
      <button class="mind-btn block mt-4" @click="start"><span class="i-lucide-footprints" />出发</button>
    </section>

    <div class="mind-h">走过的</div>
    <div v-if="!recent.length" class="mind-empty">第一趟走完，会记在这里。</div>
    <section v-for="w in recent" :key="w.id" class="mind-card walk">
      <div v-if="w.photoKey" class="thumb"><AssetImg :asset-key="w.photoKey" /></div>
      <MindArt v-else name="steps" :size="48" />
      <div class="flex-1 min-w-0">
        <div class="font-800">{{ dayLabel(w.date, mind.today) }} · {{ w.minutes }} 分钟{{ w.meters ? ` · ${(w.meters / 1000).toFixed(2)} 公里` : '' }}</div>
        <div v-if="w.saw" class="mind-muted">{{ w.saw }}</div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.timer {
  margin-top: 10px;
  font-family: var(--font-num);
  font-size: 52px;
  font-weight: 800;
  letter-spacing: 0.04em;
}
.plan-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 8px;
  padding: 6px 14px;
  border-radius: 16px;
  background: #fbe7c4;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.5;
}
.snap {
  height: 160px;
  border-radius: 20px;
  overflow: hidden;
}
.walk {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
}
.walk + .walk {
  margin-top: 10px;
}
.thumb {
  width: 52px;
  height: 52px;
  border-radius: 16px;
  overflow: hidden;
  flex-shrink: 0;
}
</style>
