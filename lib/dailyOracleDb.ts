import type { DailyDeity } from "@/lib/dailyRelics";

const DB_NAME = "zoushen-daily";
const DB_VERSION = 1;
const TODAY_STORE = "today";
const JOURNAL_STORE = "journal";

export type DailyOracleRecord = {
  id: string;
  dateKey: string;
  createdAt: number;
  relicId: string;
  relicName: string;
  deity: DailyDeity;
  keyword: string;
  oracle: string;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      reject(request.error ?? new Error("打开拾物志失败"));
    };

    request.onsuccess = () => resolve(request.result);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TODAY_STORE)) {
        db.createObjectStore(TODAY_STORE, { keyPath: "dateKey" });
      }
      if (!db.objectStoreNames.contains(JOURNAL_STORE)) {
        const store = db.createObjectStore(JOURNAL_STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
        store.createIndex("dateKey", "dateKey", { unique: false });
      }
    };
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("数据库操作失败"));
  });
}

export async function getTodayOracle(
  dateKey: string,
): Promise<DailyOracleRecord | null> {
  const db = await openDb();
  const row = await requestToPromise(
    db.transaction(TODAY_STORE, "readonly").objectStore(TODAY_STORE).get(dateKey),
  );
  db.close();
  return (row as DailyOracleRecord | undefined) ?? null;
}

export async function saveTodayOracle(
  record: DailyOracleRecord,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([TODAY_STORE, JOURNAL_STORE], "readwrite");
  await Promise.all([
    requestToPromise(tx.objectStore(TODAY_STORE).put(record)),
    requestToPromise(tx.objectStore(JOURNAL_STORE).put(record)),
  ]);
  db.close();
}

export async function clearTodayOracle(dateKey: string): Promise<void> {
  const db = await openDb();
  await requestToPromise(
    db.transaction(TODAY_STORE, "readwrite").objectStore(TODAY_STORE).delete(dateKey),
  );
  db.close();
}

export async function listJournal(): Promise<DailyOracleRecord[]> {
  const db = await openDb();
  const rows = await requestToPromise(
    db.transaction(JOURNAL_STORE, "readonly").objectStore(JOURNAL_STORE).getAll(),
  );
  db.close();
  return (rows as DailyOracleRecord[]).sort((a, b) => b.createdAt - a.createdAt);
}

export async function countJournal(): Promise<number> {
  const db = await openDb();
  const count = await requestToPromise(
    db.transaction(JOURNAL_STORE, "readonly").objectStore(JOURNAL_STORE).count(),
  );
  db.close();
  return count;
}
