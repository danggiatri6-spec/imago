import { describe, expect, it, vi } from "vitest";
import {
  RoomSyncClient,
  bytesToBase64,
  createDemoRoomPeers,
  decodeCompactPlayerPacket,
  encodeCompactPlayerPacket,
  ensureRoomSession,
  inferMovementYaw,
  lerpAngle,
  postRoomChatMessage,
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

  it("keeps three independent guests mutually visible and rejects cross-room snapshots", () => {
    const room = "world-42:town";
    const guests = [
      { userId: "guest-a", displayName: "A", position: [1, 0, 0] as [number, number, number] },
      { userId: "guest-b", displayName: "B", position: [2, 0, 0] as [number, number, number] },
      { userId: "guest-c", displayName: "C", position: [3, 0, 0] as [number, number, number] },
    ];
    const snapshot = {
      roomId: room,
      peerCount: guests.length,
      peers: guests.map((guest) => ({
        ...guest,
        yaw: 0.5,
        animState: "walk" as const,
        spaceTier: "town" as const,
        hasFaceFrame: false,
        updatedAtMs: Date.now(),
      })),
    };
    const clients = guests.map((guest) => new RoomSyncClient(room, guest.userId));
    clients.forEach((client, index) => {
      client.ingestServerSnapshot(snapshot);
      const visible = client.getLivePeers();
      expect(visible).toHaveLength(2);
      expect(visible.map((peer) => peer.userId)).not.toContain(guests[index]?.userId);
      expect(visible.map((peer) => peer.userId).sort()).toEqual(
        guests.filter((_, guestIndex) => guestIndex !== index).map((peer) => peer.userId).sort(),
      );
    });

    const isolated = new RoomSyncClient("world-99:town", "guest-x");
    isolated.ingestServerSnapshot(snapshot);
    expect(isolated.getLivePeers()).toHaveLength(0);
    clients.forEach((client) => client.dispose());
    isolated.dispose();
  });

  it("removes departed server peers as soon as an authoritative snapshot omits them", () => {
    const client = new RoomSyncClient("world-42:town", "self");
    const peer = {
      userId: "guest-a",
      displayName: "A",
      position: [1, 0, 0] as [number, number, number],
      yaw: 0.5,
      animState: "idle" as const,
      spaceTier: "town" as const,
      hasFaceFrame: false,
      updatedAtMs: Date.now(),
    };
    client.ingestServerSnapshot({
      roomId: "world-42:town",
      peerCount: 1,
      peers: [peer],
    });
    expect(client.getLivePeers()).toHaveLength(1);

    client.ingestServerSnapshot({
      roomId: "world-42:town",
      peerCount: 0,
      peers: [],
    });
    expect(client.getLivePeers()).toHaveLength(0);
    client.dispose();
  });

  it("obtains a server-signed room identity and sends it with chat messages", async () => {
    const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ userId: "22222222-2222-4222-8222-222222222222", token: "payload.sig", expiresAt }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          id: "33333333-3333-4333-8333-333333333333",
          userId: "22222222-2222-4222-8222-222222222222",
          displayName: "Visitor",
          channel: "local",
          text: "hello",
          createdAt: expiresAt,
        }),
      });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const session = await ensureRoomSession("https://api.example.com/");
      expect(session?.userId).toBe("22222222-2222-4222-8222-222222222222");
      expect(session?.token).toBe("payload.sig");
      // Cached session is reused; no second guest-session request.
      expect((await ensureRoomSession("https://api.example.com"))?.token).toBe("payload.sig");
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const message = await postRoomChatMessage({
        roomName: "world-42:town",
        userId: "spoofed-client-id",
        displayName: "Visitor",
        text: "hello",
        apiBaseUrl: "https://api.example.com",
      });
      expect(message.userId).toBe("22222222-2222-4222-8222-222222222222");
      const [chatUrl, chatInit] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect(chatUrl).toBe("https://api.example.com/api/v1/rooms/world-42%3Atown/messages");
      expect((chatInit.headers as Record<string, string>)["X-Imago-Room-Token"]).toBe("payload.sig");
      expect(JSON.parse(String(chatInit.body)).userId).toBe("22222222-2222-4222-8222-222222222222");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("interpolates shortest-arc yaw and initializes demo peers", () => {
    expect(Math.abs(lerpAngle(0.05, Math.PI * 2 - 0.05, 0.5))).toBeLessThan(0.01);
    expect(inferMovementYaw(1.25, 0, 0)).toBe(1.25);
    expect(inferMovementYaw(1.25, 1, 0)).toBeCloseTo(Math.PI / 2, 5);
    const peers = createDemoRoomPeers("town");
    expect(peers.length).toBe(2);
    expect(peers[0]?.spaceTier).toBe("town");
  });
});
