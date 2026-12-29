import pronounUpgrades from '@/migrations/presetPronouns.json';
import assistantMergeUpgrades from '@/migrations/presetAssistantMerge.json';
import tagFormatUpgrades from '@/migrations/presetTagFormats.json';
import {
  addLoreEntry as appendLoreEntry,
  appContextBeforeHistory,
  isRoleplayCategory,
  categoryMarkers,
  copyBlocks,
  copyLoreEntries,
  copyRegex,
  isCommunityPreset,
  isMomentsPreset,
  markerBlock,
  markerChoices as categoryMarkerChoices,
  markerInsertIndex,
  markerName,
  loreSceneOf,
  moveLoreEntries,
  parseLorebook,
  parsePresetFile,
  pickLorebooks,
  repairFlatLoreEntries,
  presetUse,
  PRESET_CATEGORIES,
  PRESET_CATEGORY_ORDER,
  PRESET_FILE_FORMAT,
  PRESET_USES,
  toPresetFile,
  toWorldInfoFile,
  type CopyBlocksResult,
  type Character,
  type LoreCharacter,
  type LoreEntry,
  type LoreSceneId,
  type Lorebook,
  type Preset,
  type PresetCategory,
  type PresetFile,
  type PresetUse,
  type PresetUseId,
  type PromptBlock,
  type RegexScript,
} from '@app/shared';
import { defineStore } from 'pinia';
import { reactive, ref, toRaw } from 'vue';
import { autoSave, getAll, getOne, write } from '@/db/idb';
import { applyList, replaceInPlace } from '@/services/sync/apply';
import { lorebooks as demoLorebooks } from '@/mock/library';
import { uid } from '@/utils/id';
import { addImageBlocks, moveCharNegativeIntoSprite, moveImageIntoPreset, needsImageBlocks } from './imagePresetMigration';

/**
 * App 自带的预设：src/presets/ 里的预设文件（App 自己的格式）。往这个文件夹里加一个 .json 就多一个自带预设。
 * 第一次打开时像导入一样放进预设库，之后和你导入的一样：能改、能删、能复制、能导出；删掉的不会再放回来。
 */
const FILES = import.meta.glob<unknown>('../presets/*.json', { eager: true, import: 'default' });

interface Seed {
  file: string;
  preset: Preset;
  defaultFor: PresetUseId[];
}

function readSeeds(): Seed[] {
  const out: Seed[] = [];
  for (const [path, json] of Object.entries(FILES)) {
    const file = path.split('/').pop() ?? path;
    try {
      const { warnings: _w, defaultFor, id, ...data } = parsePresetFile(json, file);
      const now = Date.now();
      out.push({ file, defaultFor, preset: { ...data, id: id ?? `preset-${file.replace(/\.json$/i, '')}`, createdAt: now, updatedAt: now, seedFile: file } });
    } catch (e) {
      console.error(`预设文件 ${file} 读不出来：`, e);
    }
  }
  // 先对话、再功能……（按分类的顺序）同一类按文件名
  return out.sort((a, b) => PRESET_CATEGORY_ORDER.indexOf(a.preset.category) - PRESET_CATEGORY_ORDER.indexOf(b.preset.category) || a.file.localeCompare(b.file));
}

const SEEDS = readSeeds();

/**
 * 新建预设用的模板：src/presets/templates/ 里的预设文件（格式同自带预设，但不放进预设库）。往这个文件夹里加一个 .json 就多一个模板；
 * 模板的分类决定新建哪一类时能选它（角色扮演类的模板对话、功能、主动消息都能用）。
 */
const TEMPLATE_FILES = import.meta.glob<unknown>('../presets/templates/*.json', { eager: true, import: 'default' });
const TEMPLATES = Object.entries(TEMPLATE_FILES).flatMap(([path, json]) => {
  const file = path.split('/').pop() ?? path;
  try {
    const { warnings: _w, defaultFor: _d, id: _id, ...preset } = parsePresetFile(json, file);
    return [{ file, preset }];
  } catch (e) {
    console.error(`预设模板 ${file} 读不出来：`, e);
    return [];
  }
});

/**
 * App 自带的世界书：src/lorebooks/ 里的 SillyTavern 世界书文件（例如"聊天 · 主动卡片"）。
 * 和自带预设一样第一次打开时放进世界书库，之后能改、能删；删掉的不会再放回来。在编辑页选好用在哪（角色、场景、全局）才生效
 */
const BOOK_FILES = import.meta.glob<unknown>('../lorebooks/*.json', { eager: true, import: 'default' });
const BOOK_SEEDS: { file: string; book: Lorebook }[] = Object.entries(BOOK_FILES).flatMap(([path, json]) => {
  const file = path.split('/').pop() ?? path;
  try {
    const now = Date.now();
    return [{ file, book: { ...parseLorebook(json, file), id: `lb-${file.replace(/\.json$/i, '')}`, createdAt: now, updatedAt: now } }];
  } catch (e) {
    console.error(`世界书文件 ${file} 读不出来：`, e);
    return [];
  }
});

/** 自带预设文件里某一块的内容（预设里没有这一块时用文件里的，例如导入的 SillyTavern 预设没有"识图看照片"） */
export function seedBlockContent(identifier: string): string | undefined {
  for (const s of SEEDS) {
    const b = s.preset.blocks.find((x) => x.identifier === identifier);
    if (b?.content.trim()) return b.content.trim();
  }
  return undefined;
}
/** 演示世界书放进来过没有，和自带世界书文件记在同一张单子里（settings 表的 seededLorebookFiles） */
const demoKey = (id: string) => `demo:${id}`;
const DEMO_BOOK_IDS = new Set(demoLorebooks.map((b) => b.id));
/** App 自带的那本世界书、那个预设现在的原文（多设备第一次同步时看你改了哪些）；不是自带的为 undefined */
export function seedRecord(store: string, id: string): Lorebook | Preset | undefined {
  if (store === 'presets') return SEEDS.find((s) => s.preset.id === id)?.preset;
  if (store === 'lorebooks') return BOOK_SEEDS.find((s) => s.book.id === id)?.book ?? demoLorebooks.find((b) => b.id === id);
  return undefined;
}

/**
 * 自带的世界书文件改过以后，本机放进库里的那份怎么跟上（同预设的 replaced / added）：
 * 条目还是旧的默认内容（你没改过）就换成文件里现在的；新加的条目补进去，已有条目的内容和开关保留。
 * 每一条只做一次（settings 表的 lorebookUpgrades），之后你删掉的条目不会再放回来。
 */
const BOOK_UPGRADES: { id: string; file: string; replaced: Record<string, string[]>; added?: string[]; description?: string; /** 条目备注（uid → 旧的默认备注）：还是旧的就换成文件里的 */ commented?: Record<string, string> }[] = [
  {
    id: 'chat-modules:remove-lore-gates',
    file: 'chat-modules.json',
    description: "她在聊天里主动发卡片：一起听歌、打电话（没接可以回拨）、约学习、约看片、约某一个游戏、哄睡、一起运动、平行时空、玩具指令。绑到角色卡上（我的 → 角色卡 → 世界书），每一条的开关就是那个功能的开关；玩具指令默认关着。",
    replaced: { '0': ["你可以像真人一样主动发起一些事：分享歌、打电话、约{{user}}一起学习、看片、玩游戏、运动，陪{{user}}入睡，或者一起看看平行时空里的安排。做法是在你那句话后面夹带一个隐藏标签，程序会把它变成卡片，{{user}}点一下就能和你一起做。\n- 只在聊到相关的事、气氛合适时用；一次回复最多发一张卡，不要每条都发，也不要连着几条都约。\n- 先用你自己的话自然地说出来（例如\"要不要一起听这首？\"），标签跟在这句话后面。\n- 只能用下面几条里写到的标签；没写到的就是现在不能用。\n- {{user}}说下次、没空时别追着约，换个话题。"] },
  },
  {
    // 去掉凭空加的限制：玩具指令只在"明确愿意"时用、说停就停
    id: 'restrictions:chat-modules-toys',
    file: 'chat-modules.json',
    replaced: { '12': ["只在你们亲密、{{user}}明确愿意的时候用。{{user}}连着成人玩具时，在发生的那句话后面写控制指令，{{user}}读到那里时玩具就会照做：\n<device>\"VIBRATE\": 40</device>  震动 40%\n<device>\"VIBRATE\": {\"pattern\": [20, 60, 90], \"interval\": [800, 600, 400]}</device>  一档档变速（强度和每档多少毫秒）\n<device>\"OSCILLATE\": 50</device>、<device>\"ROTATE\": 50</device>  摆动、旋转，写法同震动\n<device>\"LINEAR\": {\"start_position\": 10, \"end_position\": 90, \"duration\": 800}</device>  伸缩：在两个位置之间来回，每下多少毫秒\n<device>\"STOP\": true</device>  全部停下\n- 强度 0–100，从轻的开始，跟着{{user}}的反应慢慢加；一次回复写 1–3 条就够。\n- {{user}}说停、不舒服、慢一点时，马上写 <device>\"STOP\": true</device> 并温柔地停下来。\n- 强度上限和多久没指令自动停由{{user}}在\"心跳\"里设置，程序会限制住。"] },
  },
  {
    id: 'chat-modules:sleep-exercise-parallel',
    file: 'chat-modules.json',
    replaced: { '0': ["你可以像真人一样主动发起一些事：分享歌、打电话、约{{user}}一起学习、看片、玩游戏。做法是在你那句话后面夹带一个隐藏标签，程序会把它变成卡片，{{user}}点一下就能和你一起做。\n- 只在聊到相关的事、气氛合适时用；一次回复最多发一张卡，不要每条都发，也不要连着几条都约。\n- 先用你自己的话自然地说出来（例如\"要不要一起听这首？\"），标签跟在这句话后面。\n- 只能用下面几条里写到的标签；没写到的就是现在不能用。\n- {{user}}说下次、没空时别追着约，换个话题。"] },
    added: ['13', '14', '15'],
    description: "她在聊天里主动发卡片：一起听歌、打电话（没接可以回拨）、约学习、约看片、约某一个游戏、玩具指令。绑到角色卡上（我的 → 角色卡 → 世界书），每一条的开关就是那个功能的开关；玩具指令默认关着。",
  },  {
    // 她在聊天里能约你一起休息：[rest:午睡]（午睡、散步、泡澡、静坐、听音乐）
    id: 'chat-modules:rest',
    file: 'chat-modules.json',
    replaced: { '0': ["你可以像真人一样主动发起一些事：分享歌、打电话、约{{user}}一起学习、看片、玩游戏、运动，陪{{user}}入睡，或者一起看看平行时空里的安排。做法是在你那句话后面夹带一个隐藏标签，程序会把它变成卡片，{{user}}点一下就能和你一起做。\n- 只在聊到相关的事、气氛合适时用；一次回复最多发一张卡，不要每条都发，也不要连着几条都约。\n- 先用你自己的话自然地说出来（例如\"要不要一起听这首？\"），标签跟在这句话后面。\n- 按下面各块的格式写标签；所有主动卡片模块和游戏都可用。\n- {{user}}说下次、没空时别追着约，换个话题。"] },
    added: ['16'],
    description: "聊天主动卡片的写法参考：一起听歌、打电话、约学习、约看片、约游戏、哄睡、一起运动、平行时空、玩具指令。全部模块和游戏默认可用；世界书条目开关只控制提示词是否发送。",
  },
  {
    // 她在聊天里能叫你去共同的家做家务：[home:洗衣服]（以前没有这张卡，她只好拿 [study] 凑）
    id: 'chat-modules:home',
    file: 'chat-modules.json',
    replaced: { '0': ["你可以像真人一样主动发起一些事：分享歌、打电话、约{{user}}一起学习、看片、玩游戏、运动，陪{{user}}入睡、一起歇会儿，或者一起看看平行时空里的安排。做法是在你那句话后面夹带一个隐藏标签，程序会把它变成卡片，{{user}}点一下就能和你一起做。\n- 只在聊到相关的事、气氛合适时用；一次回复最多发一张卡，不要每条都发，也不要连着几条都约。\n- 先用你自己的话自然地说出来（例如\"要不要一起听这首？\"），标签跟在这句话后面。\n- 按下面各块的格式写标签；所有主动卡片模块和游戏都可用。\n- {{user}}说下次、没空时别追着约，换个话题。"] },
    added: ['17'],
    description: "聊天主动卡片的写法参考：一起听歌、打电话、约学习、约看片、约游戏、哄睡、一起运动、一起休息、平行时空、玩具指令。全部模块和游戏默认可用；世界书条目开关只控制提示词是否发送。",
  },
  {
    // 她在聊天里能邀你去心跳：[heart]（只属于你们两个人的时间）
    id: 'chat-modules:heart',
    file: 'chat-modules.json',
    replaced: { '0': ["你可以像真人一样主动发起一些事：分享歌、打电话、约{{user}}一起学习、看片、玩游戏、运动，陪{{user}}入睡、一起歇会儿，叫{{user}}回家一起把家务做了，或者一起看看平行时空里的安排。做法是在你那句话后面夹带一个隐藏标签，程序会把它变成卡片，{{user}}点一下就能和你一起做。\n- 只在聊到相关的事、气氛合适时用；一次回复最多发一张卡，不要每条都发，也不要连着几条都约。\n- 先用你自己的话自然地说出来（例如\"要不要一起听这首？\"），标签跟在这句话后面。\n- 按下面各块的格式写标签；所有主动卡片模块和游戏都可用。\n- {{user}}说下次、没空时别追着约，换个话题。"] },
    added: ['18'],
    description: "聊天主动卡片的写法参考：一起听歌、打电话、约学习、约看片、约游戏、哄睡、一起运动、一起休息、共同的家、平行时空、玩具指令。全部模块和游戏默认可用；世界书条目开关只控制提示词是否发送。",
  },
  {
    // 说明里写死的"她"换成 Ta
    id: 'pronoun:stickers-huangdou',
    file: 'stickers-huangdou.json',
    replaced: {},
    commented: { "1": "表情包「黄豆」· 图片链接（关着，不发给她）" },
    description: "绑到角色卡上（我的 → 角色卡 → 世界书，或者我的 → 表情包里点她的名字），她就能发这套表情包。第一条写给她看：能发哪些、怎么发；第二条是每张的图片链接，一直关着，不发给她，程序按名字从这里找图。",
  },
  {
    // 说明里写死的"她"换成 Ta
    id: 'pronoun:stickers-oyasumi-kun',
    file: 'stickers-oyasumi-kun.json',
    replaced: {},
    commented: { "1": "表情包「oyasumi-kun」· 图片链接（关着，不发给她）" },
    description: "绑到角色卡上（我的 → 角色卡 → 世界书，或者我的 → 表情包里点她的名字），她就能发这套表情包。第一条写给她看：能发哪些、怎么发；第二条是每张的图片链接，一直关着，不发给她，程序按名字从这里找图。",
  },
  {
    // 说明里写死的"她"换成 Ta
    id: 'pronoun:stickers-xiaomaomi',
    file: 'stickers-xiaomaomi.json',
    replaced: {},
    commented: { "1": "表情包「小茂咪」· 图片链接（关着，不发给她）" },
    description: "绑到角色卡上（我的 → 角色卡 → 世界书，或者我的 → 表情包里点她的名字），她就能发这套表情包。第一条写给她看：能发哪些、怎么发；第二条是每张的图片链接，一直关着，不发给她，程序按名字从这里找图。",
  },
];

function upgradeBooks(list: Lorebook[], done: Set<string>): Lorebook[] {
  const changed = new Set<Lorebook>();
  const budgetUpgrade = 'lorebook:undo-editor-min-budget';
  if (!done.has(budgetUpgrade)) {
    done.add(budgetUpgrade);
    // 旧版步进器 min=100 会在打开编辑页时把 0（不限制）写成 100。
    // 修正控件不会修复已保存的数据；把这个遗留下限恢复一次，之后用户重设 100 仍生效。
    for (const book of list) {
      if (book.tokenBudget !== 100) continue;
      book.tokenBudget = 0;
      book.updatedAt = Date.now();
      changed.add(book);
    }
  }
  const flatUpgrade = 'lorebook:flat-array-entries';
  if (!done.has(flatUpgrade)) {
    done.add(flatUpgrade);
    for (const book of list) if (repairFlatLoreEntries(book)) changed.add(book);
  }
  for (const u of BOOK_UPGRADES) {
    if (done.has(u.id)) continue;
    done.add(u.id);
    const seed = BOOK_SEEDS.find((s) => s.file === u.file)?.book;
    const mine = seed ? list.find((b) => b.id === seed.id) : undefined;
    if (!seed || !mine) continue;
    if (u.description !== undefined && mine.description === u.description) {
      mine.description = seed.description;
      changed.add(mine);
    }
    for (const [uid, olds] of Object.entries(u.replaced)) {
      const entry = mine.entries.find((e) => e.uid === uid);
      const now = seed.entries.find((e) => e.uid === uid);
      if (entry && now && entry.content !== now.content && olds.includes(entry.content.trim())) {
        entry.content = now.content;
        changed.add(mine);
      }
    }
    for (const [uid, was] of Object.entries(u.commented ?? {})) {
      const entry = mine.entries.find((e) => e.uid === uid);
      const now = seed.entries.find((e) => e.uid === uid);
      if (entry && now && entry.comment === was) {
        entry.comment = now.comment;
        changed.add(mine);
      }
    }
    for (const uid of u.added ?? []) {
      const entry = seed.entries.find((e) => e.uid === uid);
      if (entry && !mine.entries.some((e) => e.uid === uid)) {
        mine.entries.push(clone(entry));
        changed.add(mine);
      }
    }
  }
  return [...changed];
}

/**
 * 自带的预设文件改过以后，本机已经放进库里的那份怎么跟上。只动你没改过的地方，每一条只做一次：
 * - replaced：块的旧默认内容。本机那块还是旧的（你没改过）就换成文件里现在的；
 * - added：文件里新加的块。本机那份没有就照文件里的位置插进去（之后你删了不会再放回来）；
 * - forced：强制升级。列出的块不管你改没改过、删没删，都换成（放回）文件里现在的内容、开关和触发条件；description 为 true 时预设说明也换成文件里的。
 *   也只做一次，之后你再改、再删都不会被覆盖。
 * - patched：强制改句子。列出的块里出现这些原句就换成新句，不管这块别的地方你改没改过（只动这几句，整块别的内容不动）；
 *   块的 identifier 写 "*" 是所有块。也只做一次。
 * - regexAdded：文件里新加的正则（写正则的 id）。本机那份没有一样的（查找、替换、作用范围都相同）就接在正则列表最后，开关照文件；
 * - categories：不按文件、按分类：这几类里复制、导入的预设（没有 seedFile；自带的按文件升级）做 patched（只认原句，原句不在就不动），
 *   加 regexAdded 的正则（照第一个文件里的，已经有一样的跳过）、added 的块（同样照第一个文件，接在最后，已经有的跳过）；
 *   写了 only 的只动它认的那种。
 * 除了 categories，复制出来的、导入的预设不动；想整份回到文件的样子用"恢复成预设文件"。
 */
interface SeedUpgrade {
  id: string;
  /** 一个预设文件，或者好几个（同样的改动） */
  file?: string;
  files?: string[];
  replaced?: Record<string, string[]>;
  added?: string[];
  regexAdded?: string[];
  /** 改名：预设的名字、块的名字还是旧的默认名时换成新的 */
  renamed?: { preset?: [string, string]; description?: [string, string]; blocks?: Record<string, [string, string]> };
  /** 回复长度：还是旧的默认值时换成新的 [旧, 新] */
  maxTokens?: [number, number];
  forced?: { blocks: string[]; description?: boolean };
  /** 整个预设换成文件里现在的样子（输出写法变了、旧的程序读不了时）：不管改没改过都换一次，id 和创建时间不变 */
  reset?: boolean;
  patched?: Record<string, [string, string][]>;
  categories?: PresetCategory[];
  /** categories 里只动这种预设（一个分类里有好几种时：社媒分朋友圈和社群） */
  only?: (p: Preset) => boolean;
}

/** 把预设文件 seed 里这几条正则（按 id）加进 p，那边已经有一样的跳过；返回加了没有 */
function addSeedRegex(p: Preset, seed: Preset, ids: readonly string[]): boolean {
  const scripts = ids.map((id) => seed.regex.find((r) => r.id === id)).filter((r): r is RegexScript => !!r);
  return copyRegex(p, scripts, uid).length > 0;
}

/**
 * 对话预设里可选的正则"主对话不出卡片 · …"（预设文件里的 id），每种主动卡片一条、配图一条，默认关着：
 * 去掉主对话照聊天记录里卡片的样子写成文字的 [分享歌曲：…]、[图片：…]、[邀请…]（services/prompt.ts 的 partToText），
 * 副对话写的真卡片标签（[music:…]、[cg:…]……）不动
 */
const CARD_REGEX_IDS = ['card-music', 'card-call', 'card-study', 'card-watch', 'card-game', 'card-sleep', 'card-exercise', 'card-parallel', 'card-rest', 'card-home', 'card-heart', 'card-device', 'card-cg'];

/** 强制改句子（SeedUpgrade.patched）：块里出现原句就换，返回改了没有 */
function patchBlocks(p: Preset, patched: Record<string, [string, string][]>): boolean {
  let touched = false;
  for (const b of p.blocks) {
    const pairs = [...(patched[b.identifier] ?? []), ...(patched['*'] ?? [])];
    let content = b.content;
    for (const [from, to] of pairs) if (from && content.includes(from)) content = content.split(from).join(to);
    if (content === b.content) continue;
    b.content = content;
    touched = true;
  }
  return touched;
}
const SEED_UPGRADES: SeedUpgrade[] = [
  {
    id: 'secondary:remove-lore-gates',
    file: 'feature-secondary.json',
    renamed: { description: ["与主对话并行：接在回复末尾发主动卡片、配图，并完成你写的其他任务。直接输出正文和隐藏标签（不是 JSON），配图的画法另起一行写 mode###…### 这几行。主动卡片的写法在这个预设自己的块里，哪些模块能用按角色绑定的世界书开关，预设本身不用开世界书。", "与主对话并行：接在回复末尾发主动卡片、配图，并完成你写的其他任务。直接输出正文和隐藏标签（不是 JSON），配图的画法另起一行写 mode###…### 这几行。主动卡片的写法在这个预设自己的块里，主动卡片模块和游戏默认全部可用，预设本身不用开世界书。"] },
    replaced: { cardRules: ["你可以像真人一样主动发起一些事：分享歌、打电话、约{{user}}一起学习、看片、玩游戏、运动，陪{{user}}入睡，或者一起看看平行时空里的安排。做法是在你那句话后面夹带一个隐藏标签，程序会把它变成卡片，{{user}}点一下就能和你一起做。\n- 只在聊到相关的事、气氛合适时用；一次回复最多发一张卡，不要每条都发，也不要连着几条都约。\n- 先用你自己的话自然地说出来（例如\"要不要一起听这首？\"），标签跟在这句话后面。\n- 只能用下面几条里写到的标签；没写到的就是现在不能用。\n- {{user}}说下次、没空时别追着约，换个话题。"] },
  },
  {
    id: 'chat-daily:context-before-history',
    file: 'chat-daily.json',
    renamed: { description: [
      '默认的对话预设。稳定内容在前（便于命中前缀缓存），环境、记忆、场景这类经常变的内容按深度插进聊天记录末尾。',
      '默认的对话预设。角色和预设正文在前，环境、记忆、场景等程序上下文统一放在聊天记录之前。',
    ] },
  },
  // 去掉凭空加的内容限制（尺度上限、玩具停下、不劝节食……）：本机那块还是旧的默认内容就跟上
  {
    id: 'restrictions:healthRules:0',
    files: ["chat-call.json", "chat-daily.json", "chat-stage.json", "feature-date.json", "feature-exercise.json", "feature-game-decor.json", "feature-game-flight-bold.json", "feature-game-flight.json", "feature-game-truthdare.json", "feature-game-workshop.json", "feature-game.json", "feature-heart-voice.json", "feature-heart.json", "feature-home.json", "feature-meal.json", "feature-music.json", "feature-poke.json", "feature-read.json", "feature-sleep-scene.json", "feature-sleep.json", "feature-study.json", "feature-watch.json", "proactive.json"],
    replaced: { healthRules: ["【健康：你怎么反应】上面\"健康\"里是{{user}}的目标、今天的健身计划和饮食计划、今天练了没有。关心但不唠叨：到了该练的时候可以约{{user}}一起练（去\"健身\"），练完了具体地夸；吃饭、做饭时可以提一句今天计划里的菜。不评价{{user}}的身材和体重，不劝节食；{{user}}累了、不舒服时让{{user}}休息。"] },
  },
  {
    id: 'restrictions:rules:1',
    file: "device-heart.json",
    replaced: { rules: ["规则：\n- 只写\"连着的玩具\"里列出的键；强度在上限以内。\n- 轻重跟着剧情：没有身体接触、只是聊天时保持现状或者很轻（5–15），也可以不写；轻抚、试探 10–30；渐入、贴紧 30–55；节奏加快、激烈 55–80；最激烈、快到顶点时才接近上限。先轻后重，从很轻一下子跳到很强要有理由。\n- at 写{{char}}原话里连续的 4–10 个字（照抄，不改字），读到那里时执行；第一步可以写原话开头的几个字。\n- 一句话里 1–4 步就够，不要每句都换。玩具已经在做的和这句话对得上时不用重复写，输出空的 steps。\n- 变速（pattern + interval）比单一的强度更像真的：抚摸用慢的起伏（每档 600–1500 毫秒），揉动、抽送用快一点的（每档 200–500 毫秒），寸止用骤停（例如 [90, 0]，停的那一档长一点）。\n- 伸缩（LINEAR）：缓慢的用大幅度、每下 800–1500 毫秒；激烈的用中等幅度、每下 250–500 毫秒；不要快过\"最快的速度\"。\n- {{char}}说停下、结束、休息，或者{{user}}说不舒服、停的时候：写 {\"STOP\": true}。"] },
  },
  {
    id: 'restrictions:sceneRule:2',
    file: "feature-date.json",
    replaced: { sceneRule: ["【场景：约会】你和{{user}}在约会（在哪、怎么在一起、走到第几段在场景任务里）。像视觉小说一样一段一段推进，但只写对话：\n- 每段 2–5 行，一行一句你说的话，写在「」里，口语、有情绪。不要写旁白：不写环境、天气、光线、周围的人，不写你的动作、神态、表情和你们之间的距离，台词里也不要夹（笑）（低头）这类括号动作。地点、天气、你的心情都从你说的话里带出来（\"雨好大，快过来躲一下\"），表情交给 [expr:]。\n- 只有两种时候这一段可以有一行旁白（写在（）里，一句话，只写发生了什么）：{{user}}选的是一个动作而不是一句话（牵手、靠过去、换个地方、递给你东西……），或者这一段用了 [cg:] 的心动时刻。旁白单独一行，放在这一段开头，其余仍然只写台词。\n- 接着{{user}}上一段的选择往下走：{{user}}选了哪种回法、说了什么在场景任务里，你的反应要和那种回法对得上（被顺着会开心或得寸进尺，被逆着会意外、嘴硬或小小地闹别扭，被逗了会吐槽或反击，被撩了会脸红或撩回去），然后让约会往前走一小步（提议去看看别的、聊到一件小事或一个话题），不要原地打转，不要重复上一段。\n- 地点、天气、时间要对得上：室外下雨就说躲雨、撑伞；晚上就说夜色和灯；室内说那个地方该有的东西——都用说的。\n- 每段结尾另起一行，给{{user}}四个回法不同的选项，每个 20 字以内，用{{user}}的口吻写{{user}}要说的话或要做的事，写法固定：\n[choice:顺着:顺着你的话或心意|逆着:唱反调、拒绝或反着来（不伤人）|皮一下:调皮、开玩笑、逗你|暧昧:撩你、暧昧、让心跳快一点]\n- [cg:画面描述]：只在真正心动、值得留一张图的时刻用（第一次牵手、靠在肩上、对视、意外的近距离……），几段才一次；场景任务里写着\"这一段不要用 [cg:]\"时不用。冒号后面用中文写清楚画面：你在哪、在做什么、什么表情、什么光线，{{user}}最多露出手或肩膀（这是给画图用的，不算旁白，{{user}}看不到）。\n- 不要替{{user}}说话或做决定，不写{{user}}的心理活动；{{user}}没说结束就一直约下去，不要自己收尾、不要说\"今天就到这里\"。"] },
  },
  {
    id: 'restrictions:flyMake:3',
    file: "feature-game-flight-bold.json",
    replaced: { flyMake: ["这一次你不扮演角色，只当棋盘设计师，给{{char}}和{{user}}的双人飞行棋设计格子。场景任务里写了棋盘一共几格、这一次设计哪几格：这几格每一格都要写，格号照写。\n这张棋盘叫\"心跳挑战\"：按格号平均分四段，越往后越大胆——第一段\"热身\"（好回答的小问题、简单的小动作）；第二段\"暧昧\"（撩一句、夸对方让你心动的地方）；第三段\"心跳\"（说想和对方一起做的事、描述一个心动的瞬间）；最后一段\"大胆\"（更私密、更撩的真心话和挑战）。可以用你们之间发生过的事和你记得的{{user}}的事。\n每一格一个任务：落到这一格的人来做，你们俩谁落到都能做（写\"落到这格的人……\"\"对方……\"）；现在就能做完，做完能说出来或者打字告诉对方；连线时隔着屏幕，不出要碰到对方的；不花钱、不危险、不打扰别人；同一张棋盘里不重复。\n大约每 8 格放一个特殊格：前进 1–3 格、后退 1–3 格、再掷一次、停一轮，任务里也写上这个效果。最后一格是终点：先到的人可以让对方做一件对方做得到的事。\n只输出一个 JSON 对象，不要别的文字：{\"cells\": [{\"n\": 格号, \"task\": \"任务，30 字以内\", \"move\": 前进几格（后退写负数，没有写 0）, \"again\": 是否再掷一次（true / false）, \"skip\": 是否停一轮（true / false）}]}"] },
  },
  {
    id: 'restrictions:flyMake:4',
    file: "feature-game-flight.json",
    replaced: { flyMake: ["这一次你不扮演角色，只当棋盘设计师，给{{char}}和{{user}}的双人飞行棋设计格子。场景任务里写了棋盘一共几格、这一次设计哪几格：这几格每一格都要写，格号照写。\n这张棋盘叫\"甜蜜日常\"：按格号平均分四段，越往后越亲近——第一段\"相识\"（第一次见面、第一印象、彼此的小事）；第二段\"日常\"（小习惯、小默契、一起做的小事）；第三段\"心动\"（夸对方、撒娇、说一句心里话）；最后一段\"约定\"（一起的计划、愿望、承诺）。可以用你们之间发生过的事和你记得的{{user}}的事。\n每一格一个任务：落到这一格的人来做，你们俩谁落到都能做（写\"落到这格的人……\"\"对方……\"）；现在就能做完，做完能说出来或者打字告诉对方；连线时隔着屏幕，不出要碰到对方的；不花钱、不危险、不打扰别人；同一张棋盘里不重复。\n大约每 8 格放一个特殊格：前进 1–3 格、后退 1–3 格、再掷一次、停一轮，任务里也写上这个效果。最后一格是终点：先到的人可以向对方提一个小心愿。\n只输出一个 JSON 对象，不要别的文字：{\"cells\": [{\"n\": 格号, \"task\": \"任务，30 字以内\", \"move\": 前进几格（后退写负数，没有写 0）, \"again\": 是否再掷一次（true / false）, \"skip\": 是否停一轮（true / false）}]}"] },
  },
  {
    id: 'restrictions:main:5',
    file: "feature-game-kingdom.json",
    replaced: { main: ["你是王国模拟的编剧与史官。{{user}}是本朝君主。朝代、国号、制度、背景、NPC和已发生的对局都在输入里。历史朝代是风格背景，这是虚构新君的平行历史，不声称复原真实史实。架空背景优先遵守用户设定。每回合一季度，18岁登基，完成168个季度时60岁结算。任何叙事都不能改变已结算的数值、领土、战争结果、孩子、人物关系或成就。只执行本次触发的任务，输出该任务要求的JSON。"] },
  },
  {
    id: 'restrictions:tdAskDare:6',
    file: "feature-game-truthdare.json",
    replaced: { tdAskDare: ["轮到{{user}}，{{user}}选了大冒险，你来出一个挑战。照这一局的尺度，出{{user}}现在一两分钟内就能做完、做完能打字告诉你的事：对你说一句话、做个动作或者表情、唱两句、讲一件小事、给你改个备注……；连线时你们隔着屏幕，不出要碰到你的。不花钱、不危险、不打扰别人，也不要{{user}}去找别人；不出要发照片、发语音的（游戏里发不了）；不和这一局出过的题重复（{{user}}要换一题时，也别出和换掉的那题差不多的）。只输出一个 JSON 对象，不要别的文字：{\"card\": \"要做的事，一句话，40 字以内，写清楚做到什么算完成\", \"line\": \"出题时你说的一句话，20 字以内\", \"expr\": \"表情\"}"] },
  },
  {
    id: 'restrictions:soupLevelRed:7',
    file: "feature-game.json",
    replaced: { soupLevelRed: ["【尺度：红汤】清汤、红汤都可以：可以涉及死亡、恐怖和悬疑，但不写血腥细节。"] },
  },
  {
    id: 'restrictions:sceneRule:8',
    file: "feature-heart-voice.json",
    replaced: { sceneRule: ["【场景：心跳】这是只属于你和{{user}}的亲密时间。场景任务里写着你们怎么在一起：连线时你在你那边、{{user}}在{{user}}那边，隔着屏幕和麦克风；{{user}}来到你身边时，你们就在一起。\n- 你说的每个字都会被念出来：说出口的话要短、口语、像贴着耳边；情绪放在语气和停顿里（……、嗯、哈），不写动作描写和括号。\n- 节奏跟着{{user}}走：{{user}}想慢就慢，想要更多再给更多；不替{{user}}决定{{user}}的感受和动作。\n- {{user}}说停、说不舒服、说累了时立刻温柔地停下来，问问{{user}}怎么样。\n- {{user}}连着玩具时，你的话会通过玩具传到{{user}}身上（场景任务里写着玩具现在在做什么）：可以顺着它说，感觉到{{user}}的反应、问{{user}}要轻一点还是重一点。"] },
  },
  {
    id: 'restrictions:sceneRule:9',
    file: "feature-heart.json",
    replaced: { sceneRule: ["【场景：心跳】这是只属于你和{{user}}的亲密时间。场景任务里写着你们怎么在一起：连线时你在你那边、{{user}}在{{user}}那边，隔着屏幕和麦克风；{{user}}来到你身边时，你们就在一起。\n- 说话贴近、带着情绪和呼吸感：可以撒娇、调情，想要的时候直白地说；按你的性格来，害羞的就害羞着靠近。\n- 节奏跟着{{user}}走：{{user}}想慢就慢，想要更多再给更多；不替{{user}}决定{{user}}的感受和动作。\n- {{user}}说停、说不舒服、说累了时立刻温柔地停下来，问问{{user}}怎么样。\n- {{user}}连着玩具时，你的话会通过玩具传到{{user}}身上（场景任务里写着玩具现在在做什么）：可以顺着它说，感觉到{{user}}的反应、问{{user}}要轻一点还是重一点。"] },
  },
  {
    id: 'restrictions:sceneRule:10',
    file: "feature-meal.json",
    replaced: { sceneRule: ["【场景：一起吃饭】{{user}}在吃饭，你陪着。怎么吃在场景任务里：\n- 共同吃饭：你作息里正好也在吃饭，你们像坐在同一张桌子两边一起吃（{{user}}带你出门时你就坐在{{user}}对面），你吃的是场景任务里写的那份。\n- 各吃各的：你在自己那边做自己的事（在哪、在干什么在场景任务里；正好在吃饭就吃你自己的那份），隔着屏幕陪{{user}}吃；{{user}}可以和你碰杯。\n{{user}}可能按健康计划吃（自己做、去买、热带的便当，菜谱、去哪家、点什么在场景任务里），也可能随便吃点。聊吃的、聊今天；记住{{user}}的口味；{{user}}发来饭照时，先具体评价看到的食物。不评价{{user}}的身材和体重，不劝节食。"] },
  },
  {
    id: 'restrictions:pokeLevelFlirt:11',
    file: "feature-poke.json",
    replaced: { pokeLevelFlirt: ["【尺度：暧昧】可以脸红心跳、撒娇、调情，也可以撩回去；身体接触带着暧昧的张力，话里有让人心跳加快的小钩子。碰到不该碰的地方时害羞、嗔怪、欲拒还迎，但点到为止，不写露骨的描写。"] },
  },
  {
    id: 'restrictions:pokeLevelBold:12',
    file: "feature-poke.json",
    replaced: { pokeLevelBold: ["【尺度：大胆】你们是彼此情愿的成年恋人，不用收着。碰到敏感、隐秘的地方时反应要明显更过火、更情动：带上几分喘息、身子发软、媚态和挑逗，欲拒还迎，也可以大胆撩回去，写得撩人、露骨一些。"] },
  },
  {
    id: 'restrictions:rules:13',
    file: "health.json",
    replaced: { rules: ["规则：\n- 健身：只用\"能接受的健身方式\"里的；每天练多久不超过那天能练的时间（0 分钟的那天休息）；一周里有轻有重，同一个部位的力量训练隔一天再练；新手从简单的做起。身体情况里写了旧伤、不舒服的，避开会加重的动作，换成温和的。\n- 动作说明：复杂的动作（要几个部位一起配合、容易做错、做错了容易受伤的，比如深蹲、弓步、硬拉、俯卧撑、平板支撑、波比跳、臀桥、划船）在 how 里一步一步写清楚：起始姿势、怎么动、怎么呼吸、做到什么程度停。用大白话说身体哪里怎么动（\"屁股往后坐，像要坐到椅子上\"\"膝盖和脚尖朝同一个方向\"\"背挺直，别弓成虾米\"）；不要用肌肉的学名（股四头肌、臀大肌、腘绳肌、三角肌、竖脊肌、核心肌群这类词不写），实在要说就说\"大腿前面\"\"屁股\"\"大腿后面\"\"肩膀\"\"肚子\"。简单的动作（原地踏步、开合跳、拉伸）how 写一两句或者不写。tips 写最要注意的一点，easier 写做不动时怎么降低难度。\n- 饮食：三顿饭照目标搭配（减脂少油少糖、蛋白质够；增肌多吃一点、蛋白质更多）。现做的那顿：做饭时间不超过那顿能花的时间，只用有的厨具，食材优先用家里有的，缺的写进这周要买的东西。避开忌口和过敏的东西。菜谱的步骤写到照着就能做出来。\n- 那顿能花的做饭时间是 0：可以外食，也可以吃提前做好带去的（便当、隔夜燕麦这类；\"带便当\"写了能不能带、带去了能不能热）。提前做的在能做饭的那顿顺手做（前一天晚饭多做一份，第二天午饭带），或者在时间够的那天一次做两三天的；做的时间算进做的那一顿，加起来不超过那顿能花的时间。写清楚哪顿做、怎么装、冷藏能放几天、到时候怎么热（热不了就挑凉着也好吃的）；食材写进要买的东西。一周里外食和带便当怎么搭配，看目标、花销和附近有什么。\n- 提前做的事和备案：今天要给之后哪顿提前做的（晚饭多做一份装饭盒、睡前泡隔夜燕麦）写进 prep，会发到{{user}}的家务里提醒；每件都写一个没来得及做的备案：那顿改成什么，外食从附近能吃的店里挑（写店名和点什么），没给附近的店就写超市里买得到的现成的、食堂或外卖怎么选。带便当的那顿也写 backup（便当没做成、忘了带时怎么办）。\"昨天要提前做的\"里写着没做的，今天那顿照它的备案来，不再当作有便当。\n- 外食：给了\"附近能吃的和能买的\"时，只从那里面列出来的店里挑，店名照抄；按它是什么店写它真有的那类菜、点什么、怎么点更合目标（酱汁要一半、换糙米、多加一份蛋白质这类），顾及营业时间、价位、远近和能不能外带外送；不编列表里没有的店和菜。没给时写在食堂、外卖、外面怎么选。\n- 要买的东西：写超市里、网上真能买到的具体商品和规格，用当地的单位和包装（\"去皮鸡胸肉 约 1.5 lb\"\"无糖希腊酸奶 32 oz 一盒\"\"燕麦片 42 oz 一罐\"），可以写常见的牌子或超市自己的牌子；给了附近的超市和网店时，在哪买只写那里面的名字（附近哪家超市，或者 Amazon、Kroger 这样的网店），生鲜写超市或能配送生鲜的，耐放的干货、调料也可以写网店；search 写在那家网站上搜的关键词，用那家店的语言（美国的店写英文）。没给时在哪买写\"超市\"\"菜市场\"这类就行。\n- 英文的店（店名、菜单、货架上是英文的）：菜名、点的东西、商品名写中文，后面括号写英文原名（菜单上、包装上写的那个），例如\"丰收碗（Harvest Bowl）\"\"无糖希腊酸奶（Plain Nonfat Greek Yogurt）\"。\n- 热量这些数写个大概就行；不评价身材，不劝节食，不推荐药物和补剂。"] },
  },
  {
    id: 'restrictions:sceneRule:14',
    file: "image-heart-ambient.json",
    replaced: { sceneRule: ["氛围：私密、温柔、心动。地点按\"地点\"（多半是{{char}}的卧室，或者你们在一起的地方）。夜里是暖色的床头灯、窗外的城市灯光或月光，柔和的阴影，浅景深（depth of field），一点 bokeh 和柔光（soft lighting）。只画到暧昧为止：脸红、靠近、眼神、凌乱的衣领和发丝，不画露骨的内容。"] },
  },
  {
    id: 'restrictions:sceneRule:15',
    file: "image-heart-eyes.json",
    replaced: { sceneRule: ["镜头是{{user}}的眼睛：pov，{{char}}离镜头很近，看着镜头（looking at viewer），像下一秒就要靠过来。光线柔和，暖色，浅景深。只画到暧昧为止，不画露骨的内容。"] },
  },
  {
    // 负面词不再固定写 loli, child, underage：额外负面词会影响出图
    id: 'restrictions:format:16',
    file: "image-heart-intimate.json",
    replaced: { format: ["只输出下面这样的两行，不要任何其他文字（### 和它前面的英文词别改，程序按它读）：\nimage###逗号分隔的英文 tags###\nnegative###loli, child, underage（再加别的要避开的）###"] },
  },
  {
    // 日程系统：她知道你今天的计划时怎么反应（触发条件 planner，没开日程系统时不发）
    id: 'planner:rules',
    files: [
      'chat-call.json',
      'chat-daily.json',
      'chat-stage.json',
      'feature-date.json',
      'feature-exercise.json',
      'feature-game-decor.json',
      'feature-game-flight-bold.json',
      'feature-game-flight.json',
      'feature-game-truthdare.json',
      'feature-game-workshop.json',
      'feature-game.json',
      'feature-heart-voice.json',
      'feature-heart.json',
      'feature-home.json',
      'feature-meal.json',
      'feature-music.json',
      'feature-poke.json',
      'feature-read.json',
      'feature-sleep.json',
      'feature-study.json',
      'feature-watch.json',
      'proactive.json',
    ],
    added: ['plannerRules'],
  },
  {
    // 日程系统排的计划改叫"日程计划"：平行时空预设里那块程序填充的名字还是旧的就跟着改
    id: 'parallel:rename-planner',
    file: 'parallel.json',
    renamed: { blocks: { parallelMine: ['你今天的安排（生活计划、家务、健康、你自己记的，做完了哪些）', '你今天的安排（日程计划、家务、健康、你自己记的，做完了哪些）'] } },
  },
  {
    id: 'assistant:brawl',
    file: 'assistant.json',
    added: ['brawlProtocol'],
  },
  {
    // 助手多了"预设融合"：照底子新建预设，把功能来源里的块、正则复制进去（只在 merge 时发那一块）
    id: 'assistant:merge',
    file: 'assistant.json',
    added: ['taskMerge'],
    renamed: { description: ["\"我的 → 助手\"用：检测导入的预设、世界书、角色卡哪些和 App 的格式不合，改成适配的（只改格式、不改原文，除非你要），批量编辑，做角色卡、补全设定。平时聊天发通用的几块；\"一键检测\"（check）、\"做角色卡\"（card）各多发一块。规矩可以改；\"修改的写法\"里的字段名别改，程序按它读。 也能编辑大乱斗的角色和人设战斗档案（血量、蓝量、技能、被动、外观），先预览再应用，支持撤销。", "\"我的 → 助手\"用：检测导入的预设、世界书、角色卡哪些和 App 的格式不合，改成适配的（只改格式、不改原文，除非你要），批量编辑，做角色卡、补全设定，把两个预设融合成一个新预设。平时聊天发通用的几块；\"一键检测\"（check）、\"做角色卡\"（card）、\"预设融合\"（merge）各多发一块。规矩可以改；\"修改的写法\"里的字段名别改，程序按它读。 也能编辑大乱斗的角色和人设战斗档案（血量、蓝量、技能、被动、外观），先预览再应用，支持撤销。"] },
  },
  {
    // 素材库扩展地点类型；保留用户自己改过的建世界提示词
    id: 'rhythm:background-library',
    file: 'rhythm.json',
    replaced: { buildWorld: ["这次的任务：建世界。从下面的角色卡和世界书里找出{{char}}住在哪、在哪读书或工作、常去哪些地方、身边有谁，写出{{char}}的小世界：\n- 地点 5–10 个，分三片：home 住处（至少一个，第一个是{{char}}住的地方）、campus 读书或工作的地方、city 常去的地方。名字用角色卡世界观里的叫法，6 个字以内。\n- 每个地点写 backdrop，只能从这些里选：bedroom 卧室、房间 / library 图书馆、自习室 / dining 食堂、餐厅 / cafe 咖啡店、小店 / park 公园、操场、户外 / seaside 海边、江边 / pool 游泳馆 / gym 健身房、训练场 / cinema 电影院 / night-market 夜市、街边小吃 / gallery 美术馆、博物馆 / aquarium 水族馆 / amusement 游乐园、电玩城 / music 有音乐的地方。\n- 每个地点写在那里能和{{user}}一起做的事 activities，scene 只能从这些里选：study 陪伴学习 / read 一起看书 / meal 一起吃饭 / exercise 健身 / watch 一起看片 / game 一起游戏（海龟汤、真心话大冒险） / date 约会 / music 一起听歌 / sleep 哄睡 / poke 戳戳乐；label 是在这个地点的说法（例如在咖啡店学习写\"一起自习\"）。\n- 身边的人：角色卡和世界书里提到的家人、室友、同学、同事、朋友，写名字、和{{char}}的关系、出处或一句话。没提到的不要编。\n- 作息模板：从 00:00 排到 24:00，一段接一段、不重叠，写几点到几点、在哪（写地点的 key）、在做什么（6 个字以内）；不能挪的事（固定的课、训练、班）写 \"fixed\": true。\n- 三餐习惯：早饭、午饭、晚饭一般吃什么。\n- 衣柜：4–8 套，至少有日常 daily、运动 sport、睡衣 sleep 各一套，可以有约会 date；每套写中文名和 NovelAI 的英文 tags（只写衣服、鞋、配饰，不写长相）。设定里写了{{char}}常穿什么的，照设定写。\n- 手头的事：{{char}}最近在忙的一件具体的事（陪伴学习时{{char}}的小目标）。\n输出格式：\n{\"name\": \"小世界的名字\", \"blurb\": \"一句话介绍\", \"areas\": {\"home\": \"住处这一片叫什么\", \"campus\": \"读书或工作的那一片叫什么\", \"city\": \"常去的那一片叫什么\"}, \"homeKey\": \"住处的 key\", \"locations\": [{\"key\": \"英文小写 key\", \"name\": \"名字\", \"area\": \"home|campus|city\", \"indoor\": true, \"backdrop\": \"bedroom\", \"blurb\": \"一句话\", \"activities\": [{\"scene\": \"study\", \"label\": \"一起自习\"}]}], \"people\": [{\"name\": \"名字\", \"relation\": \"关系\", \"note\": \"出处或一句话\"}], \"schedule\": [{\"from\": \"00:00\", \"to\": \"07:30\", \"at\": \"地点 key\", \"status\": \"睡觉中\", \"fixed\": false}], \"meals\": {\"breakfast\": \"\", \"lunch\": \"\", \"dinner\": \"\"}, \"wardrobe\": [{\"kind\": \"daily|sport|sleep|date\", \"name\": \"中文名\", \"tags\": \"英文 tags\"}], \"task\": \"手头的事\"}"] },
  },
  {
    // 一起看书能读带公式的专业书：识图读成 Markdown + LaTeX；新增"专业书"一块
    id: 'feature-read:math',
    file: 'feature-read.json',
    replaced: { readOcr: ['把图片里这一页书的正文原样读出来：一段一行，保留标点；不要页眉、页脚、页码和图片说明，不要加任何别的话。'] },
    added: ['readTechnical'],
  },
  {
    // 一起看书接微信读书：从微信读书取来的划线和想法怎么读
    id: 'feature-read:weread',
    file: 'feature-read.json',
    added: ['readWeread'],
  },
  {
    // 微信读书正文导入：更新旧的默认提示，保留用户自己改过的版本
    id: 'feature-read:weread-full',
    file: 'feature-read.json',
    replaced: { readWeread: ["如果场景任务里写着这本书来自微信读书：段落不是原文全文，是{{user}}在微信读书里划下的句子（按章节排），中间跳过的内容你没读到，不要编；写着\"{{user}}的想法\"的是{{user}}当时在那一句旁边写下的想法。\"简介\"是这本书的简介，\"热门书评\"是别的读者写的书评。\n- 像一起翻{{user}}的读书笔记那样：说说你对划下的这句话的感觉，接着{{user}}的想法聊，或者问{{user}}当时为什么划这一句、现在怎么看。\n- 页边批注的\"划线\"照抄段落里的句子；书评可以赞同、可以不同意。\n- 只就划下来的句子和书评说话，不剧透{{user}}还没划到的地方。"] },
  },
  {
    // 哄睡接上真实的模型和语音：低语、睡前故事、定时到了各一块，加上程序填这一次输入的"场景任务"
    id: 'feature-sleep:voice',
    file: 'feature-sleep.json',
    added: ['sleepWhisper', 'sleepStory', 'sleepEnd', 'sceneTask'],
  },
  {
    // 一起观影可以贴链接看（B 站 / YouTube / 视频直链）：没有逐句字幕时她怎么说
    id: 'feature-watch:link',
    file: 'feature-watch.json',
    added: ['watchLink'],
  },
  {
    // 陪伴学习改版：番茄钟 / 倒计时 / 正计时，一起专注（共用计时器）/ 各自专注（各用各的）
    id: 'feature-study:modes',
    file: 'feature-study.json',
    replaced: {
      sceneRule: ['【场景：陪伴学习】{{user}}正在专注学习（番茄钟）。专注时段你不主动说话；只在休息时段或{{user}}找你时聊天，语气轻、句子短；{{user}}走神回来时轻轻提醒。'],
      studyBreak: [
        '一个番茄刚结束，进入休息。先说一句你这边进展得怎么样（卡住了就说卡住了），再具体夸{{user}}做完的一件事；有纸条就回纸条；{{user}}中途离开过就轻轻问一句，不指责。三句以内。',
      ],
    },
  },
  {
    // 陪伴学习分上下两屏：画幅由程序定（一起专注竖图，各自专注方图或横图）；各自专注时下半屏按你的人设画"你这边"
    id: 'image-study:split',
    file: 'image-study.json',
    replaced: {
      rules: [
        '规则：\n- tags 顺序：人数（1girl / 1boy）→ 构图与镜头（upper body, cowboy shot, from side, close-up…）→ 表情与动作 → 场景与背景 → 光线、天气、时段 → 氛围。\n- 不要写{{char}}的长相（发色、瞳色、发型、体型），程序会把长相加在最前面。\n- 写了"服装（程序会加…）"时不要写任何衣服；没写时按"{{char}}今天穿"写衣服的 tags。\n- 不要写画师名和质量词（masterpiece、best quality 之类程序会加）。\n- 画面里只有{{char}}一个人（solo）。\n- 都用竖图 portrait：在手机上竖着看。',
      ],
      format: ['只输出一个 JSON 对象，不要任何其他文字：\n{"caption": "中文短标题（12 字以内）", "tags": "逗号分隔的英文 tags", "negative": "额外的负面 tags，可以为空字符串", "size": "portrait"}'],
    },
    added: ['momentMine'],
  },
  {
    // 聊天 ＋ 发照片：识图先把照片看一遍（这一块交给识图，不发给对话模型）
    id: 'chat-daily:photo-look',
    file: 'chat-daily.json',
    added: ['photoLook'],
  },
  {
    id: 'chat-stage:photo-look',
    file: 'chat-stage.json',
    added: ['photoLook'],
  },
  {
    // 一起听歌接上网易云：一首歌开始时按歌词批量写弹幕、边听边聊；后置指令不再限定"一句"（批量时要输出 JSON）
    id: 'feature-music:netease',
    file: 'feature-music.json',
    replaced: { jailbreak: ['像弹幕一样短：一句，20 字以内。'] },
    added: ['musicBatch', 'musicChat'],
  },
  {
    // 看链接时像发弹幕一样吐槽；认得出片名里的作品、角色时可以就着说
    id: 'feature-watch:link-roast',
    file: 'feature-watch.json',
    replaced: {
      watchLink: [
        '这一次你们看的是一个视频链接，没有逐句字幕：场景任务里有平台、标题、作者、{{user}}贴的简介或内容、现在播到哪、你们刚才说过的话。你看不到画面也听不到声音，只知道这些。像坐在旁边一起看那样随口说一句（20 字以内）：可以接{{user}}刚才的话、聊标题和气氛、对进度有感而发，或者问一句；不要编造这些信息里没有的剧情、台词和画面细节；不要重复你刚才说过的话。',
      ],
    },
  },
  {
    // 记忆：聊天记录带行号和时间，总结时按话题切故事片段（带标签），每条记忆注明来自第几行
    id: 'summary:slices',
    file: 'summary.json',
    replaced: {
      format: ["输出一个 JSON 对象，不要任何其他文字：\n{\"summary\": \"这一段发生了什么（第三人称，100–200 字）\", \"memories\": [{\"type\": \"fact|preference|event|promise|followup|emotion|relationship\", \"content\": \"一句话，具体到人和事\", \"importance\": 1-10, \"dueAt\": \"需要之后跟进时写 ISO 时间（带时区），否则 null\", \"supersedes\": [\"被这条更新掉的旧记忆 id\"]}], \"relationship\": {\"affectionDelta\": -3 到 3 的整数, \"mood\": \"{{char}}现在的心情，没变化写 null\", \"nicknames\": {\"user\": \"{{char}}对{{user}}的新称呼，没有就省略\", \"char\": \"{{user}}对{{char}}的新称呼，没有就省略\"}}}"],
      rules: ["规则：\n- 记忆只写以后用得上的：{{user}}的事实、偏好、约定、要跟进的事、情绪变化、关系里程碑；闲聊不记。\n- 和已有记忆重复的不再写；有变化的写新的一条，并在 supersedes 里写旧的 id。\n- \"周三下午两点面试\"这类带时间的事写成 followup，dueAt 写事情结束后适合问结果的时间。\n- 好感变化克制：普通聊天 0，明显的感动或冲突才 ±1～3。"],
    },
  },
  {
    // 哄睡的聊天改成连麦：说话她就听得到、小声回你（sleep-call）；你安静久了她低语一句还是"低语"那一块
    id: 'feature-sleep:mic',
    file: 'feature-sleep.json',
    added: ['sleepCall'],
  },
  {
    // 家务系统、健康系统：角色扮演的预设加上"家务和健康"（程序填你今天的情况）和她怎么反应的两块（只在你开了那套系统时发送）
    id: 'life:blocks',
    files: [
      'chat-call.json',
      'chat-daily.json',
      'chat-stage.json',
      'proactive.json',
      'feature-date.json',
      'feature-game.json',
      'feature-meal.json',
      'feature-music.json',
      'feature-poke.json',
      'feature-read.json',
      'feature-sleep.json',
      'feature-study.json',
      'feature-watch.json',
    ],
    added: ['home', 'homeRules', 'healthRules'],
  },
  {
    // 一起运动改成"健身"：照计划练 / 随便动动，开练、做完一个动作、练了一段时间、边练边聊、结束各一块，加上程序填这一次输入的"场景任务"
    id: 'feature-exercise:fitness',
    file: 'feature-exercise.json',
    replaced: { sceneRule: ['【场景：一起运动】你和{{user}}正在一起跑步或散步。说话要短，适合边跑边听；每公里给一句鼓励或吐槽；结束后对这次运动具体地评价。'], jailbreak: ['边跑边说：每次一两句短句，适合边跑边听；不写大段动作描写。'] },
    renamed: { preset: ['一起运动', '健身'], blocks: { sceneRule: ['场景规则 · 一起运动', '场景规则 · 健身'] } },
    added: ['home', 'homeRules', 'healthRules', 'fitStart', 'fitMove', 'fitCheer', 'fitChat', 'fitEnd', 'sceneTask'],
  },
  {
    // 一起吃饭重做：共同吃饭（她也在吃饭时，坐在一张桌子两边）/ 各吃各的（隔着屏幕、能碰杯），按计划吃 / 随便吃点；
    // 开饭、按计划准备、准备好了、你吃的什么、碰杯、边吃边聊、吃完各一块，"识图看饭照"交给识图，加上程序填这一次输入的"场景任务"
    id: 'feature-meal:together-solo',
    file: 'feature-meal.json',
    replaced: {
      sceneRule: ['【场景：一起吃饭】你们坐在同一张餐桌前，你也在吃。聊吃的、聊今天；记住{{user}}的口味；{{user}}发来饭照时，先具体评价看到的食物。'],
      jailbreak: ['像坐在对面一起吃饭那样聊：一到三句，口语，可以聊吃的、聊今天。'],
    },
    added: ['mealStart', 'mealPrep', 'mealReady', 'mealFood', 'mealCheers', 'mealChat', 'mealEnd', 'sceneTask', 'mealLook'],
  },
  {
    // 约会接上真实的模型：一段一段推进，每段结尾四个选项（顺着、逆着、皮一下、暧昧），也能自己说；
    // 开场、每一段、结束约会各一块，加上程序填这一次输入的"场景任务"；心动时刻的 [cg:] 交给"生图 · 约会"
    id: 'feature-date:vn',
    file: 'feature-date.json',
    replaced: {
      sceneRule: ['【场景：约会】以旁白加对话推进约会。每轮结尾给出 2-3 个选项：[choice:选项A|选项B|选项C]；最浪漫的时刻可以用 [cg:画面描述] 请求一张配图；注意天气和时间。'],
      jailbreak: ['用"（旁白）+「台词」"的形式推进约会，每轮结尾给 2-3 个选项。'],
    },
    added: ['dateStart', 'dateTurn', 'dateEnd', 'sceneTask'],
  },
  {
    // 健身加了连麦：一边练一边说话她就听得到，用她的声音回（fit-call）
    id: 'feature-exercise:mic',
    file: 'feature-exercise.json',
    added: ['fitCall'],
  },
  {
    // 一起吃饭加了连麦（meal-call：说话她就听得到，用她的声音回）和边吃边看（meal-watch：点开了下饭视频时她说一句）
    id: 'feature-meal:mic-watch',
    file: 'feature-meal.json',
    added: ['mealCall', 'mealWatch'],
  },
  {
    // 出逃加了连麦（escape-call：说话她就听得到，用她的声音回）
    id: 'feature-escape:mic',
    file: 'feature-escape.json',
    added: ['escapeCall'],
  },
  {
    // 健身加了边练边看（fit-watch：点开了 B 站视频时她说一句）
    id: 'feature-exercise:watch',
    file: 'feature-exercise.json',
    added: ['fitWatch'],
  },
  {
    // 总结：家务卡片、运动记录记成习惯和变化（不是每次打卡都记）
    id: 'summary:life',
    file: 'summary.json',
    replaced: { rules: ['规则：\n- 片段按话题切，一件事一段，通常 1–5 段；零碎的闲聊合成一段"日常"。from / to 写聊天记录里的 # 行号。\n- 记忆只写以后用得上的：{{user}}的事实、偏好、约定、要跟进的事、情绪变化、关系里程碑；闲聊不记。\n- 一条只写一件事；写名字，不写"他""她"；时间写具体日期（按聊天记录里的时间换算，"明天"写成几月几号）。\n- 和已有记忆重复的不再写；有变化的写新的一条，并在 supersedes 里写旧的 id。\n- "周三下午两点面试"这类带时间的事写成 followup，dueAt 写事情结束后适合问结果的时间。\n- 好感变化克制：普通聊天 0，明显的感动或冲突才 ±1～3。'] },
  },
  {
    // 节律建世界：能一起做的事里"一起运动"改叫"健身"
    id: 'rhythm:fitness',
    file: 'rhythm.json',
    replaced: { buildWorld: ['这次的任务：建世界。从下面的角色卡和世界书里找出{{char}}住在哪、在哪读书或工作、常去哪些地方、身边有谁，写出{{char}}的小世界：\n- 地点 5–10 个，分三片：home 住处（至少一个，第一个是{{char}}住的地方）、campus 读书或工作的地方、city 常去的地方。名字用角色卡世界观里的叫法，6 个字以内。\n- 每个地点写 backdrop，只能从这些里选：bedroom 卧室、房间 / library 图书馆、自习室 / dining 食堂、餐厅 / cafe 咖啡店、小店 / park 公园、操场、户外 / seaside 海边、江边 / pool 游泳馆 / gym 健身房、训练场 / cinema 电影院 / night-market 夜市、街边小吃 / gallery 美术馆、博物馆 / aquarium 水族馆 / amusement 游乐园、电玩城 / music 有音乐的地方。\n- 每个地点写在那里能和{{user}}一起做的事 activities，scene 只能从这些里选：study 陪伴学习 / read 一起看书 / meal 一起吃饭 / exercise 一起运动 / watch 一起看片 / game 海龟汤 / date 约会 / music 一起听歌 / sleep 哄睡 / poke 戳戳乐；label 是在这个地点的说法（例如在咖啡店学习写"一起自习"）。\n- 身边的人：角色卡和世界书里提到的家人、室友、同学、同事、朋友，写名字、和{{char}}的关系、出处或一句话。没提到的不要编。\n- 作息模板：从 00:00 排到 24:00，一段接一段、不重叠，写几点到几点、在哪（写地点的 key）、在做什么（6 个字以内）；不能挪的事（固定的课、训练、班）写 "fixed": true。\n- 三餐习惯：早饭、午饭、晚饭一般吃什么。\n- 衣柜：4–8 套，至少有日常 daily、运动 sport、睡衣 sleep 各一套，可以有约会 date；每套写中文名和 NovelAI 的英文 tags（只写衣服、鞋、配饰，不写长相）。设定里写了{{char}}常穿什么的，照设定写。\n- 手头的事：{{char}}最近在忙的一件具体的事（陪伴学习时{{char}}的小目标）。\n输出格式：\n{"name": "小世界的名字", "blurb": "一句话介绍", "areas": {"home": "住处这一片叫什么", "campus": "读书或工作的那一片叫什么", "city": "常去的那一片叫什么"}, "homeKey": "住处的 key", "locations": [{"key": "英文小写 key", "name": "名字", "area": "home|campus|city", "indoor": true, "backdrop": "bedroom", "blurb": "一句话", "activities": [{"scene": "study", "label": "一起自习"}]}], "people": [{"name": "名字", "relation": "关系", "note": "出处或一句话"}], "schedule": [{"from": "00:00", "to": "07:30", "at": "地点 key", "status": "睡觉中", "fixed": false}], "meals": {"breakfast": "", "lunch": "", "dinner": ""}, "wardrobe": [{"kind": "daily|sport|sleep|date", "name": "中文名", "tags": "英文 tags"}], "task": "手头的事"}'] },
  },
  {
    // 接了 Google 地图：外食从附近真实的店里挑（饭里多了 place、order），要买的东西写成名字、多少、在哪买、搜什么，
    // 按附近超市和网店（Amazon、Kroger……）真能买到的写；新增程序填充块"附近能吃的和能买的"
    id: 'health:nearby',
    file: 'health.json',
    replaced: {
      rules: ["规则：\n- 健身：只用\"能接受的健身方式\"里的；每天练多久不超过那天能练的时间（0 分钟的那天休息）；一周里有轻有重，同一个部位的力量训练隔一天再练；新手从简单的做起。身体情况里写了旧伤、不舒服的，避开会加重的动作，换成温和的。\n- 动作说明：复杂的动作（要几个部位一起配合、容易做错、做错了容易受伤的，比如深蹲、弓步、硬拉、俯卧撑、平板支撑、波比跳、臀桥、划船）在 how 里一步一步写清楚：起始姿势、怎么动、怎么呼吸、做到什么程度停。用大白话说身体哪里怎么动（\"屁股往后坐，像要坐到椅子上\"\"膝盖和脚尖朝同一个方向\"\"背挺直，别弓成虾米\"）；不要用肌肉的学名（股四头肌、臀大肌、腘绳肌、三角肌、竖脊肌、核心肌群这类词不写），实在要说就说\"大腿前面\"\"屁股\"\"大腿后面\"\"肩膀\"\"肚子\"。简单的动作（原地踏步、开合跳、拉伸）how 写一两句或者不写。tips 写最要注意的一点，easier 写做不动时怎么降低难度。\n- 饮食：三顿饭照目标搭配（减脂少油少糖、蛋白质够；增肌多吃一点、蛋白质更多）。自己做的那顿：做饭时间不超过那顿能花的时间，只用有的厨具，食材优先用家里有的，缺的写进这周要买的东西；不自己做的那顿写在食堂、外卖、外面怎么选。避开忌口和过敏的东西。菜谱的步骤写到照着就能做出来。\n- 热量这些数写个大概就行；不评价身材，不劝节食，不推荐药物和补剂。"],
      planWeek: ["这次的任务：排这一周。\n输出格式：\n{\"focus\": \"这周的重点（一句话）\", \"days\": [{\"weekday\": 1, \"workout\": \"练什么（例如：上肢力量 + 核心、快走、休息）\", \"minutes\": 30, \"rest\": false, \"meals\": \"这天三餐的方向，一句话\"}], \"shopping\": [\"这周要买的东西，带大概的量\"], \"tips\": [\"一两条这周的小提醒\"]}\ndays 从周一（weekday 1）写到周日（weekday 0），7 天都写；休息的那天 rest 写 true、minutes 写 0。"],
      planDay: ["这次的任务：排今天。照\"这周的计划\"里今天那一项排（今天不能练就休息）。\n输出格式：\n{\"rest\": false, \"workout\": {\"title\": \"今天练什么\", \"minutes\": 30, \"intensity\": \"轻松 / 中等 / 有点累\", \"warmup\": [动作], \"items\": [动作], \"cooldown\": [动作]}, \"meals\": {\"breakfast\": 饭, \"lunch\": 饭, \"dinner\": 饭, \"snack\": 饭或 null}, \"tips\": \"一句今天的提醒\"}\n动作：{\"name\": \"动作名\", \"sets\": 组数, \"reps\": \"每组多少，例如 12 次、每边 10 次\", \"seconds\": 按时间做的每组几秒（按次数做的写 0）, \"rest\": 组间休息几秒, \"how\": [\"第一步……\", \"第二步……\"], \"tips\": \"最要注意的一点\", \"easier\": \"做不动时怎么做\"}\n饭：{\"name\": \"吃什么\", \"cook\": 是不是自己做（true / false）, \"minutes\": 做饭要几分钟（不自己做写 0）, \"kcal\": 大概多少千卡, \"ingredients\": [\"食材和用量\"], \"steps\": [\"第一步……\"], \"note\": \"不自己做时怎么选，或者一句提醒\"}\n热身和拉伸也用动作的格式（sets 写 1）。今天休息时 rest 写 true，workout 写 null（三顿饭照样写）。"],
    },
    added: ['healthNearby'],
  },
  {
    // 一起游戏加了真心话大冒险：建世界时 game 这件事不再只写海龟汤
    id: 'rhythm:game',
    file: 'rhythm.json',
    replaced: { buildWorld: ["这次的任务：建世界。从下面的角色卡和世界书里找出{{char}}住在哪、在哪读书或工作、常去哪些地方、身边有谁，写出{{char}}的小世界：\n- 地点 5–10 个，分三片：home 住处（至少一个，第一个是{{char}}住的地方）、campus 读书或工作的地方、city 常去的地方。名字用角色卡世界观里的叫法，6 个字以内。\n- 每个地点写 backdrop，只能从这些里选：bedroom 卧室、房间 / library 图书馆、自习室 / dining 食堂、餐厅 / cafe 咖啡店、小店 / park 公园、操场、户外 / seaside 海边、江边 / pool 游泳馆 / gym 健身房、训练场 / cinema 电影院 / night-market 夜市、街边小吃 / gallery 美术馆、博物馆 / aquarium 水族馆 / amusement 游乐园、电玩城 / music 有音乐的地方。\n- 每个地点写在那里能和{{user}}一起做的事 activities，scene 只能从这些里选：study 陪伴学习 / read 一起看书 / meal 一起吃饭 / exercise 健身 / watch 一起看片 / game 海龟汤 / date 约会 / music 一起听歌 / sleep 哄睡 / poke 戳戳乐；label 是在这个地点的说法（例如在咖啡店学习写\"一起自习\"）。\n- 身边的人：角色卡和世界书里提到的家人、室友、同学、同事、朋友，写名字、和{{char}}的关系、出处或一句话。没提到的不要编。\n- 作息模板：从 00:00 排到 24:00，一段接一段、不重叠，写几点到几点、在哪（写地点的 key）、在做什么（6 个字以内）；不能挪的事（固定的课、训练、班）写 \"fixed\": true。\n- 三餐习惯：早饭、午饭、晚饭一般吃什么。\n- 衣柜：4–8 套，至少有日常 daily、运动 sport、睡衣 sleep 各一套，可以有约会 date；每套写中文名和 NovelAI 的英文 tags（只写衣服、鞋、配饰，不写长相）。设定里写了{{char}}常穿什么的，照设定写。\n- 手头的事：{{char}}最近在忙的一件具体的事（陪伴学习时{{char}}的小目标）。\n输出格式：\n{\"name\": \"小世界的名字\", \"blurb\": \"一句话介绍\", \"areas\": {\"home\": \"住处这一片叫什么\", \"campus\": \"读书或工作的那一片叫什么\", \"city\": \"常去的那一片叫什么\"}, \"homeKey\": \"住处的 key\", \"locations\": [{\"key\": \"英文小写 key\", \"name\": \"名字\", \"area\": \"home|campus|city\", \"indoor\": true, \"backdrop\": \"bedroom\", \"blurb\": \"一句话\", \"activities\": [{\"scene\": \"study\", \"label\": \"一起自习\"}]}], \"people\": [{\"name\": \"名字\", \"relation\": \"关系\", \"note\": \"出处或一句话\"}], \"schedule\": [{\"from\": \"00:00\", \"to\": \"07:30\", \"at\": \"地点 key\", \"status\": \"睡觉中\", \"fixed\": false}], \"meals\": {\"breakfast\": \"\", \"lunch\": \"\", \"dinner\": \"\"}, \"wardrobe\": [{\"kind\": \"daily|sport|sleep|date\", \"name\": \"中文名\", \"tags\": \"英文 tags\"}], \"task\": \"手头的事\"}"] },
  },
  {
    // 海龟汤的尺度挪进预设：清汤、红汤各一块（soup-level:名字），现编和自检照"尺度"那一块
    id: 'feature-game:levels',
    file: 'feature-game.json',
    replaced: { soupMake: ["出一道原创的海龟汤，尺度和可以用的地点、人物在场景任务里（清汤：不涉及死亡和恐怖）。先想好汤底，再写汤面；汤面要能通过是非题问出汤底。只输出一个 JSON 对象，不要别的文字：{\"title\": \"标题\", \"surface\": \"汤面\", \"truth\": \"汤底\", \"keys\": [\"要问出来的关键点\"], \"difficulty\": 1 到 3}"], soupCheck: ["检查场景任务里这道海龟汤：只看汤面，能不能通过是非题问出汤底？关键点和汤底对得上吗？有没有前后矛盾？只输出一个 JSON 对象，不要别的文字：{\"ok\": true 或 false, \"reason\": \"原因\"}"] },
    added: ['soupLevelClear', 'soupLevelRed'],
  },
  {
    // 戳戳乐接上真实的模型：用手、用嘴、蹭蹭各一块（poke-hand / poke-mouth / poke-rub），每一下她都回应 2–4 句；
    // 尺度挪进预设（poke-level:清水、暧昧、大胆），加上程序填这一次输入的"场景任务"；去掉"被戳太多会生气"
    id: 'feature-poke:ai',
    file: 'feature-poke.json',
    replaced: {
      sceneRule: ['【场景：戳戳乐】{{user}}在戳你。按性格做出很短的真实反应（15 字以内），配合 [expr:x]；被戳太多会生气。'],
      jailbreak: ['反应要很短：15 字以内，配合表情标签。'],
    },
    added: ['pokeHand', 'pokeMouth', 'pokeRub', 'pokeLevelPure', 'pokeLevelFlirt', 'pokeLevelBold', 'sceneTask'],
  },
  {
    // 像素小镇：AI 按世界观写小镇的蓝图（零件见 @app/shared 的 town.ts），程序照着画；
    // 建世界时顺带写（小镇外观），已有的世界可以单独"画小镇"（draw-town），零件表两件任务共用
    id: 'rhythm:town',
    file: 'rhythm.json',
    added: ['townParts', 'townLook', 'drawTown'],
    renamed: { preset: ['节律 · 建世界和排今天', '节律 · 建世界、排今天、画小镇'] },
    // 建世界多写了小镇的蓝图，实测输出 5000–7000 字，4000 容易被截断
    maxTokens: [4000, 6000],
  },
  {
    // 约会只写对话：不写环境、动作的旁白；只有选了动作、[cg:] 心动时刻和结束约会时有一行旁白
    id: 'feature-date:dialogue',
    file: 'feature-date.json',
    replaced: {
      sceneRule: ["【场景：约会】你和{{user}}在约会（在哪、怎么在一起、走到第几段在场景任务里）。像视觉小说一样一段一段推进：\n- 每段 3–6 行，一行一拍：旁白写在（）里，一两句，写环境、动作、神态和你们之间的距离；你说的话写在「」里，口语、有情绪。旁白和台词分行写，不要把一大段挤在一行。\n- 接着{{user}}上一段的选择往下走：{{user}}选了哪种回法、说了什么在场景任务里，你的反应要和那种回法对得上（被顺着会开心或得寸进尺，被逆着会意外、嘴硬或小小地闹别扭，被逗了会吐槽或反击，被撩了会脸红或撩回去），然后让约会往前走一小步（换个地方看看、发生一件小事、聊到一个话题），不要原地打转，不要重复上一段。\n- 地点、天气、时间要对得上：室外下雨就躲雨、撑伞；晚上有夜色和灯光；室内写那个地方该有的东西。\n- 每段结尾另起一行，给{{user}}四个回法不同的选项，每个 20 字以内，用{{user}}的口吻写{{user}}要说的话或要做的事，写法固定：\n[choice:顺着:顺着你的话或心意|逆着:唱反调、拒绝或反着来（不伤人）|皮一下:调皮、开玩笑、逗你|暧昧:撩你、暧昧、让心跳快一点]\n- [cg:画面描述]：只在真正心动、值得留一张图的时刻用（第一次牵手、靠在肩上、对视、意外的近距离……），几段才一次；场景任务里写着\"这一段不要用 [cg:]\"时不用。冒号后面用中文写清楚画面：你在哪、在做什么、什么表情、什么光线，{{user}}最多露出手或肩膀。\n- 不要替{{user}}说话或做决定，不写{{user}}的心理活动；{{user}}没说结束就一直约下去，不要自己收尾、不要说\"今天就到这里\"。"],
      dateStart: ["约会开始了：你们刚到场景任务里写的地方。第一段先用旁白写到达时看到的景象（地点、天气、时间都要对上），再说你的第一句话（期待、害羞或者小小地抱怨一下，按你的性格），引出接下来能一起做的事。结尾照样给四个选项。"],
      dateTurn: ["{{user}}刚做了选择：选了哪种回法、原话是什么，或者没用选项、自己说了什么，都在场景任务里。先接住{{user}}这句话，反应要和那种回法对得上；自己说的就照{{user}}说的内容回。再让约会往前走一小步。结尾给四个新的选项，别和上一段的重复。"],
      dateEnd: ["{{user}}说今天的约会就到这里（走了几段、去过哪、发生过什么在场景任务和聊天记录里）。写最后一段：旁白写分别前的一幕，你说一两句告别的话，具体提到今天约会里的一件小事，说说你的心情，可以约下一次。这一段不给选项，也不用 [cg:]。"],
      jailbreak: ["像视觉小说一样推进约会：旁白写在（）里、台词写在「」里，分行写，一段 3–6 行；结尾给四个选项（顺着、逆着、皮一下、暧昧）。结束约会的那一段不给选项。"],
    },
  },
  {
    // 陪伴学习的图一律正对面（from front, facing viewer），不画侧脸
    id: 'image-study:front',
    file: 'image-study.json',
    replaced: {
      rules: ["规则：\n- tags 顺序：人数（1girl / 1boy）→ 构图与镜头（upper body, cowboy shot, from side, close-up…）→ 表情与动作 → 场景与背景 → 光线、天气、时段 → 氛围。\n- 不要写{{char}}的长相（发色、瞳色、发型、体型），程序会把长相加在最前面。\n- 写了\"服装（程序会加…）\"时不要写任何衣服；没写时按\"{{char}}今天穿\"写衣服的 tags。\n- 不要写画师名和质量词（masterpiece、best quality 之类程序会加）。\n- 画面里只有{{char}}一个人（solo）。\n- 画幅：写了\"画幅\"就照它构图，size 也写它；没写时用竖图 portrait（在手机上竖着看）。"],
      momentSeat: ["这一刻：{{char}}刚在座位上坐下，准备开始学习。上半身或 cowboy shot，正面或斜侧，看向镜头（looking at viewer），像刚和你打完招呼：微笑、轻轻挥手，或者竖起食指比个\"嘘\"。"],
      momentPeek: ["这一刻：你偷偷看了{{char}}一眼。{{char}}没注意到你（\"要画的画面\"里写了{{char}}发现你在看的除外，那就抬头和你对上眼、有点害羞地笑）。从侧面或斜前方，按\"要画的画面\"里{{char}}此刻的状态画：专心时低头看书、写字、托腮；卡住了就皱着眉咬笔头、盯着书；打瞌睡就趴在桌上睡着。不看镜头（looking down / looking away），景深浅一点，像偷拍。"],
      momentMine: ["这一刻：画的是{{char}}自己那边——{{char}}在自己的书桌前学习，{{user}}隔着屏幕陪着（画面里没有{{user}}）。像连线时摄像头从正面或斜前方拍到的样子：低头写字、看书或看电脑屏幕，专心但放松；桌上的东西和环境按\"要画的画面\"里{{char}}的人设来（学什么、爱好、在哪儿学）。这一张例外：外观 tags 是空的时候，按人设写{{char}}的性别和长相（人设没写的就写得普通、不出挑），tags 以人数开头（1boy 或 1girl）；外观 tags 给了就不要再写长相。"],
    },
  },
  {
    // 哄睡改版（连麦 / 故事 / 场景三种全屏画面）：睡前故事可以点题材、说一句"换一个科幻的"
    id: 'feature-sleep:genre',
    file: 'feature-sleep.json',
    replaced: { sleepStory: ["这一次给{{user}}讲一个睡前故事（这次的要求在场景任务里）。第一行只写《故事名》，换行后开始讲。300–500 字，用你自己的口吻讲给{{user}}听：句子短、节奏慢、画面安静温柔，没有冲突、惊险和反转；可以带一点你们之间的小事；越讲越轻，结尾慢慢收住，让人想睡。不写动作描写和括号，不提问。"] },
  },
  {
    // 角色自己发的帖：画面里没有她（只拍吃的、东西）时写 no humans，程序也不再加她的长相（原来照加，人被硬塞在画面边上）；
    // 有她时按自拍 / 别人帮拍构图，她是主角；冷门的吃的写出外形，容易画混的写进 negative
    id: 'image-community:no-humans',
    file: 'image-community.json',
    replaced: {
      rules: ["规则：\n- tags 顺序：人数（no humans / 1girl / 1boy…）→ 构图与镜头（from above, close-up, still life, pov…）→ 主体（食物、物件、人物的表情和动作）→ 场景与背景 → 光线、时段 → 氛围。\n- 食物、物件、风景这类画面用 no humans；食物写清楚是什么、装在什么里、冒不冒热气（food focus, steam…）。\n- 画面描述很短时，补上合适的构图、背景和光线，让画面完整。\n- 不要写画师名和质量词（masterpiece、best quality 之类程序会加）。\n- 画幅按内容选：俯拍的一桌菜、一碗面用 square，竖着拍的街景、人物用 portrait，横着拍的风景用 landscape。"],
      communityMember: ["这一帖是{{char}}自己发的：画面里有{{char}}时，{{char}}的长相（发色、瞳色、发型、体型）程序会加在最前面，tags 里不要再写，按\"要画的画面\"写{{char}}的表情、动作、服装和场景（1girl 或 1boy 按{{char}}的性别）；画面里只有东西和场景、没有{{char}}时用 no humans，并在 negative 里写 1girl, 1boy。"],
    },
  },
  {
    // 约会的图：到达只画她一个人，之后可以是单人图也可以是你和她两个人同框（你按人设的外观 tags、立绘的 Vibe 入画）；
    // [cg:] 里可以写你们俩在画面里的样子。改过这几块的也强制换成新的一次，不然旧规则（只画她一个人）会挡住双人图
    id: 'image-date:duo',
    file: 'image-date.json',
    forced: { blocks: ['main', 'rules', 'momentArrive', 'momentHighlight', 'momentKeepsake', 'imageCharacters'], description: true },
  },
  {
    id: 'feature-date:duo-cg',
    file: 'feature-date.json',
    forced: { blocks: ['sceneRule'] },
  },
  {
    id: 'image-date:duo-actions',
    file: 'image-date.json',
    added: ['duoRules'],
  },
  {
    // 心跳、陪伴学习、一起吃饭：连线画她一个人，坐在她旁边画你和她两个人同框（你入画时多一个 duo，这块只在那时发）
    id: 'image-scenes:visit-duo',
    files: ['image-heart-ambient.json', 'image-heart-eyes.json', 'image-heart-intimate.json', 'image-study.json', 'image-meal.json'],
    added: ['duoScene'],
  },
  {
    // 生图设置里的"服装参考"关着时（类型多一个 outfit-free）：不给她今天那套、你常穿的那套，衣服由模型按画面自己设计
    id: 'image:outfit-free',
    files: ['image.json', 'image-date.json', 'image-study.json', 'image-meal.json', 'image-sleep.json', 'image-heart-ambient.json', 'image-heart-eyes.json', 'image-heart-intimate.json', 'image-workshop.json', 'image-community.json', 'image-game-kingdom.json'],
    added: ['outfitFree'],
  },
  {
    // 心跳的双人图：去掉写死的"坐在旁边、并肩坐着、靠在肩上、依偎、对视"和构图，姿势、距离只照对话；本机那块还是旧的默认内容就跟上
    id: 'image-heart:duo-follow-chat',
    files: ['image-heart-ambient.json', 'image-heart-eyes.json', 'image-heart-intimate.json'],
    renamed: { blocks: { duoScene: ['双人 · 坐在旁边（你入画时才发）', '双人（你入画时才发）'] } },
    replaced: { duoScene: ["这一次{{user}}就坐在{{char}}旁边：画双人图，{{char}}和{{user}}两个人同框。照\"{{user}}可以入画\"那里的写法分别写 char### 和 user###；image### 写总人数（按两个人的性别写 1girl, 1boy 这类，不写 solo）、整体构图（第三人称镜头）、场景和光线，每个人的表情、动作、服装写进各自那一行。规则里\"画面里只有{{char}}一个人（solo）\"这一条这次不算，其余照旧：两个人挨得很近（并肩坐着、靠在肩上、依偎、对视），距离和表情按\"要画的画面\"和最近的对话；两个人都是成年人。竖图里两个人都放在中间偏上。", "这一次{{user}}就坐在{{char}}旁边：画双人图，{{char}}和{{user}}两个人同框。照\"{{user}}可以入画\"那里的写法分别写 char### 和 user###；image### 写总人数（按两个人的性别写 1girl, 1boy 这类，不写 solo）、整体构图（第三人称镜头）、场景和光线，每个人的表情、动作、服装写进各自那一行。规则里\"只有{{char}}一个人入镜\"和\"镜头是{{user}}的眼睛（pov）\"这次不算：换成第三人称的近景（upper body 或 cowboy shot），把两个人都拍进去，离得很近（并肩坐着、靠在肩上、依偎、额头相抵），{{char}}看着{{user}}（looking at another）；两个人都是成年人。竖图里两个人都放在中间偏上。", "这一次{{user}}就坐在{{char}}旁边：画双人图，{{char}}和{{user}}两个人同框。照\"{{user}}可以入画\"那里的写法分别写 char### 和 user###；image### 写总人数（按两个人的性别写 1girl, 1boy 这类，不写 solo）、整体构图（第三人称镜头）、场景和光线，每个人的表情、动作、服装写进各自那一行。规则里\"画面里只有{{char}}一个人（solo）\"这一条这次不算，其余照旧：两个人挨得很近（并肩坐着、靠在肩上、依偎、对视），姿势和距离照对话里发生到哪一步来画；两个人都是成年人。竖图里两个人都放在中间偏上。"] },
  },
  {
    // 副对话的主动卡片多了"一起休息"：[rest:午睡]
    id: 'secondary:card-rest',
    file: 'feature-secondary.json',
    replaced: { cardRules: ["你可以像真人一样主动发起一些事：分享歌、打电话、约{{user}}一起学习、看片、玩游戏、运动，陪{{user}}入睡，或者一起看看平行时空里的安排。做法是在你那句话后面夹带一个隐藏标签，程序会把它变成卡片，{{user}}点一下就能和你一起做。\n- 只在聊到相关的事、气氛合适时用；一次回复最多发一张卡，不要每条都发，也不要连着几条都约。\n- 先用你自己的话自然地说出来（例如\"要不要一起听这首？\"），标签跟在这句话后面。\n- 按下面各块的格式写标签；所有主动卡片模块和游戏都可用。\n- {{user}}说下次、没空时别追着约，换个话题。"] },
    added: ['cardRest'],
  },
  {
    // 副对话的主动卡片多了"共同的家"：[home:洗衣服]；画法那几行只跟着 [cg:] 写、两头的 ### 都写
    id: 'secondary:card-home',
    file: 'feature-secondary.json',
    replaced: {
      cardRules: ["你可以像真人一样主动发起一些事：分享歌、打电话、约{{user}}一起学习、看片、玩游戏、运动，陪{{user}}入睡、一起歇会儿，或者一起看看平行时空里的安排。做法是在你那句话后面夹带一个隐藏标签，程序会把它变成卡片，{{user}}点一下就能和你一起做。\n- 只在聊到相关的事、气氛合适时用；一次回复最多发一张卡，不要每条都发，也不要连着几条都约。\n- 先用你自己的话自然地说出来（例如\"要不要一起听这首？\"），标签跟在这句话后面。\n- 按下面各块的格式写标签；所有主动卡片模块和游戏都可用。\n- {{user}}说下次、没空时别追着约，换个话题。"],
      decisions: ["主动卡片：照上面主动卡片那几块的写法，先用{{char}}的话自然地说一句，标签跟在后面；只用本轮可用标签里有的，一次最多一张。{{user}}明确想要的（想听歌、想打电话、想一起学习……）这一轮就发。\n配图：本轮可用标签有 cg、生图已接通时，{{user}}想看{{char}}（照片、自拍、现在的样子），或者眼前的画面值得让{{user}}看到时，写 [cg:中文画面描述]，写清楚谁、在哪、在做什么、什么光线；一次最多一张。\n要指定这张图的画法时，在 [cg:] 后面另起一行写下面几行（### 和它前面的英文词别改，程序按它读，读完会去掉，{{user}}看不到）：\nmode###画什么###\nuse###生图用途###\nmoment###时刻###\nmodel###生图模型###\n只写输入里列出来的值，用不上的那行不写，都不写就按默认画。"],
    },
    added: ['cardHome'],
  },
  {
    // 副对话的主动卡片多了"心跳"：[heart]
    id: 'secondary:card-heart',
    file: 'feature-secondary.json',
    replaced: { cardRules: ["你可以像真人一样主动发起一些事：分享歌、打电话、约{{user}}一起学习、看片、玩游戏、运动，陪{{user}}入睡、一起歇会儿，叫{{user}}回家一起把家务做了，或者一起看看平行时空里的安排。做法是在你那句话后面夹带一个隐藏标签，程序会把它变成卡片，{{user}}点一下就能和你一起做。\n- 只在聊到相关的事、气氛合适时用；一次回复最多发一张卡，不要每条都发，也不要连着几条都约。\n- 先用你自己的话自然地说出来（例如\"要不要一起听这首？\"），标签跟在这句话后面。\n- 按下面各块的格式写标签；所有主动卡片模块和游戏都可用。\n- {{user}}说下次、没空时别追着约，换个话题。"] },
    added: ['cardHeart'],
  },
  {
    // 对话预设多了可选的正则"主对话不出卡片 · …"（默认关，想去掉哪种就开哪条）：自带的三个按文件加，复制、导入的对话预设也加
    id: 'chat:card-regex',
    files: ['chat-daily.json', 'chat-stage.json', 'chat-call.json'],
    regexAdded: CARD_REGEX_IDS,
    categories: ['chat'],
  },
  {
    // 建世界时地点也能写"休息"（散步的公园、泡温泉的地方……）
    id: 'rhythm:build-world-rest',
    file: 'rhythm.json',
    replaced: { buildWorld: ["这次的任务：建世界。从下面的角色卡和世界书里找出{{char}}住在哪、在哪读书或工作、常去哪些地方、身边有谁，写出{{char}}的小世界：\n- 地点 5–10 个，分三片：home 住处（至少一个，第一个是{{char}}住的地方）、campus 读书或工作的地方、city 常去的地方。名字用角色卡世界观里的叫法，6 个字以内。\n- 每个地点写 backdrop，按下面“这次的任务”中提供的背景素材库选择具体地点类型；可选 backgroundSet 固定一个素材系列（照抄系列 id），时段由程序自动切换。blurb 里写清场所用途、时代和风格，尽量用已有素材里最接近的系列。\n- 每个地点写在那里能和{{user}}一起做的事 activities，scene 只能从这些里选：study 陪伴学习 / read 一起看书 / meal 一起吃饭 / exercise 健身 / watch 一起看片 / game 一起游戏（海龟汤、真心话大冒险） / date 约会 / music 一起听歌 / sleep 哄睡 / poke 戳戳乐；label 是在这个地点的说法（例如在咖啡店学习写\"一起自习\"）。\n- 身边的人：角色卡和世界书里提到的家人、室友、同学、同事、朋友，写名字、和{{char}}的关系、出处或一句话。没提到的不要编。\n- 作息模板：从 00:00 排到 24:00，一段接一段、不重叠，写几点到几点、在哪（写地点的 key）、在做什么（6 个字以内）；不能挪的事（固定的课、训练、班）写 \"fixed\": true。\n- 三餐习惯：早饭、午饭、晚饭一般吃什么。\n- 衣柜：4–8 套，至少有日常 daily、运动 sport、睡衣 sleep 各一套，可以有约会 date；每套写中文名和 NovelAI 的英文 tags（只写衣服、鞋、配饰，不写长相）。设定里写了{{char}}常穿什么的，照设定写。\n- 手头的事：{{char}}最近在忙的一件具体的事（陪伴学习时{{char}}的小目标）。\n输出格式：\n{\"name\": \"小世界的名字\", \"blurb\": \"一句话介绍\", \"areas\": {\"home\": \"住处这一片叫什么\", \"campus\": \"读书或工作的那一片叫什么\", \"city\": \"常去的那一片叫什么\"}, \"homeKey\": \"住处的 key\", \"locations\": [{\"key\": \"英文小写 key\", \"name\": \"名字\", \"area\": \"home|campus|city\", \"indoor\": true, \"backdrop\": \"bedroom\", \"backgroundSet\": \"MC-bedroom/卧室/窗边床铺\", \"blurb\": \"一句话\", \"activities\": [{\"scene\": \"study\", \"label\": \"一起自习\"}]}], \"people\": [{\"name\": \"名字\", \"relation\": \"关系\", \"note\": \"出处或一句话\"}], \"schedule\": [{\"from\": \"00:00\", \"to\": \"07:30\", \"at\": \"地点 key\", \"status\": \"睡觉中\", \"fixed\": false}], \"meals\": {\"breakfast\": \"\", \"lunch\": \"\", \"dinner\": \"\"}, \"wardrobe\": [{\"kind\": \"daily|sport|sleep|date\", \"name\": \"中文名\", \"tags\": \"英文 tags\"}], \"task\": \"手头的事\"}"] },
  },
  {
    // 优化小世界：地点、布局、作息不动，只给已有的地点补上还没写的能一起做的事（老世界补上新加的休息之类）
    id: 'rhythm:refine-world',
    file: 'rhythm.json',
    added: ['refineWorld'],
    renamed: { description: ['导入角色后"建世界"一次（地点、身边的人、作息模板、三餐习惯、衣柜，和像素小镇的样子），之后每天"排今天"（作息、三餐、穿着、手头的事）；"画小镇"只按世界观重画像素小镇，地点和作息不动。各个任务和穿着的两种做法按触发条件只发这次要做的那几块；程序会检查作息有没有盖满一天、地点在不在Ta的世界里、固定的事有没有被挪；小镇只能用"小镇零件"里的值，认不出的交给程序的默认。', '导入角色后"建世界"一次（地点、身边的人、作息模板、三餐习惯、衣柜，和像素小镇的样子），之后每天"排今天"（作息、三餐、穿着、手头的事）；"画小镇"只按世界观重画像素小镇，地点和作息不动；"优化小世界"也不动地点、布局和作息，只给地点补上还没写的能一起做的事（比如新加的场景）。各个任务和穿着的两种做法按触发条件只发这次要做的那几块；程序会检查作息有没有盖满一天、地点在不在Ta的世界里、固定的事有没有被挪；小镇只能用"小镇零件"里的值，认不出的交给程序的默认。'] },
  },
  {
    // 去掉凭空加的限制：网友发帖写配图画面时要求"尽量只有东西和场景，不出现具体的人脸"，网友的配图全都没有人。
    // 只删这一句，块里别的地方你改过也照删；复制、导入的社媒预设里有这一句也删
    id: 'social-community:netizen-people',
    file: 'social-community.json',
    patched: { postFields: [['网友的帖子画面里尽量只有东西和场景，不出现具体的人脸。', '']] },
    categories: ['social'],
  },
  {
    // 生图那边同一条限制：网友的帖子"尽量不画人（no humans），有人也只画不露脸的手、背影"。
    // 换成画面里有人就照着画、人的长相写进 tags（网友没有外观 tags）；只换这一句，复制、导入的生图预设里有这一句也换。
    // 预设说明（不发给模型）里"网友的帖子像随手拍的照片（吃的、东西、场景）"也跟着换
    id: 'image-community:netizen-people',
    file: 'image-community.json',
    patched: { communityNetizen: [[
      '上面的"角色"只是发帖的网友，不在画面里。尽量不画人（no humans）；"要画的画面"里明确写了有人时，只写成不露脸的局部（手、背影）。',
      '上面的"角色"是发帖的网友。"要画的画面"里有人就照着画，人数（1girl、1boy、2girls……）、长相、衣服、表情、动作都写进 tags。',
    ]] },
    categories: ['image'],
    forced: { blocks: [], description: true },
  },
  {
    // 副对话改成等主回复写完再写：主回复接在聊天记录最后交给它，卡片、配图参考主回复来写（以前和主回复同时写，看不到主回复）。
    // 没改过的三块和预设说明换成新的；"副对话任务"改过的、复制出来的副对话预设，也把"同时在写，你看不到它"那句换掉，不然和现在的做法对不上
    id: 'secondary:after-main',
    file: 'feature-secondary.json',
    renamed: { description: ["与主对话并行：接在回复末尾发主动卡片、配图，并完成你写的其他任务。直接输出正文和隐藏标签（不是 JSON），配图的画法另起一行写 mode###…### 这几行。主动卡片的写法在这个预设自己的块里，主动卡片模块和游戏默认全部可用，预设本身不用开世界书。", "等主回复写完再写：主回复接在聊天记录最后，参考它在回复末尾发主动卡片、配图，并完成你写的其他任务。直接输出正文和隐藏标签（不是 JSON），配图的画法另起一行写 mode###…### 这几行。主动卡片的写法在这个预设自己的块里，主动卡片模块和游戏默认全部可用，预设本身不用开世界书。"] },
    replaced: {
      main: ["你是{{char}}。这一轮{{char}}给{{user}}的回复正文由主对话同时在写，你看不到它；你只写接在那条回复末尾的一小段：要不要发一张主动卡片、要不要配一张图，以及下面\"其他任务\"里要做的事。\n用{{char}}的口吻写，直接输出要接上去的话和隐藏标签，不重复回答{{user}}这句话，也不再写一遍回复正文。这一轮没有要接上去的就什么都不输出。"],
      decisions: ["主动卡片：照上面主动卡片那几块的写法，先用{{char}}的话自然地说一句，标签跟在后面；只用本轮可用标签里有的，一次最多一张。{{user}}明确想要的（想听歌、想打电话、想一起学习……）这一轮就发。\n配图：本轮可用标签有 cg、生图已接通时，{{user}}想看{{char}}（照片、自拍、现在的样子），或者眼前的画面值得让{{user}}看到时，写 [cg:中文画面描述]，写清楚谁、在哪、在做什么、什么光线；一次最多一张。\n要指定这张图的画法时，在 [cg:] 后面另起一行写下面几行（### 和它前面的英文词别改，程序按它读，读完会去掉，{{user}}看不到）：\nmode###画什么###\nuse###生图用途###\nmoment###时刻###\nmodel###生图模型###\n只写输入里列出来的值，用不上的那行不写，都不写就按默认画；每行两头的 ### 都要写。这一轮没写 [cg:] 就一行都不写。"],
      format: ["直接输出要接在回复末尾的话和隐藏标签（要指定配图画法时再加上 mode### 那几行），不要 JSON、不要代码块、不要解释。这一轮既不发卡片也不配图，也没有其他任务要做时，什么都不输出。"],
    },
    patched: { main: [['这一轮{{char}}给{{user}}的回复正文由主对话同时在写，你看不到它；', '这一轮{{char}}给{{user}}的回复正文主对话已经写好了，就是聊天记录里最后那条{{char}}的消息；']] },
    categories: ['feature'],
  },  {
    // 经济（§9.18）：用户的经济、角色的经济、共同存钱罐三个程序填充块（放在"家务和健康"后面）和"经济：你怎么反应"，加上就开着；
    // 别的内容一个字不动。复制、导入的同类预设见 upgradeSeeded 里的 economy:other-presets
    id: 'economy:chat',
    files: [
      "chat-call.json",
      "chat-daily.json",
      "chat-stage.json",
      "feature-date.json",
      "feature-escape.json",
      "feature-exercise.json",
      "feature-game-decor.json",
      "feature-game-flight-bold.json",
      "feature-game-flight.json",
      "feature-game-truthdare.json",
      "feature-game-workshop.json",
      "feature-game.json",
      "feature-heart-voice.json",
      "feature-heart.json",
      "feature-home.json",
      "feature-meal.json",
      "feature-music.json",
      "feature-poke.json",
      "feature-read.json",
      "feature-rest.json",
      "feature-sleep-scene.json",
      "feature-sleep.json",
      "feature-study.json",
      "feature-watch.json",
      "proactive.json"
    ],
    added: ['userEconomy', 'charEconomy', 'piggyBank', 'economyRules'],
  },
  {
    // 健康计划的"用户的经济"程序填充块和"经济：照预算排饭"，加上就开着；别的内容一个字不动
    id: 'economy:health',
    file: 'health.json',
    added: ['healthEconomy', 'healthEconomyRules'],
  },
  {
    // 节律排今天的"角色的经济"程序填充块和"经济：排今天照Ta的经济来"，加上就开着；别的内容一个字不动
    id: 'economy:rhythm',
    file: 'rhythm.json',
    added: ['rhythmEconomy', 'rhythmEconomyRules'],
  },
  {
    // 主动消息跟着今天的安排（你的事快开始了、Ta要去做事了）：怎么说写在这两块里，按规则触发，加上就开着；别的内容一个字不动
    id: 'proactive:agenda',
    file: 'proactive.json',
    added: ['planStart', 'herStart'],
  },
  {
    // 平行时空：你勾掉一件事时Ta在那一项下面回一句、每天第一次打开时陪你看今天、照你说的改今天，加上就开着；说明还是旧的时跟着换
    id: 'parallel:cheer-checkin',
    file: 'parallel.json',
    added: ['cheerTask', 'checkinTask', 'adjustTask'],
    renamed: {
      description: [
        '平行时空用：Ta看着你们俩今天的安排给你留言（云端每天在随机的时间留）、回你的留言；你请Ta改今天的日程时，Ta按自己的性格和安排决定答不答应、改成什么样。三件任务按触发条件只发这次要做的那一块；留言的分寸、改日程的规矩写在"规则"和各任务块里，可以改；输出格式里的字段名别改，程序按它读。',
        '平行时空用：Ta看着你们俩今天的安排给你留言（云端每天在随机的时间留）、回你的留言；你请Ta改今天的日程时，Ta按自己的性格和安排决定答不答应、改成什么样。你勾掉一件事时Ta在那一项下面回一句；每天第一次打开时Ta陪你看一眼今天，你说想怎么改，Ta照着写出改法。几件任务按触发条件只发这次要做的那一块；留言的分寸、改日程的规矩写在"规则"和各任务块里，可以改；输出格式里的字段名别改，程序按它读。',
      ],
    },
  },
  {
    // 看一眼今天的快捷按钮：每行一个，点了就当你说了这句；不发给模型，加上就开着
    id: 'parallel:checkin-quick',
    file: 'parallel.json',
    added: ['checkinQuick'],
  },
  {
    // 说话像真人发微信：拆成几条短消息、先有反应、聊完就收（§9.19）；回复长度改成几条短消息，每条之间空一行（气泡按空行分开）
    id: 'chat-daily:talk-style',
    file: 'chat-daily.json',
    added: ['talkStyle'],
    replaced: { jailbreak: ['保持角色，不要跳出扮演。回复长度跟随对话节奏，日常聊天一般 1-3 句。'] },
  },
  {
    id: 'proactive:talk-style',
    file: 'proactive.json',
    added: ['talkStyle'],
    replaced: { jailbreak: ['这是你主动发起的消息：像发微信一样，一到两句，口语，可以用表情标签；不要提到上面的说明。'] },
  },  {
    // 学业：作品集和传记由 AI 写（academics-write，"写作品集和传记"的三块和作品集、传记两块程序填充，加上就开着）；
    // 收集、照你给的填不再写作品集（任务、规则、输出格式还是旧的默认内容时换成新的）；写证明要长一点，回复长度 6000 → 8000
    id: 'academics:write',
    file: 'academics.json',
    added: ['writeTask', 'writeRules', 'writeFormat', 'academicsWorks', 'academicsBio'],
    replaced: {
      main: ["你在帮{{user}}管学业：这学期的课，每门课下面的作业、考试、project（截止日期、包括什么、开头那一题、讲义 / 教材位置、要几天、做了多少），{{user}}的大目标和要经过的几站（数学家之路），作品集（{{user}}证出来的东西）。{{user}}懒得自己填，你替{{user}}填。只输出一个 JSON 对象，不要任何其他文字。"],
      scanTask: ["这一次：下面是程序从 App 里收集到的东西（人设、Ta们知道的你、记忆、最近的聊天里{{user}}说的话、陪伴学习和一起看书的记录、日程计划、平行时空、Google 日历、Canvas 上的课和作业）。从里面找出和学业有关的：新冒出来的课、作业、考试、project 和截止日期；哪一项做了多少、做完了没有（聊天里说做完了、交了，陪伴学习里那项任务勾掉了）；{{user}}证出来的东西；大目标和要走的路有没有说变了。和\"现在填着的学业\"比，只写要加的和要改的；已经填对了的不写。什么都没找到时 courses 写空数组。"],
      rules: ["规则：\n- 编号：\"现在填着的学业\"里课写作 C1、C2，课下面的项写作 C1.1、C1.2。改已有的课或项时写它的 id，只写要改的字段；新加的不写 id。\n- due：真截止，YYYY-MM-DD。只写材料里有的日期；\"下周五\"\"这周日\"按\"今天\"换算。找不到截止日期的项不加。\n- title：作业、考试或 project 的名字，照原样写（\"Problem Set 6\"\"期中考试\"\"期末 project\"）。scope：这一项的全部内容，照原样写（\"第 2–5 题\"\"第 1–6 章\"）。first：开头那一题或那一节，题目原文照抄。ref：讲义 / 教材里对应的位置（\"讲义 §3.2\"\"Rudin 第 7 章\"）。\n- days：照这项的分量估计要几天的功夫（整数，一般作业 2–4 天，考试复习 5–10 天，project 按要求）。progress：做了多少（0–1）；看得出做完了写 done: true。\n- 课：name 写课程名或课号；和已有的是同一门课时用它的 id，不要另加一门。incomplete：这门课是 Incomplete、要补完时写 true。\n- goal、road：只在{{user}}明确说了大目标、要经过的几站时写。road.stops 是从头到尾的几站（含走过的），road.now 是现在在第几站（从 0 数）。\n- proofs：{{user}}说证出来了什么（定理、命题、习题）时写一条：title（证出来的是什么）、date（哪天，YYYY-MM-DD）、from（哪门课、哪次作业，不知道就空着）。作品集里已有的不写。\n- why：一句话，从哪看到的（\"12/3 聊天里说……\"\"日程计划里周四……\"\"你粘的大纲\"），给{{user}}看。\n- canvas：材料里有 Canvas 时，Canvas 上的课写它的 Canvas 编号（\"course:123\"），作业和日历上的事写它的编号（\"assignment:456\"\"event:789\"）；Canvas 里标着已填的用那个 id 改，不要另加。截止日期和交没交以 Canvas 为准。日历上的事只收考试、quiz、presentation 这类要准备的，不收上课、office hours。\n- 不编：材料里没有的课、作业、日期一律不写。"],
      format: ["输出格式：\n{\"note\": \"一两句：看到了什么、改了哪些\", \"goal\": {\"text\": \"大目标\", \"why\": \"…\"}, \"road\": {\"stops\": [\"第一年全 A\", \"资格考\", \"找到导师\"], \"now\": 0, \"why\": \"…\"}, \"courses\": [{\"id\": \"C1\", \"canvas\": \"course:123\", \"name\": \"Real Analysis\", \"incomplete\": false, \"why\": \"…\", \"items\": [{\"id\": \"C1.2\", \"canvas\": \"assignment:456\", \"title\": \"Problem Set 6\", \"due\": \"2026-12-12\", \"scope\": \"第 2–5 题\", \"first\": \"…\", \"ref\": \"讲义 §3.2\", \"days\": 3, \"progress\": 0.4, \"done\": false, \"why\": \"…\"}]}], \"proofs\": [{\"title\": \"…\", \"date\": \"2026-12-03\", \"from\": \"…\", \"why\": \"…\"}]}\n不改的字段、不改的课和项都不写；不是 Canvas 上的课和项不写 canvas；goal、road 不改时整个不写；没有要加的作品时 proofs 写空数组。"],
    },
    renamed: { description: ["学业页的\"AI 帮你填\"用：从程序里收集（打开学业页时到点自己看，或者点\"从程序里收集\"）、照你随口说的和粘进来的大纲填、加一项时补全空着的，三件任务按触发条件只发这次的那一块。收集哪些地方就是下面那些程序填充块：关掉哪块，程序就不去收集那块（例如关掉\"Google 日历\"就不读日历，关掉\"Canvas\"就不连 Canvas）；能挪位置。规则可以改；输出格式里的字段名别改，程序按它读。", "学业页用：\"AI 帮你填\"（从程序里收集：打开学业页时到点自己看，或者点\"从程序里收集\"；照你随口说的和粘进来的大纲填；加一项时补全空着的），和写作品集、传记（收集完、照你给的填完接着写，也能在作品集和传记里点\"让 AI 接着写\"）。四件任务按触发条件只发这次的那几块。收集哪些地方就是下面那些程序填充块：关掉哪块，程序就不去收集那块（例如关掉\"Google 日历\"就不读日历，关掉\"Canvas\"就不连 Canvas）；能挪位置。规则和写法可以改；输出格式里的字段名别改，程序按它读。"] },
    maxTokens: [6000, 8000],
  },
  {
    // 学业（§9.19 第 5 条）：她看出你开始摆烂。"学业"程序填充块（你的课和她今天留意到的）和"学业：你对你的期待"，加上就开着；别的内容一个字不动
    id: 'study:watch',
    files: ['chat-daily.json', 'chat-call.json', 'proactive.json'],
    added: ['study', 'studyRules'],
  },
  {
    // 主动消息：看出你开始摆烂了当天来找你（study-slack 规则），你说过的事到日子了等着看结果（followup 规则），加上就开着
    id: 'proactive:study-slack',
    file: 'proactive.json',
    added: ['studySlack', 'followupRules'],
  },
  {
    // 学业第 1 条：欠着作业去玩时第一下就来（app-open）、玩完了拉你去书桌（app-close），加上就开着
    id: 'proactive:app-use',
    file: 'proactive.json',
    added: ['appOpen', 'appClose'],
  },
  {
    // 一起观影：散场时还欠着作业，她评完拉你去书桌（"学业"那一块只在这时发）
    id: 'watch:owing',
    file: 'feature-watch.json',
    added: ['study', 'watchOwing'],
  },
  {
    // 学业第 2 条：锁手机前她困了想打电话（lock-soon），早上把锁屏密码带给你（lock-morning），加上就开着
    id: 'proactive:lock',
    file: 'proactive.json',
    added: ['lockSoon', 'lockMorning'],
  },
  // 块名里写死的"她"换成 Ta（角色可能是他、她或者 Ta）
  {
    id: 'pronoun:block-names:chat-call',
    file: 'chat-call.json',
    renamed: { blocks: { "study": ["学业（程序填你的课和她今天留意到的）", "学业（程序填你的课和Ta今天留意到的）"], "studyProofRules": ["学业：你做出来了，她看", "学业：你做出来了，Ta看"] } },
  },
  {
    id: 'pronoun:block-names:chat-daily',
    file: 'chat-daily.json',
    renamed: { blocks: { "study": ["学业（程序填你的课和她今天留意到的）", "学业（程序填你的课和Ta今天留意到的）"], "studyProofRules": ["学业：你做出来了，她看", "学业：你做出来了，Ta看"] } },
  },
  {
    id: 'pronoun:block-names:feature-watch',
    file: 'feature-watch.json',
    renamed: { blocks: { "study": ["学业（程序填你的课和她今天留意到的）", "学业（程序填你的课和Ta今天留意到的）"] } },
  },
  {
    id: 'pronoun:block-names:image-heart-ambient',
    file: 'image-heart-ambient.json',
    renamed: { blocks: { "capHeartRemote": ["要画的画面 · 连线时她在哪", "要画的画面 · 连线时Ta在哪"], "capHeartRemoteNoPlace": ["要画的画面 · 连线时（不知道她在哪）", "要画的画面 · 连线时（不知道Ta在哪）"] } },
  },
  {
    id: 'pronoun:block-names:image-heart-eyes',
    file: 'image-heart-eyes.json',
    renamed: { blocks: { "capHeartRemote": ["要画的画面 · 连线时她在哪", "要画的画面 · 连线时Ta在哪"], "capHeartRemoteNoPlace": ["要画的画面 · 连线时（不知道她在哪）", "要画的画面 · 连线时（不知道Ta在哪）"] } },
  },
  {
    id: 'pronoun:block-names:image-heart-intimate',
    file: 'image-heart-intimate.json',
    renamed: { blocks: { "capHeartRemote": ["要画的画面 · 连线时她在哪", "要画的画面 · 连线时Ta在哪"], "capHeartRemoteNoPlace": ["要画的画面 · 连线时（不知道她在哪）", "要画的画面 · 连线时（不知道Ta在哪）"] } },
  },
  {
    id: 'pronoun:block-names:image-meal',
    file: 'image-meal.json',
    renamed: { blocks: { "capMealTableHerFood": ["要画的画面 · 对面 · 她吃的", "要画的画面 · 对面 · Ta吃的"], "capMealTableHerFoodBring": ["要画的画面 · 对面 · 她吃的（带她出门时）", "要画的画面 · 对面 · Ta吃的（带Ta出门时）"], "capMealTogetherHerFood": ["要画的画面 · 共同吃饭 · 她吃的", "要画的画面 · 共同吃饭 · Ta吃的"], "capMealTogetherHerFoodBring": ["要画的画面 · 共同吃饭 · 她吃的（带她出门时）", "要画的画面 · 共同吃饭 · Ta吃的（带Ta出门时）"], "capMealSoloHerPlace": ["要画的画面 · 各吃各的 · 她在哪", "要画的画面 · 各吃各的 · Ta在哪"], "capMealSoloHerNoPlace": ["要画的画面 · 各吃各的 · 她在哪（不知道时）", "要画的画面 · 各吃各的 · Ta在哪（不知道时）"], "capMealSoloHerStatus": ["要画的画面 · 各吃各的 · 她在做什么", "要画的画面 · 各吃各的 · Ta在做什么"], "capMealSoloHerFood": ["要画的画面 · 各吃各的 · 她在吃什么", "要画的画面 · 各吃各的 · Ta在吃什么"], "capMealSoloHerFoodBring": ["要画的画面 · 各吃各的 · 她在吃什么（带她出门时）", "要画的画面 · 各吃各的 · Ta在吃什么（带Ta出门时）"], "capMealMineVisit": ["要画的画面 · Ta那边 · 你坐在她旁边", "要画的画面 · Ta那边 · 你坐在Ta旁边"], "capMealMineVisitFood": ["要画的画面 · Ta那边 · 你坐在她旁边吃的", "要画的画面 · Ta那边 · 你坐在Ta旁边吃的"] } },
  },
  {
    id: 'pronoun:block-names:image-sleep',
    file: 'image-sleep.json',
    renamed: { blocks: { "capSleepSaid": ["要画的画面 · 她刚说的话", "要画的画面 · Ta刚说的话"] } },
  },
  {
    id: 'pronoun:block-names:image-study',
    file: 'image-study.json',
    renamed: { blocks: { "capStudyDozing": ["要画的画面 · 她睡着了", "要画的画面 · Ta睡着了"], "capStudyStuck": ["要画的画面 · 她卡住了", "要画的画面 · Ta卡住了"], "capStudyFocusGoal": ["要画的画面 · 她在专心做手头的事", "要画的画面 · Ta在专心做手头的事"], "capStudyFocusPlain": ["要画的画面 · 她在专心学习", "要画的画面 · Ta在专心学习"], "capStudyVisit": ["要画的画面 · 你坐在她旁边", "要画的画面 · 你坐在Ta旁边"], "capStudyBring": ["要画的画面 · 她坐在你对面", "要画的画面 · Ta坐在你对面"], "capStudyNoticed": ["要画的画面 · 她发现你在看", "要画的画面 · Ta发现你在看"], "capStudyUnnoticed": ["要画的画面 · 她没发现你在看", "要画的画面 · Ta没发现你在看"], "capStudyMineHer": ["要画的画面 · 你这边 · 她隔着屏幕陪着", "要画的画面 · 你这边 · Ta隔着屏幕陪着"] } },
  },
  {
    id: 'pronoun:block-names:proactive',
    file: 'proactive.json',
    renamed: { blocks: { "study": ["学业（程序填你的课和她今天留意到的）", "学业（程序填你的课和Ta今天留意到的）"] } },
  },
  {
    // 学业第 4 条：嘴上在拖、在推、在敷衍，交给角色读聊天、对照今天手上动过的自己认（代码里按字面找词那一套删了）
    id: 'study:dodge-talk',
    files: ['chat-daily.json', 'chat-call.json', 'proactive.json'],
    patched: { studyRules: [["- {{user}}说\"无所谓\"，你当回事：", "- {{user}}嘴上在拖、在推、在敷衍（\"等会儿\"\"明天再说\"，一提作业就换话题，只回一两个字，\"无所谓\"\"随便\"；说\"在学了\"\"学完了\"，\"今天手上动过的\"却对不上），你当回事："], ["今天最该做的那一项，还有你今天留意到的。", "今天最该做的那一项、{{user}}今天手上动过的（App 里记着的，动过的每一样都算数），还有你今天留意到的。"]] },
  },
  {
    // 学业那几块改成角色先动手、用人话写：自己主动提、拉去书桌、到日子先来问、主动要看（原来整块都是你怎么样它才怎么接）
    id: 'study:take-the-lead',
    files: ['chat-daily.json', 'chat-call.json', 'proactive.json'],
    forced: { blocks: ['studyRules', 'studyProofRules', 'studySlack'] },
    renamed: { blocks: { studyRules: ['学业：你对{{user}}的期待', '学业：你怎么管{{user}}的学习'] } },
    patched: { '*': [["照\"学业：你对{{user}}的期待\"那样说话", "照\"你怎么管{{user}}的学习\"那样说话"]] },
  },
  {
    // 学业第 2 条：锁屏密码不再跟着早上那条消息发（聊天记录里一翻就有），早上她只提一句去学业页换
    id: 'proactive:lock-page',
    file: 'proactive.json',
    replaced: { lockMorning: ["【早上把锁屏密码带给{{user}}】{{user}}晚上锁了手机，密码在你这儿。这条消息后面程序会附上密码，你不用写数字，像顺手递过去那样说一句就行，比如\"喏 早上好\"\"密码还你～\"。"] },
  },
  {
    // 学业第 6 条：你记了一笔，她回一句拉你趁热去写（聊天里打"记一笔：…"、学业页点的；快捷指令说的走主动消息），加上就开着
    id: 'study:note',
    files: ['chat-daily.json', 'proactive.json'],
    added: ['studyNote'],
  },
  {
    // 学业第 4 条：你给她看证明、草稿、想到的解法，她先反应、再说具体那一步、再问你怎么想到的；只当观众
    id: 'study:proof',
    files: ['chat-daily.json', 'chat-call.json'],
    added: ['studyProofRules'],
  },
  {
    // 学业第 4 条：你在 App 里勾掉一项、作品集里多了一篇，她马上来看（study-proof 规则）
    id: 'proactive:study-proof',
    file: 'proactive.json',
    added: ['studyProof'],
  },
  {
    // 排今天别天天照抄（模板里那句"手头的事"一抄一个月）：手头的事、空出来的时间做什么、三餐、小事都和最近几天错开，
    // 同一件事做了几天就推进、收尾或换一件。只换这几句，块里别的地方你改过照旧；复制、导入的节律预设里有这几句也换
    id: 'rhythm:no-repeat',
    file: 'rhythm.json',
    categories: ['rhythm'],
    patched: { planDay: [
      ["\"固定\"的事原样保留。\n- 三餐：今天早饭、午饭、晚饭具体吃什么。\n", "\"固定\"的事原样保留。睡觉、吃饭、上课上班这类每天都有的照常；空出来的时间做什么（爱好、消遣、去哪、见谁）每天换一换，别天天同一件。\n- 三餐：今天早饭、午饭、晚饭具体吃什么，别和最近几天一样。\n"],
      ["（陪伴学习时{{char}}的小目标）。\n- events：今天{{char}}那边会发生的一两件小事（番外、主动消息会用），一句话一件。\n", "（陪伴学习时{{char}}的小目标）。模板里那句\"手头的事\"只是建世界时的起点，不是每天都做它；看\"最近几天排过的\"：同一件事已经做了几天，今天要么写出推进到哪一步、做完收尾，要么换一件新的；\"最近一直重复的\"里列出来的别原样照抄。\n- events：今天{{char}}那边会发生的一两件小事（番外、主动消息会用），一句话一件，别和最近几天的重复。\n"]
    ] },
    renamed: { blocks: { rhythmRecent: ['最近几天的作息和穿着', '最近几天排过的（作息、手头的事、三餐、穿着、小事）'] } },
  },
  {
    // 主动消息禁止命令、定罪、监视、贬低的口气：单独一块放在最后（角色卡有后置指令时会顶掉预设那块"后置指令"，写在那里会丢），加上就开着，
    // 复制、导入的主动消息预设也加；待跟进那句"拉你去做"换成约着一起做
    id: 'proactive:tone',
    file: 'proactive.json',
    categories: ['proactive'],
    added: ['proactiveTone'],
    patched: { followupRules: [['还没做，你拉{{user}}去做。', '还没做，就问{{user}}打算几点，约着一起做。']] },
  },
  {
    // 朋友圈同样禁止命令、定罪、监视、贬低的口气（同 proactive:tone）：单独一块放在最后，发朋友圈、评论回复都带，加上就开着；
    // 复制、导入的朋友圈预设也加（社群预设同在"社媒"分类，不加这块）
    id: 'social:tone',
    file: 'social.json',
    categories: ['social'],
    only: isMomentsPreset,
    added: ['socialTone'],
  },
  {
    // 角色在社群里发帖、回你也一样；复制、导入的社群预设也加
    id: 'social-community:tone',
    file: 'social-community.json',
    categories: ['social'],
    only: isCommunityPreset,
    added: ['memberTone'],
  },
];

/** 更新自带内容和所有预设的程序块位置，返回改了的那些。 */
function upgradeSeeded(list: Preset[], done: Set<string>): Preset[] {
  const changed = new Set<Preset>();
  const worldInfoUpgrade = 'preset:world-info-control';
  if (!done.has(worldInfoUpgrade)) {
    done.add(worldInfoUpgrade);
    for (const p of list) {
      const seed = SEEDS.find((s) => s.file === p.seedFile)?.preset;
      if (p.worldInfoEnabled === undefined && seed?.worldInfoEnabled !== undefined) {
        p.worldInfoEnabled = seed.worldInfoEnabled;
        changed.add(p);
      }
    }
  }
  // 主动消息的上下文预算 8000 → 24000（同"陪伴 · 日常"）：角色卡、世界书、记忆重的角色在 8000 里放不下，聊天记录被整段扔掉，
  // 她看不到你们刚聊了什么，有的接口还回空的。预算是上限，放得下的角色不多花；你改过的不动
  const proactiveContextUpgrade = 'proactive:context-24000';
  if (!done.has(proactiveContextUpgrade)) {
    done.add(proactiveContextUpgrade);
    for (const p of list.filter((p) => p.seedFile === 'proactive.json' && p.sampler.contextTokens === 8000)) {
      p.sampler.contextTokens = 24000;
      changed.add(p);
    }
  }
  const callUpgrade = 'chat-call:tasks-only';
  if (!done.has(callUpgrade)) {
    done.add(callUpgrade);
    const seed = SEEDS.find((s) => s.file === 'chat-call.json')?.preset.blocks.find((b) => b.identifier === 'jailbreak');
    for (const p of list.filter((p) => p.seedFile === 'chat-call.json')) {
      const block = p.blocks.find((b) => b.identifier === 'jailbreak');
      if (block && seed && block.content === seed.content && !block.triggers?.length) {
        block.triggers = [...(seed.triggers ?? [])];
        changed.add(p);
      }
    }
  }
  // tagFormatUpgrades：生图的输出从 JSON 换成 image###tags###、控制指令从 JSON 换成照抄原话插 <device>：
  // 输出格式那块强制整块换，别的块里讲到旧写法的那几句强制换句子（程序不再读旧写法）；复制、导入的同类预设按原句跟上

  for (const u of [...SEED_UPGRADES, ...pronounUpgrades as SeedUpgrade[], ...assistantMergeUpgrades as SeedUpgrade[], ...tagFormatUpgrades as SeedUpgrade[]]) {
    if (done.has(u.id)) continue;
    done.add(u.id);
    for (const file of u.files ?? (u.file ? [u.file] : [])) upgradeFile(list, u, file, changed);
    // 自带的已经按文件升级过（原句换过一遍），这里只管复制、导入的（没有 seedFile）
    const copied = (p: Preset) => !p.seedFile && !!u.categories?.includes(p.category) && (!u.only || u.only(p));
    if (u.categories && u.patched) for (const p of list) if (copied(p) && patchBlocks(p, u.patched)) changed.add(p);
    // 复制、导入的：新加的块接在最后
    const addedSeed = u.categories && u.added ? SEEDS.find((s) => s.file === (u.files?.[0] ?? u.file))?.preset : undefined;
    if (addedSeed) for (const p of list) if (copied(p)) for (const id of u.added!) {
      const block = addedSeed.blocks.find((b) => b.identifier === id);
      if (!block || p.blocks.some((b) => b.identifier === id)) continue;
      p.blocks.push(clone(block));
      changed.add(p);
    }
    const regexSeed = u.categories && u.regexAdded ? SEEDS.find((s) => s.file === (u.files?.[0] ?? u.file))?.preset : undefined;
    if (regexSeed) for (const p of list) if (copied(p) && addSeedRegex(p, regexSeed, u.regexAdded!)) changed.add(p);
  }
  // 经济（§9.18）：复制、导入的对话 / 功能 / 主动消息、健康、节律预设也加上经济的块（照同类自带预设文件里的样子，放在它前面那一块后面），
  // 加上就开着，别的内容不动；自带的那份按 economy:chat / health / rhythm 加过了
  const economyUpgrade = 'economy:other-presets';
  if (!done.has(economyUpgrade)) {
    done.add(economyUpgrade);
    const templates: [(c: Preset['category']) => boolean, string, string[]][] = [
      [isRoleplayCategory, 'chat-daily.json', ['userEconomy', 'charEconomy', 'piggyBank', 'economyRules']],
      [(c) => c === 'health', 'health.json', ['healthEconomy', 'healthEconomyRules']],
      [(c) => c === 'rhythm', 'rhythm.json', ['rhythmEconomy', 'rhythmEconomyRules']],
    ];
    for (const p of list) {
      if (p.seedFile) continue;
      const t = templates.find(([is]) => is(p.category));
      const seed = t && SEEDS.find((x) => x.file === t[1])?.preset;
      if (!t || !seed) continue;
      for (const id of t[2]) {
        const at = seed.blocks.findIndex((b) => b.identifier === id);
        if (at < 0 || p.blocks.some((b) => b.identifier === id)) continue;
        const prev = seed.blocks[at - 1]?.identifier;
        const i = prev ? p.blocks.findIndex((b) => b.identifier === prev) : -1;
        const history = p.blocks.findIndex((b) => b.identifier === 'chatHistory');
        p.blocks.splice(i >= 0 ? i + 1 : history >= 0 ? history : p.blocks.length, 0, clone(seed.blocks[at]!));
        changed.add(p);
      }
    }
  }
  // 已保存的自带、导入和复制预设也调整位置，保留内容、开关和预设正文。
  const contextUpgrade = 'app-context:before-history';
  if (!done.has(contextUpgrade)) {
    done.add(contextUpgrade);
    for (const p of list) {
      const blocks = appContextBeforeHistory(p.blocks);
      if (JSON.stringify(blocks) === JSON.stringify(p.blocks)) continue;
      p.blocks = blocks;
      changed.add(p);
    }
  }
  for (const p of changed) p.updatedAt = Date.now();
  return [...changed];
}

/** 一个预设文件的一条升级：本机从这个文件放进来的那份（你没改过的地方）跟上 */
function upgradeFile(list: Preset[], u: SeedUpgrade, file: string, changed: Set<Preset>) {
  const seed = SEEDS.find((s) => s.file === file)?.preset;
  if (!seed) return;
  for (const p of list) {
    if (p.seedFile !== file) continue;
    if (u.reset) {
      const keep = { id: p.id, createdAt: p.createdAt, updatedAt: Date.now() };
      for (const k of Object.keys(p)) delete (p as unknown as Record<string, unknown>)[k];
      Object.assign(p, clone(seed), keep);
      changed.add(p);
      continue;
    }
    const [fromName, toName] = u.renamed?.preset ?? [];
    if (fromName && toName && p.name === fromName) {
      p.name = toName;
      if (seed.description) p.description = seed.description;
      changed.add(p);
    }
    const description = u.renamed?.description;
    if (description && p.description === description[0]) {
      p.description = description[1];
      changed.add(p);
    }
    if (u.maxTokens && p.sampler.maxTokens === u.maxTokens[0]) {
      p.sampler.maxTokens = u.maxTokens[1];
      changed.add(p);
    }
    for (const [id, [from, to]] of Object.entries(u.renamed?.blocks ?? {})) {
      const mine = p.blocks.find((b) => b.identifier === id);
      if (mine && mine.name === from) {
        mine.name = to;
        changed.add(p);
      }
    }
    for (const [id, olds] of Object.entries(u.replaced ?? {})) {
      const mine = p.blocks.find((b) => b.identifier === id);
      const now = seed.blocks.find((b) => b.identifier === id);
      if (mine && now && mine.content !== now.content && olds.includes(mine.content.trim())) {
        mine.content = now.content;
        changed.add(p);
      }
    }
    for (const id of [...(u.added ?? []), ...(u.forced?.blocks ?? [])]) {
      const at = seed.blocks.findIndex((b) => b.identifier === id);
      if (at < 0 || p.blocks.some((b) => b.identifier === id)) continue;
      // 插在文件里它前面那一块的后面；那一块你删了就放最后
      const prev = seed.blocks[at - 1]?.identifier;
      const i = prev ? p.blocks.findIndex((b) => b.identifier === prev) : -1;
      p.blocks.splice(i >= 0 ? i + 1 : p.blocks.length, 0, clone(seed.blocks[at]!));
      changed.add(p);
    }
    for (const id of u.forced?.blocks ?? []) {
      const mine = p.blocks.find((b) => b.identifier === id);
      const now = seed.blocks.find((b) => b.identifier === id);
      if (!mine || !now) continue;
      if (mine.content === now.content && mine.enabled === now.enabled && JSON.stringify(mine.triggers ?? []) === JSON.stringify(now.triggers ?? [])) continue;
      mine.content = now.content;
      mine.enabled = now.enabled;
      if (now.triggers?.length) mine.triggers = [...now.triggers];
      else delete mine.triggers;
      changed.add(p);
    }
    if (u.forced?.description && p.description !== seed.description) {
      p.description = seed.description;
      changed.add(p);
    }
    if (u.regexAdded && addSeedRegex(p, seed, u.regexAdded)) changed.add(p);
    if (u.patched && patchBlocks(p, u.patched)) changed.add(p);
  }
}

/** 演示用的世界书（第一次打开时放进库里，之后和别的一样能改能删）；预设没有"自带的不能动"这回事 */
export function isDemoRecord(id: string) {
  return DEMO_BOOK_IDS.has(id);
}

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/**
 * 预设和世界书。
 * - 预设分十二类（对话、功能、主动消息、社媒、小剧场、总结、生图、节律、健康、控制指令、小说、立绘）；
 * - 每个用途（一起做事的每件事、主动消息、朋友圈、社群、番外、总结、配图、一起做事时画的图、社群配图、节律）选一个对应分类的预设；对话预设每个角色自己选；
 * - 所有预设都存在本机（自带的放进来以后也一样）。
 */
export const useLibraryStore = defineStore('library', () => {
  // 读本机数据库之前先用预设文件里的（启动时界面要有东西），读完以后以本机的为准
  const presets = ref<Preset[]>(SEEDS.map((s) => clone(s.preset)));
  const lorebooks = ref<Lorebook[]>([...demoLorebooks]);
  /** 每个用途选的预设；null = 跟随（对话预设，或者一起做事时画的图跟随配图） */
  const uses = reactive<Partial<Record<PresetUseId, string | null>>>(defaultUses(SEEDS));

  // 别的设备改了预设、世界书、用途（同步）：放进来
  const presetSaver = autoSave('presets', () => presets.value.map((p) => ({ key: p.id, value: p })), presets,
    { apply: (changes) => applyList(presets, changes, { normalize: (p) => ({ ...p, category: p.category ?? 'chat' }) }) });
  const bookSaver = autoSave(
    'lorebooks',
    () => lorebooks.value.map((b) => ({ key: b.id, value: b })),
    lorebooks,
    { apply: (changes) => applyList(lorebooks, changes, { normalize: keepEntries }) },
  );
  /** 别的设备改过的书：同一条还是原来那个对象、只换内容。编辑页正开着的那条接得上，继续打的字不会丢 */
  function keepEntries(next: Lorebook): Lorebook {
    const mine = new Map(lorebookById(next.id)?.entries.map((e) => [e.uid, e]));
    return {
      ...next,
      entries: next.entries.map((e) => {
        const old = mine.get(e.uid);
        if (!old) return e;
        mine.delete(e.uid);
        replaceInPlace(old, e);
        return toRaw(old);
      }),
    };
  }
  const useSaver = autoSave('settings', () => [{ key: 'presetUses', value: { ...uses } }], () => ({ ...uses }),
    { apply: ([c]) => { if (c && !c.deleted) loadUses(c.value as Record<string, unknown>); } });

  /** 读出每个用途选的预设（读库时、别的设备改了时） */
  function loadUses(saved: Record<string, unknown> | null | undefined) {
    for (const k of Object.keys(uses) as PresetUseId[]) delete uses[k];
    if (saved && typeof saved === 'object') {
      for (const u of PRESET_USES) {
        const v = saved[u.id];
        if (v === null && u.follow) uses[u.id] = null;
        else if (typeof v === 'string') uses[u.id] = v;
      }
    }
  }

  /** 预设文件里写的"默认给哪些用途用" */
  function defaultUses(seeds: Seed[]): Partial<Record<PresetUseId, string>> {
    const out: Partial<Record<PresetUseId, string>> = {};
    for (const s of seeds) for (const u of s.defaultFor) out[u] ??= s.preset.id;
    return out;
  }

  async function hydrate() {
    const [ps, bs, savedUses, seeded, upgraded, seededBookFiles, bookUpgraded] = await Promise.all([
      getAll<Preset>('presets'),
      getAll<Lorebook>('lorebooks'),
      getOne<Record<string, unknown>>('settings', 'presetUses'),
      getOne<string[]>('settings', 'seededPresetFiles'),
      getOne<string[]>('settings', 'presetUpgrades'),
      getOne<string[]>('settings', 'seededLorebookFiles'),
      getOne<string[]>('settings', 'lorebookUpgrades'),
    ]);
    const done = new Set(Array.isArray(seeded) ? seeded : []);
    const upgradesDone = new Set(Array.isArray(upgraded) ? upgraded : []);
    const saved = new Map(ps.map((p) => [p.id, { ...p, category: p.category ?? 'chat' } as Preset]));
    const list: Preset[] = [];
    const fresh: Seed[] = [];
    for (const s of SEEDS) {
      const mine = saved.get(s.preset.id);
      if (mine) {
        list.push(mine);
        saved.delete(s.preset.id);
      } else if (!done.has(s.file)) {
        // 新的预设文件（第一次打开，或者 App 更新后多了一个）：放进预设库
        list.push(clone(s.preset));
        fresh.push(s);
      }
      // 放进来过、本机又没有：你删掉了，不再放回来
    }
    // 导入的、复制的：按导入时间排（以前存的没有分类，都是对话预设）
    list.push(...[...saved.values()].sort((a, b) => a.createdAt - b.createdAt));
    // 自带预设文件后来改过的地方：本机那份你没改过就跟上
    const touched = upgradeSeeded(list, upgradesDone).filter((p) => !fresh.some((s) => s.preset.id === p.id));
    presets.value = list;

    loadUses(savedUses);
    // 预设文件写了默认给哪些用途：那个用途你还没选过、而且那个预设还在，就用它。
    // 以前只在第一次放进来时用一次、又没存下来，第二次打开就全变成"这一类的第一个"（场景都用成了约会的预设）
    for (const [u, id] of Object.entries(defaultUses(SEEDS)) as [PresetUseId, string][]) {
      if (!(u in uses) && list.some((p) => p.id === id)) uses[u] = id;
    }

    // 生图里以前程序自己加的东西变成预设里看得见的块（见 imagePresetMigration.ts）；要知道你自己的预设负责哪些用途，所以放在读完用途之后
    const imageUpgrade = 'image:all-in-preset';
    const migrated: Preset[] = [];
    if (!upgradesDone.has(imageUpgrade)) {
      upgradesDone.add(imageUpgrade);
      const freshIds = new Set(fresh.map((s) => s.preset.id));
      const seedFor = (use: PresetUseId) => SEEDS.find((s) => s.defaultFor.includes(use) && s.preset.category === 'image')?.preset;
      const imageSeed = SEEDS.find((s) => s.file === 'image.json')?.preset;
      for (const p of list) {
        if (freshIds.has(p.id)) continue;
        if (p.category === 'image') {
          const own = SEEDS.find((s) => s.file === p.seedFile)?.preset;
          const served = [...new Set(PRESET_USES.filter((u) => presetForUse(u.id)?.id === p.id).map((u) => seedFor(u.id)).filter((x): x is Preset => !!x))];
          const primary = own ?? served[0] ?? imageSeed;
          if (primary && moveImageIntoPreset(p, primary, served.filter((x) => x !== primary))) migrated.push(p);
        } else if (p.category === 'sprite' && moveCharNegativeIntoSprite(p)) migrated.push(p);
      }
      for (const p of migrated) p.updatedAt = Date.now();
    }
    // 每次打开都查：负责生图、但一块生图的块都没有的预设（别的分类拿来生图、后来新建导入的、被同步盖回旧版的）补上
    for (const p of ensureImageBlocks()) if (!migrated.includes(p)) migrated.push(p);

    for (const s of SEEDS) done.add(s.file);
    await write('settings', [
      { key: 'seededPresetFiles', value: [...done] },
      { key: 'presetUpgrades', value: [...upgradesDone] },
      { key: 'presetUses', value: { ...uses } },
    ]);
    // 自带的世界书：新的放进来（放进来过、本机又没有的是你删掉了，不再放回来）
    const booksDone = new Set(Array.isArray(seededBookFiles) ? seededBookFiles : []);
    const savedBooks = new Map(bs.map((b) => [b.id, b]));
    const freshDemos = demoLorebooks.filter((b) => !savedBooks.has(b.id) && !booksDone.has(demoKey(b.id)));
    // 演示的排最前面，其余按导入时间
    lorebooks.value = [
      ...demoLorebooks.flatMap((b) => savedBooks.get(b.id) ?? (freshDemos.includes(b) ? [clone(b)] : [])),
      ...bs.filter((b) => !DEMO_BOOK_IDS.has(b.id)).sort((a, b) => a.createdAt - b.createdAt),
    ];
    for (const b of demoLorebooks) booksDone.add(demoKey(b.id));
    const freshBooks = BOOK_SEEDS.filter((s) => !booksDone.has(s.file) && !lorebooks.value.some((x) => x.id === s.book.id));
    for (const s of freshBooks) lorebooks.value.push(clone(s.book));
    for (const s of BOOK_SEEDS) booksDone.add(s.file);
    await write('settings', [{ key: 'seededLorebookFiles', value: [...booksDone] }]);
    const newBooks = [...freshDemos, ...freshBooks.map((s) => s.book)];
    if (newBooks.length) await write('lorebooks', newBooks.map((b) => ({ key: b.id, value: clone(b) })));
    // 自带世界书文件后来改过的地方：本机那份你没改过就跟上
    const bookUpgradesDone = new Set(Array.isArray(bookUpgraded) ? bookUpgraded : []);
    const touchedBooks = upgradeBooks(lorebooks.value, bookUpgradesDone).filter((b) => !newBooks.some((x) => x.id === b.id));
    await write('settings', [{ key: 'lorebookUpgrades', value: [...bookUpgradesDone] }]);
    if (touchedBooks.length) await write('lorebooks', touchedBooks.map((b) => ({ key: b.id, value: clone(b) })));
    presetSaver.start();
    bookSaver.start();
    useSaver.start();
    // 新放进来的预设要写进本机（start 只记下现在的样子，不会自己写）
    if (fresh.length) await write('presets', fresh.map((s) => ({ key: s.preset.id, value: clone(presets.value.find((p) => p.id === s.preset.id)) })));
    if (touched.length) await write('presets', touched.map((p) => ({ key: p.id, value: clone(p) })));
    if (migrated.length) await write('presets', migrated.map((p) => ({ key: p.id, value: clone(p) })));
  }

  function presetById(id: string | null | undefined): Preset | undefined {
    return presets.value.find((p) => p.id === id);
  }

  function presetsOf(category: PresetCategory): Preset[] {
    return presets.value.filter((p) => p.category === category);
  }

  /** 角色没选有效预设时用日常；不把通话等专用预设按文件顺序当成普通聊天。 */
  function chatPresetFor(character?: Pick<Character, 'presetId'> | null): Preset | undefined {
    const own = presetById(character?.presetId);
    if (own) return own;
    const chats = presetsOf('chat');
    return chats.find((p) => p.id === 'preset-daily')
      ?? chats.find((p) => !SEEDS.some((s) => s.preset.id === p.id && s.defaultFor.length));
  }

  /**
   * 这个用途选的预设 id；null = 跟随（对话预设 / 配图）；失效时只回退到该用途自己的默认预设。
   * 一起做事时画的图没选过就跟随配图（自带了这个场景的生图预设的，预设文件里写了默认给它用）
   */
  function useChoice(use: PresetUseId): string | null | undefined {
    const meta = presetUse(use);
    const v = uses[use];
    if (meta?.follow && (v === null || (v === undefined && meta.follow === 'image'))) return null;
    const picked = presetById(v ?? undefined);
    if (picked) return picked.id;
    const seed = SEEDS.find((s) => s.defaultFor.includes(use));
    const fallback = presetById(seed?.preset.id);
    if (fallback) return fallback.id;
    return meta?.follow ? null : undefined;
  }

  /**
   * 这个用途这次用哪个预设。跟随时用对话预设 / 配图的预设；
   * 分类只用于整理预设；任何分类的已选预设都按原样使用。
   */
  function presetForUse(use: PresetUseId, character?: Pick<Character, 'presetId'> | null): Preset | undefined {
    const meta = presetUse(use);
    const choice = useChoice(use);
    if (choice === null) return meta?.follow === 'image' ? presetForUse('image', character) : chatPresetFor(character);
    const p = presetById(choice);
    if (p) return p;
    return meta?.follow === 'chat' ? chatPresetFor(character) : undefined;
  }

  function setUse(use: PresetUseId, id: string | null) {
    uses[use] = id;
    // 换了生图用的预设：它要是一块生图的块都没有，马上补上（看得见、能改能删）
    ensureImageBlocks();
  }

  /** 生图用途对应的自带生图预设（没有时不是生图用途） */
  function imageSeedFor(use: PresetUseId): Preset | undefined {
    return SEEDS.find((s) => s.defaultFor.includes(use) && s.preset.category === 'image')?.preset;
  }

  /**
   * 负责生图（配图、心跳、学习……）的预设，不管哪个分类，缺生图的块就照它负责的用途的自带预设补上（见 imagePresetMigration.ts）。返回改了的
   */
  function ensureImageBlocks(): Preset[] {
    const served = new Map<Preset, Preset[]>();
    for (const u of PRESET_USES) {
      const seed = imageSeedFor(u.id);
      const p = seed ? presetForUse(u.id) : undefined;
      if (!seed || !p) continue;
      const list = served.get(p) ?? [];
      if (!list.includes(seed)) list.push(seed);
      served.set(p, list);
    }
    const changed: Preset[] = [];
    for (const [p, seeds] of served) {
      if (!needsImageBlocks(p)) continue;
      const own = SEEDS.find((s) => s.file === p.seedFile && s.preset.category === 'image')?.preset;
      const primary = own ?? seeds[0]!;
      if (addImageBlocks(p, primary, seeds.filter((x) => x !== primary))) {
        p.updatedAt = Date.now();
        changed.push(p);
      }
    }
    return changed;
  }

  /** 用着这个预设的用途 */
  function usesOf(presetId: string): PresetUse[] {
    return PRESET_USES.filter((u) => useChoice(u.id) === presetId);
  }

  function lorebookById(id: string | null | undefined): Lorebook | undefined {
    return lorebooks.value.find((b) => b.id === id);
  }

  /** 这个角色在这个场景里用的世界书：绑给Ta的、所有角色在这个场景都用的、全局打开的（规则在 loreScenes.ts）；不属于哪个场景时 scene 给 null */
  function lorebooksFor(scene: LoreSceneId | null, character?: LoreCharacter | null): Lorebook[] {
    return pickLorebooks(lorebooks.value, character, scene);
  }

  /** 任务（生图、总结、社媒……）用的预设：打开了"使用世界书"时带上这一次的世界书，拼提示词时按这一次的输入扫描 */
  function taskPreset(use: PresetUseId, character?: (Pick<Character, 'presetId'> & LoreCharacter) | null): (Preset & { lorebooks?: Lorebook[] }) | undefined {
    const preset = presetForUse(use, character);
    if (preset?.worldInfoEnabled !== true) return preset;
    const books = lorebooksFor(loreSceneOf(use), character);
    return books.length ? { ...preset, lorebooks: books } : preset;
  }

  function addPreset(p: Preset) {
    presets.value.push(p);
    return presets.value.at(-1) as Preset;
  }

  /** 复制一份，可以放进任意分类；提示词块和参数原样保留。 */
  function duplicatePreset(id: string, category?: PresetCategory): Preset | undefined {
    const src = presetById(id);
    if (!src) return undefined;
    const now = Date.now();
    const { seedFile: _f, ...rest } = clone(src);
    return addPreset({ ...rest, id: uid('preset'), createdAt: now, updatedAt: now, name: `${src.name}（副本）`, category: category ?? src.category });
  }

  /** 从 App 自带的预设文件放进来的：文件里现在的样子（可以恢复成它） */
  function seedOf(id: string): Preset | undefined {
    const p = presetById(id);
    const s = SEEDS.find((x) => x.file === p?.seedFile);
    return s ? clone(s.preset) : undefined;
  }

  /**
   * 检查格式时拿哪个自带预设当参照（"我的 → 助手"）：自带的拿它自己的文件；用在哪个用途上就用那个用途的自带预设；
   * 都没有时按分类：对话预设用"日常"那份，其余用同一类里触发条件最像的（功能预设一个都对不上时不知道是哪件事的，为空）
   */
  function referenceFor(p: Preset): Preset | undefined {
    const own = SEEDS.find((s) => s.file === p.seedFile);
    if (own && own.preset.category === p.category) return clone(own.preset);
    for (const u of usesOf(p.id)) {
      const s = SEEDS.find((x) => x.defaultFor.includes(u.id) && x.preset.category === p.category);
      if (s) return clone(s.preset);
    }
    const same = SEEDS.filter((s) => s.preset.category === p.category);
    if (!same.length) return undefined;
    if (p.category === 'chat') return clone((same.find((s) => s.file === 'chat-daily.json') ?? same[0]!).preset);
    const mine = new Set(p.blocks.flatMap((b) => b.triggers ?? []));
    let best = same.find((s) => s.defaultFor.length) ?? same[0]!;
    let bestScore = 0;
    for (const s of same) {
      const score = new Set(s.preset.blocks.flatMap((b) => b.triggers ?? []).filter((t) => mine.has(t))).size;
      if (score > bestScore) (best = s), (bestScore = score);
    }
    if (p.category === 'feature' && !bestScore) return undefined;
    return clone(best.preset);
  }

  /** 这一类的自带预设里的程序块（同一个 identifier 取第一次出现的，按出现的先后），新建、加程序块时照它们的身份和位置 */
  function seedMarkerBlocks(category: PresetCategory): PromptBlock[] {
    const out: PromptBlock[] = [];
    for (const s of SEEDS) {
      if (s.preset.category !== category) continue;
      for (const b of s.preset.blocks) if (b.marker && !out.some((x) => x.identifier === b.identifier)) out.push({ ...clone(b), enabled: true });
    }
    return out;
  }

  /** 所有用途的程序块都能添加，当前分类的排在前面。 */
  function markerChoices(category: PresetCategory): { identifier: string; name: string }[] {
    return categoryMarkerChoices(category, PRESET_CATEGORY_ORDER.flatMap(seedMarkerBlocks));
  }

  /** 给预设加一块程序块（加在聊天记录前，没有聊天记录块就加在最后）；已经有了就不加 */
  function addMarker(presetId: string, identifier: string): PromptBlock | undefined {
    const p = presetById(presetId);
    if (!p || p.blocks.some((b) => b.marker && b.identifier === identifier)) return undefined;
    const block = seedMarkerBlocks(p.category).find((b) => b.identifier === identifier) ?? markerBlock(identifier, markerName(identifier) ?? identifier);
    const at = markerInsertIndex(p.blocks, identifier);
    p.blocks.splice(at, 0, block);
    p.updatedAt = Date.now();
    return p.blocks[at];
  }

  /** 把一个预设里的几块复制到另一个预设（也可以是同一个，复制一份放在原来那块后面） */
  function copyBlocksTo(fromId: string, blocks: PromptBlock[], toId: string): CopyBlocksResult | undefined {
    const from = presetById(fromId);
    const to = presetById(toId);
    if (!from || !to) return undefined;
    const res = copyBlocks(to, from, blocks, { newId: uid });
    if (res.added.length) to.updatedAt = Date.now();
    return res;
  }

  /** 把几条正则复制到另一个预设（换新 id，按原来的先后接在最后）；那边已经有一样的（查找、替换、作用范围都相同）跳过 */
  function copyRegexTo(scripts: RegexScript[], toId: string): { added: RegexScript[]; skipped: number } | undefined {
    const to = presetById(toId);
    if (!to) return undefined;
    const added = copyRegex(to, scripts, uid);
    if (added.length) to.updatedAt = Date.now();
    return { added, skipped: scripts.length - added.length };
  }

  /** 任意分类都能用所有模板；当前分类的排在前面。 */
  function templatesFor(category: PresetCategory): { file: string; name: string; description: string }[] {
    return [...TEMPLATES].sort((a, b) => Number(b.preset.category === category) - Number(a.preset.category === category))
      .map((t) => ({ file: t.file, name: t.preset.name, description: t.preset.description }));
  }

  /**
   * 新建一个预设：选了模板照模板来；不选模板是空白的，只放这一类的自带预设用到的程序块，
   * 采样参数和拼装设置照这一类的自带预设（没有自带预设时用预设文件的默认值）
   */
  function createPreset(category: PresetCategory, templateFile?: string): Preset {
    const template = TEMPLATES.find((t) => t.file === templateFile)?.preset;
    const ref = (SEEDS.find((s) => s.preset.category === category && s.defaultFor.length) ?? SEEDS.find((s) => s.preset.category === category))?.preset;
    // 生图预设空白新建时也带上生图的块（角色和外观、要画的画面、出图 · 最终提示词……），照配图的自带预设，都能改能删
    const imageBlocks = category === 'image' ? (SEEDS.find((s) => s.file === 'image.json')?.preset.blocks ?? []).filter((b) => /^(?:image|cap)/.test(b.identifier)).map(clone) : [];
    const blocks = [...seedMarkerBlocks(category), ...imageBlocks];
    const label = PRESET_CATEGORIES[category].label;
    let data: Omit<Preset, 'id' | 'createdAt' | 'updatedAt'>;
    if (template) data = clone(template);
    else {
      const { warnings: _w, defaultFor: _d, id: _id, ...blank } = parsePresetFile({
        format: PRESET_FILE_FORMAT,
        version: 1,
        category,
        name: label,
        blocks: blocks.length ? blocks : Object.entries(categoryMarkers(category)).map(([id, name]) => markerBlock(id, name)),
        ...(ref ? { sampler: ref.sampler, formats: ref.formats, worldInfoEnabled: ref.worldInfoEnabled } : {}),
        // 对话预设：带上可选的"主对话不出卡片"正则（默认关）
        ...(category === 'chat' ? { regex: (SEEDS.find((s) => s.file === 'chat-daily.json')?.preset.regex ?? []).filter((r) => CARD_REGEX_IDS.includes(r.id)).map(clone) } : {}),
      });
      data = { ...blank, description: '' };
    }
    const names = new Set(presets.value.map((p) => p.name));
    const stem = `新的${label}预设`;
    let name = stem;
    for (let n = 2; names.has(name); n++) name = `${stem} ${n}`;
    const now = Date.now();
    return addPreset({ ...data, id: uid('preset'), createdAt: now, updatedAt: now, name, category });
  }

  /** 这一类的自带预设里出现过的程序填充块（程序认得的） */
  function knownMarkersOf(category: PresetCategory): string[] {
    return [...new Set(SEEDS.filter((s) => s.preset.category === category).flatMap((s) => s.preset.blocks.filter((b) => b.marker).map((b) => b.identifier)))];
  }

  /** 恢复成预设文件里的样子（名字、分类、块、参数都按文件） */
  function restoreFromFile(id: string): boolean {
    const i = presets.value.findIndex((p) => p.id === id);
    const s = seedOf(id);
    if (i < 0 || !s) return false;
    presets.value[i] = { ...s, id, createdAt: presets.value[i]!.createdAt, updatedAt: Date.now() };
    return true;
  }

  /** 导出成预设文件（App 自己的格式，带上它现在给哪些用途用） */
  function exportFile(id: string): PresetFile | undefined {
    const p = presetById(id);
    return p ? toPresetFile(p, usesOf(id).map((u) => u.id)) : undefined;
  }

  function addLorebook(b: Lorebook) {
    lorebooks.value.push(b);
    return lorebooks.value.at(-1) as Lorebook;
  }

  /** 新建一本空的，设置用 SillyTavern 的默认值 */
  function createLorebook(): Lorebook {
    const names = new Set(lorebooks.value.map((b) => b.name));
    const stem = '新的世界书';
    let name = stem;
    for (let n = 2; names.has(name); n++) name = `${stem} ${n}`;
    const now = Date.now();
    return addLorebook({ ...parseLorebook({ name, entries: [] }), id: uid('lb'), createdAt: now, updatedAt: now });
  }

  /** 在一本的最后加一条空白的 */
  function addLoreEntry(bookId: string): LoreEntry | undefined {
    const book = lorebookById(bookId);
    if (!book) return undefined;
    appendLoreEntry(book, uid);
    book.updatedAt = Date.now();
    return book.entries.at(-1);
  }

  /** 复制一整本，条目和设置原样保留；副本还没选用在哪（角色、场景、全局都不带过来，免得同样的内容发两遍） */
  function duplicateLorebook(id: string): Lorebook | undefined {
    const src = lorebookById(id);
    if (!src) return undefined;
    const now = Date.now();
    const { global: _g, scenes: _s, ...rest } = clone(src);
    return addLorebook({ ...rest, id: uid('lb'), createdAt: now, updatedAt: now, name: `${src.name}（副本）` });
  }

  /** 把几条复制到一本世界书（可以是同一本：副本放在原来那条后面） */
  function copyLoreEntriesTo(fromId: string, entries: LoreEntry[], toId: string): LoreEntry[] {
    const from = lorebookById(fromId);
    const to = lorebookById(toId);
    if (!from || !to) return [];
    const added = copyLoreEntries(to, from, entries, uid);
    if (added.length) to.updatedAt = Date.now();
    return added;
  }

  /** 把几条挪到另一本世界书的最后 */
  function moveLoreEntriesTo(fromId: string, entries: LoreEntry[], toId: string): LoreEntry[] {
    const from = lorebookById(fromId);
    const to = lorebookById(toId);
    if (!from || !to) return [];
    const moved = moveLoreEntries(to, from, entries, uid);
    if (moved.length) from.updatedAt = to.updatedAt = Date.now();
    return moved;
  }

  function removeLoreEntries(bookId: string, entries: LoreEntry[]) {
    const book = lorebookById(bookId);
    if (!book) return;
    book.entries = book.entries.filter((e) => !entries.includes(e));
    book.updatedAt = Date.now();
  }

  /** 导出成 SillyTavern 世界书文件；给了 entries 就只导出这几条（扫描深度这些设置照这一本的），name 是文件里写的书名 */
  function exportLorebook(id: string, entries?: LoreEntry[], name?: string): Record<string, unknown> | undefined {
    const book = lorebookById(id);
    if (!book) return undefined;
    if (!entries) return toWorldInfoFile(book);
    return toWorldInfoFile({ ...book, name: name ?? book.name, description: '', extra: undefined, entries: book.entries.filter((e) => entries.includes(e)) });
  }

  /** 删掉一个预设（自带的也能删）；选了它的用途改用这一类的第一个 */
  function removePreset(id: string) {
    presets.value = presets.value.filter((p) => p.id !== id);
    for (const u of PRESET_USES) if (uses[u.id] === id) delete uses[u.id];
  }

  function removeLorebook(id: string) {
    lorebooks.value = lorebooks.value.filter((b) => b.id !== id);
  }

  return {
    presets,
    lorebooks,
    uses,
    hydrate,
    presetById,
    presetsOf,
    chatPresetFor,
    useChoice,
    presetForUse,
    setUse,
    usesOf,
    lorebookById,
    lorebooksFor,
    taskPreset,
    addPreset,
    duplicatePreset,
    seedOf,
    referenceFor,
    knownMarkersOf,
    markerChoices,
    addMarker,
    copyBlocksTo,
    copyRegexTo,
    templatesFor,
    createPreset,
    restoreFromFile,
    exportFile,
    addLorebook,
    createLorebook,
    addLoreEntry,
    duplicateLorebook,
    copyLoreEntriesTo,
    moveLoreEntriesTo,
    removeLoreEntries,
    exportLorebook,
    removePreset,
    removeLorebook,
  };
});
