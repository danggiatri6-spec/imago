import * as THREE from "three";

/** Viewer-space HUD attachment points (not avatar skeleton bones). */
export type SlHudSlotId =
  | "center2"
  | "topRight"
  | "top"
  | "topLeft"
  | "center"
  | "bottomLeft"
  | "bottom"
  | "bottomRight"
  | "center1";

export interface SlHudSlotDefinition {
  id: SlHudSlotId;
  /** Normalized camera-space anchor; +Y is up. */
  x: number;
  y: number;
}

export const SL_HUD_SLOTS: readonly SlHudSlotDefinition[] = [
  { id: "center2", x: 0, y: 0 },
  { id: "topRight", x: 0.86, y: 0.86 },
  { id: "top", x: 0, y: 0.9 },
  { id: "topLeft", x: -0.86, y: 0.86 },
  { id: "center", x: 0, y: 0 },
  { id: "bottomLeft", x: -0.86, y: -0.86 },
  { id: "bottom", x: 0, y: -0.9 },
  { id: "bottomRight", x: 0.86, y: -0.86 },
  { id: "center1", x: 0, y: 0 },
] as const;

export interface SlHudAttachOptions {
  id: string;
  slot: SlHudSlotId;
  object: THREE.Object3D;
  /** Fraction of the camera's visible height used as the object's height. */
  size?: number;
  /** Camera-space depth in meters. */
  distance?: number;
}

export interface SlHudRecord {
  id: string;
  slot: SlHudSlotId;
  object: THREE.Object3D;
  size: number;
  distance: number;
}

/**
 * Screen-space SL HUD attachment manager. HUDs are parented to the active
 * viewer camera, never to avatar bones. The manager intentionally does not
 * dispose inventory-owned geometry or materials when an item is detached.
 */
export class SlHudAttachmentManager {
  private readonly camera: THREE.Camera;
  private readonly records = new Map<string, SlHudRecord>();
  private shown = true;

  constructor(camera: THREE.Camera) {
    this.camera = camera;
  }

  attach(options: SlHudAttachOptions): boolean {
    const id = options.id.trim();
    if (!id || !options.object || options.object === this.camera) return false;
    const size = options.size ?? 0.22;
    const distance = options.distance ?? 1;
    if (!Number.isFinite(size) || size <= 0 || !Number.isFinite(distance) || distance <= 0) return false;

    this.detach(id);
    options.object.removeFromParent();
    this.camera.add(options.object);
    options.object.userData.slHudAttachment = { id, slot: options.slot };
    options.object.visible = this.shown;
    options.object.renderOrder = Math.max(options.object.renderOrder, 1000);
    this.records.set(id, { id, slot: options.slot, object: options.object, size, distance });
    this.updateLayout();
    return true;
  }

  detach(id: string): boolean {
    const record = this.records.get(id);
    if (!record) return false;
    record.object.removeFromParent();
    delete record.object.userData.slHudAttachment;
    this.records.delete(id);
    return true;
  }

  detachSlot(slot: SlHudSlotId): number {
    const ids = [...this.records.values()].filter((item) => item.slot === slot).map((item) => item.id);
    ids.forEach((id) => this.detach(id));
    return ids.length;
  }

  detachAll(): number {
    const ids = [...this.records.keys()];
    ids.forEach((id) => this.detach(id));
    return ids.length;
  }

  setVisible(visible: boolean): void {
    this.shown = visible;
    for (const record of this.records.values()) record.object.visible = visible;
  }

  toggleVisible(): boolean {
    this.setVisible(!this.shown);
    return this.shown;
  }

  isVisible(): boolean {
    return this.shown;
  }

  getItems(slot?: SlHudSlotId): readonly SlHudRecord[] {
    return [...this.records.values()].filter((item) => !slot || item.slot === slot);
  }

  /** Call after camera FOV/aspect or viewport dimensions change. */
  updateLayout(): void {
    const perspective = this.camera as THREE.PerspectiveCamera;
    const orthographic = this.camera as THREE.OrthographicCamera;
    const isPerspective = perspective.isPerspectiveCamera === true;
    const isOrthographic = orthographic.isOrthographicCamera === true;

    for (const record of this.records.values()) {
      const anchor = SL_HUD_SLOTS.find((slot) => slot.id === record.slot);
      if (!anchor) continue;

      const distance = record.distance;
      let halfHeight: number;
      let halfWidth: number;
      if (isPerspective) {
        halfHeight = distance * Math.tan(THREE.MathUtils.degToRad(perspective.fov) / 2);
        halfWidth = halfHeight * Math.max(0.01, perspective.aspect);
      } else if (isOrthographic) {
        halfHeight = (orthographic.top - orthographic.bottom) / 2;
        halfWidth = (orthographic.right - orthographic.left) / 2;
      } else {
        // Generic cameras use a conservative camera-local unit layout.
        halfHeight = 0.5;
        halfWidth = 0.5;
      }

      record.object.position.set(anchor.x * halfWidth, anchor.y * halfHeight, -distance);
      const height = halfHeight * record.size;
      record.object.scale.setScalar(height);
      record.object.visible = this.shown;
    }
    this.camera.updateMatrixWorld(true);
  }
}
