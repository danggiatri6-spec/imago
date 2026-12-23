import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { sampleTidewaterIslandHeight } from "./tidewaterHeightfield";
import { TidewaterScannedDebris } from "./TidewaterScannedDebris";
import { TidewaterVendorStalls } from "./TidewaterVendorStalls";

const ISLAND_CX = 0;
const ISLAND_CZ = -132;
const ISLAND_RX = 174;
const ISLAND_RZ = 132;

function smoothstep(a: number, b: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function noise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, ux), THREE.MathUtils.lerp(c, d, ux), uz);
}

function buildIslandGeometry(): THREE.BufferGeometry {
  const size = 560, segments = 240;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const sand = new THREE.Color("#d9c49a");
  const grass = new THREE.Color("#638b55");
  const highGrass = new THREE.Color("#426b48");
  const rock = new THREE.Color("#777b70");
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = sampleTidewaterIslandHeight(x, z);
    pos.setY(i, y);
    const radial = Math.sqrt(((x - ISLAND_CX) / ISLAND_RX) ** 2 + ((z - ISLAND_CZ) / ISLAND_RZ) ** 2);
    const n = noise(x * 0.06, z * 0.06);
    if (y < 2.2 || radial > 0.89) c.copy(sand).lerp(grass, smoothstep(1.2, 3.8, y));
    else if (y > 28 || n > 0.73) c.copy(highGrass).lerp(rock, smoothstep(28, 54, y) * 0.72);
    else c.copy(grass).lerp(highGrass, smoothstep(10, 38, y) * 0.58);
    const shade = 0.91 + n * 0.12;
    colors[i * 3] = c.r * shade; colors[i * 3 + 1] = c.g * shade; colors[i * 3 + 2] = c.b * shade;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function makePalm(x: number, z: number, scale = 1): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, sampleTidewaterIslandHeight(x, z), z);
  group.scale.setScalar(scale);
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.24, 6.2, 9, 5),
    new THREE.MeshStandardMaterial({ color: "#876344", roughness: 0.94 }),
  );
  trunk.position.y = 3.1;
  trunk.rotation.z = -0.07;
  trunk.castShadow = true;
  group.add(trunk);
  const leafMat = new THREE.MeshStandardMaterial({ color: "#397c4d", side: THREE.DoubleSide, roughness: 0.86 });
  const lightLeaf = new THREE.MeshStandardMaterial({ color: "#6c9b4d", side: THREE.DoubleSide, roughness: 0.9 });
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2;
    const length = 3.1 + (i % 3) * 0.32;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.34, length, 5, 1), i % 3 === 0 ? lightLeaf : leafMat);
    leaf.position.set(Math.cos(angle) * 1.45, 6.0 - (i % 2) * 0.22, Math.sin(angle) * 1.45);
    leaf.rotation.z = -Math.cos(angle) * 0.78 - Math.PI / 2;
    leaf.rotation.x = Math.sin(angle) * 0.78;
    leaf.castShadow = true;
    group.add(leaf);
  }
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), new THREE.MeshStandardMaterial({ color: "#8b9b45" }));
  crown.position.y = 6.1;
  group.add(crown);
  return group;
}

function makeHut(x: number, z: number, yaw: number, wall: string, roof: string): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, sampleTidewaterIslandHeight(x, z), z);
  g.rotation.y = yaw;
  const wallMat = new THREE.MeshStandardMaterial({ color: wall, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: roof, roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: "#76583d", roughness: 0.95 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.1, 5.6), wallMat);
  body.position.y = 1.65; body.castShadow = true; body.receiveShadow = true; g.add(body);
  for (const sx of [-3.45, 3.45]) for (const sz of [-2.65, 2.65]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 3.5, 6), wood);
    post.position.set(sx, 1.75, sz); post.castShadow = true; g.add(post);
  }
  const left = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.28, 6.5), roofMat);
  left.position.set(-1.45, 3.65, 0); left.rotation.z = -0.48; left.castShadow = true; g.add(left);
  const right = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.28, 6.5), roofMat);
  right.position.set(1.45, 3.65, 0); right.rotation.z = 0.48; right.castShadow = true; g.add(right);
  const porch = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.18, 6.8), wood);
  porch.position.set(0, 0.3, 3.9); g.add(porch);
  return g;
}

function makePier(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: "#98734d", roughness: 0.92 });
  const darkWood = new THREE.MeshStandardMaterial({ color: "#634a35", roughness: 0.96 });
  for (let z = -18; z <= 14; z += 2.2) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 2.05), wood);
    plank.position.set(16.5, 2.25, z); plank.castShadow = true; plank.receiveShadow = true; g.add(plank);
    for (const x of [15.35, 17.65]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 3.4, 7), darkWood);
      post.position.set(x, 0.5, z); post.castShadow = true; g.add(post);
    }
  }
  for (let x = 10; x <= 23; x += 1.5) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 7), wood);
    plank.position.set(x, 2.25, 12); plank.castShadow = true; g.add(plank);
  }
  return g;
}

function makeFishingBoat(): THREE.Group {
  const g = new THREE.Group();
  g.name = "TidewaterOceanBoat";
  const hullMat = new THREE.MeshStandardMaterial({ color: "#e8e1cb", roughness: 0.48, metalness: 0.08 });
  const blue = new THREE.MeshStandardMaterial({ color: "#285d70", roughness: 0.65 });
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(1.2, 6.2, 4, 10), hullMat);
  hull.rotation.z = Math.PI / 2; hull.rotation.y = Math.PI / 2; hull.position.y = 0.1; hull.scale.set(0.72, 0.58, 1);
  g.add(hull);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.8, 2.7), blue);
  cabin.position.set(0, 1.2, -0.2); cabin.castShadow = true; g.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 3), hullMat);
  roof.position.set(0, 2.15, -0.2); g.add(roof);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.2, 6), new THREE.MeshStandardMaterial({ color: "#a98b5d" }));
  mast.position.set(0, 3.25, -0.4); g.add(mast);
  g.position.set(22.5, 0.1, 16.5);
  g.rotation.y = Math.PI;
  return g;
}

function buildWorld(): THREE.Group {
  const root = new THREE.Group();
  root.name = "TidewaterIslandWorld";
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(850, 32, 20),
    new THREE.MeshBasicMaterial({ color: "#8bb8c8", side: THREE.BackSide, depthWrite: false }),
  );
  sky.name = "TidewaterSkyDome";
  sky.renderOrder = -1000;
  root.add(sky);
  const terrain = new THREE.Mesh(buildIslandGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98 }));
  terrain.name = "TidewaterWalkableIsland";
  terrain.receiveShadow = true;
  terrain.userData.walkable = true;
  root.add(terrain);

  const waterGeo = new THREE.PlaneGeometry(1800, 1800, 128, 128);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMaterial = new THREE.MeshPhysicalMaterial({
    color: "#287f91", roughness: 0.24, metalness: 0.12, clearcoat: 0.72, clearcoatRoughness: 0.22,
    transparent: true, opacity: 0.88, side: THREE.DoubleSide,
  });
  waterMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTidewaterTime = { value: 0 };
    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      "#include <common>\nuniform float uTidewaterTime;",
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\ntransformed.y += sin(position.x * 0.045 + uTidewaterTime) * 0.075 + cos(position.z * 0.052 - uTidewaterTime * 0.82) * 0.055;",
    );
    water.userData.shader = shader;
  };
  const water = new THREE.Mesh(waterGeo, waterMaterial);
  water.position.y = -0.35;
  water.name = "TidewaterOcean";
  root.add(water);

  const reefMat = new THREE.MeshStandardMaterial({ color: "#5b9384", roughness: 1 });
  const reefInstances = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 1), reefMat, 54);
  reefInstances.name = "TidewaterReefInstances";
  const instanceTransform = new THREE.Object3D();
  for (let i = 0; i < 54; i++) {
    const a = (i / 54) * Math.PI * 2;
    const r = 118 + (i % 7) * 5;
    const x = Math.cos(a) * r * 1.08, z = -118 + Math.sin(a) * r * 0.74;
    const radius = 2.2 + (i % 4) * 0.7;
    instanceTransform.position.set(x, -1.4 - (i % 3) * 0.5, z);
    instanceTransform.scale.set(radius, radius * 0.35, radius);
    instanceTransform.rotation.set(i * 0.13, i * 0.7, i * 0.21);
    instanceTransform.updateMatrix();
    reefInstances.setMatrixAt(i, instanceTransform.matrix);
  }
  reefInstances.instanceMatrix.needsUpdate = true;
  reefInstances.receiveShadow = true;
  root.add(reefInstances);

  root.add(makePier(), makeFishingBoat());
  const houses = [
    [4, -48, 0.12, "#65b5a6", "#a74f3e"], [17, -53, -0.08, "#e3a18a", "#6c8d70"],
    [29, -62, 0.18, "#e9d7ae", "#4d7890"], [40, -47, -0.12, "#9fc8b1", "#b65d43"],
    [53, -71, 0.24, "#d9c4a1", "#547f77"], [26, -83, -0.2, "#e7b6a0", "#7c8c65"],
  ] as const;
  for (const [x, z, yaw, wall, roof] of houses) root.add(makeHut(x, z, yaw, wall, roof));

  const palms = [
    [-18, -28, 1.1], [-10, -44, 0.9], [0, -66, 1.0], [9, -89, 1.25], [30, -30, 0.95],
    [45, -37, 1.0], [59, -53, 1.15], [67, -78, 0.9], [-35, -86, 1.3], [-55, -112, 1.1],
    [72, -130, 1.2], [-82, -156, 1.0], [93, -175, 1.15], [-102, -205, 1.3],
    [120, -210, 1.0], [-20, -230, 1.1], [40, -244, 0.9],
  ] as const;
  for (const [x, z, scale] of palms) {
    if (sampleTidewaterIslandHeight(x, z) > 1.4) root.add(makePalm(x, z, scale));
  }

  const rockMat = new THREE.MeshStandardMaterial({ color: "#777b78", roughness: 1 });
  const rockInstances = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), rockMat, 38);
  rockInstances.name = "TidewaterRockInstances";
  let rockCount = 0;
  for (let i = 0; i < 38; i++) {
    const a = i * 2.39996, r = 126 + (i % 6) * 4;
    const x = Math.cos(a) * r, z = -132 + Math.sin(a) * r * 0.78;
    const y = sampleTidewaterIslandHeight(x, z);
    if (y > 1.5) continue;
    const radius = 2 + (i % 4);
    instanceTransform.position.set(x, y + 0.3, z);
    instanceTransform.scale.set(radius * 1.2, radius * 0.65, radius * 0.9);
    instanceTransform.rotation.set(i * 0.17, i, i * 0.23);
    instanceTransform.updateMatrix();
    rockInstances.setMatrixAt(rockCount++, instanceTransform.matrix);
  }
  rockInstances.count = rockCount;
  rockInstances.instanceMatrix.needsUpdate = true;
  rockInstances.castShadow = true;
  rockInstances.receiveShadow = true;
  root.add(rockInstances);
  return root;
}

export interface TidewaterSceneLayerProps {
  reducedMotion?: boolean;
}

/** A native Three.js adaptation of Tidewater's tropical fishing-island setting for Imago avatars. */
export function TidewaterSceneLayer({ reducedMotion = false }: TidewaterSceneLayerProps) {
  const rootRef = useRef<THREE.Group>(null);
  const world = useMemo(() => buildWorld(), []);
  useEffect(() => () => {
    world.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }, [world]);
  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const water = world.getObjectByName("TidewaterOcean") as THREE.Mesh | null;
    const waterShader = water?.userData.shader as { uniforms?: Record<string, { value: number }> } | undefined;
    if (waterShader?.uniforms?.uTidewaterTime) {
      waterShader.uniforms.uTidewaterTime.value = clock.elapsedTime;
    }
    const boat = world.getObjectByName("TidewaterOceanBoat");
    if (boat) {
      boat.position.y = 0.1 + Math.sin(clock.elapsedTime * 0.8) * 0.12;
      boat.rotation.z = Math.sin(clock.elapsedTime * 0.55) * 0.012;
    }
  });
  return (
    <>
      <primitive ref={rootRef} object={world} />
      <TidewaterScannedDebris />
      <TidewaterVendorStalls />
    </>
  );
}
