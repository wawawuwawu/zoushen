import { pickSignCharUniform, readRecentSignChars } from "@/lib/signCharPick";

/**
 * 仅在 /api/divine 彻底失败时使用的本地兜底签。
 * 本地看不到照片，禁止写死木纹/圆环/器物等具体穿帮物象；
 * 只给抽象、有质感、可套任意画面的文学底。五段空行版式仍兼容存储。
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
      "近处有一件不肯完全交代自己的东西，光落在边沿，像故意留了半句。\n\n中间那帧把注意力拧得很紧，颜色与轮廓互相抢戏，却谁也不肯先下场。\n\n更远一点，空白反而站得最稳，像在等你承认：有些事不必一次看全。",
    oracle: (ch) =>
      `三帧各自认真，又互相不服气。与其硬拼成完整答案，不如允许场面${ch}开半寸——看不清的地方，往往才是活的。\n\n要不要也把今天这点端正，往旁边${ch}开一条缝？`,
  },
  {
    subtitle: (ch) => `斜着也能${ch}`,
    detail:
      "画面里有动静停在半途，像话说到一半被风吹偏了方向。\n\n另一处细节不肯整齐排队，边角比中心更热闹，秩序因此有了缝。\n\n最后一帧把沉默摆得很正，正到你怀疑它是不是在装没事。",
    oracle: (ch) =>
      `热闹、偏斜、装没事同时在场，谁也不肯当配角。签眼不在摆正，而在承认：再正经的秩序，也经不起轻轻${ch}一下。\n\n这一下，要不要也允许自己斜着${ch}过去？`,
  },
  {
    subtitle: (ch) => `${ch}半寸更诚实`,
    detail:
      "有物在场，却不急着证明自己是什么；材质与影子先说话，名字反而后到。\n\n反差藏在第二帧：冷的更冷，暖的更暖，中间那条线被故意画歪。\n\n第三帧收得很紧，像把多余解释都滤掉，只剩一点不肯散场的余味。",
    oracle: (ch) =>
      `看不清全貌并不可耻；有时诚实就是承认：眼前这点不确定，比强行命名更接近真相。签眼落在${ch}——不是逃，是给场面留气口。\n\n此刻要不要把肩上那点端正，也${ch}半寸试试？`,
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
