const STORAGE_KEY = "zoushen:spirit-clip-last-index";

/**
 * 主美实景涂鸦短片列表（放在 public/animations/）。
 * 用户后续往目录里加 spirit-N.mp4 时，同步扩充此数组即可。
 */
export const SPIRIT_CLIPS = [
  "/animations/spirit-1.mp4",
  "/animations/spirit-2.mp4",
  "/animations/spirit-3.mp4",
] as const;

function readLastIndex(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw == null) return null;
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function writeLastIndex(index: number) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, String(index));
  } catch {
    // ignore quota / private mode
  }
}

/**
 * 排除上一次播放的索引后再随机选取，保证开场/等待每次尽量不重复。
 */
export function pickSpiritClip(): { src: string; index: number } {
  const clips = [...SPIRIT_CLIPS];
  if (clips.length === 0) {
    return { src: "", index: -1 };
  }

  const last = readLastIndex();
  const pool = clips
    .map((src, index) => ({ src, index }))
    .filter((item) => item.index !== last);
  const choices =
    pool.length > 0 ? pool : clips.map((src, index) => ({ src, index }));
  const picked = choices[Math.floor(Math.random() * choices.length)]!;
  writeLastIndex(picked.index);
  return picked;
}
