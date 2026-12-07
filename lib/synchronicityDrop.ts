import { DAILY_RELICS, getRelicById, type DailyRelic } from "@/lib/dailyRelics";
import { readTodayAskMemory } from "@/lib/askMemory";

export type DayPart = "dawn" | "afternoon" | "night" | "neutral";

export type ShakeProfile = {
  /** Peak acceleration delta observed during the gesture */
  peakDelta: number;
  /** How long the shake gesture lasted (ms) */
  durationMs: number;
  /** Touch / button fallback is treated as a soft breeze */
  source: "motion" | "touch";
};

export type RelicMood =
  | "dawn"
  | "afternoon"
  | "night"
  | "settle"
  | "warm"
  | "neutral";

type RelicBias = {
  id: string;
  moods: RelicMood[];
  echoes: string[];
};

const RELIC_BIAS: RelicBias[] = [
  { id: "dew", moods: ["dawn", "warm"], echoes: ["开始", "清晨", "醒来", "希望", "轻"] },
  { id: "sunbeam", moods: ["dawn", "warm"], echoes: ["光", "亮", "希望", "开始", "暖"] },
  { id: "glow", moods: ["dawn", "warm"], echoes: ["光", "希望", "醒来", "亮", "微"] },
  { id: "breeze", moods: ["dawn", "warm"], echoes: ["风", "轻", "呼吸", "走"] },
  { id: "postcard", moods: ["dawn", "warm"], echoes: ["出发", "远方", "写信", "开始", "空白"] },
  { id: "dandelion", moods: ["dawn", "warm"], echoes: ["风", "轻", "放下", "自由", "飘"] },
  { id: "bell", moods: ["dawn", "warm"], echoes: ["风", "声音", "提醒", "轻"] },
  { id: "seed", moods: ["dawn", "warm"], echoes: ["开始", "种", "未来", "小"] },
  { id: "petal", moods: ["dawn", "warm"], echoes: ["柔", "爱", "轻", "美"] },
  { id: "match", moods: ["dawn"], echoes: ["点燃", "开始", "勇气"] },
  { id: "stamp", moods: ["warm", "dawn"], echoes: ["远方", "寄", "心意"] },

  { id: "bookmark", moods: ["afternoon", "warm"], echoes: ["书", "暂停", "歇", "页"] },
  { id: "cloud", moods: ["afternoon", "warm"], echoes: ["走神", "发呆", "云", "飘", "空"] },
  { id: "cloudscrap", moods: ["afternoon", "warm"], echoes: ["走神", "发呆", "云", "飘", "轻松"] },
  { id: "caterpillar", moods: ["afternoon", "warm"], echoes: ["慢慢", "成长", "趣味", "走神"] },
  { id: "sugar", moods: ["afternoon", "warm"], echoes: ["甜", "小", "减压", "趣味"] },
  { id: "tea", moods: ["afternoon", "settle"], echoes: ["歇", "茶", "慢", "休息"] },
  { id: "berry", moods: ["afternoon", "warm"], echoes: ["甜", "小", "趣味", "轻松"] },
  { id: "marble", moods: ["afternoon", "warm"], echoes: ["玩", "趣味", "童", "轻松"] },
  { id: "paperclip", moods: ["afternoon"], echoes: ["工作", "整理", "琐碎"] },
  { id: "eraser", moods: ["afternoon", "settle"], echoes: ["改", "擦掉", "重来", "放下"] },
  { id: "ticket", moods: ["afternoon", "warm"], echoes: ["出门", "路", "远方", "车票"] },
  { id: "cork", moods: ["afternoon", "settle"], echoes: ["停", "封", "歇"] },
  { id: "ginkgo", moods: ["afternoon", "warm"], echoes: ["秋天", "叶", "慢", "走"] },
  { id: "chrysanthemum", moods: ["warm", "afternoon"], echoes: ["野", "自由", "花"] },
  { id: "leaf", moods: ["warm", "afternoon"], echoes: ["落", "秋", "轻"] },
  { id: "thread", moods: ["warm", "afternoon"], echoes: ["乱", "线", "理清"] },
  { id: "moss", moods: ["settle", "afternoon"], echoes: ["慢", "生长", "静"] },

  { id: "feather", moods: ["night", "warm", "settle"], echoes: ["轻", "安抚", "放下", "柔"] },
  { id: "pebble", moods: ["night", "settle"], echoes: ["稳", "沉", "安", "放下", "心"] },
  { id: "cicada", moods: ["night", "settle"], echoes: ["蜕", "放下", "旧", "换"] },
  { id: "key", moods: ["night", "settle"], echoes: ["门", "钥匙", "打开", "关系", "秘密"] },
  { id: "bottle", moods: ["night", "settle", "warm"], echoes: ["收纳", "心事", "装下", "安"] },
  { id: "candle", moods: ["night", "warm"], echoes: ["夜", "暖", "独处", "安静"] },
  { id: "lotus", moods: ["night", "settle"], echoes: ["空", "放下", "静", "心"] },
  { id: "shell", moods: ["night", "warm"], echoes: ["听", "海", "内心", "静"] },
  { id: "rain", moods: ["night", "settle"], echoes: ["哭", "雨", "情绪", "湿"] },
  { id: "string", moods: ["night", "warm"], echoes: ["缘", "线", "关系", "连"] },
  { id: "button", moods: ["night", "settle"], echoes: ["扣", "旧", "收", "完整"] },

  { id: "stone", moods: ["settle"], echoes: ["稳", "沉", "落地"] },
  { id: "sand", moods: ["settle"], echoes: ["流", "时间", "放过"] },
  { id: "pinecone", moods: ["settle", "warm"], echoes: ["收", "季节", "沉淀"] },
  { id: "acorn", moods: ["settle", "warm"], echoes: ["潜力", "小", "未来"] },
  { id: "twig", moods: ["settle"], echoes: ["分叉", "选择", "路"] },
  { id: "coin", moods: ["settle"], echoes: ["得失", "钱", "选择"] },
  { id: "needle", moods: ["settle"], echoes: ["细", "缝", "修补", "关系"] },
];

export function getDayPart(date = new Date()): DayPart {
  const hour = date.getHours();
  if (hour >= 6 && hour < 10) return "dawn";
  if (hour >= 13 && hour < 18) return "afternoon";
  if (hour >= 22 || hour < 3) return "night";
  return "neutral";
}

export function classifyShake(
  profile: ShakeProfile | null | undefined,
): "forceful" | "gentle" {
  if (!profile || profile.source === "touch") return "gentle";
  if (
    profile.peakDelta >= 22 ||
    (profile.peakDelta >= 16 && profile.durationMs < 380)
  ) {
    return "forceful";
  }
  return "gentle";
}

function echoBoost(bias: RelicBias, tokens: string[], relicName: string) {
  if (tokens.length === 0) return 0;
  let score = 0;
  for (const token of tokens) {
    for (const echo of bias.echoes) {
      if (token.includes(echo) || echo.includes(token)) score += 0.55;
    }
    if (relicName.includes(token) || token.includes(relicName.slice(0, 2))) {
      score += 0.35;
    }
  }
  return Math.min(score, 2.2);
}

/**
 * Synchronicity-weighted drop: time-of-day + shake rhythm + soft ask-memory echo.
 * Still stochastic — never a questionnaire.
 */
export function pickSynchronicityRelic(options?: {
  excludeId?: string;
  shake?: ShakeProfile | null;
  now?: Date;
}): DailyRelic {
  const now = options?.now ?? new Date();
  const dayPart = getDayPart(now);
  const shakeStyle = classifyShake(options?.shake ?? null);
  const memory = readTodayAskMemory();
  const tokens = memory?.tokens ?? [];

  const pool = RELIC_BIAS.filter((item) => item.id !== options?.excludeId);
  const list = pool.length > 0 ? pool : RELIC_BIAS;

  const weights = list.map((bias) => {
    let weight = 1;
    if (dayPart !== "neutral" && bias.moods.includes(dayPart)) weight += 1.55;
    if (shakeStyle === "forceful" && bias.moods.includes("settle")) weight += 1.35;
    if (shakeStyle === "gentle" && bias.moods.includes("warm")) weight += 1.25;

    const relic = getRelicById(bias.id);
    weight += echoBoost(bias, tokens, relic.name);
    weight *= 0.92 + Math.random() * 0.16;
    return Math.max(0.15, weight);
  });

  const total = weights.reduce((sum, w) => sum + w, 0);
  let cursor = Math.random() * total;
  for (let i = 0; i < list.length; i += 1) {
    cursor -= weights[i]!;
    if (cursor <= 0) return getRelicById(list[i]!.id);
  }
  return getRelicById(list[list.length - 1]!.id);
}

/** Soft default path used by older callers. */
export function pickRandomRelic(excludeId?: string): DailyRelic {
  return pickSynchronicityRelic({
    excludeId,
    shake: { peakDelta: 10, durationMs: 500, source: "touch" },
  });
}

export function allSynchronicityRelicIds() {
  return RELIC_BIAS.map((item) => item.id);
}

export function assertRelicsCovered() {
  for (const bias of RELIC_BIAS) {
    if (!DAILY_RELICS.some((item) => item.id === bias.id)) {
      throw new Error(`Missing DAILY_RELICS entry: ${bias.id}`);
    }
  }
}
