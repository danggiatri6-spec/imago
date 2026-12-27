# Imago Showroom — SL Ruth/Roth bodies with AK Mesh Heads

Place the final uploaded GLB resources in this directory using these exact names:

- `female-ak-final-sl.glb` — official SL Ruth female body with an AK mesh head (Showroom target height 165 cm)
- `male-ak-final-sl.glb` — official SL Roth male body with an AK mesh head (Showroom target height 178 cm)

`src/pages/ShowroomPage.tsx` loads these files from `/models/avatars/`. The files are intentionally not replaced with procedural mannequins; keep the supplied skinned GLBs intact. The source files must be added to the repository before deployment for the Showroom base-body preview to load.

These are SL's Ruth (female) and Roth (male) base bodies; only the head is replaced by an AK mesh head. Keep the Ruth/Roth body skeleton, bind pose, skin weights, and skin indices as the source of truth. Do not treat the full avatar as a newly-rigged AK body.

The Showroom animation retargeter selects the candidate joint that has non-zero skin weights when a GLB contains both original SL joint names and AK compatibility aliases. Keep the source GLB skeleton and skin indices unchanged.
