import type { BiliVideoInfo } from '@app/shared';
import { computed, ref, watch, type Ref } from 'vue';
import { useHubStore } from '@/stores/hub';
import type { VideoLink } from '@/utils/videoLink';

/**
 * 一起观影的分 P：B 站视频的标题、简介、有几 P、每 P 叫什么、多长、cid（连着新版 Hub 时请它查，/v1/video/info）。
 * 同一个视频换 P 不重新查。没连 Hub、Hub 是旧版、查失败时 info 是 null，note 写着为什么、怎么才能列出每一 P。
 */
export function useBiliParts(link: Ref<VideoLink | null>) {
  const hub = useHubStore();
  const info = ref<BiliVideoInfo | null>(null);
  const error = ref('');
  let infoFor = '';
  let loadingFor = '';
  void hub.ensureStatus();
  watch(
    () => [link.value?.platform === 'bilibili' ? (link.value.id ?? '') : '', hub.connected && hub.supportsVideoInfo] as const,
    async ([id, ok]) => {
      if (id !== infoFor) {
        infoFor = id;
        info.value = null;
        error.value = '';
      }
      if (!id || !ok || info.value || loadingFor === id) return;
      loadingFor = id;
      try {
        const v = await hub.videoInfo(id);
        if (infoFor === id) info.value = v;
      } catch (e) {
        if (infoFor === id) error.value = e instanceof Error ? e.message : String(e);
      } finally {
        if (loadingFor === id) loadingFor = '';
      }
    },
    { immediate: true },
  );
  const note = computed(() => {
    if (!hub.connected) return '不知道有几 P：连上云端 Hub 能列出每一 P';
    if (!hub.supportsVideoInfo) return '云端 Hub 是旧版，部署最新 main 的 Hub 能列出每一 P';
    return error.value ? `没查到有几 P：${error.value}` : '在查有几 P…';
  });
  return { info, note };
}
