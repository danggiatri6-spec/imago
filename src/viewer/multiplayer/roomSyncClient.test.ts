import { describe, expect, it } from "vitest";
import {
  RoomSyncClient,
  bytesToBase64,
  createDemoRoomPeers,
  decodeCompactPlayerPacket,
  encodeCompactPlayerPacket,
  lerpAngle,
} from "./roomSyncClient";

describe("Sprint 4/6 Frontend roomSyncClient", () => {
  it("round-trips 10-byte transform + 58-byte ARKit face payload and base64 encodes cleanly", () => {
    const face = new Uint8Array(58).fill(128);
    const pkt = encodeCompactPlayerPacket([5.25, 0.8, -4.1], 2.1, "emote", face);
    expect(pkt.byteLength).toBe(68);
    expect(bytesToBase64(pkt).length).toBeGreaterThan(20);

    const dec = decodeCompactPlayerPacket(pkt);
    expect(dec.position[0]).toBeCloseTo(5.25, 2);
    expect(dec.position[1]).toBeCloseTo(0.8, 2);
    expect(dec.position[2]).toBeCloseTo(-4.1, 2);
    expect(dec.yaw).toBeCloseTo(2.1, 3);
    expect(dec.animState).toBe("emote");
    expect(dec.faceFrameBytes?.length).toBe(58);
  });

  it("ingests NestJS SSE room snapshots and filters out self userId", () => {
    const client = new RoomSyncClient("town-plaza", "self-1");
    client.ingestServerSnapshot({
      roomId: "town-plaza",
      peerCount: 2,
      peers: [
        {
          userId: "self-1",
          displayName: "Me",
          position: [0, 0, 0],
          yaw: 0,
          animState: "idle",
          spaceTier: "town",
          hasFaceFrame: false,
          updatedAtMs: Date.now(),
        },
        {
          userId: "remote-2",
          displayName: "星奈",
          position: [4, 0, -2],
          yaw: 1.2,
          animState: "walk",
          spaceTier: "town",
          hasFaceFrame: true,
          updatedAtMs: Date.now(),
        },
      ],
    });
    const peers = client.getLivePeers();
    expect(peers.length).toBe(1);
    expect(peers[0]?.displayName).toBe("星奈");
    expect(peers[0]?.faceSmileWeight).toBeCloseTo(0.8, 2);
    client.dispose();
  });

  it("interpolates shortest-arc yaw and initializes demo peers", () => {
    expect(Math.abs(lerpAngle(0.05, Math.PI * 2 - 0.05, 0.5))).toBeLessThan(0.01);
    const peers = createDemoRoomPeers("town");
    expect(peers.length).toBe(2);
    expect(peers[0]?.spaceTier).toBe("town");
  });
});
