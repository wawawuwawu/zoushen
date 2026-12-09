import {
  getHeavenNoteObject,
  pickHeavenNoteForDate,
  type HeavenNoteObjectId,
} from "@/data/heavenNotes";

const STORAGE_PREFIX = "zoushen:heaven-note:";
const SCHEDULE_PREFIX = "zoushen:heaven-note:schedule:";

/** 新版极简宜忌纸条；兼容读取旧字段时以新结构为准 */
export type HeavenNoteRecord = {
  date: string;
  objectId: HeavenNoteObjectId | string;
  objectName: string;
  imageSrc: string;
  yi: string;
  ji: string;
  /** 是否已拆封 */
  opened: boolean;
  createdAt: number;
  /** 兼容旧版字段（可缺） */
  text?: string;
  blessing?: string;
  imageDataUrl?: string;
  period?: string;
};

export type HeavenNoteSchedule = {
  date: string;
  /** 当日窗口开始（当天 0 点起的分钟） */
  windowStartMin: number;
  /** 当日窗口结束 */
  windowEndMin: number;
  /** 是否已投递未拆封弹层 */
  delivered: boolean;
};

export function localDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function storageKey(dateKey = localDateKey()) {
  return `${STORAGE_PREFIX}${dateKey}`;
}

function scheduleKey(dateKey = localDateKey()) {
  return `${SCHEDULE_PREFIX}${dateKey}`;
}

function isValidRecord(parsed: Partial<HeavenNoteRecord>): boolean {
  return Boolean(
    parsed &&
      typeof parsed.date === "string" &&
      typeof parsed.yi === "string" &&
      typeof parsed.ji === "string" &&
      typeof parsed.imageSrc === "string" &&
      typeof parsed.objectId === "string",
  );
}

/** 旧版拍照纸条 → 忽略，改走新抽签 */
function migrateIfNeeded(
  raw: HeavenNoteRecord | null,
  dateKey: string,
): HeavenNoteRecord | null {
  if (!raw) return null;
  if (isValidRecord(raw)) {
    return {
      ...raw,
      opened: Boolean(raw.opened),
      objectName: raw.objectName || getHeavenNoteObject(raw.objectId)?.name || "",
    };
  }
  // 有旧 text 但无宜忌：视为今日已占用？用户要新体验，旧记录不阻塞新卡——若只有旧字段则重新发新卡
  if (typeof raw.text === "string" && raw.text && !raw.yi) {
    return null;
  }
  void dateKey;
  return null;
}

export function readTodayHeavenNote(
  date = new Date(),
): HeavenNoteRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const dateKey = localDateKey(date);
    const raw = window.localStorage.getItem(storageKey(dateKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HeavenNoteRecord;
    return migrateIfNeeded(parsed, dateKey);
  } catch {
    return null;
  }
}

export function saveTodayHeavenNote(record: HeavenNoteRecord) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(record.date), JSON.stringify(record));
  } catch {
    // quota / private mode
  }
}

export function createTodayHeavenNote(date = new Date()): HeavenNoteRecord {
  const dateKey = localDateKey(date);
  const picked = pickHeavenNoteForDate(dateKey);
  return {
    date: dateKey,
    objectId: picked.object.id,
    objectName: picked.object.name,
    imageSrc: picked.object.imageSrc,
    yi: picked.yi,
    ji: picked.ji,
    opened: false,
    createdAt: Date.now(),
  };
}

function randomInt(min: number, max: number) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * 为当日生成随机时间窗口（约 90–180 分钟），落在 08:00–22:00。
 */
export function ensureTodaySchedule(date = new Date()): HeavenNoteSchedule {
  const dateKey = localDateKey(date);
  if (typeof window === "undefined") {
    return {
      date: dateKey,
      windowStartMin: 12 * 60,
      windowEndMin: 14 * 60,
      delivered: false,
    };
  }

  try {
    const raw = window.localStorage.getItem(scheduleKey(dateKey));
    if (raw) {
      const parsed = JSON.parse(raw) as HeavenNoteSchedule;
      if (
        parsed?.date === dateKey &&
        typeof parsed.windowStartMin === "number" &&
        typeof parsed.windowEndMin === "number"
      ) {
        return {
          ...parsed,
          delivered: Boolean(parsed.delivered),
        };
      }
    }
  } catch {
    // recreate
  }

  const nowMin = minutesSinceMidnight(date);
  const dayStart = 8 * 60;
  const dayEnd = 22 * 60;
  const duration = randomInt(90, 180);
  // 窗口落在「此刻之后」，避免当天首次打开时随机窗口已过而永远收不到
  const earliestStart = Math.max(dayStart, nowMin);
  let windowStartMin: number;
  let windowEndMin: number;
  if (earliestStart >= dayEnd - 15) {
    windowStartMin = nowMin;
    windowEndMin = Math.min(24 * 60 - 1, nowMin + 45);
  } else {
    const latestStart = Math.max(earliestStart, dayEnd - duration);
    windowStartMin = randomInt(earliestStart, latestStart);
    windowEndMin = Math.min(dayEnd, windowStartMin + duration);
  }
  const schedule: HeavenNoteSchedule = {
    date: dateKey,
    windowStartMin,
    windowEndMin,
    delivered: false,
  };
  try {
    window.localStorage.setItem(scheduleKey(dateKey), JSON.stringify(schedule));
  } catch {
    // ignore
  }
  return schedule;
}

export function markScheduleDelivered(date = new Date()) {
  if (typeof window === "undefined") return;
  const schedule = ensureTodaySchedule(date);
  const next = { ...schedule, delivered: true };
  try {
    window.localStorage.setItem(
      scheduleKey(localDateKey(date)),
      JSON.stringify(next),
    );
  } catch {
    // ignore
  }
}

export function minutesSinceMidnight(date = new Date()) {
  return date.getHours() * 60 + date.getMinutes();
}

export function isWithinDeliveryWindow(
  schedule: HeavenNoteSchedule,
  date = new Date(),
) {
  const now = minutesSinceMidnight(date);
  return now >= schedule.windowStartMin && now <= schedule.windowEndMin;
}

/** v2：避免旧版异常坐标把入口拖出安全区 */
const ENTRY_POS_KEY = "zoushen:heaven-note:entry-pos-v2";

export type HeavenNoteEntryPos = {
  left: number;
  top: number;
};

export function readHeavenNoteEntryPos(): HeavenNoteEntryPos | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ENTRY_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HeavenNoteEntryPos;
    if (
      typeof parsed?.left !== "number" ||
      typeof parsed?.top !== "number" ||
      !Number.isFinite(parsed.left) ||
      !Number.isFinite(parsed.top)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveHeavenNoteEntryPos(pos: HeavenNoteEntryPos) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ENTRY_POS_KEY, JSON.stringify(pos));
  } catch {
    // ignore
  }
}

const SHEET_OPEN_KEY = "zoushen:heaven-note:sheet-open-v1";

export function readHeavenNoteSheetOpen(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(SHEET_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeHeavenNoteSheetOpen(open: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (open) window.sessionStorage.setItem(SHEET_OPEN_KEY, "1");
    else window.sessionStorage.removeItem(SHEET_OPEN_KEY);
  } catch {
    // ignore
  }
}
