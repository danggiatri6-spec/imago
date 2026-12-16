import { t } from "../../i18n";
import { useState } from "react";
import type { AvatarRenderStyleId } from "../avatar/avatarStyleConverter";
import type { SpaceTierId } from "../social/SpaceAndSafetyPanel";
import type { FavoriteItem } from "../social/favoritesAndSearch";
import { getTotalUnreadImCount, INITIAL_IM_THREADS, type ImThread } from "../social/inRealmMessaging";

export type MobileLobbyTabId = "home" | "social" | "messages" | "profile";

export interface MobileLobbyHomeProps {
  visible: boolean;
  placeTitle: string;
  avatarStyle: AvatarRenderStyleId;
  favorites?: FavoriteItem[];
  onTeleportFavorite?: (fav: FavoriteItem) => void;
  onPlayEnterWorld: (targetTier?: SpaceTierId, openPanelAfter?: "chat" | "search" | "favorites" | "space") => void;
  onChangeAvatarStyle: (style: AvatarRenderStyleId) => void;
  onEnterPureChat?: () => void;
}

const ACTIVITY_BANNERS: Array<{
  id: string;
  title: string;
  subtitle: string;
  accent: string;
  gradient: string;
  tier: SpaceTierId;
  openPanel?: "chat" | "search" | "favorites" | "space";
}> = [
  {
    id: "hangout",
    title: "Hangout",
    subtitle: "社交聚会 · 认识新朋友并同场语音连麦",
    accent: "#c4b5fd",
    gradient: "linear-gradient(125deg, #1d3557 0%, #3b2d6f 52%, #1e293b 100%)",
    tier: "town",
    openPanel: "chat",
  },
  {
    id: "discover",
    title: "Discover",
    subtitle: "探索世界 · 漫游海滨城镇与精选创作者地标",
    accent: "#67e8f9",
    gradient: "linear-gradient(125deg, #0f2a3f 0%, #164e63 54%, #1e1b4b 100%)",
    tier: "private-land",
  },
  {
    id: "adventure",
    title: "Adventure",
    subtitle: "冒险与建造 · 地形雕刻、顶视装修与秘密打卡",
    accent: "#fde047",
    gradient: "linear-gradient(125deg, #0c3b2e 0%, #155e75 55%, #1f2937 100%)",
    tier: "room",
  },
];

const SPOTLIGHT_WORLDS: Array<{
  id: string;
  title: string;
  tag: string;
  tier: SpaceTierId;
  gradient: string;
}> = [
  {
    id: "spot-town",
    title: "海滨灯塔镇",
    tag: "Town · 热门聚会",
    tier: "town",
    gradient: "linear-gradient(135deg, #334155 0%, #0f766e 100%)",
  },
  {
    id: "spot-island",
    title: "Haven 观海岛",
    tag: "Land · 私人领地",
    tier: "private-land",
    gradient: "linear-gradient(135deg, #78350f 0%, #b45309 60%, #1e293b 100%)",
  },
  {
    id: "spot-room",
    title: "我的创作者客厅",
    tag: "Room · 自由装修",
    tier: "room",
    gradient: "linear-gradient(135deg, #312e81 0%, #4c1d95 100%)",
  },
];

/**
 * VRChat-Mobile 2D Portrait Companion / Lobby Landing UI:
 * - Top Brand Speech-Bubble Logo + Teal Status/Login Pill
 * - Scrollable Home Activity Banners (Hangout / Discover / Adventure) + Spotlight - Mobile
 * - Bottom 5-Slot Dock with Center Elevated Teal Circular "PLAY" FAB launching 3D World
 */
export function MobileLobbyHome({
  visible,
  placeTitle,
  avatarStyle,
  favorites = [],
  onTeleportFavorite,
  onPlayEnterWorld,
  onChangeAvatarStyle,
  onEnterPureChat,
}: MobileLobbyHomeProps) {
  const [tab, setTab] = useState<MobileLobbyTabId>("home");
  const [searchText, setSearchText] = useState("");
  const [imThreads, setImThreads] = useState<ImThread[]>(INITIAL_IM_THREADS);
  const [activeImId, setActiveImId] = useState<string | null>(null);
  const [imDraft, setImDraft] = useState("");
  const totalUnreadIm = getTotalUnreadImCount(imThreads);
  const activeImThread = imThreads.find((t) => t.id === activeImId) ?? null;

  const handleSendLobbyIm = () => {
    const clean = imDraft.trim();
    if (!clean || !activeImThread) return;
    setImThreads((prev) =>
      prev.map((t) =>
        t.id === activeImThread.id
          ? {
              ...t,
              lastTime: "刚刚",
              unreadCount: 0,
              messages: [
                ...t.messages,
                {
                  id: `im-${Date.now().toString(36)}`,
                  sender: "我",
                  isSelf: true,
                  text: clean,
                  time: "刚刚",
                  attachmentType: "text",
                },
              ],
            }
          : t,
      ),
    );
    setImDraft("");
  };

  if (!visible) return null;

  return (
    <div className="vrc-lobby-root" role="region" aria-label="VRChat Mobile 风格 2D 大厅">
      {/* Top Bar: Speech-Bubble Logo + Teal Login/Online Pill */}
      <header className="vrc-lobby-header">
        <div className="vrc-lobby-logo" aria-label="WORLD">
          <span>WORLD</span>
        </div>
        <button
          type="button"
          className="vrc-lobby-login-pill"
          onClick={() => onPlayEnterWorld()}
        >
          进入 3D
        </button>
      </header>

      {/* Scrollable Main Content */}
      <main className="vrc-lobby-scroll">
        {tab === "home" && (
          <>
            <div className="vrc-lobby-welcome">
              <h2>InRealm</h2>
              <p>当前世界：{placeTitle} · 3 位好友在线 · 语音已连接</p>
            </div>

            <div className="vrc-lobby-card-list" style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, opacity: 0.85 }}>
                <strong>最近消息 (IM)</strong>
                <button type="button" className="vrc-lobby-login-pill" style={{ padding: "3px 10px", fontSize: 11 }} onClick={() => setTab("messages")}>
                  全部消息 {totalUnreadIm > 0 ? `(${totalUnreadIm})` : ""}
                </button>
              </div>
              {imThreads.slice(0, 3).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="vrc-lobby-list-card"
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}
                  onClick={() => {
                    setImThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, unreadCount: 0 } : x)));
                    setActiveImId(t.id);
                    setTab("messages");
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, textAlign: "left" }}>
                    <span style={{ width: 28, height: 28, borderRadius: "50%", background: "#0ea5e9", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 13 }}>
                      {t.avatarInitial}
                    </span>
                    <div>
                      <strong>{t.title}</strong>
                      <small style={{ display: "block" }}>{t.messages[t.messages.length - 1]?.text}</small>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", fontSize: 11 }}>
                    <span style={{ opacity: 0.7 }}>{t.lastTime}</span>
                    {t.unreadCount > 0 && (
                      <div style={{ background: "#ef4444", color: "#fff", borderRadius: 999, padding: "1px 6px", fontSize: 10, marginTop: 2 }}>
                        {t.unreadCount}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>

            <div className="vrc-lobby-banner-stack">
              {ACTIVITY_BANNERS.map((banner) => (
                <button
                  key={banner.id}
                  type="button"
                  className="vrc-lobby-banner"
                  style={{ background: banner.gradient }}
                  onClick={() => onPlayEnterWorld(banner.tier, banner.openPanel)}
                >
                  <div className="vrc-lobby-banner-ribbon">
                    <strong style={{ color: banner.accent }}>{banner.title}</strong>
                    <span>{banner.subtitle}</span>
                  </div>
                </button>
              ))}
            </div>

            <section className="vrc-lobby-spotlight">
              <h3>Spotlight - Mobile</h3>
              <div className="vrc-lobby-spotlight-row">
                {SPOTLIGHT_WORLDS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className="vrc-lobby-spot-card"
                    style={{ background: w.gradient }}
                    onClick={() => onPlayEnterWorld(w.tier)}
                  >
                    <span className="vrc-lobby-spot-tag">{w.tag}</span>
                    <strong>{w.title}</strong>
                  </button>
                ))}
                {favorites.slice(0, 3).map((fav) => (
                  <button
                    key={fav.id}
                    type="button"
                    className="vrc-lobby-spot-card"
                    style={{ background: "linear-gradient(135deg, #1e293b 0%, #0f4c5c 100%)" }}
                    onClick={() => onTeleportFavorite?.(fav)}
                  >
                    <span className="vrc-lobby-spot-tag">★ 收藏地标</span>
                    <strong>{fav.name}</strong>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {tab === "social" && (
          <div className="vrc-lobby-section-pad">
            <div className="vrc-lobby-welcome">
              <h2>Social 社交与好友</h2>
              <p>查看同场在线好友，或直接开启省电纯聊天模式</p>
            </div>
            <div className="vrc-lobby-card-list">
              <button
                type="button"
                className="vrc-lobby-list-card"
                onClick={() => onPlayEnterWorld("town", "chat")}
              >
                <strong>💬 进入海滨城镇同场聊天</strong>
                <small>支持语音连麦、表情包与按住做表情</small>
              </button>
              <button
                type="button"
                className="vrc-lobby-list-card"
                onClick={() => onPlayEnterWorld(undefined, "space")}
              >
                <strong>🛡️ 房间人群与安全盾设置</strong>
                <small>管理静音、屏蔽、陌生人着装与安全等级</small>
              </button>
              {onEnterPureChat && (
                <button
                  type="button"
                  className="vrc-lobby-list-card"
                  onClick={onEnterPureChat}
                >
                  <strong>🔋 省电纯聊天模式（不启动 3D）</strong>
                  <small>零 GPU 占用，随时文字与语音沟通</small>
                </button>
              )}
            </div>
          </div>
        )}

        {tab === "messages" && (
          <div className="vrc-lobby-section-pad">
            <div className="vrc-lobby-welcome">
              <h2>消息中心 (私人 IM)</h2>
              <p>独立于世界 Chatbox · 支持离线收发、群聊与历史保存</p>
            </div>
            {activeImThread ? (
              <div className="vrc-lobby-card-list">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <button type="button" className="vrc-lobby-login-pill" style={{ padding: "4px 10px", fontSize: 11 }} onClick={() => setActiveImId(null)}>
                    ← 返回会话列表
                  </button>
                  <strong>{activeImThread.title} {activeImThread.isGroup ? "(群聊)" : "(在线)"}</strong>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto", padding: 8, borderRadius: 10, background: "rgba(15,23,42,0.55)" }}>
                  {activeImThread.messages.map((m) => (
                    <div key={m.id} style={{ alignSelf: m.isSelf ? "flex-end" : "flex-start", background: m.isSelf ? "#0284c7" : "rgba(51,65,85,0.85)", color: "#f8fafc", padding: "6px 10px", borderRadius: 10, maxWidth: "82%", fontSize: 12 }}>
                      <div style={{ fontSize: 10, opacity: 0.75 }}>{m.sender} · {m.time}</div>
                      <div>{m.text}</div>
                    </div>
                  ))}
                </div>
                <div className="vrc-lobby-search-row" style={{ marginTop: 6 }}>
                  <input
                    type="text"
                    value={imDraft}
                    onChange={(e) => setImDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSendLobbyIm()}
                    placeholder={`发消息给 ${activeImThread.title}（支持离线送达）...`}
                    className="vrc-lobby-search-input"
                  />
                  <button type="button" className="vrc-lobby-login-pill" onClick={handleSendLobbyIm}>
                    发送
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="vrc-lobby-search-row" style={{ marginBottom: 10 }}>
                  <input
                    type="search"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="搜索好友、群聊或世界..."
                    className="vrc-lobby-search-input"
                  />
                  <button type="button" className="vrc-lobby-login-pill" onClick={() => onPlayEnterWorld(undefined, "search")}>
                    搜世界
                  </button>
                </div>
                <div className="vrc-lobby-card-list">
                  {imThreads
                    .filter((t) => !searchText.trim() || t.title.toLowerCase().includes(searchText.trim().toLowerCase()))
                    .map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className="vrc-lobby-list-card"
                        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}
                        onClick={() => {
                          setImThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, unreadCount: 0 } : x)));
                          setActiveImId(t.id);
                        }}
                      >
                        <div style={{ textAlign: "left" }}>
                          <strong>{t.isGroup ? "🏛️ " : "💬 "}{t.title}</strong>
                          <small style={{ display: "block" }}>{t.messages[t.messages.length - 1]?.text}</small>
                        </div>
                        <span style={{ fontSize: 11, opacity: 0.75 }}>{t.lastTime}</span>
                      </button>
                    ))}
                </div>
              </>
            )}
          </div>
        )}

        {tab === "profile" && (
          <div className="vrc-lobby-section-pad">
            <div className="vrc-lobby-welcome">
              <h2>Profile 个人档案与画风</h2>
              <p>实时切换写实皮肤 → 半写实 / 漫画风格 Avatar</p>
            </div>
            <div className="vrc-lobby-card-list">
              {(
                [
                  { id: "realistic", title: "📷 写实皮肤（Realistic PBR）", desc: "保留真实材质高光与环境光反射" },
                  { id: "semi-realistic", title: "✨ 半写实（Semi-Realistic）", desc: "柔和次表面散射与细腻暖肤质感" },
                  { id: "comic", title: "🗯️ 漫画卡通（Comic Toon）", desc: "三阶赛璐珞明暗 + 漫画墨线描边" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={avatarStyle === opt.id ? "vrc-lobby-list-card active" : "vrc-lobby-list-card"}
                  onClick={() => onChangeAvatarStyle(opt.id)}
                >
                  <strong>{opt.title}</strong>
                  <small>{opt.desc}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Bottom 5-Slot Nav Bar with Center Elevated Teal Circular PLAY FAB */}
      <nav className="vrc-lobby-bottom-nav" aria-label="VRChat Mobile Lobby Navigation">
        <button
          type="button"
          className={tab === "home" ? "vrc-lobby-nav-btn active" : "vrc-lobby-nav-btn"}
          onClick={() => setTab("home")}
        >
          <span className="vrc-lobby-nav-icon">🏠</span>
          <small>{t("世界")}</small>
        </button>
        <button
          type="button"
          className={tab === "social" ? "vrc-lobby-nav-btn active" : "vrc-lobby-nav-btn"}
          onClick={() => setTab("social")}
        >
          <span className="vrc-lobby-nav-icon">👥</span>
          <small>社交</small>
        </button>

        <div className="vrc-lobby-play-slot">
          <button
            type="button"
            className="vrc-lobby-play-fab"
            onClick={() => onPlayEnterWorld()}
            aria-label="PLAY 进入 3D 世界"
          >
            <span className="vrc-lobby-play-rocket">🚀</span>
            <small>PLAY</small>
          </button>
        </div>

        <button
          type="button"
          className={tab === "messages" ? "vrc-lobby-nav-btn active" : "vrc-lobby-nav-btn"}
          onClick={() => setTab("messages")}
        >
          <span className="vrc-lobby-nav-icon">💬</span>
          <small>消息{totalUnreadIm > 0 ? `(${totalUnreadIm})` : ""}</small>
        </button>
        <button
          type="button"
          className={tab === "profile" ? "vrc-lobby-nav-btn active" : "vrc-lobby-nav-btn"}
          onClick={() => setTab("profile")}
        >
          <span className="vrc-lobby-nav-icon">👤</span>
          <small>我的</small>
        </button>
      </nav>
    </div>
  );
}
