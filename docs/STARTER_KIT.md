# InRealm 初始资源库（Starter Kit）规范

> 更新时间：2026-12-20。本规范定义 InRealm 平台内置 Starter Kit 的权限红线、化身底座、目录结构、元数据 Schema 与首屏加载预算。

## 1. 核心决策（已拍板）

1. **Starter Kit 内容统一禁止导出**
   - 所有平台内置免费资源的权限位固定为：
     ```json
     {
       "copy": true,
       "modify": true,
       "transfer": true,
       "export": false
     }
     ```
   - 防止平台免费库沦为外部素材搬运站，同时保障用户与创作者在 InRealm 内可自由复制、修改与布展。

2. **化身底座定型为 Second Life 的 Roth & Ruth 体系**
   - 目录 `01_avatars`（化身）与 `03_bodies_and_skins`（身体与皮肤）统一基于仓库内置 `public/avatars/ruth-max` 构建。
   - 面向终端用户统一展示为 **Base Female Avatar** 与 **Base Male Avatar**，兼容 BOM（Head / Upper / Lower）三区皮肤贴图与 Shape 形态滑轨。

## 2. 10 个固定子目录

| 编号 | 目录名 | 内容说明 |
| --- | --- | --- |
| 01 | `01_avatars` | Base Female Avatar、Base Male Avatar 预设 |
| 02 | `02_shapes` | 预设 Shape 形态文件（`.shape.json`） |
| 03 | `03_bodies_and_skins` | Ruth/Roth 底座网格与 BOM 三区皮肤贴图（`.skin.json`） |
| 04 | `04_hair_and_eyes` | 基础发型、眉毛、睫毛与虹膜贴图 |
| 05 | `05_apparel` | 基础服饰与穿搭模板 |
| 06 | `06_accessories` | 包袋、饰品、鞋靴与手持道具 |
| 07 | `07_flora_and_trees` | 花草树木、灌木与微风摇曳植被 |
| 08 | `08_houses_and_buildings` | 房屋、Skybox 与模块化建筑组件 |
| 09 | `09_furniture_and_lights` | 家具、灯具、壁炉与展示台 |
| 10 | `10_environments_and_audio` | 天空盒预设、地表贴图与环境音效 |

## 3. 授权红线（A / B / C 分级）

- **A 级（允许纳入）**：CC0 / CC-BY（保留署名）/ MIT / 自研原创资产。
- **B 级（人工审核）**：自定义商用授权但明确允许平台内分发且禁止外部导出的资产。
- **C 级（严禁纳入）**：来源不明、Rip 抓取、未经授权的 SL/第三方商业模型、含不可控外链或恶意脚本的包。

## 4. 强制元数据 Schema

```ts
export interface StarterKitAssetMeta {
  id: string;
  name: string;
  category:
    | "01_avatars"
    | "02_shapes"
    | "03_bodies_and_skins"
    | "04_hair_and_eyes"
    | "05_apparel"
    | "06_accessories"
    | "07_flora_and_trees"
    | "08_houses_and_buildings"
    | "09_furniture_and_lights"
    | "10_environments_and_audio";
  licenseTier: "A" | "B";
  license: string;
  attribution?: string;
  perms: {
    copy: true;
    modify: true;
    transfer: true;
    export: false;
  };
  landImpact?: number;
  sizeBytes: number;
  version: string;
  thumbnailUrl: string;
  assetUrl: string;
}
```

## 5. 首屏性能预算

- **首屏总加载体积 ≤ 6 MB**（含默认 Base Avatar、基础地形、天空与首屏展厅核心几何）。
- 其余展品、高分辨率贴图与植被季节变体均按视距与点击行为 **按需懒加载**。
- 展品默认支持零脚本（No-LSL）声明式 JSON 交互，不执行卖家上传的原版 LSL 脚本。
