# Imago Viewer (`imago-viewer`)

React + TypeScript + Three.js Web3D viewer and showroom platform with a **Firestorm-authentic PC menu & UI system**, **VRChat-style mobile touch UI**, **RuthAndRoth/Max** built-in default SL Bento avatar, **full 3D mesh surface walkability**, **Ultra-Water FFT ocean**, and **per-user monthly storage & traffic billing admin console**.

## Local Development

```bash
pnpm install
pnpm dev
```

- Main Viewer: `http://localhost:5173/` (`index.html`)
- Admin Console (Super Admin Billing & Sim Management): `http://localhost:5173/admin.html`
- Optional offline mirror of GitHub `RuthAndRoth/Max` meshes:

```bash
pnpm run sync:ruth-max
```

## Build & Test

```bash
pnpm typecheck
pnpm test
pnpm build
```
