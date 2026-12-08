export const STATS_EVENTS = [
  "visit",
  "divine_success",
  "chuchiao_enter",
  "heaven_note",
  "share_save",
] as const;

export type StatsEvent = (typeof STATS_EVENTS)[number];

export type DayCounters = Record<string, number>;

export type StatsData = {
  /** 累计访问次数 */
  totalVisits: number;
  /** 按日访问次数 */
  visitsByDay: DayCounters;
  /** 累计独立访客 anonId 列表（去重用） */
  visitorsAll: string[];
  /** 按日独立访客 */
  visitorsByDay: Record<string, string[]>;
  /** 功能计数 */
  events: Record<
    Exclude<StatsEvent, "visit">,
    { all: number; byDay: DayCounters }
  >;
  updatedAt: string;
};

export type StatsPublicView = {
  today: string;
  storage: "kv" | "file" | "memory";
  visitors: { today: number; all: number };
  visits: { today: number; all: number };
  features: {
    divine_success: { today: number; all: number };
    chuchiao_enter: { today: number; all: number };
    heaven_note: { today: number; all: number };
    share_save: { today: number; all: number };
  };
  updatedAt: string;
};

export function emptyStats(): StatsData {
  return {
    totalVisits: 0,
    visitsByDay: {},
    visitorsAll: [],
    visitorsByDay: {},
    events: {
      divine_success: { all: 0, byDay: {} },
      chuchiao_enter: { all: 0, byDay: {} },
      heaven_note: { all: 0, byDay: {} },
      share_save: { all: 0, byDay: {} },
    },
    updatedAt: new Date().toISOString(),
  };
}

/** 按 Asia/Shanghai 计日，避免 Vercel UTC 跨日错位 */
export function localDateKey(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function isStatsEvent(value: unknown): value is StatsEvent {
  return (
    typeof value === "string" &&
    (STATS_EVENTS as readonly string[]).includes(value)
  );
}
