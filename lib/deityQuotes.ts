import deityQuotesJson from "@/src/data/deityQuotes.json";

export type QuoteDeityKey = "cat" | "dog" | "centaur";

type DeityQuotesFile = Record<QuoteDeityKey, string[]>;

const QUOTES = deityQuotesJson as DeityQuotesFile;

const DEITY_TO_QUOTE_KEY = {
  猫神: "cat",
  狗神: "dog",
  双头牛马神: "centaur",
} as const;

export type DivineDeityName = keyof typeof DEITY_TO_QUOTE_KEY;

/**
 * 从本地金句词库随机抽取若干条。
 * 数组为空时返回 []，调用方应无缝跳过注入。
 */
export function pickDeityQuotes(
  deity: DivineDeityName,
  count = 1,
): string[] {
  const key = DEITY_TO_QUOTE_KEY[deity];
  const pool = Array.isArray(QUOTES[key]) ? QUOTES[key] : [];
  if (pool.length === 0) return [];

  const take = Math.min(count, pool.length);
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = shuffled[i]!;
    shuffled[i] = shuffled[j]!;
    shuffled[j] = tmp;
  }
  return shuffled.slice(0, take);
}

/** 每次只抽 1 句；词库为空返回 null。 */
export function pickOneDeityQuote(deity: DivineDeityName): string | null {
  return pickDeityQuotes(deity, 1)[0] ?? null;
}

/**
 * 注入本次金句灵感内核——化句于无形；严禁引号背书，也严禁写出「金句」字样。
 */
export function buildQuoteReferenceBlock(deity: DivineDeityName): string {
  const quote = pickOneDeityQuote(deity);
  if (!quote) return "";

  return `本签智慧内核（只消化意思，打碎后用本尊口吻说出；禁止引号整句背书，禁止写出「金句」「内核」等字）：
${quote}`;
}
