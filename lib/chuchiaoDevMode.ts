const STORAGE_KEY = "chuchiao_dev_mode";

/**
 * 前端「出窍·识神」入口总开关。
 * false：隐藏 ModeSwitch / 旧签顶栏入口等 UI，不删除组件与接口，便于随时恢复。
 * 恢复时改回 true 即可。
 */
export const CHUCHIAO_UI_ENABLED = false;

/** 本机 / 局域网预览判定（历史兼容；现默认全量开放识神） */
export function isLocalChuchiaoHost(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    /^192\.168\.\d+\.\d+$/.test(host) ||
    /^10\.\d+\.\d+\.\d+$/.test(host)
  );
}

export function readChuchiaoDevMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function writeChuchiaoDevMode(enabled: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (enabled) {
      window.localStorage.setItem(STORAGE_KEY, "true");
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // private mode / quota
  }
}

/**
 * 解析 URL 暗号：?chuchiao=1 / ?dev=1 开启；?chuchiao=0 关闭。
 * 有暗号时写入 localStorage，并用 replaceState 清掉参数以免分享链接泄露。
 */
export function applyChuchiaoUrlUnlock(): boolean | null {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(window.location.href);
    const chuchiao = url.searchParams.get("chuchiao");
    const dev = url.searchParams.get("dev");
    let next: boolean | null = null;

    if (chuchiao === "1" || dev === "1") next = true;
    else if (chuchiao === "0") next = false;

    if (next === null) return null;

    writeChuchiaoDevMode(next);
    url.searchParams.delete("chuchiao");
    url.searchParams.delete("dev");
    const cleaned = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, "", cleaned);
    return next;
  } catch {
    return null;
  }
}
