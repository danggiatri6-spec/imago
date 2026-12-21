import * as THREE from "three";
import type { AttachmentSlotId } from "./core/avatarDriver";

/**
 * SL attachment points are parented to the corresponding Bento skeleton
 * nodes. The names below are the canonical names used by avatar_skeleton.xml.
 * Missing bones are not fabricated here: the caller must provide the indexed
 * SL Bento skeleton produced by slSkeleton.indexSlBentoBones().
 */
export const SL_ATTACHMENT_BONE_BY_SLOT: Readonly<Record<AttachmentSlotId, string>> = {
  head: "mHead",
  spine: "mChest",
  pelvis: "mPelvis",
  leftHand: "mWristLeft",
  rightHand: "mWristRight",
  leftFoot: "mAnkleLeft",
  rightFoot: "mAnkleRight",
};

export type SlAttachmentMode = "wear" | "add";

export interface SlAttachmentOptions {
  id: string;
  slot: AttachmentSlotId;
  object: THREE.Object3D;
  mode?: SlAttachmentMode;
  offset?: THREE.Vector3;
  rotation?: THREE.Euler;
}

export interface SlAttachmentRecord {
  id: string;
  slot: AttachmentSlotId;
  object: THREE.Object3D;
  boneName: string;
}

/**
 * Runtime attachment manager for SL Bento avatars.
 *
 * Wear replaces the current item(s) at the selected attachment point.
 * Add preserves existing items and layers another item at that same point.
 * Detaching never disposes geometry/materials; asset ownership remains with
 * the inventory/asset loader.
 */
export class SlAttachmentManager {
  private readonly bones: Readonly<Record<string, THREE.Object3D>>;
  private readonly records = new Map<string, SlAttachmentRecord>();

  constructor(bones: Readonly<Record<string, THREE.Object3D>>) {
    this.bones = bones;
  }

  attach(options: SlAttachmentOptions): boolean {
    const id = options.id.trim();
    if (!id) return false;

    const boneName = SL_ATTACHMENT_BONE_BY_SLOT[options.slot];
    const bone = this.bones[boneName];
    if (!bone || !options.object || options.object === bone) return false;

    // An inventory item ID is unique across all slots.
    this.detach(id);

    if ((options.mode ?? "wear") === "wear") {
      this.detachSlot(options.slot);
    }

    bone.add(options.object);
    options.object.position.copy(options.offset ?? new THREE.Vector3());
    options.object.rotation.copy(options.rotation ?? new THREE.Euler());
    options.object.updateMatrix();
    options.object.userData.slAttachment = { id, slot: options.slot, boneName };

    this.records.set(id, {
      id,
      slot: options.slot,
      object: options.object,
      boneName,
    });
    return true;
  }

  detach(id: string): boolean {
    const record = this.records.get(id);
    if (!record) return false;
    record.object.removeFromParent();
    delete record.object.userData.slAttachment;
    this.records.delete(id);
    return true;
  }

  detachSlot(slot: AttachmentSlotId): number {
    const ids = [...this.records.values()]
      .filter((record) => record.slot === slot)
      .map((record) => record.id);
    ids.forEach((id) => this.detach(id));
    return ids.length;
  }

  detachAll(): number {
    const ids = [...this.records.keys()];
    ids.forEach((id) => this.detach(id));
    return ids.length;
  }

  getItems(slot?: AttachmentSlotId): readonly SlAttachmentRecord[] {
    return [...this.records.values()].filter((record) => !slot || record.slot === slot);
  }

  getItem(id: string): SlAttachmentRecord | undefined {
    return this.records.get(id);
  }
}
