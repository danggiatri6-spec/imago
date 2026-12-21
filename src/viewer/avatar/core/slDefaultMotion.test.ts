import { describe, expect, it } from "vitest";
import {
  chooseNextStandIndex,
  flightPhaseToDefaultMotion,
  resolveDefaultMotionPriority,
  resolveSlFlightPhase,
  resolveSlJointAnimationLayers,
} from "./slDefaultMotion";

describe("SL default avatar motion", () => {
  it("rotates through four stand slots without repeating the current slot", () => {
    expect(chooseNextStandIndex(0, () => 0)).toBe(1);
    expect(chooseNextStandIndex(3, () => 0.99)).toBe(2);
    expect(chooseNextStandIndex(2, () => 0.1)).not.toBe(2);
  });

  it("resolves animation priority per joint, allowing lower-priority layers on untouched joints", () => {
    const winners = resolveSlJointAnimationLayers([
      { id: "stand", priority: 1, sequence: 1, joints: ["pelvis", "head"], payload: "stand" },
      { id: "talk", priority: 2, sequence: 2, joints: ["head", "jaw"], payload: "talk" },
      { id: "sit", priority: 3, sequence: 3, joints: ["pelvis"], payload: "sit" },
    ]);
    expect(winners.get("pelvis")?.id).toBe("sit");
    expect(winners.get("head")?.id).toBe("talk");
    expect(winners.get("jaw")?.id).toBe("talk");
  });

  it("uses latest sequence only to break equal-priority ties", () => {
    const winners = resolveSlJointAnimationLayers([
      { id: "walk", priority: 2, sequence: 1, joints: ["leg"], payload: 1 },
      { id: "turn", priority: 2, sequence: 2, joints: ["leg"], payload: 2 },
    ]);
    expect(winners.get("leg")?.id).toBe("turn");
  });

  it("maps vertical flight phases to SL default states", () => {
    expect(resolveSlFlightPhase({
      airborne: true, verticalVelocity: 1, verticalDisplacement: 0.1,
      horizontalSpeed: 0, previousPhase: "grounded",
    })).toBe("takeoff");
    expect(resolveSlFlightPhase({\n      airborne: true, verticalVelocity: 0, verticalDisplacement: 3,\n      horizontalSpeed: 0, previousPhase: "ascending",\n    })).toBe("hover");\n    expect(flightPhaseToDefaultMotion("ascending")).toBe("hover-up");
    expect(flightPhaseToDefaultMotion("hover")).toBe("fly-slow");
    expect(flightPhaseToDefaultMotion("descending")).toBe("hover-down");
    expect(flightPhaseToDefaultMotion("landing")).toBe("soft-land");
    expect(flightPhaseToDefaultMotion("grounded")).toBeNull();
  });

  it("gives sitting precedence over stand and locomotion defaults", () => {
    expect(resolveDefaultMotionPriority("sit")).toBeGreaterThan(resolveDefaultMotionPriority("stand"));
    expect(resolveDefaultMotionPriority("sit")).toBeGreaterThan(resolveDefaultMotionPriority("walk"));
  });
});
