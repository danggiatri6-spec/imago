# InRealm · Second Life 物体与脚本迁移使用说明（Creator 指南）

本指南帮助 Second Life 创作者（Creator）把自己在 SL 内的房子、花草树木、家具展品的结构和常用交互脚本，快速迁移为 **InRealm 零脚本声明式 JSON 行为配置**（`ExhibitBehaviorConfig`）。

## 一、可下载文件

- **`inrealm_exporter.lsl`**：SL In-World 根部件（Root Prim）扫描导出脚本
- **`INREALM_SL_MIGRATION_GUIDE.md`**：本使用说明文档

> 在 InRealm 部署完成后，创作者也可直接通过以下路径下载：
> - `/downloads/inrealm_exporter.lsl`
> - `/downloads/INREALM_SL_MIGRATION_GUIDE.md`

---

## 二、重要前提与 SL 权限限制说明

1. **LSL 无法读取其他脚本的源代码**（受 SL 引擎与 `no-mod` 版权保护限制）。
2. **根 Prim 脚本只能读取自身所在的 Inventory**，无法直接枚举子 `linkpart` 里的脚本名。
3. **本工具的做法**：
   - 自动扫描整栋物体全部 `linkpart` 的**名称、相对位置/旋转/缩放、点光源、透明度**以及根部脚本名称线索；
   - 如果某个脚本是你**自己拥有 `mod` 权限**编写的，请直接复制该脚本源码粘贴到 InRealm 转译器，系统会自动转译为安全的零脚本 JSON 配置。

---

## 三、三步完成迁移

### 第 1 步：在 Second Life 导出物体结构（JSON）
1. 在 Second Life 中打开你要迁移的物体（必须拥有编辑权限）。
2. 新建一个脚本，将 **`inrealm_exporter.lsl`** 的全部内容粘贴进去并保存。
3. 把该脚本放入物体的 **Root Prim（根部件）**。
4. 点击（Touch）该物体。
5. 打开 Nearby Chat（附近聊天历史），复制 `=== INREALM_MANIFEST_BEGIN ===` 与 `=== INREALM_MANIFEST_END ===` 之间的全部 JSON 内容。

### 第 2 步：在 InRealm 中转译为声明式 JSON
1. 将你的物体以 **GLB / DAE** 格式导入 InRealm 场景（建议保留子部件命名，如 `Front_Door`、`Window_Glass`、`Lamp_Living`、`Leaf_Canopy`）。
2. 打开 InRealm 的 **LSL 转编译工具**（调用 `transpileSlToInRealm` 模块）：
   - 粘贴第 1 步复制的 **Linkset JSON**；
   - （可选）粘贴你拥有 `mod` 权限的 **LSL 脚本源码**。
3. 系统会自动输出：
   - 可直接运行的 **`ExhibitBehaviorConfig[]`**（`door_hinge`、`door_slide`、`window_privacy`、`light_toggle`、`wind_sway`、`texture_variants`）；
   - 一份清晰的 **兼容报告**（标明哪些交互已自动转译、哪些 SL 专属 API 如 `llGiveMoney`、`llRezObject`、`llInstantMessage` 需要人工替换或忽略）。

### 第 3 步：确认并发布展厅
1. 在 3D 场景中点击测试门、窗、灯光、微风与换色交互。
2. 满意后点击 **「发布上线」**，即可把 `/s/<空间后缀>` 短链发给买家免安装 4 秒看货！

---

## 四、命名建议（让自动识别率达到 95%+）

| 部件类型 | 推荐命名关键词（大小写不敏感） | 自动转译的行为 |
| --- | --- | --- |
| 旋转门 / 闸门 | `door`, `gate`, `entry` | `door_hinge`（点击开关门） |
| 推拉门 | `sliding_door`, `slide_door` | `door_slide`（平移推拉） |
| 窗户 / 玻璃 / 窗帘 | `window`, `glass`, `blind`, `curtain` | `window_privacy`（透明/磨砂/不透三档切换） |
| 枝叶 / 花瓣 / 草坪 | `leaf`, `leaves`, `foliage`, `flower`, `petal`, `grass`, `bush` | `wind_sway`（微风摇曳） |
| 灯具 / 吊灯 / 壁炉 | `lamp`, `light`, `chandelier`, `lantern`, `fireplace` | `light_toggle`（点击开关灯） |

---

## 五、常见问题（FAQ）

**Q：我的脚本是 `no-mod` 买来的开门脚本，怎么迁移？**
A：直接保留部件命名含 `door` / `sliding_door` 即可！InRealm 无需读取该脚本源码，会自动为它绑定确定性的零脚本 `door_hinge` / `door_slide` 行为，100% 稳定且手机端流畅。

**Q：如果脚本里有 `llGiveMoney` / `llInstantMessage` / `llRezObject` 怎么办？**
A：InRealm 出于安全与平台合规不执行原版 LSL 支付/发信/造物调用。转译报告会自动标出这些 API，建议改为绑在展品信息卡上的 **SL Marketplace 购买外链**。

**Q：迁移完后原版 SL `inrealm_exporter.lsl` 要删掉吗？**
A：导出完成后可以直接从 SL 物体里删除，不影响你原来的 SL 商品。
