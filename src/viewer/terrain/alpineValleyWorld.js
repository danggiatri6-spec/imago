import * as THREE from 'three';

function createNoise(seed) {
        let s = seed >>> 0;
        function rand() {
          s = (s * 1664525 + 1013904223) >>> 0;
          return s / 4294967296;
        }
        const perm = new Uint8Array(512);
        const p = new Uint8Array(256);
        for (let i = 0; i < 256; i++) p[i] = i;
        for (let i = 255; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          const tmp = p[i]; p[i] = p[j]; p[j] = tmp;
        }
        for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

        const grad2 = [
          [1, 1], [-1, 1], [1, -1], [-1, -1],
          [1, 0], [-1, 0], [0, 1], [0, -1]
        ];

        function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
        function lerp(a, b, t) { return a + t * (b - a); }

        function noise2D(x, y) {
          const X = Math.floor(x) & 255;
          const Y = Math.floor(y) & 255;
          const xf = x - Math.floor(x);
          const yf = y - Math.floor(y);
          const u = fade(xf);
          const v = fade(yf);

          const aa = perm[perm[X] + Y] & 7;
          const ab = perm[perm[X] + Y + 1] & 7;
          const ba = perm[perm[X + 1] + Y] & 7;
          const bb = perm[perm[X + 1] + Y + 1] & 7;

          const x1 = lerp(
            grad2[aa][0] * xf + grad2[aa][1] * yf,
            grad2[ba][0] * (xf - 1) + grad2[ba][1] * yf,
            u
          );
          const x2 = lerp(
            grad2[ab][0] * xf + grad2[ab][1] * (yf - 1),
            grad2[bb][0] * (xf - 1) + grad2[bb][1] * (yf - 1),
            u
          );
          return lerp(x1, x2, v);
        }

        function fbm(x, y, octaves) {
          let val = 0, amp = 0.5, freq = 1;
          for (let i = 0; i < octaves; i++) {
            val += amp * noise2D(x * freq, y * freq);
            freq *= 2.02;
            amp *= 0.5;
          }
          return val;
        }

        function ridged(x, y, octaves) {
          let val = 0, amp = 0.55, freq = 1, weight = 1;
          for (let i = 0; i < octaves; i++) {
            let n = 1.0 - Math.abs(noise2D(x * freq, y * freq));
            n = n * n * weight;
            weight = Math.min(1, Math.max(0, n * 1.8));
            val += n * amp;
            freq *= 2.12;
            amp *= 0.48;
          }
          return val;
        }

        return { noise2D, fbm, ridged, rand };
      }

      // =========================================================
      
// 3. 场景常量与 64×64m 建房平整用地参数（1 单位 = 1 米）
      // =========================================================
      const WORLD_SIZE = 620;
      const TERRAIN_SEGMENTS = 210;
      const WATER_LEVEL = 0.0;
      const MAX_SHADER_RIVER_ROCKS = 24;

      const PLOT_SIZE = 64;          // 至少可建 64×64 平方米房子
      const PLOT_FLAT_HALF = 40;     // 实际绝对平整草坪核心为 80×80 米（留出 8 米宽四周院落缓冲）
      const PLOT_ELEVATION = 3.2;    // 平整草坪绝对标高（高于河面 3.2 米）
      let plotCenterX = -68;
      let plotCenterZ = 18;

      let currentSeed = 202612;
      let noiseGen = createNoise(currentSeed);
      let riverPhase1 = 0.15;
      let riverPhase2 = 1.1;

      const state = {
        timeOfDay: 9.5,
        fogDensity: 0.0013,
        mountainMist: 1.2,
        waterSpeed: 1.0,
        windStrength: 1.0,
        season: 'summer',
        autoDayCycle: false,
        showBirds: true,
        showPlotGuide: false,
        autoCruise: true,
        cruiseAngle: 0.22
      };

      const SEASON_CONFIG = {
        spring: {
          label: '初春 · 嫩绿',
          grassTint: new THREE.Color(1.06, 1.15, 0.90),
          grassBladeTint: new THREE.Color(1.08, 1.16, 0.88),
          snowLine: 72.0,
          valleySnow: 0.0,
          cypressCol: new THREE.Color(0xdcf0d4),
          pineCol: new THREE.Color(0xe4f4da),
          birchCol: new THREE.Color(0xd2f4ae),
          showFlowers: true,
          particleColor: new THREE.Color(0xffe4ec),
          particleSize: 0.65,
          particleOpacity: 0.72,
          particleFallSpeed: 2.2,
          particleCountRatio: 0.55
        },
        summer: {
          label: '盛夏 · 苍翠',
          grassTint: new THREE.Color(1.00, 1.00, 1.00),
          grassBladeTint: new THREE.Color(1.00, 1.00, 1.00),
          snowLine: 84.0,
          valleySnow: 0.0,
          cypressCol: new THREE.Color(0xffffff),
          pineCol: new THREE.Color(0xffffff),
          birchCol: new THREE.Color(0xffffff),
          showFlowers: true,
          particleColor: new THREE.Color(0xfff8dc),
          particleSize: 0.42,
          particleOpacity: 0.28,
          particleFallSpeed: 0.6,
          particleCountRatio: 0.25
        },
        autumn: {
          label: '深秋 · 金林',
          grassTint: new THREE.Color(1.28, 0.96, 0.60),
          grassBladeTint: new THREE.Color(1.34, 0.96, 0.54),
          snowLine: 68.0,
          valleySnow: 0.0,
          cypressCol: new THREE.Color(0xdad0b4),
          pineCol: new THREE.Color(0xe0d2ae),
          birchCol: new THREE.Color(0xffbe4f),
          showFlowers: false,
          particleColor: new THREE.Color(0xf59e0b),
          particleSize: 0.82,
          particleOpacity: 0.85,
          particleFallSpeed: 3.4,
          particleCountRatio: 0.75
        },
        winter: {
          label: '寒冬 · 银装',
          grassTint: new THREE.Color(0.86, 0.92, 0.98),
          grassBladeTint: new THREE.Color(0.88, 0.94, 1.02),
          snowLine: 2.0,
          valleySnow: 0.90,
          cypressCol: new THREE.Color(0xc2d8e4),
          pineCol: new THREE.Color(0xcadce6),
          birchCol: new THREE.Color(0xdce8f0),
          showFlowers: false,
          particleColor: new THREE.Color(0xf8fafc),
          particleSize: 0.95,
          particleOpacity: 0.90,
          particleFallSpeed: 5.5,
          particleCountRatio: 1.0
        }
      };

      const treeWindUniforms = {
        uWindTime: { value: 0 },
        uWindStrength: { value: 1.0 }
      };

      const seasonShaderUniforms = {
        uSpringMix: { value: 0.0 },
        uAutumnMix: { value: 0.0 },
        uWinterSnow: { value: 0.0 }
      };

      // 岩石顶部冬季积雪与秋季暖苔着色器挂钩（适用于所有山脚巨石、山坡岩石与河中礁石）
      function attachRockSnowShader(mat) {
        mat.onBeforeCompile = shader => {
          shader.uniforms.uWinterSnow = seasonShaderUniforms.uWinterSnow;
          shader.uniforms.uAutumnMix = seasonShaderUniforms.uAutumnMix;
          shader.vertexShader = 'varying vec3 vRockWorldNorm;\nvarying vec3 vRockWorldPos;\n' + shader.vertexShader;
          shader.vertexShader = shader.vertexShader.replace(
            '#include <beginnormal_vertex>',
            `#include <beginnormal_vertex>
            #ifdef USE_INSTANCING
              vRockWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
            #else
              vRockWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
            #endif`
          );
          shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            #ifdef USE_INSTANCING
              vRockWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
            #else
              vRockWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            #endif`
          );
          shader.fragmentShader = 'uniform float uWinterSnow;\nuniform float uAutumnMix;\nvarying vec3 vRockWorldNorm;\nvarying vec3 vRockWorldPos;\n' + shader.fragmentShader;
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            float rNoise = sin(vRockWorldPos.x * 0.55 + vRockWorldPos.z * 0.42) * cos(vRockWorldPos.z * 0.68 - vRockWorldPos.y * 0.45);
            float wetWaterline = 1.0 - smoothstep(-0.15, 1.35, vRockWorldPos.y);
            // 涉水区物理变暗（水膜吸收散射光）
            diffuseColor.rgb *= mix(1.0, 0.52, wetWaterline);
            if (uAutumnMix > 0.01) {
              float mossArea = smoothstep(0.45, 0.85, vRockWorldNorm.y) * uAutumnMix;
              diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 0.96, 0.72), mossArea * 0.65);
            }
            float pbrSnowCap = 0.0;
            if (uWinterSnow > 0.01) {
              pbrSnowCap = smoothstep(0.30, 0.70, vRockWorldNorm.y + rNoise * 0.22) * uWinterSnow * (1.0 - wetWaterline * 0.85);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0), pbrSnowCap * 0.94);
            }`
          );
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            // PBR 粗糙度动态调制：涉水岸石呈现湿润镜面高光(roughness 0.16)，积雪呈柔和细闪(0.60)
            roughnessFactor = mix(roughnessFactor, 0.16, wetWaterline * 0.92);
            roughnessFactor = mix(roughnessFactor, 0.60, pbrSnowCap * 0.85);`
          );
        };
      }

      // 高精度劈裂花岗岩几何体生成器（多组天然节理切面 + 锐利岩棱 + 层理台阶 + 底部暗影/顶部青苔顶点色）
      function createSculptedRockGeometry(seedVal, detailLevel, withMoss) {
        let rRng = (seedVal >>> 0) || 13579;
        const rRand = () => { rRng = (rRng * 1664525 + 1013904223) >>> 0; return rRng / 4294967296; };

        const planes = [];
        for (let p = 0; p < 12; p++) {
          const theta = rRand() * Math.PI * 2;
          const phi = Math.acos(2 * rRand() - 1);
          planes.push({
            nx: Math.sin(phi) * Math.cos(theta),
            ny: Math.cos(phi),
            nz: Math.sin(phi) * Math.sin(theta),
            dist: 0.66 + rRand() * 0.34,
            sharp: 0.42 + rRand() * 0.38
          });
        }

        const geo = new THREE.IcosahedronGeometry(1.0, detailLevel);
        const pos = geo.attributes.position;
        const cols = new Float32Array(pos.count * 3);

        for (let i = 0; i < pos.count; i++) {
          let vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);

          for (let p = 0; p < planes.length; p++) {
            const pl = planes[p];
            const dot = vx * pl.nx + vy * pl.ny + vz * pl.nz;
            if (dot > pl.dist) {
              const push = (dot - pl.dist) * pl.sharp;
              vx -= pl.nx * push;
              vy -= pl.ny * push;
              vz -= pl.nz * push;
            }
          }

          const r1 = 1.0 - Math.abs(Math.sin(vx * 3.4 + vz * 2.8 + seedVal * 0.01));
          const r2 = Math.cos(vy * 4.6 - vx * 2.5 + vz * 2.1) * 0.07;
          const ledge = Math.sin(vy * 5.2 + vx * 1.4) * 0.045;
          const scale = 0.90 + r1 * 0.14 + r2 + ledge;
          vx *= scale;
          vz *= scale;
          vy = vy < 0 ? vy * 0.72 * scale : vy * 0.98 * scale;
          pos.setXYZ(i, vx, vy, vz);

          const baseAO = Math.max(0.42, Math.min(1.0, (vy + 0.88) * 0.78));
          const creviceDark = 0.84 + r1 * 0.22;
          const topMoss = withMoss ? Math.max(0, Math.min(1, (vy - 0.34) * 1.45)) : 0;
          const cr = (0.76 * (1 - topMoss * 0.45) + 0.26 * topMoss * 0.45) * baseAO * creviceDark;
          const cg = (0.78 * (1 - topMoss * 0.32) + 0.40 * topMoss * 0.32) * baseAO * creviceDark;
          const cb = (0.81 * (1 - topMoss * 0.52) + 0.22 * topMoss * 0.52) * baseAO * creviceDark;
          cols[i * 3] = cr;
          cols[i * 3 + 1] = cg;
          cols[i * 3 + 2] = cb;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        // IcosahedronGeometry 为非索引网格，直接 computeVertexNormals 会产生明显硬三角面；
        // 这里按空间顶点位置焊接平均法线，彻底消除三角面棱痕，同时保留自然岩块起伏与凹凸贴图细节
        geo.computeVertexNormals();
        const nAttr = geo.attributes.normal;
        const smoothMap = new Map();
        for (let i = 0; i < pos.count; i++) {
          const key = Math.round(pos.getX(i) * 500) + ',' + Math.round(pos.getY(i) * 500) + ',' + Math.round(pos.getZ(i) * 500);
          let acc = smoothMap.get(key);
          if (!acc) {
            acc = [0, 0, 0];
            smoothMap.set(key, acc);
          }
          acc[0] += nAttr.getX(i);
          acc[1] += nAttr.getY(i);
          acc[2] += nAttr.getZ(i);
        }
        for (let i = 0; i < pos.count; i++) {
          const key = Math.round(pos.getX(i) * 500) + ',' + Math.round(pos.getY(i) * 500) + ',' + Math.round(pos.getZ(i) * 500);
          const acc = smoothMap.get(key);
          const len = Math.hypot(acc[0], acc[1], acc[2]) || 1;
          nAttr.setXYZ(i, acc[0] / len, acc[1] / len, acc[2] / len);
        }
        nAttr.needsUpdate = true;
        return geo;
      }

      // 树木风力摇晃 + 四季鲜明叶色变换 + 冬季枝冠厚积雪着色器
      function attachTreeWindSway(mat, isLeaf, seasonMode) {
        mat.onBeforeCompile = shader => {
          shader.uniforms.uWindTime = treeWindUniforms.uWindTime;
          shader.uniforms.uWindStrength = treeWindUniforms.uWindStrength;
          shader.uniforms.uSpringMix = seasonShaderUniforms.uSpringMix;
          shader.uniforms.uAutumnMix = seasonShaderUniforms.uAutumnMix;
          shader.uniforms.uWinterSnow = seasonShaderUniforms.uWinterSnow;

          const leafVaryings = isLeaf
            ? 'varying vec3 vLeafWorldNorm;\nvarying vec2 vTreeSeedXZ;\nvarying float vLeafH;\n'
            : 'varying vec3 vBarkWorldNorm;\n';
          shader.vertexShader = 'uniform float uWindTime;\nuniform float uWindStrength;\n' + leafVaryings + shader.vertexShader;

          const flutterCode = isLeaf
            ? `
            float flutter = sin(uWindTime * (4.2 + uWindStrength * 1.4) + position.x * 0.9 + position.y * 0.65 + instXZ.x * 0.22)
                          * 0.18 * uWindStrength * clamp(position.y / 7.0, 0.25, 1.25);
            transformed.x += flutter;
            transformed.z += flutter * 0.65;
            vTreeSeedXZ = instXZ;
            vLeafH = clamp(position.y / 18.0, 0.0, 1.2);
            #ifdef USE_INSTANCING
              vLeafWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
            #else
              vLeafWorldNorm = normalize(mat3(modelMatrix) * normal);
            #endif`
            : `
            #ifdef USE_INSTANCING
              vBarkWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
            #else
              vBarkWorldNorm = normalize(mat3(modelMatrix) * normal);
            #endif`;

          shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float treeH = clamp(position.y / 16.0, 0.0, 1.5);
            float bend = pow(treeH, 1.55) * uWindStrength;
            #ifdef USE_INSTANCING
              vec2 instXZ = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
            #else
              vec2 instXZ = vec2(0.0);
            #endif
            float windFreq = 1.65 + uWindStrength * 0.45;
            float gust = sin(uWindTime * windFreq + instXZ.x * 0.042 + instXZ.y * 0.030)
                       + 0.48 * cos(uWindTime * (windFreq * 1.65) - instXZ.x * 0.085 + instXZ.y * 0.05);
            float gustZ = cos(uWindTime * (windFreq * 0.88) + instXZ.y * 0.048 - instXZ.x * 0.025);
            float swayX = (gust * 0.82 + uWindStrength * 0.34) * bend;
            float swayZ = (gustZ * 0.42 + uWindStrength * 0.14) * bend;
            transformed.x += swayX;
            transformed.z += swayZ;
            transformed.y -= abs(swayX) * 0.10 * treeH;` + flutterCode
          );

          if (isLeaf) {
            shader.fragmentShader = 'uniform float uSpringMix;\nuniform float uAutumnMix;\nuniform float uWinterSnow;\nvarying vec3 vLeafWorldNorm;\nvarying vec2 vTreeSeedXZ;\nvarying float vLeafH;\n' + shader.fragmentShader;
            const isDeciduous = (seasonMode === 'birch' || seasonMode === 'larch');
            const autumnBody = seasonMode === 'birch'
              ? `
              vec3 autCol = mix(vec3(0.98, 0.72, 0.12), vec3(0.86, 0.32, 0.07), smoothstep(0.25, 0.85, treeHash));
              diffuseColor.rgb = mix(diffuseColor.rgb, autCol * (0.68 + 0.55 * luma), uAutumnMix * 0.94);`
              : (seasonMode === 'larch'
                ? `
              // 欧洲落叶松秋季整株转为阿尔卑斯标志性的灿烂金黄与暖琥珀色
              vec3 larchGold = mix(vec3(0.96, 0.70, 0.12), vec3(0.84, 0.44, 0.08), smoothstep(0.15, 0.88, treeHash));
              diffuseColor.rgb = mix(diffuseColor.rgb, larchGold * (0.62 + 0.72 * luma), uAutumnMix * 0.94);`
                : `
              vec3 autEvergreen = diffuseColor.rgb * vec3(1.16, 0.98, 0.76);
              diffuseColor.rgb = mix(diffuseColor.rgb, autEvergreen, uAutumnMix * 0.78);`);

            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <map_fragment>',
              `#include <map_fragment>
              float treeHash = fract(sin(dot(vTreeSeedXZ, vec2(12.9898, 78.233))) * 43758.5453);
              float treeHash2 = fract(sin(dot(vTreeSeedXZ, vec2(39.346, 11.135))) * 24634.6345);
              float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
              vec3 coolPineTint = vec3(0.76, 0.94, 0.96);
              vec3 warmOliveTint = vec3(1.14, 1.08, 0.78);
              vec3 richEmeraldTint = vec3(0.92, 1.06, 0.86);
              vec3 treeHueVar = treeHash2 < 0.5
                ? mix(coolPineTint, richEmeraldTint, treeHash2 * 2.0)
                : mix(richEmeraldTint, warmOliveTint, (treeHash2 - 0.5) * 2.0);
              float crownSunDepth = clamp(vLeafWorldNorm.y * 0.55 + vLeafH * 0.55, 0.0, 1.0);
              vec3 depthGrad = mix(vec3(0.68, 0.76, 0.82), vec3(1.16, 1.20, 0.96), crownSunDepth);
              diffuseColor.rgb *= treeHueVar * depthGrad;
              if (uSpringMix > 0.01) {
                vec3 springShoot = ${isDeciduous ? 'vec3(0.56, 0.82, 0.24)' : 'vec3(0.28, 0.54, 0.20)'};
                diffuseColor.rgb = mix(diffuseColor.rgb, springShoot * (0.65 + 0.65 * luma), uSpringMix * (${isDeciduous ? '0.52' : '0.36'} + 0.28 * vLeafH));
              }
              if (uAutumnMix > 0.01) {
                ${autumnBody}
              }
              if (uWinterSnow > 0.01) {
                diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.88, 0.95), uWinterSnow * 0.55);
                float leafSnow = smoothstep(0.16, 0.62, vLeafWorldNorm.y + (treeHash - 0.5) * 0.18 + vLeafH * 0.14) * uWinterSnow;
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0), leafSnow * 0.92);
              }`
            );
          } else {
            // 冬季落叶露枝与常绿树干朝上面自然覆一层薄霜积雪
            shader.fragmentShader = 'uniform float uWinterSnow;\nvarying vec3 vBarkWorldNorm;\n' + shader.fragmentShader;
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <map_fragment>',
              `#include <map_fragment>
              if (uWinterSnow > 0.01) {
                float barkSnow = smoothstep(0.38, 0.80, vBarkWorldNorm.y) * uWinterSnow;
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 1.0), barkSnow * 0.82);
              }`
            );
          }
        };
      }

      // =========================================================
      // 4. 地形高度函数（含 80×80m 绝对平整山脚河畔建房草地 + 河谷 + 雪山）
      // =========================================================
      function getRiverCenterX(z) {
        return Math.sin(z * 0.011 + riverPhase1) * 52 + Math.cos(z * 0.005 + riverPhase2) * 26;
      }

      function updatePlotCenter() {
        plotCenterZ = 18;
        // 放置在加宽后河道西侧紧邻河岸的山脚开阔处（河心向左 94 米，河面更开阔大气）
        plotCenterX = getRiverCenterX(plotCenterZ) - 94;
      }

      // 计算建房平整台地融合权重：核心 80×80m 内严格为 1.0，向外 42m 平滑过渡到 0.0
      function getFlatPlotBlend(x, z) {
        const dx = Math.max(0, Math.abs(x - plotCenterX) - PLOT_FLAT_HALF);
        const dz = Math.max(0, Math.abs(z - plotCenterZ) - PLOT_FLAT_HALF);
        const distOut = Math.hypot(dx, dz);
        const t = Math.max(0, Math.min(1, 1.0 - distOut / 44.0));
        return t * t * (3.0 - 2.0 * t);
      }

      function getTerrainHeight(x, z) {
        const rx = getRiverCenterX(z);
        const distToRiver = Math.abs(x - rx);

        // 中央偏北的高山湖泊
        const lakeDist = Math.hypot((x - getRiverCenterX(-65)) * 0.88, (z + 65) * 0.65);
        const lakeInfluence = Math.exp(-(lakeDist * lakeDist) / (54 * 54));

        // 平地前方河段（z ≈ -40 ~ +90）自然拓宽为宏阔大江（宽约 44~56 米），上下游平滑衔接
        const meadowRiverBroaden = Math.exp(-Math.pow((z - 18) / 95, 2)) * 18;
        const riverWidth = 28 + 7 * Math.sin(z * 0.016 + riverPhase2) + meadowRiverBroaden + lakeInfluence * 26;
        const flatBlend = getFlatPlotBlend(x, z);

        // 平滑河谷剖面
        const valleySpread = riverWidth * 2.4 + 48 + flatBlend * 55;
        const valleyT = Math.min(1.0, Math.max(0.0, (distToRiver - riverWidth * 0.5) / valleySpread));
        const valleySmooth = valleyT * valleyT * (3.0 - 2.0 * valleyT);

        // 山脊分形 + 微地貌起伏
        const nx = x * 0.0049;
        const nz = z * 0.0049;
        const warpX = noiseGen.fbm(nx + 4.1, nz + 1.7, 3) * 0.45;
        const warpZ = noiseGen.fbm(nx - 2.3, nz + 5.9, 3) * 0.45;

        const ridge = noiseGen.ridged(nx + warpX, nz + warpZ, 5);
        const subRidge = noiseGen.ridged(nx * 2.3 - 1.5, nz * 2.3 + 2.2, 3) * 14;
        const rolling = (noiseGen.fbm(x * 0.009, z * 0.009, 4) + 0.5) * 0.5;
        const detail = noiseGen.fbm(x * 0.036, z * 0.036, 3) * 2.4;

        const northBias = Math.max(0, (-z + 75) / (WORLD_SIZE * 0.62));
        const sideDist = Math.abs(x) / (WORLD_SIZE * 0.46);
        const rimBoost = (Math.pow(Math.max(0, sideDist - 0.20), 1.45) * 52 + Math.pow(northBias, 1.35) * 58);

        // 平地西侧与北侧紧邻的主峰群适度拔高，让平地旁直接呈现出“绿林 -> 灰岩 -> 白雪顶”清晰三层山景
        const westOfPlot = Math.max(0, (plotCenterX - PLOT_FLAT_HALF - 12 - x) / 110);
        const northOfPlot = Math.max(0, (plotCenterZ - PLOT_FLAT_HALF - 10 - z) / 120);
        const backdropPeak = (Math.pow(Math.min(1.4, westOfPlot), 1.35) * 42 + Math.pow(Math.min(1.4, northOfPlot), 1.35) * 38) * (0.55 + 0.65 * ridge);

        let mountainH = (ridge * 46 + subRidge * 0.72 + rolling * 12 + rimBoost * 0.65 + backdropPeak * 0.68) * valleySmooth + detail * valleySmooth;

        const riverBed = -6.8 * Math.exp(-(distToRiver * distToRiver) / (riverWidth * riverWidth * 0.55));
        const lakeBed = -8.0 * lakeInfluence;
        const bed = Math.min(riverBed, lakeBed);

        const bankHeight = 2.6 * (1.0 - Math.exp(-(distToRiver * distToRiver) / (riverWidth * riverWidth * 1.55)));
        let naturalH = bed + bankHeight * (1.0 - lakeInfluence * 0.72) + mountainH;

        // 80×80m 山脚河畔开阔草地：保留柔和微小的自然起伏（约 ±0.55m 缓坡），不死平且依然宽敞宜建房
        const plotUndulation =
          Math.sin((x - plotCenterX) * 0.055 + 0.6) * Math.cos((z - plotCenterZ) * 0.048 - 0.3) * 0.42 +
          noiseGen.fbm(x * 0.024 + 3.1, z * 0.024 - 1.7, 2) * 0.38;
        const meadowTargetH = PLOT_ELEVATION + plotUndulation;
        let h = naturalH * (1.0 - flatBlend) + meadowTargetH * flatBlend;

        const maxR = WORLD_SIZE * 0.49;
        const radial = Math.max(Math.abs(x), Math.abs(z));
        if (radial > maxR * 0.88) {
          const fadeOut = 1.0 - Math.min(1, (radial - maxR * 0.88) / (maxR * 0.12));
          h = h * fadeOut + (-2.0) * (1.0 - fadeOut);
        }

        return h;
      }

      // =========================================================
      

let _heightInit = false;
export function sampleAlpineValleyLocalHeight(localX, localZ) {
  if (!_heightInit) {
    noiseGen = createNoise(202612);
    riverPhase1 = noiseGen.rand() * Math.PI * 2;
    riverPhase2 = noiseGen.rand() * Math.PI * 2;
    updatePlotCenter();
    _heightInit = true;
  }
  return getTerrainHeight(localX + plotCenterX, localZ + plotCenterZ) - PLOT_ELEVATION;
}

export function createAlpineValleyWorld() {
// 2. 照片级自然贴图生成（低饱和自然色板 + 512px 多层植物纹理）
      // =========================================================
      function createSeamlessTexture(size, generator) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const img = ctx.createImageData(size, size);
        generator(img.data, size);
        ctx.putImageData(img, 0, 0);
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        return tex;
      }

      function tileNoise(nGen, u, v, scale) {
        const a = u * Math.PI * 2;
        const b = v * Math.PI * 2;
        const r = scale / (Math.PI * 2);
        return (
          nGen.noise2D(Math.cos(a) * r + 10, Math.sin(a) * r + Math.cos(b) * r + 10) * 0.5 +
          nGen.noise2D(Math.cos(b) * r + 30, Math.sin(b) * r + Math.sin(a) * r + 30) * 0.5
        );
      }

      const texNoise = createNoise(88421);

      // 2.1 自然风化碎裂花岗岩贴图（256×256 无缝：有机块面、不规则裂隙、冷暖矿物斑点，彻底去除呆板横纹）
      function createOrganicGraniteTexture() {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        let rng = 662841;
        const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

        ctx.fillStyle = '#6f7378';
        ctx.fillRect(0, 0, size, size);

        // 大块风化花岗岩不规则多边形岩面（冷石板灰、暖风化褐灰、深岩影）
        const facetCols = [
          'rgba(128, 130, 132, 0.32)', 'rgba(92, 96, 102, 0.35)',
          'rgba(142, 134, 122, 0.26)', 'rgba(66, 70, 76, 0.34)',
          'rgba(114, 118, 124, 0.30)', 'rgba(78, 76, 72, 0.28)'
        ];
        for (let i = 0; i < 240; i++) {
          const cx = rand() * size;
          const cy = rand() * size;
          const rx = 10 + rand() * 34;
          const ry = 8 + rand() * 26;
          const rot = rand() * Math.PI;
          const col = facetCols[Math.floor(rand() * facetCols.length)];
          for (let ox of [-size, 0, size]) {
            for (let oy of [-size, 0, size]) {
              const px = cx + ox, py = cy + oy;
              if (px < -rx * 2 || px > size + rx * 2 || py < -ry * 2 || py > size + ry * 2) continue;
              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(rot);
              ctx.fillStyle = col;
              ctx.beginPath();
              ctx.moveTo(-rx, -ry * 0.3);
              ctx.lineTo(-rx * 0.2, -ry);
              ctx.lineTo(rx * 0.9, -ry * 0.4);
              ctx.lineTo(rx * 0.7, ry * 0.8);
              ctx.lineTo(-rx * 0.5, ry * 0.9);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          }
        }

        // 不规则折线岩石裂隙（多角度自然断裂，非水平条纹）
        ctx.lineCap = 'round';
        for (let i = 0; i < 95; i++) {
          let x = rand() * size;
          let y = rand() * size;
          let ang = (rand() - 0.5) * Math.PI * 1.4;
          const segs = 3 + Math.floor(rand() * 4);
          const lw = 1.0 + rand() * 2.4;
          const alpha = 0.28 + rand() * 0.42;
          ctx.strokeStyle = `rgba(26, 28, 32, ${alpha})`;
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.moveTo(x, y);
          for (let sIdx = 0; sIdx < segs; sIdx++) {
            const step = 10 + rand() * 18;
            ang += (rand() - 0.5) * 0.9;
            x += Math.cos(ang) * step;
            y += Math.sin(ang) * step;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }

        // 细密花岗岩云母与石英矿物颗粒
        for (let i = 0; i < 3200; i++) {
          const v = rand();
          ctx.fillStyle = v > 0.65 ? 'rgba(215, 212, 206, 0.22)' : (v > 0.3 ? 'rgba(42, 44, 48, 0.26)' : 'rgba(132, 120, 102, 0.18)');
          ctx.fillRect(rand() * size, rand() * size, 1.5 + rand() * 2.2, 1.5 + rand() * 2.2);
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        return tex;
      }
      const rockDetailTex = createOrganicGraniteTexture();

      // 2.1b 完整 4 通道程序化 PBR 花岗岩贴图组（高度场同步生成 Albedo + Tangent NormalMap + RoughnessMap + AO）
      function createGranitePBRTextures() {
        const size = 256;
        const heightField = new Float32Array(size * size);
        const crackField = new Float32Array(size * size);

        // 周期性无缝价值噪声，保证 4 张 PBR 贴图四边完美无缝平铺
        function hash2(ix, iy, p) {
          const x = ((ix % p) + p) % p;
          const y = ((iy % p) + p) % p;
          const n = Math.sin(x * 127.1 + y * 311.7 + p * 17.3) * 43758.5453123;
          return n - Math.floor(n);
        }
        function tileNoise(u, v, period) {
          const x = u * period, y = v * period;
          const ix = Math.floor(x), iy = Math.floor(y);
          const fx = x - ix, fy = y - iy;
          const sx = fx * fx * (3 - 2 * fx);
          const sy = fy * fy * (3 - 2 * fy);
          const a = hash2(ix, iy, period);
          const b = hash2(ix + 1, iy, period);
          const c = hash2(ix, iy + 1, period);
          const d = hash2(ix + 1, iy + 1, period);
          return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
        }

        // 1. 生成无缝花岗岩微观高度场与锐利裂隙场
        for (let y = 0; y < size; y++) {
          const v = y / size;
          for (let x = 0; x < size; x++) {
            const u = x / size;
            const n1 = tileNoise(u, v, 4);
            const n2 = tileNoise(u + 0.17, v - 0.11, 8);
            const n3 = tileNoise(u - 0.23, v + 0.31, 16);
            const n4 = tileNoise(u + 0.41, v + 0.09, 32);
            const grain = tileNoise(u, v, 64);

            // 脊状岩石裂隙（Ridged Crack）
            const rA = 1.0 - Math.abs(tileNoise(u + n1 * 0.12, v + n2 * 0.12, 6) * 2.0 - 1.0);
            const rB = 1.0 - Math.abs(tileNoise(u * 1.0 - n2 * 0.08, v + n1 * 0.08, 12) * 2.0 - 1.0);
            const crack = Math.pow(Math.max(rA, rB * 0.85), 5.0);

            const h = (n1 * 0.42 + n2 * 0.26 + n3 * 0.16 + n4 * 0.10 + grain * 0.06) * (1.0 - crack * 0.55);
            heightField[y * size + x] = h;
            crackField[y * size + x] = crack;
          }
        }

        const albCanvas = document.createElement('canvas');
        const nrmCanvas = document.createElement('canvas');
        const rghCanvas = document.createElement('canvas');
        albCanvas.width = nrmCanvas.width = rghCanvas.width = size;
        albCanvas.height = nrmCanvas.height = rghCanvas.height = size;

        const albCtx = albCanvas.getContext('2d');
        const nrmCtx = nrmCanvas.getContext('2d');
        const rghCtx = rghCanvas.getContext('2d');

        const albImg = albCtx.createImageData(size, size);
        const nrmImg = nrmCtx.createImageData(size, size);
        const rghImg = rghCtx.createImageData(size, size);

        const sampleH = (x, y) => heightField[((y + size) % size) * size + ((x + size) % size)];

        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const idx = y * size + x;
            const p = idx * 4;
            const h = heightField[idx];
            const crack = crackField[idx];

            // Sobel 梯度计算精确切线空间法线贴图（Normal Map）
            const tl = sampleH(x - 1, y - 1), t = sampleH(x, y - 1), tr = sampleH(x + 1, y - 1);
            const l  = sampleH(x - 1, y),                             r  = sampleH(x + 1, y);
            const bl = sampleH(x - 1, y + 1), b = sampleH(x, y + 1), br = sampleH(x + 1, y + 1);
            const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
            const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);
            const strength = 5.2;
            let nx = -dX * strength;
            let ny = -dY * strength;
            let nz = 1.0;
            const invLen = 1.0 / Math.hypot(nx, ny, nz);
            nx *= invLen; ny *= invLen; nz *= invLen;

            nrmImg.data[p]     = Math.round((nx * 0.5 + 0.5) * 255);
            nrmImg.data[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
            nrmImg.data[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
            nrmImg.data[p + 3] = 255;

            // Albedo（含石英浅斑、暖灰长石、暗色黑云母颗粒、裂隙凹缝 AO 与凸棱磨损提亮）
            const u = x / size, v = y / size;
            const mineral = tileNoise(u + 0.3, v + 0.7, 28);
            const warmVar = tileNoise(u, v, 5);
            const ao = 1.0 - crack * 0.62;
            const edgeWear = Math.max(0, (h - 0.58) * 1.45);
            const baseLuma = (118 + h * 72 + (mineral > 0.74 ? 26 : (mineral < 0.20 ? -24 : 0)) + edgeWear * 32) * ao;

            albImg.data[p]     = Math.max(0, Math.min(255, Math.round(baseLuma * (0.96 + warmVar * 0.08))));
            albImg.data[p + 1] = Math.max(0, Math.min(255, Math.round(baseLuma * (0.97 + warmVar * 0.04))));
            albImg.data[p + 2] = Math.max(0, Math.min(255, Math.round(baseLuma * (1.02 - warmVar * 0.06))));
            albImg.data[p + 3] = 255;

            // RoughnessMap：裂隙极哑光(0.98)、普通岩面(0.84~0.92)、石英云母微晶粒带微高光(0.46)
            let rough = 0.88 - h * 0.14 + crack * 0.12;
            if (mineral > 0.80) rough = 0.46;
            const rv = Math.max(85, Math.min(252, Math.round(rough * 255)));
            rghImg.data[p] = rghImg.data[p + 1] = rghImg.data[p + 2] = rv;
            rghImg.data[p + 3] = 255;
          }
        }

        albCtx.putImageData(albImg, 0, 0);
        nrmCtx.putImageData(nrmImg, 0, 0);
        rghCtx.putImageData(rghImg, 0, 0);

        const setup = (c) => {
          const t = new THREE.CanvasTexture(c);
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(2.2, 2.2);
          t.anisotropy = 8;
          t.needsUpdate = true;
          return t;
        };
        return {
          map: setup(albCanvas),
          normalMap: setup(nrmCanvas),
          roughnessMap: setup(rghCanvas)
        };
      }
      const granitePBR = createGranitePBRTextures();

      // 2.2 照片级无缝草地地面贴图（512×512：深腐殖土底色 + 苔藓斑块 + 4500根枯草/橄榄草丝）
      function createPhotorealGrassGroundTexture() {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        let rng = 551923;
        const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

        // 暗棕橄榄土壤基底
        ctx.fillStyle = '#383d25';
        ctx.fillRect(0, 0, size, size);

        // 多层无缝有机高山草甸色斑：深蓝绿苔藓、鲜嫩三叶草绿、暖金枯草斑、暗褐湿土（显著增强层次感）
        const patchPalette = [
          'rgba(34, 62, 34, 0.36)',
          'rgba(76, 108, 42, 0.32)',
          'rgba(128, 114, 58, 0.28)',
          'rgba(28, 46, 28, 0.34)',
          'rgba(86, 70, 44, 0.26)',
          'rgba(98, 126, 48, 0.24)'
        ];
        for (let i = 0; i < 140; i++) {
          const px = rand() * size;
          const py = rand() * size;
          const rad = 24 + rand() * 58;
          const col = patchPalette[Math.floor(rand() * patchPalette.length)];
          for (let ox of [-size, 0, size]) {
            for (let oy of [-size, 0, size]) {
              const cx = px + ox, cy = py + oy;
              if (cx < -rad || cx > size + rad || cy < -rad || cy > size + rad) continue;
              const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
              grad.addColorStop(0, col);
              grad.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.arc(cx, cy, rad, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        // 绘制 4,800 根不同朝向、弯曲、深浅橄榄绿与干枯稻草色的微观草丝
        const bladeColors = [
          '#1e3319', '#2b4722', '#3b6129', '#567a32', '#71913c',
          '#8b9946', '#a89a54', '#c2ae66', '#27442d', '#49582c', '#635633'
        ];
        ctx.lineCap = 'round';
        for (let i = 0; i < 4800; i++) {
          const x = rand() * size;
          const y = rand() * size;
          const ang = rand() * Math.PI * 2;
          const len = 6 + rand() * 14;
          const curve = (rand() - 0.5) * 6;
          const ex = x + Math.cos(ang) * len;
          const ey = y + Math.sin(ang) * len;
          const mx = (x + ex) * 0.5 - Math.sin(ang) * curve;
          const my = (y + ey) * 0.5 + Math.cos(ang) * curve;

          ctx.strokeStyle = bladeColors[Math.floor(rand() * bladeColors.length)];
          ctx.lineWidth = 0.8 + rand() * 1.4;
          for (let ox of [0, x < 20 ? size : (x > size - 20 ? -size : 9999)]) {
            if (ox === 9999) continue;
            for (let oy of [0, y < 20 ? size : (y > size - 20 ? -size : 9999)]) {
              if (oy === 9999) continue;
              ctx.beginPath();
              ctx.moveTo(x + ox, y + oy);
              ctx.quadraticCurveTo(mx + ox, my + oy, ex + ox, ey + oy);
              ctx.stroke();
            }
          }
        }

        // 零星点缀极小深色泥土颗粒与三叶草微光
        for (let i = 0; i < 700; i++) {
          ctx.fillStyle = rand() > 0.35 ? 'rgba(26, 28, 16, 0.35)' : 'rgba(136, 134, 82, 0.28)';
          ctx.fillRect(rand() * size, rand() * size, 1.5 + rand() * 2, 1.5 + rand() * 2);
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        return tex;
      }

      // 2.3 照片级 3D 草丛叶片 Alpha 贴图（128×256：多根自然弯曲细草叶+枯草+根部暗部）
      function createPhotorealGrassTuftTexture() {
        const w = 128, h = 256;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);

        let rng = 204811;
        const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

        // 14 根长短不一、自然弯垂的真实草叶（含少量枯黄草梗）
        for (let i = 0; i < 14; i++) {
          const bx = 18 + (i / 13) * (w - 36) + (rand() - 0.5) * 8;
          const bh = h * (0.45 + rand() * 0.50);
          const lean = (bx - w * 0.5) * (0.65 + rand() * 0.65) + (rand() - 0.5) * 24;
          const tipX = Math.max(4, Math.min(w - 4, bx + lean));
          const tipY = h - bh;
          const bw = 4.5 + rand() * 4.5;
          const isDry = rand() < 0.20;

          const grad = ctx.createLinearGradient(bx, h, tipX, tipY);
          const isBright = !isDry && rand() < 0.38;
          if (isDry) {
            grad.addColorStop(0.0, '#2e2916');
            grad.addColorStop(0.35, '#7a6c3a');
            grad.addColorStop(0.80, '#b59d54');
            grad.addColorStop(1.0, '#d2bd72');
          } else if (isBright) {
            grad.addColorStop(0.0, '#1a2c14');
            grad.addColorStop(0.35, '#466a26');
            grad.addColorStop(0.75, '#729438');
            grad.addColorStop(1.0, '#9db44e');
          } else {
            grad.addColorStop(0.0, '#132114');
            grad.addColorStop(0.35, '#2b4a26');
            grad.addColorStop(0.78, '#466832');
            grad.addColorStop(1.0, '#6a8742');
          }

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(bx - bw * 0.5, h);
          ctx.quadraticCurveTo(bx + lean * 0.35 - bw * 0.35, h - bh * 0.55, tipX, tipY);
          ctx.quadraticCurveTo(bx + lean * 0.35 + bw * 0.35, h - bh * 0.55, bx + bw * 0.5, h);
          ctx.closePath();
          ctx.fill();

          // 细微叶脉亮线
          ctx.strokeStyle = isDry ? 'rgba(215, 200, 140, 0.28)' : 'rgba(165, 188, 102, 0.25)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(bx, h);
          ctx.quadraticCurveTo(bx + lean * 0.35, h - bh * 0.55, tipX, tipY);
          ctx.stroke();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        return tex;
      }

      // 2.4 照片级 512×512 松针枝片贴图（3 层景深暗/中/亮真实针叶色板 + 细密侧枝）
      function createPineFrondTexture() {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, size, size);

        let rng = 918273;
        const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

        // 收集主枝与所有分枝线段
        const twigs = [];
        twigs.push({ x0: size * 0.5, y0: size * 0.96, x1: size * 0.5, y1: size * 0.06, w: 8, density: 68, maxLen: 42 });

        for (let b = 0; b < 9; b++) {
          const t = 0.14 + b * 0.092;
          const by = size * (1.0 - t);
          const span = size * (0.44 * (1.0 - t * 0.72));
          for (let side of [-1, 1]) {
            const ex = size * 0.5 + side * span * (0.86 + rand() * 0.22);
            const ey = by - span * (0.40 + rand() * 0.20);
            twigs.push({ x0: size * 0.5, y0: by, x1: ex, y1: ey, w: 3.6 * (1 - t * 0.45), density: 42, maxLen: 30 * (1 - t * 0.3) });
            // 二级细枝
            if (b < 6) {
              const mx = (size * 0.5 + ex) * 0.55;
              const my = (by + ey) * 0.55;
              const subLen = span * 0.42;
              twigs.push({ x0: mx, y0: my, x1: mx + side * subLen * 0.65, y1: my - subLen * 0.75, w: 1.8, density: 20, maxLen: 20 });
            }
          }
        }

        // 3 个明暗层次绘制针叶（底层深暗影 -> 中层冷杉绿 -> 顶层受光橄榄针尖）
        const passes = [
          { countScale: 0.55, lenScale: 1.08, width: 2.3, cols: ['#111f16', '#182c1e', '#1d3426'] },
          { countScale: 0.75, lenScale: 0.95, width: 1.8, cols: ['#24442b', '#2f522e', '#3c6132', '#284a38', '#4c592d'] },
          { countScale: 0.50, lenScale: 0.80, width: 1.3, cols: ['#5b7e3c', '#749446', '#89a350', '#487042', '#827340'] }
        ];

        ctx.lineCap = 'round';
        // 先画底层暗针叶，再画木质枝梗，再画中/顶层受光针叶，产生真实遮挡层次
        passes.forEach((pass, pIdx) => {
          if (pIdx === 1) {
            twigs.forEach(tw => {
              ctx.strokeStyle = '#3f2e1f';
              ctx.lineWidth = tw.w;
              ctx.beginPath();
              ctx.moveTo(tw.x0, tw.y0);
              ctx.lineTo(tw.x1, tw.y1);
              ctx.stroke();
            });
          }

          twigs.forEach(tw => {
            const dx = tw.x1 - tw.x0, dy = tw.y1 - tw.y0;
            const baseAng = Math.atan2(dy, dx);
            const nCount = Math.floor(tw.density * pass.countScale);
            for (let i = 0; i < nCount; i++) {
              const t = (i + rand() * 0.6) / nCount;
              const px = tw.x0 + dx * t;
              const py = tw.y0 + dy * t;
              const taper = Math.sin(Math.min(1, t * 0.88 + 0.14) * Math.PI * 0.86);
              for (let side of [-1, 1]) {
                const ang = baseAng + side * (0.38 + rand() * 0.72);
                const len = tw.maxLen * pass.lenScale * (0.5 + 0.55 * taper) * (0.72 + rand() * 0.48);
                ctx.strokeStyle = pass.cols[Math.floor(rand() * pass.cols.length)];
                ctx.lineWidth = pass.width * (0.8 + rand() * 0.4);
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
                ctx.stroke();
              }
            }
          });
        });

        const tex = new THREE.CanvasTexture(canvas);
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        return tex;
      }

      // 2.4b 阿尔卑斯高山柏树 512×512 细密鳞叶羽状枝片贴图（深翠青绿/蓝绿柏叶层次，贴合柏树枝条走向）
      function createCypressFrondTexture() {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, size, size);

        let rng = 552189;
        const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

        // 柏树枝片呈密实羽状扁平鳞叶簇：主梗居中，两侧呈锐角斜向前方密生多级小羽枝
        const sprays = [];
        sprays.push({ x0: size * 0.5, y0: size * 0.96, x1: size * 0.5, y1: size * 0.05, w: 7, density: 82, maxLen: 34 });

        for (let b = 0; b < 12; b++) {
          const t = 0.08 + b * 0.075;
          const by = size * (1.0 - t);
          const env = Math.sin(Math.min(1, t * 0.92 + 0.12) * Math.PI * 0.88);
          const span = size * (0.42 * env * (1.0 - t * 0.35));
          for (let side of [-1, 1]) {
            const ex = size * 0.5 + side * span * (0.88 + rand() * 0.22);
            const ey = by - span * (0.52 + rand() * 0.24);
            sprays.push({ x0: size * 0.5, y0: by, x1: ex, y1: ey, w: 3.2 * (1 - t * 0.4), density: 48, maxLen: 26 * (1 - t * 0.25) });
            if (b < 9) {
              const mx = (size * 0.5 + ex) * 0.52;
              const my = (by + ey) * 0.52;
              const subLen = span * 0.48;
              sprays.push({ x0: mx, y0: my, x1: mx + side * subLen * 0.55, y1: my - subLen * 0.85, w: 1.8, density: 28, maxLen: 18 });
            }
          }
        }

        const passes = [
          { countScale: 0.65, lenScale: 1.08, width: 3.8, cols: ['#0b1a14', '#11261d', '#162f23', '#1c2b18'] },
          { countScale: 0.85, lenScale: 0.94, width: 2.6, cols: ['#1b3f30', '#244d33', '#2f5a35', '#21463a', '#3d5a2e'] },
          { countScale: 0.60, lenScale: 0.76, width: 1.7, cols: ['#4b7a42', '#628e48', '#789e50', '#3f6e49', '#7d723c'] }
        ];

        ctx.lineCap = 'round';
        passes.forEach((pass, pIdx) => {
          if (pIdx === 1) {
            sprays.forEach(tw => {
              ctx.strokeStyle = '#3b2b1e';
              ctx.lineWidth = tw.w;
              ctx.beginPath();
              ctx.moveTo(tw.x0, tw.y0);
              ctx.lineTo(tw.x1, tw.y1);
              ctx.stroke();
            });
          }
          sprays.forEach(tw => {
            const dx = tw.x1 - tw.x0, dy = tw.y1 - tw.y0;
            const baseAng = Math.atan2(dy, dx);
            const nCount = Math.floor(tw.density * pass.countScale);
            for (let i = 0; i < nCount; i++) {
              const t = (i + rand() * 0.6) / nCount;
              const px = tw.x0 + dx * t;
              const py = tw.y0 + dy * t;
              const taper = Math.sin(Math.min(1, t * 0.90 + 0.12) * Math.PI * 0.88);
              for (let side of [-1, 1]) {
                // 柏树鳞叶紧贴小枝斜向前指，更绵密紧凑
                const ang = baseAng + side * (0.24 + rand() * 0.46);
                const len = tw.maxLen * pass.lenScale * (0.55 + 0.55 * taper) * (0.76 + rand() * 0.44);
                ctx.strokeStyle = pass.cols[Math.floor(rand() * pass.cols.length)];
                ctx.lineWidth = pass.width * (0.82 + rand() * 0.36);
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
                ctx.stroke();
              }
            }
          });
        });

        const tex = new THREE.CanvasTexture(canvas);
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        return tex;
      }

      // 2.5 照片级 512×512 阔叶树枝叶簇贴图（深影/中调/受光 3 层共 260 片带叶脉自然阔叶）
      function createBroadleafClusterTexture() {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, size, size);

        let rng = 445123;
        const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

        const centers = [
          [0.50, 0.24, 0.22], [0.26, 0.42, 0.21], [0.74, 0.40, 0.21],
          [0.50, 0.48, 0.23], [0.34, 0.66, 0.19], [0.66, 0.64, 0.19]
        ];

        const drawLeaves = (count, cols, sizeMin, sizeMax, drawVein) => {
          for (let i = 0; i < count; i++) {
            const c = centers[Math.floor(rand() * centers.length)];
            const ang = rand() * Math.PI * 2;
            const dist = Math.sqrt(rand()) * c[2] * size;
            const lx = c[0] * size + Math.cos(ang) * dist;
            const ly = c[1] * size + Math.sin(ang) * dist;
            if (lx < 22 || lx > size - 22 || ly < 22 || ly > size - 22) continue;

            const leafLen = sizeMin + rand() * (sizeMax - sizeMin);
            const leafWid = leafLen * (0.42 + rand() * 0.18);
            const rot = rand() * Math.PI * 2;

            ctx.save();
            ctx.translate(lx, ly);
            ctx.rotate(rot);
            ctx.fillStyle = cols[Math.floor(rand() * cols.length)];
            ctx.beginPath();
            ctx.moveTo(0, -leafLen * 0.56);
            ctx.bezierCurveTo(leafWid * 0.9, -leafLen * 0.22, leafWid * 0.85, leafLen * 0.28, 0, leafLen * 0.56);
            ctx.bezierCurveTo(-leafWid * 0.85, leafLen * 0.28, -leafWid * 0.9, -leafLen * 0.22, 0, -leafLen * 0.56);
            ctx.fill();

            if (drawVein) {
              ctx.strokeStyle = 'rgba(215, 225, 155, 0.22)';
              ctx.lineWidth = 1.0;
              ctx.beginPath();
              ctx.moveTo(0, -leafLen * 0.42);
              ctx.lineTo(0, leafLen * 0.45);
              ctx.stroke();
            }
            ctx.restore();
          }
        };

        // 第一层：深色背阴叶片
        drawLeaves(95, ['#1a2914', '#22341a', '#293e1e'], 22, 38, false);

        // 中间层：自然分叉细枝骨架
        ctx.strokeStyle = '#473828';
        ctx.lineCap = 'round';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(size * 0.5, size * 0.94);
        ctx.quadraticCurveTo(size * 0.48, size * 0.62, size * 0.5, size * 0.30);
        ctx.moveTo(size * 0.5, size * 0.68);
        ctx.lineTo(size * 0.24, size * 0.42);
        ctx.moveTo(size * 0.5, size * 0.62);
        ctx.lineTo(size * 0.76, size * 0.38);
        ctx.moveTo(size * 0.5, size * 0.45);
        ctx.lineTo(size * 0.32, size * 0.22);
        ctx.moveTo(size * 0.5, size * 0.45);
        ctx.lineTo(size * 0.68, size * 0.20);
        ctx.stroke();

        // 第二层：中调自然森林阔叶
        drawLeaves(110, ['#344c23', '#3f5a2a', '#4b6630', '#455e2c'], 20, 34, true);
        // 第三层：外层受光自然暖橄榄叶
        drawLeaves(75, ['#5c7636', '#6b843e', '#7b8f46', '#556e32'], 16, 28, true);

        const tex = new THREE.CanvasTexture(canvas);
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        return tex;
      }

      // 2.6 照片级高清树皮贴图 + 凹凸贴图（256×512：真实纵裂沟壑、鳞片树皮、青苔与桦树横皮孔/树节）
      function createBarkTexturePair(isBirch) {
        const w = 256, h = 512;
        const colCanvas = document.createElement('canvas');
        colCanvas.width = w; colCanvas.height = h;
        const cctx = colCanvas.getContext('2d');

        const bumpCanvas = document.createElement('canvas');
        bumpCanvas.width = w; bumpCanvas.height = h;
        const bctx = bumpCanvas.getContext('2d');

        let rng = isBirch ? 77129 : 33917;
        const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

        if (isBirch) {
          // 桦树：暖乳白纸质树皮底色 + 水平剥落微层 + 黑色皮孔横纹 + 树疤 + 底部粗糙暗裂树皮
          const grad = cctx.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0.0, '#d7d1c5');
          grad.addColorStop(0.75, '#ccc5b7');
          grad.addColorStop(0.92, '#7c7264');
          grad.addColorStop(1.0, '#3e362c');
          cctx.fillStyle = grad;
          cctx.fillRect(0, 0, w, h);

          bctx.fillStyle = '#909090';
          bctx.fillRect(0, 0, w, h);

          // 水平纸状剥落层次带
          for (let i = 0; i < 60; i++) {
            const y = rand() * h;
            const bandH = 3 + rand() * 14;
            cctx.fillStyle = rand() > 0.5 ? `rgba(235, 228, 214, ${0.15 + rand() * 0.25})` : `rgba(145, 132, 114, ${0.12 + rand() * 0.22})`;
            cctx.fillRect(0, y, w, bandH);
            bctx.fillStyle = rand() > 0.5 ? 'rgba(200,200,200,0.25)' : 'rgba(90,90,90,0.25)';
            bctx.fillRect(0, y, w, bandH);
          }

          // 细密深褐黑色横向皮孔与裂痕（无缝环绕绘制）
          cctx.lineCap = 'round';
          bctx.lineCap = 'round';
          for (let i = 0; i < 240; i++) {
            const x = rand() * w;
            const y = rand() * h * 0.9;
            const len = 10 + rand() * 42;
            const lw = 1.0 + rand() * 2.4;
            const alpha = 0.45 + rand() * 0.48;
            for (let ox of [0, x + len > w ? -w : 9999]) {
              if (ox === 9999) continue;
              cctx.strokeStyle = `rgba(36, 30, 25, ${alpha})`;
              cctx.lineWidth = lw;
              cctx.beginPath();
              cctx.moveTo(x + ox, y);
              cctx.quadraticCurveTo(x + ox + len * 0.5, y + (rand() - 0.5) * 3, x + ox + len, y + (rand() - 0.5) * 2);
              cctx.stroke();

              bctx.strokeStyle = 'rgba(25, 25, 25, 0.7)';
              bctx.lineWidth = lw + 0.6;
              bctx.beginPath();
              bctx.moveTo(x + ox, y);
              bctx.lineTo(x + ox + len, y);
              bctx.stroke();
            }
          }

          // 树干暗色树节疤痕
          for (let i = 0; i < 14; i++) {
            const kx = 18 + rand() * (w - 36);
            const ky = 30 + rand() * (h * 0.75);
            const rx = 6 + rand() * 11;
            const ry = 4 + rand() * 7;
            cctx.fillStyle = 'rgba(42, 34, 28, 0.82)';
            cctx.beginPath();
            cctx.ellipse(kx, ky, rx, ry, (rand() - 0.5) * 0.3, 0, Math.PI * 2);
            cctx.fill();
            bctx.fillStyle = 'rgba(20, 20, 20, 0.9)';
            bctx.beginPath();
            bctx.ellipse(kx, ky, rx, ry, 0, 0, Math.PI * 2);
            bctx.fill();
          }

          // 底部树根纵向粗糙裂纹
          for (let i = 0; i < 65; i++) {
            const x = rand() * w;
            const y0 = h * (0.78 + rand() * 0.14);
            cctx.strokeStyle = `rgba(26, 20, 15, ${0.4 + rand() * 0.45})`;
            cctx.lineWidth = 2 + rand() * 4;
            cctx.beginPath();
            cctx.moveTo(x, y0);
            cctx.lineTo(x + (rand() - 0.5) * 10, h);
            cctx.stroke();
          }
        } else {
          // 高山云杉/松树：深棕灰粗糙树皮 + 纵向弯曲深沟壑 + 红褐鳞片皮块 + 细木纹 + 底部灰绿苔藓
          cctx.fillStyle = '#3b2c21';
          cctx.fillRect(0, 0, w, h);
          bctx.fillStyle = '#808080';
          bctx.fillRect(0, 0, w, h);

          // 错落堆叠的红棕/灰褐鳞片状树皮块
          const plateCols = ['#4d3828', '#5c4330', '#443326', '#664d38', '#3e3024', '#554436'];
          for (let i = 0; i < 260; i++) {
            const px = rand() * w;
            const py = rand() * h;
            const pw = 8 + rand() * 18;
            const ph = 22 + rand() * 58;
            const col = plateCols[Math.floor(rand() * plateCols.length)];
            for (let ox of [0, px + pw > w ? -w : 9999]) {
              if (ox === 9999) continue;
              for (let oy of [0, py + ph > h ? -h : 9999]) {
                if (oy === 9999) continue;
                cctx.fillStyle = col;
                cctx.fillRect(px + ox, py + oy, pw, ph);
                // 鳞片左侧亮脊、右侧暗缝
                cctx.fillStyle = 'rgba(135, 108, 82, 0.22)';
                cctx.fillRect(px + ox, py + oy, 2.5, ph);
                cctx.fillStyle = 'rgba(18, 12, 8, 0.48)';
                cctx.fillRect(px + ox + pw - 2.5, py + oy, 2.5, ph);

                bctx.fillStyle = `rgb(${150 + Math.floor(rand() * 65)},${150 + Math.floor(rand() * 65)},${150 + Math.floor(rand() * 65)})`;
                bctx.fillRect(px + ox + 1, py + oy + 1, pw - 3, ph - 2);
              }
            }
          }

          // 纵向蜿蜒深裂沟壑（强立体感核心）
          cctx.lineCap = 'round';
          bctx.lineCap = 'round';
          for (let i = 0; i < 42; i++) {
            let x = (i / 42) * w + (rand() - 0.5) * 8;
            let y = 0;
            const crackW = 2.0 + rand() * 3.8;
            cctx.strokeStyle = `rgba(18, 12, 8, ${0.65 + rand() * 0.3})`;
            cctx.lineWidth = crackW;
            bctx.strokeStyle = 'rgba(12, 12, 12, 0.92)';
            bctx.lineWidth = crackW + 1.2;

            cctx.beginPath(); cctx.moveTo(x, y);
            bctx.beginPath(); bctx.moveTo(x, y);
            while (y < h) {
              y += 18 + rand() * 24;
              x += (rand() - 0.5) * 7;
              cctx.lineTo(x, y);
              bctx.lineTo(x, y);
            }
            cctx.stroke();
            bctx.stroke();
          }

          // 细微横向木质纤维与底部自然灰绿青苔斑
          for (let i = 0; i < 320; i++) {
            cctx.fillStyle = rand() > 0.5 ? 'rgba(15, 10, 7, 0.28)' : 'rgba(118, 94, 72, 0.18)';
            cctx.fillRect(rand() * w, rand() * h, 4 + rand() * 14, 1.2);
          }
          for (let i = 0; i < 28; i++) {
            const mx = rand() * w;
            const my = h * (0.68 + rand() * 0.32);
            const mr = 8 + rand() * 18;
            const g = cctx.createRadialGradient(mx, my, 1, mx, my, mr);
            g.addColorStop(0, 'rgba(66, 84, 52, 0.38)');
            g.addColorStop(1, 'rgba(66, 84, 52, 0)');
            cctx.fillStyle = g;
            cctx.beginPath();
            cctx.arc(mx, my, mr, 0, Math.PI * 2);
            cctx.fill();
          }
        }

        // 由树皮高度图同步生成 PBR 切线空间 NormalMap 与 RoughnessMap
        const bData = bctx.getImageData(0, 0, w, h).data;
        const nrmCanvas = document.createElement('canvas');
        const rghCanvas = document.createElement('canvas');
        nrmCanvas.width = rghCanvas.width = w;
        nrmCanvas.height = rghCanvas.height = h;
        const nctx = nrmCanvas.getContext('2d');
        const rctx = rghCanvas.getContext('2d');
        const nImg = nctx.createImageData(w, h);
        const rImg = rctx.createImageData(w, h);

        const sampleB = (x, y) => bData[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255.0;
        const nStrength = isBirch ? 3.2 : 5.4;

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const p = (y * w + x) * 4;
            const tl = sampleB(x - 1, y - 1), t = sampleB(x, y - 1), tr = sampleB(x + 1, y - 1);
            const l  = sampleB(x - 1, y),                             r  = sampleB(x + 1, y);
            const bl = sampleB(x - 1, y + 1), b = sampleB(x, y + 1), br = sampleB(x + 1, y + 1);
            const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
            const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);
            let nx = -dX * nStrength, ny = -dY * nStrength, nz = 1.0;
            const inv = 1.0 / Math.hypot(nx, ny, nz);
            nImg.data[p]     = Math.round((nx * inv * 0.5 + 0.5) * 255);
            nImg.data[p + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
            nImg.data[p + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
            nImg.data[p + 3] = 255;

            const bv = bData[p] / 255.0;
            // 深裂沟壑粗糙哑光(0.97)，凸起树皮鳞片微带木质光泽(0.74~0.84)
            const rough = isBirch ? (0.92 - bv * 0.22) : (0.97 - bv * 0.19);
            const rv = Math.max(120, Math.min(252, Math.round(rough * 255)));
            rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rv;
            rImg.data[p + 3] = 255;
          }
        }
        nctx.putImageData(nImg, 0, 0);
        rctx.putImageData(rImg, 0, 0);

        const mkTex = c => {
          const t = new THREE.CanvasTexture(c);
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = 8;
          t.needsUpdate = true;
          return t;
        };
        return { map: mkTex(colCanvas), normalMap: mkTex(nrmCanvas), roughnessMap: mkTex(rghCanvas) };
      }

      const grassDetailTex = createPhotorealGrassGroundTexture();
      const grassTuftTex = createPhotorealGrassTuftTexture();
      const pineFrondTex = createPineFrondTexture();
      const cypressFrondTex = createCypressFrondTexture();
      const broadleafClusterTex = createBroadleafClusterTexture();
      const pineBarkPair = createBarkTexturePair(false);
      const birchBarkPair = createBarkTexturePair(true);

      // =========================================================
      
  const fog = new THREE.FogExp2(0x9ec5e6, state.fogDensity);
  const worldGroup = new THREE.Group();
  const birdsGroup = new THREE.Group();
  const birds = [];

  let terrainUniforms = null;
  let waterUniforms = null;
  let grassUniforms = null;
  let seasonalMaterials = { cypress: null, pine: null, larch: null, birch: null };
  let deciduousLeafMeshes = [];
  let flowersMeshRef = null;
  let mountainMistGroup = null;
  let mountainMistUniforms = null;
  let mountainMistSprites = [];
  let mountainMistSpriteMat = null;
  let plotGuideGroup = null;
  let exportTreeArchetypes = null;
  let exportTreeInstances = [];
  let exportTerrainGeo = null;
  let riverRockUniformArray = [];

function clearWorldGroup() {
        while (worldGroup.children.length > 0) {
          const obj = worldGroup.children[0];
          worldGroup.remove(obj);
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
            else obj.material.dispose();
          }
        }
      }

      // ---------------------------------------------------------
      // 7.1 三平面细节山体 + 照片级低饱和自然草地地表
      // ---------------------------------------------------------
      function buildTerrain() {
        const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
        geo.rotateX(-Math.PI / 2);

        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          pos.setY(i, getTerrainHeight(x, z));
        }
        geo.computeVertexNormals();

        terrainUniforms = {
          uRockTex: { value: rockDetailTex },
          uGrassTex: { value: grassDetailTex },
          uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.4).normalize() },
          uSunColor: { value: new THREE.Color(0xfff5e4) },
          uSkyColor: { value: new THREE.Color(0x9ec5e6) },
          uGroundAmbient: { value: new THREE.Color(0x283220) },
          uFogColor: { value: fog.color },
          uFogDensity: { value: state.fogDensity },
          uSunIntensity: { value: 1.35 },
          uGrassTint: { value: SEASON_CONFIG.summer.grassTint.clone() },
          uSnowLine: { value: SEASON_CONFIG.summer.snowLine },
          uValleySnow: { value: SEASON_CONFIG.summer.valleySnow }
        };

        // 全地形升级为物理 PBR MeshStandardMaterial（真实实时阴影接收 + GGX 高光 + PMREM 天空反射 + 分材质粗糙度/金属度）
        const mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          bumpMap: rockDetailTex,
          bumpScale: 0.24,
          roughness: 0.90,
          metalness: 0.04,
          envMapIntensity: 0.85
        });

        mat.onBeforeCompile = shader => {
          shader.uniforms.uRockTex = terrainUniforms.uRockTex;
          shader.uniforms.uGrassTex = terrainUniforms.uGrassTex;
          shader.uniforms.uGrassTint = terrainUniforms.uGrassTint;
          shader.uniforms.uSnowLine = terrainUniforms.uSnowLine;
          shader.uniforms.uValleySnow = terrainUniforms.uValleySnow;

          shader.vertexShader = 'varying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNorm;\n' + shader.vertexShader;
          shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            vTerrainWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
          );

          shader.fragmentShader = `
            uniform sampler2D uRockTex;
            uniform sampler2D uGrassTex;
            uniform vec3 uGrassTint;
            uniform float uSnowLine;
            uniform float uValleySnow;
            varying vec3 vTerrainWorldPos;
            varying vec3 vTerrainWorldNorm;

            float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
            float tVnoise(vec2 p) {
              vec2 i = floor(p);
              vec2 f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(tHash(i + vec2(0.0, 0.0)), tHash(i + vec2(1.0, 0.0)), u.x),
                mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
                u.y
              );
            }
            float tFbm(vec2 p) {
              float v = 0.0, a = 0.5;
              mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
              for (int i = 0; i < 4; i++) { v += a * tVnoise(p); p = rot * p * 2.05; a *= 0.5; }
              return v;
            }
            vec4 tTriplanar(sampler2D tex, vec3 pos, vec3 norm, float scale) {
              vec3 blend = pow(abs(norm), vec3(4.0));
              blend /= (blend.x + blend.y + blend.z + 0.0001);
              return texture2D(tex, pos.zy * scale) * blend.x
                   + texture2D(tex, pos.xz * scale) * blend.y
                   + texture2D(tex, pos.xy * scale) * blend.z;
            }
          ` + shader.fragmentShader;

          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec3 tN = normalize(vTerrainWorldNorm);
            float tH = vTerrainWorldPos.y;
            float tSlope = tN.y;

            float macroN = tFbm(vTerrainWorldPos.xz * 0.013);
            float midN   = tFbm(vTerrainWorldPos.xz * 0.052);
            float microN = tVnoise(vTerrainWorldPos.xz * 0.38);

            // 1. 河岸湿润砾石与泥沙
            vec3 pebbleCol = mix(vec3(0.35, 0.32, 0.26), vec3(0.58, 0.54, 0.45), microN * 0.6 + midN * 0.4);
            float tWetMask = 1.0 - smoothstep(-0.2, 1.35, tH);
            pebbleCol *= mix(1.0, 0.48, tWetMask);

            // 2. 多层次阿尔卑斯草甸地表
            mat2 rotUV = mat2(0.766, 0.642, -0.642, 0.766);
            vec3 gDetail = texture2D(uGrassTex, vTerrainWorldPos.xz * 0.085).rgb;
            vec3 gMid    = texture2D(uGrassTex, (rotUV * vTerrainWorldPos.xz) * 0.028).rgb;
            vec3 gMacro  = texture2D(uGrassTex, vTerrainWorldPos.xz * 0.009).rgb;
            vec3 grassCol = mix(mix(gDetail, gMid, 0.42), gMacro * 1.05, 0.25);

            float hueN = tFbm(vTerrainWorldPos.xz * 0.021 + vec2(4.7, -3.2));
            grassCol = mix(grassCol, vec3(0.36, 0.50, 0.20), smoothstep(0.42, 0.76, hueN) * 0.46);
            grassCol = mix(grassCol, vec3(0.54, 0.48, 0.25), smoothstep(0.56, 0.84, macroN) * 0.48);
            grassCol = mix(grassCol, vec3(0.16, 0.29, 0.20), smoothstep(0.16, 0.42, macroN) * 0.42);
            grassCol = mix(grassCol, vec3(0.28, 0.25, 0.16), smoothstep(0.68, 0.90, midN) * (1.0 - smoothstep(4.0, 18.0, tH)) * 0.32);
            vec3 alpineMoss = mix(vec3(0.16, 0.29, 0.20), vec3(0.32, 0.40, 0.20), midN) * (0.80 + 0.38 * microN);
            grassCol = mix(grassCol, alpineMoss, smoothstep(18.0, 56.0, tH) * 0.62) * uGrassTint;

            // 3. 三平面花岗岩山体（含冷暖风化色斑与裂隙 AO）
            vec3 warpedPos = vTerrainWorldPos + vec3(macroN * 14.0, midN * 8.0, (macroN - 0.5) * 14.0);
            vec3 rockCol = mix(tTriplanar(uRockTex, warpedPos, tN, 0.011).rgb, tTriplanar(uRockTex, vTerrainWorldPos, tN, 0.048).rgb, 0.55);
            float crevice = pow(1.0 - abs(tFbm(vTerrainWorldPos.xz * 0.038 + vec2(tH * 0.025)) * 2.0 - 1.0), 2.2);
            rockCol *= mix(vec3(0.56, 0.60, 0.65), vec3(0.74, 0.71, 0.66), smoothstep(0.32, 0.72, macroN));
            rockCol *= (0.64 + 0.42 * (1.0 - crevice * 0.65));
            float rockMoss = smoothstep(28.0, 10.0, tH) * smoothstep(0.45, 0.75, midN) * smoothstep(0.42, 0.72, tSlope);
            rockCol = mix(rockCol, vec3(0.20, 0.30, 0.16), rockMoss * 0.55);

            // 4. 积雪盖与半山绿坡中裸露岩体
            float snowGrain = tFbm(vTerrainWorldPos.xz * 0.09 + vec2(tH * 0.04));
            vec3 snowCol = mix(vec3(0.87, 0.92, 0.98), vec3(0.99, 0.995, 1.0), snowGrain);

            float grassWeight = smoothstep(0.5, 2.6, tH) * (1.0 - smoothstep(56.0, 72.0, tH));
            float rockSlopeWeight = smoothstep(0.54, 0.34, tSlope + (midN - 0.5) * 0.12) * smoothstep(14.0, 26.0, tH);
            float outcropN = tFbm(vTerrainWorldPos.xz * 0.025 + vec2(tH * 0.016, -tH * 0.011));
            float greenRockOutcrop = smoothstep(0.60, 0.74, outcropN + (1.0 - tSlope) * 0.32)
                                   * smoothstep(13.0, 22.0, tH)
                                   * (1.0 - smoothstep(54.0, 66.0, tH))
                                   * smoothstep(0.84, 0.52, tSlope);
            float tRockMask = clamp(max(max(rockSlopeWeight, greenRockOutcrop * 0.92), smoothstep(52.0, 68.0, tH + (macroN - 0.5) * 14.0)), 0.0, 1.0);
            float snowLine = uSnowLine + (macroN - 0.5) * 14.0 + (1.0 - tSlope) * 14.0;
            float tSnowMask = smoothstep(snowLine - 5.0, snowLine + 9.0, tH) * smoothstep(0.30, 0.56, tSlope + (midN - 0.5) * 0.14);
            float winterBlanket = uValleySnow * smoothstep(0.6, 2.2, tH) * smoothstep(0.38, 0.66, tSlope + (midN - 0.5) * 0.18);
            tSnowMask = clamp(max(tSnowMask, winterBlanket), 0.0, 1.0);

            vec3 tAlbedo = mix(pebbleCol, grassCol, grassWeight);
            tAlbedo = mix(tAlbedo, rockCol, tRockMask);
            tAlbedo = mix(tAlbedo, snowCol, tSnowMask);
            diffuseColor.rgb = tAlbedo;

            float tBumpSig = mix(dot(gDetail, vec3(0.299, 0.587, 0.114)) * 0.8 + microN * 0.2,
                                 dot(rockCol, vec3(0.299, 0.587, 0.114)) * 0.7 + midN * 0.3,
                                 tRockMask);
            float tBumpAmp = mix(0.18, 0.48, tRockMask) * (1.0 - tSnowMask * 0.65);`
          );

          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            // 分材质 PBR 粗糙度：草地 0.88、裸岩 0.84、山顶积雪 0.56、涉水河滩湿润反光 0.20
            float rBase = mix(0.88, 0.82, tRockMask);
            rBase = mix(rBase, 0.56, tSnowMask);
            roughnessFactor = mix(rBase, 0.20, tWetMask * (1.0 - tSnowMask * 0.7));`
          );

          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <metalnessmap_fragment>',
            `#include <metalnessmap_fragment>
            metalnessFactor = mix(0.02, 0.08, tRockMask) * (1.0 - tSnowMask * 0.8);`
          );


        };

        const mesh = new THREE.Mesh(geo, mat);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        exportTerrainGeo = geo;
        worldGroup.add(mesh);
      }

      // ---------------------------------------------------------
      // 7.1b 64×64 平方米建房平整用地参考框（4 角木桩 + 虚线边界，可一键开关）
      // ---------------------------------------------------------
      function buildPlotGuide() {
        plotGuideGroup = new THREE.Group();
        const half = PLOT_SIZE * 0.5; // 32m，总宽 64m × 64m
        const corners = [
          { x: plotCenterX - half, z: plotCenterZ - half },
          { x: plotCenterX + half, z: plotCenterZ - half },
          { x: plotCenterX + half, z: plotCenterZ + half },
          { x: plotCenterX - half, z: plotCenterZ + half }
        ];

        // 沿四条边分段贴合微起伏草地表面，避免虚线浮空或穿地
        const pts = [];
        const segsPerSide = 24;
        for (let side = 0; side < 4; side++) {
          const a = corners[side];
          const b = corners[(side + 1) % 4];
          for (let s = 0; s < segsPerSide; s++) {
            const t = s / segsPerSide;
            const px = a.x + (b.x - a.x) * t;
            const pz = a.z + (b.z - a.z) * t;
            pts.push(new THREE.Vector3(px, getTerrainHeight(px, pz) + 0.18, pz));
          }
        }
        pts.push(pts[0].clone());

        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const lineMat = new THREE.LineDashedMaterial({
          color: 0xfbbf24,
          dashSize: 2.2,
          gapSize: 1.4,
          transparent: true,
          opacity: 0.9
        });
        const borderLine = new THREE.Line(lineGeo, lineMat);
        borderLine.computeLineDistances();
        plotGuideGroup.add(borderLine);

        // 四个角放置贴合地形标高的木桩
        const stakeGeo = new THREE.CylinderGeometry(0.18, 0.22, 2.2, 6);
        const stakeMat = new THREE.MeshStandardMaterial({ color: 0x92623a, roughness: 0.9 });
        const capGeo = new THREE.SphereGeometry(0.28, 8, 8);
        const capMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

        for (let i = 0; i < 4; i++) {
          const p = corners[i];
          const sy = getTerrainHeight(p.x, p.z);
          const stake = new THREE.Mesh(stakeGeo, stakeMat);
          stake.position.set(p.x, sy + 1.0, p.z);
          stake.castShadow = true;
          const cap = new THREE.Mesh(capGeo, capMat);
          cap.position.set(p.x, sy + 2.15, p.z);
          plotGuideGroup.add(stake, cap);
        }

        // 地面半透明 64×64m 尺寸标注牌
        const labelCanvas = document.createElement('canvas');
        labelCanvas.width = 512;
        labelCanvas.height = 128;
        const lctx = labelCanvas.getContext('2d');
        lctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        lctx.fillRect(16, 16, 480, 96);
        lctx.strokeStyle = '#fbbf24';
        lctx.lineWidth = 4;
        lctx.strokeRect(16, 16, 480, 96);
        lctx.fillStyle = '#fef3c7';
        lctx.font = 'bold 34px Inter, PingFang SC, sans-serif';
        lctx.textAlign = 'center';
        lctx.textBaseline = 'middle';
        lctx.fillText('64m × 64m 平整建房用地 (4,096㎡)', 256, 66);

        const labelTex = new THREE.CanvasTexture(labelCanvas);
        const labelGeo = new THREE.PlaneGeometry(24, 6);
        labelGeo.rotateX(-Math.PI / 2);
        const labelMat = new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false });
        const labelMesh = new THREE.Mesh(labelGeo, labelMat);
        const labelGroundY = getTerrainHeight(plotCenterX, plotCenterZ + half - 6);
        labelMesh.position.set(plotCenterX, labelGroundY + 0.28, plotCenterZ + half - 6);
        plotGuideGroup.add(labelMesh);

        plotGuideGroup.visible = state.showPlotGuide;
        worldGroup.add(plotGuideGroup);
      }

      // ---------------------------------------------------------
      // 7.2 河中巨石与涉水礁石
      // ---------------------------------------------------------
      function buildRiverRocks() {
        const rocks = [];
        riverRockUniformArray = [];

        // 错落稀疏地布置河中礁石：每隔一段河道点缀 1 块主石（偶带 1 块伴生矮石），留出开阔流畅水面
        let lastSide = 1;
        for (let z = -205; z <= 205; z += 30) {
          if (noiseGen.rand() > 0.62) continue;
          const rx = getRiverCenterX(z);
          // 左右交替错落分布，避免排成直线或堆成一团
          lastSide = -lastSide;
          const mainOffset = lastSide * (6.0 + noiseGen.rand() * 14.5);
          const mx = rx + mainOffset;
          const mz = z + (noiseGen.rand() - 0.5) * 14;
          const bedY = getTerrainHeight(mx, mz);
          if (bedY < -0.8 && bedY > -6.5) {
            const radius = 1.8 + noiseGen.rand() * 2.2;
            const heightScale = 0.55 + noiseGen.rand() * 0.50;
            const topY = 0.45 + noiseGen.rand() * 1.45;
            rocks.push({
              x: mx, y: topY - radius * heightScale * 0.62, z: mz,
              sx: radius * (0.95 + noiseGen.rand() * 0.45),
              sy: radius * heightScale,
              sz: radius * (0.85 + noiseGen.rand() * 0.45),
              rx: (noiseGen.rand() - 0.5) * 0.45,
              ry: noiseGen.rand() * Math.PI * 2,
              rz: (noiseGen.rand() - 0.5) * 0.45,
              radius
            });

            // 40% 概率在旁边不远处伴生一块低矮涉水小石，形成自然高低错落
            if (noiseGen.rand() < 0.40) {
              const ang = noiseGen.rand() * Math.PI * 2;
              const dist = radius * 1.6 + 1.5 + noiseGen.rand() * 2.5;
              const sx2 = mx + Math.cos(ang) * dist;
              const sz2 = mz + Math.sin(ang) * dist;
              const bed2 = getTerrainHeight(sx2, sz2);
              if (bed2 < -0.5 && bed2 > -6.5) {
                const r2 = 0.9 + noiseGen.rand() * 1.1;
                const hs2 = 0.45 + noiseGen.rand() * 0.35;
                rocks.push({
                  x: sx2, y: 0.25 + noiseGen.rand() * 0.55 - r2 * hs2 * 0.6, z: sz2,
                  sx: r2 * 1.15, sy: r2 * hs2, sz: r2 * 0.95,
                  rx: (noiseGen.rand() - 0.5) * 0.4,
                  ry: noiseGen.rand() * Math.PI * 2,
                  rz: (noiseGen.rand() - 0.5) * 0.4,
                  radius: r2
                });
              }
            }
          }
        }

        const sorted = rocks.slice().sort((a, b) => (Math.abs(a.z) * 0.02 - a.radius) - (Math.abs(b.z) * 0.02 - b.radius));
        for (let i = 0; i < MAX_SHADER_RIVER_ROCKS; i++) {
          if (i < sorted.length) {
            const r = sorted[i];
            riverRockUniformArray.push(new THREE.Vector4(r.x, r.z, r.radius * 1.15, 1.0));
          } else {
            riverRockUniformArray.push(new THREE.Vector4(9999, 9999, 0.0, 0.0));
          }
        }

        if (rocks.length === 0) return;

        const rockGeo = createSculptedRockGeometry(41907, 3, false);
        const pos = rockGeo.attributes.position;
        const cols = rockGeo.attributes.color.array;
        for (let i = 0; i < pos.count; i++) {
          const vy = pos.getY(i);
          const wet = Math.max(0, Math.min(1, (vy + 0.42) * 0.85));
          cols[i * 3]     = (0.40 + wet * 0.50);
          cols[i * 3 + 1] = (0.42 + wet * 0.50);
          cols[i * 3 + 2] = (0.44 + wet * 0.46);
        }
        rockGeo.attributes.color.needsUpdate = true;

        const rockMat = new THREE.MeshStandardMaterial({
          color: 0xd0d4d8,
          vertexColors: true,
          map: granitePBR.map,
          normalMap: granitePBR.normalMap,
          normalScale: new THREE.Vector2(1.45, 1.45),
          roughnessMap: granitePBR.roughnessMap,
          roughness: 1.0,
          metalness: 0.08,
          envMapIntensity: 1.15
        });
        attachRockSnowShader(rockMat);

        const inst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        const dummy = new THREE.Object3D();
        for (let i = 0; i < rocks.length; i++) {
          const r = rocks[i];
          dummy.position.set(r.x, r.y, r.z);
          dummy.rotation.set(r.rx, r.ry, r.rz);
          dummy.scale.set(r.sx, r.sy, r.sz);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        worldGroup.add(inst);
      }

      // ---------------------------------------------------------
      // 7.2b 平地靠近山脚处的大型景观花岗岩石群（6 组高低错落、带顶部青苔的巨型自然岩体）
      // ---------------------------------------------------------
      function buildFoothillScenicBoulders() {
        const groups = [[], [], []];

        const clusterDefs = [
          { dx: -PLOT_FLAT_HALF - 12, dz: -30, heroScale: 1.35 },
          { dx: -PLOT_FLAT_HALF - 17, dz: -4,  heroScale: 1.50 },
          { dx: -PLOT_FLAT_HALF - 12, dz: 25,  heroScale: 1.15 },
          { dx: -PLOT_FLAT_HALF + 8,  dz: -PLOT_FLAT_HALF - 13, heroScale: 1.28 },
          { dx: -14,                  dz: -PLOT_FLAT_HALF - 16, heroScale: 1.40 },
          { dx: 14,                   dz: -PLOT_FLAT_HALF - 12, heroScale: 0.95 },
          { dx: -PLOT_FLAT_HALF - 7,  dz: PLOT_FLAT_HALF + 10,  heroScale: 1.10 }
        ];

        clusterDefs.forEach((cPos, idx) => {
          const cx = plotCenterX + cPos.dx + (noiseGen.rand() - 0.5) * 6;
          const cz = plotCenterZ + cPos.dz + (noiseGen.rand() - 0.5) * 6;
          const cy = getTerrainHeight(cx, cz);

          const hs = cPos.heroScale;
          const heroRx = (4.2 + noiseGen.rand() * 2.2) * hs;
          const heroRy = (3.0 + noiseGen.rand() * 2.4) * hs;
          const heroRz = (3.6 + noiseGen.rand() * 2.2) * hs;
          groups[idx % 3].push({
            x: cx, y: cy + heroRy * 0.30, z: cz,
            sx: heroRx, sy: heroRy, sz: heroRz,
            rx: (noiseGen.rand() - 0.5) * 0.24,
            ry: noiseGen.rand() * Math.PI * 2,
            rz: (noiseGen.rand() - 0.5) * 0.24
          });

          const companions = 3 + (idx % 2);
          for (let j = 0; j < companions; j++) {
            const ang = (j / companions) * Math.PI * 2 + noiseGen.rand() * 0.9;
            const dist = heroRx * (0.72 + noiseGen.rand() * 0.55) + 1.2;
            const bx = cx + Math.cos(ang) * dist;
            const bz = cz + Math.sin(ang) * dist;
            if (Math.abs(bx - plotCenterX) < PLOT_SIZE * 0.5 + 3.5 && Math.abs(bz - plotCenterZ) < PLOT_SIZE * 0.5 + 3.5) continue;
            const by = getTerrainHeight(bx, bz);
            const rx = 2.0 + noiseGen.rand() * 2.4;
            const ry = 1.4 + noiseGen.rand() * 2.2;
            const rz = 1.8 + noiseGen.rand() * 2.3;
            groups[(idx + j + 1) % 3].push({
              x: bx, y: by + ry * 0.26, z: bz,
              sx: rx, sy: ry, sz: rz,
              rx: (noiseGen.rand() - 0.5) * 0.45,
              ry: noiseGen.rand() * Math.PI * 2,
              rz: (noiseGen.rand() - 0.5) * 0.45
            });
          }

          for (let k = 0; k < 3; k++) {
            const ang = noiseGen.rand() * Math.PI * 2;
            const dist = heroRx * 1.15 + 2.2 + noiseGen.rand() * 5.0;
            const sxPos = cx + Math.cos(ang) * dist;
            const szPos = cz + Math.sin(ang) * dist;
            if (Math.abs(sxPos - plotCenterX) < PLOT_SIZE * 0.5 + 2.5 && Math.abs(szPos - plotCenterZ) < PLOT_SIZE * 0.5 + 2.5) continue;
            const syPos = getTerrainHeight(sxPos, szPos);
            const r = 0.75 + noiseGen.rand() * 1.15;
            groups[(idx + k + 2) % 3].push({
              x: sxPos, y: syPos + r * 0.22, z: szPos,
              sx: r * (1.0 + noiseGen.rand() * 0.5),
              sy: r * (0.62 + noiseGen.rand() * 0.45),
              sz: r * (0.9 + noiseGen.rand() * 0.5),
              rx: (noiseGen.rand() - 0.5) * 0.6,
              ry: noiseGen.rand() * Math.PI * 2,
              rz: (noiseGen.rand() - 0.5) * 0.6
            });
          }
        });

        const mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          vertexColors: true,
          map: granitePBR.map,
          normalMap: granitePBR.normalMap,
          normalScale: new THREE.Vector2(1.55, 1.55),
          roughnessMap: granitePBR.roughnessMap,
          roughness: 1.0,
          metalness: 0.07,
          envMapIntensity: 0.95
        });
        attachRockSnowShader(mat);

        const seeds = [31415, 62831, 94247];
        const dummy = new THREE.Object3D();
        groups.forEach((list, gIdx) => {
          if (list.length === 0) return;
          const geo = createSculptedRockGeometry(seeds[gIdx], 4, true);
          const inst = new THREE.InstancedMesh(geo, mat, list.length);
          inst.castShadow = true;
          inst.receiveShadow = true;
          for (let i = 0; i < list.length; i++) {
            const b = list[i];
            dummy.position.set(b.x, b.y, b.z);
            dummy.rotation.set(b.rx, b.ry, b.rz);
            dummy.scale.set(b.sx, b.sy, b.sz);
            dummy.updateMatrix();
            inst.setMatrixAt(i, dummy.matrix);
          }
          inst.instanceMatrix.needsUpdate = true;
          worldGroup.add(inst);
        });
      }

      // ---------------------------------------------------------
      // 7.3 超写实河流与高山湖泊 Shader
      // ---------------------------------------------------------
      function buildWater() {
        const segs = 160;
        const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
        geo.rotateX(-Math.PI / 2);

        const pos = geo.attributes.position;
        const terrainHeights = new Float32Array(pos.count);
        const flowDirs = new Float32Array(pos.count * 2);

        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          terrainHeights[i] = getTerrainHeight(x, z);
          const dx = getRiverCenterX(z + 2.0) - getRiverCenterX(z - 2.0);
          const dz = 4.0;
          const len = Math.hypot(dx, dz) || 1;
          flowDirs[i * 2] = dx / len;
          flowDirs[i * 2 + 1] = dz / len;
        }
        geo.setAttribute('aTerrainHeight', new THREE.BufferAttribute(terrainHeights, 1));
        geo.setAttribute('aFlowDir', new THREE.BufferAttribute(flowDirs, 2));

        waterUniforms = {
          uTime: { value: 0 },
          uDeepColor: { value: new THREE.Color(0x062538) },
          uMidColor: { value: new THREE.Color(0x0f5a6d) },
          uShallowColor: { value: new THREE.Color(0x3cb3a6) },
          uSkyTopColor: { value: new THREE.Color(0x1f5ca8) },
          uSkyHorizonColor: { value: new THREE.Color(0xb8def7) },
          uSunColor: { value: new THREE.Color(0xfff4d6) },
          uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.4).normalize() },
          uFogColor: { value: fog.color },
          uFogDensity: { value: state.fogDensity },
          uSunIntensity: { value: 1.35 },
          uRiverRocks: { value: riverRockUniformArray }
        };

        const mat = new THREE.ShaderMaterial({
          transparent: true,
          uniforms: waterUniforms,
          vertexShader: `
            attribute float aTerrainHeight;
            attribute vec2 aFlowDir;
            uniform float uTime;
            varying vec3 vWorldPos;
            varying float vDepth;
            varying vec2 vFlowDir;

            void main() {
              vec3 p = position;
              float depth = max(0.0, -aTerrainHeight);
              float flowCoord = dot(p.xz, aFlowDir);
              float w1 = sin(flowCoord * 0.22 - uTime * 2.2) * 0.08;
              float w2 = cos(p.x * 0.19 - p.z * 0.14 - uTime * 1.6) * 0.05;
              p.y += (w1 + w2) * smoothstep(0.0, 2.0, depth);

              vec4 wp = modelMatrix * vec4(p, 1.0);
              vWorldPos = wp.xyz;
              vDepth = -aTerrainHeight;
              vFlowDir = aFlowDir;
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: `
            #define MAX_ROCKS 24
            uniform float uTime;
            uniform vec3 uDeepColor;
            uniform vec3 uMidColor;
            uniform vec3 uShallowColor;
            uniform vec3 uSkyTopColor;
            uniform vec3 uSkyHorizonColor;
            uniform vec3 uSunColor;
            uniform vec3 uSunDir;
            uniform vec3 uFogColor;
            uniform float uFogDensity;
            uniform float uSunIntensity;
            uniform vec4 uRiverRocks[MAX_ROCKS];

            varying vec3 vWorldPos;
            varying float vDepth;
            varying vec2 vFlowDir;

            float hash(vec2 p) {
              return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
            }

            float vnoise(vec2 p) {
              vec2 i = floor(p);
              vec2 f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
                u.y
              );
            }

            float sampleFlowWaves(vec2 p, vec2 flow, float t) {
              vec2 perp = vec2(-flow.y, flow.x);
              vec2 fuv = vec2(dot(p, perp), dot(p, flow));
              float h = 0.0;
              h += vnoise(fuv * vec2(0.24, 0.16) - vec2(0.0, t * 1.15)) * 0.38;
              h += vnoise(fuv * vec2(0.52, 0.34) - vec2(t * 0.18, t * 1.75)) * 0.27;
              h += vnoise(fuv * vec2(1.05, 0.72) - vec2(-t * 0.25, t * 2.35)) * 0.18;
              h += vnoise(fuv * vec2(2.2, 1.55)  - vec2(t * 0.35, t * 3.10)) * 0.11;
              h += vnoise(fuv * vec2(4.2, 3.1)   - vec2(-t * 0.5, t * 4.20)) * 0.06;
              return h;
            }

            void main() {
              if (vDepth < -0.25) discard;

              vec2 uv = vWorldPos.xz;
              vec2 flow = normalize(vFlowDir);
              float dist = length(cameraPosition - vWorldPos);

              float rockFoam = 0.0;
              float rockAO = 1.0;
              float turbulence = 0.0;
              for (int i = 0; i < MAX_ROCKS; i++) {
                vec4 rk = uRiverRocks[i];
                if (rk.w < 0.5) break;
                vec2 toP = uv - rk.xy;
                float rDist = length(toP);
                float r = rk.z;
                if (rDist < r * 4.2) {
                  float ring = smoothstep(r * 1.55, r * 0.82, rDist);
                  rockFoam = max(rockFoam, ring * 0.95);
                  float along = dot(toP, flow);
                  float across = abs(dot(toP, vec2(-flow.y, flow.x)));
                  if (along > 0.0 && along < r * 4.0) {
                    float wakeWidth = r * (0.85 + along / (r * 3.2));
                    float wake = (1.0 - smoothstep(0.0, wakeWidth, across)) * (1.0 - along / (r * 4.0));
                    rockFoam = max(rockFoam, wake * 0.82);
                    turbulence = max(turbulence, wake);
                  }
                  rockAO = min(rockAO, smoothstep(r * 0.75, r * 1.7, rDist) * 0.45 + 0.55);
                }
              }

              float eps = mix(0.16, 0.58, clamp(dist / 250.0, 0.0, 1.0));
              float hC = sampleFlowWaves(uv, flow, uTime);
              float hX = sampleFlowWaves(uv + vec2(eps, 0.0), flow, uTime);
              float hZ = sampleFlowWaves(uv + vec2(0.0, eps), flow, uTime);

              float normalScale = mix(1.45, 0.58, clamp(dist / 320.0, 0.0, 1.0)) * (1.0 + turbulence * 0.9);
              vec3 N = normalize(vec3((hC - hX) * normalScale / eps, 1.0, (hC - hZ) * normalScale / eps));

              vec3 V = normalize(cameraPosition - vWorldPos);
              vec3 L = normalize(uSunDir);

              float NdotV = max(dot(N, V), 0.0);
              float fresnel = 0.025 + 0.975 * pow(1.0 - NdotV, 4.4);

              vec3 R = reflect(-V, N);
              float rElev = clamp(R.y, 0.0, 1.0);
              vec3 skyReflect = mix(uSkyHorizonColor, uSkyTopColor, pow(rElev, 0.52));
              float valleyReflectMask = smoothstep(0.24, 0.02, rElev);
              float peakWave = sin(atan(R.z, R.x) * 5.0 + 1.2) * 0.5 + 0.5;
              vec3 mountainReflectCol = mix(vec3(0.14, 0.28, 0.22), vec3(0.76, 0.84, 0.92), smoothstep(0.45, 0.85, peakWave) * smoothstep(0.02, 0.18, rElev));
              mountainReflectCol *= (0.45 + 0.55 * clamp(uSunIntensity, 0.25, 1.1));
              skyReflect = mix(skyReflect, mountainReflectCol, valleyReflectMask * 0.52);

              float d = max(0.0, vDepth);
              float shallowT = exp(-d * 0.52);
              float midT     = exp(-d * 0.19);
              vec3 waterBody = mix(uDeepColor, uMidColor, midT);
              waterBody = mix(waterBody, uShallowColor, shallowT);

              vec2 refrUV = uv + N.xz * min(d * 0.42, 1.3);
              float c1 = vnoise(refrUV * 0.95 - flow * uTime * 0.85);
              float c2 = vnoise(refrUV * 1.35 + vec2(-flow.y, flow.x) * uTime * 0.55);
              float caustics = pow(1.0 - abs(c1 - c2), 5.5);
              vec3 bedCol = mix(vec3(0.28, 0.26, 0.20), vec3(0.56, 0.50, 0.38), vnoise(refrUV * 2.2));
              bedCol += uSunColor * caustics * 0.65 * max(L.y, 0.0) * uSunIntensity;
              waterBody = mix(waterBody, bedCol, shallowT * 0.62) * rockAO;

              vec3 col = mix(waterBody, skyReflect, clamp(fresnel * 0.90, 0.05, 0.93));

              float sss = pow(max(dot(V, -L + N * 0.38), 0.0), 4.0) * max(L.y, 0.0);
              col += vec3(0.07, 0.46, 0.40) * sss * 0.36 * uSunIntensity;

              vec3 H = normalize(L + V);
              float NdotH = max(dot(N, H), 0.0);
              float specTight = pow(NdotH, 360.0) * 2.8;
              float specBroad = pow(NdotH, 48.0) * 0.26;
              col += uSunColor * (specTight + specBroad) * max(L.y + 0.08, 0.0) * uSunIntensity;

              float foamNoise = vnoise(uv * 1.3 - flow * uTime * 1.45) * 0.6
                              + vnoise(uv * 3.4 - flow * uTime * 2.35) * 0.4;
              float shoreEdge = smoothstep(1.25, 0.04, d);
              float shoreFoam = smoothstep(0.40, 0.78, shoreEdge * (0.52 + foamNoise * 0.95));
              shoreFoam = max(shoreFoam, smoothstep(0.24, 0.02, d) * (0.45 + 0.55 * foamNoise));

              float wakeFoam = smoothstep(0.22, 0.72, rockFoam * (0.55 + foamNoise * 1.05));
              float totalFoam = clamp(max(shoreFoam * 0.82, wakeFoam * 0.95), 0.0, 0.95);

              vec3 foamCol = mix(vec3(0.90, 0.95, 0.99), uSunColor, 0.16) * (0.48 + 0.52 * clamp(uSunIntensity, 0.25, 1.1));
              col = mix(col, foamCol, totalFoam);

              float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
              vec3 aerialCol = mix(uFogColor, uSkyHorizonColor * 0.95, 0.3);
              col = mix(col, aerialCol, clamp(fogFactor, 0.0, 1.0));

              float alpha = smoothstep(-0.08, 0.40, d) * mix(0.86, 0.99, max(fresnel, totalFoam));
              gl_FragColor = vec4(col, alpha);
            }
          `
        });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = WATER_LEVEL;
        worldGroup.add(mesh);
      }

      // ---------------------------------------------------------
      // 7.4 真实植物贴图草丛（Alpha 镂空真实草叶卡）+ 真实多树种森林
      // ---------------------------------------------------------
      function mergeBufferGeometries(geos) {
        let totalVerts = 0;
        let totalIndices = 0;
        geos.forEach(g => {
          totalVerts += g.attributes.position.count;
          totalIndices += g.index ? g.index.count : g.attributes.position.count;
        });

        const positions = new Float32Array(totalVerts * 3);
        const normals = new Float32Array(totalVerts * 3);
        const uvs = new Float32Array(totalVerts * 2);
        const colors = new Float32Array(totalVerts * 3);
        const indices = new Uint32Array(totalIndices);

        let vOff = 0;
        let iOff = 0;
        geos.forEach(g => {
          const p = g.attributes.position;
          const n = g.attributes.normal;
          const u = g.attributes.uv;
          const c = g.attributes.color;
          const count = p.count;

          for (let i = 0; i < count; i++) {
            positions[(vOff + i) * 3]     = p.getX(i);
            positions[(vOff + i) * 3 + 1] = p.getY(i);
            positions[(vOff + i) * 3 + 2] = p.getZ(i);
            if (n) {
              normals[(vOff + i) * 3]     = n.getX(i);
              normals[(vOff + i) * 3 + 1] = n.getY(i);
              normals[(vOff + i) * 3 + 2] = n.getZ(i);
            }
            if (u) {
              uvs[(vOff + i) * 2]     = u.getX(i);
              uvs[(vOff + i) * 2 + 1] = u.getY(i);
            }
            if (c) {
              colors[(vOff + i) * 3]     = c.getX(i);
              colors[(vOff + i) * 3 + 1] = c.getY(i);
              colors[(vOff + i) * 3 + 2] = c.getZ(i);
            } else {
              colors[(vOff + i) * 3] = 1;
              colors[(vOff + i) * 3 + 1] = 1;
              colors[(vOff + i) * 3 + 2] = 1;
            }
          }

          if (g.index) {
            for (let i = 0; i < g.index.count; i++) {
              indices[iOff + i] = g.index.getX(i) + vOff;
            }
            iOff += g.index.count;
          } else {
            for (let i = 0; i < count; i++) {
              indices[iOff + i] = vOff + i;
            }
            iOff += count;
          }
          vOff += count;
        });

        const merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        merged.setIndex(new THREE.BufferAttribute(indices, 1));
        return merged;
      }

      // =========================================================
      // 7.4a TreeGen 递归分枝树生成器（参考 ez-tree：多级弯曲锥形枝干 + 球面化法线蓬松树冠）
      // =========================================================
      function generateTreeGenArchetype(cfg) {
        let rng = (cfg.seed >>> 0) || 12345;
        const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

        const bPos = [], bNorm = [], bUv = [], bIdx = [];
        const lPos = [], lNorm = [], lUv = [], lCol = [], lIdx = [];

        const upVec = new THREE.Vector3(0, 1, 0);
        const tmpVec = new THREE.Vector3();
        const tmpDir = new THREE.Vector3();
        const tmpSide = new THREE.Vector3();
        const tmpNormal = new THREE.Vector3();
        const qStep = new THREE.Quaternion();
        const eStep = new THREE.Euler();

        // 估算树冠中心，用于将叶片法线球面化外指（消除平面卡片接缝感，实现立体受光）
        const crownCenter = new THREE.Vector3(0, cfg.crownCenterY, 0);

        function addLeafCluster(center, size, aoBase) {
          const cards = cfg.isConifer ? 3 : 2;
          const baseYaw = rand() * Math.PI * 2;
          const pitchJitter = (rand() - 0.5) * 0.65;
          const rollJitter = (rand() - 0.5) * 0.55;

          // 外指球面法线，让整棵树冠像真实立体体积一样接受太阳光与阴影
          const sphereN = tmpNormal.copy(center).sub(crownCenter);
          if (sphereN.lengthSq() < 0.01) sphereN.set(0, 1, 0);
          else sphereN.normalize();
          sphereN.y = Math.max(0.15, sphereN.y * 0.85 + 0.25);
          sphereN.normalize();

          const hSize = size * 0.5;
          const corners = [
            [-hSize, -hSize, 0, 0, 0],
            [ hSize, -hSize, 0, 1, 0],
            [ hSize,  hSize, 0, 1, 1],
            [-hSize,  hSize, 0, 0, 1]
          ];

          for (let c = 0; c < cards; c++) {
            const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
              pitchJitter + (c === 2 ? 0.85 : (c === 1 ? -0.25 : 0.2)),
              baseYaw + (c * Math.PI) / cards,
              rollJitter
            ));
            const baseV = lPos.length / 3;
            for (let k = 0; k < 4; k++) {
              const pt = tmpVec.set(corners[k][0], corners[k][1], corners[k][2]).applyQuaternion(q).add(center);
              lPos.push(pt.x, pt.y, pt.z);
              lNorm.push(sphereN.x, sphereN.y, sphereN.z);
              lUv.push(corners[k][3], corners[k][4]);
              // 顶部与外围叶片更明亮，内部自然压暗
              const vertAO = Math.min(1.12, aoBase * (0.86 + 0.22 * corners[k][4]));
              lCol.push(vertAO, vertAO, vertAO);
            }
            lIdx.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
          }
        }

        function growBranch(origin, orientation, length, radius, level) {
          const sections = cfg.sections[level];
          const radialSegs = cfg.radialSegs[level];
          const taper = cfg.taper[level];
          const gnarliness = cfg.gnarliness[level];
          const forceStrength = cfg.forceStrength[level];
          const forceDir = cfg.forceDir[level]; // +1 向光向上弯曲，-1 受重力微垂

          const secLen = length / sections;
          let curPos = origin.clone();
          let curQuat = orientation.clone();
          let arcV = 0;

          const ringStarts = [];
          const spinePoints = [];
          const spineQuats = [];
          const spineRadii = [];

          for (let s = 0; s <= sections; s++) {
            const t = s / sections;
            let r = radius * (1.0 - t * taper);
            // 主干底部自然树根外展
            if (level === 0 && t < 0.18) {
              r *= 1.0 + Math.pow((0.18 - t) / 0.18, 2.0) * 0.52;
            }
            r = Math.max(0.025, r);

            spinePoints.push(curPos.clone());
            spineQuats.push(curQuat.clone());
            spineRadii.push(r);

            const ringStart = bPos.length / 3;
            ringStarts.push(ringStart);

            for (let j = 0; j <= radialSegs; j++) {
              const ang = (j / radialSegs) * Math.PI * 2;
              tmpVec.set(Math.cos(ang), 0, Math.sin(ang)).applyQuaternion(curQuat);
              const vx = curPos.x + tmpVec.x * r;
              const vy = curPos.y + tmpVec.y * r;
              const vz = curPos.z + tmpVec.z * r;
              bPos.push(vx, vy, vz);
              bNorm.push(tmpVec.x, tmpVec.y, tmpVec.z);
              bUv.push(j / radialSegs, arcV * cfg.uvScaleV);
            }

            if (s < sections) {
              // 向前推进一段并叠加有机扭曲（gnarliness）与向光/重力弯曲（tropism）
              tmpDir.copy(upVec).applyQuaternion(curQuat);
              curPos.addScaledVector(tmpDir, secLen);
              arcV += secLen;

              eStep.set(
                (rand() - 0.5) * gnarliness,
                (rand() - 0.5) * gnarliness * 0.5,
                (rand() - 0.5) * gnarliness
              );
              qStep.setFromEuler(eStep);
              curQuat.multiply(qStep);

              // 向光/垂枝弯曲修正
              if (Math.abs(forceStrength) > 0.001) {
                const targetDir = tmpSide.set(0, forceDir, 0);
                const curDir = tmpDir.copy(upVec).applyQuaternion(curQuat);
                const bendQ = new THREE.Quaternion().setFromUnitVectors(curDir, targetDir);
                curQuat.slerp(bendQ.multiply(curQuat.clone()), Math.min(0.35, Math.abs(forceStrength)));
              }
            }
          }

          // 连接相邻截面成管状网格
          const stride = radialSegs + 1;
          for (let s = 0; s < sections; s++) {
            const r0 = ringStarts[s];
            const r1 = ringStarts[s + 1];
            for (let j = 0; j < radialSegs; j++) {
              const a = r0 + j;
              const b = r0 + j + 1;
              const c = r1 + j + 1;
              const d = r1 + j;
              bIdx.push(a, b, c, a, c, d);
            }
          }

          // 递归生长子枝条
          if (level < cfg.maxLevel) {
            const childCount = cfg.children[level];
            const startT = cfg.childStart[level];
            const goldenAngle = 2.3999632; // 黄金角叶序螺旋，避免枝条重叠
            let spin = rand() * Math.PI * 2;

            for (let c = 0; c < childCount; c++) {
              const frac = childCount > 1 ? c / (childCount - 1) : 0.7;
              const t = Math.min(0.96, startT + frac * (0.96 - startT) + (rand() - 0.5) * 0.04);
              const idxF = t * sections;
              const i0 = Math.min(sections - 1, Math.floor(idxF));
              const alpha = idxF - i0;

              const childOrigin = spinePoints[i0].clone().lerp(spinePoints[i0 + 1], alpha);
              const parentQuat = spineQuats[i0].clone().slerp(spineQuats[i0 + 1], alpha);
              const parentR = spineRadii[i0] * (1 - alpha) + spineRadii[i0 + 1] * alpha;

              spin += goldenAngle + (rand() - 0.5) * 0.45;
              const angleOut = cfg.branchAngle[level] * (0.82 + rand() * 0.36);

              const childQuat = parentQuat.clone()
                .multiply(new THREE.Quaternion().setFromAxisAngle(upVec, spin))
                .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), angleOut));

              // 针叶树越往树顶侧枝越短呈自然宝塔形；阔叶树上部枝条依然舒展
              const heightTaper = cfg.isConifer ? (1.15 - t * 0.82) : (0.92 + (1.0 - t) * 0.25);
              const childLen = length * cfg.childLenScale[level] * heightTaper * (0.82 + rand() * 0.36);
              const childRad = Math.max(0.03, parentR * cfg.childRadScale[level]);

              growBranch(childOrigin, childQuat, childLen, childRad, level + 1);
            }
          }

          // 在末级与次末级枝条上挂满立体枝叶簇
          if (level >= cfg.maxLevel - 1) {
            const leafSteps = level === cfg.maxLevel ? cfg.leavesPerTwig : Math.max(1, Math.floor(cfg.leavesPerTwig * 0.5));
            for (let k = 0; k < leafSteps; k++) {
              const lt = leafSteps > 1 ? (0.35 + (k / (leafSteps - 1)) * 0.65) : 0.95;
              const idxF = lt * sections;
              const i0 = Math.min(sections - 1, Math.floor(idxF));
              const alpha = idxF - i0;
              const lOrigin = spinePoints[i0].clone().lerp(spinePoints[i0 + 1], alpha);
              const ao = 0.72 + 0.34 * Math.min(1, lOrigin.y / (cfg.trunkLength * 1.15));
              const lSize = cfg.leafSize * (0.82 + rand() * 0.42);
              addLeafCluster(lOrigin, lSize, ao);
            }
          }

          // 针叶树主干顶端补充顶梢针叶
          if (cfg.isConifer && level === 0) {
            const topPt = spinePoints[sections];
            addLeafCluster(topPt.clone().add(new THREE.Vector3(0, 0.7, 0)), cfg.leafSize * 0.72, 1.08);
          }
        }

        growBranch(new THREE.Vector3(0, 0, 0), new THREE.Quaternion(), cfg.trunkLength, cfg.trunkRadius, 0);

        const branchGeo = new THREE.BufferGeometry();
        branchGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
        branchGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bNorm, 3));
        branchGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
        branchGeo.setIndex(bIdx);

        const leafGeo = new THREE.BufferGeometry();
        leafGeo.setAttribute('position', new THREE.Float32BufferAttribute(lPos, 3));
        leafGeo.setAttribute('normal', new THREE.Float32BufferAttribute(lNorm, 3));
        leafGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lUv, 2));
        leafGeo.setAttribute('color', new THREE.Float32BufferAttribute(lCol, 3));
        leafGeo.setIndex(lIdx);

        return { branchGeo, leafGeo };
      }

      // =========================================================
      // 7.4b 植物学阿尔卑斯高山柏树/云杉生成器（轮生层叠木质枝桠 + 顺枝排布立体羽状枝片）
      // =========================================================
      function generateAlpineConiferArchetype(cfg) {
        let rng = (cfg.seed >>> 0) || 20477;
        const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

        const bPos = [], bNorm = [], bUv = [], bIdx = [];
        const lPos = [], lNorm = [], lUv = [], lCol = [], lIdx = [];

        const upVec = new THREE.Vector3(0, 1, 0);
        const crownCenter = new THREE.Vector3(0, cfg.height * 0.48, 0);

        // 通用管状木质枝干段绘制（主干、轮生主枝、分叉侧枝统一生成）
        function addTube(points, radii, radialSegs, uvScaleV) {
          const ringStarts = [];
          let arcV = 0;
          const prevPos = points[0].clone();
          const tangent = new THREE.Vector3();
          const right = new THREE.Vector3();
          const fwd = new THREE.Vector3();
          const nrm = new THREE.Vector3();

          for (let s = 0; s < points.length; s++) {
            const p = points[s];
            if (s > 0) arcV += p.distanceTo(prevPos);
            prevPos.copy(p);

            if (s < points.length - 1) tangent.subVectors(points[s + 1], p).normalize();
            else tangent.subVectors(p, points[s - 1]).normalize();

            const ref = Math.abs(tangent.y) < 0.92 ? upVec : new THREE.Vector3(1, 0, 0);
            right.crossVectors(tangent, ref).normalize();
            fwd.crossVectors(right, tangent).normalize();

            const ringStart = bPos.length / 3;
            ringStarts.push(ringStart);
            const r = Math.max(0.018, radii[s]);

            for (let j = 0; j <= radialSegs; j++) {
              const ang = (j / radialSegs) * Math.PI * 2;
              const ca = Math.cos(ang), sa = Math.sin(ang);
              nrm.set(
                right.x * ca + fwd.x * sa,
                right.y * ca + fwd.y * sa,
                right.z * ca + fwd.z * sa
              ).normalize();
              bPos.push(p.x + nrm.x * r, p.y + nrm.y * r, p.z + nrm.z * r);
              bNorm.push(nrm.x, nrm.y, nrm.z);
              bUv.push(j / radialSegs, arcV * uvScaleV);
            }
          }

          for (let s = 0; s < points.length - 1; s++) {
            const r0 = ringStarts[s];
            const r1 = ringStarts[s + 1];
            for (let j = 0; j < radialSegs; j++) {
              const a = r0 + j, b = r0 + j + 1, c = r1 + j + 1, d = r1 + j;
              bIdx.push(a, b, c, a, c, d);
            }
          }
        }

        // 顺枝排布的 3D 羽状柏/松枝片（叶柄紧贴木质枝干，双翼微折形成真实立体层叠枝盘，绝不乱飘方块）
        function addAlignedFrond(anchor, dir, length, width, aoBase, rollAngle) {
          const d = dir.clone().normalize();
          const ref = Math.abs(d.y) < 0.94 ? upVec : new THREE.Vector3(1, 0, 0);
          const side = new THREE.Vector3().crossVectors(d, ref).normalize();
          const localUp = new THREE.Vector3().crossVectors(side, d).normalize();

          if (Math.abs(rollAngle) > 0.001) {
            const qRoll = new THREE.Quaternion().setFromAxisAngle(d, rollAngle);
            side.applyQuaternion(qRoll);
            localUp.applyQuaternion(qRoll);
          }

          const midPt = anchor.clone().addScaledVector(d, length * 0.55);
          const sphereN = midPt.clone().sub(crownCenter);
          if (sphereN.lengthSq() < 0.01) sphereN.set(0, 1, 0);
          else sphereN.normalize();
          sphereN.y = Math.max(0.18, sphereN.y * 0.72 + 0.36);
          sphereN.normalize();

          const hw = width * 0.5;
          const tipDrop = -length * 0.10; // 枝片末梢受重力自然微垂
          const p0 = anchor.clone().addScaledVector(side, -hw);
          const p1 = anchor.clone().addScaledVector(side,  hw);
          const p2 = anchor.clone().addScaledVector(d, length).addScaledVector(side,  hw * 0.86).addScaledVector(localUp, tipDrop);
          const p3 = anchor.clone().addScaledVector(d, length).addScaledVector(side, -hw * 0.86).addScaledVector(localUp, tipDrop);

          const baseV = lPos.length / 3;
          const quadPts = [p0, p1, p2, p3];
          const quadUvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
          for (let k = 0; k < 4; k++) {
            lPos.push(quadPts[k].x, quadPts[k].y, quadPts[k].z);
            lNorm.push(sphereN.x, sphereN.y, sphereN.z);
            lUv.push(quadUvs[k][0], quadUvs[k][1]);
            // 靠近树干根部自然压暗，向外伸展的受光叶梢更明亮立体
            const tipBoost = quadUvs[k][1] > 0.5 ? 1.08 : 0.80;
            const vCol = Math.min(1.14, aoBase * tipBoost);
            lCol.push(vCol, vCol, vCol);
          }
          lIdx.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
        }

        // 1. 笔直挺拔略带微弯的高山柏主干（底部自然树根外展，顶部收细为尖顶）
        const trunkSegs = 12;
        const trunkPts = [];
        const trunkRads = [];
        let swayX = 0, swayZ = 0;
        const swayDirX = (rand() - 0.5) * 0.35;
        const swayDirZ = (rand() - 0.5) * 0.35;

        for (let s = 0; s <= trunkSegs; s++) {
          const t = s / trunkSegs;
          swayX = Math.sin(t * Math.PI * 1.1) * swayDirX;
          swayZ = Math.sin(t * Math.PI * 0.9) * swayDirZ;
          trunkPts.push(new THREE.Vector3(swayX, t * cfg.height, swayZ));

          let r = cfg.trunkRadius * Math.pow(1.0 - t * 0.95, 0.88);
          if (t < 0.16) r *= 1.0 + Math.pow((0.16 - t) / 0.16, 2.0) * 0.48;
          trunkRads.push(Math.max(0.02, r));
        }
        addTube(trunkPts, trunkRads, 7, 0.46);

        function sampleTrunk(t) {
          const f = t * trunkSegs;
          const i0 = Math.min(trunkSegs - 1, Math.floor(f));
          const a = f - i0;
          return {
            pos: trunkPts[i0].clone().lerp(trunkPts[i0 + 1], a),
            rad: trunkRads[i0] * (1 - a) + trunkRads[i0 + 1] * a
          };
        }

        // 2. 密集轮生层叠枝盘（从下至上由宽阔舒展渐收为修长尖塔顶）
        const whorls = cfg.whorls;
        let angleAcc = rand() * Math.PI * 2;
        for (let w = 0; w < whorls; w++) {
          const wt = w / Math.max(1, whorls - 1); // 0 = 最低枝盘, 1 = 树冠顶梢
          const tTrunk = cfg.crownStart + wt * (0.96 - cfg.crownStart);

          // 高山柏呈修长饱满的尖塔/火焰轮廓：下层略宽、中层丰满、上层利落收尖
          const crownProfile = Math.pow(1.0 - wt * 0.92, cfg.profilePow) * (0.86 + 0.24 * Math.sin(Math.min(1, wt * 3.8) * Math.PI * 0.5));
          const boughsInWhorl = wt < 0.65 ? cfg.branchesPerWhorl : Math.max(3, cfg.branchesPerWhorl - 1);

          angleAcc += 0.72 + rand() * 0.35; // 错开上下层方位角，形成自然交错枝叶层

          for (let b = 0; b < boughsInWhorl; b++) {
            const az = angleAcc + (b / boughsInWhorl) * Math.PI * 2 + (rand() - 0.5) * 0.32;
            const localT = Math.max(cfg.crownStart, Math.min(0.97, tTrunk + (rand() - 0.5) * 0.028));
            const root = sampleTrunk(localT);

            const bLen = cfg.maxBranchLen * crownProfile * (0.84 + rand() * 0.32);
            if (bLen < 0.35) continue;

            // 下层主枝优雅外展微垂且枝梢微翘；越往树顶越自然上扬聚拢成尖顶
            const droopStart = cfg.baseDroop * (1.0 - wt * 1.15) + wt * cfg.topLift;
            const tipCurl = cfg.tipLift * (0.6 + wt * 0.7);
            const horizDir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
            const sideDir = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az));

            // 3 段弯曲木质主枝（清晰可见自然弧度）
            const bPts = [];
            const bRads = [];
            const bSegs = wt < 0.7 ? 3 : 2;
            const baseR = Math.max(0.032, root.rad * (0.44 + (1.0 - wt) * 0.14));

            for (let s = 0; s <= bSegs; s++) {
              const st = s / bSegs;
              const archY = st * droopStart * bLen + st * st * tipCurl * bLen;
              const wobble = Math.sin(st * Math.PI) * (rand() - 0.5) * 0.18 * bLen;
              const p = root.pos.clone()
                .addScaledVector(horizDir, st * bLen)
                .addScaledVector(sideDir, wobble)
                .add(new THREE.Vector3(0, archY, 0));
              bPts.push(p);
              bRads.push(baseR * (1.0 - st * 0.78));
            }
            addTube(bPts, bRads, 4, 0.55);

            // 主枝方向与顺枝立体羽状枝片（V 字微折双片 + 顶梢覆盖片）
            const bDir = new THREE.Vector3().subVectors(bPts[bPts.length - 1], bPts[0]).normalize();
            const ao = 0.70 + 0.36 * wt;
            const frondW = Math.max(0.75, bLen * cfg.frondWidthRatio * (0.88 + rand() * 0.24));
            const frondL = bLen * (0.82 + rand() * 0.22);
            const frondStart = bPts[0].clone().lerp(bPts[1], 0.22);

            // 双翼微折 3D 枝片：无论俯视、平视还是仰视都有饱满厚实的柏叶体积感
            addAlignedFrond(frondStart, bDir, frondL, frondW, ao,  0.34);
            addAlignedFrond(frondStart, bDir, frondL, frondW, ao, -0.34);

            // 中下层粗枝增加左右分叉侧枝与侧羽枝片，丰富层次与枝桠细节
            if (wt < 0.72 && bLen > 1.35) {
              for (let side of [-1, 1]) {
                const forkPt = bPts[1].clone();
                const subDir = bDir.clone()
                  .addScaledVector(sideDir, side * (0.52 + rand() * 0.22))
                  .add(new THREE.Vector3(0, 0.08 + wt * 0.16, 0))
                  .normalize();
                const subLen = bLen * (0.48 + rand() * 0.16);
                const subEnd = forkPt.clone().addScaledVector(subDir, subLen);
                addTube([forkPt, subEnd], [bRads[1] * 0.72, 0.022], 3, 0.6);
                addAlignedFrond(forkPt, subDir, subLen * 1.15, frondW * 0.68, ao * 0.96, side * 0.28);
              }
            }
          }
        }

        // 3. 树冠顶梢收尖：4 片环绕向上的紧密顶梢柏叶，构成标志性的阿尔卑斯尖塔树顶
        const apexBase = sampleTrunk(0.92).pos;
        const apexLen = cfg.height * 0.13;
        const apexW = cfg.maxBranchLen * 0.36;
        for (let a = 0; a < 4; a++) {
          const ang = (a / 4) * Math.PI * 2 + 0.3;
          const apexDir = new THREE.Vector3(Math.cos(ang) * 0.14, 0.99, Math.sin(ang) * 0.14).normalize();
          addAlignedFrond(apexBase, apexDir, apexLen, apexW, 1.06, ang);
        }

        const branchGeo = new THREE.BufferGeometry();
        branchGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
        branchGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bNorm, 3));
        branchGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
        branchGeo.setIndex(bIdx);

        const leafGeo = new THREE.BufferGeometry();
        leafGeo.setAttribute('position', new THREE.Float32BufferAttribute(lPos, 3));
        leafGeo.setAttribute('normal', new THREE.Float32BufferAttribute(lNorm, 3));
        leafGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lUv, 2));
        leafGeo.setAttribute('color', new THREE.Float32BufferAttribute(lCol, 3));
        leafGeo.setIndex(lIdx);

        return { branchGeo, leafGeo };
      }

      // 预设阿尔卑斯风格 TreeGen 树种原型（植物学轮生高山柏树 + 阿尔卑斯云杉为主，极少量白桦点缀）
      function createTreeGenLibrary() {
        // 1. 阿尔卑斯高山柏/云杉（主树种）：粗壮主干 + 宽展丰满的 16 层 6 枝轮生枝盘 + 大面积羽状针叶展开
        const tallCypress = generateAlpineConiferArchetype({
          seed: 20477,
          height: 19.2,
          trunkRadius: 0.64,
          crownStart: 0.12,
          whorls: 16,
          branchesPerWhorl: 6,
          maxBranchLen: 4.65,
          profilePow: 0.76,
          baseDroop: -0.20,
          topLift: 0.42,
          tipLift: 0.22,
          frondWidthRatio: 0.98
        });

        // 2. 阿尔卑斯欧洲云杉/冷杉：粗壮雄伟主干 + 宽阔舒展的层叠垂枝大冠幅
        const tallPine = generateAlpineConiferArchetype({
          seed: 10921,
          height: 17.8,
          trunkRadius: 0.74,
          crownStart: 0.14,
          whorls: 14,
          branchesPerWhorl: 6,
          maxBranchLen: 5.95,
          profilePow: 0.86,
          baseDroop: -0.30,
          topLift: 0.32,
          tipLift: 0.20,
          frondWidthRatio: 0.96
        });

        // 3. 河谷稀少点缀白桦（极少量低海拔点缀，突出阿尔卑斯针叶林主导风貌）
        const tallBirch = generateTreeGenArchetype({
          seed: 78219,
          isConifer: false,
          trunkLength: 12.6,
          trunkRadius: 0.40,
          crownCenterY: 10.2,
          maxLevel: 3,
          sections: [8, 4, 3, 2],
          radialSegs: [8, 5, 4, 3],
          taper: [0.74, 0.66, 0.62, 0.68],
          gnarliness: [0.12, 0.24, 0.28, 0.32],
          forceStrength: [0.05, 0.14, 0.06, 0.10],
          forceDir: [1, 1, 1, -1],
          children: [11, 3, 2, 0],
          childStart: [0.30, 0.30, 0.35, 0.5],
          branchAngle: [0.72, 0.64, 0.58, 0.5],
          childLenScale: [0.48, 0.56, 0.52, 0.4],
          childRadScale: [0.54, 0.55, 0.54, 0.5],
          leavesPerTwig: 2,
          leafSize: 2.45,
          uvScaleV: 0.48
        });

        // 4. 阿尔卑斯欧洲落叶松（Larix decidua）：优雅通透的层叠细枝针叶，春嫩绿、秋金黄、冬落叶露枝
        const europeanLarch = generateAlpineConiferArchetype({
          seed: 33917,
          height: 18.2,
          trunkRadius: 0.60,
          crownStart: 0.15,
          whorls: 14,
          branchesPerWhorl: 6,
          maxBranchLen: 5.10,
          profilePow: 0.84,
          baseDroop: -0.24,
          topLift: 0.34,
          tipLift: 0.26,
          frondWidthRatio: 0.90
        });

        // 5. 高海拔林线瑞士五针松（Pinus cembra）：苍劲风塑扭曲主干 + 宽展多头云朵状松针树冠
        const swissStonePine = generateTreeGenArchetype({
          seed: 51829,
          isConifer: false,
          trunkLength: 10.4,
          trunkRadius: 0.64,
          crownCenterY: 11.0,
          maxLevel: 3,
          sections: [8, 5, 3, 2],
          radialSegs: [8, 5, 4, 3],
          taper: [0.56, 0.62, 0.64, 0.68],
          gnarliness: [0.22, 0.34, 0.38, 0.40],
          forceStrength: [0.05, 0.14, 0.12, 0.08],
          forceDir: [1, 1, 1, 1],
          children: [8, 4, 3, 0],
          childStart: [0.36, 0.30, 0.35, 0.5],
          branchAngle: [0.92, 0.76, 0.62, 0.5],
          childLenScale: [0.62, 0.58, 0.50, 0.4],
          childRadScale: [0.56, 0.56, 0.54, 0.5],
          leavesPerTwig: 2,
          leafSize: 2.85,
          uvScaleV: 0.44
        });

        return { tallCypress, tallPine, europeanLarch, swissStonePine, tallBirch };
      }

      // 构建 64×64m 平整大草地及周边的照片级 3D 贴图草丛（告别纯色三角形草）
      function buildMeadowGrass() {
        const tuftCount = 12000;
        const grassPositions = [];
        const grassScales = [];
        const grassAngles = [];
        const grassShades = [];

        const flowerPositions = [];
        const flowerColors = [];
        const flowerPalette = [
          new THREE.Color(0xf8f4e3), // 自然白雏菊
          new THREE.Color(0xe5c158), // 暖黄高山野花
          new THREE.Color(0xb8aad9), // 淡紫野花
          new THREE.Color(0xe6a5a5)  // 浅粉野花
        ];

        const eps = 1.2;
        for (let i = 0; i < 28000 && grassPositions.length < tuftCount * 3; i++) {
          const inPlotZone = noiseGen.rand() < 0.72;
          let x, z;
          if (inPlotZone) {
            // 覆盖 80×80m 平整大草坪及周边缓坡
            x = plotCenterX + (noiseGen.rand() - 0.5) * 126;
            z = plotCenterZ + (noiseGen.rand() - 0.5) * 145;
          } else {
            z = (noiseGen.rand() - 0.5) * 240;
            const rx = getRiverCenterX(z);
            x = rx + (noiseGen.rand() > 0.5 ? 1 : -1) * (16 + noiseGen.rand() * 40);
          }

          const y = getTerrainHeight(x, z);
          if (y < 1.2 || y > 13.0) continue;

          const hx = getTerrainHeight(x + eps, z);
          const hz = getTerrainHeight(x, z + eps);
          const slopeY = 1.0 / Math.sqrt(((hx - y) / eps) ** 2 + ((hz - y) / eps) ** 2 + 1.0);
          if (slopeY < 0.85) continue;

          grassPositions.push(x, y - 0.04, z);
          // 平整草坪内部草高适中均匀，边缘略高更自然
          const flatBlend = getFlatPlotBlend(x, z);
          const baseScale = flatBlend > 0.8 ? (0.52 + noiseGen.rand() * 0.45) : (0.68 + noiseGen.rand() * 0.75);
          grassScales.push(baseScale);
          grassAngles.push(noiseGen.rand() * Math.PI * 2);
          grassShades.push(noiseGen.rand());

          if (flowerPositions.length < 750 * 3 && noiseGen.rand() < 0.055 && y > 2.0 && y < 7.5) {
            flowerPositions.push(x, y + 0.35 * baseScale, z);
            flowerColors.push(flowerPalette[Math.floor(noiseGen.rand() * flowerPalette.length)]);
          }
        }

        // 每簇草采用两片交叉的真实植物贴图草丛卡（Alpha 镂空 14 根弯曲草叶）
        const cardParts = [];
        for (let b = 0; b < 2; b++) {
          const g = new THREE.PlaneGeometry(1.15, 1.05, 1, 2);
          g.translate(0, 0.525, 0);
          g.rotateY(b * Math.PI * 0.5 + 0.25);
          cardParts.push(g);
        }
        const tuftGeo = mergeBufferGeometries(cardParts);
        cardParts.forEach(g => g.dispose());

        const actualCount = grassPositions.length / 3;
        const instGeo = new THREE.InstancedBufferGeometry();
        instGeo.index = tuftGeo.index;
        instGeo.attributes.position = tuftGeo.attributes.position;
        instGeo.attributes.normal = tuftGeo.attributes.normal;
        instGeo.attributes.uv = tuftGeo.attributes.uv;

        instGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(new Float32Array(grassPositions), 3));
        instGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(new Float32Array(grassScales), 1));
        instGeo.setAttribute('aAngle', new THREE.InstancedBufferAttribute(new Float32Array(grassAngles), 1));
        instGeo.setAttribute('aShade', new THREE.InstancedBufferAttribute(new Float32Array(grassShades), 1));
        instGeo.instanceCount = actualCount;
        tuftGeo.dispose();

        grassUniforms = {
          uTime: { value: 0 },
          uWindStrength: { value: state.windStrength },
          uSeasonTint: { value: SEASON_CONFIG[state.season].grassBladeTint.clone() },
          uWinterSnow: { value: SEASON_CONFIG[state.season].valleySnow },
          uGrassTuftTex: { value: grassTuftTex },
          uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.4).normalize() },
          uSunColor: { value: new THREE.Color(0xfff5e4) },
          uSkyColor: { value: new THREE.Color(0x9ec5e6) },
          uFogColor: { value: fog.color },
          uFogDensity: { value: state.fogDensity },
          uSunIntensity: { value: 1.35 }
        };

        // 3D 草丛升级为全 PBR MeshStandardMaterial（真实阴影接收 + 蜡质草叶微光泽 + 天空 IBL 环境光）
        const grassMat = new THREE.MeshStandardMaterial({
          map: grassTuftTex,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.66,
          metalness: 0.02,
          envMapIntensity: 0.78
        });

        grassMat.onBeforeCompile = shader => {
          shader.uniforms.uTime = grassUniforms.uTime;
          shader.uniforms.uWindStrength = grassUniforms.uWindStrength;
          shader.uniforms.uSeasonTint = grassUniforms.uSeasonTint;
          shader.uniforms.uWinterSnow = grassUniforms.uWinterSnow;

          shader.vertexShader = `
            attribute vec3 aOffset;
            attribute float aScale;
            attribute float aAngle;
            attribute float aShade;
            uniform float uTime;
            uniform float uWindStrength;
            varying float vGrassShade;
            varying vec3 vGrassWorldPos;
          ` + shader.vertexShader;

          shader.vertexShader = shader.vertexShader.replace(
            '#include <beginnormal_vertex>',
            `#include <beginnormal_vertex>
            objectNormal = vec3(0.0, 1.0, 0.0);`
          );

          shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vGrassShade = aShade;
            float tip = clamp(uv.y, 0.0, 1.0);
            float gc = cos(aAngle);
            float gs = sin(aAngle);
            vec3 localPos = vec3(
              position.x * gc - position.z * gs,
              position.y,
              position.x * gs + position.z * gc
            ) * aScale;
            float windSpeed = 1.6 + uWindStrength * 1.1;
            float windWave = sin(aOffset.x * 0.075 + aOffset.z * 0.055 + uTime * windSpeed)
                           + 0.45 * cos(aOffset.x * 0.16 - uTime * (windSpeed * 1.45));
            float gustLean = uWindStrength * 0.16;
            localPos.x += (windWave * 0.24 * uWindStrength + gustLean) * tip * tip * aScale;
            localPos.z += (windWave * 0.13 * uWindStrength + gustLean * 0.45) * tip * tip * aScale;
            transformed = aOffset + localPos;
            vGrassWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
          );

          shader.fragmentShader = `
            uniform vec3 uSeasonTint;
            uniform float uWinterSnow;
            varying float vGrassShade;
            varying vec3 vGrassWorldPos;
          ` + shader.fragmentShader;

          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            float patchWave = sin(vGrassWorldPos.x * 0.045 + cos(vGrassWorldPos.z * 0.038) * 1.4) * 0.5 + 0.5;
            vec3 coolTint = vec3(0.72, 0.88, 0.78);
            vec3 lushTint = vec3(0.96, 1.14, 0.82);
            vec3 warmTint = vec3(1.22, 1.06, 0.72);
            vec3 macroTint = mix(coolTint, warmTint, smoothstep(0.25, 0.82, patchWave));
            vec3 instTint = mix(lushTint, vec3(0.82, 0.94, 0.80), vGrassShade);
            diffuseColor.rgb *= mix(instTint, macroTint, 0.55) * uSeasonTint;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.93, 0.98), uWinterSnow * 0.72);`
          );

          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            roughnessFactor = mix(0.66, 0.58, uWinterSnow);`
          );
        };

        const grassMesh = new THREE.Mesh(instGeo, grassMat);
        grassMesh.receiveShadow = true;
        grassMesh.frustumCulled = false;
        worldGroup.add(grassMesh);

        if (flowerColors.length > 0) {
          const fGeo = new THREE.OctahedronGeometry(0.14, 0);
          const fMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
          const fInst = new THREE.InstancedMesh(fGeo, fMat, flowerColors.length);
          const dummy = new THREE.Object3D();
          for (let i = 0; i < flowerColors.length; i++) {
            dummy.position.set(flowerPositions[i * 3], flowerPositions[i * 3 + 1], flowerPositions[i * 3 + 2]);
            dummy.rotation.set(i, i * 1.3, 0);
            dummy.scale.setScalar(0.65 + (i % 5) * 0.14);
            dummy.updateMatrix();
            fInst.setMatrixAt(i, dummy.matrix);
            fInst.setColorAt(i, flowerColors[i]);
          }
          fInst.instanceMatrix.needsUpdate = true;
          if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
          fInst.visible = SEASON_CONFIG[state.season].showFlowers;
          flowersMeshRef = fInst;
          worldGroup.add(fInst);
        }
      }

      function buildForestAndRocks() {
        const cypressCandidates = [];
        const pineCandidates = [];
        const larchCandidates = [];
        const stonePineCandidates = [];
        const birchCandidates = [];
        const rockCandidates = [];
        deciduousLeafMeshes = [];

        // 网格最小间距过滤，防止树木彼此穿模重叠，同时实现更自然的随机疏密分布
        const occupied = new Set();
        const cellSize = 4.6;
        function tryOccupy(x, z) {
          const cx = Math.floor(x / cellSize);
          const cz = Math.floor(z / cellSize);
          const key = cx + ',' + cz;
          if (occupied.has(key)) return false;
          occupied.add(key);
          return true;
        }

        // 岩石独立最小间距过滤（12m 网格），防止河滩与对岸巨石扎堆重叠
        const rockOccupied = new Set();
        function tryOccupyRock(x, z, gridSize) {
          const cx = Math.floor(x / gridSize);
          const cz = Math.floor(z / gridSize);
          const key = cx + ',' + cz;
          if (rockOccupied.has(key)) return false;
          rockOccupied.add(key);
          return true;
        }

        const sampleCount = 16000;
        const eps = 1.2;
        for (let i = 0; i < sampleCount; i++) {
          const x = (noiseGen.rand() - 0.5) * (WORLD_SIZE * 0.88);
          const z = (noiseGen.rand() - 0.5) * (WORLD_SIZE * 0.88);
          const y = getTerrainHeight(x, z);

          if (y < 0.8 || y > 62) continue;

          // 严格清空 80×80m 开阔建房草地（含 64×64m 区域），不放树和石头
          if (Math.abs(x - plotCenterX) < PLOT_FLAT_HALF + 5 && Math.abs(z - plotCenterZ) < PLOT_FLAT_HALF + 5) {
            continue;
          }

          const rx = getRiverCenterX(z);
          // 平地朝向河道的观景视廊：核心河岸区大幅清疏树木，避免遮挡河面与对岸雪山风景
          const inRiverfrontCore = (x >= plotCenterX + PLOT_FLAT_HALF - 4 && x <= rx + 6 && Math.abs(z - plotCenterZ) < PLOT_FLAT_HALF + 16);
          const inRiverfrontShoulder = (!inRiverfrontCore && x >= plotCenterX + PLOT_FLAT_HALF - 4 && x <= rx + 10 && Math.abs(z - plotCenterZ) < PLOT_FLAT_HALF + 44);

          const hx = getTerrainHeight(x + eps, z);
          const hz = getTerrainHeight(x, z + eps);
          const slopeY = 1.0 / Math.sqrt(((hx - y) / eps) ** 2 + ((hz - y) / eps) ** 2 + 1.0);

          // 多尺度有机概率分布：大范围密林 + 林间空地 + 独立散生孤树 + 随海拔自然稀疏的林线
          const groveA = noiseGen.fbm(x * 0.011 + 7.3, z * 0.011 - 4.1, 2) * 0.5 + 0.5;
          const groveB = noiseGen.fbm(x * 0.029 - 12.0, z * 0.029 + 9.4, 2) * 0.5 + 0.5;
          const altitudeThin = 1.0 - Math.max(0, (y - 34.0) / 26.0);
          // 即使在林间空地也有 8% 概率长出独立散生大树，告别呆板团块边界
          let spawnProb = Math.max(0.08, groveA * 0.72 + groveB * 0.35 - 0.24) * altitudeThin;
          if (inRiverfrontCore) spawnProb = 0.0;
          else if (inRiverfrontShoulder) spawnProb *= 0.16;

          if (y > 2.2 && y < 56.0 && slopeY > 0.52 && noiseGen.rand() < spawnProb) {
            if (!tryOccupy(x, z)) continue;

            const roll = noiseGen.rand();
            const isLowland = y < 14.0;
            const isTimberline = y > 24.0;
            // 真实阿尔卑斯垂直林带：
            // ① 高海拔林线 (y > 24m)：风塑瑞士五针松 + 欧洲落叶松 + 耐寒云杉/高山柏
            // ② 中山针叶林带 (10~24m)：高山柏 + 欧洲云杉为主，混交欧洲落叶松
            // ③ 低海拔河谷 (y < 14m)：高山柏 + 云杉 + 少量点缀垂枝白桦
            // 三龄阶自然错落大小分布：28% 幼树、48% 壮年粗壮主林、24% 参天古树巨木
            const ageRoll = noiseGen.rand();
            let sW, sH;
            if (ageRoll < 0.28) {
              sW = 0.58 + noiseGen.rand() * 0.30;
              sH = 0.46 + noiseGen.rand() * 0.30;
            } else if (ageRoll < 0.76) {
              sW = 0.96 + noiseGen.rand() * 0.42;
              sH = 0.85 + noiseGen.rand() * 0.48;
            } else {
              sW = 1.36 + noiseGen.rand() * 0.48;
              sH = 1.40 + noiseGen.rand() * 0.62;
            }

            if (isTimberline && roll < 0.36 && stonePineCandidates.length < 155) {
              stonePineCandidates.push({
                x, y, z,
                scaleW: sW * 1.05,
                scaleH: sH * 0.80,
                rotY: noiseGen.rand() * Math.PI * 2,
                tiltX: (noiseGen.rand() - 0.5) * 0.14,
                tiltZ: (noiseGen.rand() - 0.5) * 0.14,
                shade: noiseGen.rand()
              });
            } else if (y > 9.0 && roll < (isTimberline ? 0.66 : 0.24) && larchCandidates.length < 210) {
              larchCandidates.push({
                x, y, z,
                scaleW: sW * 1.02,
                scaleH: sH * 0.96,
                rotY: noiseGen.rand() * Math.PI * 2,
                tiltX: (noiseGen.rand() - 0.5) * 0.08,
                tiltZ: (noiseGen.rand() - 0.5) * 0.08,
                shade: noiseGen.rand()
              });
            } else if (roll < 0.62 && cypressCandidates.length < 480) {
              cypressCandidates.push({
                x, y, z,
                scaleW: sW * 1.04,
                scaleH: sH * 1.00,
                rotY: noiseGen.rand() * Math.PI * 2,
                tiltX: (noiseGen.rand() - 0.5) * 0.07,
                tiltZ: (noiseGen.rand() - 0.5) * 0.07,
                shade: noiseGen.rand()
              });
            } else if ((!isLowland || roll < 0.93) && pineCandidates.length < 340) {
              pineCandidates.push({
                x, y, z,
                scaleW: sW * 1.10,
                scaleH: sH * 0.98,
                rotY: noiseGen.rand() * Math.PI * 2,
                tiltX: (noiseGen.rand() - 0.5) * 0.08,
                tiltZ: (noiseGen.rand() - 0.5) * 0.08,
                shade: noiseGen.rand()
              });
            } else if (isLowland && birchCandidates.length < 70) {
              birchCandidates.push({
                x, y, z,
                scaleW: sW * 0.92,
                scaleH: sH * 0.88,
                rotY: noiseGen.rand() * Math.PI * 2,
                tiltX: (noiseGen.rand() - 0.5) * 0.09,
                tiltZ: (noiseGen.rand() - 0.5) * 0.09,
                shade: noiseGen.rand()
              });
            }
          } else if (y > 0.35 && y < 12.0 && !inRiverfrontCore && rockCandidates.length < 135) {
            const isOppositeBank = (x > rx + 4 && Math.abs(z - plotCenterZ) < PLOT_FLAT_HALF + 52);
            const rockChance = isOppositeBank
              ? (y < 4.5 ? 0.07 : 0.04)
              : (y < 4.8 ? 0.16 : 0.08);
            if (noiseGen.rand() < rockChance && tryOccupyRock(x, z, isOppositeBank ? 18.0 : 12.0)) {
              const szRoll = noiseGen.rand();
              let baseS = 0.75 + noiseGen.rand() * 0.95;
              let hRatio = 0.58 + noiseGen.rand() * 0.34;
              if (isOppositeBank) {
                // 平地对岸以稀疏自然的中小卵石/岩块点缀为主，绝不堆砌巨石群
                if (szRoll > 0.82) {
                  baseS = 1.6 + noiseGen.rand() * 1.1;
                  hRatio = 0.55 + noiseGen.rand() * 0.30;
                }
              } else if (szRoll > 0.90) {
                baseS = 2.8 + noiseGen.rand() * 1.8;
                hRatio = 0.64 + noiseGen.rand() * 0.36;
              } else if (szRoll > 0.55) {
                baseS = 1.5 + noiseGen.rand() * 1.3;
                hRatio = 0.60 + noiseGen.rand() * 0.34;
              }
              rockCandidates.push({
                x, y, z,
                sx: baseS * (0.85 + noiseGen.rand() * 0.45),
                sy: baseS * hRatio,
                sz: baseS * (0.85 + noiseGen.rand() * 0.45),
                rx: (noiseGen.rand() - 0.5) * 0.45,
                ry: noiseGen.rand() * Math.PI * 2,
                rz: (noiseGen.rand() - 0.5) * 0.45
              });
            }
          }
        }

        const lib = createTreeGenLibrary();
        exportTreeInstances = [];
        const pushExp = (type, arr) => arr.forEach(t => exportTreeInstances.push({ type, x: t.x, y: t.y - 0.45, z: t.z, scaleW: t.scaleW, scaleH: t.scaleH, rotY: t.rotY }));
        pushExp('cypress', cypressCandidates);
        pushExp('pine', pineCandidates);
        pushExp('larch', larchCandidates);
        pushExp('stone_pine', stonePineCandidates);
        pushExp('birch', birchCandidates);
        const dummy = new THREE.Object3D();
        const col = new THREE.Color();

        const pineBarkMat = new THREE.MeshStandardMaterial({
          map: pineBarkPair.map,
          normalMap: pineBarkPair.normalMap,
          normalScale: new THREE.Vector2(1.4, 1.4),
          roughnessMap: pineBarkPair.roughnessMap,
          roughness: 1.0,
          metalness: 0.04,
          envMapIntensity: 0.78
        });
        const birchBarkMat = new THREE.MeshStandardMaterial({
          map: birchBarkPair.map,
          normalMap: birchBarkPair.normalMap,
          normalScale: new THREE.Vector2(1.1, 1.1),
          roughnessMap: birchBarkPair.roughnessMap,
          roughness: 1.0,
          metalness: 0.04,
          envMapIntensity: 0.82
        });
        const cypressLeafMat = new THREE.MeshStandardMaterial({
          map: cypressFrondTex,
          alphaTest: 0.34,
          side: THREE.DoubleSide,
          vertexColors: true,
          roughness: 0.64,
          metalness: 0.03,
          envMapIntensity: 0.80
        });
        const pineLeafMat = new THREE.MeshStandardMaterial({
          map: pineFrondTex,
          alphaTest: 0.36,
          side: THREE.DoubleSide,
          vertexColors: true,
          roughness: 0.68,
          metalness: 0.03,
          envMapIntensity: 0.78
        });
        const broadleafMat = new THREE.MeshStandardMaterial({
          map: broadleafClusterTex,
          alphaTest: 0.38,
          side: THREE.DoubleSide,
          vertexColors: true,
          roughness: 0.60,
          metalness: 0.04,
          envMapIntensity: 0.82
        });

        const larchLeafMat = new THREE.MeshStandardMaterial({
          map: pineFrondTex,
          alphaTest: 0.34,
          side: THREE.DoubleSide,
          vertexColors: true,
          roughness: 0.62,
          metalness: 0.02,
          envMapIntensity: 0.80
        });

        attachTreeWindSway(pineBarkMat, false, 'bark');
        attachTreeWindSway(birchBarkMat, false, 'bark');
        attachTreeWindSway(cypressLeafMat, true, 'evergreen');
        attachTreeWindSway(pineLeafMat, true, 'evergreen');
        attachTreeWindSway(larchLeafMat, true, 'larch');
        attachTreeWindSway(broadleafMat, true, 'birch');
        seasonalMaterials = { cypress: cypressLeafMat, pine: pineLeafMat, larch: larchLeafMat, birch: broadleafMat };
        exportTreeArchetypes = { lib, pineBarkMat, birchBarkMat, cypressLeafMat, pineLeafMat, larchLeafMat, broadleafMat };

        function spawnTreeInstanced(archetype, barkMat, leafMat, list, colorFn) {
          if (list.length === 0) return;
          const bInst = new THREE.InstancedMesh(archetype.branchGeo, barkMat, list.length);
          const lInst = new THREE.InstancedMesh(archetype.leafGeo, leafMat, list.length);
          bInst.castShadow = true;
          bInst.receiveShadow = true;
          lInst.castShadow = true;
          lInst.receiveShadow = true;

          for (let i = 0; i < list.length; i++) {
            const t = list[i];
            dummy.position.set(t.x, t.y - 0.45, t.z);
            dummy.rotation.set(t.tiltX, t.rotY, t.tiltZ);
            dummy.scale.set(t.scaleW, t.scaleH, t.scaleW);
            dummy.updateMatrix();
            bInst.setMatrixAt(i, dummy.matrix);
            lInst.setMatrixAt(i, dummy.matrix);
            colorFn(t.shade, col);
            lInst.setColorAt(i, col);
          }
          bInst.instanceMatrix.needsUpdate = true;
          lInst.instanceMatrix.needsUpdate = true;
          if (lInst.instanceColor) lInst.instanceColor.needsUpdate = true;
          worldGroup.add(bInst, lInst);
          return lInst;
        }

        // 1. 阿尔卑斯高山柏树林（常绿，冬季枝冠覆雪）
        spawnTreeInstanced(lib.tallCypress, pineBarkMat, cypressLeafMat, cypressCandidates, (sh, c) => {
          const v = 0.72 + sh * 0.34;
          c.setRGB(v * (0.80 + sh * 0.12), v * (0.98 + sh * 0.05), v * (0.86 + (1 - sh) * 0.14));
        });

        // 2. 阿尔卑斯欧洲云杉/冷杉林（常绿，冬季枝冠覆雪）
        spawnTreeInstanced(lib.tallPine, pineBarkMat, pineLeafMat, pineCandidates, (sh, c) => {
          const v = 0.78 + sh * 0.34;
          c.setRGB(v * (0.90 + sh * 0.10), v, v * (0.86 + (1 - sh) * 0.12));
        });

        // 3. 阿尔卑斯欧洲落叶松（春夏明翠浅绿、秋季漫山金黄、冬季自动落叶露枝）
        const larchLeafInst = spawnTreeInstanced(lib.europeanLarch, pineBarkMat, larchLeafMat, larchCandidates, (sh, c) => {
          const v = 0.88 + sh * 0.28;
          c.setRGB(v * 0.96, v * 1.12, v * 0.76);
        });
        if (larchLeafInst) deciduousLeafMeshes.push(larchLeafInst);

        // 4. 高海拔林线瑞士五针松（苍劲风塑深蓝绿常绿松冠，冬季顶冠覆雪）
        spawnTreeInstanced(lib.swissStonePine, pineBarkMat, pineLeafMat, stonePineCandidates, (sh, c) => {
          const v = 0.74 + sh * 0.30;
          c.setRGB(v * 0.76, v * 0.96, v * 0.94);
        });

        // 5. 低谷垂枝白桦（秋呈金橙，冬季自动落叶露白皮细枝）
        const birchLeafInst = spawnTreeInstanced(lib.tallBirch, birchBarkMat, broadleafMat, birchCandidates, (sh, c) => {
          const v = 0.88 + sh * 0.26;
          c.setRGB(v * 0.98, v * 1.04, v * 0.84);
        });
        if (birchLeafInst) deciduousLeafMeshes.push(birchLeafInst);

        // 4. 山坡与岸边错落花岗岩块（劈裂花岗岩几何 + 凹凸贴图 + 冬季积雪）
        const rockGeo = createSculptedRockGeometry(77113, 3, true);
        const rockMat = new THREE.MeshStandardMaterial({
          color: 0xf6f8fa,
          vertexColors: true,
          map: granitePBR.map,
          normalMap: granitePBR.normalMap,
          normalScale: new THREE.Vector2(1.45, 1.45),
          roughnessMap: granitePBR.roughnessMap,
          roughness: 1.0,
          metalness: 0.07,
          envMapIntensity: 0.95
        });
        attachRockSnowShader(rockMat);
        const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCandidates.length);
        rockInst.castShadow = true;
        rockInst.receiveShadow = true;

        for (let i = 0; i < rockCandidates.length; i++) {
          const r = rockCandidates[i];
          dummy.position.set(r.x, r.y + r.sy * 0.20, r.z);
          dummy.rotation.set(r.rx, r.ry, r.rz);
          dummy.scale.set(r.sx, r.sy, r.sz);
          dummy.updateMatrix();
          rockInst.setMatrixAt(i, dummy.matrix);
        }
        rockInst.instanceMatrix.needsUpdate = true;
        worldGroup.add(rockInst);

        const totalTrees = cypressCandidates.length + pineCandidates.length + larchCandidates.length + stonePineCandidates.length + birchCandidates.length;
        
      }

      // ---------------------------------------------------------
      // 7.8 阿尔卑斯半山腰雨后/清晨山岚云雾带（贴坡柔和穿插 + 飘动卷云）
      // ---------------------------------------------------------
      function createMistPuffTexture() {
        const size = 256;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, size, size);

        const lobes = [
          { x: 0.50, y: 0.52, rx: 0.44, ry: 0.28, a: 0.34 },
          { x: 0.30, y: 0.56, rx: 0.30, ry: 0.22, a: 0.28 },
          { x: 0.70, y: 0.55, rx: 0.32, ry: 0.22, a: 0.26 },
          { x: 0.42, y: 0.42, rx: 0.26, ry: 0.20, a: 0.24 },
          { x: 0.60, y: 0.44, rx: 0.25, ry: 0.19, a: 0.22 },
          { x: 0.20, y: 0.60, rx: 0.20, ry: 0.14, a: 0.18 },
          { x: 0.80, y: 0.58, rx: 0.21, ry: 0.14, a: 0.18 }
        ];
        for (let i = 0; i < lobes.length; i++) {
          const lb = lobes[i];
          ctx.save();
          ctx.translate(lb.x * size, lb.y * size);
          ctx.scale(1.0, lb.ry / lb.rx);
          const r = lb.rx * size;
          const g = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
          g.addColorStop(0.0, 'rgba(255,255,255,' + lb.a + ')');
          g.addColorStop(0.45, 'rgba(248,252,255,' + (lb.a * 0.58) + ')');
          g.addColorStop(0.78, 'rgba(238,247,255,' + (lb.a * 0.18) + ')');
          g.addColorStop(1.0, 'rgba(235,245,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.needsUpdate = true;
        return tex;
      }

      function buildMountainMist() {
        mountainMistGroup = new THREE.Group();
        mountainMistSprites = [];

        mountainMistUniforms = {
          uTime: { value: 0 },
          uMistDensity: { value: state.mountainMist },
          uMorningBoost: { value: 1.18 },
          uWindOffset: { value: new THREE.Vector2(0, 0) },
          uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5).normalize() },
          uSunColor: { value: new THREE.Color(0xfff6e5) },
          uSkyColor: { value: new THREE.Color(0xb8def7) },
          uFogColor: { value: fog.color.clone() },
          uFogDensity: { value: state.fogDensity }
        };

        // 1) 多层贴合半山腰的体积感飘动云雾薄纱（y ≈ 26m ~ 68m）
        const layerDefs = [
          { y: 27.5, opacity: 0.56, scale: 0.0115, speed: 0.72, phase: 0.0 },
          { y: 37.5, opacity: 0.66, scale: 0.0098, speed: 0.95, phase: 1.7 },
          { y: 48.0, opacity: 0.64, scale: 0.0086, speed: 1.15, phase: 3.4 },
          { y: 58.5, opacity: 0.54, scale: 0.0078, speed: 1.32, phase: 5.1 },
          { y: 69.0, opacity: 0.42, scale: 0.0070, speed: 1.48, phase: 6.8 }
        ];

        const mistVertexShader = `
          attribute float aTerrainH;
          varying vec3 vWorldPos;
          varying float vTerrainH;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vTerrainH = aTerrainH;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `;

        const mistFragmentShader = `
          uniform float uTime;
          uniform float uMistDensity;
          uniform float uMorningBoost;
          uniform vec2 uWindOffset;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uSkyColor;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          uniform float uLayerOpacity;
          uniform float uNoiseScale;
          uniform float uLayerSpeed;
          uniform float uLayerPhase;

          varying vec3 vWorldPos;
          varying float vTerrainH;
          varying vec2 vUv;

          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }

          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }

          float fbmMist(vec2 p) {
            float v = 0.0;
            float a = 0.52;
            mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
            for (int i = 0; i < 4; i++) {
              v += a * vnoise(p);
              p = rot * p * 2.04 + vec2(13.7, 9.2);
              a *= 0.5;
            }
            return v;
          }

          void main() {
            if (uMistDensity <= 0.005) discard;

            float clearance = vWorldPos.y - vTerrainH;
            // 与山体柔和相交：彻底消除硬穿插折线
            float softIntersect = smoothstep(-2.5, 8.0, clearance);
            if (softIntersect <= 0.003) discard;

            // 紧贴半山腰坡面聚集，开阔河谷与平地草甸上方保持通透
            float flankHug = exp(-pow((clearance - 9.5) / 25.0, 2.0));
            float slopeBand = smoothstep(6.0, 24.0, vTerrainH) * 0.84 + 0.16;
            float highPeakFade = 1.0 - smoothstep(78.0, 108.0, vTerrainH) * 0.45;

            // 沿风向流动并带有卷曲域扭曲的山岚形态
            vec2 flowP = vWorldPos.xz * uNoiseScale + uWindOffset * (uLayerSpeed * 0.11) + vec2(uLayerPhase * 2.3, uLayerPhase * 1.4);
            vec2 warp = vec2(
              fbmMist(flowP * 0.72 + vec2(uTime * 0.014, -uTime * 0.009)),
              fbmMist(flowP * 0.72 + vec2(-uTime * 0.011, uTime * 0.013) + vec2(5.2, 1.3))
            );
            float n1 = fbmMist(flowP + (warp - 0.5) * 1.65);
            float n2 = fbmMist(flowP * 2.15 - uWindOffset * (uLayerSpeed * 0.06) + vec2(3.1, 7.4));
            float wisp = n1 * 0.72 + n2 * 0.28;

            // 形成轻盈断开的丝带状云带，而非整片死白遮盖
            float densityBias = clamp((uMistDensity - 1.0) * 0.14, -0.14, 0.16);
            float cloudMask = smoothstep(0.42 - densityBias, 0.78 - densityBias * 0.5, wisp);

            // 世界边缘与近相机柔化
            float worldFade = smoothstep(295.0, 185.0, length(vWorldPos.xz));
            float distCam = length(cameraPosition - vWorldPos);
            float camFade = smoothstep(8.0, 34.0, distCam);

            // 掠射角柔化：避免平视云片时出现薄纸边缘感
            vec3 viewDir = normalize(cameraPosition - vWorldPos);
            float grazing = smoothstep(0.02, 0.24, abs(viewDir.y));

            float alpha = cloudMask * softIntersect * (0.30 + 0.70 * flankHug) * slopeBand * highPeakFade * worldFade * camFade * (0.45 + 0.55 * grazing);
            alpha *= uLayerOpacity * uMistDensity * uMorningBoost;
            alpha = clamp(alpha, 0.0, 0.74);
            if (alpha < 0.008) discard;

            // 日出/晨光银边散射 + 背光冷蓝青阴影
            float sunScatter = pow(max(dot(-viewDir, normalize(uSunDir)), 0.0), 3.2);
            vec3 shadowCol = mix(uSkyColor * 0.86, vec3(0.76, 0.85, 0.94), 0.45);
            vec3 litCol = mix(vec3(0.97, 0.985, 1.0), uSunColor, 0.48);
            vec3 mistCol = mix(shadowCol, litCol, clamp(0.48 + wisp * 0.42 + sunScatter * 0.45, 0.0, 1.0));

            // 距离大气雾融合
            float fogF = 1.0 - exp(-pow(distCam * uFogDensity * 0.78, 2.0));
            mistCol = mix(mistCol, uFogColor, clamp(fogF, 0.0, 0.88));

            gl_FragColor = vec4(mistCol, alpha);
          }
        `;

        for (let l = 0; l < layerDefs.length; l++) {
          const ld = layerDefs[l];
          const geo = new THREE.PlaneGeometry(WORLD_SIZE * 0.94, WORLD_SIZE * 0.94, 84, 84);
          geo.rotateX(-Math.PI / 2);

          const pos = geo.attributes.position;
          const terrainHs = new Float32Array(pos.count);
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const z = pos.getZ(i);
            const th = getTerrainHeight(x, z);
            terrainHs[i] = th;
            const undulate = noiseGen.fbm(x * 0.007 + l * 9.3, z * 0.007 - l * 5.7, 3) * 4.5;
            pos.setY(i, ld.y + undulate);
          }
          geo.setAttribute('aTerrainH', new THREE.BufferAttribute(terrainHs, 1));

          const mat = new THREE.ShaderMaterial({
            uniforms: Object.assign({}, mountainMistUniforms, {
              uLayerOpacity: { value: ld.opacity },
              uNoiseScale: { value: ld.scale },
              uLayerSpeed: { value: ld.speed },
              uLayerPhase: { value: ld.phase }
            }),
            vertexShader: mistVertexShader,
            fragmentShader: mistFragmentShader,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
          });

          const mesh = new THREE.Mesh(geo, mat);
          mesh.renderOrder = 3 + l;
          mountainMistGroup.add(mesh);
        }

        // 2) 贴坡飘浮的半山腰卷云带（柔软蓬松云团，环绕山坳与针叶林上缘）
        const puffTex = createMistPuffTexture();
        mountainMistSpriteMat = new THREE.SpriteMaterial({
          map: puffTex,
          color: new THREE.Color(0xf4f8ff),
          transparent: true,
          opacity: 0.44,
          depthWrite: false,
          fog: true
        });

        let placed = 0;
        for (let attempt = 0; attempt < 900 && placed < 56; attempt++) {
          const x = (noiseGen.rand() - 0.5) * WORLD_SIZE * 0.84;
          const z = (noiseGen.rand() - 0.5) * WORLD_SIZE * 0.84;
          const h = getTerrainHeight(x, z);
          // 精准分布在半山腰区域（树线上缘到岩壁过渡带），避开草甸中心
          if (h < 22.0 || h > 66.0) continue;
          const distPlot = Math.hypot(x - plotCenterX, z - plotCenterZ);
          if (distPlot < 75.0) continue;

          const sMat = mountainMistSpriteMat.clone();
          const baseOp = 0.24 + noiseGen.rand() * 0.26;
          sMat.opacity = baseOp * Math.min(1.5, state.mountainMist);
          const sprite = new THREE.Sprite(sMat);
          const sy = h + 4.5 + noiseGen.rand() * 10.5;
          const sxScale = 44 + noiseGen.rand() * 54;
          const syScale = 13 + noiseGen.rand() * 14;
          sprite.position.set(x, sy, z);
          sprite.scale.set(sxScale, syScale, 1);
          sprite.renderOrder = 9;
          mountainMistGroup.add(sprite);

          mountainMistSprites.push({
            sprite,
            baseX: x,
            baseY: sy,
            baseZ: z,
            baseOpacity: baseOp,
            driftRange: 18 + noiseGen.rand() * 26,
            speed: 0.10 + noiseGen.rand() * 0.14,
            phase: noiseGen.rand() * Math.PI * 2
          });
          placed++;
        }

        worldGroup.add(mountainMistGroup);
      }

      // =========================================================
      
function initBirds() {
        const wingGeo = new THREE.BufferGeometry();
        const verts = new Float32Array([
          0, 0, 0.35,   -1.3, 0.1, -0.25,   0, 0, -0.35,
          0, 0, 0.35,    0, 0, -0.35,       1.3, 0.1, -0.25
        ]);
        wingGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
        wingGeo.computeVertexNormals();
        const birdMat = new THREE.MeshBasicMaterial({ color: 0x1e293b, side: THREE.DoubleSide });

        for (let i = 0; i < 22; i++) {
          const bird = new THREE.Mesh(wingGeo, birdMat);
          const scale = 0.75 + Math.random() * 0.55;
          bird.scale.setScalar(scale);
          birdsGroup.add(bird);
          birds.push({
            mesh: bird,
            radius: 38 + Math.random() * 95,
            speed: (0.14 + Math.random() * 0.12) * (Math.random() < 0.5 ? 1 : -1),
            angle: Math.random() * Math.PI * 2,
            height: 36 + Math.random() * 38,
            flapPhase: Math.random() * Math.PI * 2,
            cx: (Math.random() - 0.5) * 70,
            cz: (Math.random() - 0.5) * 90
          });
        }
      }

      
  currentSeed = 202612;
  noiseGen = createNoise(currentSeed);
  riverPhase1 = noiseGen.rand() * Math.PI * 2;
  riverPhase2 = noiseGen.rand() * Math.PI * 2;
  updatePlotCenter();

  buildTerrain();
  buildRiverRocks();
  buildFoothillScenicBoulders();
  buildWater();
  buildMeadowGrass();
  buildForestAndRocks();
  buildMountainMist();
  initBirds();
  worldGroup.add(birdsGroup);

  // Exact atmospheric sky dome from alpine-valley.html
  const skyGeo = new THREE.SphereGeometry(980, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x1f5ca8) },
      uHorizonColor: { value: new THREE.Color(0xb8def7) },
      uSunColor: { value: new THREE.Color(0xfff6e5) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.4).normalize() },
      uNightFactor: { value: 0.0 }
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uNightFactor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.55));
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = pow(sunAmt, 14.0) * 0.48 * (1.0 - uNightFactor * 0.7);
        float disc = smoothstep(0.9982, 0.9994, sunAmt) * (1.0 - uNightFactor * 0.5);
        sky += uSunColor * (halo + disc * 1.6);
        if (dir.y < 0.0) {
          sky = mix(uHorizonColor, uHorizonColor * 0.55, clamp(-dir.y * 4.0, 0.0, 1.0));
        }
        gl_FragColor = vec4(sky, 1.0);
      }
    `
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.position.set(plotCenterX, PLOT_ELEVATION, plotCenterZ);
  worldGroup.add(skyMesh);

  // Exact morning alpine sun & hemisphere lights
  const alpineSun = new THREE.DirectionalLight(0xfff5e4, 1.38);
  alpineSun.position.set(plotCenterX + 160, PLOT_ELEVATION + 180, plotCenterZ + 110);
  worldGroup.add(alpineSun);
  const alpineHemi = new THREE.HemisphereLight(0x8ecae6, 0x38422c, 0.65);
  worldGroup.add(alpineHemi);

  worldGroup.position.set(-plotCenterX, -PLOT_ELEVATION, -plotCenterZ);

  function update(dt, elapsedSec) {
    treeWindUniforms.uWindTime.value += dt;
    if (waterUniforms) waterUniforms.uTime.value += dt * state.waterSpeed;
    if (grassUniforms) grassUniforms.uTime.value += dt;
    if (mountainMistUniforms) {
      mountainMistUniforms.uTime.value += dt;
      mountainMistUniforms.uWindOffset.value.x += dt * (0.25 + state.windStrength * 0.45);
      mountainMistUniforms.uWindOffset.value.y += dt * (0.12 + state.windStrength * 0.22);
    }
    for (let i = 0; i < mountainMistSprites.length; i++) {
      const ms = mountainMistSprites[i];
      ms.sprite.position.x = ms.baseX + Math.sin(elapsedSec * ms.speed + ms.phase) * ms.driftRange;
      ms.sprite.position.y = ms.baseY + Math.cos(elapsedSec * ms.speed * 0.8 + ms.phase) * 1.4;
    }
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      b.angle += b.speed * dt;
      const bx = b.cx + Math.cos(b.angle) * b.radius;
      const bz = b.cz + Math.sin(b.angle) * b.radius;
      b.mesh.position.set(bx, b.height + Math.sin(elapsedSec * 1.4 + b.flapPhase) * 1.6, bz);
      b.mesh.rotation.y = -b.angle + (b.speed > 0 ? 0 : Math.PI);
      b.mesh.scale.y = 0.6 + Math.sin(elapsedSec * 9.5 + b.flapPhase) * 0.85;
    }
  }

  function dispose() {
    clearWorldGroup();
  }

  return { group: worldGroup, update, dispose };
}
