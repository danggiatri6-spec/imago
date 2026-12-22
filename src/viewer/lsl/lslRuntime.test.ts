import { describe, expect, it, vi } from "vitest";
import { LslHostManager } from "./lslRuntime";
import { parseLsl } from "./lslParser";

function createTestHost(overrides?: Partial<ConstructorParameters<typeof LslHostManager>[0]>) {
  const said: Array<{ channel: number; name: string; msg: string; mode: string }> = [];
  const dialogs: Array<{ channel: number; msg: string; buttons: string[] }> = [];
  const objState = {
    id: "obj-1",
    name: "LSL Test Cube",
    desc: "Test",
    ownerId: "owner-1",
    ownerName: "Owner",
    pos: [1, 2, 3] as [number, number, number],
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
    updateObject: (_id, patch) => {
      Object.assign(objState, patch);
    },
    onSay: (channel, name, _id, msg, mode) => {
      said.push({ channel, name, msg, mode });
    },
    onDialog: (p) => {
      dialogs.push({ channel: p.channel, msg: p.message, buttons: p.buttons });
    },
    ...overrides,
  });

  return { host, said, dialogs, objState };
}

describe("LSL parser & runtime", () => {
  it("supports inventory script run, reset and stop lifecycle", () => {
    const { host, said } = createTestHost();
    const source = `
      default {
        state_entry() {
          llOwnerSay("started");
        }
      }
    `;
    const instance = host.registerScript("object-1:inventory-script-1", "object-1", source);
    expect(said.map((entry) => entry.msg)).toEqual(["started"]);
    instance.reset();
    expect(said.map((entry) => entry.msg)).toEqual(["started", "started"]);
    host.unregisterScript(instance.scriptId);
    expect(host.getScript(instance.scriptId)).toBeUndefined();
    expect(host.getScriptsForObject("object-1")).toHaveLength(0);
    host.dispose();
  });

  it("runs state_entry, user functions, loops, vectors, and state transitions", () => {
    const { host, said } = createTestHost();
    const src = `
      integer add(integer a, integer b) {
        return a + b;
      }

      default {
        state_entry() {
          vector v = <1.0, 2.0, 3.0>;
          v.x += 4.0;
          integer sum = 0;
          integer i;
          for (i = 1; i <= 4; i++) {
            sum += i;
          }
          llSay(0, "sum=" + (string)add(sum, (integer)v.x));
          state ready;
        }
      }

      state ready {
        state_entry() {
          llSay(0, "ready!");
        }
      }
    `;
    const inst = host.registerScript("s1", "obj-1", src);
    expect(inst.currentState).toBe("ready");
    expect(said.map((s) => s.msg)).toEqual(["sum=15", "ready!"]);
    host.dispose();
  });

  it("stops a script that ping-pongs between states forever", () => {
    const { host } = createTestHost();
    const source = `
      default {
        state_entry() { state other; }
      }
      state other {
        state_entry() { state default; }
      }
    `;
    expect(() => host.registerScript("object-1:loop", "object-1", source)).toThrow(
      /state transition limit/,
    );
    host.dispose();
  });

  it("handles touch_start, llDetectedName, llDialog, and listen", async () => {
    const { host, said, dialogs, objState } = createTestHost();
    const src = `
      integer gCh = -555;
      default {
        state_entry() {
          llListen(gCh, "", NULL_KEY, "");
        }
        touch_start(integer total_number) {
          llDialog(llDetectedKey(0), "Pick color", ["Red", "Blue"], gCh);
        }
        listen(integer channel, string name, key id, string message) {
          if (message == "Red") {
            llSetColor(<1.0, 0.0, 0.0>, ALL_SIDES);
            llSay(0, name + " chose Red");
          }
        }
      }
    `;
    host.registerScript("s1", "obj-1", src);
    host.dispatchTouch("obj-1", "av-1", "Alice", [0, 0, 0]);
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0].buttons).toEqual(["Red", "Blue"]);

    host.dispatchListen(-555, "Alice", "av-1", "Red");
    await Promise.resolve();
    expect(objState.color).toBe("#ff0000");
    expect(said.at(-1)?.msg).toBe("Alice chose Red");
    host.dispose();
  });

  it("supports lists, JSON, strings, rotations, and jump/@label", () => {
    const { host, said } = createTestHost();
    const src = `
      default {
        state_entry() {
          list items = ["alpha", "beta", "gamma"];
          items = llListInsertList(items, ["delta"], 1);
          string joined = llDumpList2String(items, "|");
          string j = llList2Json(JSON_OBJECT, ["k", "v", "n", 42]);
          string val = llJsonGetValue(j, ["k"]);
          rotation r = llEuler2Rot(<0.0, 0.0, PI_BY_TWO>);
          vector fwd = llRot2Fwd(r);
          integer x = 0;
          jump skip;
          x = 999;
          @skip;
          llSay(0, joined + "::" + val + "::" + (string)llRound(fwd.y) + "::" + (string)x);
        }
      }
    `;
    host.registerScript("s1", "obj-1", src);
    expect(said[0].msg).toBe("alpha|delta|beta|gamma::v::1::0");
    host.dispose();
  });

  it("dispatches llSetTimerEvent and llHTTPRequest async http_response", async () => {
    vi.useFakeTimers();
    const { host, said } = createTestHost({
      onHttpRequest: async () => ({ status: 200, body: "ok-body" }),
    });
    const src = `
      integer ticks = 0;
      default {
        state_entry() {
          llSetTimerEvent(0.5);
          llHTTPRequest("https://example.com/api", [HTTP_METHOD, "GET"], "");
        }
        timer() {
          ticks++;
          llSay(0, "tick=" + (string)ticks);
          if (ticks >= 2) llSetTimerEvent(0.0);
        }
        http_response(key req, integer status, list meta, string body) {
          llSay(0, "http=" + (string)status + ":" + body);
        }
      }
    `;
    host.registerScript("s1", "obj-1", src);
    await Promise.resolve();
    await Promise.resolve();
    vi.advanceTimersByTime(1500);
    expect(said.map((s) => s.msg)).toContain("http=200:ok-body");
    expect(said.map((s) => s.msg)).toContain("tick=1");
    expect(said.map((s) => s.msg)).toContain("tick=2");
    host.dispose();
    vi.useRealTimers();
  });

  it("parses complex expressions and casts cleanly", () => {
    const ast = parseLsl(`
      default {
        state_entry() {
          integer a = (integer)"42";
          float b = (float)a / 2.0;
          if (a >= 40 && b > 10.0) llOwnerSay((string)b);
        }
      }
    `);
    expect(ast.states.default.events.state_entry).toBeDefined();
  });
});
