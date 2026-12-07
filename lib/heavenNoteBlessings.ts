/** 老天奶的小祝福 · 本地兜底池（模型未返回时按日期稳定抽取） */
export const HEAVEN_NOTE_BLESSING_POOL = [
  "先把肩膀放下来再说。",
  "今天的戏份，不用演满。",
  "留一点空白给风。",
  "小错可以晚点再收拾。",
  "先喝口水，再决定世界。",
  "不必急着给今天下结论。",
  "你已经走到这儿了。",
  "松一格，也不算偷懒。",
  "把正经事先放旁边晾着。",
  "今晚早点关灯也行。",
  "世界很大，你先管好这一口。",
  "允许今天平平无奇。",
  "别跟自己的影子较劲。",
  "下一秒可以再轻一点。",
  "有热气的东西，先喝。",
] as const;

function hashDateKey(dateKey: string): number {
  let h = 0;
  for (let i = 0; i < dateKey.length; i += 1) {
    h = (h * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function pickBlessingFallback(dateKey: string): string {
  const pool = HEAVEN_NOTE_BLESSING_POOL;
  const idx = hashDateKey(dateKey) % pool.length;
  return pool[idx]!;
}

/** 收束祝福句：约 10–25 字 */
export function normalizeBlessingText(raw: string): string {
  const cleaned = raw
    .replace(/\s+/g, "")
    .replace(/[「」『』“”"'‘’]/gu, "")
    .replace(/^老天奶的小祝福[·•:：\s]*/u, "")
    .trim();
  const chars = Array.from(cleaned);
  if (chars.length === 0) return "";
  if (chars.length > 28) return chars.slice(0, 28).join("");
  return cleaned;
}
