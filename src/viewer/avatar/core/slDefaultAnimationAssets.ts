/**
 * Additional bundled Second Life default-state BVH assets.
 *
 * UUID, loop and viewer auto-stop metadata follow the Second Life Wiki
 * Internal Animations catalog. These clips are kept separate from the
 * one-clip-per-gesture registry until the default animation state machine
 * can select variants and transitions without overriding locomotion.
 */
export interface SlDefaultAnimationAsset {
  id: string;
  uuid: string;
  bvhFile: string;
  role: "idle-variant" | "locomotion" | "transition" | "sit" | "speech";
  looped: boolean;
  viewerAutoStop?: boolean;
}

export const SL_DEFAULT_ANIMATION_ASSETS: readonly SlDefaultAnimationAsset[] = [
  { id: "stand-1", uuid: "15468e00-3400-bb66-cecc-646d7c14458e", bvhFile: "avatar_stand_1.bvh", role: "idle-variant", looped: true, viewerAutoStop: true },
  { id: "stand-2", uuid: "370f3a20-6ca6-9971-848c-9a01bc42ae3c", bvhFile: "avatar_stand_2.bvh", role: "idle-variant", looped: true, viewerAutoStop: true },
  { id: "stand-3", uuid: "42b46214-4b44-79ae-deb8-0df61424ff4b", bvhFile: "avatar_stand_3.bvh", role: "idle-variant", looped: true, viewerAutoStop: true },
  { id: "stand-4", uuid: "f22fed8b-a5ed-2c93-64d5-bdd8b93c889f", bvhFile: "avatar_stand_4.bvh", role: "idle-variant", looped: true, viewerAutoStop: true },
  { id: "fly-slow", uuid: "2b5a38b2-5e00-3a97-a495-4c826bc443e6", bvhFile: "avatar_flyslow.bvh", role: "locomotion", looped: true },
  { id: "hover-up", uuid: "62c5de58-cb33-5743-3d07-9e4cd4352864", bvhFile: "avatar_hover_up.bvh", role: "locomotion", looped: true },
  { id: "hover-down", uuid: "20f063ea-8306-2562-0b07-5c853b37b31e", bvhFile: "avatar_hover_down.bvh", role: "locomotion", looped: true },
  { id: "land", uuid: "7a17b059-12b2-41b1-570a-186368b6aa6f", bvhFile: "avatar_land.bvh", role: "transition", looped: true, viewerAutoStop: true },
  { id: "soft-land", uuid: "f4f00d6e-b9fe-9292-f4cb-0ae06ea58d57", bvhFile: "avatar_soft_land.bvh", role: "transition", looped: true, viewerAutoStop: true },
  { id: "sit-female", uuid: "b1709c8d-ecd3-54a1-4f28-d55ac0840782", bvhFile: "avatar_sit_female.bvh", role: "sit", looped: true },
  { id: "sit-ground", uuid: "1c7600d6-661f-b87b-efe2-d7421eb93c86", bvhFile: "avatar_sit_ground.bvh", role: "sit", looped: true },
  { id: "sit-to-stand", uuid: "a8dee56f-2eae-9e7a-05a2-6fb92b97e21e", bvhFile: "avatar_sit_to_stand.bvh", role: "transition", looped: false },
  { id: "talk", uuid: "5c682a95-6da4-a463-0bf6-0f5b7be129d1", bvhFile: "avatar_talk.bvh", role: "speech", looped: false },
  { id: "standup", uuid: "3da1d753-028a-5446-24f3-9c9b856d9422", bvhFile: "avatar_standup.bvh", role: "transition", looped: true, viewerAutoStop: true },
  { id: "turn-left", uuid: "56e0ba0d-4a9f-7f27-6117-32f2ebbf6135", bvhFile: "avatar_turnleft.bvh", role: "locomotion", looped: true },
  { id: "turn-right", uuid: "2d6daa51-3192-6794-8e2e-a15f8338ec30", bvhFile: "avatar_turnright.bvh", role: "locomotion", looped: true },
] as const;
