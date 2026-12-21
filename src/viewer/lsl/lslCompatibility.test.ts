import { describe, expect, it } from "vitest";
import { LslHostManager } from "./lslRuntime";

function createCompatHost() {
  const said: Array<{ channel: number; name: string; msg: string; mode: string }> = [];
  const dialogs: Array<{ channel: number; msg: string; buttons: string[] }> = [];
  const objState = {
    id: "obj-compat-1",
    name: "SL Door / Greeter",
    desc: "",
    ownerId: "owner-uuid",
    ownerName: "Owner",
    pos: [128, 128, 25] as [number, number, number],
    rot: [0, 0, 0, 1] as [number, number, number, number],
    scale: [1, 1, 1] as [number, number, number],
    color: "#ffffff",
    alpha: 1,
    hoverText: "",
    linkNumber: 1,
    primCount: 1,
  };

  const host = new LslHostManager({
    getObjectInfo: () => objState,
    updateObject: (_id, patch) => Object.assign(objState, patch),
    onSay: (channel, name, _id, msg, mode) => {
      said.push({ channel, name, msg, mode });
    },
    onDialog: (p) => {
      dialogs.push({ channel: p.channel, msg: p.message, buttons: p.buttons });
    },
    getAvatarInfo: (id) =>
      id === "visitor-uuid" ? { name: "Visitor", pos: [128, 129, 25] } : null,
  });

  return { host, said, dialogs, objState };
}

describe("Second Life Wiki Free LSL Scripts Compatibility", () => {
  it("runs SL Wiki Dialog Menu script (llListen + llDialog + llListenRemove + llSetTimerEvent)", async () => {
    const { host, said, dialogs } = createCompatHost();
    const slWikiDialogScript = `
      integer gChannel = -9999;
      integer gListenHandle;

      default
      {
          touch_start(integer total_number)
          {
              key user = llDetectedKey(0);
              gListenHandle = llListen(gChannel, "", user, "");
              llDialog(user, "\\nChoose an option:", ["Yes", "No", "Cancel"], gChannel);
              llSetTimerEvent(30.0);
          }

          listen(integer channel, string name, key id, string message)
          {
              if (message == "Yes")
              {
                  llOwnerSay("User clicked Yes.");
              }
              else if (message == "No")
              {
                  llOwnerSay("User clicked No.");
              }
              llListenRemove(gListenHandle);
              llSetTimerEvent(0.0);
          }

          timer()
          {
              llListenRemove(gListenHandle);
              llSetTimerEvent(0.0);
          }
      }
    `;

    host.registerScript("wiki-dialog", "obj-compat-1", slWikiDialogScript);
    host.dispatchTouch("obj-compat-1", "visitor-uuid", "Visitor");
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0].buttons).toEqual(["Yes", "No", "Cancel"]);

    host.dispatchListen(-9999, "Visitor", "visitor-uuid", "Yes");
    // The runtime queues listen events to prevent re-entrant script execution.
    await Promise.resolve();
    expect(said.at(-1)?.msg).toBe("User clicked Yes.");

    // Listener was removed by llListenRemove, so subsequent messages are ignored
    host.dispatchListen(-9999, "Visitor", "visitor-uuid", "No");
    await Promise.resolve();
    expect(said).toHaveLength(1);
    host.dispose();
  });

  it("runs SL Wiki Smooth Rotating Door script (llGetLocalRot + llSetLocalRot + DEG_TO_RAD)", () => {
    const { host, objState } = createCompatHost();
    const slWikiDoorScript = `
      integer isOpen = FALSE;
      rotation closedRot;
      rotation openRot;
      float angle = 90.0;

      default
      {
          state_entry()
          {
              closedRot = llGetLocalRot();
              openRot = closedRot * llEuler2Rot(<0.0, 0.0, angle * DEG_TO_RAD>);
          }

          touch_start(integer total_number)
          {
              if (isOpen)
              {
                  llSetLocalRot(closedRot);
                  isOpen = FALSE;
              }
              else
              {
                  llSetLocalRot(openRot);
                  isOpen = TRUE;
              }
          }
      }
    `;

    host.registerScript("wiki-door", "obj-compat-1", slWikiDoorScript);
    host.dispatchTouch("obj-compat-1", "visitor-uuid", "Visitor");
    // Rotated 90 deg around Z: z ≈ sin(45°) ≈ 0.7071, s ≈ cos(45°) ≈ 0.7071
    expect(objState.rot[2]).toBeCloseTo(Math.SQRT1_2, 4);
    expect(objState.rot[3]).toBeCloseTo(Math.SQRT1_2, 4);

    // Touch again closes the door back to <0, 0, 0, 1>
    host.dispatchTouch("obj-compat-1", "visitor-uuid", "Visitor");
    expect(objState.rot[2]).toBeCloseTo(0, 4);
    expect(objState.rot[3]).toBeCloseTo(1, 4);
    host.dispose();
  });

  it("runs SL Wiki Visitor Greeter script (llVolumeDetect + collision_start + llGetAgentSize + llInstantMessage)", () => {
    const { host, said } = createCompatHost();
    const slWikiGreeterScript = `
      string welcomeMessage = "Welcome to the area! Enjoy your stay.";

      default
      {
          state_entry()
          {
              llVolumeDetect(TRUE);
          }

          collision_start(integer total_number)
          {
              key visitor = llDetectedKey(0);
              if (llGetAgentSize(visitor) != ZERO_VECTOR)
              {
                  llInstantMessage(visitor, welcomeMessage);
                  if (llGetInventoryNumber(INVENTORY_LANDMARK) > 0)
                  {
                      string lmName = llGetInventoryName(INVENTORY_LANDMARK, 0);
                      llGiveInventory(visitor, lmName);
                  }
              }
          }
      }
    `;

    host.registerScript("wiki-greeter", "obj-compat-1", slWikiGreeterScript);
    host.dispatchCollisionStart("obj-compat-1", "visitor-uuid", "Visitor");
    expect(said.at(-1)?.msg).toBe("Welcome to the area! Enjoy your stay.");
    host.dispose();
  });
});
