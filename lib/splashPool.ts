/** 观物序章第二幕：开屏图池（public 根目录；不含 splash5，留给等待页） */
export const SPLASH_POOL = [
  "/splash.webp",
  "/splash2.webp",
  "/splash3.webp",
  "/splash4.webp",
] as const;

export type SplashSrc = (typeof SPLASH_POOL)[number];

/** 兼容旧导出名：默认取池中第一张 */
export const SPLASH_SRC = SPLASH_POOL[0];

/** 等待签文页循环播放 */
export const WAIT_SPLASH_SRC = "/splash5.webp" as const;

const LAST_SPLASH_KEY = "zoushen:prologue-last-splash-v1";
export const SPLASH_CACHE_BUST = "v=10";

export function splashUrl(src: string): string {
  return `${src}?${SPLASH_CACHE_BUST}`;
}

/** 随机抽一张，尽量不与上次相同（sessionStorage） */
export function pickSplashSrc(): SplashSrc {
  const pool = [...SPLASH_POOL] as SplashSrc[];
  let last: string | null = null;
  if (typeof window !== "undefined") {
    try {
      last = window.sessionStorage.getItem(LAST_SPLASH_KEY);
    } catch {
      last = null;
    }
  }

  const candidates = last ? pool.filter((src) => src !== last) : pool;
  const bag = candidates.length > 0 ? candidates : pool;
  const picked = bag[Math.floor(Math.random() * bag.length)]!;

  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(LAST_SPLASH_KEY, picked);
    } catch {
      // ignore
    }
  }

  return picked;
}

/** 仅预加载即将用到的一张开屏图；等待页 splash5 延后，避免首屏抢带宽卡住 */
export function preloadSplashSrc(src: string) {
  if (typeof window === "undefined") return;
  const img = new Image();
  img.decoding = "async";
  img.src = splashUrl(src);
}

/** @deprecated 改用 preloadSplashSrc；保留空实现以免旧引用炸裂 */
export function preloadSplashPool() {
  // no-op：整池预载约 2MB，弱网/外网分享时易拖死首屏
}
