import * as THREE from "three";
import type { PlacedWorldObject, SlMeshGeometryData } from "./favoritesAndSearch";

// "tree" and "grass" remain parseable for legacy SL/OpenSim XML only;
// they are intentionally excluded from Imago's user-creatable Prim catalog.
export type SlPrimShape =
  | "box" | "cylinder" | "sphere" | "torus" | "cone" | "prism"
  | "pyramid" | "tetrahedron" | "hemi-sphere" | "hemi-cylinder"
  | "hemi-cone" | "hemi-pyramid" | "tube" | "ring" | "tree" | "grass" | "sculpt";

export interface SlXmlImportResult {
  ok: boolean;
  objects: PlacedWorldObject[];
  error?: string;
}

interface RawSlPart {
  name: string;
  description?: string;
  pos: [number, number, number];
  /** When true, pos is an offset relative to the root prim rather than an absolute region coordinate */
  isRelativeOffset?: boolean;
  scale: [number, number, number];
  rotEuler: [number, number, number];
  colorHex: string;
  glow: number;
  shape: SlPrimShape;
  meshUrl?: string;
  meshData?: SlMeshGeometryData;
  isSlMesh?: boolean;
}

interface XmlNode {
  tag: string;
  lowerTag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

/**
 * Reads a Second Life .xml or Firestorm .oxp (gzip-compressed LLSD XML) file into UTF-8 text.
 */
export async function readSlXmlOrOxpFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  // Detect gzip magic bytes (0x1f 0x8b) used by Firestorm .oxp backups
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== "undefined") {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    const decompressed = await new Response(stream).arrayBuffer();
    return new TextDecoder("utf-8").decode(decompressed);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function parseXmlTree(rawXml: string): XmlNode {
  const cleaned = rawXml
    .replace(/^\uFEFF/, "")
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!DOCTYPE[^>]*>/gi, "");

  const root: XmlNode = { tag: "#root", lowerTag: "#root", attrs: {}, children: [], text: "" };
  const stack: XmlNode[] = [root];

  const tokenRe = /<!\[CDATA\[[\s\S]*?\]\]>|<\/([a-zA-Z_][\w:.-]*)\s*>|<([a-zA-Z_][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(cleaned)) !== null) {
    const [full, closeTag, openTag, rawAttrs, selfClose, textChunk] = match;
    const current = stack[stack.length - 1]!;

    if (full.startsWith("<![CDATA[")) {
      current.text += full.slice(9, -3);
      continue;
    }

    if (closeTag) {
      const lower = closeTag.toLowerCase();
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i]!.lowerTag === lower) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    if (openTag) {
      const attrs: Record<string, string> = {};
      if (rawAttrs) {
        const attrRe = /([a-zA-Z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        let am: RegExpExecArray | null;
        while ((am = attrRe.exec(rawAttrs)) !== null) {
          attrs[am[1]!.toLowerCase()] = decodeXmlEntities(am[2] ?? am[3] ?? "");
        }
      }
      const node: XmlNode = {
        tag: openTag,
        lowerTag: openTag.toLowerCase(),
        attrs,
        children: [],
        text: "",
      };
      current.children.push(node);
      if (!selfClose) {
        stack.push(node);
      }
      continue;
    }

    if (textChunk) {
      current.text += decodeXmlEntities(textChunk);
    }
  }

  return root;
}

function getNodeText(node: XmlNode | undefined): string {
  if (!node) return "";
  if (node.children.length === 0) return node.text.trim();
  return (node.text + node.children.map((c) => getNodeText(c)).join(" ")).trim();
}

function findChild(node: XmlNode, lowerTag: string): XmlNode | undefined {
  return node.children.find((c) => c.lowerTag === lowerTag);
}

function findDescendant(node: XmlNode, lowerTag: string): XmlNode | undefined {
  for (const child of node.children) {
    if (child.lowerTag === lowerTag) return child;
    const hit = findDescendant(child, lowerTag);
    if (hit) return hit;
  }
  return undefined;
}

function findAllNodes(node: XmlNode, predicate: (n: XmlNode) => boolean, out: XmlNode[] = []): XmlNode[] {
  for (const child of node.children) {
    if (predicate(child)) out.push(child);
    findAllNodes(child, predicate, out);
  }
  return out;
}

function parseNumberList(raw: string | null | undefined): number[] {
  if (!raw) return [];
  return raw
    .trim()
    .split(/[\s,;]+/)
    .map(Number)
    .filter(Number.isFinite);
}

// ==================== LLSD Recursive Value Conversion ====================

type LlsdValue =
  | null
  | boolean
  | number
  | string
  | LlsdValue[]
  | { [key: string]: LlsdValue };

function llsdNodeToValue(node: XmlNode): LlsdValue {
  switch (node.lowerTag) {
    case "map": {
      const obj: Record<string, LlsdValue> = {};
      const ch = node.children;
      for (let i = 0; i < ch.length; i++) {
        if (ch[i]!.lowerTag === "key" && i + 1 < ch.length) {
          const k = getNodeText(ch[i]).toLowerCase();
          obj[k] = llsdNodeToValue(ch[i + 1]!);
          i++;
        }
      }
      return obj;
    }
    case "array":
      return node.children.map((c) => llsdNodeToValue(c));
    case "integer":
    case "real": {
      const n = Number(getNodeText(node));
      return Number.isFinite(n) ? n : 0;
    }
    case "boolean": {
      const t = getNodeText(node).toLowerCase();
      return t === "1" || t === "true";
    }
    case "string":
    case "uuid":
    case "uri":
    case "date":
    case "binary":
      return getNodeText(node);
    case "undef":
      return null;
    default:
      return getNodeText(node);
  }
}

function asNumberArray(val: LlsdValue | undefined): number[] {
  if (Array.isArray(val)) {
    return val.map((v) => Number(v)).filter(Number.isFinite);
  }
  if (val && typeof val === "object") {
    const obj = val as Record<string, LlsdValue>;
    if ("x" in obj && "y" in obj && "z" in obj) {
      const arr = [Number(obj.x), Number(obj.y), Number(obj.z)];
      if ("w" in obj) arr.push(Number(obj.w));
      return arr.filter(Number.isFinite);
    }
    if ("r" in obj && "g" in obj && "b" in obj) {
      return [Number(obj.r), Number(obj.g), Number(obj.b)].filter(Number.isFinite);
    }
  }
  if (typeof val === "string") {
    return parseNumberList(val.replace(/[<>()]/g, " "));
  }
  return [];
}

function numsToColorHex(nums: number[]): string {
  if (nums.length < 3) return "#38bdf8";
  const scale = nums[0]! <= 1 && nums[1]! <= 1 && nums[2]! <= 1 ? 255 : 1;
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * scale)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(nums[0]!)}${toHex(nums[1]!)}${toHex(nums[2]!)}`;
}

function quatFromNums(nums: number[]): THREE.Quaternion {
  if (nums.length >= 4 && nums.slice(0, 4).every(Number.isFinite)) {
    return new THREE.Quaternion(nums[0]!, nums[1]!, nums[2]!, nums[3]!).normalize();
  }
  if (nums.length >= 3 && nums.slice(0, 3).every(Number.isFinite)) {
    const toRad = (v: number) => (Math.abs(v) > Math.PI * 2 ? (v * Math.PI) / 180 : v);
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(toRad(nums[0]!), toRad(nums[1]!), toRad(nums[2]!), "XYZ"));
  }
  return new THREE.Quaternion();
}

function quatOrEulerToEuler(nums: number[]): [number, number, number] {
  if (nums.length >= 4) {
    const [qx, qy, qz, qw] = nums;
    if ([qx, qy, qz, qw].every(Number.isFinite)) {
      const quat = new THREE.Quaternion(qx, qy, qz, qw).normalize();
      const euler = new THREE.Euler().setFromQuaternion(quat, "XYZ");
      return [euler.x, euler.y, euler.z];
    }
  }
  if (nums.length >= 3) {
    const toRad = (v: number) => (Math.abs(v) > Math.PI * 2 ? (v * Math.PI) / 180 : v);
    return [toRad(nums[0]!), toRad(nums[1]!), toRad(nums[2]!)];
  }
  return [0, 0, 0];
}

function resolveSlShape(rawShape: string | null, pathCurve: number, profileCurve: number): SlPrimShape {
  const s = (rawShape ?? "").trim().toLowerCase();
  if (s === "sphere" || s === "ball") return "sphere";
  if (s === "pyramid") return "pyramid";
  if (s === "tetrahedron") return "tetrahedron";
  if (s === "hemi-sphere" || s === "hemisphere") return "hemi-sphere";
  if (s === "hemi-cylinder") return "hemi-cylinder";
  if (s === "hemi-cone") return "hemi-cone";
  if (s === "hemi-pyramid") return "hemi-pyramid";
  if (s === "tree") return "tree";
  if (s === "grass") return "grass";
  if (s === "sculpt" || s === "sculpted") return "sculpt";
  if (s === "cylinder") return "cylinder";
  if (s === "torus") return "torus";
  if (s === "ring") return "ring";
  if (s === "tube") return "tube";
  if (s === "cone") return "cone";
  if (s === "prism") return "prism";
  if (s === "box" || s === "cube") return "box";

  const pc = pathCurve & 0xf0;
  const prc = profileCurve & 0x0f;
  if (pathCurve === 32 || pc === 32) return "torus";
  if (profileCurve === 5 || prc === 5) return "sphere";
  if ((profileCurve === 0 || prc === 0) && (pathCurve === 16 || pc === 16)) return "cylinder";
  if (profileCurve === 3 || prc === 3) return "prism";
  return "box";
}

function parseLlsdPrimMap(
  map: Record<string, LlsdValue>,
  parentWorld?: { pos: [number, number, number]; quat: THREE.Quaternion },
): RawSlPart {
  const posNums = asNumberArray(map.position ?? map.group_position ?? map.pos ?? map.offset_position);
  const scaleNums = asNumberArray(map.scale ?? map.size);
  const rotNums = asNumberArray(map.rotation ?? map.rotation_offset ?? map.rot);

  let pos: [number, number, number] = posNums.length >= 3 ? [posNums[0]!, posNums[1]!, posNums[2]!] : [0, 0, 0];
  let rotEuler = quatOrEulerToEuler(rotNums);
  let isRelativeOffset = !("position" in map || "group_position" in map || "pos" in map) && "offset_position" in map;

  // Firestorm/SL child prim: position & rotation are in root prim's local space when `parent` is present
  if (parentWorld) {
    const localVec = new THREE.Vector3(pos[0], pos[1], pos[2]).applyQuaternion(parentWorld.quat);
    pos = [parentWorld.pos[0] + localVec.x, parentWorld.pos[1] + localVec.y, parentWorld.pos[2] + localVec.z];
    const worldQuat = parentWorld.quat.clone().multiply(quatFromNums(rotNums)).normalize();
    const euler = new THREE.Euler().setFromQuaternion(worldQuat, "XYZ");
    rotEuler = [euler.x, euler.y, euler.z];
    isRelativeOffset = false;
  }

  let pathCurve = Number(map.pathcurve ?? map.path_curve ?? 16);
  let profileCurve = Number(map.profilecurve ?? map.profile_curve ?? 1);
  let sculptType = Number(map.sculpttype ?? map.sculpt_type ?? 0);

  if (map.volume && typeof map.volume === "object" && !Array.isArray(map.volume)) {
    const vol = map.volume as Record<string, LlsdValue>;
    if (vol.path && typeof vol.path === "object" && !Array.isArray(vol.path)) {
      const p = vol.path as Record<string, LlsdValue>;
      if (p.curve !== undefined) pathCurve = Number(p.curve);
    }
    if (vol.profile && typeof vol.profile === "object" && !Array.isArray(vol.profile)) {
      const pr = vol.profile as Record<string, LlsdValue>;
      if (pr.curve !== undefined) profileCurve = Number(pr.curve);
    }
    if (vol.sculpt && typeof vol.sculpt === "object" && !Array.isArray(vol.sculpt)) {
      const sc = vol.sculpt as Record<string, LlsdValue>;
      if (sc.type !== undefined) sculptType = Number(sc.type);
    }
  }
  if (map.sculpt && typeof map.sculpt === "object" && !Array.isArray(map.sculpt)) {
    const sc = map.sculpt as Record<string, LlsdValue>;
    if (sc.type !== undefined) sculptType = Number(sc.type);
  }

  if (!Number.isFinite(pathCurve)) pathCurve = 16;
  if (!Number.isFinite(profileCurve)) profileCurve = 1;
  if (!Number.isFinite(sculptType)) sculptType = 0;

  // Color & glow: Firestorm uses `texture` (singular array of face maps) or `textures` (plural) or `color`
  let colorHex = "#38bdf8";
  let glowFromFace: number | null = null;
  if (typeof map.color === "string" && /^#[0-9a-f]{6}$/i.test(map.color.trim())) {
    colorHex = map.color.trim();
  } else if (map.color !== undefined) {
    colorHex = numsToColorHex(asNumberArray(map.color));
  } else {
    const texList = Array.isArray(map.texture) ? map.texture : Array.isArray(map.textures) ? map.textures : null;
    if (texList && texList.length > 0) {
      const firstFace = texList[0];
      if (firstFace && typeof firstFace === "object" && !Array.isArray(firstFace)) {
        const faceMap = firstFace as Record<string, LlsdValue>;
        if (faceMap.colors !== undefined) {
          colorHex = numsToColorHex(asNumberArray(faceMap.colors));
        } else if (faceMap.color !== undefined) {
          colorHex = numsToColorHex(asNumberArray(faceMap.color));
        }
        if (faceMap.glow !== undefined && Number.isFinite(Number(faceMap.glow))) {
          glowFromFace = Number(faceMap.glow);
        }
      }
    }
  }

  const glowRaw = glowFromFace ?? Number(map.glow ?? 0.15);
  const glow = Number.isFinite(glowRaw) ? Math.max(0, Math.min(1, glowRaw)) : 0.15;
  const primTypeStr =
    typeof map.primtype === "string" ? map.primtype : typeof map.prim_type === "string" ? map.prim_type : null;
  const meshUrlRaw = map.mesh_url ?? map.asset_url ?? map.model_url ?? map.glb_url;
  const meshUrl = typeof meshUrlRaw === "string" && meshUrlRaw.trim() ? meshUrlRaw.trim() : undefined;
  const isSlMesh =
    sculptType === 5 || (primTypeStr ?? "").toLowerCase() === "mesh" || Boolean(meshUrl) || "mesh_id" in map;

  return {
    name: typeof map.name === "string" && map.name.trim() ? map.name.trim() : "SL Prim",
    description: typeof map.description === "string" && map.description.trim() ? map.description.trim() : undefined,
    pos,
    isRelativeOffset,
    scale: scaleNums.length >= 3 ? [scaleNums[0]!, scaleNums[1]!, scaleNums[2]!] : [1, 1, 1],
    rotEuler,
    colorHex,
    glow,
    shape: resolveSlShape(primTypeStr, pathCurve, profileCurve),
    meshUrl,
    isSlMesh,
  };
}

/**
 * First-class Firestorm / OXP Manifest parser:
 * manifest = { format_version, linkset: [[rootUUID, childUUID...], ...], prim: { [uuid]: primMap } }
 */
function parseFirestormManifest(val: LlsdValue): RawSlPart[] {
  if (!val || typeof val !== "object" || Array.isArray(val)) return [];
  const manifest = val as Record<string, LlsdValue>;
  const primDict = manifest.prim;
  if (!primDict || typeof primDict !== "object" || Array.isArray(primDict)) return [];

  const primsById = primDict as Record<string, LlsdValue>;
  const out: RawSlPart[] = [];
  const visited = new Set<string>();

  const processLinksetIds = (ids: string[]) => {
    let rootWorld: { pos: [number, number, number]; quat: THREE.Quaternion } | undefined;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]!.toLowerCase();
      const raw = primsById[id];
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      visited.add(id);
      const primMap = raw as Record<string, LlsdValue>;
      const hasParent = Boolean(primMap.parent && i > 0 && rootWorld);
      const parsed = parseLlsdPrimMap(primMap, hasParent ? rootWorld : undefined);
      if (i === 0) {
        const rotNums = asNumberArray(primMap.rotation ?? primMap.rotation_offset ?? primMap.rot);
        rootWorld = { pos: parsed.pos, quat: quatFromNums(rotNums) };
      }
      out.push(parsed);
    }
  };

  if (Array.isArray(manifest.linkset)) {
    for (const ls of manifest.linkset) {
      if (Array.isArray(ls)) {
        const ids = ls.map((x) => String(x)).filter(Boolean);
        if (ids.length > 0) processLinksetIds(ids);
      }
    }
  }

  // Also include any prims not referenced in linkset array
  for (const [id, raw] of Object.entries(primsById)) {
    if (visited.has(id.toLowerCase())) continue;
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      out.push(parseLlsdPrimMap(raw as Record<string, LlsdValue>));
    }
  }

  return out;
}

/**
 * Singularity / Phoenix / Cool VL / Legacy LLObjectBackup parser:
 * { data: [ { root_position: [x,y,z], root_rotation: [x,y,z,w], group_body: { [localId]: primMap } }, ... ] }
 * Also supports a direct { root_position, root_rotation, group_body } object.
 */
function parseLegacyObjectBackup(val: LlsdValue): RawSlPart[] {
  if (!val || typeof val !== "object" || Array.isArray(val)) return [];
  const rootMap = val as Record<string, LlsdValue>;

  const groups: Array<Record<string, LlsdValue>> = [];
  if (Array.isArray(rootMap.data)) {
    for (const entry of rootMap.data) {
      if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        const em = entry as Record<string, LlsdValue>;
        if (em.group_body && typeof em.group_body === "object") {
          groups.push(em);
        }
      }
    }
  } else if (rootMap.group_body && typeof rootMap.group_body === "object") {
    groups.push(rootMap);
  }

  if (groups.length === 0) return [];

  const out: RawSlPart[] = [];
  for (const grp of groups) {
    const body = grp.group_body;
    const rawPrims: Array<Record<string, LlsdValue>> = [];
    if (Array.isArray(body)) {
      for (const item of body) {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          rawPrims.push(item as Record<string, LlsdValue>);
        }
      }
    } else if (body && typeof body === "object") {
      for (const item of Object.values(body as Record<string, LlsdValue>)) {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          rawPrims.push(item as Record<string, LlsdValue>);
        }
      }
    }
    if (rawPrims.length === 0) continue;

    // Sort root prim (no `parent` key or parent == 0) first so children resolve against it accurately
    const rootIdx = rawPrims.findIndex((pm) => !pm.parent || String(pm.parent) === "0");
    if (rootIdx > 0) {
      const [rootItem] = rawPrims.splice(rootIdx, 1);
      rawPrims.unshift(rootItem!);
    }

    const rootPrim = rawPrims[0]!;
    const groupRootPosNums = asNumberArray(grp.root_position ?? rootPrim.position ?? rootPrim.pos);
    const groupRootRotNums = asNumberArray(grp.root_rotation ?? rootPrim.rotation ?? rootPrim.rot);
    const rootPos: [number, number, number] =
      groupRootPosNums.length >= 3 ? [groupRootPosNums[0]!, groupRootPosNums[1]!, groupRootPosNums[2]!] : [0, 0, 0];
    const rootQuat = quatFromNums(groupRootRotNums);

    const parsedRoot = parseLlsdPrimMap(rootPrim);
    parsedRoot.pos = rootPos;
    parsedRoot.rotEuler = quatOrEulerToEuler(groupRootRotNums);
    parsedRoot.isRelativeOffset = false;
    out.push(parsedRoot);

    for (let i = 1; i < rawPrims.length; i++) {
      const child = rawPrims[i]!;
      const hasParent = Boolean(child.parent && String(child.parent) !== "0");
      out.push(parseLlsdPrimMap(child, hasParent ? { pos: rootPos, quat: rootQuat } : undefined));
    }
  }

  return out;
}

function extractPartsFromLlsdValue(val: LlsdValue, out: RawSlPart[], depth = 0): void {
  if (depth > 18 || val === null || typeof val !== "object") return;

  if (Array.isArray(val)) {
    for (const item of val) {
      extractPartsFromLlsdValue(item, out, depth + 1);
    }
    return;
  }

  const map = val as Record<string, LlsdValue>;

  // Check if this is a Singularity / Phoenix / Cool VL / Darkstorm LLObjectBackup (data -> group_body)
  if ("data" in map || "group_body" in map) {
    const legacyParts = parseLegacyObjectBackup(map);
    if (legacyParts.length > 0) {
      out.push(...legacyParts);
      return;
    }
  }

  // Check if this is a Firestorm manifest root
  if (map.prim && typeof map.prim === "object" && !Array.isArray(map.prim)) {
    const fsParts = parseFirestormManifest(map);
    if (fsParts.length > 0) {
      out.push(...fsParts);
      return;
    }
  }

  const hasPos = "position" in map || "pos" in map || "group_position" in map || "offset_position" in map;
  const hasScale = "scale" in map || "size" in map;
  const hasVolume = "volume" in map && typeof map.volume === "object" && map.volume !== null;
  const hasMeshRef = "mesh_url" in map || "asset_url" in map || "model_url" in map || "glb_url" in map;
  const isActualPrim = hasPos || hasScale || hasVolume || "primtype" in map || hasMeshRef;

  if (isActualPrim) {
    out.push(parseLlsdPrimMap(map));
    for (const childKey of ["children", "child", "parts", "prims", "prim", "linkset", "objects", "object", "group", "root"]) {
      if (childKey in map) {
        extractPartsFromLlsdValue(map[childKey]!, out, depth + 1);
      }
    }
    return;
  }

  for (const childVal of Object.values(map)) {
    extractPartsFromLlsdValue(childVal, out, depth + 1);
  }
}

function parseLlsdTree(root: XmlNode): RawSlPart[] {
  const llsdNodes = findAllNodes(root, (n) => n.lowerTag === "llsd");
  const parts: RawSlPart[] = [];
  for (const llsd of llsdNodes) {
    for (const child of llsd.children) {
      const val = llsdNodeToValue(child);
      extractPartsFromLlsdValue(val, parts, 0);
    }
  }
  return parts;
}

// ==================== SceneObjectGroup / OpenSim / Generic SL XML ====================

function parseVector3FromNode(node: XmlNode | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!node) return fallback;
  const xNode = findChild(node, "x");
  const yNode = findChild(node, "y");
  const zNode = findChild(node, "z");
  if (xNode && yNode && zNode) {
    const nums = [Number(getNodeText(xNode)), Number(getNodeText(yNode)), Number(getNodeText(zNode))];
    if (nums.every(Number.isFinite)) return [nums[0]!, nums[1]!, nums[2]!];
  }
  const reals = node.children.filter((c) => c.lowerTag === "real").map((c) => Number(getNodeText(c)));
  if (reals.length >= 3 && reals.every(Number.isFinite)) {
    return [reals[0]!, reals[1]!, reals[2]!];
  }
  if (node.attrs.x !== undefined && node.attrs.y !== undefined && node.attrs.z !== undefined) {
    const nums = [Number(node.attrs.x), Number(node.attrs.y), Number(node.attrs.z)];
    if (nums.every(Number.isFinite)) return [nums[0]!, nums[1]!, nums[2]!];
  }
  const inline = parseNumberList(getNodeText(node).replace(/[<>()]/g, " "));
  if (inline.length >= 3) return [inline[0]!, inline[1]!, inline[2]!];
  return fallback;
}

function parseRotationFromNode(node: XmlNode | undefined): [number, number, number] {
  if (!node) return [0, 0, 0];
  const wNode = findChild(node, "w");
  const xNode = findChild(node, "x");
  const yNode = findChild(node, "y");
  const zNode = findChild(node, "z");
  if (wNode || node.attrs.w !== undefined) {
    const qx = Number(xNode ? getNodeText(xNode) : node.attrs.x ?? 0);
    const qy = Number(yNode ? getNodeText(yNode) : node.attrs.y ?? 0);
    const qz = Number(zNode ? getNodeText(zNode) : node.attrs.z ?? 0);
    const qw = Number(wNode ? getNodeText(wNode) : node.attrs.w ?? 1);
    return quatOrEulerToEuler([qx, qy, qz, qw]);
  }
  const reals = node.children.filter((c) => c.lowerTag === "real").map((c) => Number(getNodeText(c)));
  if (reals.length >= 3) return quatOrEulerToEuler(reals);
  const inline = parseNumberList(getNodeText(node).replace(/[<>()]/g, " "));
  if (inline.length >= 3) return quatOrEulerToEuler(inline);
  return quatOrEulerToEuler(parseVector3FromNode(node, [0, 0, 0]));
}

function parseInlineMeshDataFromNode(node: XmlNode): SlMeshGeometryData | undefined {
  const posNode =
    findDescendant(node, "positions") ??
    findDescendant(node, "vertices") ??
    findDescendant(node, "meshpositions");
  const positions = parseNumberList(getNodeText(posNode));
  if (positions.length < 9 || positions.length % 3 !== 0) return undefined;

  const normals = parseNumberList(getNodeText(findDescendant(node, "normals")));
  const uvs = parseNumberList(getNodeText(findDescendant(node, "uvs") ?? findDescendant(node, "texcoords")));
  const indices = parseNumberList(getNodeText(findDescendant(node, "indices") ?? findDescendant(node, "triangles"))).map(
    (n) => Math.max(0, Math.floor(n)),
  );

  return {
    positions,
    normals: normals.length === positions.length ? normals : undefined,
    uvs: uvs.length >= (positions.length / 3) * 2 ? uvs : undefined,
    indices: indices.length >= 3 ? indices : undefined,
  };
}

function parseSceneObjectTree(root: XmlNode): RawSlPart[] {
  const partTags = new Set(["sceneobjectpart", "prim", "object", "part"]);
  const partNodes = findAllNodes(root, (n) => {
    if (!partTags.has(n.lowerTag)) return false;
    const hasChildParts = n.children.some((c) => partTags.has(c.lowerTag));
    return !hasChildParts;
  });

  const parts: RawSlPart[] = [];
  for (const node of partNodes) {
    const name = getNodeText(findChild(node, "name")) || node.attrs.name || "SL Prim";
    const description = getNodeText(findChild(node, "description")) || undefined;

    const groupPosNode =
      findChild(node, "groupposition") ??
      findChild(node, "absoluteposition") ??
      findChild(node, "position") ??
      findChild(node, "pos");
    const offsetPosNode = findChild(node, "offsetposition");
    const hasGroupPos = Boolean(groupPosNode);
    const hasOffsetPos = Boolean(offsetPosNode);
    const groupPos = parseVector3FromNode(groupPosNode, [0, 0, 0]);
    const offsetPos = parseVector3FromNode(offsetPosNode, [0, 0, 0]);

    const isNonZeroOffset = hasOffsetPos && (offsetPos[0] !== 0 || offsetPos[1] !== 0 || offsetPos[2] !== 0);
    const pos: [number, number, number] = hasGroupPos
      ? [
          groupPos[0] + (parts.length > 0 && isNonZeroOffset && groupPos[0] === parts[0]!.pos[0] ? offsetPos[0] : 0),
          groupPos[1] + (parts.length > 0 && isNonZeroOffset && groupPos[1] === parts[0]!.pos[1] ? offsetPos[1] : 0),
          groupPos[2] + (parts.length > 0 && isNonZeroOffset && groupPos[2] === parts[0]!.pos[2] ? offsetPos[2] : 0),
        ]
      : offsetPos;

    const shapeNode = findChild(node, "shape");
    const scaleNode =
      findChild(node, "scale") ?? findChild(node, "size") ?? (shapeNode ? findChild(shapeNode, "scale") : undefined);
    const scale = parseVector3FromNode(scaleNode, [1, 1, 1]);

    const rotNode = findChild(node, "rotationoffset") ?? findChild(node, "rotation") ?? findChild(node, "rot");
    const rotEuler = parseRotationFromNode(rotNode);

    const colorNode = findChild(node, "color");
    let colorHex = "#38bdf8";
    if (colorNode) {
      const txt = getNodeText(colorNode);
      if (/^#[0-9a-f]{6}$/i.test(txt)) {
        colorHex = txt;
      } else {
        const r = findChild(colorNode, "r");
        const g = findChild(colorNode, "g");
        const b = findChild(colorNode, "b");
        if (r && g && b) {
          colorHex = numsToColorHex([Number(getNodeText(r)), Number(getNodeText(g)), Number(getNodeText(b))]);
        } else {
          colorHex = numsToColorHex(parseNumberList(txt));
        }
      }
    }

    const glowRaw = Number(getNodeText(findChild(node, "glow")) || 0.15);
    const glow = Number.isFinite(glowRaw) ? Math.max(0, Math.min(1, glowRaw)) : 0.15;

    const primTypeTag =
      getNodeText(findChild(node, "primtype")) || node.attrs.prim || node.attrs.shape || node.attrs.type || null;
    const pathCurve = Number(getNodeText(findDescendant(node, "pathcurve")) || 16) || 16;
    const profileCurve = Number(getNodeText(findDescendant(node, "profilecurve")) || 1) || 1;
    const sculptType = Number(getNodeText(findDescendant(node, "sculpttype")) || 0) || 0;

    const meshUrl =
      getNodeText(findDescendant(node, "meshurl")) ||
      getNodeText(findDescendant(node, "mesh_url")) ||
      getNodeText(findDescendant(node, "asseturl")) ||
      getNodeText(findDescendant(node, "glb_url")) ||
      getNodeText(findDescendant(node, "obj_url")) ||
      getNodeText(findDescendant(node, "modelurl")) ||
      undefined;
    const meshData = parseInlineMeshDataFromNode(node);
    const hasMeshId = Boolean(findDescendant(node, "meshid") ?? findDescendant(node, "sculpttexture"));
    const isSlMesh =
      sculptType === 5 || (primTypeTag ?? "").toLowerCase() === "mesh" || Boolean(meshUrl) || Boolean(meshData) || hasMeshId;

    parts.push({
      name,
      description,
      pos,
      isRelativeOffset: !hasGroupPos && hasOffsetPos,
      scale,
      rotEuler,
      colorHex,
      glow,
      shape: resolveSlShape(primTypeTag, pathCurve, profileCurve),
      meshUrl: meshUrl?.trim() || undefined,
      meshData,
      isSlMesh,
    });
  }

  return parts;
}

// ==================== COLLADA <COLLADA> XML ====================

function parseColladaTree(root: XmlNode): RawSlPart[] {
  const geomNodes = findAllNodes(root, (n) => n.lowerTag === "geometry");
  const parts: RawSlPart[] = [];

  for (const geom of geomNodes) {
    const name = geom.attrs.name || geom.attrs.id || "SL Mesh";
    const meshNode = findChild(geom, "mesh") ?? geom;
    const floatArrays = findAllNodes(meshNode, (n) => n.lowerTag === "float_array");
    if (floatArrays.length === 0) continue;
    const posNums = parseNumberList(getNodeText(floatArrays[0]));
    if (posNums.length < 9) continue;

    const primNode = findChild(meshNode, "triangles") ?? findChild(meshNode, "polylist");
    let positions = posNums;
    const indices: number[] = [];

    if (primNode) {
      const inputs = primNode.children.filter((c) => c.lowerTag === "input");
      const offsets = inputs.map((inp) => Number(inp.attrs.offset ?? 0)).filter(Number.isFinite);
      const stride = offsets.length > 0 ? Math.max(...offsets) + 1 : 1;
      const pNums = parseNumberList(getNodeText(findChild(primNode, "p")));
      const vcountNums = primNode.lowerTag === "polylist" ? parseNumberList(getNodeText(findChild(primNode, "vcount"))) : [];

      if (vcountNums.length > 0) {
        const expanded: number[] = [];
        let cursor = 0;
        for (const vc of vcountNums) {
          if (vc >= 3 && cursor + vc * stride <= pNums.length) {
            const v0 = pNums[cursor]! * 3;
            for (let k = 1; k + 1 < vc; k++) {
              const v1 = pNums[cursor + k * stride]! * 3;
              const v2 = pNums[cursor + (k + 1) * stride]! * 3;
              for (const vi of [v0, v1, v2]) {
                if (vi + 2 < posNums.length) {
                  expanded.push(posNums[vi]!, posNums[vi + 1]!, posNums[vi + 2]!);
                }
              }
            }
          }
          cursor += vc * stride;
        }
        if (expanded.length >= 9) positions = expanded;
      } else if (stride === 1 && pNums.length >= 3) {
        indices.push(...pNums);
      } else if (stride > 1 && pNums.length >= stride * 3) {
        const expanded: number[] = [];
        for (let i = 0; i + stride <= pNums.length; i += stride) {
          const vi = pNums[i]! * 3;
          if (vi + 2 < posNums.length) {
            expanded.push(posNums[vi]!, posNums[vi + 1]!, posNums[vi + 2]!);
          }
        }
        if (expanded.length >= 9) positions = expanded;
      }
    }

    parts.push({
      name,
      description: "SL COLLADA Mesh XML",
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      rotEuler: [0, 0, 0],
      colorHex: "#e2e8f0",
      glow: 0.08,
      shape: "box",
      isSlMesh: true,
      meshData: {
        positions,
        indices: indices.length >= 3 ? indices : undefined,
      },
    });
  }

  return parts;
}

// ==================== Main Entry Point ====================

export function parseSecondLifeXmlToObjects(
  xmlText: string,
  anchor: { x: number; y: number; z: number },
  ownerId?: string,
): SlXmlImportResult {
  const trimmed = xmlText.replace(/^\uFEFF/, "").trim();
  if (!trimmed || !trimmed.includes("<")) {
    return { ok: false, objects: [], error: "请输入或选择有效的 Second Life XML / OXP 内容" };
  }

  const tree = parseXmlTree(trimmed);

  let rawParts: RawSlPart[] = [];
  if (/<COLLADA\b/i.test(trimmed)) {
    rawParts = parseColladaTree(tree);
  }
  if (rawParts.length === 0 && /<llsd\b/i.test(trimmed)) {
    rawParts = parseLlsdTree(tree);
  }
  if (rawParts.length === 0) {
    rawParts = parseSceneObjectTree(tree);
  }
  if (rawParts.length === 0) {
    const firstTag = tree.children[0]?.tag ?? "unknown";
    const childTags = (tree.children[0]?.children ?? []).slice(0, 5).map((c) => `<${c.tag}>`).join(", ");
    return {
      ok: false,
      objects: [],
      error: `未在 XML 中识别到 SL 物体节点（根标签 <${firstTag}>${childTags ? `，子节点: ${childTags}` : ""}；支持 Firestorm .oxp/.xml <llsd>、<SceneObjectGroup>、<COLLADA>）`,
    };
  }

  const rootPos = rawParts[0]!.pos;
  const objects: PlacedWorldObject[] = rawParts.map((part, idx) => {
    const dx = Number((part.isRelativeOffset ? part.pos[0] : part.pos[0] - rootPos[0]).toFixed(2));
    const dz = Number((part.isRelativeOffset ? part.pos[1] : part.pos[1] - rootPos[1]).toFixed(2));
    const dy = Number((part.isRelativeOffset ? part.pos[2] : part.pos[2] - rootPos[2]).toFixed(2));
    // OpenSim non-physical prim dimensions default to a 256 m maximum.
    const sx = Number(Math.max(0.01, Math.min(256, part.scale[0])).toFixed(2));
    const sz = Number(Math.max(0.01, Math.min(256, part.scale[1])).toFixed(2));
    const sy = Number(Math.max(0.01, Math.min(256, part.scale[2])).toFixed(2));
    const avgScale = Number(((sx + sy + sz) / 3).toFixed(2));

    if (part.meshUrl) {
      return {
        instanceId: `obj-slxml-mesh-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        favoriteId: "sl-xml-mesh",
        name: part.name || `SL Mesh ${idx + 1}`,
        objectKind: "custom-glb",
        glbUrl: part.meshUrl,
        glbFileName: part.meshUrl.split("/").pop()?.split("?")[0] || `${part.name || "sl-mesh"}.glb`,
        accentHex: part.colorHex,
        x: Number((anchor.x + dx).toFixed(2)),
        y: Number((anchor.y + Math.max(0, dy)).toFixed(2)),
        z: Number((anchor.z + dz).toFixed(2)),
        elevationOffset: Math.max(0, dy),
        rotationX: Number(part.rotEuler[0].toFixed(3)),
        rotationY: Number(part.rotEuler[1].toFixed(3)),
        rotationZ: Number(part.rotEuler[2].toFixed(3)),
        scale: avgScale,
        scaleX: sx,
        scaleY: sy,
        scaleZ: sz,
        glow: part.glow,
        scriptId: "none",
        description: part.description ?? "Second Life XML Mesh 物体",
        ownerId,
        perms: { modify: true, copy: true, transfer: true },
      };
    }

    return {
      instanceId: `obj-slxml-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      favoriteId: part.isSlMesh ? "sl-xml-mesh" : `sl-xml-${part.shape}`,
      name: part.name || (part.isSlMesh ? `SL Mesh ${idx + 1}` : `SL Prim ${idx + 1}`),
      objectKind: "sl-prim",
      slPrimShape: part.shape,
      slMeshData: part.meshData,
      accentHex: part.colorHex,
      x: Number((anchor.x + dx).toFixed(2)),
      y: Number((anchor.y + Math.max(0, dy)).toFixed(2)),
      z: Number((anchor.z + dz).toFixed(2)),
      elevationOffset: Math.max(0, dy),
      rotationX: Number(part.rotEuler[0].toFixed(3)),
      rotationY: Number(part.rotEuler[1].toFixed(3)),
      rotationZ: Number(part.rotEuler[2].toFixed(3)),
      scale: avgScale,
      scaleX: sx,
      scaleY: sy,
      scaleZ: sz,
      glow: part.glow,
      scriptId: "none",
      description:
        part.description ??
        (part.meshData
          ? "Second Life XML 内联 Mesh 几何体"
          : part.isSlMesh
            ? "Second Life XML Mesh 节点"
            : `Second Life XML 导入物体 (${part.shape})`),
      ownerId,
      perms: { modify: true, copy: true, transfer: true },
    };
  });

  return { ok: true, objects };
}
