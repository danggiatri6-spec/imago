# Imago Showroom AK SL Base Body assets

Place the final uploaded GLB resources in this directory using these exact names:

- `female-ak-final-sl.glb` — female SL body (Showroom target height 165 cm)
- `male-ak-final-sl.glb` — male SL body (Showroom target height 178 cm)

`src/pages/ShowroomPage.tsx` loads these files from `/models/avatars/`. The files are intentionally not replaced with procedural mannequins; keep the supplied skinned GLBs intact. The source files must be added to the repository before deployment for the Showroom base-body preview to load.

The Showroom animation retargeter selects the candidate joint that has non-zero skin weights when a GLB contains both original SL joint names and AK compatibility aliases. Keep the source GLB skeleton and skin indices unchanged.
