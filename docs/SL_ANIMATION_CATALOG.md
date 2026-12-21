# Second Life animation catalogue in Imago

Imago keeps two deliberately separate datasets:

- `slAnimationStateCatalog.ts`: all animation UUID/state definitions parsed from the current Second Life Viewer `develop` branch `indra/llcharacter/llanimationstates.cpp`, including the viewer's `gUserAnimStates` list.
- `slInternalAnimations.ts`: the subset with a BVH clip currently bundled in `public/animations/sl` and mapped to Imago's avatar gesture runtime.

The full catalogue is not the same as a local playback library. Entries without a bundled BVH are shown as catalogue-only and are disabled in the UI. This prevents a UUID/name record from being misrepresented as an implemented animation. The Avatar Studio catalogue browser can inspect all 139 state definitions, while clearly marking user-triggerable actions and viewer-internal states.

## Regeneration\n\nWith a local checkout of the Second Life Viewer source, regenerate the catalogue from its current animation-state source and the BVH files bundled in Imago:\n\n\`\`\`bash\nnode scripts/generate-sl-animation-catalog.mjs ../viewer/indra/llcharacter/llanimationstates.cpp\n\`\`\`\n\nThe script detects local BVH files instead of assuming that every Viewer UUID has a playable asset.\n\n## Current coverage snapshot

- 139 animation state UUID definitions imported from the Viewer source.
- 69 states listed by the Viewer as user-triggerable.
- 14 BVH files currently bundled by Imago and exposed through the local gesture runtime.

The Viewer source is the authoritative source for the state names and UUIDs. The historic Second Life Wiki Internal Animations page is useful for BVH filenames, priorities, looping and descriptions, but explicitly dates its completeness claim to January 2013. Priorities and loop metadata are therefore not inferred for catalogue-only entries.

## Next implementation stages

1. Add the remaining BVH files from the official Second Life Avatar BVH archive after validating archive contents and licensing.
2. Parse per-bone priority metadata from BVH assets and implement concurrent per-bone animation blending.
3. Add independent facial expression clips and expression-channel blending.
4. Wire viewer state transitions (stand variants, turn, land, crouch-walk, sit/stand) to locomotion and avatar input state.

Sources:
- Second Life Viewer: `indra/llcharacter/llanimationstates.cpp` and `llanimationstates.h`.
- [Second Life Wiki — Internal Animations](https://wiki.secondlife.com/wiki/Internal_Animations).
- [Second Life Wiki — Client Asset Keys](https://wiki.secondlife.com/wiki/User:Kizmut_Smit/ClientAssetKeys).
