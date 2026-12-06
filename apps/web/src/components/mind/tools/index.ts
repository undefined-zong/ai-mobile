import type { MindToolId } from '@app/shared';
import type { Component } from 'vue';
import AboutMe from './AboutMe.vue';
import AnxietyJourney from './AnxietyJourney.vue';
import AnxietyLog from './AnxietyLog.vue';
import BrainDump from './BrainDump.vue';
import Breath from './Breath.vue';
import CareHabits from './CareHabits.vue';
import Dandelion from './Dandelion.vue';
import DearMe from './DearMe.vue';
import DepressionLog from './DepressionLog.vue';
import Detective from './Detective.vue';
import Diary from './Diary.vue';
import Focus from './Focus.vue';
import Gratitude from './Gratitude.vue';
import Ground54321 from './Ground54321.vue';
import Meditate from './Meditate.vue';
import Pleasant from './Pleasant.vue';
import SafeCorner from './SafeCorner.vue';
import SmartGoal from './SmartGoal.vue';
import Taichi from './Taichi.vue';
import Treasure from './Treasure.vue';
import Walk from './Walk.vue';
import WorryBox from './WorryBox.vue';

/** 心理里每个工具对应的页面组件；新加工具时这里要补，类型会提醒 */
export const MIND_TOOL_COMPONENTS: Record<MindToolId, Component> = {
  'depression-log': DepressionLog,
  pleasant: Pleasant,
  treasure: Treasure,
  'care-habits': CareHabits,
  walk: Walk,
  gratitude: Gratitude,
  detective: Detective,
  diary: Diary,
  breath: Breath,
  taichi: Taichi,
  'brain-dump': BrainDump,
  meditate: Meditate,
  'worry-box': WorryBox,
  'anxiety-journey': AnxietyJourney,
  ground54321: Ground54321,
  'anxiety-log': AnxietyLog,
  'safe-corner': SafeCorner,
  'about-me': AboutMe,
  focus: Focus,
  dandelion: Dandelion,
  'dear-me': DearMe,
  'smart-goal': SmartGoal,
};
