import type { WaterBodyDefinition } from "./viewer/environment/waterRuntime";

export type WorldVisibility = "private" | "unlisted" | "public";
export type WorldStatus = "draft" | "processing" | "in_review" | "published" | "rejected" | "archived";

export type ViewerLifecycleState =
  | "idle"
  | "initializing"
  | "loading-assets"
  | "ready"
  | "failed"
  | "disposing";

export type AssetLoadState = "queued" | "loading" | "loaded" | "failed" | "cancelled";

export type CameraMode = "orbit" | "first-person" | "third-person";

export type AvatarExpressionPreset =
  | "neutral"
  | "happy"
  | "angry"
  | "sad"
  | "relaxed"
  | "surprised";

export type AvatarGesturePreset =
  | "idle"
  | "walk"
  | "run"
  | "wave"
  | "bow"
  | "cheer"
  | "shy"
  | "laugh"
  | "shock"
  | "pout"
  | "dance"
  | "sit"
  | "jump-charge"
  | "jump"
  | "fly"
  | "fly-slow"
  | "hover-up"
  | "hover-down"
  | "land"
  | "soft-land"
  | "turn-left"
  | "turn-right"
  | "talk";

export interface VrmMetaSummary {
  title: string;
  authors: string[];
  version: "0.x" | "1.0" | "unknown";
  license?: string;
}

export interface SceneVector3 {
  x: number;
  y: number;
  z: number;
}

export interface ScenePrimitiveSpec {
  id: string;
  type: "box" | "sphere" | "cylinder" | "torus" | "plane";
  position: SceneVector3;
  rotation?: SceneVector3;
  scale?: SceneVector3;
  color: string;
  metalness?: number;
  roughness?: number;
  emissive?: string;
  label?: string;
  interactionPrompt?: string;
  interactionRadius?: number;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
}

export type WaterMode = "ocean" | "lake" | "river" | "rain-ground";

export interface WorldWaterSpec {
  enabled: boolean;
  mode?: WaterMode;
  levelY: number;
  size: number;
  deepColor: string;
  shallowColor: string;
  foamColor?: string;
  waveHeight: number;
  waveSpeed: number;
  flowDirection?: { x: number; z: number };
  flowSpeed?: number;
  opacity: number;
  fresnelPower?: number;
  planarReflection?: boolean;
  rainIntensity?: number;
}

export interface WorldSceneManifest {
  skyColor: string;
  fogColor?: string;
  ambientIntensity: number;
  spawnPoint: SceneVector3;
  cameraTarget: SceneVector3;
  modelAssetUrl?: string;
  bounds?: WorldBounds;
  water?: WorldWaterSpec;
  /** Versioned M1 multi-waterbody definitions aligned with @world/types. */
  waterBodies?: WaterBodyDefinition[];
  primitives: ScenePrimitiveSpec[];
}

export interface PerformanceBudget {
  maxDrawCalls: number;
  maxTriangles: number;
  maxTextureMemoryMb: number;
  maxPayloadMb: number;
}

export const DEFAULT_PERFORMANCE_BUDGET: PerformanceBudget = {
  maxDrawCalls: 150,
  maxTriangles: 250_000,
  maxTextureMemoryMb: 128,
  maxPayloadMb: 25,
};

export interface CreatorPublicSummary {
  id: string;
  handle: string;
  displayName: string;
  bio?: string;
  avatarUrl?: string;
  verified?: boolean;
}

export interface WorldSummary {
  id: string;
  slug?: string;
  creatorId: string;
  title: string;
  summary?: string;
  description?: string;
  category?: string;
  tags?: string[];
  thumbnailUrl?: string;
  visibility: WorldVisibility;
  status: WorldStatus;
  creator?: CreatorPublicSummary;
  visitCount?: number;
  featured?: boolean;
  publishedAt?: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface WorldDetail extends WorldSummary {
  createdAt?: string;
  creator?: CreatorPublicSummary;
  sceneManifest?: WorldSceneManifest;
  performanceBudget?: PerformanceBudget;
  assetIds?: string[];
}

export interface PaginatedWorldsResponse {
  data: WorldSummary[];
  nextCursor: string | null;
}

export interface ApiErrorPayload {
  statusCode: number;
  code: string;
  message: string;
  requestId?: string;
}

export type ActionPrimitiveType =
  | "moveTo"
  | "rotateTo"
  | "lookAt"
  | "playAnimation"
  | "stopAnimation"
  | "cameraMove"
  | "cameraFocus"
  | "cameraPreset"
  | "triggerObject"
  | "setLight"
  | "showSubtitle"
  | "wait";

export interface ActionStep {
  id: string;
  type: ActionPrimitiveType;
  label?: string;
  targetId?: string;
  position?: SceneVector3;
  rotationY?: number;
  animationName?: string;
  loop?: boolean;
  durationMs?: number;
  text?: string;
  intensity?: number;
  preset?: "overview" | "closeup" | "first-person";
  parallel?: boolean;
}

export interface ActionPlan {
  version: "1.0";
  worldId: string;
  title: string;
  sourceText: string;
  steps: ActionStep[];
  warnings: string[];
  compiledAt: string;
}
