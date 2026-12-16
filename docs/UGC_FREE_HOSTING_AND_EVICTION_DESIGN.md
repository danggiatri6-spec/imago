# InRealm / WORLD 普通创作者零挂接费场景接入与人气自动淘汰设计文档

> 更新日期：2026-12-14  
> 文档状态：架构与开发规范（明确区分「当前已实现」与「规划待开发」）

---

## 1. 背景与核心商业/架构定位

随着 AI 辅助建模与 Web3D 生态成熟，越来越多普通创作者能够利用 **GitHub Pages、Cloudflare Pages、Vercel、Netlify、GitHub Releases** 等外部免费静态服务器部署自己的 3D 场景或资产包（例如 GitHub `HuberyLL/ponlai` 蓬莱海岛），但面临两大痛点：
1. **缺少曝光流量与统一社交入口**：单个个人网页没有发现广场、没有统一 VRM 化身漫游与多人社交生态。
2. **传统平台抽成或收上架/挂接费**：普通创作者希望零成本把自己的作品挂进一个活跃的 3D 世界广场。

因此，InRealm / WORLD 确立 **「创作者自带免费静态服务器 + 平台零挂接费 + 按人气自动淘汰」** 的轻资产平台模式：
- **谁来托管文件**：创作者自行使用外部免费服务器（GitHub Pages / Cloudflare Pages / Vercel / GitHub Releases 等）托管 GLB、KTX2 贴图或独立 Web3D 静态页面，**平台不承担重型静态文件存储与带宽费用**。
- **平台的「免费」定义**：**不收任何挂接费、上架费与接入抽成**，平台只保存轻量级注册元数据（名称、简介、封面、外部入口 URL / 资产 Manifest URL、人气指标，每条仅数 KB）。
- **为什么按人气自动淘汰**：确保公共广场与免费活跃名额始终保持高水准、高活跃、无死链——长期无人访问或外链失效的场景自动移出活跃广场，把曝光位留给真正受欢迎的新作品。

---

## 2. 当前工程基线（已实现 vs 规划中）

| 能力模块 | 当前状态 | 对应源码 / 说明 |
| --- | --- | --- |
| 独立多 Sim 隔离存档（物体/环境/元信息按 `worldId` 隔离） | **已实现** | `src/services/customSimsStore.ts`、`src/services/userPreferencesStore.ts` |
| 独立系统管理后台（与玩家端完全物理隔离） | **已实现** | `admin.html`、`src/admin/AdminConsoleApp.tsx` |
| 桌面高配 / 手机轻量双轨自动分档（LOD0/LOD1/LOD2 + WebGPU 检测） | **已实现** | `src/viewer/assets/renderPipelineTier.ts` |
| 外部 URL 资产包接入（支持直接绑定远程 HTTPS `.glb` / `.ktx2` / `.webp` 与 JSON Manifest） | **已实现** | `src/viewer/assets/compressedAssetLoaders.ts`、`ponlaiAssetPack.ts`、`simAssetRuntimeLoader.ts` |
| `HuberyLL/ponlai` 真实 PBR 贴图转化示范 Sim | **已实现** | `src/viewer/social/PonlaiIslandSceneLayer.tsx`、`ponlaiHeightfield.ts` |
| 普通创作者自助免费挂接入口（提交外部 URL / Manifest） | **规划中** | 面向普通创作者开放自助挂接，无需管理员代建 |
| 独立 Web3D 外部页面沙箱挂载（iframe + `inrealm-bridge` SDK） | **规划中** | 支持直接挂接创作者部署在 GitHub Pages / Vercel 的完整 Web3D 页面 |
| 外链存活巡检（CORS/HTTPS/404）+ 人气评分与三段式自动淘汰引擎 | **规划中** | 含 7 天新手保护、动态人气分、7 天预警倒计时与自动下架 |

---

## 3. 创作者自带免费服务器的双通道挂接架构

创作者可使用任意支持 HTTPS 与 CORS 的免费静态服务（推荐 **GitHub Pages、Cloudflare Pages、Vercel、Netlify、Cloudflare R2 免费层、GitHub Releases**）托管资源，并通过以下两种方式零费用挂接到 InRealm：

### 通道 A：外部资产包挂接（推荐 · 复用 InRealm 原生引擎与社交能力）
创作者在自己的免费服务器上放好 `.glb`（推荐 Draco 压缩）、`.ktx2` / `.webp` PBR 贴图与一份轻量 `manifest.json`，把 URL 填进 InRealm 即可挂接：
- **支持槽位**：`terrainGlb`（地形高模）、`bambooGlb` / 植被 GLB（自动全场 `InstancedMesh` 实例化）、`rockGlb`（带圆形阻挡与可踩踏顶面碰撞体）、`cliffAlbedoTex` / `cliffNormalTex` / `bambooLeafTex`。
- **平台自动赋予**：VRM 化身行走与贴地、水下浮力、SL 风格 Prim 建造与子部件编辑、多人联机聊天、拍照滤镜，以及 **桌面旗舰 / 手机流畅自动分档**。

### 通道 B：独立 Web3D 外部页面挂接（兼容 `ponlai` 类完整项目）
针对已将完整 Three.js / WebGPU / PlayCanvas 场景部署在 GitHub Pages / Cloudflare Pages 的创作者：
- 创作者直接提交 HTTPS 入口 URL（零挂接费）。
- 平台通过受限沙箱 `<iframe sandbox="allow-scripts allow-same-origin">` 嵌入加载，并通过轻量 `postMessage` 协议（`inrealm-bridge`）实现：
  - 下发当前用户的匿名 `sessionId` 与设备画质档位建议（桌面/移动）；
  - 接收场景内上报的**有效停留心跳**与**返回广场指令**；
  - 严格隔离主站凭证，拦截恶意弹窗、未授权跳转与挖矿脚本。

---

## 4. 免费挂接准入规范与外链健康检查

由于资源托管在创作者自己的免费服务器上，平台重点校验 **可用性、安全性与客户端性能红线**：

| 检查项 | 准入红线 | 校验与保护策略 |
| --- | --- | --- |
| 协议与跨域 | 必须为 **HTTPS**；资产包 URL 需开启 **CORS**（`Access-Control-Allow-Origin: *`） | 挂接提交时自动发起 `HEAD` / 预检，不通过则给出 GitHub Pages / Cloudflare 配置指引 |
| 单场景资源建议上限 | 推荐总加载体积 **≤ 25 MB**，贴图 **≤ 2048×2048**（KTX2 / WebP） | 加载器运行 `inspectGltfSceneResources`，超标自动在卡片标注「高配置建议」并强制移动端走 LOD2 |
| 外链存活巡检 | 定期检测创作者外部服务器是否 404 / 超时 / 证书失效 | 连续 3 次不可达自动标为「⚠️ 外链离线」，进入 7 天修复倒计时，逾期自动下架 |
| 单账号免费挂接上限 | 每位普通创作者同时最多挂接 **2–3 个免费活跃场景** | 防止批量刷榜占坑 |

---

## 5. 人气评分与三段式自动淘汰机制

淘汰机制只针对**平台广场的免费活跃挂接位**（不会删除创作者自己服务器上的文件），确保广场始终充满高人气、可正常访问的精品世界：

### 5.1 场景挂接生命周期状态机

```text
[创作者提交外部免费服务器 URL，零挂接费上架]
     │
     ▼
1. NEWCOMER_PROTECTED（新手冷启动保护期：7 天）
   - 自动进入广场「新晋发现」推荐位，获得冷启动曝光
   - 保护期内只要外链可访问即绝对免淘汰
     │  (满 7 天)
     ▼
2. ACTIVE（正式活跃挂接期）
   - 每日结算近 7 天滑动窗口人气分（Popularity Score）
   - 广场按人气排序展示；人气达标且外链正常则长期免费保留挂接
     │  (免费活跃槽位满载且排名垫底，或连续 14 天零有效访问，或外链连续离线)
     ▼
3. EVICTION_WARNING（即将淘汰预警期：7 天倒计时）
   - 场景卡片显示「⚠️ 7 天后移出广场 · 快来打卡复活」标签
   - 通知创作者：修复外链或拉升人气回到阈值以上即可自动恢复 ACTIVE
     │  (倒计时归零且仍未达标)
     ▼
4. UNLISTED / EVICTED（自动取消挂接）
   - 从公共广场下架并释放免费活跃槽位
   - 创作者自有服务器上的场景文件不受任何影响，优化后可重新申请挂接
```

### 5.2 动态人气分算法（防刷单设计）

采用 **7 天滑动时间窗口 + 指数衰减**，避免早期老图永久霸榜，也防止刷刷新点击：

$$\text{Score}(t) = \sum_{d=0}^{6} e^{-0.25 d} \cdot \left( 3.0 \cdot \text{UV}_d + 2.0 \cdot \text{ValidDwellMin}_d + 5.0 \cdot \text{Fav}_d + 4.0 \cdot \text{MultiSession}_d \right)$$

- **$\text{UV}_d$**：当日去重独立访客数（同一账号/设备 24 小时仅计 1 次，且须成功加载并有效停留 **≥ 30 秒**）。
- **$\text{ValidDwellMin}_d$**：有效停留总分钟数（单用户单日计分封顶 15 分钟，过滤挂机脚本）。
- **$\text{Fav}_d$**：新增收藏 / 点赞数（取消则扣除）。
- **$\text{MultiSession}_d$**：同房 ≥ 2 人同时在线的社交共在场次加权。

### 5.3 核心调控参数（系统管理后台可动态调整）

- `maxFreeActiveSlots`：公共广场免费活跃挂接槽位总上限（例如 MVP 阶段 100，按社区规模扩容）。
- `newcomerProtectionDays`：新手免淘汰保护天数（默认 `7` 天）。
- `warningGraceDays`：淘汰前预警倒计时天数（默认 `7` 天）。
- `minKeepAliveScore`：最低保活人气阈值。

---

## 6. 核心数据模型（TypeScript 契约）

```ts
export type MountedSceneLifecycleStatus =
  | "newcomer_protected"
  | "active"
  | "eviction_warning"
  | "evicted";

export type MountedSceneSourceMode = "external_asset_pack" | "external_web3d_page";

export interface MountedSceneMetrics {
  uniqueVisitors7d: number;
  validDwellMinutes7d: number;
  favoritesCount: number;
  multiplayerSessions7d: number;
  popularityScore: number;
  lastVisitedAtIso: string | null;
  lastHealthCheckOk: boolean;
}

export interface MountedSceneRecord {
  simId: string;
  ownerUserId: string;
  ownerDisplayName: string;
  title: string;
  description: string;
  sourceMode: MountedSceneSourceMode;
  /** 创作者自有免费服务器上的资产包 Manifest URL 或独立 Web3D 入口 URL */
  externalManifestUrl?: string;
  externalEntryUrl?: string;
  hostingProviderHint?: "github-pages" | "cloudflare-pages" | "vercel" | "r2" | "custom";
  lifecycleStatus: MountedSceneLifecycleStatus;
  publishedAtIso: string;
  protectionEndsAtIso: string;
  evictionDeadlineIso: string | null;
  metrics: MountedSceneMetrics;
}

export interface EvictionPolicyConfig {
  maxFreeActiveSlots: number;
  newcomerProtectionDays: number;
  warningGraceDays: number;
  minKeepAliveScore: number;
  maxFreeMountsPerUser: number;
}
```

---

## 7. 分阶段落地路线

### Phase 1：前端 + 管理后台 MVP（本地可完整演示）
1. **玩家端广场**：新增「免费挂接我的场景（填外部免费服务器 URL）」入口，支持通道 A（资产包 Manifest URL）与通道 B（独立 Web3D 页面 URL）；卡片展示 **实时人气分、新手保护徽章、即将淘汰倒计时**，支持按「人气最高 / 新晋发现 / 即将淘汰抢救」排序。
2. **人气心跳采集**：进入任意挂接场景并有效停留 ≥ 30 秒自动累计 UV 与停留时长；点赞/收藏实时加分。
3. **独立管理后台（`admin.html`）**：新增「🔥 免费挂接槽位与自动淘汰策略」面板，支持调整槽位上限、保护天数、淘汰阈值，并提供「立即执行人气结算与外链巡检」按钮。

### Phase 2：轻量注册表后端与定时巡检（`web3duvw`）
1. 服务端仅存轻量挂接元数据与人气流水（近乎零存储成本）。
2. 每日 Cron Worker 自动执行 **外链存活探测（HTTPS/CORS/200）** + **7 天滑动人气结算**，自动流转 `newcomer_protected → active → eviction_warning → evicted` 状态并发送站内预警通知。

### Phase 3：渲染管线渐进升级（WebGPU + TSL）
1. 保持现有 WebGL2 + LOD2 移动端自动分档托底不变。
2. 在支持 WebGPU 的桌面端渐进启用 Three.js WebGPU + TSL 渲染器，让创作者挂接的高模资产在桌面端直接达到电影级画质。
