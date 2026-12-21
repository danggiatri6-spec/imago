/**
 * Lightweight global showcase environment presets mounted directly onto an existing THREE.Scene.
 * - 4 presets: Sunny Meadow, Coastal Water (procedural water shader), Dusk / Night, Minimal Studio
 * - Circular ground mesh with smooth edge-fade alpha shader + THREE.FogExp2 for infinite horizon
 * - Optional HDRI environment maps pointing to R2 public directory `/public-env/`
 */

import * as THREE from "three";

export type ShowcaseEnvPresetId = "sunny-meadow" | "coastal-water" | "dusk-night" | "minimal-studio";

export interface ShowcaseEnvPresetMeta {
  id: ShowcaseEnvPresetId;
  labelZh: string;
  labelEn: string;
  hdriPath: string;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  groundInnerColor: number;
  groundOuterColor: number;
  sunColor: number;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  isWater?: boolean;
}

export const SHOWCASE_ENV_PRESETS: readonly ShowcaseEnvPresetMeta[] = [
  {
    id: "sunny-meadow",
    labelZh: "阳光草地",
    labelEn: "Sunny Meadow",
    hdriPath: "/public-env/sunny_meadow_1k.hdr",
    skyColor: 0xdbeafe,
    fogColor: 0xdbeafe,
    fogDensity: 0.011,
    groundInnerColor: 0x7c8f73,
    groundOuterColor: 0xb9c7b4,
    sunColor: 0xfff8e7,
    sunIntensity: 2.2,
    sunPosition: [18, 28, 16],
    hemiSky: 0xdbeafe,
    hemiGround: 0x5c6654,
    hemiIntensity: 0.9,
  },
  {
    id: "coastal-water",
    labelZh: "海滨水景",
    labelEn: "Coastal Water",
    hdriPath: "/public-env/coastal_water_1k.hdr",
    skyColor: 0xcbd5e1,
    fogColor: 0xcbd5e1,
    fogDensity: 0.013,
    groundInnerColor: 0x1e3a5f,
    groundOuterColor: 0x64748b,
    sunColor: 0xf8fafc,
    sunIntensity: 2.0,
    sunPosition: [-16, 22, 20],
    hemiSky: 0xe2e8f0,
    hemiGround: 0x1e293b,
    hemiIntensity: 0.85,
    isWater: true,
  },
  {
    id: "dusk-night",
    labelZh: "黄昏 / 夜景",
    labelEn: "Dusk / Night",
    hdriPath: "/public-env/dusk_night_1k.hdr",
    skyColor: 0x0f172a,
    fogColor: 0x0f172a,
    fogDensity: 0.018,
    groundInnerColor: 0x1e293b,
    groundOuterColor: 0x0f172a,
    sunColor: 0xfdba74,
    sunIntensity: 1.25,
    sunPosition: [-22, 10, -14],
    hemiSky: 0x334155,
    hemiGround: 0x090d16,
    hemiIntensity: 0.65,
  },
  {
    id: "minimal-studio",
    labelZh: "极简摄影棚",
    labelEn: "Minimal Studio",
    hdriPath: "/public-env/minimal_studio_1k.hdr",
    skyColor: 0x141416,
    fogColor: 0x141416,
    fogDensity: 0.015,
    groundInnerColor: 0x222226,
    groundOuterColor: 0x141416,
    sunColor: 0xffffff,
    sunIntensity: 2.1,
    sunPosition: [12, 20, 14],
    hemiSky: 0xf4f4f5,
    hemiGround: 0x18181b,
    hemiIntensity: 0.75,
  },
];

const GROUND_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GROUND_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uInnerColor;
  uniform vec3 uOuterColor;
  uniform float uRadius;
  uniform float uTime;
  uniform float uIsWater;
  uniform float uGridOpacity;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    float dist = length(vWorldPos.xz);
    float normDist = clamp(dist / uRadius, 0.0, 1.0);

    // Smooth circular edge fade for infinite horizon blending with FogExp2
    float alpha = 1.0 - smoothstep(0.55, 1.0, normDist);
    if (alpha <= 0.002) discard;

    vec3 baseCol = mix(uInnerColor, uOuterColor, smoothstep(0.0, 0.9, normDist));

    if (uIsWater > 0.5) {
      // Lightweight procedural water ripples + specular shimmer
      float w1 = sin(vWorldPos.x * 0.65 + uTime * 1.4) * cos(vWorldPos.z * 0.55 - uTime * 1.1);
      float w2 = sin((vWorldPos.x + vWorldPos.z) * 0.9 - uTime * 1.9);
      float ripple = (w1 + w2 * 0.6) * 0.5;
      baseCol += vec3(0.06, 0.09, 0.13) * ripple;
      float foam = smoothstep(0.72, 0.95, abs(ripple)) * (1.0 - normDist);
      baseCol += vec3(0.18, 0.22, 0.28) * foam;
    } else if (uGridOpacity > 0.01) {
      // Subtle architectural radial/cartesian floor grid
      vec2 grid = abs(fract(vWorldPos.xz - 0.5) - 0.5) / fwidth(vWorldPos.xz);
      float line = 1.0 - min(min(grid.x, grid.y), 1.0);
      baseCol = mix(baseCol, baseCol + vec3(0.14), line * uGridOpacity * (1.0 - normDist));
    }

    gl_FragColor = vec4(baseCol, alpha);
  }
`;

export class EnvironmentManager {
  private readonly scene: THREE.Scene;
  private readonly renderer?: THREE.WebGLRenderer;
  private readonly publicEnvBaseUrl: string;
  private readonly group = new THREE.Group();
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly groundMaterial: THREE.ShaderMaterial;
  private readonly groundMesh: THREE.Mesh;
  private activePreset: ShowcaseEnvPresetId = "minimal-studio";
  private prevBackground: THREE.Color | THREE.Texture | THREE.CubeTexture | null = null;
  private prevFog: THREE.Fog | THREE.FogExp2 | null = null;
  private attached = false;
  private disposed = false;

  constructor(scene: THREE.Scene, renderer?: THREE.WebGLRenderer, publicEnvBaseUrl = "") {
    this.scene = scene;
    this.renderer = renderer;
    this.publicEnvBaseUrl = publicEnvBaseUrl.replace(/\/+$/, "");
    this.group.name = "imago-showcase-environment";

    this.sunLight = new THREE.DirectionalLight(0xffffff, 2.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.group.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight(0xf4f4f5, 0x18181b, 0.8);
    this.group.add(this.hemiLight);

    const radius = 90;
    const groundGeo = new THREE.CircleGeometry(radius, 96);
    groundGeo.rotateX(-Math.PI / 2);

    this.groundMaterial = new THREE.ShaderMaterial({
      vertexShader: GROUND_VERTEX_SHADER,
      fragmentShader: GROUND_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uInnerColor: { value: new THREE.Color(0x222226) },
        uOuterColor: { value: new THREE.Color(0x141416) },
        uRadius: { value: radius },
        uTime: { value: 0 },
        uIsWater: { value: 0 },
        uGridOpacity: { value: 0.25 },
      },
    });

    this.groundMesh = new THREE.Mesh(groundGeo, this.groundMaterial);
    this.groundMesh.position.y = -0.004;
    this.groundMesh.receiveShadow = true;
    this.group.add(this.groundMesh);
  }

  public getPreset(): ShowcaseEnvPresetId {
    return this.activePreset;
  }

  public attach(initialPreset: ShowcaseEnvPresetId = "minimal-studio"): void {
    if (!this.attached) {
      this.prevBackground = this.scene.background;
      this.prevFog = this.scene.fog;
      this.scene.add(this.group);
      this.attached = true;
    }
    this.applyPreset(initialPreset);
  }

  public detach(): void {
    if (!this.attached) return;
    this.scene.remove(this.group);
    this.scene.background = this.prevBackground;
    this.scene.fog = this.prevFog;
    this.attached = false;
  }

  public applyPreset(presetId: ShowcaseEnvPresetId): void {
    const preset = SHOWCASE_ENV_PRESETS.find((p) => p.id === presetId) ?? SHOWCASE_ENV_PRESETS[3]!;
    this.activePreset = preset.id;

    this.scene.background = new THREE.Color(preset.skyColor);
    this.scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);

    this.sunLight.color.setHex(preset.sunColor);
    this.sunLight.intensity = preset.sunIntensity;
    this.sunLight.position.set(...preset.sunPosition);

    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity;

    this.groundMaterial.uniforms.uInnerColor!.value.setHex(preset.groundInnerColor);
    this.groundMaterial.uniforms.uOuterColor!.value.setHex(preset.groundOuterColor);
    this.groundMaterial.uniforms.uIsWater!.value = preset.isWater ? 1.0 : 0.0;
    this.groundMaterial.uniforms.uGridOpacity!.value = preset.id === "minimal-studio" ? 0.35 : preset.isWater ? 0.0 : 0.12;

    void this.tryLoadPublicHdri(preset.hdriPath);
  }

  private async tryLoadPublicHdri(hdriPath: string): Promise<void> {
    if (!this.renderer || this.disposed) return;
    const url = `${this.publicEnvBaseUrl}${hdriPath}`;
    try {
      const head = await fetch(url, { method: "HEAD" });
      if (!head.ok || this.disposed) return;
      const { RGBELoader } = await import("three/examples/jsm/loaders/RGBELoader.js");
      const loader = new RGBELoader();
      const hdrTex = await loader.loadAsync(url);
      if (this.disposed) {
        hdrTex.dispose();
        return;
      }
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envRT = pmrem.fromEquirectangular(hdrTex);
      this.scene.environment = envRT.texture;
      hdrTex.dispose();
      pmrem.dispose();
    } catch {
      // Public HDRI optional: fallback smoothly to procedural directional + hemisphere lighting
    }
  }

  public update(deltaSeconds: number): void {
    if (!this.attached || this.disposed) return;
    this.groundMaterial.uniforms.uTime!.value += deltaSeconds;
  }

  public dispose(): void {
    this.disposed = true;
    this.detach();
    this.groundMesh.geometry.dispose();
    this.groundMaterial.dispose();
  }
}
