import { useMemo, useState } from "react";
import { getCurrentAppLanguage, t } from "../../i18n";

export type SlSellerCategory = "all" | "landscape" | "architecture" | "skin" | "apparel";

export interface SlSellerShowroom {
  id: string;
  brand: string;
  category: Exclude<SlSellerCategory, "all">;
  categoryLabel: string;
  tagline: string;
  tags: string[];
  exhibitCount: number;
  targetWorldId: string;
  accentGradient: string;
  initials: string;
}

const SELLING_POINTS = [
  {
    title: "链接即展厅，买家免下载",
    desc: "把展厅短链贴到 SL Marketplace、Flickr 或 Discord，买家点开浏览器约 4 秒即可 360° 实景看货。",
  },
  {
    title: "原生适配 SL 创作习惯",
    desc: "支持 Roth/Ruth 骨骼、Land Impact 统计、GLB/DAE 导入，以及零脚本门窗、微风与四季换色交互。",
  },
  {
    title: "四权限位与资产防盗保护",
    desc: "展厅展品与初始资源库默认 export: false（禁止导出），守住原创房屋、植被与皮肤模型安全。",
  },
] as const;

const CATEGORY_TABS: Array<{ id: SlSellerCategory; label: string }> = [
  { id: "all", label: "全部卖家" },
  { id: "landscape", label: "场景与景观（花草树木）" },
  { id: "architecture", label: "家具与建筑（房子）" },
  { id: "skin", label: "皮肤与形体" },
  { id: "apparel", label: "服饰与配饰" },
];

const FEATURED_SELLERS: SlSellerShowroom[] = [
  {
    id: "seller-sylvan-flora",
    brand: "Sylvan Flora",
    category: "landscape",
    categoryLabel: "场景与景观",
    tagline: "四季落叶树、庭院灌木与低 LI 花境套装，导入自动开启微风摇曳。",
    tags: ["微风摇曳", "低 LI 优化", "四季换色", "禁止导出"],
    exhibitCount: 48,
    targetWorldId: "demo-anna-island",
    accentGradient: "linear-gradient(135deg, #065f46 0%, #0ea5e9 100%)",
    initials: "SF",
  },
  {
    id: "seller-solaris-homes",
    brand: "Solaris Homes",
    category: "architecture",
    categoryLabel: "家具与建筑",
    tagline: "现代海景别墅与 Skybox 精品住宅，支持点击开门与三档隐私玻璃切换。",
    tags: ["Skybox 实景", "点击开门", "隐私玻璃", "禁止导出"],
    exhibitCount: 16,
    targetWorldId: "demo-creator-plaza",
    accentGradient: "linear-gradient(135deg, #3730a3 0%, #38bdf8 100%)",
    initials: "SH",
  },
  {
    id: "seller-lumina-skin",
    brand: "Lumina Studio",
    category: "skin",
    categoryLabel: "皮肤与形体",
    tagline: "写实 BOM Head/Upper/Lower 皮肤贴图与 Shape 搭配展区，实时试穿预览。",
    tags: ["Roth/Ruth Bento", "BOM 皮肤", "Shape 滑轨", "禁止导出"],
    exhibitCount: 32,
    targetWorldId: "demo-digital-atelier",
    accentGradient: "linear-gradient(135deg, #6d28d9 0%, #ec4899 100%)",
    initials: "LS",
  },
  {
    id: "seller-atelier-noir",
    brand: "Atelier Noir",
    category: "apparel",
    categoryLabel: "服饰与配饰",
    tagline: "适配 Base Male / Female Avatar 的精品礼服、风衣与街拍配饰 T 台橱窗。",
    tags: ["Roth/Ruth Bento", "实景试穿", "换色 HUD", "禁止导出"],
    exhibitCount: 24,
    targetWorldId: "demo-world-gallery",
    accentGradient: "linear-gradient(135deg, #0f172a 0%, #7c6cff 100%)",
    initials: "AN",
  },
];

export interface SlSellersSectionProps {
  onEnterShowroom: (worldId: string) => void;
  onTryCreatorSandbox: (worldId: string) => void;
}

export function SlSellersSection({
  onEnterShowroom,
  onTryCreatorSandbox,
}: SlSellersSectionProps) {
  const [activeCategory, setActiveCategory] = useState<SlSellerCategory>("all");

  const filtered = useMemo(
    () =>
      activeCategory === "all"
        ? FEATURED_SELLERS
        : FEATURED_SELLERS.filter((s) => s.category === activeCategory),
    [activeCategory],
  );

  return (
    <section id="sellers" className="sl-sellers-section" aria-labelledby="sl-sellers-title">
      <div className="sl-sellers-header">
        <div>
          <p className="eyebrow" style={{ color: "#38bdf8" }}>
            SECOND LIFE SELLER SHOWROOMS
          </p>
          <h2 id="sl-sellers-title" className="sl-sellers-title">
            {t("Second Life 卖家 3D 品牌展厅")}
          </h2>
          <p className="sl-sellers-lead">
            {t("聚焦花草树木、房子建筑、皮肤与服饰卖家，免装客户端、零脚本稳定交互，把链接直接发给全球买家实景逛店。")}
          </p>
          <div style={{ marginTop: 12 }}>
            <a href="/showroom" className="primary" style={{ display: "inline-block", textDecoration: "none" }}>
              {t("打开 SL Showroom 专区（Fashion / Nature / Home）→")}
            </a>
          </div>
        </div>
      </div>

      <div className="sl-seller-benefits">
        {SELLING_POINTS.map((point) => (
          <div key={point.title} className="sl-benefit-card">
            <h3>{t(point.title)}</h3>
            <p>{t(point.desc)}</p>
          </div>
        ))}
      </div>

      <div className="sl-seller-filters" role="tablist" aria-label={t("卖家类目筛选")}>
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeCategory === tab.id}
            className={activeCategory === tab.id ? "filter active" : "filter"}
            onClick={() => setActiveCategory(tab.id)}
          >
            {t(tab.label)}
          </button>
        ))}
      </div>

      <div className="sl-seller-grid">
        {filtered.map((seller) => (
          <article key={seller.id} className="sl-seller-card">
            <div className="sl-seller-card-top">
              <div className="sl-seller-avatar" style={{ background: seller.accentGradient }}>
                {seller.initials}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="sl-seller-brand">{seller.brand}</div>
                <div className="sl-seller-meta">
                  {t(seller.categoryLabel)} · {getCurrentAppLanguage() === "zh-CN" ? `${seller.exhibitCount} 件展品` : `${seller.exhibitCount} exhibits`}
                </div>
              </div>
            </div>
            <p className="sl-seller-tagline">{t(seller.tagline)}</p>
            <div className="sl-seller-tags">
              {seller.tags.map((tag) => (
                <span key={tag} className="sl-seller-tag">
                  {t(tag)}
                </span>
              ))}
            </div>
            <div className="sl-seller-actions">
              <button
                type="button"
                className="primary sl-seller-btn-main"
                onClick={() => onEnterShowroom(seller.targetWorldId)}
              >
                {t("进入 3D 展厅 →")}
              </button>
              <button
                type="button"
                className="filter"
                onClick={() => onTryCreatorSandbox(seller.targetWorldId)}
              >
                {t("试做同款布展")}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
