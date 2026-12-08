import { promises as fs } from "fs";
import path from "path";
import {
  emptyStats,
  localDateKey,
  type StatsData,
  type StatsEvent,
  type StatsPublicView,
} from "@/lib/statsTypes";

const FILE_NAME = "zoushen-stats.json";
const GLOBAL_KEY = "__zoushen_stats_cache__";

type GlobalCache = {
  data: StatsData;
  storage: "kv" | "file" | "memory";
};

function getCache(): GlobalCache | undefined {
  return (globalThis as typeof globalThis & Record<string, GlobalCache | undefined>)[
    GLOBAL_KEY
  ];
}

function setCache(cache: GlobalCache) {
  (globalThis as typeof globalThis & Record<string, GlobalCache>)[GLOBAL_KEY] =
    cache;
}

function filePath() {
  // Vercel / 本地均可写；冷启动可能丢，但零配置
  return path.join("/tmp", FILE_NAME);
}

function kvEnv() {
  const url =
    process.env.KV_REST_API_URL?.trim() ||
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    "";
  const token =
    process.env.KV_REST_API_TOKEN?.trim() ||
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    "";
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

async function kvCommand<T>(args: unknown[]): Promise<T | null> {
  const env = kvEnv();
  if (!env) return null;
  try {
    const res = await fetch(env.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      cache: "no-store",
    });
    if (!res.ok) {
      const text = await res.text();
      console.warn("[stats] KV 命令失败", res.status, text.slice(0, 200));
      return null;
    }
    const json = (await res.json()) as { result?: T };
    return (json.result ?? null) as T | null;
  } catch (error) {
    console.warn("[stats] KV 请求异常", error);
    return null;
  }
}

function normalizeStats(raw: unknown): StatsData {
  const base = emptyStats();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Partial<StatsData>;
  return {
    totalVisits: Number(obj.totalVisits) || 0,
    visitsByDay:
      obj.visitsByDay && typeof obj.visitsByDay === "object"
        ? obj.visitsByDay
        : {},
    visitorsAll: Array.isArray(obj.visitorsAll)
      ? obj.visitorsAll.filter((id): id is string => typeof id === "string")
      : [],
    visitorsByDay:
      obj.visitorsByDay && typeof obj.visitorsByDay === "object"
        ? Object.fromEntries(
            Object.entries(obj.visitorsByDay).map(([day, ids]) => [
              day,
              Array.isArray(ids)
                ? ids.filter((id): id is string => typeof id === "string")
                : [],
            ]),
          )
        : {},
    events: {
      divine_success: {
        all: Number(obj.events?.divine_success?.all) || 0,
        byDay: obj.events?.divine_success?.byDay || {},
      },
      chuchiao_enter: {
        all: Number(obj.events?.chuchiao_enter?.all) || 0,
        byDay: obj.events?.chuchiao_enter?.byDay || {},
      },
      heaven_note: {
        all: Number(obj.events?.heaven_note?.all) || 0,
        byDay: obj.events?.heaven_note?.byDay || {},
      },
      share_save: {
        all: Number(obj.events?.share_save?.all) || 0,
        byDay: obj.events?.share_save?.byDay || {},
      },
    },
    updatedAt:
      typeof obj.updatedAt === "string" ? obj.updatedAt : base.updatedAt,
  };
}

async function loadFromFile(): Promise<StatsData | null> {
  try {
    const raw = await fs.readFile(filePath(), "utf8");
    return normalizeStats(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function saveToFile(data: StatsData) {
  try {
    await fs.writeFile(filePath(), JSON.stringify(data), "utf8");
  } catch (error) {
    console.warn("[stats] 写入 /tmp 失败（将继续用内存）", error);
  }
}

async function loadFromKv(): Promise<StatsData | null> {
  if (!kvEnv()) return null;
  const raw = await kvCommand<string | null>(["GET", "zoushen:stats"]);
  if (!raw || typeof raw !== "string") return null;
  try {
    return normalizeStats(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function saveToKv(data: StatsData) {
  if (!kvEnv()) return false;
  const ok = await kvCommand<string>([
    "SET",
    "zoushen:stats",
    JSON.stringify(data),
  ]);
  return ok !== null;
}

async function loadStats(): Promise<{ data: StatsData; storage: GlobalCache["storage"] }> {
  const cached = getCache();
  if (cached) return cached;

  const fromKv = await loadFromKv();
  if (fromKv) {
    const pack = { data: fromKv, storage: "kv" as const };
    setCache(pack);
    return pack;
  }

  const fromFile = await loadFromFile();
  if (fromFile) {
    const pack = { data: fromFile, storage: "file" as const };
    setCache(pack);
    return pack;
  }

  const pack = { data: emptyStats(), storage: "memory" as const };
  setCache(pack);
  return pack;
}

async function persist(data: StatsData, preferred: GlobalCache["storage"]) {
  data.updatedAt = new Date().toISOString();
  let storage: GlobalCache["storage"] = preferred;

  if (kvEnv()) {
    const ok = await saveToKv(data);
    if (ok) storage = "kv";
    else {
      await saveToFile(data);
      storage = "file";
    }
  } else {
    await saveToFile(data);
    storage = "file";
  }

  setCache({ data, storage });
  return storage;
}

function uniquePush(list: string[], id: string) {
  if (!list.includes(id)) list.push(id);
}

/**
 * 记录一次事件。失败只打日志，由调用方吞掉异常。
 */
export async function recordStatsEvent(
  event: StatsEvent,
  anonId: string,
): Promise<void> {
  const id = anonId.trim().slice(0, 64);
  if (!id) return;

  const day = localDateKey();
  const { data, storage } = await loadStats();

  if (event === "visit") {
    data.totalVisits += 1;
    data.visitsByDay[day] = (data.visitsByDay[day] || 0) + 1;
    uniquePush(data.visitorsAll, id);
    if (!data.visitorsByDay[day]) data.visitorsByDay[day] = [];
    uniquePush(data.visitorsByDay[day]!, id);
  } else {
    const bucket = data.events[event];
    bucket.all += 1;
    bucket.byDay[day] = (bucket.byDay[day] || 0) + 1;
    // 功能触发也计入访客池，方便「玩过」口径
    uniquePush(data.visitorsAll, id);
    if (!data.visitorsByDay[day]) data.visitorsByDay[day] = [];
    uniquePush(data.visitorsByDay[day]!, id);
  }

  const nextStorage = await persist(data, storage);
  console.log(
    `[stats] event=${event} anon=${id.slice(0, 8)}… day=${day} storage=${nextStorage}` +
      ` visits=${data.totalVisits} visitors=${data.visitorsAll.length}` +
      (event === "visit"
        ? ""
        : ` ${event}=${data.events[event].all}`),
  );
}

export async function readStatsView(): Promise<StatsPublicView> {
  const { data, storage } = await loadStats();
  const today = localDateKey();
  const feat = (key: keyof StatsData["events"]) => ({
    today: data.events[key].byDay[today] || 0,
    all: data.events[key].all,
  });

  return {
    today,
    storage,
    visitors: {
      today: (data.visitorsByDay[today] || []).length,
      all: data.visitorsAll.length,
    },
    visits: {
      today: data.visitsByDay[today] || 0,
      all: data.totalVisits,
    },
    features: {
      divine_success: feat("divine_success"),
      chuchiao_enter: feat("chuchiao_enter"),
      heaven_note: feat("heaven_note"),
      share_save: feat("share_save"),
    },
    updatedAt: data.updatedAt,
  };
}

export function resolveStatsViewKey() {
  return process.env.STATS_VIEW_KEY?.trim() || "didi";
}
