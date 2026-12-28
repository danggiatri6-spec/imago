import type * as THREE from "three";

export interface AlpineValleyWorldHandle {
  group: THREE.Group;
  update: (dt: number, elapsedSec: number) => void;
  dispose: () => void;
}

export function sampleAlpineValleyLocalHeight(localX: number, localZ: number): number;
export function createAlpineValleyWorld(): AlpineValleyWorldHandle;
