import type { SubjectBox } from "@/lib/portraitFocus";

const DB_NAME = "zoushen-god-codex";
const DB_VERSION = 1;
const STORE_NAME = "codex";

export type GodPolarity = "white" | "black";

export type GodCodexRecord = {
  id: string;
  createdAt: number;
  polarity: GodPolarity;
  god_name: string;
  appearance_clue: string;
  duty: string;
  reminder: string;
  image: string;
  /** 可选：主角框 [ymin,xmin,ymax,xmax] 0–1000 */
  subject_box?: SubjectBox;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      reject(request.error ?? new Error("打开神明图鉴数据库失败"));
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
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

export async function addGodCodexRecord(
  record: Omit<GodCodexRecord, "id" | "createdAt"> & {
    id?: string;
    createdAt?: number;
  },
): Promise<GodCodexRecord> {
  const db = await openDb();
  const full: GodCodexRecord = {
    id: record.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: record.createdAt ?? Date.now(),
    polarity: record.polarity,
    god_name: record.god_name,
    appearance_clue: record.appearance_clue,
    duty: record.duty,
    reminder: record.reminder,
    image: record.image,
    ...(record.subject_box ? { subject_box: record.subject_box } : {}),
  };

  await requestToPromise(
    db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).put(full),
  );
  db.close();
  return full;
}

export async function listGodCodexRecords(): Promise<GodCodexRecord[]> {
  const db = await openDb();
  const rows = await requestToPromise(
    db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll(),
  );
  db.close();
  return (rows as GodCodexRecord[]).sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteGodCodexRecord(id: string): Promise<void> {
  const db = await openDb();
  await requestToPromise(
    db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).delete(id),
  );
  db.close();
}

export async function countGodCodexRecords(): Promise<number> {
  const db = await openDb();
  const count = await requestToPromise(
    db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).count(),
  );
  db.close();
  return count;
}
