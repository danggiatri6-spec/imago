import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  generateNonOverlappingTriangleLightmapUVs,
  validateTriangleLightmapUVs,
  bakeDirectionalLightmap,
  bakeDirectionalLightmapAsync,
  applyBakedLightmap,
  filterLightmapOccluders,
} from "./lightmapUv";

describe("lightmapUv", () => {
  let generated: THREE.BufferGeometry | null = null;
  afterEach(() => {
    generated?.dispose();
    generated = null;
  });

  it("creates unique UV2 tiles for indexed geometry", () => {
    const input = new THREE.BoxGeometry(2, 2, 2);
    const result = generateNonOverlappingTriangleLightmapUVs(input);
    generated = result.geometry;
    input.dispose();
    expect(result.triangleCount).toBe(12);
    expect(result.chartCount).toBe(6);
    expect(generated.index).toBeNull();
    expect(generated.getAttribute("uv1").count).toBe(36);
    expect(generated.getAttribute("uv2").count).toBe(36);
    expect(validateTriangleLightmapUVs(generated)).toBe(true);
  });

  it("supports an explicit atlas column count and bounded gutters", () => {
    const input = new THREE.BoxGeometry(1, 1, 1);
    const result = generateNonOverlappingTriangleLightmapUVs(input, { columns: 2, gutter: 0.15 });
    generated = result.geometry;
    input.dispose();
    expect(result.columns).toBe(2);
    expect(result.chartCount).toBe(6);
    expect(result.rows).toBe(3);
    expect(result.gutter).toBe(0.15);
    expect(validateTriangleLightmapUVs(generated)).toBe(true);
  });


  it("keeps a subdivided planar surface in one chart", () => {
    const input = new THREE.PlaneGeometry(4, 4, 8, 8);
    const result = generateNonOverlappingTriangleLightmapUVs(input);
    generated = result.geometry;
    input.dispose();
    expect(result.triangleCount).toBe(128);
    expect(result.chartCount).toBe(1);
    expect(result.columns).toBe(1);
    expect(result.rows).toBe(1);
    expect(validateTriangleLightmapUVs(generated)).toBe(true);
  });

  it("splits adjacent faces when their normals form a hard edge", () => {
    const input = new THREE.BoxGeometry(1, 1, 1);
    const result = generateNonOverlappingTriangleLightmapUVs(input, { normalThreshold: 0.999 });
    generated = result.geometry;
    input.dispose();
    expect(result.chartCount).toBe(6);
  });

  it("preserves chart proportions when atlas tiles are rectangular", () => {
    const positions: number[] = [];
    const addRect = (x0: number, z0: number, x1: number, z1: number) => {
      positions.push(
        x0, 0, z0, x1, 0, z0, x1, 0, z1,
        x0, 0, z0, x1, 0, z1, x0, 0, z1,
      );
    };
    // Two disconnected charts with opposite projected aspect ratios.
    addRect(0, 0, 4, 1);
    addRect(10, 0, 11, 4);
    const input = new THREE.BufferGeometry();
    input.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const result = generateNonOverlappingTriangleLightmapUVs(input);
    generated = result.geometry;
    input.dispose();

    expect(result.chartCount).toBe(2);
    const uv = generated.getAttribute("uv1");
    const pixelAspect = (start: number, end: number) => {
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (let i = start; i < end; i += 1) {
        minU = Math.min(minU, uv.getX(i));
        maxU = Math.max(maxU, uv.getX(i));
        minV = Math.min(minV, uv.getY(i));
        maxV = Math.max(maxV, uv.getY(i));
      }
      // UVs already include the atlas tile scale; do not apply tile dimensions twice.
      return (maxU - minU) / (maxV - minV);
    };
    // Projection uses Z for U and X for V on this horizontal plane.
    expect(pixelAspect(0, 6)).toBeCloseTo(0.25, 3);
    expect(pixelAspect(6, 12)).toBeCloseTo(4, 3);
  });

  it("rejects non-triangle-list geometry", () => {
    const input = new THREE.BufferGeometry();
    input.setAttribute("position", new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0, 1,1,0], 3));
    expect(() => generateNonOverlappingTriangleLightmapUVs(input)).toThrow(/triangle-list/);
    input.dispose();
  });
});



  it("filters invisible, avatar, remote-peer, and non-shadow-casting candidates", () => {
    const opaque = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    opaque.castShadow = true;
    const transparent = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5 }));
    transparent.castShadow = true;
    const invisible = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    invisible.castShadow = true;
    invisible.visible = false;
    const noShadow = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());

    const avatarRoot = new THREE.Group();
    avatarRoot.userData.isAvatar = true;
    const avatarMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    avatarMesh.castShadow = true;
    avatarRoot.add(avatarMesh);

    const peersRoot = new THREE.Group();
    peersRoot.name = "RemotePeersLayer";
    const peerMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    peerMesh.castShadow = true;
    peersRoot.add(peerMesh);

    const candidates = [opaque, transparent, invisible, noShadow, avatarMesh, peerMesh];
    expect(filterLightmapOccluders(candidates)).toEqual([opaque]);

    for (const object of candidates) {
      const mesh = object as THREE.Mesh;
      mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((material) => material.dispose());
    }
  });

  it("ignores materials that are invisible, wireframe-only, or clipped", () => {
    const invisibleMaterial = new THREE.MeshStandardMaterial();
    invisibleMaterial.visible = false;
    const invisible = new THREE.Mesh(new THREE.BoxGeometry(), invisibleMaterial);
    invisible.castShadow = true;

    const wireframeMaterial = new THREE.MeshStandardMaterial({ wireframe: true });
    const wireframe = new THREE.Mesh(new THREE.BoxGeometry(), wireframeMaterial);
    wireframe.castShadow = true;

    const clippedMaterial = new THREE.MeshStandardMaterial({ clippingPlanes: [new THREE.Plane(new THREE.Vector3(1, 0, 0), 0)] });
    const clipped = new THREE.Mesh(new THREE.BoxGeometry(), clippedMaterial);
    clipped.castShadow = true;

    expect(filterLightmapOccluders([invisible, wireframe, clipped])).toEqual([]);
    for (const mesh of [invisible, wireframe, clipped]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  });

  it("rejects mixed transparent slots, alpha-tested foliage, skinned and morphed meshes", () => {
    const opaque = new THREE.MeshStandardMaterial();
    const glass = new THREE.MeshPhysicalMaterial({ transmission: 0.9 });
    const mixed = new THREE.Mesh(new THREE.BoxGeometry(), [opaque, glass]);
    mixed.castShadow = true;

    const alphaTest = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ alphaTest: 0.35 }));
    alphaTest.castShadow = true;

    const skinned = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    skinned.castShadow = true;

    const morphed = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    morphed.castShadow = true;
    morphed.morphTargetInfluences = [0];

    expect(filterLightmapOccluders([mixed, alphaTest, skinned, morphed])).toEqual([]);

    for (const mesh of [mixed, alphaTest, skinned, morphed]) {
      mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((material) => material.dispose());
    }
  });

describe("directional lightmap baking", () => {
  it("rasterizes uv2 charts into a real linear DataTexture", () => {
    const source = new THREE.PlaneGeometry(2, 2);
    const { geometry } = generateNonOverlappingTriangleLightmapUVs(source);
    source.dispose();
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    const texture = bakeDirectionalLightmap(mesh, [], { resolution: 32, ambientIntensity: 0.25, lights: [] });
    const data = texture.image.data as Uint8Array;
    expect(texture.isDataTexture).toBe(true);
    expect(texture.image.width).toBe(32);
    expect(texture.flipY).toBe(true);
    expect(data.some((value, index) => index % 4 === 0 && value >= 63)).toBe(true);
    expect(data.some((value, index) => index % 4 === 3 && value === 255)).toBe(true);
    texture.dispose();
    geometry.dispose();
    material.dispose();
  });

  it("adds directional Lambert lighting and assigns the baked map to material slots", () => {
    const source = new THREE.PlaneGeometry(2, 2);
    const { geometry } = generateNonOverlappingTriangleLightmapUVs(source);
    source.dispose();
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    const texture = bakeDirectionalLightmap(mesh, [], {
      resolution: 32,
      ambientIntensity: 0.1,
      lights: [{ direction: [0, 0, 1], color: "#ffffff", intensity: 1 }],
    });
    const data = texture.image.data as Uint8Array;
    expect(Math.max(...Array.from({ length: data.length / 4 }, (_, i) => data[i * 4]!))).toBeGreaterThan(220);
    applyBakedLightmap(mesh, texture, 0.8);
    expect(material.lightMap).toBe(texture);
    expect(material.lightMapIntensity).toBe(0.8);
    texture.dispose();
    geometry.dispose();
    material.dispose();
  });

  it("yields progress while asynchronously baking and matches the synchronous result", async () => {
    const source = new THREE.PlaneGeometry(2, 2, 4, 4);
    const { geometry } = generateNonOverlappingTriangleLightmapUVs(source);
    source.dispose();
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    const progress: Array<[number, number]> = [];
    const asyncTexture = await bakeDirectionalLightmapAsync(mesh, [], {
      resolution: 32,
      ambientIntensity: 0.25,
      lights: [],
      rowsPerYield: 2,
      onProgress: (completed, total) => progress.push([completed, total]),
    });
    const syncTexture = bakeDirectionalLightmap(mesh, [], {
      resolution: 32,
      ambientIntensity: 0.25,
      lights: [],
    });
    expect(progress.length).toBeGreaterThan(1);
    const lastProgress = progress[progress.length - 1]!;
    expect(lastProgress[0]).toBe(lastProgress[1]);
    expect(Array.from(asyncTexture.image.data as Uint8Array)).toEqual(
      Array.from(syncTexture.image.data as Uint8Array),
    );
    asyncTexture.dispose();
    syncTexture.dispose();
    geometry.dispose();
    material.dispose();
  });

  it("cancels between scanline batches without returning a partial texture", async () => {
    const source = new THREE.PlaneGeometry(2, 2, 4, 4);
    const { geometry } = generateNonOverlappingTriangleLightmapUVs(source);
    source.dispose();
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    const controller = new AbortController();
    await expect(bakeDirectionalLightmapAsync(mesh, [], {
      resolution: 64,
      rowsPerYield: 1,
      signal: controller.signal,
      onProgress: (completed) => {
        if (completed > 0) controller.abort();
      },
    })).rejects.toMatchObject({ name: "AbortError" });
    geometry.dispose();
    material.dispose();
  });

  it("lets a concave mesh shadow its own folds and restores material sides", () => {
    // Floor (normal +Z) plus a wall at x = 0.5 whose front face points away from
    // the floor region it shadows, so only double-sided occlusion blocks light.
    const positions = [
      0, 0, 0, 2, 0, 0, 2, 2, 0,
      0, 0, 0, 2, 2, 0, 0, 2, 0,
      0.5, 0, 0, 0.5, 2, 1, 0.5, 2, 0,
      0.5, 0, 0, 0.5, 0, 1, 0.5, 2, 1,
    ];
    const source = new THREE.BufferGeometry();
    source.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const { geometry } = generateNonOverlappingTriangleLightmapUVs(source);
    source.dispose();
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    const options = {
      resolution: 32,
      ambientIntensity: 0.2,
      lights: [{ direction: [-1, 0, 1] as [number, number, number], color: "#ffffff", intensity: 1 }],
    };

    const selfShadowed = bakeDirectionalLightmap(mesh, [], options);
    expect(countAmbientOnlyTexels(selfShadowed)).toBeGreaterThan(0);

    const unshadowed = bakeDirectionalLightmap(mesh, [], { ...options, selfShadow: false });
    expect(countAmbientOnlyTexels(unshadowed)).toBe(0);

    expect(material.side).toBe(THREE.FrontSide);
    selfShadowed.dispose();
    unshadowed.dispose();
    geometry.dispose();
    material.dispose();
  });

  it("keeps lights without realtime shadows unshadowed and raycasts occluders double-sided", () => {
    const source = new THREE.PlaneGeometry(2, 2);
    const { geometry } = generateNonOverlappingTriangleLightmapUVs(source);
    source.dispose();
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);

    // PlaneGeometry faces +Z, so a ray travelling +Z from the target hits its back face.
    const occluderMaterial = new THREE.MeshStandardMaterial({ side: THREE.FrontSide });
    const occluder = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), occluderMaterial);
    occluder.castShadow = true;
    occluder.position.set(0, 0, 1);
    occluder.updateMatrixWorld(true);

    const shadowed = bakeDirectionalLightmap(mesh, [occluder], {
      resolution: 32,
      ambientIntensity: 0.2,
      lights: [{ direction: [0, 0, 1], color: "#ffffff", intensity: 1, castShadow: true }],
    });
    expect(countAmbientOnlyTexels(shadowed)).toBeGreaterThan(0);

    const unshadowed = bakeDirectionalLightmap(mesh, [occluder], {
      resolution: 32,
      ambientIntensity: 0.2,
      lights: [{ direction: [0, 0, 1], color: "#ffffff", intensity: 1, castShadow: false }],
    });
    expect(countAmbientOnlyTexels(unshadowed)).toBe(0);

    expect(occluderMaterial.side).toBe(THREE.FrontSide);
    expect(material.side).toBe(THREE.FrontSide);
    shadowed.dispose();
    unshadowed.dispose();
    occluder.geometry.dispose();
    occluderMaterial.dispose();
    geometry.dispose();
    material.dispose();
  });

});

/**
 * Counts rasterized texels that received ambient light only. Untouched atlas
 * gutter texels stay at 0, so an ambient-only value of 51 (ambientIntensity 0.2)
 * identifies covered-but-shadowed texels.
 */
function countAmbientOnlyTexels(texture: THREE.DataTexture): number {
  const data = texture.image.data as Uint8Array;
  let count = 0;
  for (let index = 0; index < data.length; index += 4) {
    if (data[index] === 51 && data[index + 1] === 51 && data[index + 2] === 51) count += 1;
  }
  return count;
}
