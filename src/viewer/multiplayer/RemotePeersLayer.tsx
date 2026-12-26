import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { showroomStore } from "../store/useShowroomStore";
import { getApiBaseUrl } from "../../services/worldApi";
import * as THREE from "three";
import { canEnterChatroom, type ChatroomAccessPolicy } from "../social/chatroomAccess";
import {
  RoomSyncClient,
  getRoomGuestId,
  getRoomGuestDisplayName,
  inferMovementYaw,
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
  onPeersUpdate?: (peers: Array<{ userId: string; x: number; z: number }>) => void;
  onPeerSelect?: (peer: RemotePeerState) => void;
}

const MAX_RENDERED_PEERS = 32;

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
  onPeerCountChange,
  onPeersUpdate,
  onPeerSelect,
}: RemotePeersLayerProps) {
  const clientRef = useRef<RoomSyncClient | null>(null);
  const peerGroupsRef = useRef<Array<THREE.Group | null>>([]);
  const renderedPeersRef = useRef<Array<RemotePeerState | null>>([]);
    const interpRef = useRef<Map<string, { x: number; y: number; z: number; yaw: number }>>(new Map());
  const broadcastAccumRef = useRef(0);
  const previousBroadcastPositionRef = useRef<[number, number, number] | null>(null);
  const previousBroadcastYawRef = useRef(0);
  const lastCountRef = useRef(0);
  const lastPeersKeyRef = useRef("");
  const [peerNames, setPeerNames] = useState<string[]>([]);
  const lastNamesKeyRef = useRef("");


  useEffect(() => {
    if (!enabled) {
      clientRef.current?.dispose();
      clientRef.current = null;
      onPeerCountChange?.(0);
      lastCountRef.current = 0;
      if (lastPeersKeyRef.current !== "") {
        lastPeersKeyRef.current = "";
        onPeersUpdate?.([]);
      }
      return;
    }
    const selfId = getRoomGuestId();
    const apiBaseUrl = getApiBaseUrl();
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
    broadcastAccumRef.current += dt;

    // 15 Hz compact binary transform broadcast
    if (broadcastAccumRef.current >= 1 / 15 && clientRef.current) {
      broadcastAccumRef.current = 0;
      const p = avatarPosRef.current;
      const currentPosition: [number, number, number] = [p.x, p.y, p.z];
      const previous = previousBroadcastPositionRef.current;
      const dx = previous ? p.x - previous[0] : 0;
      const dz = previous ? p.z - previous[2] : 0;
      const horizontalSpeed = Math.hypot(dx, dz) * 15;
      const animState = horizontalSpeed > 2.8 ? "run" : horizontalSpeed > 0.08 ? "walk" : "idle";
      const yaw = inferMovementYaw(previousBroadcastYawRef.current, dx, dz);
      previousBroadcastYawRef.current = yaw;
      previousBroadcastPositionRef.current = currentPosition;
      clientRef.current.broadcastTransform(
        getRoomGuestDisplayName(selfDisplayName),
        spaceTier,
        currentPosition,
        yaw,
        animState,
      );
    }

    const liveCrossTab = (clientRef.current?.getLivePeers() ?? []).filter(
      (p) => p.spaceTier === spaceTier,
    );
    const rawCombined = liveCrossTab;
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
    if (onPeersUpdate) {
      const nextPeersKey = combined
        .map((p) => `${p.userId}:${Math.round(p.position[0] * 2)}:${Math.round(p.position[2] * 2)}`)
        .join("|");
      if (nextPeersKey !== lastPeersKeyRef.current) {
        lastPeersKeyRef.current = nextPeersKey;
        onPeersUpdate(combined.map((p) => ({ userId: p.userId, x: p.position[0], z: p.position[2] })));
      }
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
