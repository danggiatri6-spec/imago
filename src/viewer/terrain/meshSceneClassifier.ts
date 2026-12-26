import * as THREE from "three";

export type MeshSceneRole = "terrain" | "vegetation" | "water" | "building" | "rock" | "preserve" | "review";
export type MeshSceneAction = "bake-terrain" | "keep-object" | "extract-water" | "ignore-heightmap" | "review";

export interface MeshSceneCandidate {
  id: string;
  nodePath: number[];
  name: string;
  node: THREE.Mesh;
  role: MeshSceneRole;
  action: MeshSceneAction;
  confidence: "high" | "medium" | "low";
  triangleCount: number;
  materialNames: string[];
  boundsMeters: { x: number; y: number; z: number };
  reasons: string[];
}

const RULES: Array<{ role: MeshSceneRole; action: MeshSceneAction; tokens: RegExp; reason: string }> = [
  { role: "vegetation", action: "keep-object", tokens: /(?:^|[^a-z0-9])(?:tree|vegetation|foliage|leaf|leaves|bush|shrub|plant|grass(?:land)?|flower|palm|pine|oak|fern)(?:$|[^a-z0-9])|树|植被|灌木|草|花|棕榈|松树/i, reason: "名称包含植被关键词；应保留为独立场景对象" },
  { role: "water", action: "extract-water", tokens: /(?:^|[^a-z0-9])(?:water(?:body|surface)?|ocean|sea|lake|river|stream|pond|waterfall)(?:$|[^a-z0-9])|水|海洋|海面|湖|河|溪|瀑布/i, reason: "名称包含水体关键词；应进入独立水体流程，不烘焙为地形" },
  { role: "building", action: "keep-object", tokens: /(?:^|[^a-z0-9])(?:building|house|home|wall|roof|bridge|road|structure|architecture)(?:$|[^a-z0-9])|楼|房|建筑|墙|屋顶|桥|道路/i, reason: "名称包含建筑或构筑物关键词；应保留独立网格与碰撞体" },
  { role: "rock", action: "keep-object", tokens: /(?:^|[^a-z0-9])(?:rock|rocks|stone|boulder|cliff)(?:$|[^a-z0-9])|岩石|石头|巨石|悬崖/i, reason: "名称包含岩石关键词；默认保留，可由创作者选择烘焙" },
  { role: "terrain", action: "bake-terrain", tokens: /(?:^|[^a-z0-9])(?:terrain|ground|groundplane|landscape)(?:$|[^a-z0-9])|地形|地面|山体|地表/i, reason: "名称明确表示地形；可作为高度图烘焙候选" },
];

function getNodePath(root: THREE.Object3D, node: THREE.Object3D): number[] {
  const path: number[] = [];
  let current: THREE.Object3D | null = node;
  while (current && current !== root) {
    const parent: THREE.Object3D | null = current.parent;
    if (!parent) return [];
    path.unshift(parent.children.indexOf(current));
    current = parent;
  }
  return path;
}

function getMaterialNames(mesh: THREE.Mesh): string[] {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return materials.map((material) => material?.name?.trim()).filter((name): name is string => Boolean(name));
}

function getTriangleCount(mesh: THREE.Mesh): number {
  const geometry = mesh.geometry;
  const index = geometry.getIndex();
  const position = geometry.getAttribute("position");
  if (!position) return 0;
  const count = index ? index.count : position.count;
  const groups = geometry.groups;
  return groups.length
    ? groups.reduce((sum, group) => sum + Math.floor(group.count / 3), 0)
    : Math.floor(count / 3);
}

/**
 * Non-destructive first-pass classifier. It never edits, reparents, splits, or disposes
 * source meshes. Ambiguous and merged meshes stay in review rather than being guessed.
 */
export function classifyMeshScene(root: THREE.Object3D): MeshSceneCandidate[] {
  root.updateMatrixWorld(true);
  const candidates: MeshSceneCandidate[] = [];
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const box = new THREE.Box3().setFromObject(object);
    const size = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());
    const materialNames = getMaterialNames(object);
    const ancestorNames: string[] = [];
    for (let parent = object.parent; parent; parent = parent.parent) {
      if (parent.name?.trim()) ancestorNames.push(parent.name.trim());
    }
    const searchable = [object.name, ...ancestorNames, ...materialNames]
      .filter(Boolean)
      .join(" ")
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase();
    const hierarchyLabel = [...ancestorNames].reverse().concat(object.name?.trim() || []).filter(Boolean).join(" / ");
    const matchingRules = RULES.filter((rule) => rule.tokens.test(searchable));
    const matching = matchingRules[0];
    const conflictingRoles = new Set(matchingRules.map((rule) => rule.role)).size > 1;
    const triangleCount = getTriangleCount(object);
    const materialSlotCount = Array.isArray(object.material) ? object.material.length : 1;
    const hasMultipleMaterialGroups = materialSlotCount > 1 && (object.geometry.groups.length > 1 || materialNames.length > 1);
    const role: MeshSceneRole = matching && !conflictingRoles ? matching.role : "review";
    const action: MeshSceneAction = matching && !conflictingRoles ? matching.action : "review";
    const confidence = matching && !conflictingRoles
      ? (object.name && matching.tokens.test(object.name) && !hasMultipleMaterialGroups ? "high" : "medium")
      : "low";
    const reasons = conflictingRoles
      ? ["网格名称与材质线索指向不同用途；为避免错误烘焙，交由创作者确认"]
      : matching ? [matching.reason] : ["未能可靠识别用途；保留原模型并交由创作者确认"];
    if (hasMultipleMaterialGroups) {
      reasons.push("该网格包含多个材质/材质组；当前不会按材质自动拆分，以免破坏 UV、法线或共享拓扑");
    }
    if (triangleCount === 0) reasons.push("网格缺少有效三角形，需检查源模型");
    candidates.push({
      id: object.uuid,
      nodePath: getNodePath(root, object),
      name: object.name?.trim() || (hierarchyLabel ? `${hierarchyLabel} / 未命名网格` : `未命名网格 ${candidates.length + 1}`),
      node: object,
      role: conflictingRoles || (hasMultipleMaterialGroups && role === "terrain") ? "review" : role,
      action: conflictingRoles || (hasMultipleMaterialGroups && action === "bake-terrain") ? "review" : action,
      confidence: conflictingRoles || (hasMultipleMaterialGroups && action === "bake-terrain") ? "low" : confidence,
      triangleCount,
      materialNames,
      boundsMeters: { x: size.x, y: size.y, z: size.z },
      reasons,
    });
  });
  return candidates;
}


/** Builds a temporary world-transform-preserving group for baking only selected mesh nodes. */
export function createMeshSelectionRoot(candidates: MeshSceneCandidate[]): THREE.Group {
  const selectedRoot = new THREE.Group();
  selectedRoot.name = "TerrainBakeSelection";
  for (const candidate of candidates) {
    const clone = candidate.node.clone(false);
    clone.matrixAutoUpdate = false;
    clone.matrix.copy(candidate.node.matrixWorld);
    clone.matrixWorld.copy(candidate.node.matrixWorld);
    selectedRoot.add(clone);
  }
  selectedRoot.updateMatrixWorld(true);
  return selectedRoot;
}

export function summarizeMeshScene(candidates: MeshSceneCandidate[]): Record<MeshSceneRole, number> {
  const summary: Record<MeshSceneRole, number> = {
    terrain: 0, vegetation: 0, water: 0, building: 0, rock: 0, preserve: 0, review: 0,
  };
  for (const candidate of candidates) summary[candidate.role]++;
  return summary;
}
