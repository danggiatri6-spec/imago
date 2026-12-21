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
    subtitle: "Social hangout · Meet new friends and voice chat together",
    accent: "#c4b5fd",
    gradient: "linear-gradient(125deg, #1d3557 0%, #3b2d6f 52%, #1e293b 100%)",
    tier: "town",
    openPanel: "chat",
  },
  {
    id: "discover",
    title: "Discover",
    subtitle: "Explore worlds · Wander coastal towns and featured creator landmarks",
    accent: "#67e8f9",
    gradient: "linear-gradient(125deg, #0f2a3f 0%, #164e63 54%, #1e1b4b 100%)",
    tier: "private-land",
  },
  {
    id: "adventure",
    title: "Adventure",
    subtitle: "Adventure & building · Sculpt terrain, decorate from above, and discover hidden spots",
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
    title: "Seaside Lighthouse Town",
    tag: "Town · Popular hangout",
    tier: "town",
    gradient: "linear-gradient(135deg, #334155 0%, #0f766e 100%)",
  },
  {
    id: "spot-island",
    title: "Haven Oceanview Island",
    tag: "Land · Private estate",
    tier: "private-land",
    gradient: "linear-gradient(135deg, #78350f 0%, #b45309 60%, #1e293b 100%)",
  },
  {
    id: "spot-room",
    title: "My Creator Lounge",
    tag: "Room · Customize freely",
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
      prev.map((thread) =>
        thread.id === activeImThread.id
          ? {
              ...thread,
              lastTime: t("Just now"),
              unreadCount: 0,
              messages: [
                ...thread.messages,
                {
                  id: `im-${Date.now().toString(36)}`,
                  sender: t("Me"),
                  isSelf: true,
                  text: clean,
                  time: t("Just now"),
                  attachmentType: "text",
                },
              ],
            }
          : thread,
      ),
    );
    setImDraft("");
  };

  if (!visible) return null;

  return (
    <div className="vrc-lobby-root" role="region" aria-label={t("Mobile 2D Lobby")}>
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
          {t("Enter 3D")}
        </button>
      </header>

      {/* Scrollable Main Content */}
      <main className="vrc-lobby-scroll">
        {tab === "home" && (
          <>
            <div className="vrc-lobby-welcome">
              <h2>InRealm</h2>
              <p>{t("Current world:")} {placeTitle} · {t("3 friends online · Voice connected")}</p>
            </div>

            <div className="vrc-lobby-card-list" style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, opacity: 0.85 }}>
                <strong>{t("Recent Messages (IM)")}</strong>
                <button type="button" className="vrc-lobby-login-pill" style={{ padding: "3px 10px", fontSize: 11 }} onClick={() => setTab("messages")}>
                  {t("All messages")} {totalUnreadIm > 0 ? `(${totalUnreadIm})` : ""}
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
                    <strong style={{ color: banner.accent }}>{t(banner.title)}</strong>
                    <span>{t(banner.subtitle)}</span>
                  </div>
                </button>
              ))}
            </div>

            <section className="vrc-lobby-spotlight">
              <h3>{t("Featured Worlds")}</h3>
              <div className="vrc-lobby-spotlight-row">
                {SPOTLIGHT_WORLDS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className="vrc-lobby-spot-card"
                    style={{ background: w.gradient }}
                    onClick={() => onPlayEnterWorld(w.tier)}
                  >
                    <span className="vrc-lobby-spot-tag">{t(w.tag)}</span>
                    <strong>{t(w.title)}</strong>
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
                    <span className="vrc-lobby-spot-tag">{t("★ Favorite Landmark")}</span>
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
              <h2>{t("Social & Friends")}</h2>
              <p>{t("See who's online with you, or switch to low-power text chat")}</p>
            </div>
            <div className="vrc-lobby-card-list">
              <button
                type="button"
                className="vrc-lobby-list-card"
                onClick={() => onPlayEnterWorld("town", "chat")}
              >
                <strong>{t("💬 Join live chat in Seaside Town")}</strong>
                <small>{t("Voice chat, stickers, and press-and-hold expressions")}</small>
              </button>
              <button
                type="button"
                className="vrc-lobby-list-card"
                onClick={() => onPlayEnterWorld(undefined, "space")}
              >
                <strong>{t("🛡️ Room Members & Safety Shield")}</strong>
                <small>{t("Manage mute, blocks, visitor appearance, and safety level")}</small>
              </button>
              {onEnterPureChat && (
                <button
                  type="button"
                  className="vrc-lobby-list-card"
                  onClick={onEnterPureChat}
                >
                  <strong>{t("🔋 Low-power text chat (without 3D)")}</strong>
                  <small>{t("No GPU usage; stay connected with text and voice")}</small>
                </button>
              )}
            </div>
          </div>
        )}

        {tab === "messages" && (
          <div className="vrc-lobby-section-pad">
            <div className="vrc-lobby-welcome">
              <h2>{t("Messages (Private IM)")}</h2>
              <p>{t("Separate from world chat · Offline messaging, group chats, and history")}</p>
            </div>
            {activeImThread ? (
              <div className="vrc-lobby-card-list">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <button type="button" className="vrc-lobby-login-pill" style={{ padding: "4px 10px", fontSize: 11 }} onClick={() => setActiveImId(null)}>
                    {t("← Back to conversations")}
                  </button>
                  <strong>{activeImThread.title} {activeImThread.isGroup ? "(Group)" : "(Online)"}</strong>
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
                    placeholder={`${t("Message")} ${activeImThread.title}...`}
                    className="vrc-lobby-search-input"
                  />
                  <button type="button" className="vrc-lobby-login-pill" onClick={handleSendLobbyIm}>
                    {t("Send")}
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
                    placeholder="Search friends, groups, or worlds..."
                    className="vrc-lobby-search-input"
                  />
                  <button type="button" className="vrc-lobby-login-pill" onClick={() => onPlayEnterWorld(undefined, "search")}>
                    {t("Search worlds")}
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
              <h2>{t("Profile & Appearance Style")}</h2>
              <p>{t("Switch between realistic, semi-realistic, and comic avatar styles")}</p>
            </div>
            <div className="vrc-lobby-card-list">
              {(
                [
                  { id: "realistic", title: "📷 Realistic Skin (PBR)", desc: "Preserves realistic material highlights and environmental reflections" },
                  { id: "semi-realistic", title: "✨ Semi-Realistic", desc: "Soft subsurface scattering and a refined warm skin appearance" },
                  { id: "comic", title: "🗯️ Comic Toon", desc: "Three-step cel shading with comic ink outlines" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={avatarStyle === opt.id ? "vrc-lobby-list-card active" : "vrc-lobby-list-card"}
                  onClick={() => onChangeAvatarStyle(opt.id)}
                >
                  <strong>{t(opt.title)}</strong>
                  <small>{t(opt.desc)}</small>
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
          <small>{t("World")}</small>
        </button>
        <button
          type="button"
          className={tab === "social" ? "vrc-lobby-nav-btn active" : "vrc-lobby-nav-btn"}
          onClick={() => setTab("social")}
        >
          <span className="vrc-lobby-nav-icon">👥</span>
          <small>{t("Social")}</small>
        </button>

        <div className="vrc-lobby-play-slot">
          <button
            type="button"
            className="vrc-lobby-play-fab"
            onClick={() => onPlayEnterWorld()}
            aria-label="PLAY · Enter 3D World"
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
          <small>{t("Messages")}{totalUnreadIm > 0 ? `(${totalUnreadIm})` : ""}</small>
        </button>
        <button
          type="button"
          className={tab === "profile" ? "vrc-lobby-nav-btn active" : "vrc-lobby-nav-btn"}
          onClick={() => setTab("profile")}
        >
          <span className="vrc-lobby-nav-icon">👤</span>
          <small>{t("Me")}</small>
        </button>
      </nav>
    </div>
  );
}
