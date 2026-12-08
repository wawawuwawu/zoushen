const DB_NAME = "zoushen-history";
const DB_VERSION = 1;
const STORE_NAME = "readings";

export type HistoryRecord = {
  id: string;
  createdAt: number;
  deity: string;
  question: string;
  images: string[];
  keyword: string;
  /** 诗眼短语副题；历史旧签可能缺失 */
  subtitle?: string;
  detail: string;
  oracle: string;
  /** gemini / doubao / local / openai；旧签可能缺失 */
  provider?: string;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      reject(request.error ?? new Error("打开旧签数据库失败"));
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

export async function addHistoryRecord(
  record: Omit<HistoryRecord, "id" | "createdAt"> & {
    id?: string;
    createdAt?: number;
  },
): Promise<HistoryRecord> {
  const db = await openDb();
  const full: HistoryRecord = {
    id: record.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: record.createdAt ?? Date.now(),
    deity: record.deity,
    question: record.question,
    images: record.images,
    keyword: record.keyword,
    detail: record.detail,
    oracle: record.oracle,
  };
  if (record.subtitle?.trim()) {
    full.subtitle = record.subtitle.trim();
  }
  if (record.provider?.trim()) {
    full.provider = record.provider.trim();
  }

  await requestToPromise(
    db
      .transaction(STORE_NAME, "readwrite")
      .objectStore(STORE_NAME)
      .put(full),
  );
  db.close();
  return full;
}

export async function listHistoryRecords(): Promise<HistoryRecord[]> {
  const db = await openDb();
  const rows = await requestToPromise(
    db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll(),
  );
  db.close();
  return (rows as HistoryRecord[]).sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteHistoryRecord(id: string): Promise<void> {
  const db = await openDb();
  await requestToPromise(
    db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).delete(id),
  );
  db.close();
}

export async function countHistoryRecords(): Promise<number> {
  const db = await openDb();
  const count = await requestToPromise(
    db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).count(),
  );
  db.close();
  return count;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.readAsDataURL(file);
  });
}

export function formatHistoryTime(timestamp: number) {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
