import type { Character } from '@app/shared';
import { computed, onBeforeUnmount, onMounted, watch, type Ref } from 'vue';
import { useRouter } from 'vue-router';
import { enterFocus, installFocusBgm, leaveFocus } from '@/services/focusBgm';
import { focusMusicOf } from '@/services/focusMusic';
import type { MusicPlayer } from '@/services/musicPlayer';

/**
 * 聚焦首页的音乐（pages/FocusPage.vue）：现在是谁就用谁的播放器（services/focusMusic.ts）。
 * 放起来就是背景音乐，离开首页、切到别的 App 都接着放；什么时候自动放、让开、接着放见 services/focusBgm.ts。
 */
export function useFocusMusic(her: Ref<Character | null>) {
  installFocusBgm(useRouter());
  const player = computed<MusicPlayer | null>(() => (her.value ? focusMusicOf(her.value.id) : null));
  const playing = computed(() => !!player.value?.state.playing && !player.value.state.fading);

  onMounted(() => her.value && enterFocus(her.value));
  watch(
    () => her.value?.id,
    (id, old) => {
      if (id && id !== old && her.value) enterFocus(her.value);
    },
  );
  onBeforeUnmount(leaveFocus);

  return { player, playing };
}
