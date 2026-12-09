/**
 * 观物签眼：22 个单字动词（对应大阿卡纳 0–21 原型）。
 * 前端只显示单字；对用户文案与签面禁止出现「塔罗」或具体牌名。
 * 下列 kernel / verdict 仅供后端 Prompt 隐性注入。
 */

export type SignCharArcana = {
  /** 0–21 */
  index: number;
  char: string;
  /** 内部原型能量（勿写入用户可见文案） */
  kernel: string;
  /** 明确结论倾向（隐性指导收束方向，勿点破体系名） */
  verdict: string;
};

export const SIGN_CHAR_ARCANA: readonly SignCharArcana[] = [
  {
    index: 0,
    char: "闯",
    kernel: "赤脚起步、信任未知、先跨出门槛再补地图",
    verdict: "该动手开始了；别等万全，先迈出那半步",
  },
  {
    index: 1,
    char: "显",
    kernel: "意向成形、把念头落到可触碰的形状",
    verdict: "该让它现身了；少空想，多做出一件看得见的东西",
  },
  {
    index: 2,
    char: "听",
    kernel: "向内静听、感知未说出口的讯息",
    verdict: "先别急着答；把耳朵留给画面里那点安静的提示",
  },
  {
    index: 3,
    char: "慢",
    kernel: "滋养生长、丰饶需要节奏",
    verdict: "结论是放慢；催熟只会把味道熬干",
  },
  {
    index: 4,
    char: "定",
    kernel: "立界、做主、把框架钉稳",
    verdict: "该拍板定住；边界立好，场面才站得住",
  },
  {
    index: 5,
    char: "循",
    kernel: "依路而行、借既有节律与可复用的做法",
    verdict: "别另起炉灶；顺着一条靠谱的路走下去更省力",
  },
  {
    index: 6,
    char: "择",
    kernel: "对齐价值、在分叉口诚实站队",
    verdict: "必须二选一了；含糊才是最贵的消耗",
  },
  {
    index: 7,
    char: "推",
    kernel: "定向推进、意志集中成冲力",
    verdict: "往前推一把；方向对了就别再左右观望",
  },
  {
    index: 8,
    char: "驯",
    kernel: "柔中有力、以温柔驾驭强度",
    verdict: "硬刚没用；用耐心把野劲驯成可用的力",
  },
  {
    index: 9,
    char: "少",
    kernel: "抽离繁杂、减到只剩必要",
    verdict: "做减法；少一点外部噪音，答案自己会靠过来",
  },
  {
    index: 10,
    char: "转",
    kernel: "周期翻转、时来时去皆可乘",
    verdict: "局势在转；别死抓上一圈的姿势，换边站一站",
  },
  {
    index: 11,
    char: "衡",
    kernel: "称量公道、纠偏回中线",
    verdict: "把两边秤平；谁欠谁的，看清楚再落槌",
  },
  {
    index: 12,
    char: "松",
    kernel: "悬置控制、倒悬中看见新面",
    verdict: "先松手；攥越紧，视野越窄",
  },
  {
    index: 13,
    char: "断",
    kernel: "必要的终结、旧壳脱落",
    verdict: "该断就断；拖着不结束，新的进不来",
  },
  {
    index: 14,
    char: "融",
    kernel: "调和两端、温度适中地混合",
    verdict: "别走极端；让两种力量融成可喝的一口",
  },
  {
    index: 15,
    char: "拆",
    kernel: "辨认绑缚、拆开成瘾式执着",
    verdict: "拆掉那根链；叫得出名字的依赖，才拆得动",
  },
  {
    index: 16,
    char: "破",
    kernel: "假结构塌方、真相露天",
    verdict: "破开更痛快；摇摇欲坠的壳，不如自己掀掉",
  },
  {
    index: 17,
    char: "望",
    kernel: "远光续航、创伤后的清澈希望",
    verdict: "抬头望一眼；亮还在，只是要你主动对焦",
  },
  {
    index: 18,
    char: "辨",
    kernel: "雾中辨影、分清幻觉与直觉",
    verdict: "先辨清楚；别把心慌当成真相，也别把直觉当成惊吓",
  },
  {
    index: 19,
    char: "晒",
    kernel: "开敞照亮、简单的暖与坦诚",
    verdict: "拿到阳光下晒一晒；遮着的东西，见光就没那么可怕",
  },
  {
    index: 20,
    char: "真",
    kernel: "召唤本相、清醒的清算与醒来",
    verdict: "回到真的那一句；装睡的时间够久了",
  },
  {
    index: 21,
    char: "收",
    kernel: "圆满收束、把散落的拾回整圈",
    verdict: "可以收了；把散落的边角拢进今天，画上句点",
  },
] as const;

export const SIGN_CHAR_POOL = SIGN_CHAR_ARCANA.map((item) => item.char);

const BY_CHAR = new Map(
  SIGN_CHAR_ARCANA.map((item) => [item.char, item] as const),
);

export function getSignCharArcana(char: string): SignCharArcana | undefined {
  const ch = char.trim().slice(0, 1);
  if (!ch) return undefined;
  return BY_CHAR.get(ch);
}

/**
 * 注入写签 Prompt：只给内核与结论倾向，严禁输出「塔罗/牌名/编号」等元话语。
 */
export function buildSignCharGuidanceBlock(forcedSignChar: string): string {
  const entry = getSignCharArcana(forcedSignChar);
  if (!entry) return "";

  return `【签眼隐性导向（仅内部遵循，严禁写入签文正文）】
- 签眼「${entry.char}」的能量内核：${entry.kernel}。
- 结论倾向：${entry.verdict}。
- 前三段取物：以这份内核为筛子，每张图只挑第 4 段会点题的 1～2 个主体；每段严格 30～42 字、1 句或 1 句半，砍掉无关角落杂物。
- 第 4 段收束必须带着这份确定感与方向判断，落在前三段选出的物象上，用冷幽默/文学短句说透；长度与神采保持，不要模棱两可的心灵鸡汤。
- 第 5 段问句轻巧留白，呼应「${entry.char}」；后两段勿因前段变短而跟着缩短。
- 严禁在任何字段出现：塔罗、大阿卡纳、牌名、牌面、编号、占卜术语、原型名称等元话语。
- 严禁把导向写成说教或给用户贴标签；用物象说话，让读者自己会心。`;
}
