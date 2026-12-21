/**
 * Defensive parser for Second Life/OpenSim v1.0 keyframe animation bytes.
 * It does not fetch or bundle animation assets.
 */
export interface SlAnimVector3 { x: number; y: number; z: number }
export interface SlAnimQuaternion { x: number; y: number; z: number; w: number }
export interface SlAnimRotationKey { time: number; rotation: SlAnimQuaternion }
export interface SlAnimPositionKey { time: number; position: SlAnimVector3 }
export interface SlAnimJointTrack { name: string; priority: number; rotations: SlAnimRotationKey[]; positions: SlAnimPositionKey[] }
export interface SlAnimConstraint {
  chainLength: number; constraintType: number; sourceVolume: string; sourceOffset: SlAnimVector3;
  targetVolume: string; targetOffset: SlAnimVector3; targetDirection: SlAnimVector3;
  easeInStart: number; easeInStop: number; easeOutStart: number; easeOutStop: number;
}
export interface SlKeyframeAnimation {
  version: number; subVersion: number; basePriority: number; duration: number; emoteName: string;
  loopInPoint: number; loopOutPoint: number; loop: boolean; easeInDuration: number;
  easeOutDuration: number; handPose: number; joints: SlAnimJointTrack[]; constraints: SlAnimConstraint[];
}

const MAX_JOINTS = 256;
const MAX_KEYS_PER_JOINT = 65_536;
const MAX_CONSTRAINTS = 64;
const MAX_DURATION_SECONDS = 600;
const MAX_POSITION_EXTENT = 5;

class AnimReader {
  private readonly view: DataView;
  offset = 0;
  constructor(bytes: ArrayBuffer | Uint8Array) {
    this.view = bytes instanceof Uint8Array
      ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : new DataView(bytes);
  }
  get remaining(): number { return this.view.byteLength - this.offset; }
  require(size: number, label: string): void {
    if (!Number.isInteger(size) || size < 0 || this.remaining < size) {
      throw new Error("Truncated .anim asset while reading " + label);
    }
  }
  u8(label: string): number { this.require(1, label); return this.view.getUint8(this.offset++); }
  u16(label: string): number {
    this.require(2, label); const value = this.view.getUint16(this.offset, true); this.offset += 2; return value;
  }
  i32(label: string): number {
    this.require(4, label); const value = this.view.getInt32(this.offset, true); this.offset += 4; return value;
  }
  f32(label: string): number {
    this.require(4, label); const value = this.view.getFloat32(this.offset, true); this.offset += 4; return value;
  }
  cstring(label: string): string {
    const start = this.offset;
    while (this.offset < this.view.byteLength && this.view.getUint8(this.offset) !== 0) this.offset++;
    if (this.offset >= this.view.byteLength) throw new Error("Unterminated .anim string: " + label);
    const bytes = new Uint8Array(this.view.buffer, this.view.byteOffset + start, this.offset - start);
    this.offset++;
    return new TextDecoder().decode(bytes);
  }
  fixedString(length: number, label: string): string {
    this.require(length, label);
    const bytes = new Uint8Array(this.view.buffer, this.view.byteOffset + this.offset, length);
    this.offset += length;
    const nul = bytes.indexOf(0);
    return new TextDecoder().decode(nul < 0 ? bytes : bytes.subarray(0, nul));
  }
  vector(label: string): SlAnimVector3 {
    return { x: this.f32(label), y: this.f32(label), z: this.f32(label) };
  }
}
function finiteOr(value: number, fallback: number): number { return Number.isFinite(value) ? value : fallback; }
function quantized(raw: number, min: number, max: number): number {
  const delta = max - min;
  const value = (raw / 65535) * delta + min;
  return Math.abs(value) < delta / 65535 ? 0 : value;
}
function readCount(reader: AnimReader, max: number, label: string): number {
  const count = reader.i32(label);
  if (count < 0 || count > max) throw new Error("Invalid .anim " + label + ": " + count);
  return count;
}

/** Decode a bounded v1.0 .anim byte stream into normalized keyframe tracks. */
export function decodeSlKeyframeAnimation(input: ArrayBuffer | Uint8Array): SlKeyframeAnimation {
  const reader = new AnimReader(input);
  if (reader.remaining < 36) throw new Error("Truncated .anim header (" + reader.remaining + " bytes)");
  const version = reader.u16("version");
  const subVersion = reader.u16("sub-version");
  if (version !== 1 || (subVersion !== 0 && subVersion !== 1)) {
    throw new Error("Unsupported .anim version " + version + "." + subVersion);
  }
  const basePriority = reader.i32("base priority");
  const rawDuration = reader.f32("duration");
  const duration = Number.isFinite(rawDuration) && rawDuration >= 0 ? Math.min(rawDuration, MAX_DURATION_SECONDS) : 0;
  const emoteName = reader.cstring("emote name");
  const loopInPoint = finiteOr(reader.f32("loop-in"), 0);
  const loopOutPoint = finiteOr(reader.f32("loop-out"), duration);
  const loop = reader.i32("loop flag") !== 0;
  const easeInDuration = Math.max(0, finiteOr(reader.f32("ease-in"), 0));
  const easeOutDuration = Math.max(0, finiteOr(reader.f32("ease-out"), 0));
  const handPose = reader.i32("hand pose");
  const jointCount = readCount(reader, MAX_JOINTS, "joint count");
  const joints: SlAnimJointTrack[] = [];

  for (let jointIndex = 0; jointIndex < jointCount; jointIndex++) {
    const name = reader.cstring("joint name");
    const priority = reader.i32("joint priority");
    const rotationCount = readCount(reader, MAX_KEYS_PER_JOINT, "rotation key count");
    const rotations: SlAnimRotationKey[] = [];
    for (let keyIndex = 0; keyIndex < rotationCount; keyIndex++) {
      const time = quantized(reader.u16("rotation time"), 0, duration);
      const x = quantized(reader.u16("rotation x"), -1, 1);
      const y = quantized(reader.u16("rotation y"), -1, 1);
      const z = quantized(reader.u16("rotation z"), -1, 1);
      const w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
      const length = Math.hypot(x, y, z, w);
      rotations.push({ time, rotation: length > 1e-6
        ? { x: x / length, y: y / length, z: z / length, w: w / length }
        : { x: 0, y: 0, z: 0, w: 1 } });
    }
    const positionCount = readCount(reader, MAX_KEYS_PER_JOINT, "position key count");
    const positions: SlAnimPositionKey[] = [];
    for (let keyIndex = 0; keyIndex < positionCount; keyIndex++) {
      const time = quantized(reader.u16("position time"), 0, duration);
      positions.push({ time, position: {
        x: quantized(reader.u16("position x"), -MAX_POSITION_EXTENT, MAX_POSITION_EXTENT),
        y: quantized(reader.u16("position y"), -MAX_POSITION_EXTENT, MAX_POSITION_EXTENT),
        z: quantized(reader.u16("position z"), -MAX_POSITION_EXTENT, MAX_POSITION_EXTENT),
      } });
    }
    joints.push({ name, priority, rotations, positions });
  }

  const constraints: SlAnimConstraint[] = [];
  if (reader.remaining >= 4) {
    const count = readCount(reader, MAX_CONSTRAINTS, "constraint count");
    for (let index = 0; index < count; index++) {
      const chainLength = reader.u8("constraint chain length");
      const constraintType = reader.u8("constraint type");
      const sourceVolume = reader.fixedString(16, "constraint source volume");
      const sourceOffset = reader.vector("constraint source offset");
      const targetVolume = reader.fixedString(16, "constraint target volume");
      const targetOffset = reader.vector("constraint target offset");
      const targetDirection = reader.vector("constraint target direction");
      constraints.push({
        chainLength, constraintType, sourceVolume, sourceOffset, targetVolume, targetOffset, targetDirection,
        easeInStart: reader.f32("constraint ease-in start"),
        easeInStop: reader.f32("constraint ease-in stop"),
        easeOutStart: reader.f32("constraint ease-out start"),
        easeOutStop: reader.f32("constraint ease-out stop"),
      });
    }
  }
  return {
    version, subVersion, basePriority, duration, emoteName, loopInPoint, loopOutPoint, loop,
    easeInDuration, easeOutDuration, handPose, joints, constraints,
  };
}
