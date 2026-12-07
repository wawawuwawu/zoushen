export type DailyRelic = {
  id: string;
  name: string;
  /** Simple hand-drawn SVG path(s) for the relic icon */
  paths: string[];
  /** Optional extra SVG elements as raw path strings with stroke */
  circles?: Array<{ cx: number; cy: number; r: number }>;
};

/** At least 36 natural / everyday micro-objects for daily drops */
export const DAILY_RELICS: DailyRelic[] = [
  { id: "ginkgo", name: "银杏叶", paths: ["M16 4 C10 10 8 18 16 28 C24 18 22 10 16 4 M16 10 L16 26"] },
  { id: "feather", name: "白羽毛", paths: ["M10 26 C12 14 18 8 26 6 C22 12 18 20 14 28 M14 14 L20 10 M12 18 L18 14"] },
  { id: "pinecone", name: "半颗松果", paths: ["M12 8 L20 8 L22 14 L20 26 L12 26 L10 14 Z", "M11 14 H21 M12 18 H20 M13 22 H19"] },
  { id: "dew", name: "清晨露珠", paths: ["M16 6 C10 14 10 22 16 26 C22 22 22 14 16 6"], circles: [{ cx: 14, cy: 16, r: 1.2 }] },
  { id: "key", name: "生锈旧钥匙", paths: ["M8 12 H18 M18 12 C22 12 24 14 24 16 C24 18 22 20 18 20 H16 V24 H14 V20 H12 V24", "M10 10 V14"] },
  { id: "dandelion", name: "蒲公英", paths: ["M16 28 L16 16", "M16 16 L10 8 M16 16 L16 6 M16 16 L22 8 M16 16 L12 12 M16 16 L20 12"] },
  { id: "pebble", name: "平滑鹅卵石", paths: ["M6 18 C8 10 24 8 26 18 C24 24 8 26 6 18 Z"] },
  { id: "bookmark", name: "折角书签", paths: ["M10 6 H22 V26 L16 22 L10 26 Z", "M18 6 L22 10 H18 Z"] },
  { id: "lotus", name: "干枯莲蓬", paths: ["M8 18 C8 10 24 10 24 18 C24 24 8 24 8 18 Z"], circles: [{ cx: 13, cy: 16, r: 1 }, { cx: 16, cy: 14, r: 1 }, { cx: 19, cy: 16, r: 1 }, { cx: 16, cy: 18, r: 1 }] },
  { id: "marble", name: "玻璃弹珠", paths: ["M16 6 A10 10 0 1 1 15.9 6"], circles: [{ cx: 13, cy: 13, r: 2 }] },
  { id: "chrysanthemum", name: "野菊花", paths: ["M16 16 L16 8 M16 16 L22 10 M16 16 L24 16 M16 16 L22 22 M16 16 L16 24 M16 16 L10 22 M16 16 L8 16 M16 16 L10 10"], circles: [{ cx: 16, cy: 16, r: 2.5 }] },
  { id: "cicada", name: "蝉蜕", paths: ["M12 10 C12 6 20 6 20 10 L22 22 C18 26 14 26 10 22 Z", "M14 14 H18 M13 18 H19"] },
  { id: "sunbeam", name: "一缕阳光", paths: ["M8 24 L16 8 L24 24", "M12 18 H20"] },
  { id: "button", name: "旧纽扣", paths: ["M16 6 A10 10 0 1 1 15.9 6"], circles: [{ cx: 13, cy: 14, r: 1.2 }, { cx: 19, cy: 14, r: 1.2 }, { cx: 13, cy: 19, r: 1.2 }, { cx: 19, cy: 19, r: 1.2 }] },
  { id: "acorn", name: "橡子", paths: ["M10 12 H22 C22 12 23 16 16 26 C9 16 10 12 10 12 Z", "M10 12 Q16 8 22 12"] },
  { id: "shell", name: "小海螺", paths: ["M10 22 C8 14 14 6 22 10 C24 16 18 24 10 22 Z", "M14 14 Q18 12 20 16"] },
  { id: "ticket", name: "旧车票", paths: ["M8 10 H24 V22 H8 Z", "M10 14 H22 M10 18 H18"] },
  { id: "thread", name: "绕线团", paths: ["M16 6 A10 10 0 1 1 15.9 6", "M10 12 Q16 10 22 14 Q16 16 10 20 Q16 22 22 18"] },
  { id: "leaf", name: "枫叶", paths: ["M16 28 L16 18 M16 18 L8 10 M16 18 L16 6 M16 18 L24 10 M16 18 L10 16 M16 18 L22 16"] },
  { id: "stone", name: "青苔小石", paths: ["M7 20 C9 12 23 11 25 19 C23 25 9 26 7 20 Z", "M12 16 Q14 14 15 17"] },
  { id: "stamp", name: "旧邮票", paths: ["M8 8 H24 V24 H8 Z", "M11 11 H21 V17 H11 Z"] },
  { id: "seed", name: "向日葵籽", paths: ["M14 8 C10 12 10 22 16 26 C22 22 22 12 18 8 Z"] },
  { id: "cork", name: "软木塞", paths: ["M12 6 H20 V26 H12 Z", "M12 12 H20 M12 18 H20"] },
  { id: "match", name: "未燃火柴", paths: ["M15 6 H17 V24 H15 Z", "M14 6 H18 V9 H14 Z"] },
  { id: "paperclip", name: "回形针", paths: ["M12 8 H18 V20 C18 23 14 23 14 20 V12 H16 V19"] },
  { id: "tea", name: "干茶叶", paths: ["M10 22 C12 10 20 8 22 18 C18 24 12 26 10 22 Z", "M14 14 L18 12"] },
  { id: "berry", name: "野生浆果", paths: [], circles: [{ cx: 12, cy: 16, r: 3 }, { cx: 18, cy: 14, r: 3 }, { cx: 17, cy: 20, r: 2.8 }] },
  { id: "moss", name: "一小撮青苔", paths: ["M8 20 C10 14 14 16 16 12 C18 16 22 14 24 20 C20 24 12 24 8 20 Z"] },
  { id: "rain", name: "雨后水渍", paths: ["M10 10 C8 16 12 22 16 24 C20 22 24 16 22 10", "M13 14 C14 18 18 18 19 14"] },
  { id: "string", name: "红线头", paths: ["M8 16 C12 8 20 8 24 16 C20 24 12 24 8 16", "M12 16 H20"] },
  { id: "coin", name: "磨花硬币", paths: ["M16 6 A10 10 0 1 1 15.9 6", "M12 16 H20 M16 12 V20"] },
  { id: "postcard", name: "空白明信片", paths: ["M7 10 H25 V22 H7 Z", "M9 13 H18 M9 17 H15"] },
  { id: "twig", name: "分叉小枝", paths: ["M16 28 L16 14 M16 18 L10 10 M16 16 L22 8"] },
  { id: "sand", name: "一撮细沙", paths: ["M8 22 C12 14 20 14 24 22", "M11 20 H13 M15 18 H17 M19 20 H21"] },
  { id: "cloud", name: "棉絮云影", paths: ["M8 18 C8 14 12 12 14 14 C16 10 22 12 22 16 C26 16 26 22 20 22 H10 C6 22 6 18 8 18 Z"] },
  { id: "candle", name: "烛泪", paths: ["M14 8 H18 V24 H14 Z", "M15 8 Q16 4 17 8", "M14 18 Q16 20 18 18"] },
  { id: "eraser", name: "磨薄橡皮", paths: ["M10 12 H22 L20 22 H12 Z"] },
  { id: "bell", name: "风铃片", paths: ["M16 6 L16 10 M10 12 H22 L20 24 H12 Z", "M14 16 H18"] },
  { id: "petal", name: "单片花瓣", paths: ["M16 26 C8 18 10 8 16 6 C22 8 24 18 16 26 Z"] },
  { id: "needle", name: "缝衣针", paths: ["M16 6 L16 26", "M14 8 H18"], circles: [{ cx: 16, cy: 7, r: 1.5 }] },
  { id: "caterpillar", name: "毛毛虫", paths: ["M8 18 C10 12 22 12 24 18 C22 22 10 22 8 18", "M10 16 H12 M14 15 H16 M18 16 H20"] },
  { id: "cloudscrap", name: "云碎片", paths: ["M9 18 C9 14 13 12 15 14 C17 11 22 13 22 17 C25 17 25 22 20 22 H11 C7 22 7 18 9 18 Z"] },
  { id: "sugar", name: "方糖", paths: ["M10 12 H22 V22 H10 Z", "M10 12 L14 8 H26 L22 12", "M22 12 L26 8 V18 L22 22"] },
  { id: "bottle", name: "小玻璃瓶", paths: ["M13 6 H19 V10 H21 V26 H11 V10 H13 Z", "M12 14 H20"] },
  { id: "breeze", name: "一缕风", paths: ["M6 12 C12 8 20 10 26 8", "M6 18 C13 14 19 18 26 15", "M8 24 C14 20 20 24 24 21"] },
  {
    id: "glow",
    name: "微光",
    paths: ["M16 8 L16 12", "M10 16 H14", "M18 16 H22", "M12 12 L14 14", "M20 12 L18 14", "M12 20 L14 18", "M20 20 L18 18"],
    circles: [{ cx: 16, cy: 16, r: 2.2 }],
  },
];

export function getRelicById(id: string) {
  return DAILY_RELICS.find((item) => item.id === id) ?? DAILY_RELICS[0]!;
}

export type DailyDeity = "猫神" | "狗神" | "双头牛马神";

export function pickRandomDeity(): DailyDeity {
  const deities: DailyDeity[] = ["猫神", "狗神", "双头牛马神"];
  return deities[Math.floor(Math.random() * deities.length)]!;
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatDailyDate(dateKey: string) {
  const [y, m, d] = dateKey.split("-");
  return `${y}.${m}.${d}`;
}
