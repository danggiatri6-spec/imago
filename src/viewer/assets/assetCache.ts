import { DEFAULT_PERFORMANCE_BUDGET } from "../../types";

export interface AssetCacheStats {
  entries: number;
  totalBytes: number;
  maxBytes: number;
}

/**
 * Bounded LRU in-memory cache for fetched 3D binary payloads (GLB/GLTF).
 * Respects the configured payload byte budget and returns defensive copies
 * so callers can safely pass buffers to decoders or workers.
 */
export class AssetBufferCache {
  private readonly store = new Map<string, ArrayBuffer>();
  private totalBytes = 0;
  readonly maxBytes: number;

  constructor(maxBytes = DEFAULT_PERFORMANCE_BUDGET.maxPayloadMb * 1024 * 1024) {
    this.maxBytes = Math.max(0, maxBytes);
  }

  get(url: string): ArrayBuffer | null {
    const existing = this.store.get(url);
    if (!existing) return null;
    // Refresh LRU order
    this.store.delete(url);
    this.store.set(url, existing);
    return existing.slice(0);
  }

  set(url: string, buffer: ArrayBuffer): boolean {
    const size = buffer.byteLength;
    if (size === 0 || size > this.maxBytes) {
      return false;
    }

    if (this.store.has(url)) {
      const prev = this.store.get(url)!;
      this.totalBytes -= prev.byteLength;
      this.store.delete(url);
    }

    while (this.totalBytes + size > this.maxBytes && this.store.size > 0) {
      const oldestKey = this.store.keys().next().value as string | undefined;
      if (!oldestKey) break;
      const oldest = this.store.get(oldestKey)!;
      this.totalBytes -= oldest.byteLength;
      this.store.delete(oldestKey);
    }

    const copy = buffer.slice(0);
    this.store.set(url, copy);
    this.totalBytes += copy.byteLength;
    return true;
  }

  delete(url: string): boolean {
    const existing = this.store.get(url);
    if (!existing) return false;
    this.totalBytes -= existing.byteLength;
    return this.store.delete(url);
  }

  clear(): void {
    this.store.clear();
    this.totalBytes = 0;
  }

  getStats(): AssetCacheStats {
    return {
      entries: this.store.size,
      totalBytes: this.totalBytes,
      maxBytes: this.maxBytes,
    };
  }
}

export const worldAssetCache = new AssetBufferCache();
