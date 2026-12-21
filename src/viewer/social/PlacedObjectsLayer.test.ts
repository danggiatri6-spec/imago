import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { createPlanarMappedGeometry } from "./PlacedObjectsLayer";

describe("createPlanarMappedGeometry", () => {
  let geometries: THREE.BufferGeometry[] = [];

  afterEach(() => {
    geometries.forEach((geometry) => geometry.dispose());
    geometries = [];
  });

  const makeTwoFaceGeometry = () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 0, 1, 0, 0, 0, 1, 0,
    ], 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([
      0.5, 0.5, 0.5, 0.5, 0.5, 0.5,
      0.5, 0.5, 0.5, 0.5, 0.5, 0.5,
    ], 2));
    geometry.addGroup(0, 3, 0);
    geometry.addGroup(3, 3, 1);
    geometries.push(geometry);
    return geometry;
  };

  it("projects only the selected material face and preserves other faces' UVs", () => {
    const source = makeTwoFaceGeometry();
    const mapped = createPlanarMappedGeometry(source, "default", {
      0: { mappingType: "planar" },
    });
    geometries.push(mapped);

    const uv = mapped.getAttribute("uv");
    expect(uv.getX(0)).toBeCloseTo(0);
    expect(uv.getY(0)).toBeCloseTo(0);
    expect(uv.getX(1)).toBeCloseTo(1);
    expect(uv.getY(1)).toBeCloseTo(0);
    expect(uv.getX(2)).toBeCloseTo(0);
    expect(uv.getY(2)).toBeCloseTo(1);
    expect(uv.getX(3)).toBeCloseTo(0.5);
    expect(uv.getY(3)).toBeCloseTo(0.5);
  });

  it("applies the default planar mode to every face unless overridden", () => {
    const source = makeTwoFaceGeometry();
    const mapped = createPlanarMappedGeometry(source, "planar", {
      1: { mappingType: "default" },
    });
    geometries.push(mapped);

    const uv = mapped.getAttribute("uv");
    expect(uv.getX(0)).toBeCloseTo(0);
    expect(uv.getY(0)).toBeCloseTo(0);
    expect(uv.getX(3)).toBeCloseTo(0.5);
    expect(uv.getY(3)).toBeCloseTo(0.5);
  });
});
