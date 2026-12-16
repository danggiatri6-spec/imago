export type AppLanguage = "en" | "zh-CN";

const LANGUAGE_STORAGE_KEY = "imago_ui_language_v1";

const translations: Record<string, string> = {
  "Discover": "探索世界",
  "Creators": "创作者",
  "About": "关于",
  "✨ 创造": "✨ 创造",
  "退出登录": "退出登录",
  "登录": "登录",
  "注册": "注册",
  "THE UNIVERSE": "世界万象",
  "Places to explore": "探索世界",
  "Live world catalogue": "在线世界目录",
  "Connecting to WORLD API…": "正在连接世界服务…",
  "API unavailable": "服务暂不可用",
  "Local preview catalogue": "本地预览目录",
  "Search spaces": "搜索空间",
  "Search by name, tag, or description": "按名称、标签或描述搜索",
  "All": "全部",
  "Showcase": "展示空间",
  "Discovery": "探索体验",
  "Island": "岛屿",
  "Community": "社区",
  "Retry": "重试",
  "world": "个世界",
  "worlds": "个世界",
  "shown": "个结果",
  "📸 实景截图": "📸 实景截图",
  "📸 3D 预览": "📸 3D 预览",
  "No public worlds match this search yet.": "暂时没有符合条件的公开世界。",
  "Loading more worlds…": "正在加载更多世界…",
  "Load more worlds": "加载更多世界",
  "Reset preview": "重置预览",
  "Close detail ×": "关闭详情 ×",
  "No description provided.": "暂无描述。",
  "Compact preview": "收起预览",
  "Expand preview": "展开预览",
  "Status": "状态",
  "Visibility": "可见性",
  "Creator": "创作者",
  "Creator profile unavailable": "创作者资料不可用",
  "Selected Object": "已选对象",
  "Loading world details…": "正在加载世界详情…",
  "Could not retrieve additional world details. Showing catalogue metadata.": "无法获取更多世界详情，当前显示目录信息。",
  "World details loaded from WORLD API.": "已从世界服务加载详情。",
  "This is a local preview scene. Configure VITE_API_BASE_URL to connect live worlds.": "这是本地预览场景。配置 VITE_API_BASE_URL 后即可连接在线世界。",
  "THE PEOPLE BEHIND THE WORLDS": "创造世界的人",
  "Meet the creators": "认识创作者",
  "Live creator directory": "在线创作者目录",
  "Featured studio partners": "精选创作工作室",
  "MAKE SOMETHING THAT LASTS": "创造值得珍藏的体验",
  "Your world starts here.": "你的世界，从这里开始。",
  "Publish 3D scenes, upload GLB assets via signed URLs, and manage your catalog in the WORLD platform backend.": "发布 3D 场景，通过安全链接上传 GLB 资产，并在平台后台管理你的世界。",
  "✨ 进入创造模式": "✨ 进入创造模式",
  "Browse Live Worlds": "浏览在线世界",
  "Built for imagination.": "为想象力而生。",
  "Close creator profile": "关闭创作者资料",
  "Spatial creator building interactive Web3D worlds.": "专注交互式 Web3D 世界的空间创作者。",
  "Refreshing creator profile…": "正在刷新创作者资料…",
  "PUBLIC WORLDS": "公开世界",
  "No public worlds loaded for this creator yet.": "这位创作者暂时没有公开世界。",
  "Open →": "打开 →",
  "账号登录与注册": "账号登录与注册",
  "登录 WORLD": "登录 WORLD",
  "注册 WORLD 账号": "注册 WORLD 账号",
  "注册新账号": "注册新账号",
  "用户名（即昵称，至少 2 个字，例如 Anna）": "用户名（至少 2 个字符，例如 Anna）",
  "用户名": "用户名",
  "邮箱": "邮箱",
  "用户名或邮箱": "用户名或邮箱",
  "密码（至少 12 位）": "密码（至少 12 位）",
  "密码": "密码",
  "确认密码": "确认密码",
  "✨ 创作者身份": "✨ 创作者身份",
  "🧭 普通探索者": "🧭 普通探索者",
  "立即登录": "立即登录",
  "注册并登录": "注册并登录",
  "取消": "取消",
  "提示：每次从不同路径或新窗口打开独立 HTML 时，浏览器会隔离本地存储；可随时导出/恢复备份以保留账号与世界设置。": "提示：从不同路径或新窗口打开独立 HTML 时，浏览器会隔离本地存储；可随时导出或恢复备份，保留账号与世界设置。",
  "📤 导出账号备份": "📤 导出账号备份",
  "📥 恢复账号备份": "📥 恢复账号备份",
  "用户管理": "用户管理",
  "刷新": "刷新",
  "正在加载用户…": "正在加载用户…",
  "用户": "用户",
  "角色": "角色",
  "试用 / 付费到期": "试用 / 付费到期",
  "操作": "操作",
  "设为 Player": "设为探索者",
  "设为 Creator": "设为创作者",
  "冻结": "冻结",
  "解冻": "解冻",
  "撤销会话": "撤销会话",
  "暂时没有用户。": "暂时没有用户。",
  "管理员": "管理员",
  "创作者": "创作者",
  "探索者": "探索者",
  "返回世界大厅": "返回世界大厅",
  "正在加载 3D 引擎…": "正在加载 3D 引擎…",
  "正在加载 3D 预览…": "正在加载 3D 预览…",
};

export function loadAppLanguage(): AppLanguage {
  if (typeof window === "undefined") return "en";
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === "zh-CN" ? "zh-CN" : "en";
  } catch {
    return "en";
  }
}

export function saveAppLanguage(language: AppLanguage): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Language selection still applies for the current session if storage is unavailable.
  }
}

export function translate(language: AppLanguage, value: string): string {
  return language === "zh-CN" ? (translations[value] ?? value) : value;
}
