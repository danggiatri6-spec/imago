# RuthAndRoth/Max Default Built-In Avatar Attribution

- **Project**: Max – Open Source Mesh Avatar (`Max`, `Maxine`, `Maxwell`)
- **Repository**: https://github.com/RuthAndRoth/Max
- **License**: Creative Commons Attribution 4.0 International (**CC-BY-4.0**)
- **UV Map**: Second Life / OpenSim BOM UV (CC-BY Linden Lab)
- **Contributors**: Ada Radius, Ai Austin, Serie Sumei, Sundance Haiku, Curious Creator, Kayaker Magic, Tom Ernst (Owl Eyes), and the RuthAndRoth Community.

## Optional Offline Bundling
At runtime, the WebSL viewer automatically discovers and loads `.dae` / `.glb` avatar meshes from `https://github.com/RuthAndRoth/Max` (via jsDelivr / GitHub Raw) and falls back cleanly to the built-in SL Bento sculpted Max rig when offline.

To mirror the official repository meshes locally into `public/avatars/ruth-max/` for 100% air-gapped self-hosting, run:

```bash
pnpm run sync:ruth-max
```
