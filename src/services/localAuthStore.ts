import {
  loadTrustedSession,
  saveTrustedSession,
  type TrustedSessionUser,
} from "./platformSession";
import {
  PREFS_KEY_PREFIX,
  safeLocalStorageSetItem,
} from "./userPreferencesStore";

export interface RegisteredAccountRecord {
  userId: string;
  username: string;
  email: string;
  handle: string;
  displayName: string;
  role: "member" | "creator" | "admin" | "super_admin";
  passwordHash: string;
  passwordSalt?: string;
  createdAtIso: string;
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  user?: TrustedSessionUser;
}

export interface AccountBackupPayload {
  version: 1;
  exportedAtIso: string;
  accounts: RegisteredAccountRecord[];
  session: TrustedSessionUser | null;
  visibilityRaw?: string | null;
  customSimsRaw?: string | null;
  billingRatesRaw?: string | null;
  billingUsageRaw?: string | null;
  preferencesByKey: Record<string, string>;
}

export interface BackupImportResult {
  ok: boolean;
  importedAccounts: number;
  importedSettings: number;
  user?: TrustedSessionUser | null;
  error?: string;
}

const ACCOUNTS_STORAGE_KEY = "world_registered_accounts_v1";
const VISIBILITY_STORAGE_KEY = "world_creator_visibility_v1";
const CUSTOM_SIMS_KEY = "world_custom_sims_v1";
const BILLING_RATES_KEY = "world_billing_rates_v1";
const BILLING_USAGE_KEY = "world_scene_monthly_usage_v1";

function hashPassword(password: string, salt: string): string {
  const input = `${salt.trim().toLowerCase()}::${password}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
  }
  return `h_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

export function normalizeHandle(raw: string, fallbackEmail: string): string {
  const base = raw.trim() || fallbackEmail.split("@")[0] || "explorer";
  const cleaned = base.replace(/^@+/, "").replace(/[^a-zA-Z0-9_\u4e00-\u9fa5-]/g, "");
  return `@${cleaned || "explorer"}`;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function loadRegisteredAccounts(): RegisteredAccountRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RegisteredAccountRecord[]) : [];
  } catch {
    return [];
  }
}

function saveRegisteredAccounts(accounts: RegisteredAccountRecord[]): boolean {
  if (typeof window === "undefined") return false;
  return safeLocalStorageSetItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
}

export function isUsernameTaken(usernameInput: string): boolean {
  const target = usernameInput.trim().toLowerCase();
  if (!target) return false;
  const accounts = loadRegisteredAccounts();
  return accounts.some((a) => {
    const uname = (a.username || a.displayName || "").trim().toLowerCase();
    return uname === target;
  });
}

export function toTrustedSessionUser(account: RegisteredAccountRecord): TrustedSessionUser {
  const nickname = (account.username || account.displayName).trim();
  return {
    userId: account.userId,
    handle: account.handle,
    displayName: nickname,
    role: account.role,
    friendIds: ["seedsan_uuid", "alicia_uuid", "mary_uuid"],
    authenticatedAtIso: new Date().toISOString(),
  };
}

export function registerLocalAccount(params: {
  username?: string;
  email?: string;
  password: string;
  confirmPassword?: string;
  displayName?: string;
  handle?: string;
  role?: "member" | "creator" | "admin" | "super_admin";
}): AuthActionResult {
  const username = (params.username ?? params.displayName ?? "").trim();
  const email = (params.email ?? "").trim().toLowerCase();
  const password = params.password;

  if (username.length < 2) {
    return { ok: false, error: "用户名至少需要 2 个字符" };
  }
  if (email && !isValidEmail(email)) {
    return { ok: false, error: "请输入有效的邮箱地址" };
  }
  if (password.length < 6) {
    return { ok: false, error: "密码长度至少需要 6 位" };
  }
  if (params.confirmPassword !== undefined && password !== params.confirmPassword) {
    return { ok: false, error: "两次输入的密码不一致" };
  }

  const accounts = loadRegisteredAccounts();
  if (isUsernameTaken(username)) {
    return { ok: false, error: `用户名“${username}”已存在，请更换其他用户名` };
  }
  if (email && accounts.some((a) => a.email && a.email.toLowerCase() === email)) {
    return { ok: false, error: "该邮箱已注册，请直接登录" };
  }

  const salt = username.toLowerCase();
  const record: RegisteredAccountRecord = {
    userId: `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    username,
    email,
    handle: normalizeHandle(params.handle ?? username, email || username),
    displayName: username,
    role: params.role ?? "creator",
    passwordHash: hashPassword(password, salt),
    passwordSalt: salt,
    createdAtIso: new Date().toISOString(),
  };

  saveRegisteredAccounts([record, ...accounts]);
  const sessionUser = toTrustedSessionUser(record);
  saveTrustedSession(sessionUser);
  return { ok: true, user: sessionUser };
}

export function loginLocalAccount(identifierInput: string, password: string): AuthActionResult {
  const identifier = identifierInput.trim();
  const lower = identifier.toLowerCase();
  const lowerNoAt = lower.replace(/^@+/, "");

  if (!identifier) {
    return { ok: false, error: "请输入用户名或邮箱" };
  }
  if (!password) {
    return { ok: false, error: "请输入密码" };
  }

  const accounts = loadRegisteredAccounts();
  const found = accounts.find((a) => {
    const uname = (a.username || a.displayName || "").trim().toLowerCase();
    const handleNoAt = (a.handle || "").replace(/^@+/, "").toLowerCase();
    const em = (a.email || "").trim().toLowerCase();
    return uname === lower || handleNoAt === lowerNoAt || (em !== "" && em === lower);
  });

  if (!found) {
    return { ok: false, error: "未找到该用户名或邮箱对应的账号，请先注册" };
  }

  const salt = found.passwordSalt ?? found.email ?? (found.username || found.displayName).trim().toLowerCase();
  if (found.passwordHash !== hashPassword(password, salt)) {
    return { ok: false, error: "密码不正确，请重试" };
  }

  const sessionUser = toTrustedSessionUser(found);
  saveTrustedSession(sessionUser);
  return { ok: true, user: sessionUser };
}

export function logoutLocalAccount(): void {
  saveTrustedSession(null);
}

export function exportAccountAndWorldBackupJson(): string {
  const preferencesByKey: Record<string, string> = {};
  let visibilityRaw: string | null = null;
  let customSimsRaw: string | null = null;
  let billingRatesRaw: string | null = null;
  let billingUsageRaw: string | null = null;

  if (typeof window !== "undefined") {
    try {
      visibilityRaw = window.localStorage.getItem(VISIBILITY_STORAGE_KEY);
      customSimsRaw = window.localStorage.getItem(CUSTOM_SIMS_KEY);
      billingRatesRaw = window.localStorage.getItem(BILLING_RATES_KEY);
      billingUsageRaw = window.localStorage.getItem(BILLING_USAGE_KEY);
      const storage = window.localStorage;
      if (typeof storage.length === "number" && typeof storage.key === "function") {
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (k && k.startsWith(PREFS_KEY_PREFIX)) {
            const val = storage.getItem(k);
            if (val !== null) preferencesByKey[k] = val;
          }
        }
      } else {
        for (const k of Object.keys(storage)) {
          if (k.startsWith(PREFS_KEY_PREFIX)) {
            const val = storage.getItem(k);
            if (val !== null) preferencesByKey[k] = val;
          }
        }
      }
    } catch {
      // ignore read errors
    }
  }

  const payload: AccountBackupPayload = {
    version: 1,
    exportedAtIso: new Date().toISOString(),
    accounts: loadRegisteredAccounts(),
    session: loadTrustedSession(),
    visibilityRaw,
    customSimsRaw,
    billingRatesRaw,
    billingUsageRaw,
    preferencesByKey,
  };
  return JSON.stringify(payload, null, 2);
}

export function importAccountAndWorldBackupJson(rawJson: string): BackupImportResult {
  if (typeof window === "undefined") {
    return { ok: false, importedAccounts: 0, importedSettings: 0, error: "当前环境不支持本地恢复" };
  }
  try {
    const parsed = JSON.parse(rawJson) as Partial<AccountBackupPayload>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.accounts)) {
      return { ok: false, importedAccounts: 0, importedSettings: 0, error: "备份文件格式无效" };
    }

    const existing = loadRegisteredAccounts();
    const merged = [...existing];
    let importedAccounts = 0;

    for (const acc of parsed.accounts) {
      if (!acc || typeof acc.userId !== "string" || typeof acc.username !== "string") continue;
      const unameLower = acc.username.trim().toLowerCase();
      const dup = merged.some(
        (m) => m.userId === acc.userId || (m.username || "").trim().toLowerCase() === unameLower,
      );
      if (!dup) {
        merged.push(acc);
        importedAccounts += 1;
      }
    }
    saveRegisteredAccounts(merged);

    let importedSettings = 0;
    if (parsed.preferencesByKey && typeof parsed.preferencesByKey === "object") {
      for (const [key, val] of Object.entries(parsed.preferencesByKey)) {
        if (key.startsWith(PREFS_KEY_PREFIX) && typeof val === "string") {
          if (safeLocalStorageSetItem(key, val)) {
            importedSettings += 1;
          }
        }
      }
    }

    if (typeof parsed.visibilityRaw === "string") {
      safeLocalStorageSetItem(VISIBILITY_STORAGE_KEY, parsed.visibilityRaw);
    }
    if (typeof parsed.customSimsRaw === "string") {
      safeLocalStorageSetItem(CUSTOM_SIMS_KEY, parsed.customSimsRaw);
    }
    if (typeof parsed.billingRatesRaw === "string") {
      safeLocalStorageSetItem(BILLING_RATES_KEY, parsed.billingRatesRaw);
    }
    if (typeof parsed.billingUsageRaw === "string") {
      safeLocalStorageSetItem(BILLING_USAGE_KEY, parsed.billingUsageRaw);
    }

    let restoredUser = loadTrustedSession();
    if (parsed.session && typeof parsed.session.userId === "string") {
      saveTrustedSession(parsed.session);
      restoredUser = parsed.session;
    }

    return {
      ok: true,
      importedAccounts,
      importedSettings,
      user: restoredUser,
    };
  } catch {
    return { ok: false, importedAccounts: 0, importedSettings: 0, error: "无法解析备份 JSON 文件" };
  }
}

export function updateLocalAccountRole(
  userId: string,
  role: "member" | "creator" | "admin" | "super_admin",
): RegisteredAccountRecord[] {
  const accounts = loadRegisteredAccounts();
  const next = accounts.map((a) => (a.userId === userId ? { ...a, role } : a));
  saveRegisteredAccounts(next);
  const currentSession = loadTrustedSession();
  if (currentSession && currentSession.userId === userId) {
    saveTrustedSession({ ...currentSession, role });
  }
  return next;
}
