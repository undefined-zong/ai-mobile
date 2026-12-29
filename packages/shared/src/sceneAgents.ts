import { loreSceneOf } from './loreScenes.ts';
import { sceneUse, type PresetUseId } from './presetUses.ts';
import { SCENES } from './scenes.ts';
import type { AgentRole, SceneRole } from './types/api.ts';

/** 一起做事的每个场景在 API 设置里的那一项，按 SCENES 的顺序 */
export const SCENE_ROLES: SceneRole[] = SCENES.map((s) => s.id as SceneRole);

/**
 * 一起做事时Ta这次说话用哪一项 API，和选预设同一个判断：先看用途（真心话大冒险 → 一起游戏，长故事 → 哄睡），没给用途看现在在哪个场景。
 * 心跳的连麦单独一项；不在场景里、也不是场景的用途时用「陪伴 · 快速」
 */
export function sceneAgent(sceneId: string | null | undefined, use?: PresetUseId): AgentRole {
  if (use === 'heart-voice') return 'heartVoice';
  const u = use ?? sceneUse(sceneId);
  const scene = u && loreSceneOf(u);
  return SCENE_ROLES.find((r) => r === scene) ?? 'companion';
}
