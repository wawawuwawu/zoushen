import type { HeavenNotePeriod } from "@/lib/heavenNotePrompt";

const STORAGE_PREFIX = "zoushen:heaven-note:";

export type HeavenNoteRecord = {
  date: string;
  period: HeavenNotePeriod;
  text: string;
  /** 老天奶的小祝福；旧记录可能缺失 */
  blessing?: string;
  imageDataUrl: string;
  createdAt: number;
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

export function readTodayHeavenNote(
  date = new Date(),
): HeavenNoteRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey(localDateKey(date)));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HeavenNoteRecord;
    if (
      !parsed ||
      typeof parsed.text !== "string" ||
      typeof parsed.date !== "string" ||
      typeof parsed.imageDataUrl !== "string"
    ) {
      return null;
    }
    return parsed;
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

/** 小纸条弹层是否处于打开会话（防相机返回/页面重激活丢结果） */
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
