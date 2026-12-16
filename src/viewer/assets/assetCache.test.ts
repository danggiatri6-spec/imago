import { describe, expect, it } from "vitest";
import { AssetBufferCache } from "./assetCache";

function makeBuffer(bytes: number, fill = 1): ArrayBuffer {
  const arr = new Uint8Array(bytes);
  arr.fill(fill);
  return arr.buffer;
}

describe("AssetBufferCache", () => {
  it("stores and retrieves defensive copies of buffers", () => {
    const cache = new AssetBufferCache(1024);
    const input = makeBuffer(128, 7);
    expect(cache.set("https://cdn.world.local/a.glb", input)).toBe(true);

    const out = cache.get("https://cdn.world.local/a.glb");
    expect(out).not.toBeNull();
    expect(out?.byteLength).toBe(128);
    expect(out).not.toBe(input);
    expect(cache.getStats()).toEqual({ entries: 1, totalBytes: 128, maxBytes: 1024 });
  });

  it("evicts least-recently-used entries when budget is exceeded", () => {
    const cache = new AssetBufferCache(200);
    cache.set("a.glb", makeBuffer(100));
    cache.set("b.glb", makeBuffer(100));

    // Touch a.glb so b.glb becomes least recently used
    expect(cache.get("a.glb")).not.toBeNull();

    cache.set("c.glb", makeBuffer(100));
    expect(cache.get("b.glb")).toBeNull();
    expect(cache.get("a.glb")).not.toBeNull();
    expect(cache.get("c.glb")).not.toBeNull();
    expect(cache.getStats().totalBytes).toBe(200);
  });

  it("skips caching payloads larger than the configured budget", () => {
    const cache = new AssetBufferCache(100);
    expect(cache.set("huge.glb", makeBuffer(250))).toBe(false);
    expect(cache.get("huge.glb")).toBeNull();
    expect(cache.getStats().entries).toBe(0);
  });
});
