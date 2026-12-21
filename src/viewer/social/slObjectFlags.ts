/** OpenSim-specific permission bit. Export is intentionally not mapped to SL next-owner flags. */
export const OPENSIM_PERM_EXPORT = 1 << 16;

export function setOpenSimExportPermission(mask: number | undefined, enabled: boolean): number {
  const current = Number.isFinite(mask) ? (mask ?? 0) >>> 0 : 0;
  return enabled ? (current | OPENSIM_PERM_EXPORT) >>> 0 : (current & ~OPENSIM_PERM_EXPORT) >>> 0;
}

export function hasOpenSimExportPermission(mask: number | undefined): boolean {
  return (((Number.isFinite(mask) ? mask ?? 0 : 0) >>> 0) & OPENSIM_PERM_EXPORT) !== 0;
}
