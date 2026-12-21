import type { AvatarGesturePreset } from "../../../types";

/**
 * User-playable Second Life internal animations with local BVH assets bundled in Imago.
 * UUID, global priority, and loop flags follow the Second Life Wiki's Internal Animations
 * reference (legacy snapshot; verify against current viewer assets before network parity work).
 */
export interface SlInternalAnimation {
  id: string;
  uuid: string;
  bvhFile: string;
  priority: number;
  looped: boolean;
  gesture: AvatarGesturePreset;
  category: "locomotion" | "social" | "pose";
  labelZh: string;
  labelEn: string;
  viewerAutoStop?: boolean;
}

export const SL_INTERNAL_ANIMATIONS: readonly SlInternalAnimation[] = [
  { id: "stand", uuid: "2408fe9e-df1d-1d7d-f4ff-1384fa7b350f", bvhFile: "avatar_stand.bvh", priority: 0, looped: true, gesture: "idle", category: "locomotion", labelZh: "站立", labelEn: "Stand" },
  { id: "walk", uuid: "6ed24bd8-91aa-4b12-ccc7-c97c857ab4e0", bvhFile: "avatar_walk.bvh", priority: 3, looped: true, gesture: "walk", category: "locomotion", labelZh: "行走", labelEn: "Walk" },
  { id: "run", uuid: "05ddbff8-aaa9-92a1-2b74-8fe77a29b445", bvhFile: "avatar_run.bvh", priority: 0, looped: true, gesture: "run", category: "locomotion", labelZh: "奔跑", labelEn: "Run" },
  { id: "fly", uuid: "aec4610c-757f-bc4e-c092-c6e9caf18daf", bvhFile: "avatar_fly.bvh", priority: 0, looped: true, gesture: "fly", category: "locomotion", labelZh: "飞行", labelEn: "Fly" },
  { id: "jump", uuid: "2305bd75-1ca9-b03b-1faa-b176b8a8c49e", bvhFile: "avatar_jump.bvh", priority: 0, looped: true, gesture: "jump", category: "locomotion", labelZh: "跳跃", labelEn: "Jump" },
  { id: "prejump", uuid: "7a4e87fe-de39-6fcb-6223-024b00893244", bvhFile: "avatar_prejump.bvh", priority: 0, looped: true, gesture: "jump-charge", category: "locomotion", labelZh: "起跳准备", labelEn: "Pre-jump", viewerAutoStop: true },
  { id: "crouch", uuid: "201f3fdf-cb1f-dbec-201f-7333e328ae7c", bvhFile: "avatar_crouch.bvh", priority: 0, looped: true, gesture: "crouch", category: "locomotion", labelZh: "蹲伏", labelEn: "Crouch" },
  { id: "hover", uuid: "4ae8016b-31b9-03bb-c401-b1ea941db41d", bvhFile: "avatar_hover.bvh", priority: 0, looped: true, gesture: "hover", category: "locomotion", labelZh: "悬停", labelEn: "Hover" },
  { id: "bow", uuid: "82e99230-c906-1403-4d9c-3889dd98daba", bvhFile: "avatar_bow.bvh", priority: 2, looped: false, gesture: "bow", category: "social", labelZh: "鞠躬", labelEn: "Bow" },
  { id: "dance1", uuid: "b68a3d7c-de9e-fc87-eec8-543d787e5b0d", bvhFile: "avatar_dance1.bvh", priority: 2, looped: false, gesture: "dance", category: "social", labelZh: "舞蹈 1", labelEn: "Dance 1" },
  { id: "hello", uuid: "9b29cd61-c45b-5689-ded2-91756b8d76a9", bvhFile: "avatar_hello.bvh", priority: 2, looped: false, gesture: "wave", category: "social", labelZh: "挥手问候", labelEn: "Hello" },
  { id: "jumpforjoy", uuid: "709ea28e-1573-c023-8bf8-520c8bc637fa", bvhFile: "avatar_jumpforjoy.bvh", priority: 2, looped: false, gesture: "cheer", category: "social", labelZh: "欢呼", labelEn: "Jump for joy" },
  { id: "laugh_short", uuid: "ca5b3f14-3194-7a2b-c894-aa699b718d1f", bvhFile: "avatar_laugh_short.bvh", priority: 2, looped: false, gesture: "laugh", category: "social", labelZh: "短笑", labelEn: "Short laugh" },
  { id: "sit", uuid: "1a5fe8ac-a804-8a5d-7cbd-56bd83184568", bvhFile: "avatar_sit.bvh", priority: 4, looped: true, gesture: "sit", category: "pose", labelZh: "坐姿", labelEn: "Sit" },
] as const;

export const SL_INTERNAL_ANIMATION_BY_ID: ReadonlyMap<string, SlInternalAnimation> =
  new Map(SL_INTERNAL_ANIMATIONS.map((animation) => [animation.id, animation]));

export function getSlInternalAnimation(id: string): SlInternalAnimation | undefined {
  return SL_INTERNAL_ANIMATION_BY_ID.get(id);
}

export function isSlGestureLooped(gesture: AvatarGesturePreset): boolean {
  const animation = SL_INTERNAL_ANIMATIONS.find((entry) => entry.gesture === gesture);
  return animation ? animation.looped && !animation.viewerAutoStop : true;
}
