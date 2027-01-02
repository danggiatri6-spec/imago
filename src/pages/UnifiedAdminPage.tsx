import { useState, type CSSProperties } from "react";
import { AdminConsoleApp } from "../admin/AdminConsoleApp";
import { ShowroomAdminPage } from "./ShowroomAdminPage";

export type UnifiedAdminTab = "scene" | "showroom" | "inrealm";

const SCENE_ADMIN_URL = "https://inrealm2-web.onrender.com/owner/";

function detectInitialTab(defaultTab?: UnifiedAdminTab): UnifiedAdminTab {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("tab");
    if (q === "scene" || q === "showroom" || q === "inrealm") return q;
    if (window.location.pathname.startsWith("/showroom/admin")) return "showroom";
  }
  return defaultTab ?? "showroom";
}

export function UnifiedAdminPage({ defaultTab }: { defaultTab?: UnifiedAdminTab } = {}) {
  const [tab, setTab] = useState<UnifiedAdminTab>(() => detectInitialTab(defaultTab));

  const switchTab = (next: UnifiedAdminTab) => {
    setTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState({}, "", url.toString());
    }
  };

  return (
    <div style={shellStyle}>
      {/* Unified Top Bar with 3 Entrances */}
      <header style={headerStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <a href="/imago" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 13 }}>
            ← Imago
          </a>
          <strong style={{ fontSize: 16, letterSpacing: "-0.01em" }}>
            InRealm 总管理控制台
          </strong>
        </div>

        <nav style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <TabButton
            active={tab === "scene"}
            accent="#ec4899"
            title="SL Scene 场景管理"
            subtitle="场景 / 绑定 / 粉色 ATM"
            onClick={() => switchTab("scene")}
          />
          <TabButton
            active={tab === "showroom"}
            accent="#38bdf8"
            title="SL Showroom 展厅管理"
            subtitle="收费 / 自动清除 / 蓝色 ATM"
            onClick={() => switchTab("showroom")}
          />
          <TabButton
            active={tab === "inrealm"}
            accent="#7c6cff"
            title="InRealm 平台管理"
            subtitle="Sims / 计费 / 账号"
            onClick={() => switchTab("inrealm")}
          />
        </nav>
      </header>

      {/* Active Portal */}
      {tab === "scene" && (
        <section style={{ width: "calc(100% - 16px)", maxWidth: "none", margin: "8px auto", display: "grid", gap: 10 }}>
          <div style={{ ...portalCardStyle, padding: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <h2 style={{ fontSize: 18, margin: 0, color: "#f8fafc" }}>SL Scene 场景管理控制台</h2>
                <p style={{ fontSize: 12, color: "#94a3b8", margin: "4px 0 0" }}>
                  管理 Second Life 场景、Region 绑定、粉色 ATM 用户与余额（独立后端 <code>inrealm2-api</code>）。
                </p>
              </div>
              <a
                href={SCENE_ADMIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: "9px 16px",
                  borderRadius: 10,
                  background: "#ec4899",
                  color: "#fff",
                  fontSize: 13,
                  fontWeight: 700,
                  textDecoration: "none",
                  whiteSpace: "nowrap",
                }}
              >
                新窗口打开 Scene 管理台 ↗
              </a>
            </div>
            <div
              style={{
                marginTop: 12,
                borderRadius: 12,
                overflow: "hidden",
                border: "1px solid rgba(255,255,255,0.12)",
                background: "#0b1020",
                minHeight: "calc(100vh - 185px)",
              }}
            >
              <iframe
                title="InRealm2 Scene Owner Console"
                src={SCENE_ADMIN_URL}
                style={{ width: "100%", height: "calc(100vh - 185px)", minHeight: 720, border: "none", display: "block" }}
              />
            </div>
          </div>
        </section>
      )}

      {tab === "showroom" && <ShowroomAdminPage embedded />}

      {tab === "inrealm" && (
        <div style={{ minHeight: "calc(100vh - 68px)" }}>
          <AdminConsoleApp />
        </div>
      )}
    </div>
  );
}

function TabButton(props: {
  active: boolean;
  accent: string;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      style={{
        display: "grid",
        gap: 1,
        textAlign: "left",
        padding: "8px 14px",
        borderRadius: 12,
        cursor: "pointer",
        border: props.active ? `1px solid ${props.accent}` : "1px solid rgba(255,255,255,0.12)",
        background: props.active ? `${props.accent}24` : "rgba(255,255,255,0.03)",
        color: props.active ? "#f8fafc" : "#cbd5e1",
        transition: "all 0.15s ease",
      }}
    >
      <span style={{ fontSize: 13, fontWeight: 700, color: props.active ? "#fff" : "#e2e8f0" }}>
        {props.title}
      </span>
      <span style={{ fontSize: 10, color: props.active ? props.accent : "#64748b" }}>
        {props.subtitle}
      </span>
    </button>
  );
}

export default UnifiedAdminPage;

const shellStyle: CSSProperties = {
  minHeight: "100vh",
  background: "linear-gradient(180deg, #12121f 0%, #1a1530 100%)",
  color: "#f8fafc",
  fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
};

const headerStyle: CSSProperties = {
  position: "sticky",
  top: 0,
  zIndex: 40,
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 14,
  flexWrap: "wrap",
  padding: "12px 20px",
  borderBottom: "1px solid rgba(255,255,255,0.10)",
  background: "rgba(10,14,24,0.92)",
  backdropFilter: "blur(10px)",
};

const portalCardStyle: CSSProperties = {
  padding: 20,
  borderRadius: 16,
  background: "rgba(19,22,41,0.92)",
  border: "1px solid rgba(236,72,153,0.3)",
};
