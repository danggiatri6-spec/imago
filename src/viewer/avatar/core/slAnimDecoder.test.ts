import { describe, expect, it } from "vitest";
import { decodeSlKeyframeAnimation } from "./slAnimDecoder";

function fixture(options: { version?: number; jointCount?: number; malformedCount?: number } = {}): Uint8Array {
  const bytes: number[] = [];
  const u16 = (n: number) => { bytes.push(n & 255, (n >>> 8) & 255); };
  const i32 = (n: number) => { u16(n & 65535); u16((n >>> 16) & 65535); };
  const f32 = (n: number) => {
    const buf = new ArrayBuffer(4); new DataView(buf).setFloat32(0, n, true);
    bytes.push(...new Uint8Array(buf));
  };
  const cstr = (s: string) => { bytes.push(...new TextEncoder().encode(s), 0); };
  u16(options.version ?? 1); u16(0); i32(2); f32(2.5); cstr("");
  f32(0); f32(2.5); i32(1); f32(0.1); f32(0.2); i32(0);
  i32(options.malformedCount ?? options.jointCount ?? 0);
  if ((options.jointCount ?? 0) > 0) {
    cstr("mPelvis"); i32(3); i32(1);
    u16(32768); u16(32768); u16(32768); u16(32768);
    i32(1); u16(32768); u16(32768); u16(32768); u16(32768);
  }
  i32(0); // no constraints
  return new Uint8Array(bytes);
}

describe("SL .anim decoder", () => {
  it("decodes header metadata and empty joint lists", () => {
    const decoded = decodeSlKeyframeAnimation(fixture());
    expect(decoded.version).toBe(1);
    expect(decoded.basePriority).toBe(2);
    expect(decoded.duration).toBeCloseTo(2.5);
    expect(decoded.loop).toBe(true);
    expect(decoded.joints).toEqual([]);
    expect(decoded.constraints).toEqual([]);
  });

  it("decodes quantized rotation and position tracks", () => {
    const decoded = decodeSlKeyframeAnimation(fixture({ jointCount: 1 }));
    expect(decoded.joints).toHaveLength(1);
    expect(decoded.joints[0].name).toBe("mPelvis");
    expect(decoded.joints[0].priority).toBe(3);
    expect(decoded.joints[0].rotations[0].rotation.w).toBeCloseTo(1);
    expect(decoded.joints[0].positions[0].position.x).toBeCloseTo(0, 3);
  });

  it("rejects unsupported versions and unreasonable joint counts", () => {
    expect(() => decodeSlKeyframeAnimation(fixture({ version: 2 }))).toThrow(/Unsupported/);
    expect(() => decodeSlKeyframeAnimation(fixture({ malformedCount: 257 }))).toThrow(/joint count/);
  });

  it("rejects truncated and unterminated inputs", () => {
    expect(() => decodeSlKeyframeAnimation(new Uint8Array([1, 0]))).toThrow(/Truncated/);
    const data = fixture();
    expect(() => decodeSlKeyframeAnimation(data.subarray(0, 9))).toThrow();
  });
});
