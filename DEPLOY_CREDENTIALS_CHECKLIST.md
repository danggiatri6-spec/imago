# 推送与部署所需凭证 / 资料清单

> 生成时间：2026-12-22
> 分支：`fix/audit-2026-12-22`（提交 `327dd65` / `1307a65` / `ecc7b9f`）
> 说明：以下只列「需要你提供或在面板中配置的值」，**不要在聊天里直接贴出真实密钥**；敏感值建议由你在 Render / Cloudflare 面板自行填入，或在本地终端执行推送。

---

## 一、推送到 GitHub（当前唯一阻塞项）

沙箱没有 GitHub 登录态也没有缓存凭证，`git push` 报 `could not read Username`。二选一：

**方式 A — 你在本地执行（推荐，不必把 token 发给我）**
```bash
cd /workspace/imago
git push -u origin fix/audit-2026-12-22
# 开 PR
gh pr create --base main --head fix/audit-2026-12-22 \
  --title "fix: security audit P0/P1 + UI/UX audit fixes"
```

**方式 B — 把凭证给我，我代推**
- GitHub **classic token**，需勾选 `repo` 权限（含 `repo:status`、`repo:deployment`、`public_repo` 或完整 `repo`）。
- Fine-grained token 需包含：Contents: read/write、Pull requests: read/write、Metadata: read。
- 拿到 token 后我会用一次性 `git push` 推送并立即清除，不写入任何文件。

---

## 二、Render 部署凭证

### 2.1 部署 API key（若由我通过 Render API 触发部署）
- **Render API Key**：Render Dashboard → Account Settings → API Keys → Create API Key。
- 需要知道两个 **Service ID**：`imago-api`、`imago-web`（在 Render 服务页 URL 里，形如 `srv-xxxxxxxx`）。
- 触发命令形态（供参考，key 不落盘）：
  ```bash
  curl -X POST https://api.render.com/v1/services/<SERVICE_ID>/deploys \
    -H "Authorization: Bearer $RENDER_API_KEY" -H "Content-Type: application/json"
  ```
- 若不方便提供 API Key，也可以你在面板点 **Manual Deploy → Deploy latest commit**（Blueprint 里两个服务都是 `autoDeploy: false`）。

### 2.2 数据库
- `IMAGO_DATABASE_URL`：Supabase **Session pooler** 连接串（`aws-<region>.pooler.supabase.com`，端口 `5432`，用户 `postgres.<project-ref>`，带 `sslmode=require`）。**不要用 transaction pooler（6543）**，pgx 预编译语句不兼容。
- 迁移必须在部署前执行：
  ```bash
  export IMAGO_DATABASE_URL='<session-pooler-url>'
  cd backend && go run ./cmd/migrate
  ```
  本次新增 `0026_imago_password_reset.sql`、`0027_imago_inrealm_sl_nonces_and_build_grants.sql`；`0027` 未跑会导致所有 SL Viewer 签名请求失败。

### 2.3 现有必填环境变量（Render Dashboard，多为 `sync:false`）
| 变量 | 说明 |
| --- | --- |
| `IMAGO_ALLOWED_ORIGIN` | 前端站点的精确 HTTPS origin（scheme + host，无路径/尾斜杠） |
| `IMAGO_ADMIN_BOOTSTRAP_TOKEN` | 首次创建管理员用；bootstrap 成功后**从 Render 删除并重新部署** |
| `RESEND_API_KEY` | Resend 邮件发送密钥 |
| `RESEND_FROM_EMAIL` | Resend 中已验证的发件邮箱（sandbox 只能发给账号本人） |
| `IMAGO_API_PUBLIC_URL` | 已部署 API 的 HTTPS URL |
| `IMAGO_WEB_URL` | 已部署前端站点的 HTTPS URL |
| `IMAGO_S3_ENDPOINT` | R2 S3 兼容端点 |
| `IMAGO_S3_BUCKET` | R2 bucket 名 |
| `IMAGO_S3_ACCESS_KEY_ID` | R2 access key ID |
| `IMAGO_S3_SECRET_ACCESS_KEY` | R2 secret access key |
| `VITE_API_BASE_URL`（web 服务） | API 的精确 HTTPS URL，无尾斜杠；Vite 构建时内嵌，改后需重新构建 |

### 2.4 本轮新增 / 变更的环境变量（**必须配置，否则功能异常**）
| 变量 | 位置 | 值 / 说明 |
| --- | --- | --- |
| `IMAGO_INREALM_VIEWER_SECRET` | imago-api | SL Viewer HMAC 密钥；**为空则预览会话接口保持公开**（仅开发用）。需与 SL Viewer 端共享同一值 |
| `IMAGO_UPLOAD_PRESIGN_SECRET` | imago-api | 与 Worker 的 `PRESIGN_TOKEN_SECRET` **必须一致** |
| `IMAGO_INREALM_ASSET_HOSTS` | imago-api | 已给默认值 `cdn.inrealm.cc`，如用其他 CDN 需覆盖 |
| `IMAGO_INREALM_REQUIRE_SL_NONCE` | imago-api | 默认启用；设为 `false` 可临时兼容未发 Nonce 的旧 Viewer（会失去防重放保护） |
| `IMAGO_INREALM_PREVIEW_MAX_ACTIVE` | imago-api | 可选，单空间活跃预览会话上限，默认 200 |
| `IMAGO_INREALM_PREVIEW_RATE_PER_MINUTE` | imago-api | 可选，每源每分钟上限，默认 30 |
| `IMAGO_INREALM_SHARE_URL` | imago-api | 已给默认值 `https://inrealm.cc` |

---

## 三、Cloudflare Worker（`/api/upload/presign`）

在 Worker 项目 Settings → Variables & Secrets 中配置：

| 变量 | 类型 | 说明 |
| --- | --- | --- |
| `R2_ACCOUNT_ID` | secret | Cloudflare 账户 ID |
| `R2_BUCKET_NAME` | secret | R2 bucket 名 |
| `R2_ACCESS_KEY_ID` | secret | R2 access key ID |
| `R2_SECRET_ACCESS_KEY` | secret | R2 secret access key |
| `R2_PUBLIC_BASE_URL` | var | 形如 `https://cdn.inrealm.cc` |
| `ALLOWED_ORIGIN` | var | 前端精确 origin，如 `https://inrealm.cc`；**禁止 `*`**，通配会被拒绝 |
| `PRESIGN_TOKEN_SECRET` | secret | 与 API 的 `IMAGO_UPLOAD_PRESIGN_SECRET` 一致 |
| `R2_SIGN_CONTENT_LENGTH` | var | 可选；若 R2 拒绝签名 Content-Length，设为 `false` 降级为只签 `content-type` |
| `UPLOAD_RATE_LIMIT` | KV binding | 可选；跨 isolate 的按账号限流，未绑定时退化为 isolate 本地限流 |

前端侧变量（若 presign 端点不在同源）：`VITE_R2_PRESIGN_API`、`VITE_R2_PUBLIC_BASE_URL`。

---

## 四、需要联动改造的外部系统（不是 key，但同样阻塞）

1. **SL Viewer 必须新增发送 `X-InRealm-SL-Nonce`**，否则所有签名请求会被拒。可用 `IMAGO_INREALM_REQUIRE_SL_NONCE=false` 临时兼容，但会失去防重放保护。
2. **SL Viewer 需与后端共享 `IMAGO_INREALM_VIEWER_SECRET`**，用于 HMAC 签名。
3. **`admin.html` 默认不再构建**，线上 `/admin.html` 会 404。如需保留，构建时设置 `VITE_ENABLE_LOCAL_ADMIN=true`（仅限本地开发，不要用于生产）。
4. **注册接口不再返回「邮箱已注册」**，统一返回「请查收验证邮件」，前端若有针对 409 的提示需调整。
5. **非 admin 提交 `liCapacity` 返回 403**，确认前端没有硬编码提交该字段。
6. **`POST /api/v1/inrealm/inventory` 仅 admin 可调用**，SL 侧若有直接调用需改走结算回调。

---

## 五、部署后验收清单

- [ ] `/healthz`、`/readyz` 均返回正常（`/readyz` 验证数据库连通性）
- [ ] 注册 / 登录正常，Cookie 持久化（`IMAGO_COOKIE_SAME_SITE=None` + `Secure=true`）
- [ ] 首管理员 bootstrap 成功，随后删除 `IMAGO_ADMIN_BOOTSTRAP_TOKEN` 并重新部署
- [ ] 世界目录接口正常返回，未全部落入「离线缓存」兜底（确认缓存兜底没掩盖真实 404）
- [ ] 上传展品：能拿到 presign token → 预签名 PUT 成功（Content-Type/Length 签名匹配）
- [ ] 创建世界时非 admin 不带 `liCapacity` 也能成功
- [ ] SL Viewer 签名请求（带 Nonce）通过；预览会话冷却与限流生效
- [ ] 角色切换：顶栏徽章 / 创作者开关 / Dock 锁 / 预览文案一致（此前「玩家」文案需实测确认）
- [ ] 3D 场景与移动端真机补测（见 `TODO_REMAINING.md` 第四节）
