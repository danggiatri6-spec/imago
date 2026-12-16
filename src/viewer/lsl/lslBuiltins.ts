import type { LslRot, LslTypeName, LslValue, LslVector } from "./lslTypes";

export const NULL_KEY = "00000000-0000-0000-0000-000000000000";

export function makeVec(x = 0, y = 0, z = 0): LslVector {
  return { kind: "vector", x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 };
}

export function makeRot(x = 0, y = 0, z = 0, s = 1): LslRot {
  return {
    kind: "rotation",
    x: Number(x) || 0,
    y: Number(y) || 0,
    z: Number(z) || 0,
    s: Number.isFinite(Number(s)) ? Number(s) : 1,
  };
}

export function isVec(v: LslValue): v is LslVector {
  return typeof v === "object" && v !== null && !Array.isArray(v) && v.kind === "vector";
}

export function isRot(v: LslValue): v is LslRot {
  return typeof v === "object" && v !== null && !Array.isArray(v) && v.kind === "rotation";
}

export function cloneLslValue(v: LslValue): LslValue {
  if (Array.isArray(v)) return v.map(cloneLslValue);
  if (isVec(v)) return makeVec(v.x, v.y, v.z);
  if (isRot(v)) return makeRot(v.x, v.y, v.z, v.s);
  return v;
}

export function defaultValueForType(type: LslTypeName): LslValue {
  switch (type) {
    case "integer":
    case "float":
      return 0;
    case "string":
      return "";
    case "key":
      return NULL_KEY;
    case "vector":
      return makeVec(0, 0, 0);
    case "rotation":
      return makeRot(0, 0, 0, 1);
    case "list":
      return [];
    default:
      return 0;
  }
}

export function lslToBoolean(v: LslValue): boolean {
  if (typeof v === "number") return v !== 0 && !Number.isNaN(v);
  if (typeof v === "string") return v.length > 0 && v !== NULL_KEY;
  if (Array.isArray(v)) return v.length > 0;
  if (isVec(v)) return v.x !== 0 || v.y !== 0 || v.z !== 0;
  if (isRot(v)) return v.x !== 0 || v.y !== 0 || v.z !== 0 || v.s !== 1;
  return false;
}

export function lslToInteger(v: LslValue): number {
  if (typeof v === "number") return Math.trunc(v) | 0;
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (/^0x[0-9a-f]+$/i.test(trimmed)) return parseInt(trimmed, 16) | 0;
    const n = parseInt(trimmed, 10);
    return Number.isFinite(n) ? n | 0 : 0;
  }
  return 0;
}

export function lslToFloat(v: LslValue): number {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = parseFloat(v.trim());
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function lslToString(v: LslValue): string {
  if (typeof v === "string") return v;
  if (typeof v === "number") {
    if (Number.isInteger(v)) return String(v);
    return v.toFixed(6);
  }
  if (isVec(v)) {
    return `<${v.x.toFixed(6)}, ${v.y.toFixed(6)}, ${v.z.toFixed(6)}>`;
  }
  if (isRot(v)) {
    return `<${v.x.toFixed(6)}, ${v.y.toFixed(6)}, ${v.z.toFixed(6)}, ${v.s.toFixed(6)}>`;
  }
  if (Array.isArray(v)) {
    return v.map(lslToString).join("");
  }
  return "";
}

export function lslToVector(v: LslValue): LslVector {
  if (isVec(v)) return makeVec(v.x, v.y, v.z);
  if (typeof v === "string") {
    const m = /<\s*([^,]+),\s*([^,]+),\s*([^>]+)>/.exec(v);
    if (m) return makeVec(parseFloat(m[1]) || 0, parseFloat(m[2]) || 0, parseFloat(m[3]) || 0);
  }
  return makeVec(0, 0, 0);
}

export function lslToRot(v: LslValue): LslRot {
  if (isRot(v)) return makeRot(v.x, v.y, v.z, v.s);
  if (typeof v === "string") {
    const m = /<\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*([^>]+)>/.exec(v);
    if (m) {
      return makeRot(
        parseFloat(m[1]) || 0,
        parseFloat(m[2]) || 0,
        parseFloat(m[3]) || 0,
        Number.isFinite(parseFloat(m[4])) ? parseFloat(m[4]) : 1,
      );
    }
  }
  return makeRot(0, 0, 0, 1);
}

export function castLslValue(v: LslValue, target: LslTypeName): LslValue {
  switch (target) {
    case "integer":
      return lslToInteger(v);
    case "float":
      return lslToFloat(v);
    case "string":
    case "key":
      return lslToString(v);
    case "vector":
      return lslToVector(v);
    case "rotation":
      return lslToRot(v);
    case "list":
      return Array.isArray(v) ? v.map(cloneLslValue) : [cloneLslValue(v)];
    default:
      return v;
  }
}

export function lslEquals(a: LslValue, b: LslValue): boolean {
  if (typeof a === "number" && typeof b === "number") return a === b;
  if (typeof a === "string" && typeof b === "string") return a === b;
  if (isVec(a) && isVec(b)) return a.x === b.x && a.y === b.y && a.z === b.z;
  if (isRot(a) && isRot(b)) return a.x === b.x && a.y === b.y && a.z === b.z && a.s === b.s;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length; // In LSL, list == list compares lengths!
  }
  return false;
}

export function rotMultiply(a: LslRot, b: LslRot): LslRot {
  return makeRot(
    a.s * b.x + a.x * b.s + a.y * b.z - a.z * b.y,
    a.s * b.y - a.x * b.z + a.y * b.s + a.z * b.x,
    a.s * b.z + a.x * b.y - a.y * b.x + a.z * b.s,
    a.s * b.s - a.x * b.x - a.y * b.y - a.z * b.z,
  );
}

export function vecRotateByRot(v: LslVector, r: LslRot): LslVector {
  const qv = makeRot(v.x, v.y, v.z, 0);
  const conj = makeRot(-r.x, -r.y, -r.z, r.s);
  const res = rotMultiply(rotMultiply(r, qv), conj);
  return makeVec(res.x, res.y, res.z);
}

export function eulerToRot(e: LslVector): LslRot {
  const cx = Math.cos(e.x * 0.5);
  const sx = Math.sin(e.x * 0.5);
  const cy = Math.cos(e.y * 0.5);
  const sy = Math.sin(e.y * 0.5);
  const cz = Math.cos(e.z * 0.5);
  const sz = Math.sin(e.z * 0.5);
  return makeRot(
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz,
  );
}

export function rotToEuler(q: LslRot): LslVector {
  const sinr = 2 * (q.s * q.x + q.y * q.z);
  const cosr = 1 - 2 * (q.x * q.x + q.y * q.y);
  const roll = Math.atan2(sinr, cosr);

  const sinp = 2 * (q.s * q.y - q.z * q.x);
  const pitch = Math.abs(sinp) >= 1 ? Math.sign(sinp) * (Math.PI / 2) : Math.asin(sinp);

  const siny = 2 * (q.s * q.z + q.x * q.y);
  const cosy = 1 - 2 * (q.y * q.y + q.z * q.z);
  const yaw = Math.atan2(siny, cosy);
  return makeVec(roll, pitch, yaw);
}

export const LSL_CONSTANTS: Record<string, LslValue> = {
  TRUE: 1,
  FALSE: 0,
  NULL_KEY,
  EOF: "\n\n\n",
  PI: Math.PI,
  TWO_PI: Math.PI * 2,
  PI_BY_TWO: Math.PI / 2,
  DEG_TO_RAD: Math.PI / 180,
  RAD_TO_DEG: 180 / Math.PI,
  SQRT2: Math.SQRT2,
  ZERO_VECTOR: makeVec(0, 0, 0),
  ZERO_ROTATION: makeRot(0, 0, 0, 1),
  PUBLIC_CHANNEL: 0,
  DEBUG_CHANNEL: 2147483647,
  ALL_SIDES: -1,
  LINK_ROOT: 1,
  LINK_SET: -1,
  LINK_ALL_OTHERS: -2,
  LINK_ALL_CHILDREN: -3,
  LINK_THIS: -4,
  ACTIVE: 0x2,
  PASSIVE: 0x4,
  SCRIPTED: 0x8,
  AGENT: 0x1,
  AGENT_FLYING: 0x1,
  AGENT_ATTACHMENTS: 0x2,
  AGENT_SCRIPTED: 0x4,
  AGENT_MOUSELOOK: 0x8,
  AGENT_SITTING: 0x10,
  AGENT_ON_OBJECT: 0x20,
  AGENT_AWAY: 0x40,
  AGENT_WALKING: 0x80,
  AGENT_IN_AIR: 0x100,
  AGENT_TYPING: 0x200,
  AGENT_CROUCHING: 0x400,
  AGENT_BUSY: 0x800,
  AGENT_ALWAYS_RUN: 0x1000,
  PERMISSION_DEBIT: 0x2,
  PERMISSION_TAKE_CONTROLS: 0x4,
  PERMISSION_TRIGGER_ANIMATION: 0x10,
  PERMISSION_ATTACH: 0x20,
  PERMISSION_CHANGE_LINKS: 0x80,
  PERMISSION_TRACK_CAMERA: 0x400,
  PERMISSION_CONTROL_CAMERA: 0x800,
  CHANGED_INVENTORY: 0x1,
  CHANGED_COLOR: 0x2,
  CHANGED_SHAPE: 0x4,
  CHANGED_SCALE: 0x8,
  CHANGED_TEXTURE: 0x10,
  CHANGED_LINK: 0x20,
  CHANGED_ALLOWED_DROP: 0x40,
  CHANGED_OWNER: 0x80,
  CHANGED_REGION: 0x100,
  CHANGED_TELEPORT: 0x200,
  CHANGED_REGION_START: 0x400,
  PRIM_POSITION: 6,
  PRIM_SIZE: 7,
  PRIM_ROTATION: 8,
  PRIM_NAME: 27,
  PRIM_DESC: 28,
  PRIM_COLOR: 18,
  PRIM_TEXT: 26,
  PRIM_GLOW: 25,
  PRIM_FULLBRIGHT: 20,
  PRIM_POS_LOCAL: 33,
  PRIM_ROT_LOCAL: 29,
  HTTP_METHOD: 0,
  HTTP_MIMETYPE: 1,
  HTTP_BODY_MAXLENGTH: 2,
  HTTP_VERIFY_CERT: 3,
  HTTP_CUSTOM_HEADER: 5,
  STRING_TRIM_HEAD: 1,
  STRING_TRIM_TAIL: 2,
  STRING_TRIM: 3,
  LIST_STAT_RANGE: 0,
  LIST_STAT_MIN: 1,
  LIST_STAT_MAX: 2,
  LIST_STAT_MEAN: 3,
  LIST_STAT_MEDIAN: 4,
  LIST_STAT_STD_DEV: 5,
  LIST_STAT_SUM: 6,
  LIST_STAT_SUM_SQUARES: 7,
  LIST_STAT_NUM_COUNT: 8,
  LIST_STAT_GEOMETRIC_MEAN: 9,
  JSON_INVALID: "\uFDD0",
  JSON_OBJECT: "\uFDD1",
  JSON_ARRAY: "\uFDD2",
  JSON_NUMBER: "\uFDD3",
  JSON_STRING: "\uFDD4",
  JSON_NULL: "\uFDD5",
  JSON_TRUE: "\uFDD6",
  JSON_FALSE: "\uFDD7",
  JSON_DELETE: "\uFDD8",
  JSON_APPEND: -1,
  PARCEL_DETAILS_NAME: 0,
  PARCEL_DETAILS_DESC: 1,
  PARCEL_DETAILS_OWNER: 2,
  PARCEL_DETAILS_AREA: 4,
  INVENTORY_ALL: -1,
  INVENTORY_TEXTURE: 0,
  INVENTORY_SOUND: 1,
  INVENTORY_LANDMARK: 3,
  INVENTORY_CLOTHING: 5,
  INVENTORY_OBJECT: 6,
  INVENTORY_NOTECARD: 7,
  INVENTORY_SCRIPT: 10,
  INVENTORY_ANIMATION: 20,
};

export function normalizeLslIndex(idx: number, len: number): number {
  if (idx < 0) return len + idx;
  return idx;
}
