import { pickSignCharUniform, readRecentSignChars } from "@/lib/signCharPick";

/**
 * 仅在 /api/divine 彻底失败时使用的本地兜底签。
 * 签眼从完整 50 字库均匀抽取（避开近期），不再死磕少数几个字。
 */
export type LocalDivineResult = {
  keyword: string;
  subtitle: string;
  detail: string;
  oracle: string;
  provider: "local";
};

function buildLines(signChar: string): Omit<LocalDivineResult, "provider"> {
  return {
    keyword: signChar,
    subtitle: `轻轻${signChar}一下`,
    detail:
      "第一眼近处物事还停在原位，光线没有催促。\n\n第二眼角落里有一点未收的细节，安静待着。\n\n第三眼远一点的空处留着余地，不必立刻填满。",
    oracle: `此刻不必急着定论。物还在，光还在，问句也可以先放一放。\n\n要不要也把眼前这件事轻轻${signChar}一下？`,
  };
}

export function buildLocalDivineFallback(
  question?: string,
  recent?: string[],
): LocalDivineResult {
  void question;
  const recentList =
    recent && recent.length > 0 ? recent : readRecentSignChars();
  const signChar = pickSignCharUniform(recentList);
  return { ...buildLines(signChar), provider: "local" };
}
