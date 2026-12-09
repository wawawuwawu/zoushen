import { SIGN_CHAR_POOL } from "@/lib/signCharArcana";

/** 22 字库：避开最近约 1/3，减少连抽重复 */
const RECENT_LIMIT = 7;
export const SIGN_CHAR_RECENT_STORAGE_KEY = "zoushen:sign-char-recent-v2";

const POOL = [...SIGN_CHAR_POOL];

function cryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 0) return 0;
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0]! % maxExclusive;
    }
  } catch {
    // fall through
  }
  return Math.floor(Math.random() * maxExclusive);
}

/** 打乱副本，避免提示词里字库永远同序造成模型锚在前几字 */
export function shuffledSignCharPool(): string[] {
  const list = [...POOL];
  for (let i = list.length - 1; i > 0; i--) {
    const j = cryptoRandomInt(i + 1);
    const tmp = list[i]!;
    list[i] = list[j]!;
    list[j] = tmp;
  }
  return list;
}

export function parseRecentSignChars(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter((item) => item.length === 1);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      return parseRecentSignChars(JSON.parse(raw));
    } catch {
      return Array.from(raw.replace(/\s+/g, "")).filter((ch) => ch.length === 1);
    }
  }
  return [];
}

/**
 * 从 22 字库均匀抽取；尽量避开 recent（最近若干次）。
 * 若 recent 几乎盖满字库，则只避开最近 3 次，仍保证有字可选。
 */
export function pickSignCharUniform(recent: string[] = []): string {
  const poolSet = new Set<string>(POOL);
  const recentClean = recent
    .map((ch) => ch.trim())
    .filter((ch) => ch.length === 1 && poolSet.has(ch))
    .slice(-RECENT_LIMIT);

  const avoid = new Set(recentClean);
  let candidates = POOL.filter((ch) => !avoid.has(ch));

  if (candidates.length === 0) {
    const softAvoid = new Set(recentClean.slice(-3));
    candidates = POOL.filter((ch) => !softAvoid.has(ch));
  }
  if (candidates.length === 0) {
    candidates = [...POOL];
  }

  const picked = candidates[cryptoRandomInt(candidates.length)]!;
  return picked;
}

export function pushRecentSignChar(recent: string[], next: string): string[] {
  const ch = next.trim();
  if (ch.length !== 1) return recent.slice(-RECENT_LIMIT);
  const merged = [...recent.filter((item) => item !== ch), ch];
  return merged.slice(-RECENT_LIMIT);
}

/** 浏览器：读最近签眼 */
export function readRecentSignChars(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SIGN_CHAR_RECENT_STORAGE_KEY);
    return parseRecentSignChars(raw ? JSON.parse(raw) : []);
  } catch {
    return [];
  }
}

/** 浏览器：写入最近签眼 */
export function rememberSignChar(ch: string) {
  if (typeof window === "undefined") return;
  try {
    const next = pushRecentSignChar(readRecentSignChars(), ch);
    window.localStorage.setItem(
      SIGN_CHAR_RECENT_STORAGE_KEY,
      JSON.stringify(next),
    );
  } catch {
    // ignore quota / private mode
  }
}

export { RECENT_LIMIT, POOL as SIGN_CHAR_POOL_LIST };
