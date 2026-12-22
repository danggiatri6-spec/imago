# 待完成事项清单

> 生成时间：2026-12-22
> 基线提交：`2fb8fdb`（安全与后端加固）、`05a390d`（UI/UX 修复）
> 范围：源码审计（安全 / 架构 / 工程卫生）与 inrealm.cc UI/UX 实测清单中**尚未落地**的项

---

## 一、已完成部分（仅供对照，无需再做）

| 领域 | 内容 |
| --- | --- |
| P0 安全 | Worker 预签名绑定 `content-type`/`content-length`；`rezInstance`/`copyInstance` 地块权限校验；`grantOwnedItem` 收紧为 admin；预览会话强制签名 + 限流 + 容量上限；CSRF 豁免收紧；`spaces.create` 容量绕过封堵；`admin.html` 生产隔离 |
| P1 安全 | 账号 + IP 双维度限流；停用账号不发会话；注册防枚举；SL 签名 Nonce 防重放；库存软删除过滤与配额；LSL 状态切换递归上限；shapes/skins 内容校验与归属前置；nginx 安全头；Dockerfile 拒绝 localhost；Playwright 依赖；CI 加 `go vet`/`govulncheck`/`pnpm audit` |
| P2 架构 | 新增 `internal/httpx`、`internal/storage`、`internal/slauth`；admin、shapes、skins、inventory、inrealmdecor、inrealmpreview 已接入 |
| UI/UX | P0-1 ~ P0-4、P1-1 ~ P1-5、P2-1 ~ P2-6、P3-1 ~ P3-4 全部写入代码；快捷键迁移到 Alt 组合 + `F` |

验证状态：`go build` / `go vet` / `go test ./...` 全绿；`pnpm typecheck` 通过；`pnpm test` 87 文件 346 用例通过；`pnpm build` 通过。

---

## 二、未完成项

### P1-5 对象存储与回收站清理 Worker（未实现）

**现状**：`backend/cmd/` 下只有 `api` 与 `migrate`，没有清理任务入口。shapes/skins 删除仅做软删除，S3/R2 中的对象不会被回收，孤儿对象会持续累积。

**参考设计**：`backend/docs/CLEANUP_LIFECYCLE.md`

**要做的事**：
1. 新增 `backend/cmd/cleanup`，按 `CLEANUP_LIFECYCLE.md` 的生命周期执行：
   - 回收站超期条目物理删除 + 对象删除
   - 上传中断留下的孤儿对象（DB 无引用）扫描删除
   - 过期试用/预览会话入队与清理
2. 接入 `internal/storage` 的删除能力（当前 `storage.Client` 已具备签名请求能力，需确认是否已有 `DELETE` 封装）。
3. 幂等与重试：删除失败需重试且不重复扣费；支持 dry-run 模式。
4. 调度方式二选一：Render Cron Job，或在 API 进程内用定时器 + 数据库 advisory lock 保证单实例执行。

**风险**：清理任务误删活跃对象属不可逆操作，上线前必须先跑 dry-run 并人工核对清单。

---

### P2-1 Go 公共包去重（部分完成）

**现状**：`httpx` 已接入 6 个包，剩余 5 个包仍保留本地副本：

| 包 | 残留函数 |
| --- | --- |
| `internal/land/http.go` | `isUUID`、`newUUID` |
| `internal/projects/http.go` | `isUUID`、`newUUID` |
| `internal/regions/http.go` | `isUUID`、`newUUID` |
| `internal/spaces/http.go` | `isUUID`、`newUUID` |
| `internal/auth/http.go` | `newID` |

**要做的事**：逐包把上述函数体替换为 `httpx.IsUUID` / `httpx.NewUUID` / `httpx.NewID` 委托，删除随之不再使用的 `crypto/rand`、`encoding/hex` 导入。

**注意**：`auth` 包被 `httpx` 之外的多个包依赖，改动前确认不引入循环导入（`httpx` 不依赖 `auth`，当前安全）。

**验收**：`grep -rn "^func isUUID\|^func newUUID\|^func newID" backend/internal` 只应命中 `httpx` 自身。

---

### P2-2 前后端漂移死接口与仓库产物清理（未开始）

**现状**：以下前端调用在 Go 后端**没有对应路由**，属旧 NestJS 架构遗留：

| 位置 | 调用 |
| --- | --- |
| `src/services/worldApi.ts:79` | `GET /api/v1/users/me/avatar`（`fetchMyAvatar`） |
| `src/services/worldApi.ts:109,115` | `GET/POST /api/v1/users/me/inventory/deleted`（`fetchDeletedInventoryIds`） |
| `src/services/worldApi.ts` | `/api/v1/worlds`、`/api/v1/creators` |
| `src/viewer/multiplayer/roomSyncClient.ts:254` | `/api/v1/rooms/:roomId/sync`（注释仍写 "Optional NestJS backend REST"） |
| `src/admin/AdminAvatarAssetsPanel.tsx` | `/api/admin/avatar-assets` 及发布状态接口 |

**仍在被调用**：`fetchMyAvatar`（`App.tsx:423,458`）、`fetchDeletedInventoryIds`（`ViewerRuntime.tsx:861`）、`RoomSyncClient`（`RemotePeersLayer.tsx`）。因此不能直接删除，需要先确认线上行为。

**要做的事**：
1. 逐个确认这些接口是「后端待补」还是「前端该删」：
   - 若后端待补：在 Go 侧实现对应路由，或明确记录为「仅本地/离线模式可用」。
   - 若前端该删：先移除调用方，再删客户端函数与测试。
2. `fetchPublicWorlds` 当前承载首页世界目录（含本轮新增的超时/重试/缓存兜底），需确认它最终指向哪个后端路由，避免缓存兜底掩盖真实 404。
3. 产出 OpenAPI 契约或功能开关，隔离未实现接口。

**仓库产物**：
- `dist-single-canvas/`（4.7 MB，含 `bundle.js`）仍被 Git 跟踪，`.gitignore` 只有 `dist`，未覆盖该目录。需 `git rm -r --cached dist-single-canvas` 并补 `.gitignore`；删除前确认没有构建/部署流程依赖仓库里的这份产物。
- `public/downloads/` 与 `docs/lsl/` 内容重复（均含 `inrealm_exporter.lsl`、`INREALM_SL_MIGRATION_GUIDE.md`），需决定保留一处。

---

### P2-3 `ViewerRuntime.tsx` 巨型组件拆分（未开始，风险最高）

**现状**：`src/viewer/ViewerRuntime.tsx` 8,594 行、`src/App.tsx` 1,829 行。构建产物 `ViewerRuntime-*.js` 1.35 MB（gzip 412 KB），触发 chunk > 1200 kB 告警。

**要做的事**（建议单独排期，不要与其他改动混提）：
1. 按领域抽离 hook / 状态库：场景与环境、角色与换装、社交与聊天、建造与编辑。
2. 面板子模块改按需懒加载，配合路由级 CSS 拆包。
3. 每步保持 `typecheck` / `test` / `build` 通过，并做行为回归对比。

**风险**：该组件承载 3D 场景、HUD、聊天、建造等全部交互，拆分期间的任何回归都直接影响线上。建议先补关键路径的 E2E（`e2e/world-journey.spec.ts` 已存在，`@playwright/test` 本轮已补齐依赖），再动结构。

---

### 迁移编号 `0021` 缺口未说明

**现状**：`backend/migrations/` 从 `0020_imago_shared_environment.sql` 直接跳到 `0022_imago_inrealm_preview_anchors.sql`，缺 `0021`。`runner.go` 按文件名排序执行不会报错，但团队容易误判为漏迁。

**要做的事**：在 `backend/README.md` 或 `backend/docs/` 注明 `0021` 是从未使用还是已被合并删除。

---

## 三、部署前置（推送后必须完成，否则线上会出问题）

### 必须先执行的数据库迁移

```
backend/migrations/0026_imago_password_reset.sql
backend/migrations/0027_imago_inrealm_sl_nonces_and_build_grants.sql
```

`0027` 新增 SL 签名 Nonce 表与地块建造授权表，**未迁移会导致所有 SL Viewer 签名请求失败**。

### 必须确认的环境变量

| 变量 | 位置 | 说明 |
| --- | --- | --- |
| `IMAGO_INREALM_VIEWER_SECRET` | 后端 | SL Viewer HMAC 密钥；为空则预览会话接口 fail-closed（503），开发环境例外需显式设置 `IMAGO_ALLOW_UNVERIFIED_SL_HEADERS=true` |
| `IMAGO_INREALM_REQUIRE_SL_NONCE` | 后端 | 默认启用；设为 `false` 可临时兼容未发送 Nonce 的旧版 Viewer |
| `IMAGO_UPLOAD_PRESIGN_SECRET` | 后端 | 与 Worker 的 `PRESIGN_TOKEN_SECRET` 必须一致 |
| `IMAGO_INREALM_ASSET_HOSTS` | 后端 | 非 admin 库存授予的资产域名白名单，render.yaml 已设 `cdn.inrealm.cc` |
| `IMAGO_INREALM_PREVIEW_MAX_ACTIVE` | 后端 | 单空间活跃预览会话上限，默认 200 |
| `IMAGO_INREALM_PREVIEW_RATE_PER_MINUTE` | 后端 | 每源每分钟预览会话上限，默认 30 |
| `PRESIGN_TOKEN_SECRET` | Worker | 预签名令牌密钥 |
| `R2_SIGN_CONTENT_LENGTH` | Worker | 若 R2 拒绝签名 `Content-Length`，设为 `false` 降级为只签 `content-type` |

### 破坏性变更（需要联动改造）

1. **SL Viewer 必须新增发送 `X-InRealm-SL-Nonce`**，否则所有签名请求会被拒。可用 `IMAGO_INREALM_REQUIRE_SL_NONCE=false` 临时兼容，但会失去防重放保护。
2. **`admin.html` 默认不再构建**，线上 `/admin.html` 会 404。需要时用 `VITE_ENABLE_LOCAL_ADMIN=true` 重新构建。
3. **注册接口不再返回「邮箱已注册」**，统一返回「请查收验证邮件」，前端若有针对 409 的提示逻辑需要调整。
4. **非 admin 调用 `POST /api/v1/spaces` 提交 `liCapacity` 会返回 403**，前端需确认没有硬编码提交该字段。
5. **`POST /api/v1/inrealm/inventory` 仅 admin 可调用**，SL 侧若有直接调用需改走结算回调。

---

## 四、待实测验证（沙箱环境无法覆盖）

沙箱未开启 WebGL 硬件加速（`Error creating WebGL context.`），且 `@media` 的 `conditionText` 受限返回 `[Restricted]`，以下项目必须在真机或开启 WebGL 的环境补测：

### 3D / WebGL
- WASD 与方向键移动、输入框聚焦时是否正确放行
- 镜头旋转、拖拽、滚轮缩放
- 环形菜单与右键上下文菜单
- 核心浮层展开与多窗叠放（验证 z-index Token 分层是否正确）
- 快捷键迁移后的实际响应：`Alt+P/H/S/I/M/1/2/3`、`Alt+Shift+C`、`F` 飞行、`?`/`F1` 快捷键面板
- WebGL 降级页的硬件加速指引与「重新检测 WebGL」按钮

### 移动端（375px / 390px 真机）
- 触控热区是否达到 44px
- 横竖屏切换与虚拟摇杆
- 纯聊天模式高度是否锁定为 `100dvh`（`scrollHeight === innerHeight`）
- 沉浸模式下首页 DOM 是否已卸载

### 权限与状态
- 顶栏徽章、创作者模式开关、Dock 锁、预览文案是否一致（此前实测到 Ctrl+I 预览显示「玩家」，代码中未定位到来源，需部署后确认是否为旧包或旧 localStorage 快照）
- 锁定按钮点击后是否正确弹出解锁引导
- 角色切换后权限是否即时同步

### 对比度与视觉
- 降级页与设置抽屉次要文字/边框对比度是否 ≥ 4.5:1（建议用工具抽检）
- 世界卡片封面、骨架屏、渐变遮罩显示效果
- 上传展品弹窗换肤效果

---

## 五、其他遗留

- `branch-audit.md`、`branch-delete-snapshot.md` 为分支审计期的临时文件，仍未跟踪也未清理，需决定归档或删除。
- PR #22 的冲突由用户自行处理。
- 快捷键迁移表中的可选项（编辑态 `Q/W/E`、画布聚焦时的单键 `I/M`）未实现，当前仅采用 Alt 组合与 `F`。
