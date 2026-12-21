# SL Default Animation Assets

This folder contains the original Second Life BVH motions used by Imago. This first expansion adds 16 default-state and locomotion clips that were missing from the existing 14-file bundle.

## Newly bundled clips

| File | Default role | SL loop / trigger behavior |
|---|---|---|
| `avatar_stand_1.bvh`–`avatar_stand_4.bvh` | Alternate standing idle loops | Viewer-triggered idle variants |
| `avatar_flyslow.bvh` | Slow flight | Loop |
| `avatar_hover_up.bvh`, `avatar_hover_down.bvh` | Vertical hover transitions | Loop / viewer-controlled |
| `avatar_land.bvh`, `avatar_soft_land.bvh` | Landing transitions | Viewer auto-stop |
| `avatar_sit_female.bvh` | Alternate seated idle | Loop |
| `avatar_sit_ground.bvh` | Ground sitting | Loop |
| `avatar_sit_to_stand.bvh` | Stand-up transition from sitting | One-shot |
| `avatar_talk.bvh` | Default speech gesture | One-shot, viewer chat-triggered |
| `avatar_standup.bvh` | Stand-up recovery transition | Viewer auto-stop |
| `avatar_turnleft.bvh`, `avatar_turnright.bvh` | Locomotion turning | Loop / viewer-controlled |

The source catalog is the Second Life Wiki's *Internal Animations* page. The Wiki identifies the downloadable BVH archive as Second Life avatar animation data licensed under Creative Commons 3.0. The upstream mirror used for these exact text files also carries an attribution notice identifying Linden Research, Inc. and CC BY 3.0.

## Attribution and license

Contains animation data © Linden Research, Inc. Licensed under CC BY 3.0:
https://creativecommons.org/licenses/by/3.0/

The attribution notice is preserved in [LICENSE-CC-BY-3.0.txt](../public/animations/sl/LICENSE-CC-BY-3.0.txt).

Sources:
- https://wiki.secondlife.com/wiki/Internal_Animations
- https://github.com/logue/vrm2sl/tree/6e309ec539ca05ee73d846dba7704286c1f9e502/frontend/public/animations

## Integration status

These files are bundled assets, not all automatically active animation states yet. The next integration pass must:
1. Add the new clips to the default-animation registry with the official UUID, loop and viewer auto-stop metadata.
2. Add idle variant selection and transition playback without overriding locomotion.
3. Validate each clip against Imago's canonical SL bone map and verify that sit / stand / landing transitions do not snap.
4. Keep procedural breathing, blinking, eye saccades and subtle idle overlays independent from the BVH body layer.

No generated or fabricated BVH files are included.
