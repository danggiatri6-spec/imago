import type { ScenePrimitiveSpec, SceneVector3, WorldBounds } from "../../types";
import {
  DEFAULT_WORLD_BOUNDS,
  type DynamicCollider,
  computeWaterMovementModifier,
  resolvePlayerMovement,
  resolveTerrainStep,
} from "./bounds";

/**
 * Rapier-compatible Rigid-Body, Gravity & Heightfield Terrain Physics Adapter.
 * Isolates simulation behind a fixed-timestep (60 Hz) interface so native
 * `@dimforge/rapier3d-compat` WASM can be bound at runtime while keeping a
 * deterministic zero-WASM fallback for offline/sandbox/CI execution.
 */

export interface RigidBodyKinematicState {
  position: SceneVector3;
  velocity: SceneVector3;
  grounded: boolean;
  waterState: "dry" | "wading" | "swimming";
  backend: "rapier-wasm" | "rapier-compatible-solver";
}

export interface PhysicsStepInput {
  desiredMoveXZ: { x: number; z: number };
  jumpRequested?: boolean;
  dtSeconds: number;
  primitives: ScenePrimitiveSpec[];
  bounds?: WorldBounds;
  dynamicColliders?: readonly DynamicCollider[];
  sampleGroundHeight?: (x: number, z: number) => number;
  waterLevelY?: number;
}

export const GRAVITY_MPS2 = -9.81;
export const JUMP_VELOCITY_MPS = 5.4;
export const FIXED_TIMESTEP_SEC = 1 / 60;

export interface IPhysicsWorld {
  readonly backend: "rapier-wasm" | "rapier-compatible-solver";
  getState(): RigidBodyKinematicState;
  teleport(x: number, y: number, z: number): void;
  step(input: PhysicsStepInput): RigidBodyKinematicState;
}

export class RapierPhysicsAdapter implements IPhysicsWorld {
  readonly backend: "rapier-wasm" | "rapier-compatible-solver" = "rapier-compatible-solver";
  private pos: SceneVector3;
  private vel: SceneVector3 = { x: 0, y: 0, z: 0 };
  private grounded = true;
  private waterState: "dry" | "wading" | "swimming" = "dry";
  private accumulator = 0;

  constructor(spawn: SceneVector3 = { x: 0, y: 0, z: 0 }) {
    this.pos = { ...spawn };
  }

  getState(): RigidBodyKinematicState {
    return {
      position: { ...this.pos },
      velocity: { ...this.vel },
      grounded: this.grounded,
      waterState: this.waterState,
      backend: this.backend,
    };
  }

  teleport(x: number, y: number, z: number): void {
    this.pos = { x, y, z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.grounded = true;
  }

  private stepFixed(dt: number, input: PhysicsStepInput): void {
    const bounds = input.bounds ?? DEFAULT_WORLD_BOUNDS;
    const sampleGround = input.sampleGroundHeight ?? (() => 0);
    const waterLevelY = input.waterLevelY ?? -10;

    const currentGroundY = sampleGround(this.pos.x, this.pos.z);
    const waterMod = computeWaterMovementModifier(currentGroundY, waterLevelY);
    this.waterState = waterMod.state;

    // 1. Horizontal rigid-body displacement with OBB/Cylinder/AABB collision + slope check
    const proposedX = this.pos.x + input.desiredMoveXZ.x * waterMod.speedMultiplier * dt;
    const proposedZ = this.pos.z + input.desiredMoveXZ.z * waterMod.speedMultiplier * dt;

    const resolvedXZ = resolvePlayerMovement(
      this.pos,
      { x: proposedX, y: this.pos.y, z: proposedZ },
      input.primitives,
      bounds,
      input.dynamicColliders ?? [],
    );

    const stepRes = resolveTerrainStep(this.pos, resolvedXZ, sampleGround);
    this.vel.x = (stepRes.x - this.pos.x) / Math.max(1e-4, dt);
    this.vel.z = (stepRes.z - this.pos.z) / Math.max(1e-4, dt);
    this.pos.x = stepRes.x;
    this.pos.z = stepRes.z;

    // 2. Vertical gravity, jumping, terrain contact & water buoyancy
    if (input.jumpRequested && (this.grounded || waterMod.state === "swimming")) {
      this.vel.y = waterMod.state === "swimming" ? JUMP_VELOCITY_MPS * 0.65 : JUMP_VELOCITY_MPS;
      this.grounded = false;
    }

    const gravityScale = waterMod.state === "swimming" ? 0.22 : 1.0;
    this.vel.y += GRAVITY_MPS2 * gravityScale * dt;
    this.pos.y += this.vel.y * dt;

    const floorY =
      waterMod.floatingY !== null ? waterMod.floatingY : Math.max(-0.55, stepRes.y);

    if (this.pos.y <= floorY) {
      this.pos.y = floorY;
      this.vel.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
  }

  step(input: PhysicsStepInput): RigidBodyKinematicState {
    const clampedDt = Math.min(0.1, Math.max(0, input.dtSeconds));
    this.accumulator += clampedDt;

    let substeps = 0;
    while (this.accumulator >= FIXED_TIMESTEP_SEC && substeps < 6) {
      this.stepFixed(FIXED_TIMESTEP_SEC, {
        ...input,
        jumpRequested: substeps === 0 ? input.jumpRequested : false,
      });
      this.accumulator -= FIXED_TIMESTEP_SEC;
      substeps += 1;
    }

    if (substeps === 0 && clampedDt > 0) {
      this.stepFixed(clampedDt, input);
      this.accumulator = 0;
    }

    return this.getState();
  }
}
