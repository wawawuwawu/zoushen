import { todayKey } from "@/lib/dailyRelics";

const STORAGE_KEY = "zoushen:ask-memory:v1";

export type AskMemory = {
  dateKey: string;
  question: string;
  /** Lightweight tokens extracted from the question for soft preference */
  tokens: string[];
  updatedAt: number;
};

const STOP_WORDS = new Set([
  "的",
  "了",
  "吗",
  "呢",
  "啊",
  "吧",
  "嘛",
  "是",
  "有",
  "和",
  "与",
  "在",
  "我",
  "你",
  "他",
  "她",
  "它",
  "们",
  "这",
  "那",
  "什么",
  "怎么",
  "如何",
  "可以",
  "一下",
  "一个",
  "还是",
  "或者",
  "因为",
  "所以",
  "如果",
  "是否",
  "会不会",
]);

/** Extract short Chinese tokens (2–4 chars) from free text for local preference. */
export function extractQuestionTokens(question: string): string[] {
  const cleaned = question.replace(/\s+/g, "").trim();
  if (!cleaned) return [];

  const tokens = new Set<string>();
  // Prefer 2–3 char sliding windows; skip stop words
  for (let len = 3; len >= 2; len -= 1) {
    for (let i = 0; i <= cleaned.length - len; i += 1) {
      const piece = cleaned.slice(i, i + len);
      if (STOP_WORDS.has(piece)) continue;
      if (/^[\u4e00-\u9fff]+$/.test(piece)) tokens.add(piece);
    }
  }

  return Array.from(tokens).slice(0, 24);
}

export function saveAskMemory(question: string) {
  if (typeof window === "undefined") return;
  const trimmed = question.trim().slice(0, 120);
  if (!trimmed) return;

  const payload: AskMemory = {
    dateKey: todayKey(),
    question: trimmed,
    tokens: extractQuestionTokens(trimmed),
    updatedAt: Date.now(),
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota / private mode
  }
}

export function readTodayAskMemory(): AskMemory | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AskMemory;
    if (!parsed?.dateKey || parsed.dateKey !== todayKey()) return null;
    return parsed;
  } catch {
    return null;
  }
}
