import catchphrasesJson from "@/src/data/deityCatchphrases.json";
import type { DivineDeityName, QuoteDeityKey } from "@/lib/deityQuotes";

type CatchphrasesFile = Record<QuoteDeityKey, string[]>;

const CATCHPHRASES = catchphrasesJson as CatchphrasesFile;

const DEITY_TO_KEY: Record<DivineDeityName, QuoteDeityKey> = {
  猫神: "cat",
  狗神: "dog",
  双头牛马神: "centaur",
};

/** 每次随机抽 1 句口头禅；词库为空返回 null。 */
export function pickOneCatchphrase(deity: DivineDeityName): string | null {
  const pool = CATCHPHRASES[DEITY_TO_KEY[deity]];
  if (!Array.isArray(pool) || pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

/**
 * 注入本次口头禅（隐式）：不要在签文里出现「口头禅」字样。
 */
export function buildCatchphraseBlock(deity: DivineDeityName): string {
  const line = pickOneCatchphrase(deity);
  if (!line) return "";

  return `本签声音种子（只消化口吻，勿原样当标题或标签贴出）：
${line}
把这气息融进整段语气即可，可微调；勿生硬粘贴，也勿为了塞口头禅而写成固定句式。`;
}
