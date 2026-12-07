const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"] as const;

/** 把 YYYY-MM-DD 或 Date 解成本地日期 */
export function parseLocalDateKey(dateKey: string, fallback = new Date()): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!m) return fallback;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (
    dt.getFullYear() !== y ||
    dt.getMonth() !== mo - 1 ||
    dt.getDate() !== d
  ) {
    return fallback;
  }
  return dt;
}

/** 极弱化农历月日（Intl chinese calendar；不支持则返回空） */
function faintLunarLabel(date: Date): string {
  try {
    const fmt = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", {
      month: "numeric",
      day: "numeric",
    });
    const parts = fmt.formatToParts(date);
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (!month || !day) return "";
    return `农历${month}月${day}`;
  } catch {
    return "";
  }
}

/**
 * 小纸条顶端日期戳：阳历 + 星期 + 极弱农历（有则带）。
 * 例：3月6日 周日 · 农历二月初八
 */
export function formatHeavenNoteDateStamp(dateKey: string): string {
  const date = parseLocalDateKey(dateKey);
  const solar = `${date.getMonth() + 1}月${date.getDate()}日`;
  const weekday = `周${WEEKDAYS[date.getDay()]!}`;
  const lunar = faintLunarLabel(date);
  if (lunar) return `${solar}  ${weekday}  ·  ${lunar}`;
  return `${solar}  ${weekday}`;
}
