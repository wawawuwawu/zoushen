import { pickSignCharUniform, readRecentSignChars } from "@/lib/signCharPick";

/**
 * 仅在 /api/divine 彻底失败时使用的本地兜底签。
 * 仍保持五段空行版式；文案加密度与冷幽默，禁用「光线没有催促」式空话。
 * （本地看不到照片，只能给有质感的通用文学底，真实看图仍依赖接口。）
 */
export type LocalDivineResult = {
  keyword: string;
  subtitle: string;
  detail: string;
  oracle: string;
  provider: "local";
};

type Template = {
  subtitle: (ch: string) => string;
  detail: string;
  oracle: (ch: string) => string;
};

const TEMPLATES: Template[] = [
  {
    subtitle: (ch) => `把场面${ch}开缝`,
    detail:
      "第一眼近景里一件被封膜或边框框住的物件，印刷色还亮着，像假期被按了暂停。\n\n第二眼中景有一圈不肯停的纹路或数字排列，颜色从外往里拧，带着一点眩晕的耐心。\n\n第三眼远处或卡片上的简化轮廓端得太正，两点高光像在装无辜。",
    oracle: (ch) =>
      `艳色被压住，漩涡还在转，端正的那个却假装什么都没看见。世界不必摆成直角，${ch}开半寸，三张图才会互相说话。\n\n要不要也把今天这点正经，往旁边${ch}开一条缝？`,
  },
  {
    subtitle: (ch) => `斜着也能${ch}`,
    detail:
      "第一眼木纹或台面上的实体物带着反光与时间戳式的小记号，热闹被收进一个硬壳。\n\n第二眼笔触粗糙的圆环层层叠叠，底下日子像被排成一条不肯散场的队伍。\n\n第三眼平面里的器物只有极少细节，却把空白看得很紧。",
    oracle: (ch) =>
      `有人把夏天封存，有人把日历搅成涡，有人用两点眼睛值班——三种认真，互不服气。与其立正，不如承认场面已经${ch}了。\n\n这一下，要不要也允许自己斜着${ch}过去？`,
  },
  {
    subtitle: (ch) => `${ch}半寸更诚实`,
    detail:
      "第一眼封面或标签上的大字抢眼，后面却是被塑封摁扁的风景。\n\n第二眼冷暖交叠的旋涡占满画面，数字贴在下沿，像提醒你时间其实没停。\n\n第三眼极简色块端坐中央，装饰少到只剩一丁点表情。",
    oracle: (ch) =>
      `热闹、眩晕、呆萌同时在场，谁也不肯当配角。签眼不在摆正，而在承认：再正经的秩序，也经不起轻轻${ch}一下。\n\n此刻要不要把肩上那点端正，也${ch}半寸试试？`,
  },
];

function pickTemplate(signChar: string): Template {
  const code = signChar.codePointAt(0) || 0;
  return TEMPLATES[code % TEMPLATES.length]!;
}

export function buildLocalDivineFallback(
  question?: string,
  recent?: string[],
): LocalDivineResult {
  void question;
  const recentList =
    recent && recent.length > 0 ? recent : readRecentSignChars();
  const signChar = pickSignCharUniform(recentList);
  const tpl = pickTemplate(signChar);
  return {
    keyword: signChar,
    subtitle: tpl.subtitle(signChar),
    detail: tpl.detail,
    oracle: tpl.oracle(signChar),
    provider: "local",
  };
}
