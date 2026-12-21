/**
 * Optional advanced exhibit interaction runner (silent by default).
 * - Attempts to load sibling `scene.json`; on 404 or invalid JSON, exits silently for pure static display.
 * - When `scene.json` exists, binds THREE.Raycaster click interactions:
 *   1. Door rotation toggle (hinge Y-axis open/close)
 *   2. Light toggle (point light + emissive material intensity)
 *   3. Multi-texture / season HUD switcher
 */

import * as THREE from "three";

export interface DoorInteractionRule {
  type: "door";
  targetName: string;
  openAngleDeg?: number;
  axis?: "x" | "y" | "z";
}

export interface LightInteractionRule {
  type: "light";
  targetName: string;
  color?: string;
  intensity?: number;
  defaultOn?: boolean;
}

export interface TextureVariantOption {
  id: string;
  label: string;
  textureUrl?: string;
  tintColor?: string;
}

export interface TextureHudRule {
  type: "texture-hud";
  targetName?: string;
  title?: string;
  variants: TextureVariantOption[];
}

export type SceneInteractionRule = DoorInteractionRule | LightInteractionRule | TextureHudRule;

export interface ExhibitSceneConfig {
  version?: number;
  interactions?: SceneInteractionRule[];
}

export interface HudVariantGroup {
  title: string;
  targetName?: string;
  activeId: string;
  variants: TextureVariantOption[];
}

interface DoorState {
  object: THREE.Object3D;
  axis: "x" | "y" | "z";
  closedAngle: number;
  openAngle: number;
  isOpen: boolean;
}

interface LightState {
  object: THREE.Object3D;
  pointLight: THREE.PointLight;
  maxIntensity: number;
  isOn: boolean;
}

export class InteractionRunner {
  private readonly rootObject: THREE.Object3D;
  private readonly camera: THREE.Camera;
  private readonly domElement: HTMLElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly doors = new Map<THREE.Object3D, DoorState>();
  private readonly lights = new Map<THREE.Object3D, LightState>();
  private readonly textureLoader = new THREE.TextureLoader();
  private hudGroups: HudVariantGroup[] = [];
  private active = false;
  private onHudChange?: (groups: HudVariantGroup[]) => void;

  constructor(
    rootObject: THREE.Object3D,
    camera: THREE.Camera,
    domElement: HTMLElement,
    onHudChange?: (groups: HudVariantGroup[]) => void,
  ) {
    this.rootObject = rootObject;
    this.camera = camera;
    this.domElement = domElement;
    this.onHudChange = onHudChange;
  }

  /**
   * Fetch sibling `scene.json` silently. Returns false on 404 or error without throwing.
   */
  public async loadFromUrl(sceneJsonUrl: string): Promise<boolean> {
    try {
      const resp = await fetch(sceneJsonUrl, { method: "GET" });
      if (!resp.ok) return false;
      const config = (await resp.json()) as ExhibitSceneConfig;
      return this.applyConfig(config);
    } catch {
      return false;
    }
  }

  public applyConfig(config: ExhibitSceneConfig | null | undefined): boolean {
    if (!config || !Array.isArray(config.interactions) || config.interactions.length === 0) {
      return false;
    }

    const nextHudGroups: HudVariantGroup[] = [];

    for (const rule of config.interactions) {
      if (rule.type === "door") {
        const target = this.findTargetByName(rule.targetName);
        if (!target) continue;
        const axis = rule.axis ?? "y";
        const closedAngle = target.rotation[axis];
        const openAngle = closedAngle + THREE.MathUtils.degToRad(rule.openAngleDeg ?? 90);
        this.doors.set(target, { object: target, axis, closedAngle, openAngle, isOpen: false });
      } else if (rule.type === "light") {
        const target = this.findTargetByName(rule.targetName);
        if (!target) continue;
        const maxIntensity = rule.intensity ?? 2.4;
        const isOn = rule.defaultOn ?? true;
        const pointLight = new THREE.PointLight(rule.color ?? "#fff4d6", isOn ? maxIntensity : 0, 12);
        target.add(pointLight);
        this.lights.set(target, { object: target, pointLight, maxIntensity, isOn });
        this.applyLightVisual(target, isOn);
      } else if (rule.type === "texture-hud" && rule.variants.length > 0) {
        nextHudGroups.push({
          title: rule.title || "Season / Texture",
          targetName: rule.targetName,
          activeId: rule.variants[0]!.id,
          variants: rule.variants,
        });
      }
    }

    this.hudGroups = nextHudGroups;
    this.onHudChange?.(this.hudGroups);

    if (this.doors.size > 0 || this.lights.size > 0) {
      this.domElement.addEventListener("click", this.handleClick);
      this.active = true;
    }

    return this.doors.size > 0 || this.lights.size > 0 || this.hudGroups.length > 0;
  }

  public getHudGroups(): HudVariantGroup[] {
    return this.hudGroups;
  }

  public selectHudVariant(groupIndex: number, variantId: string): void {
    const group = this.hudGroups[groupIndex];
    if (!group) return;
    const variant = group.variants.find((v) => v.id === variantId);
    if (!variant) return;

    group.activeId = variant.id;
    const target = group.targetName ? this.findTargetByName(group.targetName) : this.rootObject;
    if (target) {
      target.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          if (variant.tintColor && std.color) {
            std.color.set(variant.tintColor);
          }
          if (variant.textureUrl) {
            this.textureLoader.load(variant.textureUrl, (tex) => {
              tex.colorSpace = THREE.SRGBColorSpace;
              std.map = tex;
              std.needsUpdate = true;
            });
          }
          std.needsUpdate = true;
        }
      });
    }

    this.hudGroups = this.hudGroups.map((g, idx) => (idx === groupIndex ? { ...g, activeId: variant.id } : g));
    this.onHudChange?.(this.hudGroups);
  }

  public update(deltaSeconds: number): void {
    const lerpAlpha = Math.min(1, deltaSeconds * 8);
    for (const door of this.doors.values()) {
      const targetAngle = door.isOpen ? door.openAngle : door.closedAngle;
      door.object.rotation[door.axis] = THREE.MathUtils.lerp(door.object.rotation[door.axis], targetAngle, lerpAlpha);
    }
  }

  private findTargetByName(name: string): THREE.Object3D | null {
    const needle = name.toLowerCase();
    let found: THREE.Object3D | null = null;
    this.rootObject.traverse((obj) => {
      if (found) return;
      if (obj.name && obj.name.toLowerCase().includes(needle)) {
        found = obj;
      }
    });
    return found;
  }

  private applyLightVisual(target: THREE.Object3D, isOn: boolean): void {
    target.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if ("emissiveIntensity" in std) {
          std.emissiveIntensity = isOn ? 1.4 : 0.05;
          std.needsUpdate = true;
        }
      }
    });
  }

  private handleClick = (event: MouseEvent): void => {
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.rootObject, true);
    if (hits.length === 0) return;

    let cursor: THREE.Object3D | null = hits[0]!.object;
    while (cursor) {
      const door = this.doors.get(cursor);
      if (door) {
        door.isOpen = !door.isOpen;
        return;
      }
      const light = this.lights.get(cursor);
      if (light) {
        light.isOn = !light.isOn;
        light.pointLight.intensity = light.isOn ? light.maxIntensity : 0;
        this.applyLightVisual(light.object, light.isOn);
        return;
      }
      cursor = cursor.parent;
    }
  };

  public dispose(): void {
    if (this.active) {
      this.domElement.removeEventListener("click", this.handleClick);
      this.active = false;
    }
    for (const light of this.lights.values()) {
      light.object.remove(light.pointLight);
      light.pointLight.dispose();
    }
    this.doors.clear();
    this.lights.clear();
  }
}
