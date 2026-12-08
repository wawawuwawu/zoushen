import type { StatsEvent } from "@/lib/statsTypes";

const ANON_KEY = "zoushen:anon-id-v1";
const VISIT_SESSION_KEY = "zoushen:stats-visit-session";

function randomId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** 本地匿名 ID，仅用于去重，不含个人信息 */
export function getOrCreateAnonId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(ANON_KEY);
    if (existing && existing.length >= 8) return existing;
    const id = randomId();
    window.localStorage.setItem(ANON_KEY, id);
    return id;
  } catch {
    return randomId();
  }
}

/**
 * 静默上报。失败完全忽略，绝不打断主流程。
 */
export function trackSilent(event: StatsEvent) {
  try {
    if (typeof window === "undefined") return;
    const anonId = getOrCreateAnonId();
    if (!anonId) return;

    void fetch("/api/stats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, anonId }),
      keepalive: true,
      cache: "no-store",
    }).catch(() => {
      // swallow
    });
  } catch {
    // swallow
  }
}

/** 每个浏览器会话只记一次访问 */
export function trackVisitOncePerSession() {
  try {
    if (typeof window === "undefined") return;
    if (window.sessionStorage.getItem(VISIT_SESSION_KEY) === "1") return;
    window.sessionStorage.setItem(VISIT_SESSION_KEY, "1");
    trackSilent("visit");
  } catch {
    trackSilent("visit");
  }
}
