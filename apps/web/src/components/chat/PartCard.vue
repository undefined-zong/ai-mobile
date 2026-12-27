<script setup lang="ts">
import { characterPronoun, pokeHow, pokeLine, type Character, type MessagePart } from '@app/shared';
import AssetImg from '@/components/common/AssetImg.vue';
import GenImage from '@/components/figure/GenImage.vue';
import RichText from '@/components/common/RichText.vue';
import { usePartCard } from '@/composables/usePartCard';
import { clock } from '@/utils/time';
import VideoPicker from './VideoPicker.vue';

/** 消息里各种"卡片"的渲染（文字以外的 part） */
const props = defineProps<{ part: MessagePart; character: Character; mine: boolean }>();
const emit = defineEmits<{ (e: 'open-music', part: MessagePart): void; (e: 'answer-date', ok: boolean): void; (e: 'open-image'): void }>();

const {
  showTranscript, photoState, playing, MEAL, imageState, imageLabel, bars, previewPhoto, previewWork, previewMealPhoto, mealHow, datePicks, previewShots, playVoice, router, toys, ringing, answerCall, callBack, invite, answerInvite, picking, searching, searchError, hits, chooseVideo, watchWithoutLink, connectToys,
} = usePartCard(props);
</script>

<template>
  <!-- 语音 -->
  <div v-if="part.type === 'voice'" class="pcard voice" :class="{ mine }">
    <button class="flex items-center gap-2 w-full" :aria-label="playing ? '正在播放' : '播放语音'" @click="playVoice">
      <span :class="playing ? 'i-lucide-pause' : 'i-lucide-play'" class="text-[18px] text-accent-ink" />
      <span class="flex items-center gap-[2px] h-6 flex-1">
        <span v-for="(h, i) in bars" :key="i" class="bar" :class="{ live: playing }" :style="{ height: `${h}%`, animationDelay: `${i * 60}ms` }" />
      </span>
      <span class="num text-[12.5px] text-ink-2">{{ Math.round(part.durationMs / 1000) }}″</span>
    </button>
    <button class="text-[12px] text-ink-3 mt-1.5" @click="showTranscript = !showTranscript">
      {{ showTranscript ? '收起文字' : '转文字' }}
    </button>
    <p v-if="showTranscript" class="text-[13.5px] text-ink-2 mt-1">{{ part.transcript }}</p>
  </div>

  <!-- 照片：你拍的、相册里选的 -->
  <button v-else-if="part.type === 'image' && part.photo" class="pcard photo" :class="{ mine }" :data-photo-state="photoState" @click="emit('open-image')">
    <GenImage :part="part" :character="character" class="rounded-[12px]" />
    <div class="photo-note" :class="{ bad: photoState === 'failed' }">
      <span :class="{ looking: 'i-lucide-loader-circle spin-icon', seen: 'i-lucide-scan-eye', failed: 'i-lucide-eye-off', idle: 'i-lucide-scan-eye' }[photoState]" class="shrink-0" />
      <span class="truncate">{{ { looking: '识图在看这张照片…', seen: `识图：${part.seen}`, failed: part.seenError, idle: '还没识图 · 点开重试' }[photoState] }}</span>
    </div>
  </button>

  <!-- 图片 / 配图 -->
  <button v-else-if="part.type === 'image'" class="pcard image" :data-image-state="imageState" @click="emit('open-image')">
    <GenImage :part="part" :character="character" class="rounded-[14px]" />
    <div class="flex items-center gap-1.5 mt-2 text-[12.5px] text-ink-2">
      <span class="i-lucide-wand-sparkles text-accent-ink shrink-0" />
      <span class="truncate">{{ part.title || part.caption }}</span>
      <span class="ml-auto shrink-0 max-w-[48%] truncate" :class="part.error ? 'text-bad' : 'text-ink-3'">{{ imageLabel }}</span>
    </div>
  </button>

  <!-- 歌曲 -->
  <div v-else-if="part.type === 'music'" class="pcard music">
    <span class="disc" />
    <div class="flex-1 min-w-0">
      <div class="font-600 text-[14.5px] truncate">{{ part.title }}</div>
      <div class="text-[12.5px] text-ink-3 truncate">{{ part.artist }} · 网易云</div>
    </div>
    <button class="listen" @click="emit('open-music', part)">
      <span class="i-lucide-headphones" />一起听
    </button>
  </div>

  <!-- 拍一拍 -->
  <div v-else-if="part.type === 'poke'" class="poke">
    <span :class="pokeHow(part.how)?.icon ?? 'i-lucide-hand'" class="text-[13px]" />
    {{ pokeLine(part, '你', character.name) }}
  </div>

  <!-- 通话记录；她在聊天里打来的先响一会儿（能接），没接就是能回拨的未接来电 -->
  <div v-else-if="part.type === 'call-log'" class="pcard row-card">
    <span class="icon-wrap" :class="{ ringing }"><span :class="ringing ? 'i-lucide-phone-incoming' : part.video ? 'i-lucide-video' : 'i-lucide-phone'" /></span>
    <div class="flex-1">
      <div class="text-[14.5px]">
        <template v-if="ringing">{{ character.name }}打来电话…</template>
        <template v-else-if="part.missed">{{ mine ? '已取消' : part.answered ? '来电 · 已接起' : '未接来电' }}</template>
        <template v-else>{{ part.video ? '视频通话' : '语音通话' }} <span class="num">{{ clock(part.durationSec) }}</span></template>
      </div>
      <div v-if="part.scene" class="text-[12px] text-ink-3">{{ part.scene }}</div>
    </div>
    <button v-if="ringing" class="listen" @click="answerCall"><span class="i-lucide-phone" />接听</button>
    <button v-else-if="part.missed && !mine && !part.answered" class="listen" @click="callBack"><span class="i-lucide-phone-outgoing" />回拨</button>
  </div>

  <!-- 她发的邀请：学习 / 观影 / 游戏 / 哄睡 / 运动 / 平行时空 -->
  <div v-else-if="part.type === 'invite' && invite" class="pcard" :style="{ '--tone': invite.tone }">
    <div class="flex items-center gap-2">
      <span class="icon-wrap" style="color: var(--tone)"><span :class="invite.icon" /></span>
      <div class="flex-1 min-w-0">
        <div class="text-[12.5px] text-ink-3">{{ invite.head }}</div>
        <div class="font-600 text-[14.5px] truncate">{{ invite.title }}</div>
        <div class="text-[12px] text-ink-3 truncate">{{ invite.sub }}</div>
      </div>
    </div>
    <div v-if="!part.answer && !mine" class="flex gap-2 mt-2.5">
      <button class="flex-1 h-9 rounded-full bg-accent text-[var(--on-accent)] text-[13.5px] font-600 press" @click="answerInvite(true)">{{ invite.yes }}</button>
      <button class="flex-1 h-9 rounded-full bg-panel text-[13.5px] press" @click="answerInvite(false)">下次吧</button>
    </div>
    <button v-else-if="part.answer === 'yes'" class="text-[12.5px] text-ink-3 mt-2 press" @click="answerInvite(true)">已答应 · 点这里再去</button>
    <div v-else-if="part.answer === 'no'" class="text-[12.5px] text-ink-3 mt-2">这次没去</div>
    <VideoPicker v-if="part.kind === 'watch'" v-model:show="picking" :title="part.title" :searching="searching" :error="searchError" :hits="hits" @choose="chooseVideo" @without-link="watchWithoutLink" />
  </div>

  <!-- 她在聊天里写的玩具指令：连着时读到那里已经自动执行 -->
  <div v-else-if="part.type === 'toy'" class="pcard" style="--tone: #ff7a93">
    <div class="flex items-center gap-2">
      <span class="icon-wrap" style="color: var(--tone)"><span class="i-lucide-heart-pulse" /></span>
      <div class="flex-1 min-w-0">
        <div class="text-[14.5px]">{{ part.text }}</div>
        <div class="text-[12px] text-ink-3">{{ toys.ready ? `连着玩具 · ${characterPronoun(character)}的指令读到这里时执行` : toys.live ? '模拟模式 · 没有真的玩具' : '玩具没连上，没有执行' }}</div>
      </div>
    </div>
    <div class="flex gap-2 mt-2.5">
      <template v-if="toys.live">
        <button class="flex-1 h-8 rounded-full bg-accent text-[var(--on-accent)] text-[13px] font-600 press" @click="toys.apply(part.command, 'you')">再来一次</button>
        <button class="flex-1 h-8 rounded-full bg-panel text-[13px] press" @click="toys.stopAll()">停下</button>
      </template>
      <template v-else>
        <button class="flex-1 h-8 rounded-full bg-accent text-[var(--on-accent)] text-[13px] font-600 press" :disabled="toys.status === 'connecting'" @click="connectToys">{{ toys.status === 'connecting' ? '连接中…' : '连接玩具' }}</button>
        <button class="flex-1 h-8 rounded-full bg-panel text-[13px] press" @click="router.push('/scene/heart')">去心跳设置</button>
      </template>
    </div>
  </div>

  <!-- 运动 -->
  <div v-else-if="part.type === 'workout'" class="pcard activity" style="--tone: #7fd1b1">
    <div class="flex items-center gap-2 text-[12.5px] text-ink-2">
      <span :class="part.mode === 'plan' ? 'i-lucide-dumbbell' : 'i-lucide-footprints'" style="color: var(--tone)" />
      <span class="truncate">{{ part.mode === 'plan' && part.plan ? `健身 · ${part.plan.title}` : `运动记录 · ${part.sport}` }}</span>
      <span v-if="part.source === 'watch'" class="ml-auto shrink-0 inline-flex items-center gap-1 text-[11.5px] text-ink-3" :title="part.watch?.note"><span class="i-lucide-watch" />{{ part.watch?.device || '手表' }}</span>
    </div>
    <div class="grid grid-cols-3 gap-2 mt-2">
      <div><div class="big num">{{ clock(part.durationSec) }}</div><div class="label">用时</div></div>
      <div v-if="part.plan"><div class="big num">{{ part.plan.done }}/{{ part.plan.total }}</div><div class="label">动作</div></div>
      <div v-if="part.distanceKm != null"><div class="big num">{{ part.distanceKm }}</div><div class="label">公里</div></div>
      <div v-if="part.pace && part.distanceKm"><div class="big num">{{ part.pace }}</div><div class="label">配速</div></div>
      <div v-if="part.kcal"><div class="big num">{{ part.kcal }}</div><div class="label">千卡</div></div>
      <div v-if="part.heartRate?.avg"><div class="big num">{{ part.heartRate.avg }}</div><div class="label">平均心率{{ part.heartRate.max ? ` · 最高 ${part.heartRate.max}` : '' }}</div></div>
      <div v-if="part.steps"><div class="big num">{{ part.steps.toLocaleString('zh-CN') }}</div><div class="label">步</div></div>
    </div>
  </div>

  <!-- 家务（共同的家） -->
  <div v-else-if="part.type === 'chore'" class="pcard row-card" style="--tone: #f2c38b">
    <span class="icon-wrap" style="color: var(--tone)"><span :class="part.status === 'done' ? 'i-lucide-circle-check' : 'i-lucide-hourglass'" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px] truncate">{{ part.status === 'done' ? `做完了：${part.name}` : `晚点再做：${part.name}` }}</div>
      <div class="text-[12px] text-ink-3 truncate">
        共同的家<template v-if="part.minutes"> · 做了 {{ part.minutes }} 分钟</template><template v-if="part.later"> · {{ part.status === 'done' ? `之前拖了 ${part.later} 次` : `拖了 ${part.later} 次` }}</template>
      </div>
    </div>
  </div>

  <!-- 一起吃饭：一顿饭（照片、怎么吃的、这次画的她） -->
  <div v-else-if="part.type === 'meal'" class="pcard meal">
    <button v-if="part.photo" type="button" class="meal-photo has-photo" aria-label="看大图：这顿饭" @click="previewMealPhoto">
      <AssetImg :asset-key="part.photo" :alt="part.food" />
    </button>
    <div v-else class="meal-photo"><span class="i-lucide-soup text-[34px]" /></div>
    <div class="p-3">
      <div class="text-[12.5px] text-ink-3">{{ MEAL[part.meal] ?? '一顿饭' }}<template v-if="mealHow"> · {{ mealHow }}</template></div>
      <div class="font-600 text-[14.5px]">{{ part.food }}</div>
      <div v-if="part.herMeal || part.cheers" class="text-[12px] text-ink-3 mt-0.5">
        <template v-if="part.herMeal">{{ character.pronoun }}吃的{{ part.herMeal }}</template><template v-if="part.herMeal && part.cheers"> · </template><template v-if="part.cheers">碰了 {{ part.cheers }} 次杯</template>
      </div>
      <div v-if="part.images?.length" class="shots">
        <button v-for="(img, i) in part.images" :key="i" type="button" class="shot" :aria-label="`看大图：${img.title}`" @click="previewShots(i)">
          <AssetImg :asset-key="img.assetKey" :url="img.url" :alt="img.title" />
        </button>
      </div>
    </div>
  </div>

  <!-- 学习 -->
  <div v-else-if="part.type === 'read'" class="pcard row-card" style="--tone: #d9a77a">
    <span class="icon-wrap" style="color: var(--tone)"><span class="i-lucide-book-open-text" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px] truncate">一起读《{{ part.title }}》</div>
      <div class="text-[12px] text-ink-3 truncate">{{ part.chapter }} · 全书 {{ part.progress }}%<template v-if="part.notes"> · {{ part.notes }} 条批注</template></div>
      <div v-if="part.quote" class="text-[12.5px] text-ink-2 mt-0.5">「<RichText :text="part.quote" />」</div>
    </div>
  </div>
  <div v-else-if="part.type === 'game' && part.game === 'brawl'" class="pcard row-card" style="--tone: #d9a75d">
    <span class="icon-wrap" style="color: var(--tone)"><span class="i-lucide-swords" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px]">大乱斗 · {{ part.result.winner === 'draw' ? '平局' : `${part.result.winner === 'you' ? part.result.you : part.result.opponent}获胜` }}</div>
      <div class="text-[12px] text-ink-3">{{ part.result.you }} vs {{ part.result.opponent }} · {{ part.result.seconds }} 秒</div>
      <div class="text-[12.5px] text-ink-2 mt-0.5">造成 {{ part.result.damage }} 伤害 · 最高 {{ part.result.combo }} 连击</div>
    </div>
  </div>
  <div v-else-if="part.type === 'game' && part.game === 'truthdare'" class="pcard row-card" style="--tone: #b9a3e6">
    <span class="icon-wrap" style="color: var(--tone)"><span class="i-lucide-bottle-wine" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px] truncate">真心话大冒险<template v-if="part.level"> · {{ part.level }}</template></div>
      <div class="text-[12px] text-ink-3">玩了 {{ part.rounds }} 轮</div>
      <div class="text-[12.5px] text-ink-2 mt-0.5">
        你：真心话 {{ part.you.truth }} · 大冒险 {{ part.you.dare }}<template v-if="part.you.skipped"> · 认罚 {{ part.you.skipped }}</template>
      </div>
      <div class="text-[12.5px] text-ink-2">
        {{ character.pronoun }}：真心话 {{ part.her.truth }} · 大冒险 {{ part.her.dare }}<template v-if="part.her.skipped"> · 认罚 {{ part.her.skipped }}</template>
      </div>
    </div>
  </div>
  <div v-else-if="part.type === 'game' && part.game === 'decor'" class="pcard row-card" style="--tone: #e7b46a">
    <span class="icon-wrap" style="color: var(--tone)"><span class="i-lucide-sofa" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px] truncate">装修小屋 · {{ part.room }}</div>
      <div class="text-[12px] text-ink-3">
        现在摆了 {{ part.items }} 件<template v-if="part.added"> · 这次添了 {{ part.added }} 件</template><template v-if="part.herAdded"> · {{ character.pronoun }}放了 {{ part.herAdded }} 件</template>
      </div>
      <div v-if="part.photo" class="shots">
        <button type="button" class="shot wide" :aria-label="`看大图：${part.room}`" @click="previewPhoto">
          <AssetImg :asset-key="part.photo" :alt="part.room" />
        </button>
      </div>
    </div>
  </div>
  <div v-else-if="part.type === 'game' && part.game === 'workshop'" class="pcard row-card" style="--tone: #7fc8a9">
    <span class="icon-wrap" style="color: var(--tone)"><span :class="part.kind === 'image' ? 'i-lucide-palette' : 'i-lucide-feather'" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px] truncate">创意工坊 · {{ part.kind === 'image' ? `「${part.title}」` : `《${part.title}》` }}</div>
      <div class="text-[12px] text-ink-3 truncate">
        {{ part.kind === 'image' ? `给${character.pronoun}看了一张画` : (part.chapter ?? '小说') }}<template v-if="part.verdict"> · 想听{{ part.verdict === 'cheer' ? '夸' : '吐槽' }}</template>
      </div>
      <div v-if="part.excerpt" class="text-[12.5px] text-ink-2 mt-1 line-clamp-2">{{ part.excerpt }}…</div>
      <div v-if="part.photo" class="shots">
        <button type="button" class="shot" :aria-label="`看大图：${part.title}`" @click="previewWork">
          <AssetImg :asset-key="part.photo" :alt="part.title" />
        </button>
      </div>
    </div>
  </div>
  <div v-else-if="part.type === 'game' && part.game === 'flight'" class="pcard row-card" style="--tone: #b9a3e6">
    <span class="icon-wrap" style="color: var(--tone)"><span class="i-lucide-dice-5" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px] truncate">飞行棋 · {{ part.board }}</div>
      <div class="text-[12px] text-ink-3">
        掷了 {{ part.turns }} 次骰子<template v-if="part.winner"> · {{ part.winner === 'you' ? '你' : character.pronoun }}先到终点</template>
      </div>
      <div class="text-[12.5px] text-ink-2 mt-0.5">你走到第 {{ part.you }} 格 · {{ character.pronoun }}走到第 {{ part.her }} 格（共 {{ part.size }} 格）</div>
    </div>
  </div>
  <div v-else-if="part.type === 'game'" class="pcard row-card" style="--tone: #b9a3e6">
    <span class="icon-wrap" style="color: var(--tone)"><span class="i-lucide-puzzle" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px] truncate">海龟汤 · 《{{ part.title }}》</div>
      <div class="text-[12px] text-ink-3">
        {{ { solved: '猜出来了', partial: '猜对了一半', 'gave-up': '认输了' }[part.result] }} · 问了 {{ part.questions }} 个问题<template v-if="part.hints"> · 提示 {{ part.hints }} 次</template>
      </div>
      <div v-if="part.truth" class="text-[12.5px] text-ink-2 mt-0.5">汤底：{{ part.truth }}</div>
    </div>
  </div>
  <div v-else-if="part.type === 'watch'" class="pcard row-card" style="--tone: #e07a7a">
    <span class="icon-wrap" style="color: var(--tone)"><span class="i-lucide-ticket" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px] truncate">票根 · 《{{ part.title }}》</div>
      <div class="text-[12px] text-ink-3">
        一起看了 {{ part.minutes }} 分钟<template v-if="part.yourScore"> · 你 {{ part.yourScore }}/5</template><template v-if="part.herScore"> · {{ character.pronoun }} {{ part.herScore }}/5</template>
      </div>
      <div v-for="(h, i) in part.highlights ?? []" :key="i" class="text-[12.5px] text-ink-2 mt-0.5 truncate">「{{ h }}」</div>
      <a v-if="part.link" :href="part.link" target="_blank" rel="noopener noreferrer" class="block text-[12px] text-accent-ink mt-1 truncate">{{ part.link }}</a>
    </div>
  </div>
  <div v-else-if="part.type === 'study'" class="pcard row-card" style="--tone: #8fb3f0">
    <span class="icon-wrap" style="color: var(--tone)"><span class="i-lucide-book-open" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px]">
        陪伴学习 · <template v-if="!part.timer || part.timer === 'pomodoro'">{{ part.pomodoros }} 个番茄</template><template v-else>{{ part.timer === 'countdown' ? '倒计时' : '正计时' }}</template><template v-if="part.together === false"> · 各自专注</template>
      </div>
      <div class="text-[12px] text-ink-3">
        专注 {{ part.minutes }} 分钟<template v-if="part.tasks?.length"> · 完成 {{ part.tasks.filter((t) => t.done).length }} / {{ part.tasks.length }} 个任务</template><template v-if="part.promise"> · 约定{{ part.promise.kept ? '做到了' : '没做到' }}</template>
      </div>
      <div v-if="part.diary" class="text-[12.5px] text-ink-2 mt-1">{{ part.diary }}</div>
      <div v-if="part.images?.length" class="shots">
        <button v-for="(img, i) in part.images" :key="i" type="button" class="shot" :aria-label="`看大图：${img.title}`" @click="previewShots(i)">
          <AssetImg :asset-key="img.assetKey" :url="img.url" :alt="img.title" />
        </button>
      </div>
    </div>
  </div>

  <!-- 约会回忆 -->
  <div v-else-if="part.type === 'date' && part.status === 'memory'" class="pcard row-card date-memory" style="--tone: #ff9fa8">
    <span class="icon-wrap self-start" style="color: var(--tone)"><span class="i-lucide-heart-handshake" /></span>
    <div class="flex-1 min-w-0">
      <div class="text-[14.5px] truncate">约会回忆 · {{ part.place }}</div>
      <div class="text-[12px] text-ink-3">
        {{ part.when }}<template v-if="part.turns"> · 走了 {{ part.turns }} 段</template><template v-if="part.minutes"> · {{ part.minutes }} 分钟</template>
      </div>
      <div v-if="datePicks" class="text-[12px] text-ink-2 mt-0.5">{{ datePicks }}</div>
      <div v-if="part.farewell" class="text-[12.5px] text-ink-2 mt-1">「{{ part.farewell }}」</div>
      <div v-if="part.images?.length" class="shots">
        <button v-for="(img, i) in part.images" :key="i" type="button" class="shot" :aria-label="`看大图：${img.title}`" @click="previewShots(i)">
          <AssetImg :asset-key="img.assetKey" :url="img.url" :alt="img.title" />
        </button>
      </div>
    </div>
  </div>

  <!-- 约会邀请 -->
  <div v-else-if="part.type === 'date'" class="pcard date">
    <div class="flex items-center gap-2">
      <span class="icon-wrap" style="color: #ff9fa8"><span class="i-lucide-heart-handshake" /></span>
      <div class="flex-1 min-w-0">
        <div class="text-[12.5px] text-ink-3">约会邀请</div>
        <div class="font-600 text-[14.5px] truncate">{{ part.when }} · {{ part.place }}</div>
      </div>
    </div>
    <div v-if="part.status === 'invite' && !mine" class="flex gap-2 mt-2.5">
      <button class="flex-1 h-9 rounded-full bg-accent text-[var(--on-accent)] text-[13.5px] font-600 press" @click="emit('answer-date', true)">答应{{ characterPronoun(character) }}</button>
      <button class="flex-1 h-9 rounded-full bg-panel text-[13.5px] press" @click="emit('answer-date', false)">再想想</button>
    </div>
    <div v-else class="text-[12.5px] text-ink-3 mt-2">{{ part.status === 'accepted' ? `已答应 · 到时候${characterPronoun(character)}会提醒你` : part.status === 'memory' ? '已存进回忆' : '' }}</div>
  </div>

  <!-- 场景分段：和她一起去了某个地点 / 离开 -->
  <div v-else-if="part.type === 'scene'" class="scene-mark" :class="part.event">
    <span class="line" />
    <span class="label">
      <span :class="part.event === 'enter' ? 'i-lucide-map-pin' : 'i-lucide-footprints'" />
      {{ part.title }}<template v-if="part.summary"> · {{ part.summary }}</template>
    </span>
    <span class="line" />
  </div>

  <div v-else-if="part.type === 'gift'" class="pcard row-card">
    <span class="icon-wrap"><span class="i-lucide-gift" /></span>
    <div class="text-[14.5px]">送出礼物：{{ part.name }}</div>
  </div>
</template>

<style scoped>
.pcard {
  display: block;
  width: 100%;
  max-width: 260px;
  padding: 10px 12px;
  border-radius: 16px;
  background: var(--bubble-ai);
  border: 1px solid var(--border);
  color: var(--ink);
  text-align: left;
}
/* 真实风格（参考微信，<html>.real-style）：卡片小圆角、不描边；你发的语音、照片是绿底 */
.real-style .pcard {
  border-radius: 6px;
  border-color: transparent;
}
.real-style .voice.mine,
.real-style .photo.mine {
  background: var(--bubble-me);
  border-color: transparent;
  color: var(--on-bubble-me);
}
.voice {
  min-width: 170px;
}
.voice.mine {
  background: var(--accent-soft);
  border-color: var(--accent-line);
}
.bar {
  width: 3px;
  border-radius: 2px;
  background: var(--accent-ink);
  opacity: 0.55;
}
.bar.live {
  animation: typing 0.9s infinite;
  opacity: 1;
}
.image {
  padding: 6px 6px 8px;
  width: 210px;
}
.photo {
  padding: 4px 4px 6px;
  width: 190px;
}
.photo.mine {
  background: var(--accent-soft);
  border-color: var(--accent-line);
}
.photo-note {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 5px 4px 0;
  font-size: 11.5px;
  color: var(--ink-3);
}
.photo-note.bad {
  color: var(--warn);
}
.spin-icon {
  animation: spin 1s linear infinite;
}
.music {
  display: flex;
  align-items: center;
  gap: 10px;
}
.disc {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  flex-shrink: 0;
  background:
    radial-gradient(circle, var(--bubble-ai) 0 4px, transparent 5px),
    repeating-radial-gradient(circle, #2a2233 0 2px, #1a1522 2px 4px);
  box-shadow: 0 0 0 3px var(--accent-soft);
}
.listen {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 10px;
  border-radius: 99px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 12.5px;
  font-weight: 600;
  flex-shrink: 0;
}
.poke {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-3);
  font-size: 12px;
}
.row-card {
  display: flex;
  align-items: center;
  gap: 10px;
}
.icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: var(--panel);
  color: var(--accent-ink);
  font-size: 18px;
  flex-shrink: 0;
}
.activity .big {
  font-size: 19px;
  font-weight: 700;
  line-height: 1.1;
}
.activity .label {
  font-size: 11px;
  color: var(--ink-3);
}
.meal {
  padding: 0;
  overflow: hidden;
  width: 200px;
}
.scene-mark {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  max-width: 340px;
  margin: 8px 0 2px;
  color: var(--accent-ink);
  font-size: 12px;
}
.scene-mark.leave {
  color: var(--ink-3);
}
.scene-mark .line {
  flex: 1;
  height: 1px;
  background: currentColor;
  opacity: 0.35;
}
.scene-mark .label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 78%;
  padding: 3px 10px;
  border-radius: 99px;
  background: var(--panel);
  text-align: center;
}
.meal-photo {
  height: 110px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, #e8a86c, #b8603f);
}
.meal-photo.has-photo {
  position: relative;
  width: 100%;
  height: 140px;
  padding: 0;
  overflow: hidden;
  cursor: zoom-in;
}
.shots {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  overflow-x: auto;
}
.shot {
  flex-shrink: 0;
  width: 54px;
  height: 72px;
  border-radius: 10px;
  overflow: hidden;
  background: var(--panel);
}
.shot.wide {
  width: 160px;
  height: 120px;
}
/* 她打来的电话还在响 */
.icon-wrap.ringing {
  color: #fff;
  background: #4cc38a;
  animation: ring 1.1s ease-in-out infinite;
}
@keyframes ring {
  0%, 100% { transform: rotate(0); }
  20%, 60% { transform: rotate(-12deg); }
  40%, 80% { transform: rotate(12deg); }
}
</style>
