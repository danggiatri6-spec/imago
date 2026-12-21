import { useMemo, useState } from "react";
import { t } from "../../i18n";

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
    title: "A Showroom Link, No Buyer Downloads",
    desc: "Share a short showroom link on SL Marketplace, Flickr, or Discord. Buyers can explore the 360° showroom in their browser in about four seconds.",
  },
  {
    title: "Built for Second Life Creators",
    desc: "Supports Roth/Ruth rigs, Land Impact statistics, GLB/DAE imports, and no-script interactions for doors, windows, breezes, and seasonal color changes.",
  },
  {
    title: "Four Permission Levels & Asset Protection",
    desc: "Showroom exhibits and starter assets default to export: false, protecting original homes, vegetation, and skin models from unauthorized export.",
  },
] as const;

const CATEGORY_TABS: Array<{ id: SlSellerCategory; label: string }> = [
  { id: "all", label: "All Sellers" },
  { id: "landscape", label: "Landscapes & Nature" },
  { id: "architecture", label: "Furniture & Architecture" },
  { id: "skin", label: "Skin & Shape" },
  { id: "apparel", label: "Clothing & Accessories" },
];

const FEATURED_SELLERS: SlSellerShowroom[] = [
  {
    id: "seller-sylvan-flora",
    brand: "Sylvan Flora",
    category: "landscape",
    categoryLabel: "Landscapes & Nature",
    tagline: "Seasonal trees, garden shrubs, and low-LI flower beds, with gentle breeze animation enabled on import.",
    tags: ["Breeze Animation", "Low-LI Optimized", "Seasonal Colors", "Export Disabled"],
    exhibitCount: 48,
    targetWorldId: "demo-anna-island",
    accentGradient: "linear-gradient(135deg, #065f46 0%, #0ea5e9 100%)",
    initials: "SF",
  },
  {
    id: "seller-solaris-homes",
    brand: "Solaris Homes",
    category: "architecture",
    categoryLabel: "Furniture & Architecture",
    tagline: "Modern ocean-view villas and premium Skybox homes, with clickable doors and three privacy-glass settings.",
    tags: ["Skybox Preview", "Clickable Doors", "Privacy Glass", "Export Disabled"],
    exhibitCount: 16,
    targetWorldId: "demo-creator-plaza",
    accentGradient: "linear-gradient(135deg, #3730a3 0%, #38bdf8 100%)",
    initials: "SH",
  },
  {
    id: "seller-lumina-skin",
    brand: "Lumina Studio",
    category: "skin",
    categoryLabel: "Skin & Shape",
    tagline: "Realistic BOM Head/Upper/Lower skin textures and Shape combinations, with live try-on previews.",
    tags: ["Roth/Ruth Bento", "BOM Skins", "Shape Sliders", "Export Disabled"],
    exhibitCount: 32,
    targetWorldId: "demo-digital-atelier",
    accentGradient: "linear-gradient(135deg, #6d28d9 0%, #ec4899 100%)",
    initials: "LS",
  },
  {
    id: "seller-atelier-noir",
    brand: "Atelier Noir",
    category: "apparel",
    categoryLabel: "Clothing & Accessories",
    tagline: "A runway showcase of premium gowns, trench coats, and street-style accessories for Base Male and Female Avatars.",
    tags: ["Roth/Ruth Bento", "Live Try-On", "Color HUD", "Export Disabled"],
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
            {t("Second Life Seller 3D Brand Showrooms")}
          </h2>
          <p className="sl-sellers-lead">
            {t("Discover sellers of landscapes, homes, skins, and clothing. No client install or scripts required—share a link and let buyers explore from anywhere.")}
          </p>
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

      <div className="sl-seller-filters" role="tablist" aria-label="Seller category filters">
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeCategory === tab.id}
            className={activeCategory === tab.id ? "filter active" : "filter"}
            onClick={() => setActiveCategory(tab.id)}
          >
            {tab.label}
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
                  {t(seller.categoryLabel)} · {seller.exhibitCount}{t(" exhibits")}
                </div>
              </div>
            </div>
            <p className="sl-seller-tagline">{t(seller.tagline)}</p>
            <div className="sl-seller-tags">
              {seller.tags.map((tag) => (
                <span key={tag} className="sl-seller-tag">
                  {tag}
                </span>
              ))}
            </div>
            <div className="sl-seller-actions">
              <button
                type="button"
                className="primary sl-seller-btn-main"
                onClick={() => onEnterShowroom(seller.targetWorldId)}
              >
                {t("Enter 3D Showroom →")}
              </button>
              <button
                type="button"
                className="filter"
                onClick={() => onTryCreatorSandbox(seller.targetWorldId)}
              >
                {t("Create a Similar Showroom")}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
