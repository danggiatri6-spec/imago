# WORLD Viewer 前端开发文档

> 开发基线：2026-12-10。本文区分当前已有实现与规划能力；标注为“未完成”或“规划”的功能不代表已经上线。

## 1. 项目定位与边界

`web3duvm-viewer` 是 WORLD 平台独立的 Web 前端与 3D Viewer，负责公开世界发现、世界详情、3D 场景呈现，以及后续的漫游和场景交互。

| 仓库 | 职责 |
| --- | --- |
| `web3duvm-viewer` | 世界发现页、世界详情、3D Viewer、漫游控制、客户端资源呈现 |
| `web3duvw` | 平台 API、身份认证、用户与创作者系统、管理后台、审核、商城和服务端资源管理 |

Viewer 不直接连接数据库，不持有服务端密钥，也不决定世界发布权限。身份、资源授权和访问控制由服务端负责。


### 二次元 Web3D/VR 社交产品原则（核心定位）

WORLD 面向留存率高、付费意愿强、内容创造力旺盛的二次元核心群体，围绕 **“成为理想中的另一个自己（皮套认同）”** 与 **“低压力、高纯度的同好陪伴”** 两大底层需求落地前端体验：

1. **皮套是绝对灵魂（三渲二 + 物理反馈 + 双轨供给）**：
   - 优先支持二次元卡通渲染（NPR / MToon / 类似 LilToon 风格：描边、赛璐璐阴影、瞳孔高光、头发天使环）。
   - 强化动骨与触碰反馈（SpringBone / PhysBones：头发、裙摆、兽耳、尾巴自然飘动，后续支持他人触碰压耳/回弹并触发害羞/脸红表情）。
   - 双轨并行：规划内置模块化“零门槛捏脸换装”降低新手门槛，同时开放 VRM / VRMA（已接入）及后续 PMX/MMD 等标准格式导入。
2. **懂“社恐”的弱社交与极致安全感**：
   - 无麦党（Mute）友好：规划头顶悬浮气泡打字、3D 空中画笔、快捷二次元表情/颜文字、AI 变声或文字转二次元声线（TTS）。
   - “共在感”大于“强交互”：强化镜子文化、影音同看房，以及高氛围感挂机/睡眠场景（雨夜日式房、星空露台、赛博小酒馆等）。
   - 安全感优先：配合后端细粒度房间权限（仅好友/暗号房/私密空间），前端提供一键屏蔽（防挡视线、防炸房音效、防贴脸）。
3. **拍照出片引擎（核心裂变点）**：
   - 规划内置虚拟相机（焦距、大光圈景深虚化、滤镜、独立补光灯、固定机位、定时自拍、一键绿幕）与单人/双人/多人合影 Pose 动作库，让无全身追踪玩家也能轻松出片。
4. **轻度垂直玩法润滑社交**：
   - 规划虚拟 KTV（歌回/打 Call 荧光棒）、动漫圣地巡礼、日麻/桌游、剧本杀/TRPG 房间，以及小型 Live / VTuber 见面会 / 虚拟同人展摊位。
5. **对接 UGC 创作者经济（Booth 模式）与统一素体**：
   - 支持统一基础素体（Base Body）的服装/饰品/动作试穿与商店浏览，严格遵守服务端防盗模与版权交付边界。
6. **全端互通与三条反模式红线**：
   - 面向 PC 桌面端与移动端无缝互通（后续探索云渲染/局域网 PC 串流解决移动端算力不足）。
   - **严守三条红线**：① 拒绝抽卡逼氪、VIP 贵族图标与满屏红点（坚持“为爱买单”）；② 重视社区氛围治理与防骚扰机制；③ **好看、表情灵动、帧率稳定永远优先于硬核写实技术炫技**。

## 2. 技术栈

- React 18、TypeScript 5
- Vite 6
- Three.js 0.172、React Three Fiber 8、Drei 9
- pnpm 9.15.4
- GitHub Actions：类型检查与生产构建

依赖版本以 `package.json` 为准。升级 Three.js、R3F 或 Drei 时，需单独验证兼容性和构建结果。

## 3. 当前目录结构

```text
web3duvm-viewer/
├── .github/workflows/ci.yml
├── .env.example
├── index.html
├── package.json
├── README.md
├── tsconfig.json
├── vite.config.ts
└── src/
    ├── App.tsx
    ├── main.tsx
    ├── styles.css
    ├── types.ts
    ├── vite-env.d.ts
    └── engine/
        └── WorldCanvas.tsx
```

功能增长后建议逐步演进为：

```text
src/
├── app/                 # 应用入口、路由、全局 Provider
├── pages/               # Discover、WorldDetail
├── components/          # 通用 UI 组件
├── features/
│   ├── discovery/       # 搜索、筛选、世界列表
│   └── world-detail/    # 世界信息和进入 Viewer 入口
├── viewer/
│   ├── runtime/         # 场景运行时与生命周期
│   ├── camera/          # 相机模式
│   ├── controls/        # 键鼠输入与移动
│   ├── interaction/     # 射线检测、距离触发、提示
│   ├── physics/         # 后续物理/碰撞适配层
│   ├── assets/          # 模型、纹理和 LRU 资源缓存
│   ├── avatar/          # VRM 0.x/1.0 人物形象、VRMA 动作与第三人称控制
│   ├── environment/     # 水体渲染（湖/河/雨地）、平面反射与雨丝天气粒子
│   ├── director/        # 文字/剧本动作解析、时间轴调度与白名单动作执行器
│   └── ui/              # HUD、工具栏和状态提示
├── services/            # API 客户端
├── hooks/
├── types/
└── styles/
```

按实际功能逐步拆分，不要为了目录完整而提前创建大量空文件。

## 4. 当前实现状态

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| WORLD 发现首页 | 已实现 | 支持 live/demo 自动切换、创作者目录与创作者主页弹窗 |
| 搜索、分类筛选与分页 | 已实现 | 支持关键词/分类过滤、游标分页 (`nextCursor`) 与缩略图容错 |
| 公开世界目录与详情 API | 已实现 | 集中于 `src/services/worldApi.ts`，含超时、AbortSignal 与统一错误模型 |
| 3D Viewer Runtime | 已实现 | 独立于页面 UI，含生命周期、画质预设、性能预算 HUD、WebGL 降级与 GPU 释放 |
| 第一人称漫游与交互 | 已实现 | `WASD` 移动、`←/→` 旋转、`Shift` 加速、`E` 交互、PointerLock、快捷键指南与焦点管理 |
| 边界与基础碰撞 | 基础实现 | 已实现场景边界与 AABB 滑动碰撞；完整刚体/重力物理（如 Rapier）留待后续阶段 |
| 世界模型加载与缓存 | 已实现 | 支持 glTF/GLB 加载进度、取消、重试及预算受控的 LRU 内存缓存 (`assetCache.ts`) |
| 登录与私有世界预览 | 开发态已接入 | 支持 Bearer 会话登录预览自有草稿/私有世界；生产 OIDC IdP 与浏览器 E2E 套件留待后续阶段 |
| VRM Avatar（第三人称） | 已实现 | 基于 `@pixiv/three-vrm` 支持 VRM 0.x/1.0 本地与 URL 加载、SpringBone 物理、表情/动作预设与第三人称跟随漫游 |
| 水体系统（M0–M1 + GLSL 原型） | M0–M1 已完成 | M0 8 项 ADR 已冻结（见主仓 `docs/adr/0002-universal-water-runtime-m0.md`）；M1 版本化 `WaterBodyDefinition` Schema、校验/序列化往返与 `WaterQueryEngine`（含地形桥接）已落地并通过单测；GLSL 已支持海/湖/河/雨地原型 |
| 文字/剧本驱动动作 | 规划中 | 支持自然语言文字与多步骤剧本编译为结构化动作计划并由 Viewer 时间轴执行（尚未实现） |
| 卡通渲染（NPR）与触碰动骨 | 部分实现 | 已支持 VRM SpringBone 与基础光照；LilToon 风格描边/天使环/他人触碰触发害羞表情留待后续阶段 |
| 无麦社交 / 虚拟相机 / 换装 | 规划中 | 气泡打字、3D 画笔、虚拟相机（景深/补光/绿幕）、合影 Pose、模块化捏脸换装与一键防骚扰屏蔽 |
| 智能同好地点推送与适配度标记 | 规划中 | 基于玩家行为习惯与 AI NPC 聊天兴趣画像，推送适配同好常驻的 Place 并展示适配度标记 |

UI 必须明确区分“演示场景”和“真实世界已加载”，不得将占位内容标记为真实世界。

## 5. 本地开发

### 环境

- Node.js 22（CI 当前使用版本）
- pnpm 9.15.4
- 支持 WebGL 的现代桌面浏览器

### 启动

```bash
pnpm install
pnpm dev
```

复制 `.env.example` 为本地 `.env.local`：

```dotenv
VITE_API_BASE_URL=http://localhost:3001
```

Vite 的 `VITE_*` 变量会进入浏览器构建产物。禁止在其中放置数据库密码、私钥、服务端 API Secret 或其他机密。

未配置 API 地址时，当前应用使用本地演示目录。配置后会尝试读取公开世界目录；连接失败应显示错误状态，不得伪装成成功。

### 验证

```bash
pnpm typecheck
pnpm build
pnpm preview
```

提交前至少执行类型检查和生产构建。新增业务逻辑时应补充相应自动化测试。

## 6. 页面开发规范

### Discover

- 展示服务端允许公开访问的世界。
- 支持标题/描述搜索和分类筛选。
- 提供加载、空列表、API 错误和正常状态。
- 使用稳定世界 ID 作为列表 key。
- 列表应逐步支持分页/游标加载，不要假设世界数量始终很少。
- 缩略图失败时提供占位和文本信息。

搜索和筛选只影响展示，不能改变服务端权限。

### World Detail

- 展示公开的标题、简介、封面、创作者公开资料和发布状态。
- 提供明确的进入世界入口。
- 进入前显示必要的加载和兼容性提示。
- 不暴露审核备注、私有存储路径或内部 creator 信息。

### Viewer Runtime

Viewer Runtime 应与普通页面 UI 分离。运行时容器负责：

1. 接收并校验 world ID。
2. 获取公开元数据和资源清单。
3. 创建 Renderer、Scene、Camera 和控制系统。
4. 加载环境、模型、材质和纹理。
5. 展示进度、失败原因和重试入口。
6. 在退出、路由切换或组件卸载时释放 GPU 和事件资源。

React 负责生命周期编排；高频帧更新尽量留在 R3F/Three.js 渲染循环，不要每帧触发 React 状态更新。

## 7. 3D 场景规范

### 场景分层

建议按逻辑拆分 Environment、WorldRoot、StaticContent、DynamicContent、InteractionLayer、ViewerCamera 和 Lighting。模型坐标、单位比例和朝向应统一，避免不同创作者的资产出现尺度不一致。

### 相机与输入

桌面端第一阶段建议支持：

- W/A/S/D 移动；Shift 可配置为加速键。
- Esc 退出沉浸模式。
- 鼠标指针锁定仅在用户明确点击进入漫游后申请，退出时释放。
- 输入框、按钮和可编辑元素获得焦点时，不拦截其键盘输入。
- 窗口失焦时暂停移动输入，重新获得焦点后恢复。
- 不在页面加载时自动锁定鼠标。

控制键应集中定义，避免多个组件分别监听造成冲突。

### 交互系统

交互分层实现：

1. Raycast：识别鼠标指向对象。
2. Proximity：判断玩家与交互区域的距离。
3. Prompt：展示交互提示。
4. Action：执行经过权限校验的本地或服务端动作。

距离触发不是碰撞检测。玩家移动边界、刚体碰撞、重力和物理模拟需要独立方案；接入前评估 Rapier 等物理引擎与 R3F 的集成方式。

### 文字与剧本驱动动作（Text & Script-to-Action Director）

为支持用户或创作者通过自然语言文字或分镜剧本驱动 3D 场景中的角色、物体与镜头动作，规划独立的 `viewer/director/` 执行子系统：

#### 输入形态
1. **单句文字指令**：例如“走到主展台前挥手并看向镜头”“环绕雕像展示一圈并调暗环境光”。
2. **多步骤剧本（Script / Storyboard）**：按时间轴或分镜顺序编排的多动作序列，支持顺序步骤、并行轨道（如边移动边播放动画并展示字幕）、延迟等待与交互触发。

#### 安全边界与前后端职责
- Viewer **不直接持有大模型/AI 服务密钥**，也**严禁使用 `eval` / `new Function` 执行生成脚本**。
- 文字与剧本须经由平台后端 API 编译并校验为受白名单约束的声明式 JSON `ActionPlan`（含 `version`、`worldId`、`steps[]`），前端仅解释执行白名单内的原子动作。
- 若剧本引用不存在的对象 ID、越界坐标或未包含的动画片段，执行器应安全降级（钳制到场景边界、回退默认动画或提示跳过），不得导致 Canvas 崩溃。

#### 白名单原子动作集（Action Primitives）
- **移动与朝向**：`moveTo`（受场景边界与碰撞约束）、`rotateTo`、`lookAt`
- **角色/模型动画**：`playAnimation`（基于 glTF `AnimationMixer`，支持 `crossFade` 平滑过渡与循环控制）、`stopAnimation`
- **相机导演**：`cameraMove`、`cameraFocus`、`cameraPreset`（需尊重 `prefers-reduced-motion`，必要时简化运镜）
- **场景与演出控制**：`triggerObject`、`setLight`、`showSubtitle`、`wait`

#### 运行时调度与控制权交接
- 时间轴推进放在 R3F 渲染循环（`useFrame`）中执行，仅在步骤切换、字幕变化或播放状态变更时通知 React HUD。
- 提供播放、暂停、停止、重播及步骤进度展示；当用户手动按下 `WASD`、方向键或 `Esc` 时，必须支持立即打断当前剧本演出并安全交回玩家控制权。
- 组件卸载或切换世界时，必须立即中止进行中的 `ActionPlan` 并清理所有动画混合器与定时器。

### 水体与湿润地面渲染规范（Water & Wet-Ground Rendering）

水体与湿润地面属于 `Environment` 层，统一封装在 `src/viewer/environment/`（`WaterSurface.tsx`、`RainParticles.tsx`、`waterConfig.ts`），由世界场景清单中的 `sceneManifest.water`（`WorldWaterSpec`）声明，并支持在 Viewer HUD 中实时切换模式。

#### 标准模式
1. **湖水（`lake`）**：多向 Gerstner 风格平缓波浪、镜面级 Fresnel 与实时平面倒影、岸边浅水亮化与障碍物接触泡沫。
2. **河水（`river`）**：按归一化 `flowDirection` 与 `flowSpeed` 定向流动的波浪、顺流拉丝泡沫，以及水流绕过场景实体后的下游 V 形尾流（Wake）。
3. **雨水地面（`rain-ground`）**：程序化有机积水遮罩（区分湿润石面与高反光水洼）、水洼内持续扩散的雨滴同心圆涟漪、湿滑镜面反射，以及单 Draw Call 的 3D 下落雨丝粒子（`RainParticles`）。

#### 物理交互与着色要求
- **实时平面反射**：通过离屏 `WebGLRenderTarget` 与跨水面 `y = levelY` 的镜像虚拟相机渲染真实倒影（渲染反射通道时隐藏水面自身），片元着色器结合波浪法线做屏幕空间折射扭曲并按 Schlick Fresnel 混合。
- **岸边/障碍物深度交互泡沫**：从场景实体提取碰撞投影（`extractWaterObstacles`，上限 8 个 `uObstacles[8]`），在入水边界生成动态呼吸泡沫与浅水色过渡。
- **角色入水/踩水涟漪**：第一人称与第三人称 VRM 控制器在 `useFrame` 中通过 `MutableRefObject<THREE.Vector3>` 零 React 重渲染同步角色 XZ 坐标；移动超过阈值后写入 4 槽位环形缓冲 `uRipples[4]`，在着色器中生成向外扩散的同心波纹与法线扰动。

#### 画质分级、预算与安全约束
| 画质档位 | 水面网格细分 | 实时平面反射分辨率 | 雨丝粒子上限 |
| --- | --- | --- | --- |
| `low` | `32 × 32` | 关闭（回退天空 Fresnel 反射） | 220 |
| `medium` | `64 × 64` | `256 × 256` | 500 |
| `high` | `112 × 112` | `512 × 512` | 900 |

- 水面本体与雨丝粒子均严格保持 **单 Draw Call**，避免挤占世界 `DEFAULT_PERFORMANCE_BUDGET`。
- 所有来自服务端清单的外部水体参数（`size`、`waveHeight`、`waveSpeed`、`flowSpeed`、`opacity`、`fresnelPower`、`rainIntensity`）必须经 `normalizeWaterSpec` 钳制至安全区间，防止异常参数导致显存溢出或着色器失真。
- 组件卸载、世界切换或画质变更时，必须显式调用 `PlaneGeometry.dispose()`、`ShaderMaterial.dispose()`、`WebGLRenderTarget.dispose()` 与粒子 `BufferGeometry.dispose()`。
- 必须尊重 `prefers-reduced-motion`，开启时自动降低波浪振幅、流速与雨丝下落速度。

### 智能地点推送与同好适配度标记（Player Habit & AI NPC Place Matching，规划中）

为降低二次元社交“找同好、找对味房间”的门槛，规划基于**玩家自身习惯**与**AI NPC 聊天情况**的智能 `Place` 推荐与适配度标记能力，入口集成于发现页与 3D Viewer「世界 → 探索世界 / 热门地点」及 AI NPC 对话引导气泡：

#### 1. 双源信号建模（服务端脱敏聚合）
- **玩家行为习惯信号**：记录并归纳玩家的常驻空间类型（海滨城镇 / 私人海岛 / 个人房间）、环境昼夜与天气偏好、世界画风滤镜偏好（如日本漫画 / 彩色日漫 / 原画）、常用社交动作、拍照/地形编辑频次，以及活跃时段与平均停留时长。
- **AI NPC 聊天上下文信号**：从玩家与场景内 AI NPC 的对话中提炼结构化兴趣标签（如动漫作品、音乐 KTV、静谧挂机、拍照打卡、建筑共创）、社交倾向（主动组队 vs 无麦轻陪伴/社恐友好）与当前情绪诉求，仅保留抽象标签权重，不在前端或推荐接口中透传原始对话文本。

#### 2. 适配玩家出现地点推送（Place Recommendation）
- 结合当前各公开 `Place` 内**正在线或高频出现的相似画像玩家分布**、场景标签与实时氛围，计算玩家与目标 `Place` 的综合契合度（`0–100`）。
- 当某 `Place` 存在高契合度玩家活跃时，在探索列表优先推送，并在 AI NPC 聊天中提供自然跳转建议（附带一键传送入口与简短理由，例如*“有 5 位同样喜欢日漫夜景与拍照的同好正在这里”*）。

#### 3. 场景内每位玩家的适配度指标（Per-Avatar Compatibility Indicator）
- **头顶名牌与资料卡展示**：场景中可见的每位其他玩家（`RemotePeersLayer` 头顶名牌及点击弹出的角色信息卡）均附带实时适配度指标，例如 `✨ 94% 同频`、`💫 82% 契合`，以及最多 1–2 个脱敏共同兴趣标签（如“日漫滤镜 · 夜拍”），帮助玩家快速识别同好、降低破冰压力。
- **克制呈现**：适配度低于展示阈值（如 `< 70%`）或对方开启隐身时，仅显示常规昵称，不强行展示低分或制造社交尴尬；所有匹配分均由后端脱敏下发。

#### 4. 地图区域适配度热力图（Map Compatibility Heatmap）
- **整片区域热力叠加**：在「探索世界 / 区域地图」视图中提供可切换的**适配度热力图图层**，按空间网格（Grid Cell）聚合各区域内活跃玩家的同频权重与场景氛围，直观呈现整片世界/岛屿不同区块与你的适配度高低：
  - **暖金 / 珊瑚红热区（`85%–100%`）**：高适配同好密集或氛围极度契合的区域。
  - **青绿过渡区（`70%–84%`）**：中等契合的休闲/探索区域。
  - **低饱和 / 透明底图（`< 70%`）**：保持地图路径与地标清晰可读。
- **热区交互与性能约束**：点击热力图高亮区域可弹出区域摘要（聚合人数、主氛围标签、代表性 `Place`）并支持一键传送；热力图在客户端基于服务端下发的网格权重矩阵通过单张离屏 Canvas 纹理或单 Draw Call Shader 渲染，不额外增加高开销 DOM 节点。

#### 5. 适配度标记规范（Compatibility Badge）
| 适配度区间 | 标记等级 | UI 呈现与交互 |
| --- | --- | --- |
| `90% – 100%` | `✨ 高度适配 / 同频推荐` | 高亮渐变徽章 + 展示适配百分比与最多 2 个共同兴趣标签，优先置顶 |
| `75% – 89%` | `💫 氛围契合` | 柔和青蓝徽章 + 共同兴趣标签摘要，按综合热度与契合度混排 |
| `< 75%` | 常规展示 | 不强行打标，仅按在线人数与基础分类排序，避免满屏标签焦虑 |

#### 6. 低压力可选方案：日常仅出区域热力图，仅特定集体活动显示适配度
- **日常漫游去量化（Heatmap-Only Mode）**：为避免“给人打分”或造成社交压力，产品上可选择在常规探索地图与日常漫游中**仅渲染区域适配度热力图（纯色彩热区引导），隐藏所有个人头顶与地点的具体适配指数（百分比）**，只用温和的视觉氛围引导玩家前往同好聚集区。
- **特定集体活动按需开启适配度**：仅在明确需要组局撮合的**特定集体活动**（如剧本杀 / TRPG 拼车、虚拟 KTV 歌房、主题同好沙龙、多人合影匹配等）中，才展示参与者或活动席位的适配度标记，日常自由漫游默认保持零数字压力。

#### 7. 隐私与反骚扰边界
- 跨玩家画像计算、单人适配度与区域热力图网格权重均在平台后端聚合完成；Viewer 仅接收脱敏后的 `matchScore`、`matchTier`、`sharedTags` 与区域网格热度矩阵，**严禁暴露具体其他玩家的聊天记录、行为明细或精准追踪定位**。
- 设置菜单需提供独立的「关闭个性化地点推送」与「隐身（不向他人展示个人适配度且不参与热力图贡献）」开关，充分尊重社恐与隐私需求。

### 资源加载与释放

必须具备加载进度、失败状态、请求取消、缓存策略和卸载清理。退出场景时释放几何体、材质、纹理、RenderTarget 和事件监听器。限制纹理尺寸、模型复杂度和解压资源消耗。

推荐以 glTF/GLB 为模型交付格式。模型压缩、纹理压缩和 LOD 由统一资产规范定义，不由各页面随意实现。

## 8. 平台 API 集成

### 配置和调用

所有请求使用 `VITE_API_BASE_URL`。业务组件不应散落拼接 URL；后续应集中到 `src/services/`，统一处理超时、错误和请求取消。

当前使用端点：

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/v1/worlds?visibility=public` | 公开世界目录 |
| GET | `/api/v1/worlds/:id` | 公开世界详情 |
| GET | `/api/v1/worlds/:id/scripts` | （规划）获取世界公开演出/互动剧本列表 |
| POST | `/api/v1/worlds/:id/scripts/compile` | （规划）将自然语言文字或剧本编译为白名单校验后的 `ActionPlan` |
| GET | `/api/v1/discovery/recommended-places` | （规划）基于玩家习惯与 AI NPC 对话画像返回带 `matchScore` / 适配度标记的推荐地点 |
| GET | `/api/v1/discovery/compatibility-heatmap` | （规划）返回整片区域的适配度热力图网格权重矩阵及区域摘要 |

当前前端假设目录响应为 `{ data: WorldSummary[] }`，详情响应为世界对象。若平台 API 使用分页包装或统一 envelope，应先统一契约再修改客户端，不能用宽泛的 `any` 隐藏不匹配。

当前类型位于 `src/types.ts`。长期建议使用共享契约或 OpenAPI 生成类型，避免 Viewer 和 API 类型漂移。

公开世界摘要建议字段：`id`、`title`、`description`、`thumbnailUrl`、`visibility`、`status`、`updatedAt`。

世界资产 URL 不应被当作永久公开链接。私有或受限资源必须由服务端鉴权后按需返回短时有效的访问授权。

### 安全边界

- Viewer 只请求公开目录和当前用户有权访问的资源。
- 服务端验证身份、资源所有权和发布状态。
- 不信任客户端提交的 `creatorId`、角色、权限或世界状态。
- 不在前端硬编码 JWT Secret、云存储密钥或签名密钥。
- 不通过自定义请求头伪造身份。
- 区分处理 CORS、超时、限流、401/403/404/5xx。
- 未授权资源不能因知道 URL 或 world ID 而直接读取。

## 9. 状态管理与错误处理

小规模状态优先使用 React 本地状态。只有出现跨页面会话、共享 Viewer Runtime 状态或复杂缓存需求时，再引入状态管理依赖。

建议明确区分：

- 页面：idle / loading / success / empty / error。
- 世界详情：loading / loaded / error。
- Viewer：initializing / loading-assets / ready / failed / disposing。
- 资源：queued / loading / loaded / failed / cancelled。

错误信息面向用户可理解，技术细节写入受控日志。不得把 token、签名 URL、个人信息或内部堆栈直接展示在公共页面。

## 10. 性能目标

以下是开发目标，不代表当前版本已经达到：

- 首屏先展示页面和目录，不等待大型 3D 资源。
- 仅在需要的页面挂载 Canvas；退出 Viewer 后及时释放资源。
- 大型模型评估 Draco/Meshopt 等压缩方案，并验证解码开销。
- 纹理使用适合 GPU 的压缩格式和合理尺寸。
- 复杂场景规划 LOD、视锥裁剪和实例化渲染。
- 根据设备能力调整 DPR、阴影、后处理和画质。
- 监控 draw calls、三角面数、纹理显存和首屏资源体积。
- 避免 React 高频重渲染。
- 对 WebGL 不可用、Context Lost 和显存不足提供降级提示。

优化应基于性能分析数据，而非主观感受。

## 11. 响应式与无障碍

当前优先完成桌面端，但布局应使用弹性布局和合理断点，不应写死固定宽度。

- 主要操作可通过键盘访问。
- 按钮、链接和表单具有可理解名称。
- 焦点状态清晰；沉浸式对话框支持 Esc 退出并管理焦点。
- 加载和错误信息使用适当的状态播报。
- 3D 内容提供必要文本说明或非 3D 入口。
- 尊重减少动态效果偏好，低性能设备允许关闭非必要动画。

## 12. 测试策略

逐步建立：

1. 单元测试：数据映射、筛选逻辑、输入映射、资源状态转换、水体参数钳制与画质分级/障碍物提取。
2. 组件测试：加载/错误/空状态、键盘操作、焦点管理。
3. API 契约测试：目录和详情字段、分页、错误码。
4. Viewer 集成测试：场景挂载/卸载、资源取消、相机控制、交互触发、文字/剧本 `ActionPlan` 解析校验、时间轴执行、手动按键打断与缺失动作降级。
5. E2E：发现页到详情、进入预览、退出预览、API 失败降级。
6. 浏览器验证：至少覆盖 Chromium 桌面端，并检查 WebGL 不可用场景。

当前 CI（`.github/workflows/ci.yml`）已执行 `pnpm typecheck`、`pnpm test` 和 `pnpm build`。浏览器 E2E 与真实 GPU 性能回归留待 Sprint 2（Phase 4）接入。

## 13. Git 与提交规范

- `main` 保持可构建；功能使用独立分支和 PR。
- PR 说明用户可见变化、实现方式、测试结果和已知限制。
- 一个提交聚焦一个主题。
- 不提交 `.env.local`、密钥、用户数据、构建产物和大型临时文件。
- 不把平台后端或创作者管理功能复制进 Viewer 仓库。
- 未获授权不合并其他仓库的 PR。

建议分支命名：

```text
feature/discovery-pagination
feature/viewer-runtime
feature/first-person-controls
feature/world-asset-loader
feature/scene-interaction
fix/viewer-resource-disposal
```

## 14. 推荐开发路线

### Phase 1：独立 Viewer 稳定化
整理页面、API service 和类型；校准 API 响应契约；增加目录分页、错误状态和组件测试；稳定 CI。

### Phase 2：真实世界加载
定义世界资产清单契约；实现资源状态机、进度 UI 和取消机制；接入 GLB/GLTF；完成资源释放和异常恢复。

### Phase 3：可漫游世界
实现第一人称相机、键鼠输入、玩家移动、地面检测、场景边界、物理/碰撞适配层，以及射线和距离交互。

### Phase 4：体验与性能
实现 LOD、纹理压缩、缓存、HUD、设置和画质档位；完善无障碍、响应式、E2E 和性能基线。

### Phase 5：平台联动
接入可信登录态、受限世界授权访问、创作者发布后的可见性同步。收藏、社交等能力以平台 API 和权限设计为前提。

### Phase 6：文字与剧本驱动动作（Text & Script-to-Action）
对接平台 `scripts/compile` 接口与共享 `ActionPlan` 契约；实现 `viewer/director/` 时间轴引擎、glTF 骨骼动画混合、镜头编排、字幕 HUD、一键打断回退及安全白名单校验与自动化测试。

### Phase 7：AI NPC 对话驱动与同好地点适配推送
对接 `/api/v1/discovery/recommended-places` 契约；整合玩家行为习惯与 AI NPC 脱敏兴趣标签，落地场景内人物头顶适配度指标、探索地图区域适配度热力图、列表适配度徽章（`✨ 高度适配` / `💫 氛围契合`）、AI NPC 主动导览传送及隐私开关控制。

## 15. Definition of Done

功能完成至少满足：

- 需求和交互行为明确。
- TypeScript 类型正确，不用 `any` 回避核心契约。
- 具备必要的加载、空、错误和取消状态。
- 关键操作可键盘访问。
- 资源和事件监听器有明确清理路径。
- 不把演示数据或占位场景误标为线上真实数据。
- `pnpm typecheck` 和 `pnpm build` 通过。
- 核心逻辑有自动化测试，或 PR 中记录可重复的验证步骤。
- PR 说明已知限制、API 依赖和后续工作。

---

**原则：Viewer 是 WORLD 的独立体验入口，不是平台后端的替代品。先把发现、加载、漫游、交互这条体验链路做扎实，再逐步扩展社交和商业能力。**

## 规划：普通创作者零挂接费场景接入与人气自动淘汰

- **核心模式**：创作者自行使用外部免费静态服务器（GitHub Pages / Cloudflare Pages / Vercel / GitHub Releases / R2 免费层）托管 3D 资产包或独立 Web3D 页面；InRealm 平台**不收任何挂接费与上架费**，仅保存轻量注册元数据（URL、简介、人气指标）。
- **已实现底层能力**：桌面/手机双轨自动分档（`src/viewer/assets/renderPipelineTier.ts`）、外部 GLB/Draco/KTX2 资产包加载器（`ponlaiAssetPack.ts`、`simAssetRuntimeLoader.ts`）、独立系统管理后台（`admin.html`）及 `HuberyLL/ponlai` 真实 PBR 贴图转化示范 Sim。
- **详细设计与状态机规范**：见 [UGC_FREE_HOSTING_AND_EVICTION_DESIGN.md](./UGC_FREE_HOSTING_AND_EVICTION_DESIGN.md)（包含双通道挂接架构、外链存活/CORS 巡检、7 天新手保护期、7 天滑动衰减人气分算法与 7 天预警自动淘汰机制）。
