import type { VRM } from "@pixiv/three-vrm";
import { DEFAULT_PERFORMANCE_BUDGET, type VrmMetaSummary } from "../../types";

export interface VrmFileValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates a user-selected or uploaded VRM avatar file before loading.
 */
export function validateVrmFile(
  filename: string,
  sizeBytes: number,
  maxPayloadMb = DEFAULT_PERFORMANCE_BUDGET.maxPayloadMb,
): VrmFileValidationResult {
  const trimmed = filename.trim().toLowerCase();
  if (!trimmed.endsWith(".vrm")) {
    return { valid: false, error: "Only .vrm avatar files are supported." };
  }
  const maxBytes = maxPayloadMb * 1024 * 1024;
  if (sizeBytes <= 0 || sizeBytes > maxBytes) {
    return {
      valid: false,
      error: `VRM file size must be between 1 byte and ${maxPayloadMb} MB.`,
    };
  }
  return { valid: true };
}

/**
 * Validates a user-selected VRMA (.vrma) external animation clip before loading.
 */
export function validateVrmaFile(
  filename: string,
  sizeBytes: number,
  maxPayloadMb = 10,
): VrmFileValidationResult {
  const trimmed = filename.trim().toLowerCase();
  if (!trimmed.endsWith(".vrma")) {
    return { valid: false, error: "Only .vrma animation files are supported." };
  }
  const maxBytes = maxPayloadMb * 1024 * 1024;
  if (sizeBytes <= 0 || sizeBytes > maxBytes) {
    return {
      valid: false,
      error: `VRMA file size must be between 1 byte and ${maxPayloadMb} MB.`,
    };
  }
  return { valid: true };
}

/**
 * Extracts normalized metadata from both VRM 0.x and VRM 1.0 models.
 */
export function extractVrmMeta(vrm: VRM): VrmMetaSummary {
  const meta = vrm.meta;
  if (!meta) {
    return { title: "VRM Avatar", authors: [], version: "unknown" };
  }

  if (meta.metaVersion === "1") {
    return {
      title: meta.name || "VRM 1.0 Avatar",
      authors: Array.isArray(meta.authors) ? meta.authors.filter(Boolean) : [],
      version: "1.0",
      license: meta.licenseUrl || undefined,
    };
  }

  if (meta.metaVersion === "0") {
    return {
      title: meta.title || "VRM 0.x Avatar",
      authors: meta.author ? [meta.author] : [],
      version: "0.x",
      license: meta.licenseName || undefined,
    };
  }

  return { title: "VRM Avatar", authors: [], version: "unknown" };
}
