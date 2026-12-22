import {
  type AppLanguage,
  getCurrentAppLanguage,
  saveAppLanguage,
  setCurrentAppLanguage,
} from "../../i18n";
import { useCallback, useEffect, useState } from "react";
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
  subtitleEn: string;
  accent: string;
  gradient: string;
  tier: SpaceTierId;
  openPanel?: "chat" | "search" | "favorites" | "space";
}> = [
  {
    id: "hangout",
    title: "Hangout",
    subtitle: "社交聚会 · 认识新朋友并同场语音连麦",
    subtitleEn: "Social Hangout · Meet new friends with live voice chat",
    accent: "#c4b5fd",
    gradient: "linear-gradient(125deg, #1d3557 0%, #3b2d6f 52%, #1e293b 100%)",
    tier: "town",
    openPanel: "chat",
  },
  {
    id: "discover",
    title: "Discover",
    subtitle: "探索世界 · 漫游海滨城镇与精选创作者地标",
    subtitleEn: "Explore Worlds · Roam coastal towns and creator landmarks",
    accent: "#67e8f9",
    gradient: "linear-gradient(125deg, #0f2a3f 0%, #164e63 54%, #1e1b4b 100%)",
    tier: "private-land",
  },
  {
    id: "adventure",
    title: "Adventure",
    subtitle: "冒险与建造 · 地形雕刻、顶视装修与秘密打卡",
    subtitleEn: "Build & Explore · Terrain sculpting, top-down decor, and hangouts",
    accent: "#fde047",
    gradient: "linear-gradient(125deg, #0c3b2e 0%, #155e75 55%, #1f2937 100%)",
    tier: "room",
  },
];

const SPOTLIGHT_WORLDS: Array<{
  id: string;
  title: string;
  titleEn: string;
  tag: string;
  tagEn: string;
  tier: SpaceTierId;
  gradient: string;
}> = [
  {
    id: "spot-town",
    title: "海滨灯塔镇",
    titleEn: "Harbor Lighthouse Town",
    tag: "Town · 热门聚会",
    tagEn: "Town · Popular Hangout",
    tier: "town",
    gradient: "linear-gradient(135deg, #334155 0%, #0f766e 100%)",
  },
  {
    id: "spot-island",
    title: "Haven 观海岛",
    titleEn: "Haven Seaview Island",
    tag: "Land · 私人领地",
    tagEn: "Land · Private Parcel",
    tier: "private-land",
    gradient: "linear-gradient(135deg, #78350f 0%, #b45309 60%, #1e293b 100%)",
  },
  {
    id: "spot-room",
    title: "我的创作者客厅",
    titleEn: "My Creator Loft",
    tag: "Room · 自由装修",
    tagEn: "Room · Free Decor",
    tier: "room",
    gradient: "linear-gradient(135deg, #312e81 0%, #4c1d95 100%)",
  },
];

/**
 * VRChat-Mobile 2D Portrait Companion / Lobby Landing UI:
 * - Top Brand Speech-Bubble Logo + Language Toggle + Teal Status/Login Pill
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
  const [language, setLanguage] = useState<AppLanguage>(() => getCurrentAppLanguage());
  const isEn = language === "en";
  const L = useCallback((zh: string, en: string) => (isEn ? en : zh), [isEn]);

  useEffect(() => {
    const syncLang = () => setLanguage(getCurrentAppLanguage());
    window.addEventListener("imago-language-change", syncLang);
    return () => window.removeEventListener("imago-language-change", syncLang);
  }, []);

  const handleSetLanguage = useCallback((next: AppLanguage) => {
    saveAppLanguage(next);
    setCurrentAppLanguage(next);
    setLanguage(next);
  }, []);

  const [tab, setTab] = useState<MobileLobbyTabId>("home");
  const [searchText, setSearchText] = useState("");
  const [imThreads, setImThreads] = useState<ImThread[]>(INITIAL_IM_THREADS);
  const [activeImId, setActiveImId] = useState<string | null>(null);
  const [imDraft, setImDraft] = useState("");
  const totalUnreadIm = getTotalUnreadImCount(imThreads);
  const activeImThread = imThreads.find((item) => item.id === activeImId) ?? null;

  const handleSendLobbyIm = () => {
    const clean = imDraft.trim();
    if (!clean || !activeImThread) return;
    setImThreads((prev) =>
      prev.map((item) =>
        item.id === activeImThread.id
          ? {
              ...item,
              lastTime: L("刚刚", "Just now"),
              unreadCount: 0,
              messages: [
                ...item.messages,
                {
                  id: `im-${Date.now().toString(36)}`,
                  sender: L("我", "Me"),
                  isSelf: true,
                  text: clean,
                  time: L("刚刚", "Just now"),
                  attachmentType: "text",
                },
              ],
            }
          : item,
      ),
    );
    setImDraft("");
  };

  if (!visible) return null;

  return (
    <div className="vrc-lobby-root" role="region" aria-label={L("2D 移动端大厅", "Mobile 2D Lobby")}>
      {/* Top Bar: Speech-Bubble Logo + Language Switcher + Teal Enter 3D Pill */}
      <header className="vrc-lobby-header">
        <div className="vrc-lobby-logo" aria-label="InRealm">
          <span>InRealm</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            className="vrc-lobby-login-pill"
            style={{ background: "rgba(30, 41, 59, 0.9)", color: "#e2e8f0", border: "1px solid rgba(148,163,184,0.35)" }}
            onClick={() => handleSetLanguage(isEn ? "zh-CN" : "en")}
            aria-label={L("切换界面语言", "Switch interface language")}
          >
            {isEn ? "🌐 中文" : "🌐 EN"}
          </button>
          <button
            type="button"
            className="vrc-lobby-login-pill"
            onClick={() => onPlayEnterWorld()}
          >
            {L("进入 3D", "Enter 3D")}
          </button>
        </div>
      </header>

      {/* Scrollable Main Content */}
      <main className="vrc-lobby-scroll">
        {tab === "home" && (
          <>
            <div className="vrc-lobby-welcome">
              <h2>InRealm</h2>
              <p>
                {L(
                  `当前世界：${placeTitle} · 3 位好友在线 · 语音已连接`,
                  `Current World: ${placeTitle} · 3 Friends Online · Voice Ready`,
                )}
              </p>
            </div>

            <div className="vrc-lobby-card-list" style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, opacity: 0.85 }}>
                <strong>{L("最近消息 (IM)", "Recent Messages (IM)")}</strong>
                <button type="button" className="vrc-lobby-login-pill" style={{ padding: "3px 10px", fontSize: 11 }} onClick={() => setTab("messages")}>
                  {L("全部消息", "All Messages")} {totalUnreadIm > 0 ? `(${totalUnreadIm})` : ""}
                </button>
              </div>
              {imThreads.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="vrc-lobby-list-card"
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}
                  onClick={() => {
                    setImThreads((prev) => prev.map((x) => (x.id === item.id ? { ...x, unreadCount: 0 } : x)));
                    setActiveImId(item.id);
                    setTab("messages");
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, textAlign: "left" }}>
                    <span style={{ width: 28, height: 28, borderRadius: "50%", background: "#0ea5e9", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 13 }}>
                      {item.avatarInitial}
                    </span>
                    <div>
                      <strong>{item.title}</strong>
                      <small style={{ display: "block" }}>{item.messages[item.messages.length - 1]?.text}</small>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", fontSize: 11 }}>
                    <span style={{ opacity: 0.7 }}>{item.lastTime}</span>
                    {item.unreadCount > 0 && (
                      <div style={{ background: "#ef4444", color: "#fff", borderRadius: 999, padding: "1px 6px", fontSize: 10, marginTop: 2 }}>
                        {item.unreadCount}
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
                    <span>{isEn ? banner.subtitleEn : banner.subtitle}</span>
                  </div>
                </button>
              ))}
            </div>

            <section className="vrc-lobby-spotlight">
              <h3>{L("精选世界 · 移动端", "Spotlight - Mobile")}</h3>
              <div className="vrc-lobby-spotlight-row">
                {SPOTLIGHT_WORLDS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className="vrc-lobby-spot-card"
                    style={{ background: w.gradient }}
                    onClick={() => onPlayEnterWorld(w.tier)}
                  >
                    <span className="vrc-lobby-spot-tag">{isEn ? w.tagEn : w.tag}</span>
                    <strong>{isEn ? w.titleEn : w.title}</strong>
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
                    <span className="vrc-lobby-spot-tag">{L("★ 收藏地标", "★ Saved Landmark")}</span>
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
              <h2>{L("Social 社交与好友", "Social & Friends")}</h2>
              <p>{L("查看同场在线好友，或直接开启省电纯聊天模式", "See online friends nearby or switch to low-power chat mode")}</p>
            </div>
            <div className="vrc-lobby-card-list">
              <button
                type="button"
                className="vrc-lobby-list-card"
                onClick={() => onPlayEnterWorld("town", "chat")}
              >
                <strong>{L("💬 进入海滨城镇同场聊天", "💬 Join Harbor Town Chat")}</strong>
                <small>{L("支持语音连麦、表情包与按住做表情", "Supports voice chat, stickers, and hold-to-emote")}</small>
              </button>
              <button
                type="button"
                className="vrc-lobby-list-card"
                onClick={() => onPlayEnterWorld(undefined, "space")}
              >
                <strong>{L("🛡️ 房间人群与安全盾设置", "🛡️ Nearby People & Safety Shield")}</strong>
                <small>{L("管理静音、屏蔽、陌生人着装与安全等级", "Manage mute, block, avatar visibility, and safety levels")}</small>
              </button>
              {onEnterPureChat && (
                <button
                  type="button"
                  className="vrc-lobby-list-card"
                  onClick={onEnterPureChat}
                >
                  <strong>{L("🔋 省电纯聊天模式（不启动 3D）", "🔋 Low-Power Chat Mode (No 3D)")}</strong>
                  <small>{L("零 GPU 占用，随时文字与语音沟通", "Zero GPU usage for lightweight text & voice chat")}</small>
                </button>
              )}
            </div>
          </div>
        )}

        {tab === "messages" && (
          <div className="vrc-lobby-section-pad">
            <div className="vrc-lobby-welcome">
              <h2>{L("消息中心 (私人 IM)", "Messages (Private IM)")}</h2>
              <p>{L("独立于世界 Chatbox · 支持离线收发、群聊与历史保存", "Separate from local chat · Supports offline delivery, groups & history")}</p>
            </div>
            {activeImThread ? (
              <div className="vrc-lobby-card-list">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <button type="button" className="vrc-lobby-login-pill" style={{ padding: "4px 10px", fontSize: 11 }} onClick={() => setActiveImId(null)}>
                    {L("← 返回会话列表", "← Back to Threads")}
                  </button>
                  <strong>
                    {activeImThread.title}{" "}
                    {activeImThread.isGroup ? L("(群聊)", "(Group)") : L("(在线)", "(Online)")}
                  </strong>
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
                    placeholder={L(`发消息给 ${activeImThread.title}（支持离线送达）...`, `Message ${activeImThread.title} (offline delivery supported)...`)}
                    className="vrc-lobby-search-input"
                  />
                  <button type="button" className="vrc-lobby-login-pill" onClick={handleSendLobbyIm}>
                    {L("发送", "Send")}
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
                    placeholder={L("搜索好友、群聊或世界...", "Search friends, groups, or worlds...")}
                    className="vrc-lobby-search-input"
                  />
                  <button type="button" className="vrc-lobby-login-pill" onClick={() => onPlayEnterWorld(undefined, "search")}>
                    {L("搜世界", "Worlds")}
                  </button>
                </div>
                <div className="vrc-lobby-card-list">
                  {imThreads
                    .filter((item) => !searchText.trim() || item.title.toLowerCase().includes(searchText.trim().toLowerCase()))
                    .map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="vrc-lobby-list-card"
                        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}
                        onClick={() => {
                          setImThreads((prev) => prev.map((x) => (x.id === item.id ? { ...x, unreadCount: 0 } : x)));
                          setActiveImId(item.id);
                        }}
                      >
                        <div style={{ textAlign: "left" }}>
                          <strong>{item.isGroup ? "🏛️ " : "💬 "}{item.title}</strong>
                          <small style={{ display: "block" }}>{item.messages[item.messages.length - 1]?.text}</small>
                        </div>
                        <span style={{ fontSize: 11, opacity: 0.75 }}>{item.lastTime}</span>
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
              <h2>{L("Profile 个人档案与画风", "Profile & Avatar Style")}</h2>
              <p>{L("实时切换写实皮肤 → 半写实 / 漫画风格 Avatar", "Switch between Realistic, Semi-Realistic, and Comic avatar styles")}</p>
            </div>
            <div className="vrc-lobby-card-list" style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className={!isEn ? "vrc-lobby-list-card active" : "vrc-lobby-list-card"}
                  style={{ flex: 1, textAlign: "center" }}
                  onClick={() => handleSetLanguage("zh-CN")}
                >
                  <strong>简体中文</strong>
                </button>
                <button
                  type="button"
                  className={isEn ? "vrc-lobby-list-card active" : "vrc-lobby-list-card"}
                  style={{ flex: 1, textAlign: "center" }}
                  onClick={() => handleSetLanguage("en")}
                >
                  <strong>English</strong>
                </button>
              </div>
            </div>
            <div className="vrc-lobby-card-list">
              {(
                [
                  {
                    id: "realistic",
                    title: L("📷 写实皮肤（Realistic PBR）", "📷 Realistic PBR"),
                    desc: L("保留真实材质高光与环境光反射", "Natural material highlights and environment reflections"),
                  },
                  {
                    id: "semi-realistic",
                    title: L("✨ 半写实（Semi-Realistic）", "✨ Semi-Realistic"),
                    desc: L("柔和次表面散射与细腻暖肤质感", "Soft subsurface scattering and smooth warm skin tones"),
                  },
                  {
                    id: "comic",
                    title: L("🗯️ 漫画卡通（Comic Toon）", "🗯️ Comic Toon"),
                    desc: L("三阶赛璐珞明暗 + 漫画墨线描边", "3-step cel shading with crisp ink outlines"),
                  },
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
      <nav className="vrc-lobby-bottom-nav" aria-label={L("移动端大厅导航", "Mobile Lobby Navigation")}>
        <button
          type="button"
          className={tab === "home" ? "vrc-lobby-nav-btn active" : "vrc-lobby-nav-btn"}
          onClick={() => setTab("home")}
        >
          <span className="vrc-lobby-nav-icon">🏠</span>
          <small>{L("世界", "Worlds")}</small>
        </button>
        <button
          type="button"
          className={tab === "social" ? "vrc-lobby-nav-btn active" : "vrc-lobby-nav-btn"}
          onClick={() => setTab("social")}
        >
          <span className="vrc-lobby-nav-icon">👥</span>
          <small>{L("社交", "Social")}</small>
        </button>

        <div className="vrc-lobby-play-slot">
          <button
            type="button"
            className="vrc-lobby-play-fab"
            onClick={() => onPlayEnterWorld()}
            aria-label={L("PLAY 进入 3D 世界", "PLAY Enter 3D World")}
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
          <small>{L("消息", "Chat")}{totalUnreadIm > 0 ? `(${totalUnreadIm})` : ""}</small>
        </button>
        <button
          type="button"
          className={tab === "profile" ? "vrc-lobby-nav-btn active" : "vrc-lobby-nav-btn"}
          onClick={() => setTab("profile")}
        >
          <span className="vrc-lobby-nav-icon">👤</span>
          <small>{L("我的", "Profile")}</small>
        </button>
      </nav>
    </div>
  );
}
