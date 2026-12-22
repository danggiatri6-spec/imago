import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { detectRenderPipelineProfile } from "../assets/renderPipelineTier";
import {
  loadSimAssetPackForRuntime,
  type LoadedSimAssetPackRuntime,
} from "../assets/simAssetRuntimeLoader";
import {
  PONLAI_TERRAIN_EXTENT,
  PONLAI_WATER_LEVEL_Y,
  samplePonlaiIslandHeight,
  samplePonlaiIslandSdf,
} from "./ponlaiHeightfield";

export interface PonlaiIslandSceneLayerProps {
  worldId?: string;
  sampleGroundHeight: (x: number, z: number) => number;
  waterLevelY: number;
  sunDir: [number, number, number];
  sunColor: string;
  zenithColor: string;
  horizonColor: string;
  fogColor: string;
  isNight: boolean;
  reducedMotion?: boolean;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/**
 * 320x320 Ultra-High-Resolution Sea-Cliff Island Terrain (204,800 triangles).
 * Vertex colors encode plateau olive grass, sheer stratified pale-grey limestone cliffs,
 * dark wet sea-cave overhangs, and pale turquoise-lit shallow reef seabed.
 * Uses MeshStandardMaterial so real Three.js directional shadows from all bamboo stalks
 * fall crisply across the sunlit grassy clearing!
 */
function createPonlaiCliffTerrainGeometry(segs = 320): THREE.BufferGeometry {
  const base = new THREE.PlaneGeometry(PONLAI_TERRAIN_EXTENT, PONLAI_TERRAIN_EXTENT, segs, segs);
  base.rotateX(-Math.PI / 2);
  const pos = base.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, samplePonlaiIslandHeight(x, z));
  }
  pos.needsUpdate = true;
  base.computeVertexNormals();

  const norm = base.attributes.normal as THREE.BufferAttribute;
  const idx = base.index!;

  // Split triangles into 3 PBR material groups with tailored non-stretched world-space UVs
  const groupTris: [number[], number[], number[]] = [[], [], []];
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t);
    const b = idx.getX(t + 1);
    const c = idx.getX(t + 2);
    const avgY = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
    const avgNy = (norm.getY(a) + norm.getY(b) + norm.getY(c)) / 3;
    if (avgY >= 2.45 && avgNy >= 0.72) {
      groupTris[0].push(a, b, c);
    } else if (avgY >= -0.35) {
      groupTris[1].push(a, b, c);
    } else {
      groupTris[2].push(a, b, c);
    }
  }

  const totalVerts = groupTris[0].length + groupTris[1].length + groupTris[2].length;
  const outPos = new Float32Array(totalVerts * 3);
  const outNorm = new Float32Array(totalVerts * 3);
  const outUv = new Float32Array(totalVerts * 2);
  const outCol = new Float32Array(totalVerts * 3);

  const geo = new THREE.BufferGeometry();
  let cursor = 0;

  const reefShallow = new THREE.Color("#b4e3e6");
  const reefMid = new THREE.Color("#5c98a8");
  const deepFloor = new THREE.Color("#103b58");
  const cliffTintLight = new THREE.Color("#d8dde2");
  const cliffTintDark = new THREE.Color("#56606b");
  const tmpCol = new THREE.Color();

  for (let g = 0; g < 3; g++) {
    const tris = groupTris[g]!;
    const groupStart = cursor;
    for (let k = 0; k < tris.length; k++) {
      const vi = tris[k]!;
      const x = pos.getX(vi);
      const y = pos.getY(vi);
      const z = pos.getZ(vi);
      const nx = norm.getX(vi);
      const ny = norm.getY(vi);
      const nz = norm.getZ(vi);

      outPos[cursor * 3] = x;
      outPos[cursor * 3 + 1] = y;
      outPos[cursor * 3 + 2] = z;

      outNorm[cursor * 3] = nx;
      outNorm[cursor * 3 + 1] = ny;
      outNorm[cursor * 3 + 2] = nz;

      if (g === 0) {
        // Meadow plateau: crisp tiled world XZ UVs
        outUv[cursor * 2] = x * 0.14;
        outUv[cursor * 2 + 1] = z * 0.14;
        const shade = 0.88 + 0.12 * (Math.sin(x * 0.12 + z * 0.09) * 0.5 + 0.5);
        outCol[cursor * 3] = shade;
        outCol[cursor * 3 + 1] = shade;
        outCol[cursor * 3 + 2] = shade;
      } else if (g === 1) {
        // Sheer sea cliff: triplanar wall projection so horizontal strata NEVER stretch!
        const horiz = Math.abs(nx) > Math.abs(nz) ? z : x;
        outUv[cursor * 2] = horiz * 0.18;
        outUv[cursor * 2 + 1] = y * 0.24;
        const wetGrad = Math.max(0, Math.min(1, (y + 0.2) / 2.6));
        tmpCol.copy(cliffTintDark).lerp(cliffTintLight, wetGrad);
        outCol[cursor * 3] = tmpCol.r;
        outCol[cursor * 3 + 1] = tmpCol.g;
        outCol[cursor * 3 + 2] = tmpCol.b;
      } else {
        // Submerged turquoise reef & deep seabed
        outUv[cursor * 2] = x * 0.09;
        outUv[cursor * 2 + 1] = z * 0.09;
        const depth = Math.max(0, -y);
        const shallow = Math.exp(-depth * 0.36);
        tmpCol.copy(deepFloor).lerp(reefMid, shallow).lerp(reefShallow, shallow * shallow * 0.85);
        outCol[cursor * 3] = tmpCol.r;
        outCol[cursor * 3 + 1] = tmpCol.g;
        outCol[cursor * 3 + 2] = tmpCol.b;
      }
      cursor++;
    }
    geo.addGroup(groupStart, tris.length, g);
  }

  base.dispose();
  geo.setAttribute("position", new THREE.BufferAttribute(outPos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(outNorm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(outUv, 2));
  geo.setAttribute("color", new THREE.BufferAttribute(outCol, 3));
  return geo;
}

function createTerrainDetailTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext("2d");

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext("2d");

  const rand = seededRand(90210);
  if (actx && bctx) {
    actx.fillStyle = "#e6e8e3";
    actx.fillRect(0, 0, size, size);
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, size, size);

    // Fine mineral grain + grass turf stipple + rock fracture streaks
    for (let i = 0; i < 16000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.6 + rand() * 2.4;
      const v = Math.floor(185 + (rand() - 0.5) * 65);
      actx.fillStyle = `rgb(${v},${Math.min(255, v + 4)},${Math.max(0, v - 4)})`;
      actx.fillRect(x, y, r, r);

      const bv = Math.floor(128 + (rand() - 0.5) * 115);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, r * 1.15, r * 0.9);
    }

    // Crisp micro-fracture lines for limestone cliff grain
    for (let i = 0; i < 180; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 12 + rand() * 44;
      const ang = (rand() - 0.5) * 0.45;
      actx.strokeStyle = "rgba(85, 92, 98, 0.22)";
      actx.lineWidth = 0.9 + rand() * 1.3;
      actx.beginPath();
      actx.moveTo(x, y);
      actx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      actx.stroke();

      bctx.strokeStyle = "rgba(45, 45, 45, 0.55)";
      bctx.lineWidth = 1.2 + rand() * 1.4;
      bctx.beginPath();
      bctx.moveTo(x, y);
      bctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      bctx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(22, 22);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(22, 22);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

/**
 * 256x256 RGBA DataTexture encoding exact seabed elevation for ocean Beer-Lambert
 * depth absorption, shallow-reef Voronoi caustics, and cliff-base surf foam.
 * Height range [-12m, +10m] mapped to [0, 255].
 */
function createPonlaiHeightmapTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let iz = 0; iz < size; iz++) {
    const v = iz / (size - 1);
    const z = (v - 0.5) * PONLAI_TERRAIN_EXTENT;
    for (let ix = 0; ix < size; ix++) {
      const u = ix / (size - 1);
      const x = (u - 0.5) * PONLAI_TERRAIN_EXTENT;
      const h = samplePonlaiIslandHeight(x, z);
      const norm = Math.max(0, Math.min(1, (h + 12.0) / 22.0));
      const idx = (iz * size + ix) * 4;
      data[idx] = Math.round(norm * 255);
      data[idx + 1] = 0;
      data[idx + 2] = 0;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1024x1024 Ultra-Detailed Feathery Bamboo Foliage Branch Texture (RGBA).
 * Draws delicate radiating sub-twigs packed with 110+ razor-sharp lanceolate bamboo leaves
 * in natural sunlit olive-chartreuse to deep emerald forest tones.
 */
function createBambooBranchTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rand = seededRand(20261214);

  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    const drawNeedleLeaf = (
      ox: number,
      oy: number,
      angle: number,
      len: number,
      width: number,
      lightness: number,
    ) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(angle);
      const grad = ctx.createLinearGradient(0, 0, len, 0);
      const r0 = Math.round(44 + lightness * 32);
      const g0 = Math.round(78 + lightness * 44);
      const b0 = Math.round(32 + lightness * 18);
      const r1 = Math.round(86 + lightness * 56);
      const g1 = Math.round(132 + lightness * 54);
      const b1 = Math.round(48 + lightness * 24);
      const r2 = Math.round(126 + lightness * 58);
      const g2 = Math.round(166 + lightness * 48);
      const b2 = Math.round(62 + lightness * 24);
      grad.addColorStop(0, `rgb(${r0},${g0},${b0})`);
      grad.addColorStop(0.55, `rgb(${r1},${g1},${b1})`);
      grad.addColorStop(1, `rgb(${r2},${g2},${b2})`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.24, -width, len * 0.68, -width * 0.62, len, 0);
      ctx.bezierCurveTo(len * 0.68, width * 0.62, len * 0.24, width, 0, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(210, 232, 148, 0.28)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(len * 0.88, 0);
      ctx.stroke();
      ctx.restore();
    };

    // Main arching bamboo branch + 7 fine radiating sub-twigs
    const subTwigs = [
      { sx: 512, sy: 920, ex: 240, ey: 560, leafCount: 16 },
      { sx: 512, sy: 890, ex: 790, ey: 540, leafCount: 16 },
      { sx: 512, sy: 760, ex: 185, ey: 390, leafCount: 18 },
      { sx: 512, sy: 740, ex: 845, ey: 380, leafCount: 18 },
      { sx: 512, sy: 590, ex: 270, ey: 215, leafCount: 16 },
      { sx: 512, sy: 575, ex: 765, ey: 205, leafCount: 16 },
      { sx: 512, sy: 480, ex: 516, ey: 95, leafCount: 18 },
    ];

    // Delicate dark-olive twigs
    ctx.strokeStyle = "#3f572a";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(512, 985);
    ctx.quadraticCurveTo(506, 620, 515, 130);
    ctx.stroke();

    for (const tw of subTwigs) {
      ctx.strokeStyle = "#486330";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(tw.sx, tw.sy);
      ctx.quadraticCurveTo(
        (tw.sx + tw.ex) * 0.5,
        (tw.sy + tw.ey) * 0.5 - 35,
        tw.ex,
        tw.ey,
      );
      ctx.stroke();

      const baseAng = Math.atan2(tw.ey - tw.sy, tw.ex - tw.sx);
      for (let k = 0; k < tw.leafCount; k++) {
        const u = 0.22 + (k / tw.leafCount) * 0.78;
        const ox = tw.sx + (tw.ex - tw.sx) * u + (rand() - 0.5) * 26;
        const oy = tw.sy + (tw.ey - tw.sy) * u - Math.sin(u * Math.PI) * 26 + (rand() - 0.5) * 24;
        const side = k % 2 === 0 ? -1 : 1;
        const ang = baseAng + side * (0.28 + rand() * 0.75) + (rand() - 0.5) * 0.25;
        const len = 105 + rand() * 115;
        const width = 10.5 + rand() * 7.5;
        const lightness = 0.18 + (1.0 - oy / size) * 0.62 + (rand() - 0.5) * 0.28;
        drawNeedleLeaf(ox, oy, ang, len, width, Math.max(0, Math.min(1, lightness)));
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural jointed bamboo culm texture with crisp pale botanical node rings.
 */
function createBambooCulmTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0, "#384f26");
    grad.addColorStop(0.35, "#597538");
    grad.addColorStop(0.65, "#4a6630");
    grad.addColorStop(1, "#324722");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 512);

    // Subtle vertical fibers
    for (let x = 0; x < 128; x += 3) {
      ctx.fillStyle = x % 6 === 0 ? "rgba(255,255,230,0.05)" : "rgba(18,28,12,0.06)";
      ctx.fillRect(x, 0, 1.5, 512);
    }

    // 8 distinct bamboo internode rings
    for (let i = 1; i < 8; i++) {
      const y = (i / 8) * 512;
      ctx.fillStyle = "rgba(22, 32, 16, 0.58)";
      ctx.fillRect(0, y - 3, 128, 3);
      ctx.fillStyle = "rgba(196, 206, 152, 0.62)";
      ctx.fillRect(0, y, 128, 2.5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Curved 3-segment fine grass blade geometry.
 */
function createCurvedGrassBladeGeometry(): THREE.BufferGeometry {
  const segs = 3;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const width = 0.044 * (1 - t * 0.92);
    const y = t * 0.68;
    const zCurve = t * t * 0.16;
    positions.push(-width, y, zCurve);
    uvs.push(0, t);
    positions.push(width, y, zCurve);
    uvs.push(1, t);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Slender towering jointed bamboo culm with natural upper arch.
 */
function createSlenderBambooCulmGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const segments = 8;
  for (let s = 0; s < segments; s++) {
    const y0 = s / segments;
    const y1 = (s + 1) / segments;
    const baseR = 0.068 * (1 - y0 * 0.52);
    const topR = 0.068 * (1 - y1 * 0.52);
    pts.push(new THREE.Vector2(baseR, y0));
    pts.push(new THREE.Vector2(topR * 0.96, y1 - 0.018));
    pts.push(new THREE.Vector2(topR * 1.15, y1 - 0.006));
    pts.push(new THREE.Vector2(topR, y1));
  }
  const geo = new THREE.LatheGeometry(pts, 10);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    // Graceful natural upper lean like real tall Phyllostachys bamboo
    pos.setX(i, pos.getX(i) + y * y * 0.11);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Airy arched multi-card feathery bamboo branch whorl (used across 5-6 height tiers per stalk!).
 */
function createBambooBranchWhorlGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const cards = [
    { rotY: 0.0, tilt: 0.58, scale: 2.05, yOff: 0.0 },
    { rotY: 2.09, tilt: 0.64, scale: 1.92, yOff: -0.18 },
    { rotY: 4.18, tilt: 0.54, scale: 1.98, yOff: -0.32 },
  ];

  for (const cfg of cards) {
    const plane = new THREE.PlaneGeometry(cfg.scale, cfg.scale * 1.08, 3, 3);
    const p = plane.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const py = p.getY(i) + cfg.scale * 0.5;
      const u = Math.max(0, py / cfg.scale);
      p.setZ(i, p.getZ(i) + u * u * 0.44);
      p.setY(i, py);
    }
    plane.rotateX(cfg.tilt);
    plane.rotateY(cfg.rotY);
    plane.translate(0, cfg.yOff, 0);
    plane.computeVertexNormals();

    const posAttr = plane.attributes.position as THREE.BufferAttribute;
    const normAttr = plane.attributes.normal as THREE.BufferAttribute;
    const uvAttr = plane.attributes.uv as THREE.BufferAttribute;
    const idxAttr = plane.index!;

    for (let i = 0; i < posAttr.count; i++) {
      positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      uvs.push(uvAttr.getX(i), uvAttr.getY(i));
    }
    for (let i = 0; i < idxAttr.count; i++) {
      indices.push(idxAttr.getX(i) + vOffset);
    }
    vOffset += posAttr.count;
    plane.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

/**
 * High-subdivision (detail=4, 5,120 triangles) organically weathered underwater/coastal boulder.
 */
function createSculptedReefRockGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const baseColor = new THREE.Color("#2b424c");
  const darkCrevice = new THREE.Color("#14232c");
  const paleTop = new THREE.Color("#56747e");
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = Math.sin(v.x * 2.8 + 0.5) * Math.cos(v.y * 2.5 - 0.3) * Math.sin(v.z * 3.0 + 1.1);
    const n2 = Math.sin(v.x * 6.2 - v.z * 5.6) * Math.cos(v.y * 5.1 + 0.8) * 0.1;
    const disp = 0.88 + n1 * 0.16 + n2;
    const ySquash = v.y < 0 ? 0.52 : 0.68;
    pos.setXYZ(i, v.x * disp, v.y * disp * ySquash, v.z * disp);

    const upness = Math.max(0, v.y);
    tmpColor
      .copy(baseColor)
      .lerp(darkCrevice, Math.max(0, -n1 * 0.55 + 0.2))
      .lerp(paleTop, upness * 0.58);
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  pos.needsUpdate = true;
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/* =========================== PONLAI OPTICAL OCEAN GLSL =========================== */

const OCEAN_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uHeightMap;
  uniform float uTerrainExtent;
  uniform float uWaterLevel;

  varying vec3 vWorldPos;
  varying float vWaveCrest;

  float sampleSeabedY(vec2 xz) {
    vec2 uv = xz / uTerrainExtent + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return -11.5;
    return texture2D(uHeightMap, uv).r * 22.0 - 12.0;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float seabedY = sampleSeabedY(wp.xz);
    float depth = max(0.0, uWaterLevel - seabedY);
    float swellScale = smoothstep(0.0, 3.8, depth);

    float w1 = sin(wp.x * 0.16 + wp.z * 0.11 + uTime * 1.15) * 0.11;
    float w2 = sin(wp.x * -0.12 + wp.z * 0.21 + uTime * 1.48) * 0.075;
    float w3 = sin(wp.x * 0.31 - wp.z * 0.24 + uTime * 1.92) * 0.038;
    float waveY = (w1 + w2 + w3) * (0.25 + 0.75 * swellScale);

    wp.y += waveY;
    vWorldPos = wp.xyz;
    vWaveCrest = waveY;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uHeightMap;
  uniform float uTerrainExtent;
  uniform float uWaterLevel;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uFogColor;
  uniform float uNight;

  varying vec3 vWorldPos;
  varying float vWaveCrest;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = m * p * 2.04;
      a *= 0.5;
    }
    return v;
  }

  // Crisp Voronoi-like underwater caustic network
  float causticPattern(vec2 p, float t) {
    vec2 p1 = p * 0.72 + vec2(t * 0.28, -t * 0.21);
    vec2 p2 = p * 0.96 - vec2(t * 0.24, t * 0.31);
    float n1 = abs(noise2(p1) * 2.0 - 1.0);
    float n2 = abs(noise2(p2) * 2.0 - 1.0);
    float c = pow(clamp(1.0 - min(n1, n2) * 1.85, 0.0, 1.0), 3.6);
    float c2 = pow(clamp(1.0 - abs(n1 - n2) * 2.4, 0.0, 1.0), 4.0);
    return clamp(c * 0.65 + c2 * 0.75, 0.0, 1.0);
  }

  float waveHeightField(vec2 p, float t) {
    float h = 0.0;
    h += sin(p.x * 0.26 + p.y * 0.18 + t * 1.2) * 0.095;
    h += sin(p.x * -0.21 + p.y * 0.34 + t * 1.55) * 0.07;
    h += (fbm(p * 0.34 + vec2(t * 0.34, -t * 0.22)) - 0.5) * 0.24;
    h += (fbm(p * 1.05 + vec2(-t * 0.52, t * 0.41)) - 0.5) * 0.085;
    return h;
  }

  float sampleExactDepth(vec2 xz) {
    vec2 uv = xz / uTerrainExtent + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 11.5;
    float seabedY = texture2D(uHeightMap, uv).r * 22.0 - 12.0;
    return max(0.0, uWaterLevel - seabedY);
  }

  void main() {
    vec2 xz = vWorldPos.xz;
    float depth = sampleExactDepth(xz);

    // Fine directional ocean wave normals (crisp wind-rippled cobalt sea)
    float eps = 0.18;
    float hC = waveHeightField(xz, uTime);
    float hX = waveHeightField(xz + vec2(eps, 0.0), uTime);
    float hZ = waveHeightField(xz + vec2(0.0, eps), uTime);
    vec3 N = normalize(vec3((hC - hX) / eps * 0.85, 1.0, (hC - hZ) / eps * 0.85));

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // Ponlai palette: crystal-clear turquoise shallows -> deep Pacific royal cobalt open ocean
    vec3 shallowCol = mix(vec3(0.11, 0.76, 0.84), vec3(0.04, 0.16, 0.26), uNight);
    vec3 midCol = mix(vec3(0.04, 0.44, 0.68), vec3(0.02, 0.09, 0.20), uNight);
    vec3 deepCol = mix(vec3(0.02, 0.21, 0.44), vec3(0.01, 0.04, 0.12), uNight);

    float tMid = 1.0 - exp(-depth * 0.34);
    float tDeep = 1.0 - exp(-depth * 0.18);
    vec3 waterBody = mix(shallowCol, midCol, tMid);
    waterBody = mix(waterBody, deepCol, tDeep);

    // Bright shimmering Voronoi caustics projected across the shallow turquoise rocky reef
    float caustics = causticPattern(xz, uTime);
    float reefMask = exp(-depth * 0.36) * (1.0 - uNight * 0.85);
    waterBody += vec3(0.32, 0.86, 0.90) * caustics * reefMask * 0.68;

    // Subtle open-ocean wave crest light scatter
    float sss = pow(max(dot(V, -L + N * 0.45), 0.0), 4.0) * (0.22 + max(0.0, vWaveCrest) * 2.0);
    waterBody += vec3(0.05, 0.46, 0.56) * sss * (1.0 - uNight * 0.82);

    // Schlick Fresnel sky reflection
    float cosTheta = max(dot(N, V), 0.0);
    float fresnel = 0.03 + 0.97 * pow(1.0 - cosTheta, 4.5);
    vec3 R = reflect(-V, N);
    vec3 skyReflect = mix(uHorizonColor, uZenithColor, pow(clamp(R.y, 0.0, 1.0), 0.55));
    vec3 col = mix(waterBody, skyReflect, clamp(fresnel * 0.76, 0.04, 0.88));

    // Crisp sun specular glitter across fine ocean ripples
    vec3 H = normalize(L + V);
    float specSharp = pow(max(dot(N, H), 0.0), 280.0) * 1.9;
    float specBroad = pow(max(dot(N, H), 0.0), 36.0) * 0.24;
    col += uSunColor * (specSharp + specBroad) * mix(1.0, 0.22, uNight);

    // Delicate white surf foam hugging the base of the sheer limestone sea cliffs
    float foamNoise = fbm(xz * 1.15 + vec2(uTime * 0.16, -uTime * 0.12));
    float cliffFoam = smoothstep(0.95, 0.05, depth) * smoothstep(0.28, 0.72, foamNoise + sin(depth * 6.0 - uTime * 2.4) * 0.25);
    vec3 foamCol = mix(vec3(0.96, 0.99, 1.0), vec3(0.38, 0.48, 0.64), uNight);
    col = mix(col, foamCol, cliffFoam * 0.92);

    // Crystal-clear transparency over shallow reef so submerged boulders & reef rock show clearly!
    float alpha = clamp(0.46 + (1.0 - exp(-depth * 0.34)) * 0.52 + cliffFoam * 0.45 + fresnel * 0.18, 0.42, 0.98);

    // Horizon aerial perspective
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(dist * 0.0024, 1.85));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.95));

    gl_FragColor = vec4(col, alpha);
  }
`;

/* =========================== SKY + VOLUMETRIC CLOUDS GLSL =========================== */

const SKY_CLOUDS_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_CLOUDS_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform float uNight;

  varying vec3 vWorldDir;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
          mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
          mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  float fbmCloud(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.03 + vec3(13.1, 7.7, 5.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    vec3 sunDir = normalize(uSunDir);
    float up = clamp(dir.y, 0.0, 1.0);

    vec3 sky = mix(uHorizonColor, uZenithColor, pow(up, 0.58));
    float sunDot = max(dot(dir, sunDir), 0.0);

    float mieGlow = pow(sunDot, 8.0) * 0.34 + pow(sunDot, 48.0) * 0.58;
    float sunDisc = smoothstep(0.9982, 0.9994, sunDot);
    sky += uSunColor * (mieGlow * (1.0 - uNight * 0.85) + sunDisc * (2.2 * (1.0 - uNight)));

    if (uNight > 0.05 && dir.y > 0.02) {
      vec3 starGrid = floor(dir * 260.0);
      float sHash = hash31(starGrid);
      if (sHash > 0.9945) {
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.8 + sHash * 120.0);
        float starBright = smoothstep(0.9945, 0.9998, sHash) * twinkle * smoothstep(0.02, 0.25, dir.y);
        sky += vec3(0.88, 0.93, 1.0) * starBright * uNight * 1.4;
      }
      float mwBand = exp(-pow(dot(dir, normalize(vec3(0.42, 0.55, -0.72))) * 3.8, 2.0));
      float mwDust = fbmCloud(dir * 5.2 + vec3(2.0));
      sky += vec3(0.18, 0.24, 0.38) * mwBand * mwDust * uNight * 0.45 * smoothstep(0.05, 0.35, dir.y);
    }

    if (dir.y > 0.025) {
      float tBase = 1.6 / max(dir.y, 0.08);
      float tStep = 0.26 / max(dir.y, 0.14);
      vec3 wind = vec3(uTime * 0.045, 0.0, uTime * 0.022);
      float transmittance = 1.0;
      vec3 cloudLight = vec3(0.0);
      float hgPhase = 0.42 + 0.58 * pow(sunDot, 6.0);

      for (int i = 0; i < 6; i++) {
        float t = tBase + float(i) * tStep;
        vec3 p = dir * t + wind;
        float hFrac = float(i) / 5.0;
        float profile = sin(hFrac * 3.14159);
        float d = fbmCloud(p * vec3(0.42, 0.85, 0.42)) - (0.48 - profile * 0.11);
        float density = clamp(d * 2.4, 0.0, 1.0) * smoothstep(0.025, 0.22, dir.y);

        if (density > 0.01) {
          float sunSample = fbmCloud((p + sunDir * 0.45) * vec3(0.42, 0.85, 0.42));
          float selfShadow = exp(-max(0.0, sunSample - 0.38) * 2.8);
          vec3 litCol = mix(
            mix(vec3(0.56, 0.64, 0.76), vec3(0.09, 0.12, 0.2), uNight),
            mix(vec3(1.0, 0.98, 0.94), uSunColor * 1.15, 0.55) * mix(1.0, 0.24, uNight),
            clamp(selfShadow * (0.55 + 0.45 * hFrac) * hgPhase, 0.0, 1.0)
          );
          float alpha = 1.0 - exp(-density * 0.55);
          cloudLight += transmittance * litCol * alpha;
          transmittance *= (1.0 - alpha);
          if (transmittance < 0.04) break;
        }
      }
      float horizonFade = smoothstep(0.025, 0.24, dir.y);
      sky = mix(sky, cloudLight + sky * transmittance, horizonFade * 0.94);
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

/* =========================== FINE MEADOW GRASS GLSL =========================== */

const GRASS_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uReducedMotion;
  varying float vTip;
  varying float vShade;
  varying vec3 vWorldPos;

  void main() {
    vTip = uv.y;
    vec4 instPos = instanceMatrix * vec4(position, 1.0);
    vec4 worldPos = modelMatrix * instPos;

    vec4 baseWorld = modelMatrix * (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0));
    float windWave = sin(baseWorld.x * 0.16 + baseWorld.z * 0.11 + uTime * 1.95) * 0.55
                   + sin(baseWorld.x * 0.34 - baseWorld.z * 0.26 + uTime * 3.1) * 0.26;
    float gust = smoothstep(0.15, 0.95, sin(baseWorld.x * 0.07 + baseWorld.z * 0.05 + uTime * 0.82) * 0.5 + 0.5);
    float swayAmt = (1.0 - uReducedMotion) * (vTip * vTip) * (0.14 + gust * 0.21);

    worldPos.x += windWave * swayAmt;
    worldPos.z += windWave * swayAmt * 0.65;
    worldPos.y -= abs(windWave) * swayAmt * 0.18;

    vShade = 0.74 + 0.26 * fract(sin(dot(baseWorld.xz, vec2(12.9898, 78.233))) * 43758.5453);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const GRASS_FRAGMENT = /* glsl */ `
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uNight;
  varying float vTip;
  varying float vShade;
  varying vec3 vWorldPos;

  void main() {
    // Natural warm olive-emerald plateau meadow palette matching Ponlai reference
    vec3 rootDay = vec3(0.14, 0.22, 0.08);
    vec3 midDay = vec3(0.30, 0.43, 0.16);
    vec3 tipDay = vec3(0.55, 0.66, 0.26);

    vec3 rootNight = vec3(0.04, 0.08, 0.07);
    vec3 midNight = vec3(0.08, 0.16, 0.14);
    vec3 tipNight = vec3(0.16, 0.28, 0.24);

    vec3 rootCol = mix(rootDay, rootNight, uNight);
    vec3 midCol = mix(midDay, midNight, uNight);
    vec3 tipCol = mix(tipDay, tipNight, uNight);

    vec3 col = mix(rootCol, midCol, smoothstep(0.0, 0.55, vTip));
    col = mix(col, tipCol, smoothstep(0.55, 1.0, vTip));
    col *= vShade;

    col += uSunColor * pow(vTip, 2.5) * mix(0.18, 0.03, uNight);

    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(38.0, 145.0, dist);
    col = mix(col, uFogColor, fogFactor * 0.82);

    gl_FragColor = vec4(col, 1.0);
  }
`;

interface BambooInstance {
  x: number;
  y: number;
  z: number;
  height: number;
  radiusScale: number;
  leanX: number;
  leanZ: number;
  phase: number;
  rotY: number;
}

interface FoliageTierInstance {
  bambooIndex: number;
  heightFrac: number;
  scale: number;
  rotOffset: number;
}

interface RockInstance {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
}

interface GrassInstance {
  x: number;
  y: number;
  z: number;
  scaleY: number;
  scaleXZ: number;
  rotY: number;
}

export function PonlaiIslandSceneLayer({
  worldId = "sim-ponlai",
  sampleGroundHeight,
  waterLevelY,
  sunDir,
  sunColor,
  zenithColor,
  horizonColor,
  fogColor,
  isNight,
  reducedMotion = false,
}: PonlaiIslandSceneLayerProps) {
  const { gl } = useThree();
  const pipelineProfile = useMemo(() => detectRenderPipelineProfile(), []);
  const budget = pipelineProfile.budget;
  const [externalPack, setExternalPack] = useState<LoadedSimAssetPackRuntime | null>(null);

  const stalkMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const foliageMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const customBambooRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const rockMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const grassMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const particlePointsRef = useRef<THREE.Points | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadedHandle: LoadedSimAssetPackRuntime | null = null;
    loadSimAssetPackForRuntime(worldId, gl, budget.anisotropyCap)
      .then((res) => {
        if (cancelled) {
          res?.dispose();
          return;
        }
        loadedHandle = res;
        setExternalPack(res);
      })
      .catch(() => {
        if (!cancelled) setExternalPack(null);
      });
    return () => {
      cancelled = true;
      loadedHandle?.dispose();
    };
  }, [worldId, gl, budget.anisotropyCap]);

  const terrainGeo = useMemo(
    () => createPonlaiCliffTerrainGeometry(budget.terrainSegments),
    [budget.terrainSegments],
  );
  const terrainDetail = useMemo(() => createTerrainDetailTextures(), []);
  const ponlaiRealPbr = useMemo(() => {
    const make = (base: string, fleck: string) => {
      const size = 128;
      const data = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const noise = ((x * 17 + y * 31 + (x * y) % 23) % 29) - 14;
          const stripe = Math.sin((x + y * 0.3) * 0.22) * 7;
          const c = new THREE.Color(base);
          const f = new THREE.Color(fleck);
          const mix = Math.max(0, Math.min(0.42, (noise + stripe + 14) / 90));
          c.lerp(f, mix);
          data[i] = Math.max(0, Math.min(255, Math.round(c.r * 255)));
          data[i + 1] = Math.max(0, Math.min(255, Math.round(c.g * 255)));
          data[i + 2] = Math.max(0, Math.min(255, Math.round(c.b * 255)));
          data[i + 3] = 255;
        }
      }
      const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(8, 8);
      tex.anisotropy = Math.min(budget.anisotropyCap, 8);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };
    const rockAlbedo = make("#777b78", "#c1b8a7");
    const meadowAlbedo = make("#536b3e", "#a1a66b");
    const flatNormalData = new Uint8Array([128, 128, 255, 255]);
    const rockNormal = new THREE.DataTexture(flatNormalData.slice(), 1, 1, THREE.RGBAFormat);
    const meadowNormal = new THREE.DataTexture(flatNormalData.slice(), 1, 1, THREE.RGBAFormat);
    rockNormal.needsUpdate = true;
    meadowNormal.needsUpdate = true;
    return { rockAlbedo, rockNormal, meadowAlbedo, meadowNormal };
  }, [budget.anisotropyCap]);
  const heightMapTex = useMemo(() => createPonlaiHeightmapTexture(), []);
  const bladeGeo = useMemo(() => createCurvedGrassBladeGeometry(), []);
  const bambooCulmGeo = useMemo(() => createSlenderBambooCulmGeometry(), []);
  const bambooCulmTex = useMemo(() => createBambooCulmTexture(), []);
  const bambooFoliageGeo = useMemo(() => createBambooBranchWhorlGeometry(), []);
  const bambooBranchTex = useMemo(() => createBambooBranchTexture(), []);
  const reefRockGeo = useMemo(() => createSculptedReefRockGeometry(), []);

  const oceanMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: OCEAN_VERTEX,
        fragmentShader: OCEAN_FRAGMENT,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uHeightMap: { value: heightMapTex },
          uTerrainExtent: { value: PONLAI_TERRAIN_EXTENT },
          uWaterLevel: { value: PONLAI_WATER_LEVEL_Y },
          uSunDir: { value: new THREE.Vector3(0.4, 0.55, 0.35) },
          uSunColor: { value: new THREE.Color(sunColor) },
          uZenithColor: { value: new THREE.Color(zenithColor) },
          uHorizonColor: { value: new THREE.Color(horizonColor) },
          uFogColor: { value: new THREE.Color(fogColor) },
          uNight: { value: isNight ? 1 : 0 },
        },
      }),
    [heightMapTex],
  );

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SKY_CLOUDS_VERTEX,
        fragmentShader: SKY_CLOUDS_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(0.4, 0.55, 0.35) },
          uSunColor: { value: new THREE.Color(sunColor) },
          uZenithColor: { value: new THREE.Color(zenithColor) },
          uHorizonColor: { value: new THREE.Color(horizonColor) },
          uNight: { value: isNight ? 1 : 0 },
        },
      }),
    [],
  );

  const grassMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: GRASS_VERTEX,
        fragmentShader: GRASS_FRAGMENT,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uReducedMotion: { value: reducedMotion ? 1 : 0 },
          uSunColor: { value: new THREE.Color(sunColor) },
          uFogColor: { value: new THREE.Color(fogColor) },
          uNight: { value: isNight ? 1 : 0 },
        },
      }),
    [],
  );

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      terrainDetail.map.dispose();
      terrainDetail.bumpMap.dispose();
      ponlaiRealPbr.rockAlbedo.dispose();
      ponlaiRealPbr.rockNormal.dispose();
      ponlaiRealPbr.meadowAlbedo.dispose();
      ponlaiRealPbr.meadowNormal.dispose();
      heightMapTex.dispose();
      bladeGeo.dispose();
      bambooCulmGeo.dispose();
      bambooCulmTex.dispose();
      bambooFoliageGeo.dispose();
      bambooBranchTex.dispose();
      reefRockGeo.dispose();
      oceanMat.dispose();
      skyMat.dispose();
      grassMat.dispose();
    };
  }, [
    terrainGeo,
    terrainDetail,
    heightMapTex,
    bladeGeo,
    bambooCulmGeo,
    bambooCulmTex,
    bambooFoliageGeo,
    bambooBranchTex,
    reefRockGeo,
    oceanMat,
    skyMat,
    grassMat,
  ]);

  const { bamboos, foliageTiers, rocks, grasses, particleBase } = useMemo(() => {
    const rand = seededRand(20261214);
    const bList: BambooInstance[] = [];
    const fList: FoliageTierInstance[] = [];
    const rList: RockInstance[] = [];
    const gList: GrassInstance[] = [];

    // 1. Dense, towering bamboo forest matching the Ponlai screenshot:
    //    - Back/North-West dense grove + Central-North/Right tall canopy
    //    - Open sunlit grassy clearing along the front (south) cliff rim
    //    - Iconic slender bamboo cluster on the eastern headland tip
    const groveZones: Array<{ cx: number; cz: number; rx: number; rz: number; count: number; minH: number; maxH: number }> = [
      { cx: -20, cz: -7, rx: 13, rz: 10, count: 95, minH: 9.5, maxH: 16.5 },
      { cx: 4, cz: -6, rx: 14, rz: 11, count: 135, minH: 10.5, maxH: 17.8 },
      { cx: -6, cz: -10, rx: 10, rz: 8, count: 55, minH: 9.0, maxH: 15.2 },
      { cx: 31, cz: 7, rx: 5.5, rz: 5.0, count: 22, minH: 8.5, maxH: 14.5 }, // Eastern headland cluster
    ];

    for (const gz of groveZones) {
      const scaledCount = Math.max(8, Math.round(gz.count * budget.bambooDensityScale));
      for (let i = 0; i < scaledCount; i++) {
        const ang = rand() * Math.PI * 2;
        const rad = Math.sqrt(rand());
        const x = gz.cx + Math.cos(ang) * rad * gz.rx;
        const z = gz.cz + Math.sin(ang) * rad * gz.rz;
        const sdf = samplePonlaiIslandSdf(x, z);
        const y = samplePonlaiIslandHeight(x, z);
        // Stay cleanly on the grassy plateau, leaving a sunlit front meadow clearing along z > 5.5 (except east tip)
        if (sdf > -1.8 || y < 2.95) continue;
        if (x < 22 && z > 4.2 + Math.sin(x * 0.14) * 1.8) continue;

        const bIdx = bList.length;
        const height = gz.minH + rand() * (gz.maxH - gz.minH);
        bList.push({
          x,
          y: y - 0.18,
          z,
          height,
          radiusScale: 0.78 + rand() * 0.46,
          leanX: (rand() - 0.5) * 0.11,
          leanZ: (rand() - 0.5) * 0.11,
          phase: rand() * Math.PI * 2,
          rotY: rand() * Math.PI * 2,
        });

        // 5 cascading feathery foliage whorls along the upper 55% of each bamboo culm!
        const allTierFracs = [0.46, 0.60, 0.74, 0.87, 0.99];
        const tierFracs = allTierFracs.slice(Math.max(0, allTierFracs.length - budget.bambooFoliageTiers));
        for (let ti = 0; ti < tierFracs.length; ti++) {
          const frac = tierFracs[ti]! + (rand() - 0.5) * 0.05;
          const crownBoost = ti === 4 ? 1.15 : 0.76 + (ti / 4) * 0.38;
          fList.push({
            bambooIndex: bIdx,
            heightFrac: Math.min(1.03, Math.max(0.4, frac)),
            scale: (0.95 + rand() * 0.42) * crownBoost,
            rotOffset: rand() * Math.PI * 2,
          });
        }
      }
    }

    // 2. Submerged dark-slate reef boulders clearly visible through crystal-clear shallow turquoise water
    for (let i = 0; i < budget.reefRockCount; i++) {
      const x = (rand() - 0.5) * 116;
      const z = (rand() - 0.5) * 78;
      const y = samplePonlaiIslandHeight(x, z);
      const sdf = samplePonlaiIslandSdf(x, z);
      if (sdf > 1.5 && y < -0.35 && y > -4.6) {
        rList.push({
          x,
          y: y + 0.12,
          z,
          sx: 0.9 + rand() * 2.5,
          sy: 0.45 + rand() * 0.95,
          sz: 0.85 + rand() * 2.2,
          rotY: rand() * Math.PI * 2,
        });
      }
    }

    // 3. Dense 22,000-blade fine sunlit olive-green plateau meadow grass
    for (let i = 0; i < budget.grassBladeCount; i++) {
      const x = (rand() - 0.5) * 86;
      const z = (rand() - 0.5) * 52;
      const sdf = samplePonlaiIslandSdf(x, z);
      if (sdf > -0.7) continue;
      const y = samplePonlaiIslandHeight(x, z);
      if (y < 2.85) continue;
      gList.push({
        x,
        y: y - 0.03,
        z,
        scaleY: 0.65 + rand() * 0.85,
        scaleXZ: 0.85 + rand() * 0.65,
        rotY: rand() * Math.PI * 2,
      });
    }

    // 4. Floating sunlit pollen / nighttime bioluminescent fireflies
    const pCount = 240;
    const pBase = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const px = (rand() - 0.5) * 68;
      const pz = (rand() - 0.5) * 36;
      const py = Math.max(3.6, samplePonlaiIslandHeight(px, pz) + 0.9 + rand() * 6.5);
      pBase[i * 3] = px;
      pBase[i * 3 + 1] = py;
      pBase[i * 3 + 2] = pz;
    }

    return { bamboos: bList, foliageTiers: fList, rocks: rList, grasses: gList, particleBase: pBase };
  }, [sampleGroundHeight, waterLevelY, budget.bambooDensityScale, budget.bambooFoliageTiers, budget.reefRockCount, budget.grassBladeCount]);

  const particleGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(particleBase), 3));
    return g;
  }, [particleBase]);

  useEffect(() => () => particleGeo.dispose(), [particleGeo]);

  useEffect(() => {
    const dummy = new THREE.Object3D();

    if (rockMeshRef.current) {
      for (let i = 0; i < rocks.length; i++) {
        const r = rocks[i]!;
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(0, r.rotY, 0);
        const rMul = externalPack?.rockPart ? externalPack.rockScale : 1;
        dummy.scale.set(r.sx * rMul, r.sy * rMul, r.sz * rMul);
        dummy.updateMatrix();
        rockMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      rockMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (grassMeshRef.current) {
      for (let i = 0; i < grasses.length; i++) {
        const g = grasses[i]!;
        dummy.position.set(g.x, g.y, g.z);
        dummy.rotation.set(0, g.rotY, 0);
        dummy.scale.set(g.scaleXZ, g.scaleY, g.scaleXZ);
        dummy.updateMatrix();
        grassMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      grassMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [rocks, grasses, externalPack]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const nightTarget = isNight ? 1.0 : 0.0;

    skyMat.uniforms.uTime.value = reducedMotion ? 0 : t;
    (skyMat.uniforms.uSunDir.value as THREE.Vector3).set(sunDir[0], sunDir[1], sunDir[2]).normalize();
    (skyMat.uniforms.uSunColor.value as THREE.Color).set(sunColor);
    (skyMat.uniforms.uZenithColor.value as THREE.Color).set(zenithColor);
    (skyMat.uniforms.uHorizonColor.value as THREE.Color).set(horizonColor);
    skyMat.uniforms.uNight.value = nightTarget;

    oceanMat.uniforms.uTime.value = reducedMotion ? 0 : t;
    (oceanMat.uniforms.uSunDir.value as THREE.Vector3).set(sunDir[0], sunDir[1], sunDir[2]).normalize();
    (oceanMat.uniforms.uSunColor.value as THREE.Color).set(sunColor);
    (oceanMat.uniforms.uZenithColor.value as THREE.Color).set(zenithColor);
    (oceanMat.uniforms.uHorizonColor.value as THREE.Color).set(horizonColor);
    (oceanMat.uniforms.uFogColor.value as THREE.Color).set(fogColor);
    oceanMat.uniforms.uNight.value = nightTarget;

    grassMat.uniforms.uTime.value = reducedMotion ? 0 : t;
    grassMat.uniforms.uReducedMotion.value = reducedMotion ? 1 : 0;
    (grassMat.uniforms.uSunColor.value as THREE.Color).set(sunColor);
    (grassMat.uniforms.uFogColor.value as THREE.Color).set(fogColor);
    grassMat.uniforms.uNight.value = nightTarget;

    // Wind-swaying external high-poly GLB bamboo instances (if configured via Asset Pack)
    if (externalPack?.bambooParts && externalPack.bambooParts.length > 0 && bamboos.length > 0) {
      const bScaleMul = externalPack.bambooScale;
      for (let pIdx = 0; pIdx < externalPack.bambooParts.length; pIdx++) {
        const inst = customBambooRefs.current[pIdx];
        if (!inst) continue;
        for (let i = 0; i < bamboos.length; i++) {
          const b = bamboos[i]!;
          const swayX = reducedMotion ? 0 : Math.sin(t * 1.05 + b.phase + b.x * 0.08) * 0.028;
          const swayZ = reducedMotion ? 0 : Math.cos(t * 0.88 + b.phase + b.z * 0.08) * 0.024;
          dummy.position.set(b.x, b.y, b.z);
          dummy.rotation.set(b.leanX + swayX, b.rotY, b.leanZ + swayZ);
          const s = (b.height / 12.0) * bScaleMul;
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
      }
    }

    // Wind-swaying towering bamboo culms + multi-tier feathery canopy whorls
    const stalkMesh = stalkMeshRef.current;
    const foliageMesh = foliageMeshRef.current;
    if (!externalPack?.bambooParts && stalkMesh && foliageMesh && bamboos.length > 0) {
      for (let i = 0; i < bamboos.length; i++) {
        const b = bamboos[i]!;
        const swayX = reducedMotion ? 0 : Math.sin(t * 1.05 + b.phase + b.x * 0.08) * 0.036;
        const swayZ = reducedMotion ? 0 : Math.cos(t * 0.88 + b.phase + b.z * 0.08) * 0.032;
        const rotX = b.leanX + swayX;
        const rotZ = b.leanZ + swayZ;

        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(rotX, b.rotY, rotZ);
        dummy.scale.set(b.radiusScale, b.height, b.radiusScale);
        dummy.updateMatrix();
        stalkMesh.setMatrixAt(i, dummy.matrix);
      }
      stalkMesh.instanceMatrix.needsUpdate = true;

      for (let fi = 0; fi < foliageTiers.length; fi++) {
        const ft = foliageTiers[fi]!;
        const b = bamboos[ft.bambooIndex]!;
        const swayX = reducedMotion ? 0 : Math.sin(t * 1.05 + b.phase + b.x * 0.08) * 0.036;
        const swayZ = reducedMotion ? 0 : Math.cos(t * 0.88 + b.phase + b.z * 0.08) * 0.032;
        const rotX = b.leanX + swayX;
        const rotZ = b.leanZ + swayZ;

        const hAt = b.height * ft.heightFrac;
        const archOff = ft.heightFrac * ft.heightFrac * 0.11 * b.radiusScale;
        const px = b.x + Math.sin(rotZ) * hAt + Math.cos(b.rotY) * archOff;
        const py = b.y + hAt;
        const pz = b.z + Math.sin(rotX) * hAt - Math.sin(b.rotY) * archOff;

        dummy.position.set(px, py, pz);
        dummy.rotation.set(rotX * 1.25, b.rotY + ft.rotOffset + swayX * 1.5, rotZ * 1.25);
        dummy.scale.set(ft.scale, ft.scale * 1.05, ft.scale);
        dummy.updateMatrix();
        foliageMesh.setMatrixAt(fi, dummy.matrix);
      }
      foliageMesh.instanceMatrix.needsUpdate = true;
    }

    const pts = particlePointsRef.current;
    if (pts && !reducedMotion) {
      const attr = pts.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const bx = particleBase[i * 3]!;
        const by = particleBase[i * 3 + 1]!;
        const bz = particleBase[i * 3 + 2]!;
        attr.setXYZ(
          i,
          bx + Math.sin(t * 0.55 + i * 1.3) * 1.2,
          by + Math.cos(t * 0.75 + i * 0.9) * 0.55,
          bz + Math.cos(t * 0.48 + i * 1.7) * 1.2,
        );
      }
      attr.needsUpdate = true;
    }
  });

  // Dedicated tight shadow-casting sunlight so all 300+ bamboo stalks cast crisp parallel shadows on the plateau
  const keyLightPos: [number, number, number] = [
    sunDir[0] * 65,
    Math.max(18, sunDir[1] * 65),
    sunDir[2] * 65,
  ];

  return (
    <group name="PonlaiIslandSceneLayer">
      {/* Dedicated high-resolution directional shadow light for dramatic bamboo-forest shadows */}
      <directionalLight
        position={keyLightPos}
        intensity={isNight ? 0.35 : 2.35}
        color={sunColor}
        castShadow
        shadow-mapSize-width={budget.shadowMapSize}
        shadow-mapSize-height={budget.shadowMapSize}
        shadow-camera-left={-52}
        shadow-camera-right={52}
        shadow-camera-top={44}
        shadow-camera-bottom={-44}
        shadow-camera-near={5}
        shadow-camera-far={165}
        shadow-bias={-0.00045}
      />

      {/* 1. Full Rayleigh-Mie Physical Sky + Raymarched 3D Volumetric Clouds + Starfield */}
      <mesh
        name="WorldSkyDomePonlai"
        material={skyMat}
        renderOrder={-10}
        frustumCulled={false}
        userData={{ noCollision: true }}
      >
        <sphereGeometry args={[460, 48, 32]} />
      </mesh>

      {/* 2. Sea-Cliff Plateau Terrain (uses External High-Poly Blender GLB if configured, else 320/224/144 adaptive mesh + optional KTX2/2K PBR) */}
      {externalPack?.terrainRoot ? (
        <primitive
          object={externalPack.terrainRoot}
          position={[0, externalPack.terrainYOffset, 0]}
          name="TerrainSurfacePonlaiExternalGlb"
        />
      ) : (
        <mesh
          name="TerrainSurfacePonlai"
          geometry={terrainGeo}
          receiveShadow
          castShadow
          userData={{ noCollision: true }}
        >
          <meshStandardMaterial
            attach="material-0"
            vertexColors
            map={ponlaiRealPbr.meadowAlbedo}
            normalMap={ponlaiRealPbr.meadowNormal}
            normalScale={new THREE.Vector2(0.85, 0.85)}
            roughness={0.92}
            metalness={0.02}
          />
          <meshStandardMaterial
            attach="material-1"
            vertexColors
            map={externalPack?.cliffAlbedoTex ?? ponlaiRealPbr.rockAlbedo}
            normalMap={externalPack?.cliffNormalTex ?? ponlaiRealPbr.rockNormal}
            normalScale={new THREE.Vector2(1.25, 1.25)}
            roughness={0.86}
            metalness={0.05}
          />
          <meshStandardMaterial
            attach="material-2"
            vertexColors
            map={externalPack?.cliffAlbedoTex ?? ponlaiRealPbr.rockAlbedo}
            normalMap={externalPack?.cliffNormalTex ?? ponlaiRealPbr.rockNormal}
            normalScale={new THREE.Vector2(0.95, 0.95)}
            roughness={0.88}
            metalness={0.04}
          />
        </mesh>
      )}

      {/* 3. High-Resolution Multi-Wave Optical Ocean (crystal turquoise shallows + Voronoi caustics + cobalt open sea) */}
      <mesh
        name="WorldWaterSurfacePonlai"
        position={[0, PONLAI_WATER_LEVEL_Y, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={oceanMat}
        renderOrder={2}
        frustumCulled={false}
        userData={{ noCollision: true }}
      >
        <planeGeometry args={[920, 920, budget.oceanSegments, budget.oceanSegments]} />
      </mesh>

      {/* 4. 22,000-Blade Fine Sunlit Plateau Meadow Grass */}
      {grasses.length > 0 && (
        <instancedMesh
          ref={grassMeshRef}
          name="PonlaiMeadowGrass"
          args={[bladeGeo, grassMat, grasses.length]}
          frustumCulled={false}
          userData={{ noCollision: true }}
        />
      )}

      {/* 5 & 6. Towering Bamboo Forest: uses External SpeedTree/Blender High-Poly GLB InstancedMesh if bound, else built-in multi-tier bamboo */}
      {externalPack?.bambooParts && externalPack.bambooParts.length > 0 && bamboos.length > 0 ? (
        <>
          {externalPack.bambooParts.map((part, idx) => (
            <instancedMesh
              key={`ext-bamboo-${idx}`}
              ref={(el) => {
                customBambooRefs.current[idx] = el;
              }}
              name={`PonlaiExternalBambooPart_${idx}`}
              args={[part.geometry, part.material, bamboos.length]}
              castShadow
              receiveShadow
              frustumCulled={false}
              userData={{ noCollision: true }}
            />
          ))}
        </>
      ) : (
        <>
          {bamboos.length > 0 && (
            <instancedMesh
              ref={stalkMeshRef}
              name="PonlaiBambooStalks"
              args={[bambooCulmGeo, undefined, bamboos.length]}
              castShadow
              receiveShadow
              frustumCulled={false}
              userData={{ noCollision: true }}
            >
              <meshStandardMaterial map={bambooCulmTex} roughness={0.56} metalness={0.04} />
            </instancedMesh>
          )}
          {foliageTiers.length > 0 && (
            <instancedMesh
              ref={foliageMeshRef}
              name="PonlaiBambooFoliage"
              args={[bambooFoliageGeo, undefined, foliageTiers.length]}
              castShadow
              receiveShadow
              frustumCulled={false}
              userData={{ noCollision: true }}
            >
              <meshStandardMaterial
                map={externalPack?.bambooLeafTex ?? bambooBranchTex}
                alphaTest={0.36}
                side={THREE.DoubleSide}
                roughness={0.64}
                metalness={0.02}
              />
            </instancedMesh>
          )}
        </>
      )}

      {/* 7. Reef & Coastal Boulders (External Megascans/Blender GLB if bound, else 5,120-tri sculpted boulders) */}
      {rocks.length > 0 && (
        <instancedMesh
          ref={rockMeshRef}
          name="PonlaiCoastalBoulders"
          args={[
            externalPack?.rockPart?.geometry ?? reefRockGeo,
            externalPack?.rockPart?.material ?? undefined,
            rocks.length,
          ]}
          receiveShadow
          frustumCulled={false}
          userData={{ collisionShape: "round", colliderScaleXZ: 0.82, walkableTopInset: 0.14 }}
        >
          {!externalPack?.rockPart && (
            <meshStandardMaterial
              vertexColors
              map={externalPack?.cliffAlbedoTex ?? ponlaiRealPbr.rockAlbedo}
              normalMap={externalPack?.cliffNormalTex ?? ponlaiRealPbr.rockNormal}
              normalScale={new THREE.Vector2(1.15, 1.15)}
              roughness={0.86}
              metalness={0.05}
            />
          )}
        </instancedMesh>
      )}

      {/* 8. Daytime Sun Pollen / Night Bioluminescent Fireflies */}
      <points ref={particlePointsRef} geometry={particleGeo} frustumCulled={false}>
        <pointsMaterial
          color={isNight ? "#fde047" : "#fef3c7"}
          size={isNight ? 0.34 : 0.14}
          sizeAttenuation
          transparent
          opacity={isNight ? 0.92 : 0.42}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </group>
  );
}
