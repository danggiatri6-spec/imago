import type * as THREE from "three";

export interface SLTreeNormalizeOptions {
  isLegacyDAE?: boolean;
  alphaCutoff?: number;
  enableAlphaToCoverage?: boolean;
  flipNormalY?: boolean;
  assembleLOD?: boolean;
  castShadow?: boolean;
}

export interface SLTreeNormalizeResult {
  root: THREE.Object3D;
  physicsMeshes: THREE.Mesh[];
  faceSlots: THREE.Material[];
}

export interface SLTreeFaceSummary {
  faceIndex: number;
  name: string;
  isFoliage: boolean;
  alphaMode: "NONE" | "MASK" | "BLEND";
  alphaCutoff: number;
  doubleSided: boolean;
}

export function isFoliageMaterial(mat: THREE.Material | null | undefined): boolean;
export function normalizeSLMeshTree(
  root: THREE.Object3D,
  options?: SLTreeNormalizeOptions,
): SLTreeNormalizeResult;
export function getSLTreeFacesSummary(root: THREE.Object3D): SLTreeFaceSummary[];
export function updateSLTreeFace(
  root: THREE.Object3D,
  faceIndex: number,
  patch: {
    alphaMode?: "NONE" | "MASK" | "BLEND";
    alphaCutoff?: number;
    doubleSided?: boolean;
    flipNormalY?: boolean;
  },
): void;
export function resetSLTreeFace(root: THREE.Object3D, faceIndex: number): void;
