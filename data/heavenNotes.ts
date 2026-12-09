/**
 * 「老天奶的小纸条」角色与宜/忌短句配置。
 * 每个小物件绑定专属图片路径与句子列表；后续可只改本文件批量换图、增句。
 */

export type HeavenNoteObjectId =
  | "towel"
  | "cup"
  | "plant"
  | "cat"
  | "slippers";

export type HeavenNoteObject = {
  id: HeavenNoteObjectId;
  /** 展示名（仅配置用，卡片正文不落款） */
  name: string;
  /** 可替换为 PNG/SVG：放在 public/heaven-notes/ */
  imageSrc: string;
  /** 宜：正念自我肯定短句 */
  yi: string[];
  /** 忌：破除限制性信念短句 */
  ji: string[];
};

export const HEAVEN_NOTE_OBJECTS: readonly HeavenNoteObject[] = [
  {
    id: "towel",
    name: "毛巾",
    imageSrc: "/heaven-notes/towel.svg",
    yi: [
      "宜把身上的水珠也当成今天的一部分。",
      "宜让柔软先碰到自己。",
      "宜擦干就好，不必擦成完美。",
    ],
    ji: [
      "忌觉得休息等于偷懒。",
      "忌要求自己永远干爽利落。",
      "忌把「慢一点」当成失败。",
    ],
  },
  {
    id: "cup",
    name: "水杯",
    imageSrc: "/heaven-notes/cup.svg",
    yi: [
      "宜先喝一口再开口。",
      "宜给喉咙留一点温度。",
      "宜把空杯也当成可以重新装满的证据。",
    ],
    ji: [
      "忌逼自己一口气喝完人生。",
      "忌把干渴硬扛成坚强。",
      "忌觉得「不渴」才配休息。",
    ],
  },
  {
    id: "plant",
    name: "绿植",
    imageSrc: "/heaven-notes/plant.svg",
    yi: [
      "宜朝有光的方向轻轻偏一点。",
      "宜允许自己慢长。",
      "宜把新叶当成小声的庆祝。",
    ],
    ji: [
      "忌拿别人的花期量自己的叶子。",
      "忌觉得不茂盛就不配被看见。",
      "忌把静止当成枯萎。",
    ],
  },
  {
    id: "cat",
    name: "小猫",
    imageSrc: "/heaven-notes/cat.svg",
    yi: [
      "宜先晒一会儿太阳再决定。",
      "宜把好奇当成出门的理由。",
      "宜蜷一会儿，也算对世界尽责。",
    ],
    ji: [
      "忌逼自己时刻机敏。",
      "忌把发呆判成浪费。",
      "忌觉得被需要才配躺下。",
    ],
  },
  {
    id: "slippers",
    name: "拖鞋",
    imageSrc: "/heaven-notes/slippers.svg",
    yi: [
      "宜先把脚放回舒服的地方。",
      "宜让步伐松一点。",
      "宜承认家里的路也值得慢慢走。",
    ],
    ji: [
      "忌穿着紧绷去过每一天。",
      "忌把「必须像样」穿在脚上。",
      "忌觉得停下来就会掉队。",
    ],
  },
] as const;

export function getHeavenNoteObject(
  id: string,
): HeavenNoteObject | undefined {
  return HEAVEN_NOTE_OBJECTS.find((item) => item.id === id);
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 按日期稳定挑选角色与宜/忌（同设备同日可回看一致） */
export function pickHeavenNoteForDate(dateKey: string): {
  object: HeavenNoteObject;
  yi: string;
  ji: string;
} {
  const seed = hashSeed(`heaven-note:${dateKey}`);
  const object =
    HEAVEN_NOTE_OBJECTS[seed % HEAVEN_NOTE_OBJECTS.length] ??
    HEAVEN_NOTE_OBJECTS[0]!;
  const yi =
    object.yi[(seed >>> 3) % object.yi.length] ?? object.yi[0]!;
  const ji =
    object.ji[(seed >>> 7) % object.ji.length] ?? object.ji[0]!;
  return { object, yi, ji };
}
