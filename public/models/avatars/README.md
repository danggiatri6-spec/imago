# Imago Showroom — SL Ruth/Roth bodies with AK Mesh Heads

Place the final uploaded GLB resources in this directory using these exact names:

- `female-ak-final-sl.glb` — official SL Ruth female body with an AK mesh head (Showroom target height 165 cm)
- `male-ak-final-sl.glb` — official SL Roth male body with an AK mesh head (Showroom target height 178 cm)

`src/pages/ShowroomPage.tsx` loads these files from `/models/avatars/`. The files are intentionally not replaced with procedural mannequins; keep the supplied skinned GLBs intact. The source files must be added to the repository before deployment for the Showroom base-body preview to load.

These are SL's Ruth (female) and Roth (male) base bodies with an AK Mesh Head. Both the body and AK Mesh Head are adapted to the same SL skeleton; the head is not a separate AK rig. Keep the Ruth/Roth SL skeleton, shared SL joint mapping, bind pose, skin weights, and skin indices as the source of truth. Preserve SL Bento facial joints used by the AK Mesh Head.

The Showroom animation retargeter resolves SL joint roles against the actual weighted joints in the supplied GLB. Legacy-compatible names are aliases for SL joint roles, not a second skeleton. Keep the source GLB skeleton and skin indices unchanged.
