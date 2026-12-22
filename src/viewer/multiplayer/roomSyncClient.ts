export type RoomAnimState = "idle" | "walk" | "run" | "jump" | "swim" | "sit" | "emote";

export interface RemotePeerState {
  userId: string;
  displayName: string;
  accentColor: string;
  position: [number, number, number];
  yaw: number;
  animState: RoomAnimState;
  spaceTier: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox";
  faceSmileWeight: number;
  updatedAtMs: number;
}

export interface ServerRoomMessage {
  id: string;
  userId: string;
  displayName: string;
  channel: "local" | "group";
  text: string;
  createdAt: string;
}

export interface ServerRoomSnapshot {
  roomId: string;
  peerCount: number;
  messages?: ServerRoomMessage[];
  peers: Array<{
    userId: string;
    displayName: string;
    position: [number, number, number];
    yaw: number;
    animState: RoomAnimState;
    spaceTier: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox";
    hasFaceFrame: boolean;
    updatedAtMs: number;
  }>;
}

const ANIM_LIST: readonly RoomAnimState[] = [
  "idle",
  "walk",
  "run",
  "jump",
  "swim",
  "sit",
  "emote",
];

const HEADER_BYTE_LENGTH = 10;
let roomGuestId: string | null = null;

export function getRoomGuestId(): string {
  if (roomGuestId) return roomGuestId;
  if (typeof globalThis.crypto?.randomUUID === "function") {
    roomGuestId = globalThis.crypto.randomUUID();
    return roomGuestId;
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  roomGuestId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return roomGuestId;
}

export function getRoomGuestDisplayName(preferredName?: string): string {
  const clean = preferredName?.trim();
  return clean || `访客-${getRoomGuestId().slice(-4)}`;
}

interface RoomSession {
  userId: string;
  token: string;
  expiresAtMs: number;
}

let roomSessionCache: RoomSession | null = null;
let roomSessionBaseUrl = "";
let roomSessionPending: Promise<RoomSession | null> | null = null;

/**
 * Requests a server-signed anonymous room identity. The backend derives the
 * authoritative userId from the token and ignores any client-reported userId,
 * so chat cooldowns and per-identity rate limits cannot be evaded by forging
 * an ID. Falls back to null (local BroadcastChannel only) when unavailable.
 */
export async function ensureRoomSession(apiBaseUrl?: string): Promise<RoomSession | null> {
  const base = apiBaseUrl?.replace(/\/+$/, "");
  if (!base) return null;
  const now = Date.now();
  if (roomSessionCache && roomSessionBaseUrl === base && roomSessionCache.expiresAtMs - 60_000 > now) {
    return roomSessionCache;
  }
  if (roomSessionPending) return roomSessionPending;
  roomSessionPending = (async () => {
    try {
      const response = await fetch(`${base}/api/v1/rooms/guest-session`, {
        method: "POST",
        headers: { Accept: "application/json" },
        credentials: "include",
      });
      if (!response.ok) return null;
      const data = await response.json() as { userId?: string; token?: string; expiresAt?: string };
      const expiresAtMs = data.expiresAt ? Date.parse(data.expiresAt) : Number.NaN;
      if (!data.userId || !data.token || !Number.isFinite(expiresAtMs)) return null;
      const session: RoomSession = { userId: data.userId, token: data.token, expiresAtMs };
      roomSessionCache = session;
      roomSessionBaseUrl = base;
      // Keep BroadcastChannel self-id aligned with the server-issued identity.
      roomGuestId = session.userId;
      return session;
    } catch {
      return null;
    } finally {
      roomSessionPending = null;
    }
  })();
  return roomSessionPending;
}

export async function postRoomChatMessage(input: {
  roomName: string;
  userId: string;
  displayName: string;
  text: string;
  channel?: "local" | "group";
  apiBaseUrl: string;
}): Promise<ServerRoomMessage> {
  const session = await ensureRoomSession(input.apiBaseUrl);
  const response = await fetch(
    `${input.apiBaseUrl.replace(/\/+$/, "")}/api/v1/rooms/${encodeURIComponent(input.roomName)}/messages`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(session ? { "X-Imago-Room-Token": session.token } : {}),
      },
      body: JSON.stringify({
        userId: session?.userId ?? input.userId,
        displayName: input.displayName,
        channel: input.channel ?? "local",
        text: input.text,
      }),
    },
  );
  if (!response.ok) throw new Error(`Room chat failed (HTTP ${response.status})`);
  return await response.json() as ServerRoomMessage;
}

export function encodeCompactPlayerPacket(
  position: [number, number, number],
  yaw: number,
  animState: RoomAnimState,
  faceFrameBytes?: Uint8Array,
): Uint8Array {
  const hasFace = Boolean(faceFrameBytes && faceFrameBytes.length > 0);
  const buf = new Uint8Array(HEADER_BYTE_LENGTH + (hasFace ? faceFrameBytes!.length : 0));
  const view = new DataView(buf.buffer);
  buf[0] = 1 | (hasFace ? 0x80 : 0x00);

  const clampI16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v * 100)));
  view.setInt16(1, clampI16(position[0]), true);
  view.setInt16(3, clampI16(position[1]), true);
  view.setInt16(5, clampI16(position[2]), true);

  const twoPi = Math.PI * 2;
  const normYaw = ((yaw % twoPi) + twoPi) % twoPi;
  view.setUint16(7, Math.round((normYaw / twoPi) * 65535) & 0xffff, true);
  buf[9] = Math.max(0, ANIM_LIST.indexOf(animState));

  if (hasFace && faceFrameBytes) {
    buf.set(faceFrameBytes, HEADER_BYTE_LENGTH);
  }
  return buf;
}

export function decodeCompactPlayerPacket(packet: Uint8Array): {
  position: [number, number, number];
  yaw: number;
  animState: RoomAnimState;
  faceFrameBytes?: Uint8Array;
} {
  if (packet.length < HEADER_BYTE_LENGTH) {
    throw new Error(`Invalid packet length: ${packet.length}`);
  }
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  const hasFace = ((packet[0] ?? 0) & 0x80) !== 0;
  return {
    position: [
      view.getInt16(1, true) / 100,
      view.getInt16(3, true) / 100,
      view.getInt16(5, true) / 100,
    ],
    yaw: (view.getUint16(7, true) / 65535) * Math.PI * 2,
    animState: ANIM_LIST[packet[9] ?? 0] ?? "idle",
    faceFrameBytes:
      hasFace && packet.length > HEADER_BYTE_LENGTH
        ? packet.slice(HEADER_BYTE_LENGTH)
        : undefined,
  };
}

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triple >> 18) & 0x3f];
    out += B64_CHARS[(triple >> 12) & 0x3f];
    out += i + 1 < bytes.length ? B64_CHARS[(triple >> 6) & 0x3f] : "=";
    out += i + 2 < bytes.length ? B64_CHARS[triple & 0x3f] : "=";
  }
  return out;
}

export function inferMovementYaw(previousYaw: number, dx: number, dz: number): number {
  return Math.hypot(dx, dz) > 0.08 ? Math.atan2(dx, dz) : previousYaw;
}

export function lerpAngle(from: number, to: number, alpha: number): number {
  const t = Math.max(0, Math.min(1, alpha));
  let delta = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return from + delta * t;
}

export function createDemoRoomPeers(spaceTier: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox"): RemotePeerState[] {
  const now = Date.now();
  return [
    {
      userId: "peer-mary",
      displayName: "玛丽 · Mary",
      accentColor: "#f472b6",
      position: [3.2, 0, -2.6],
      yaw: -0.6,
      animState: "idle",
      spaceTier,
      faceSmileWeight: 0.72,
      updatedAtMs: now,
    },
    {
      userId: "peer-alicia",
      displayName: "艾莉西亚 · Alicia",
      accentColor: "#38bdf8",
      position: [-3.8, 0, -3.4],
      yaw: 0.85,
      animState: "walk",
      spaceTier,
      faceSmileWeight: 0.55,
      updatedAtMs: now,
    },
  ];
}

/**
 * Dual-transport room sync client:
 * 1. Local zero-latency BroadcastChannel cross-tab sync (works offline & in standalone debug HTML)
 * 2. Optional NestJS backend REST (/api/v1/rooms/:roomId/sync) + SSE (/stream) live relay
 */
export class RoomSyncClient {
  private channel: BroadcastChannel | null = null;
  private eventSource: EventSource | null = null;
  private peers = new Map<string, RemotePeerState>();
  private readonly serverPeerIds = new Set<string>();
  private readonly broadcastPeerIds = new Set<string>();
  private readonly roomName: string;
  private selfUserId: string;
  private readonly apiBaseUrl?: string;
  private roomToken: string | null = null;
  private disposed = false;
  private lastHttpPostMs = 0;
  private readonly seenMessageIds = new Set<string>();

  constructor(roomName: string, selfUserId: string, apiBaseUrl?: string) {
    this.roomName = roomName;
    this.selfUserId = selfUserId;
    this.apiBaseUrl = apiBaseUrl?.replace(/\/+$/, "");

    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel(`world_room_sync_${roomName}`);
      this.channel.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as
          | {
              type: "transform";
              userId: string;
              displayName: string;
              spaceTier: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox";
              packet: Uint8Array;
            }
          | undefined;
        if (!msg || msg.type !== "transform" || msg.userId === this.selfUserId) return;
        try {
          const decoded = decodeCompactPlayerPacket(new Uint8Array(msg.packet));
          this.broadcastPeerIds.add(msg.userId);
          this.peers.set(msg.userId, {
            userId: msg.userId,
            displayName: msg.displayName,
            accentColor: "#a78bfa",
            position: decoded.position,
            yaw: decoded.yaw,
            animState: decoded.animState,
            spaceTier: msg.spaceTier,
            faceSmileWeight: decoded.faceFrameBytes ? (decoded.faceFrameBytes[0] ?? 0) / 255 : 0.4,
            updatedAtMs: Date.now(),
          });
        } catch {
          // ignore malformed packet
        }
      };
    }

    if (this.apiBaseUrl) {
      void ensureRoomSession(this.apiBaseUrl).then((session) => {
        if (!session || this.disposed) return;
        this.selfUserId = session.userId;
        this.roomToken = session.token;
        this.startEventSource();
      });
    }
  }

  private startEventSource(): void {
    if (!this.apiBaseUrl || !this.roomToken || typeof EventSource === "undefined") return;
    try {
      // EventSource cannot set headers; the signed token is passed as a query
      // parameter and verified by the backend on the SSE endpoint.
      const streamUrl = `${this.apiBaseUrl}/api/v1/rooms/${encodeURIComponent(this.roomName)}/stream?roomToken=${encodeURIComponent(this.roomToken)}`;
      this.eventSource = new EventSource(streamUrl);
      this.eventSource.onmessage = (ev: MessageEvent<string>) => {
        try {
          const snap = JSON.parse(ev.data) as ServerRoomSnapshot;
          this.ingestServerSnapshot(snap);
        } catch {
          // ignore non-JSON keepalive frames
        }
      };
    } catch {
      this.eventSource = null;
    }
  }

  ingestServerSnapshot(snap: ServerRoomSnapshot): void {
    // Guard against a misrouted/stale stream ever contaminating another room's peer cache.
    if (snap.roomId !== this.roomName) return;
    const now = Date.now();
    for (const message of snap.messages ?? []) {
      if (message.userId === this.selfUserId || this.seenMessageIds.has(message.id)) continue;
      this.seenMessageIds.add(message.id);
      if (this.seenMessageIds.size > 200) {
        const oldest = this.seenMessageIds.values().next().value as string | undefined;
        if (oldest) this.seenMessageIds.delete(oldest);
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("inrealm:room-chat-message", { detail: message }));
      }
    }
    const currentServerPeerIds = new Set<string>();
    for (const p of snap.peers) {
      if (p.userId === this.selfUserId) continue;
      currentServerPeerIds.add(p.userId);
      this.serverPeerIds.add(p.userId);
      this.peers.set(p.userId, {
        userId: p.userId,
        displayName: p.displayName,
        accentColor: "#34d399",
        position: p.position,
        yaw: p.yaw,
        animState: p.animState,
        spaceTier: p.spaceTier,
        faceSmileWeight: p.hasFaceFrame ? 0.8 : 0.4,
        updatedAtMs: now,
      });
    }
    // A server snapshot is authoritative for backend peers. Remove departed peers
    // immediately instead of waiting for the separate client cache timeout.
    for (const id of this.serverPeerIds) {
      if (currentServerPeerIds.has(id)) continue;
      this.serverPeerIds.delete(id);
      if (!this.broadcastPeerIds.has(id)) this.peers.delete(id);
    }
  }

  broadcastTransform(
    displayName: string,
    spaceTier: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox",
    position: [number, number, number],
    yaw: number,
    animState: RoomAnimState,
    faceFrameBytes?: Uint8Array,
  ): Uint8Array {
    const packet = encodeCompactPlayerPacket(position, yaw, animState, faceFrameBytes);
    this.channel?.postMessage({
      type: "transform",
      userId: this.selfUserId,
      displayName,
      spaceTier,
      packet,
    });

    const now = Date.now();
    if (this.apiBaseUrl && this.roomToken && typeof fetch === "function" && now - this.lastHttpPostMs >= 250) {
      this.lastHttpPostMs = now;
      const syncUrl = `${this.apiBaseUrl}/api/v1/rooms/${encodeURIComponent(this.roomName)}/sync`;
      void fetch(syncUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Imago-Room-Token": this.roomToken },
        body: JSON.stringify({
          userId: this.selfUserId,
          displayName,
          spaceTier,
          packetBase64: bytesToBase64(packet),
        }),
      }).catch(() => {
        // Silent fallback to BroadcastChannel when backend is unreachable
      });
    }

    return packet;
  }

  getLivePeers(nowMs = Date.now(), timeoutMs = 10_000): RemotePeerState[] {
    const active: RemotePeerState[] = [];
    for (const [id, peer] of this.peers.entries()) {
      if (nowMs - peer.updatedAtMs > timeoutMs) {
        this.peers.delete(id);
        this.serverPeerIds.delete(id);
        this.broadcastPeerIds.delete(id);
      } else {
        active.push(peer);
      }
    }
    return active;
  }

  dispose(): void {
    this.disposed = true;
    this.channel?.close();
    this.channel = null;
    this.eventSource?.close();
    this.eventSource = null;
    this.peers.clear();
    this.serverPeerIds.clear();
    this.broadcastPeerIds.clear();
    this.seenMessageIds.clear();
  }
}
