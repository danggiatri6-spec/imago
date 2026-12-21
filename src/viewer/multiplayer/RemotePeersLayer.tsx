import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { showroomStore } from "../store/useShowroomStore";
import * as THREE from "three";
import { canEnterChatroom, type ChatroomAccessPolicy } from "../social/chatroomAccess";
import {
  RoomSyncClient,
  createDemoRoomPeers,
  lerpAngle,
  type RemotePeerState,
} from "./roomSyncClient";

export interface RemotePeersLayerProps {
  enabled: boolean;
  roomName: string;
  selfDisplayName: string;
  spaceTier: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox";
  chatroomPolicy?: ChatroomAccessPolicy;
  avatarPosRef: MutableRefObject<THREE.Vector3>;
  sampleGroundHeight: (x: number, z: number) => number;
  onPeerCountChange?: (count: number) => void;
  onPeerSelect?: (peer: RemotePeerState) => void;
}

const MAX_RENDERED_PEERS = 8;

/**
 * Sprint 4 Multiplayer Room Sync 3D Layer:
 * - Broadcasts local player transform via 10B binary packets at 15Hz over BroadcastChannel
 * - Smoothly interpolates remote peers at 60 FPS with shortest-arc yaw slerp
 */
export function RemotePeersLayer({
  enabled,
  roomName,
  selfDisplayName,
  spaceTier,
  chatroomPolicy,
  avatarPosRef,
  sampleGroundHeight,
  onPeerCountChange,
  onPeerSelect,
}: RemotePeersLayerProps) {
  const clientRef = useRef<RoomSyncClient | null>(null);
  const peerGroupsRef = useRef<Array<THREE.Group | null>>([]);
  const renderedPeersRef = useRef<Array<RemotePeerState | null>>([]);
  const demoPeersRef = useRef<RemotePeerState[]>(createDemoRoomPeers(spaceTier));
  const interpRef = useRef<Map<string, { x: number; y: number; z: number; yaw: number }>>(new Map());
  const broadcastAccumRef = useRef(0);
  const lastCountRef = useRef(0);
  const timeRef = useRef(0);
  const [peerNames, setPeerNames] = useState<string[]>([]);
  const lastNamesKeyRef = useRef("");

  useEffect(() => {
    demoPeersRef.current = createDemoRoomPeers(spaceTier);
  }, [spaceTier]);

  useEffect(() => {
    if (!enabled) {
      clientRef.current?.dispose();
      clientRef.current = null;
      onPeerCountChange?.(0);
      lastCountRef.current = 0;
      return;
    }
    const selfId = `self-${Math.random().toString(36).slice(2, 8)}`;
    const apiBaseUrl = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_URL;
    const client = new RoomSyncClient(roomName, selfId, apiBaseUrl);
    clientRef.current = client;
    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, [enabled, roomName, onPeerCountChange]);

  useFrame((_, delta) => {
    if (!enabled) return;
    const dt = Math.min(delta, 0.05);
    timeRef.current += dt;
    broadcastAccumRef.current += dt;

    // 15 Hz compact binary transform broadcast
    if (broadcastAccumRef.current >= 1 / 15 && clientRef.current) {
      broadcastAccumRef.current = 0;
      const p = avatarPosRef.current;
      clientRef.current.broadcastTransform(
        selfDisplayName,
        spaceTier,
        [p.x, p.y, p.z],
        0,
        "idle",
      );
    }

    // Gentle idle patrol for demo room peers so multi-user presence feels alive immediately
    const t = timeRef.current;
    const animatedDemo: RemotePeerState[] = demoPeersRef.current.map((dp, idx) => {
      const orbitR = idx === 0 ? 0.55 : 1.1;
      const tx = dp.position[0] + Math.sin(t * (0.45 + idx * 0.2)) * orbitR;
      const tz = dp.position[2] + Math.cos(t * (0.45 + idx * 0.2)) * orbitR;
      const ty = sampleGroundHeight(tx, tz);
      return {
        ...dp,
        position: [tx, ty, tz],
        yaw: dp.yaw + Math.sin(t * 0.6 + idx) * 0.35,
      };
    });

    const liveCrossTab = (clientRef.current?.getLivePeers() ?? []).filter(
      (p) => p.spaceTier === spaceTier,
    );
    const rawCombined = [...liveCrossTab, ...animatedDemo];
    const peerVisibility = showroomStore.getState();
    const combined = (
      spaceTier === "chatroom" && chatroomPolicy
        ? rawCombined.filter((p) => canEnterChatroom(chatroomPolicy, p.displayName).allowed)
        : rawCombined
    )
      .filter((peer) =>
        !peerVisibility.hiddenPeerIds.includes(peer.userId) &&
        !peerVisibility.blacklistedPeerIds.includes(peer.userId)
      )
      .slice(0, MAX_RENDERED_PEERS);

    if (combined.length !== lastCountRef.current) {
      lastCountRef.current = combined.length;
      onPeerCountChange?.(combined.length);
    }
    const nextNames = combined.map((p) => p.displayName);
    const nextKey = nextNames.join("|");
    if (nextKey !== lastNamesKeyRef.current) {
      lastNamesKeyRef.current = nextKey;
      setPeerNames(nextNames);
    }

    const alpha = Math.min(1, dt * 12);
    for (let i = 0; i < MAX_RENDERED_PEERS; i++) {
      const grp = peerGroupsRef.current[i];
      if (!grp) continue;
      const peer = combined[i] ?? null;
      renderedPeersRef.current[i] = peer;
      if (!peer) {
        grp.visible = false;
        continue;
      }
      grp.visible = true;
      const prev = interpRef.current.get(peer.userId) ?? {
        x: peer.position[0],
        y: peer.position[1],
        z: peer.position[2],
        yaw: peer.yaw,
      };
      const nx = prev.x + (peer.position[0] - prev.x) * alpha;
      const ny = prev.y + (peer.position[1] - prev.y) * alpha;
      const nz = prev.z + (peer.position[2] - prev.z) * alpha;
      const nyaw = lerpAngle(prev.yaw, peer.yaw, alpha);
      interpRef.current.set(peer.userId, { x: nx, y: ny, z: nz, yaw: nyaw });

      grp.position.set(nx, ny, nz);
      grp.rotation.set(0, nyaw, 0);
    }
  });

  if (!enabled) return null;

  return (
    <group name="RemotePeersLayer">
      {Array.from({ length: MAX_RENDERED_PEERS }).map((_, idx) => {
        const bodyColor = idx === 0 ? "#f472b6" : idx === 1 ? "#38bdf8" : "#a78bfa";
        return (
          <group
            key={`remote-peer-${idx}`}
            ref={(el) => {
              peerGroupsRef.current[idx] = el;
            }}
            visible={false}
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              const peer = renderedPeersRef.current[idx];
              if (peer) onPeerSelect?.(peer);
            }}
            onContextMenu={(e) => {
              e.stopPropagation();
              e.nativeEvent.preventDefault();
              e.nativeEvent.stopPropagation();
              (e.nativeEvent as MouseEvent & { __inrealmPieHandled?: boolean }).__inrealmPieHandled = true;
              const peer = renderedPeersRef.current[idx];
              if (!peer) return;
              showroomStore.openPieMenu({
                x: e.nativeEvent.clientX,
                y: e.nativeEvent.clientY,
                targetType: "avatar_other",
                targetId: peer.userId,
                targetName: peer.displayName,
                worldPoint: { x: peer.position[0], y: peer.position[1], z: peer.position[2] },
              });
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              if (typeof document !== "undefined") document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              if (typeof document !== "undefined") document.body.style.cursor = "auto";
            }}
          >
            {/* Stylized Manga/Anime Remote Avatar Proportions */}
            <mesh position={[0, 0.80, 0]} castShadow scale={[0.92, 1.0, 0.78]}>
              <capsuleGeometry args={[0.145, 0.70, 6, 12]} />
              <meshStandardMaterial color={bodyColor} roughness={0.48} />
            </mesh>
            <group position={[0, 1.46, 0]}>
              <mesh castShadow scale={[0.96, 1.05, 0.92]}>
                <sphereGeometry args={[0.225, 16, 16]} />
                <meshStandardMaterial color="#fde8d7" roughness={0.45} />
              </mesh>
              <mesh position={[0, 0.04, 0.028]} castShadow>
                <sphereGeometry args={[0.23, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
                <meshStandardMaterial color="#1f2437" roughness={0.55} />
              </mesh>
              {([-1, 1] as const).map((side) => (
                <group key={side} position={[side * 0.078, -0.008, -0.19]} rotation={[0, side * -0.2, 0]}>
                  <mesh scale={[1.0, 1.25, 0.35]}>
                    <sphereGeometry args={[0.042, 12, 10]} />
                    <meshBasicMaterial color="#ffffff" />
                  </mesh>
                  <mesh position={[0, -0.002, -0.012]} scale={[0.9, 1.15, 0.35]}>
                    <sphereGeometry args={[0.029, 10, 10]} />
                    <meshBasicMaterial color={bodyColor} />
                  </mesh>
                  <mesh position={[-0.01, 0.014, -0.018]}>
                    <sphereGeometry args={[0.009, 8, 8]} />
                    <meshBasicMaterial color="#ffffff" />
                  </mesh>
                </group>
              ))}
            </group>
            {/* Online Presence Halo */}
            <mesh position={[0, 1.84, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.16, 0.02, 8, 20]} />
              <meshBasicMaterial color="#34d399" />
            </mesh>
            {peerNames[idx] && (() => {
              return (
                <Html position={[0, 2.12, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                    <div
                      style={{
                        padding: "2px 7px",
                        borderRadius: 999,
                        background: "rgba(15, 23, 42, 0.72)",
                        border: "1px solid rgba(56, 189, 248, 0.45)",
                        color: "#f8fafc",
                        fontSize: 10,
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        boxShadow: "0 2px 6px rgba(0,0,0,0.3)",
                      }}
                    >
                      {peerNames[idx]}
                    </div>
                  </div>
                </Html>
              );
            })()}
          </group>
        );
      })}
    </group>
  );
}
