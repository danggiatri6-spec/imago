/**
 * Toggleable 1.8m semi-transparent humanoid scale reference figure.
 * Built with clean minimalist geometry (no external asset download required) in monochrome high-contrast style.
 */

import * as THREE from "three";

export const SCALE_REFERENCE_HEIGHT_METERS = 1.8;

export class ScaleReference {
  private readonly scene: THREE.Scene;
  private readonly group: THREE.Group;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly ringMaterial: THREE.MeshBasicMaterial;
  private visible = false;

  constructor(scene: THREE.Scene, offset: [number, number, number] = [1.65, 0, 0]) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = "imago-scale-reference-180cm";
    this.group.position.set(offset[0], offset[1], offset[2]);

    this.material = new THREE.MeshStandardMaterial({
      color: 0xf4f4f5,
      roughness: 0.45,
      metalness: 0.08,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });

    this.ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });

    // Proportions sum precisely to Y = [0.00, 1.80] meters
    // Feet / legs: 0.00 -> 0.86m
    const legGeo = new THREE.CapsuleGeometry(0.068, 0.72, 6, 12);
    const leftLeg = new THREE.Mesh(legGeo, this.material);
    leftLeg.position.set(-0.1, 0.43, 0);
    const rightLeg = new THREE.Mesh(legGeo, this.material);
    rightLeg.position.set(0.1, 0.43, 0);

    // Torso: 0.84 -> 1.46m
    const torsoGeo = new THREE.CapsuleGeometry(0.155, 0.34, 8, 16);
    const torso = new THREE.Mesh(torsoGeo, this.material);
    torso.scale.set(1.05, 1.0, 0.68);
    torso.position.set(0, 1.15, 0);

    // Arms: 0.84 -> 1.42m
    const armGeo = new THREE.CapsuleGeometry(0.048, 0.48, 6, 10);
    const leftArm = new THREE.Mesh(armGeo, this.material);
    leftArm.position.set(-0.23, 1.13, 0);
    leftArm.rotation.z = 0.08;
    const rightArm = new THREE.Mesh(armGeo, this.material);
    rightArm.position.set(0.23, 1.13, 0);
    rightArm.rotation.z = -0.08;

    // Neck: 1.46 -> 1.56m
    const neckGeo = new THREE.CylinderGeometry(0.048, 0.055, 0.1, 12);
    const neck = new THREE.Mesh(neckGeo, this.material);
    neck.position.set(0, 1.51, 0);

    // Head: center at 1.68m, radius 0.12m -> top precisely at 1.80m
    const headGeo = new THREE.SphereGeometry(0.12, 16, 14);
    const head = new THREE.Mesh(headGeo, this.material);
    head.position.set(0, 1.68, 0);

    // Minimal monochrome base ring at Y = 0.005m
    const ringGeo = new THREE.RingGeometry(0.28, 0.31, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, this.ringMaterial);
    ring.position.y = 0.005;

    this.group.add(leftLeg, rightLeg, torso, leftArm, rightArm, neck, head, ring);
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setVisible(show: boolean): void {
    if (show === this.visible) return;
    this.visible = show;
    if (show) {
      this.scene.add(this.group);
    } else {
      this.scene.remove(this.group);
    }
  }

  public toggle(): boolean {
    this.setVisible(!this.visible);
    return this.visible;
  }

  public setPosition(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z);
  }

  public getObject(): THREE.Group {
    return this.group;
  }

  public dispose(): void {
    this.setVisible(false);
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
      }
    });
    this.material.dispose();
    this.ringMaterial.dispose();
  }
}
