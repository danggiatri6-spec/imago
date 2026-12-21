/**
 * Generated from Second Life Viewer develop:
 * indra/llcharacter/llanimationstates.cpp (ANIM_AGENT UUID constants and gUserAnimStates).
 * This is a state/UUID catalogue, not a claim that every state has a bundled BVH file.
 */
export interface SlAnimationStateRecord {
  name: string;
  uuid: string;
  viewerSymbol: string;
  userPlayable: boolean;
  category: "locomotion" | "gesture" | "expression" | "viewer";
  bvhFile?: string;
  labelZh?: string;
  labelEn: string;
}

export const SL_ANIMATION_STATE_CATALOG: readonly SlAnimationStateRecord[] = [
  {
    "name": "express_afraid",
    "uuid": "6b61c8e8-4747-0d75-12d7-e49ff207a4ca",
    "viewerSymbol": "ANIM_AGENT_AFRAID",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Afraid"
  },
  {
    "name": "aim_r_bazooka",
    "uuid": "b5b4a67d-0aee-30d2-72cd-77b333e932ef",
    "viewerSymbol": "ANIM_AGENT_AIM_BAZOOKA_R",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Aim R Bazooka"
  },
  {
    "name": "aim_l_bow",
    "uuid": "46bb4359-de38-4ed8-6a22-f1f52fe8f506",
    "viewerSymbol": "ANIM_AGENT_AIM_BOW_L",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Aim L Bow"
  },
  {
    "name": "aim_r_handgun",
    "uuid": "3147d815-6338-b932-f011-16b56d9ac18b",
    "viewerSymbol": "ANIM_AGENT_AIM_HANDGUN_R",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Aim R Handgun"
  },
  {
    "name": "aim_r_rifle",
    "uuid": "ea633413-8006-180a-c3ba-96dd1d756720",
    "viewerSymbol": "ANIM_AGENT_AIM_RIFLE_R",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Aim R Rifle"
  },
  {
    "name": "express_anger",
    "uuid": "5747a48e-073e-c331-f6f3-7c2149613d3e",
    "viewerSymbol": "ANIM_AGENT_ANGRY",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Anger"
  },
  {
    "name": "away",
    "uuid": "fd037134-85d4-f241-72c6-4f42164fedee",
    "viewerSymbol": "ANIM_AGENT_AWAY",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Away"
  },
  {
    "name": "backflip",
    "uuid": "c4ca6188-9127-4f31-0158-23c4e2f93304",
    "viewerSymbol": "ANIM_AGENT_BACKFLIP",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Backflip"
  },
  {
    "name": "express_laugh",
    "uuid": "18b3a4b5-b463-bd48-e4b6-71eaac76c515",
    "viewerSymbol": "ANIM_AGENT_BELLY_LAUGH",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Laugh"
  },
  {
    "name": "blowkiss",
    "uuid": "db84829b-462c-ee83-1e27-9bbee66bd624",
    "viewerSymbol": "ANIM_AGENT_BLOW_KISS",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Blowkiss"
  },
  {
    "name": "express_bored",
    "uuid": "b906c4ba-703b-1940-32a3-0c7f7d791510",
    "viewerSymbol": "ANIM_AGENT_BORED",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Bored"
  },
  {
    "name": "bow",
    "uuid": "82e99230-c906-1403-4d9c-3889dd98daba",
    "viewerSymbol": "ANIM_AGENT_BOW",
    "userPlayable": true,
    "category": "gesture",
    "bvhFile": "avatar_bow.bvh",
    "labelZh": "鞠躬",
    "labelEn": "Bow"
  },
  {
    "name": "brush",
    "uuid": "349a3801-54f9-bf2c-3bd0-1ac89772af01",
    "viewerSymbol": "ANIM_AGENT_BRUSH",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Brush"
  },
  {
    "name": "busy",
    "uuid": "efcf670c-2d18-8128-973a-034ebc806b67",
    "viewerSymbol": "ANIM_AGENT_DO_NOT_DISTURB",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Busy"
  },
  {
    "name": "clap",
    "uuid": "9b0c1c4e-8ac7-7969-1494-28c874c4f668",
    "viewerSymbol": "ANIM_AGENT_CLAP",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Clap"
  },
  {
    "name": "courtbow",
    "uuid": "9ba1c942-08be-e43a-fb29-16ad440efc50",
    "viewerSymbol": "ANIM_AGENT_COURTBOW",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Courtbow"
  },
  {
    "name": "crouch",
    "uuid": "201f3fdf-cb1f-dbec-201f-7333e328ae7c",
    "viewerSymbol": "ANIM_AGENT_CROUCH",
    "userPlayable": false,
    "category": "locomotion",
    "bvhFile": "avatar_crouch.bvh",
    "labelZh": "蹲伏",
    "labelEn": "Crouch"
  },
  {
    "name": "crouchwalk",
    "uuid": "47f5f6fb-22e5-ae44-f871-73aaaf4a6022",
    "viewerSymbol": "ANIM_AGENT_CROUCHWALK",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Crouchwalk"
  },
  {
    "name": "express_cry",
    "uuid": "92624d3e-1068-f1aa-a5ec-8244585193ed",
    "viewerSymbol": "ANIM_AGENT_CRY",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Cry"
  },
  {
    "name": "turn_180",
    "uuid": "038fcec9-5ebd-8a8e-0e2e-6e71a0a1ac53",
    "viewerSymbol": "ANIM_AGENT_CUSTOMIZE",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Turn 180"
  },
  {
    "name": "turnback_180",
    "uuid": "6883a61a-b27b-5914-a61e-dda118a9ee2c",
    "viewerSymbol": "ANIM_AGENT_CUSTOMIZE_DONE",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Turnback 180"
  },
  {
    "name": "dance1",
    "uuid": "b68a3d7c-de9e-fc87-eec8-543d787e5b0d",
    "viewerSymbol": "ANIM_AGENT_DANCE1",
    "userPlayable": true,
    "category": "gesture",
    "bvhFile": "avatar_dance1.bvh",
    "labelZh": "舞蹈 1",
    "labelEn": "Dance1"
  },
  {
    "name": "dance2",
    "uuid": "928cae18-e31d-76fd-9cc9-2f55160ff818",
    "viewerSymbol": "ANIM_AGENT_DANCE2",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Dance2"
  },
  {
    "name": "dance3",
    "uuid": "30047778-10ea-1af7-6881-4db7a3a5a114",
    "viewerSymbol": "ANIM_AGENT_DANCE3",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Dance3"
  },
  {
    "name": "dance4",
    "uuid": "951469f4-c7b2-c818-9dee-ad7eea8c30b7",
    "viewerSymbol": "ANIM_AGENT_DANCE4",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Dance4"
  },
  {
    "name": "dance5",
    "uuid": "4bd69a1d-1114-a0b4-625f-84e0a5237155",
    "viewerSymbol": "ANIM_AGENT_DANCE5",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Dance5"
  },
  {
    "name": "dance6",
    "uuid": "cd28b69b-9c95-bb78-3f94-8d605ff1bb12",
    "viewerSymbol": "ANIM_AGENT_DANCE6",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Dance6"
  },
  {
    "name": "dance7",
    "uuid": "a54d8ee2-28bb-80a9-7f0c-7afbbe24a5d6",
    "viewerSymbol": "ANIM_AGENT_DANCE7",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Dance7"
  },
  {
    "name": "dance8",
    "uuid": "b0dc417c-1f11-af36-2e80-7e7489fa7cdc",
    "viewerSymbol": "ANIM_AGENT_DANCE8",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Dance8"
  },
  {
    "name": "dead",
    "uuid": "57abaae6-1d17-7b1b-5f98-6d11a6411276",
    "viewerSymbol": "ANIM_AGENT_DEAD",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Dead"
  },
  {
    "name": "drink",
    "uuid": "0f86e355-dd31-a61c-fdb0-3a96b9aad05f",
    "viewerSymbol": "ANIM_AGENT_DRINK",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Drink"
  },
  {
    "name": "express_embarrased",
    "uuid": "514af488-9051-044a-b3fc-d4dbf76377c6",
    "viewerSymbol": "ANIM_AGENT_EMBARRASSED",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Embarrased"
  },
  {
    "name": "express_afraid_emote",
    "uuid": "aa2df84d-cf8f-7218-527b-424a52de766e",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_AFRAID",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Afraid Emote"
  },
  {
    "name": "express_anger_emote",
    "uuid": "1a03b575-9634-b62a-5767-3a679e81f4de",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_ANGER",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Anger Emote"
  },
  {
    "name": "express_bored_emote",
    "uuid": "214aa6c1-ba6a-4578-f27c-ce7688f61d0d",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_BORED",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Bored Emote"
  },
  {
    "name": "express_cry_emote",
    "uuid": "d535471b-85bf-3b4d-a542-93bea4f59d33",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_CRY",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Cry Emote"
  },
  {
    "name": "express_disdain",
    "uuid": "d4416ff1-09d3-300f-4183-1b68a19b9fc1",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_DISDAIN",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Disdain"
  },
  {
    "name": "express_embarrassed_emote",
    "uuid": "0b8c8211-d78c-33e8-fa28-c51a9594e424",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_EMBARRASSED",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Embarrassed Emote"
  },
  {
    "name": "express_frown",
    "uuid": "fee3df48-fa3d-1015-1e26-a205810e3001",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_FROWN",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Frown"
  },
  {
    "name": "express_kiss",
    "uuid": "1e8d90cc-a84e-e135-884c-7c82c8b03a14",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_KISS",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Kiss"
  },
  {
    "name": "express_laugh_emote",
    "uuid": "62570842-0950-96f8-341c-809e65110823",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_LAUGH",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Laugh Emote"
  },
  {
    "name": "express_open_mouth",
    "uuid": "d63bc1f9-fc81-9625-a0c6-007176d82eb7",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_OPEN_MOUTH",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Open Mouth"
  },
  {
    "name": "express_repulsed",
    "uuid": "f76cda94-41d4-a229-2872-e0296e58afe1",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_REPULSED",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Repulsed"
  },
  {
    "name": "express_sad_emote",
    "uuid": "eb6ebfb2-a4b3-a19c-d388-4dd5c03823f7",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_SAD",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Sad Emote"
  },
  {
    "name": "express_shrug_emote",
    "uuid": "a351b1bc-cc94-aac2-7bea-a7e6ebad15ef",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_SHRUG",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Shrug Emote"
  },
  {
    "name": "express_smile",
    "uuid": "b7c7c833-e3d3-c4e3-9fc0-131237446312",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_SMILE",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Smile"
  },
  {
    "name": "express_surprise_emote",
    "uuid": "728646d9-cc79-08b2-32d6-937f0a835c24",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_SURPRISE",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Surprise Emote"
  },
  {
    "name": "express_tongue_out",
    "uuid": "835965c6-7f2f-bda2-5deb-2478737f91bf",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_TONGUE_OUT",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Tongue Out"
  },
  {
    "name": "express_toothsmile",
    "uuid": "b92ec1a5-e7ce-a76b-2b05-bcdb9311417e",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_TOOTHSMILE",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Toothsmile"
  },
  {
    "name": "express_wink_emote",
    "uuid": "da020525-4d94-59d6-23d7-81fdebf33148",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_WINK",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Wink Emote"
  },
  {
    "name": "express_worry",
    "uuid": "9c05e5c7-6f07-6ca4-ed5a-b230390c3950",
    "viewerSymbol": "ANIM_AGENT_EXPRESS_WORRY",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Worry"
  },
  {
    "name": "falldown",
    "uuid": "666307d9-a860-572d-6fd4-c3ab8865c094",
    "viewerSymbol": "ANIM_AGENT_FALLDOWN",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Falldown"
  },
  {
    "name": "female_run_new",
    "uuid": "85995026-eade-5d78-d364-94a64512cb66",
    "viewerSymbol": "ANIM_AGENT_FEMALE_RUN_NEW",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Female Run New"
  },
  {
    "name": "female_walk",
    "uuid": "f5fc7433-043d-e819-8298-f519a119b688",
    "viewerSymbol": "ANIM_AGENT_FEMALE_WALK",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Female Walk"
  },
  {
    "name": "female_walk_new",
    "uuid": "d60c41d2-7c24-7074-d3fa-6101cea22a51",
    "viewerSymbol": "ANIM_AGENT_FEMALE_WALK_NEW",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Female Walk New"
  },
  {
    "name": "angry_fingerwag",
    "uuid": "c1bc7f36-3ba0-d844-f93c-93be945d644f",
    "viewerSymbol": "ANIM_AGENT_FINGER_WAG",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Angry Fingerwag"
  },
  {
    "name": "fist_pump",
    "uuid": "7db00ccd-f380-f3ee-439d-61968ec69c8a",
    "viewerSymbol": "ANIM_AGENT_FIST_PUMP",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Fist Pump"
  },
  {
    "name": "fly",
    "uuid": "aec4610c-757f-bc4e-c092-c6e9caf18daf",
    "viewerSymbol": "ANIM_AGENT_FLY",
    "userPlayable": false,
    "category": "locomotion",
    "bvhFile": "avatar_fly.bvh",
    "labelZh": "飞行",
    "labelEn": "Fly"
  },
  {
    "name": "flyslow",
    "uuid": "2b5a38b2-5e00-3a97-a495-4c826bc443e6",
    "viewerSymbol": "ANIM_AGENT_FLYSLOW",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Flyslow"
  },
  {
    "name": "hello",
    "uuid": "9b29cd61-c45b-5689-ded2-91756b8d76a9",
    "viewerSymbol": "ANIM_AGENT_HELLO",
    "userPlayable": true,
    "category": "gesture",
    "bvhFile": "avatar_hello.bvh",
    "labelZh": "挥手问候",
    "labelEn": "Hello"
  },
  {
    "name": "hold_r_bazooka",
    "uuid": "ef62d355-c815-4816-2474-b1acc21094a6",
    "viewerSymbol": "ANIM_AGENT_HOLD_BAZOOKA_R",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Hold R Bazooka"
  },
  {
    "name": "hold_l_bow",
    "uuid": "8b102617-bcba-037b-86c1-b76219f90c88",
    "viewerSymbol": "ANIM_AGENT_HOLD_BOW_L",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Hold L Bow"
  },
  {
    "name": "hold_r_handgun",
    "uuid": "efdc1727-8b8a-c800-4077-975fc27ee2f2",
    "viewerSymbol": "ANIM_AGENT_HOLD_HANDGUN_R",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Hold R Handgun"
  },
  {
    "name": "hold_r_rifle",
    "uuid": "3d94bad0-c55b-7dcc-8763-033c59405d33",
    "viewerSymbol": "ANIM_AGENT_HOLD_RIFLE_R",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Hold R Rifle"
  },
  {
    "name": "hold_throw_r",
    "uuid": "7570c7b5-1f22-56dd-56ef-a9168241bbb6",
    "viewerSymbol": "ANIM_AGENT_HOLD_THROW_R",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Hold Throw R"
  },
  {
    "name": "hover",
    "uuid": "4ae8016b-31b9-03bb-c401-b1ea941db41d",
    "viewerSymbol": "ANIM_AGENT_HOVER",
    "userPlayable": false,
    "category": "locomotion",
    "bvhFile": "avatar_hover.bvh",
    "labelZh": "悬停",
    "labelEn": "Hover"
  },
  {
    "name": "hover_down",
    "uuid": "20f063ea-8306-2562-0b07-5c853b37b31e",
    "viewerSymbol": "ANIM_AGENT_HOVER_DOWN",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Hover Down"
  },
  {
    "name": "hover_up",
    "uuid": "62c5de58-cb33-5743-3d07-9e4cd4352864",
    "viewerSymbol": "ANIM_AGENT_HOVER_UP",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Hover Up"
  },
  {
    "name": "impatient",
    "uuid": "5ea3991f-c293-392e-6860-91dfa01278a3",
    "viewerSymbol": "ANIM_AGENT_IMPATIENT",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Impatient"
  },
  {
    "name": "jump",
    "uuid": "2305bd75-1ca9-b03b-1faa-b176b8a8c49e",
    "viewerSymbol": "ANIM_AGENT_JUMP",
    "userPlayable": false,
    "category": "locomotion",
    "bvhFile": "avatar_jump.bvh",
    "labelZh": "跳跃",
    "labelEn": "Jump"
  },
  {
    "name": "jumpforjoy",
    "uuid": "709ea28e-1573-c023-8bf8-520c8bc637fa",
    "viewerSymbol": "ANIM_AGENT_JUMP_FOR_JOY",
    "userPlayable": true,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Jumpforjoy",
    "bvhFile": "avatar_jumpforjoy.bvh"
  },
  {
    "name": "kissmybutt",
    "uuid": "19999406-3a3a-d58c-a2ac-d72e555dcf51",
    "viewerSymbol": "ANIM_AGENT_KISS_MY_BUTT",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Kissmybutt"
  },
  {
    "name": "land",
    "uuid": "7a17b059-12b2-41b1-570a-186368b6aa6f",
    "viewerSymbol": "ANIM_AGENT_LAND",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Land"
  },
  {
    "name": "laugh_short",
    "uuid": "ca5b3f14-3194-7a2b-c894-aa699b718d1f",
    "viewerSymbol": "ANIM_AGENT_LAUGH_SHORT",
    "userPlayable": true,
    "category": "gesture",
    "bvhFile": "avatar_laugh_short.bvh",
    "labelZh": "短笑",
    "labelEn": "Laugh Short"
  },
  {
    "name": "soft_land",
    "uuid": "f4f00d6e-b9fe-9292-f4cb-0ae06ea58d57",
    "viewerSymbol": "ANIM_AGENT_MEDIUM_LAND",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Soft Land"
  },
  {
    "name": "motorcycle_sit",
    "uuid": "08464f78-3a8e-2944-cba5-0c94aff3af29",
    "viewerSymbol": "ANIM_AGENT_MOTORCYCLE_SIT",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Motorcycle Sit"
  },
  {
    "name": "musclebeach",
    "uuid": "315c3a41-a5f3-0ba4-27da-f893f769e69b",
    "viewerSymbol": "ANIM_AGENT_MUSCLE_BEACH",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Musclebeach"
  },
  {
    "name": "no_head",
    "uuid": "5a977ed9-7f72-44e9-4c4c-6e913df8ae74",
    "viewerSymbol": "ANIM_AGENT_NO",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "No Head"
  },
  {
    "name": "no_unhappy",
    "uuid": "d83fa0e5-97ed-7eb2-e798-7bd006215cb4",
    "viewerSymbol": "ANIM_AGENT_NO_UNHAPPY",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "No Unhappy"
  },
  {
    "name": "nyanya",
    "uuid": "f061723d-0a18-754f-66ee-29a44795a32f",
    "viewerSymbol": "ANIM_AGENT_NYAH_NYAH",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Nyanya"
  },
  {
    "name": "punch_onetwo",
    "uuid": "eefc79be-daae-a239-8c04-890f5d23654a",
    "viewerSymbol": "ANIM_AGENT_ONETWO_PUNCH",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Punch Onetwo"
  },
  {
    "name": "peace",
    "uuid": "b312b10e-65ab-a0a4-8b3c-1326ea8e3ed9",
    "viewerSymbol": "ANIM_AGENT_PEACE",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Peace"
  },
  {
    "name": "point_me",
    "uuid": "17c024cc-eef2-f6a0-3527-9869876d7752",
    "viewerSymbol": "ANIM_AGENT_POINT_ME",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Point Me"
  },
  {
    "name": "point_you",
    "uuid": "ec952cca-61ef-aa3b-2789-4d1344f016de",
    "viewerSymbol": "ANIM_AGENT_POINT_YOU",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Point You"
  },
  {
    "name": "prejump",
    "uuid": "7a4e87fe-de39-6fcb-6223-024b00893244",
    "viewerSymbol": "ANIM_AGENT_PRE_JUMP",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Prejump",
    "bvhFile": "avatar_prejump.bvh"
  },
  {
    "name": "punch_l",
    "uuid": "f3300ad9-3462-1d07-2044-0fef80062da0",
    "viewerSymbol": "ANIM_AGENT_PUNCH_LEFT",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Punch L"
  },
  {
    "name": "punch_r",
    "uuid": "c8e42d32-7310-6906-c903-cab5d4a34656",
    "viewerSymbol": "ANIM_AGENT_PUNCH_RIGHT",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Punch R"
  },
  {
    "name": "express_repulsed",
    "uuid": "36f81a92-f076-5893-dc4b-7c3795e487cf",
    "viewerSymbol": "ANIM_AGENT_REPULSED",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Repulsed"
  },
  {
    "name": "kick_roundhouse_r",
    "uuid": "49aea43b-5ac3-8a44-b595-96100af0beda",
    "viewerSymbol": "ANIM_AGENT_ROUNDHOUSE_KICK",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Kick Roundhouse R"
  },
  {
    "name": "rps_countdown",
    "uuid": "35db4f7e-28c2-6679-cea9-3ee108f7fc7f",
    "viewerSymbol": "ANIM_AGENT_RPS_COUNTDOWN",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Rps Countdown"
  },
  {
    "name": "rps_paper",
    "uuid": "0836b67f-7f7b-f37b-c00a-460dc1521f5a",
    "viewerSymbol": "ANIM_AGENT_RPS_PAPER",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Rps Paper"
  },
  {
    "name": "rps_rock",
    "uuid": "42dd95d5-0bc6-6392-f650-777304946c0f",
    "viewerSymbol": "ANIM_AGENT_RPS_ROCK",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Rps Rock"
  },
  {
    "name": "rps_scissors",
    "uuid": "16803a9f-5140-e042-4d7b-d28ba247c325",
    "viewerSymbol": "ANIM_AGENT_RPS_SCISSORS",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Rps Scissors"
  },
  {
    "name": "run",
    "uuid": "05ddbff8-aaa9-92a1-2b74-8fe77a29b445",
    "viewerSymbol": "ANIM_AGENT_RUN",
    "userPlayable": false,
    "category": "locomotion",
    "bvhFile": "avatar_run.bvh",
    "labelZh": "奔跑",
    "labelEn": "Run"
  },
  {
    "name": "run_new",
    "uuid": "1ab1b236-cd08-21e6-0cbc-0d923fc6eca2",
    "viewerSymbol": "ANIM_AGENT_RUN_NEW",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Run New"
  },
  {
    "name": "express_sad",
    "uuid": "0eb702e2-cc5a-9a88-56a5-661a55c0676a",
    "viewerSymbol": "ANIM_AGENT_SAD",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Sad"
  },
  {
    "name": "salute",
    "uuid": "cd7668a6-7011-d7e2-ead8-fc69eff1a104",
    "viewerSymbol": "ANIM_AGENT_SALUTE",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Salute"
  },
  {
    "name": "shoot_l_bow",
    "uuid": "e04d450d-fdb5-0432-fd68-818aaf5935f8",
    "viewerSymbol": "ANIM_AGENT_SHOOT_BOW_L",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Shoot L Bow"
  },
  {
    "name": "shout",
    "uuid": "6bd01860-4ebd-127a-bb3d-d1427e8e0c42",
    "viewerSymbol": "ANIM_AGENT_SHOUT",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Shout"
  },
  {
    "name": "express_shrug",
    "uuid": "70ea714f-3a97-d742-1b01-590a8fcd1db5",
    "viewerSymbol": "ANIM_AGENT_SHRUG",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Shrug"
  },
  {
    "name": "sit",
    "uuid": "1a5fe8ac-a804-8a5d-7cbd-56bd83184568",
    "viewerSymbol": "ANIM_AGENT_SIT",
    "userPlayable": false,
    "category": "locomotion",
    "bvhFile": "avatar_sit.bvh",
    "labelZh": "坐姿",
    "labelEn": "Sit"
  },
  {
    "name": "sit_female",
    "uuid": "b1709c8d-ecd3-54a1-4f28-d55ac0840782",
    "viewerSymbol": "ANIM_AGENT_SIT_FEMALE",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Sit Female"
  },
  {
    "name": "sit_generic",
    "uuid": "245f3c54-f1c0-bf2e-811f-46d8eeb386e7",
    "viewerSymbol": "ANIM_AGENT_SIT_GENERIC",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Sit Generic"
  },
  {
    "name": "sit_ground",
    "uuid": "1c7600d6-661f-b87b-efe2-d7421eb93c86",
    "viewerSymbol": "ANIM_AGENT_SIT_GROUND",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Sit Ground"
  },
  {
    "name": "sit_ground_constrained",
    "uuid": "1a2bd58e-87ff-0df8-0b4c-53e047b0bb6e",
    "viewerSymbol": "ANIM_AGENT_SIT_GROUND_CONSTRAINED",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Sit Ground Constrained"
  },
  {
    "name": "sit_to_stand",
    "uuid": "a8dee56f-2eae-9e7a-05a2-6fb92b97e21e",
    "viewerSymbol": "ANIM_AGENT_SIT_TO_STAND",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Sit To Stand"
  },
  {
    "name": "sleep",
    "uuid": "f2bed5f9-9d44-39af-b0cd-257b2a17fe40",
    "viewerSymbol": "ANIM_AGENT_SLEEP",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Sleep"
  },
  {
    "name": "smoke_idle",
    "uuid": "d2f2ee58-8ad1-06c9-d8d3-3827ba31567a",
    "viewerSymbol": "ANIM_AGENT_SMOKE_IDLE",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Smoke Idle"
  },
  {
    "name": "smoke_inhale",
    "uuid": "6802d553-49da-0778-9f85-1599a2266526",
    "viewerSymbol": "ANIM_AGENT_SMOKE_INHALE",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Smoke Inhale"
  },
  {
    "name": "smoke_throw_down",
    "uuid": "0a9fb970-8b44-9114-d3a9-bf69cfe804d6",
    "viewerSymbol": "ANIM_AGENT_SMOKE_THROW_DOWN",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Smoke Throw Down"
  },
  {
    "name": "snapshot",
    "uuid": "eae8905b-271a-99e2-4c0e-31106afd100c",
    "viewerSymbol": "ANIM_AGENT_SNAPSHOT",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Snapshot"
  },
  {
    "name": "stand",
    "uuid": "2408fe9e-df1d-1d7d-f4ff-1384fa7b350f",
    "viewerSymbol": "ANIM_AGENT_STAND",
    "userPlayable": false,
    "category": "locomotion",
    "bvhFile": "avatar_stand.bvh",
    "labelZh": "站立",
    "labelEn": "Stand"
  },
  {
    "name": "standup",
    "uuid": "3da1d753-028a-5446-24f3-9c9b856d9422",
    "viewerSymbol": "ANIM_AGENT_STANDUP",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Standup"
  },
  {
    "name": "stand_1",
    "uuid": "15468e00-3400-bb66-cecc-646d7c14458e",
    "viewerSymbol": "ANIM_AGENT_STAND_1",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Stand 1"
  },
  {
    "name": "stand_2",
    "uuid": "370f3a20-6ca6-9971-848c-9a01bc42ae3c",
    "viewerSymbol": "ANIM_AGENT_STAND_2",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Stand 2"
  },
  {
    "name": "stand_3",
    "uuid": "42b46214-4b44-79ae-deb8-0df61424ff4b",
    "viewerSymbol": "ANIM_AGENT_STAND_3",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Stand 3"
  },
  {
    "name": "stand_4",
    "uuid": "f22fed8b-a5ed-2c93-64d5-bdd8b93c889f",
    "viewerSymbol": "ANIM_AGENT_STAND_4",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Stand 4"
  },
  {
    "name": "stretch",
    "uuid": "80700431-74ec-a008-14f8-77575e73693f",
    "viewerSymbol": "ANIM_AGENT_STRETCH",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Stretch"
  },
  {
    "name": "stride",
    "uuid": "1cb562b0-ba21-2202-efb3-30f82cdf9595",
    "viewerSymbol": "ANIM_AGENT_STRIDE",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Stride"
  },
  {
    "name": "surf",
    "uuid": "41426836-7437-7e89-025d-0aa4d10f1d69",
    "viewerSymbol": "ANIM_AGENT_SURF",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Surf"
  },
  {
    "name": "express_surprise",
    "uuid": "313b9881-4302-73c0-c7d0-0e7a36b6c224",
    "viewerSymbol": "ANIM_AGENT_SURPRISE",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Surprise"
  },
  {
    "name": "sword_strike_r",
    "uuid": "85428680-6bf9-3e64-b489-6f81087c24bd",
    "viewerSymbol": "ANIM_AGENT_SWORD_STRIKE",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Sword Strike R"
  },
  {
    "name": "talk",
    "uuid": "5c682a95-6da4-a463-0bf6-0f5b7be129d1",
    "viewerSymbol": "ANIM_AGENT_TALK",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Talk"
  },
  {
    "name": "angry_tantrum",
    "uuid": "11000694-3f41-adc2-606b-eee1d66f3724",
    "viewerSymbol": "ANIM_AGENT_TANTRUM",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Angry Tantrum"
  },
  {
    "name": "throw_r",
    "uuid": "aa134404-7dac-7aca-2cba-435f9db875ca",
    "viewerSymbol": "ANIM_AGENT_THROW_R",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Throw R"
  },
  {
    "name": "tryon_shirt",
    "uuid": "83ff59fe-2346-f236-9009-4e3608af64c1",
    "viewerSymbol": "ANIM_AGENT_TRYON_SHIRT",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Tryon Shirt"
  },
  {
    "name": "turnleft",
    "uuid": "56e0ba0d-4a9f-7f27-6117-32f2ebbf6135",
    "viewerSymbol": "ANIM_AGENT_TURNLEFT",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Turnleft"
  },
  {
    "name": "turnright",
    "uuid": "2d6daa51-3192-6794-8e2e-a15f8338ec30",
    "viewerSymbol": "ANIM_AGENT_TURNRIGHT",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Turnright"
  },
  {
    "name": "type",
    "uuid": "c541c47f-e0c0-058b-ad1a-d6ae3a4584d9",
    "viewerSymbol": "ANIM_AGENT_TYPE",
    "userPlayable": false,
    "category": "viewer",
    "labelZh": "",
    "labelEn": "Type"
  },
  {
    "name": "walk",
    "uuid": "6ed24bd8-91aa-4b12-ccc7-c97c857ab4e0",
    "viewerSymbol": "ANIM_AGENT_WALK",
    "userPlayable": false,
    "category": "locomotion",
    "bvhFile": "avatar_walk.bvh",
    "labelZh": "行走",
    "labelEn": "Walk"
  },
  {
    "name": "walk_new",
    "uuid": "33339176-7ddc-9397-94a4-bf3403cbc8f5",
    "viewerSymbol": "ANIM_AGENT_WALK_NEW",
    "userPlayable": false,
    "category": "locomotion",
    "labelZh": "",
    "labelEn": "Walk New"
  },
  {
    "name": "whisper",
    "uuid": "7693f268-06c7-ea71-fa21-2b30d6533f8f",
    "viewerSymbol": "ANIM_AGENT_WHISPER",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Whisper"
  },
  {
    "name": "whistle",
    "uuid": "b1ed7982-c68e-a982-7561-52a88a5298c0",
    "viewerSymbol": "ANIM_AGENT_WHISTLE",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Whistle"
  },
  {
    "name": "express_wink",
    "uuid": "869ecdad-a44b-671e-3266-56aef2e3ac2e",
    "viewerSymbol": "ANIM_AGENT_WINK",
    "userPlayable": true,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Wink"
  },
  {
    "name": "wink_hollywood",
    "uuid": "c0c4030f-c02b-49de-24ba-2331f43fe41c",
    "viewerSymbol": "ANIM_AGENT_WINK_HOLLYWOOD",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Wink Hollywood"
  },
  {
    "name": "express_worry",
    "uuid": "9f496bd2-589a-709f-16cc-69bf7df1d36c",
    "viewerSymbol": "ANIM_AGENT_WORRY",
    "userPlayable": false,
    "category": "expression",
    "labelZh": "",
    "labelEn": "Express Worry"
  },
  {
    "name": "yes_head",
    "uuid": "15dd911d-be82-2856-26db-27659b142875",
    "viewerSymbol": "ANIM_AGENT_YES",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Yes Head"
  },
  {
    "name": "yes_happy",
    "uuid": "b8c8b2a3-9008-1771-3bfc-90924955ab2d",
    "viewerSymbol": "ANIM_AGENT_YES_HAPPY",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Yes Happy"
  },
  {
    "name": "yoga_float",
    "uuid": "42ecd00b-9947-a97c-400a-bbc9174c7aeb",
    "viewerSymbol": "ANIM_AGENT_YOGA_FLOAT",
    "userPlayable": true,
    "category": "gesture",
    "labelZh": "",
    "labelEn": "Yoga Float"
  }
] as const;

export const SL_ANIMATION_STATE_BY_UUID: ReadonlyMap<string, SlAnimationStateRecord> =
  new Map(SL_ANIMATION_STATE_CATALOG.map((entry) => [entry.uuid.toLowerCase(), entry]));

export const SL_ANIMATION_STATE_BY_NAME: ReadonlyMap<string, SlAnimationStateRecord> = (() => {
  const index = new Map<string, SlAnimationStateRecord>();
  for (const entry of SL_ANIMATION_STATE_CATALOG) {
    if (!index.has(entry.name)) index.set(entry.name, entry);
  }
  return index;
})();

export function getSlAnimationStatesByName(name: string): SlAnimationStateRecord[] {
  return SL_ANIMATION_STATE_CATALOG.filter((entry) => entry.name === name);
}

export function getSlAnimationStateByUuid(uuid: string): SlAnimationStateRecord | undefined {
  return SL_ANIMATION_STATE_BY_UUID.get(uuid.toLowerCase());
}

export function getSlAnimationStateByName(name: string): SlAnimationStateRecord | undefined {
  return SL_ANIMATION_STATE_BY_NAME.get(name);
}

export function getBundledSlAnimationStates(): SlAnimationStateRecord[] {
  return SL_ANIMATION_STATE_CATALOG.filter((entry) => entry.bvhFile !== undefined);
}

export function getUnbundledUserSlAnimationStates(): SlAnimationStateRecord[] {
  return SL_ANIMATION_STATE_CATALOG.filter((entry) => entry.userPlayable && entry.bvhFile === undefined);
}
