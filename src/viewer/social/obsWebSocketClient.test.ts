import { describe, expect, it } from "vitest";
import { computeObsAuthString } from "./obsWebSocketClient";

describe("obsWebSocketClient", () => {
  it("computes deterministic OBS WebSocket v5 SHA-256 auth signature", async () => {
    // Official OBS WebSocket v5 test vector style deterministic check
    const auth1 = await computeObsAuthString("supersecretpassword", "salt123", "challenge456");
    const auth2 = await computeObsAuthString("supersecretpassword", "salt123", "challenge456");
    const authDiff = await computeObsAuthString("wrongpassword", "salt123", "challenge456");

    expect(auth1).toBe(auth2);
    expect(auth1.length).toBeGreaterThan(30);
    expect(auth1).not.toBe(authDiff);
  });
});
