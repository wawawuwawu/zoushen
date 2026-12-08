/**
 * 仅在 /api/divine 彻底失败时使用的本地兜底签。
 * 不假装看过照片细节，只给轻盈留白文案；provider 固定为 local → 前端暗标 · L
 */
export type LocalDivineResult = {
  keyword: string;
  subtitle: string;
  detail: string;
  oracle: string;
  provider: "local";
};

const POOL: Array<Omit<LocalDivineResult, "provider">> = [
  {
    keyword: "缓",
    subtitle: "先缓一口气",
    detail:
      "第一眼近处物事还停在原位，光线没有催促。\n\n第二眼角落里有一点未收的细节，安静待着。\n\n第三眼远一点的空处留着余地，不必立刻填满。",
    oracle:
      "此刻不必急着定论。物还在，光还在，问句也可以先放一放。\n\n要不要先缓一口气，再回头看这三样？",
  },
  {
    keyword: "搁",
    subtitle: "往旁边轻轻搁",
    detail:
      "第一眼桌沿或手边有一件随手放着的东西。\n\n第二眼背景里有一道浅浅的分界，像门缝或窗影。\n\n第三眼画面边缘留着一点空，没有被塞满。",
    oracle:
      "有些事不必握在正中间。往旁边轻轻一搁，空隙自己会露出来。\n\n今天要不要也把一件正经事往旁边轻轻搁一搁？",
  },
  {
    keyword: "晾",
    subtitle: "把念头晾一晾",
    detail:
      "第一眼主物轮廓清楚，材质和颜色还在说话。\n\n第二眼旁边有一处不起眼的边角，光或影子停着。\n\n第三眼更远处有一点模糊的层次，像尚未收束的尾音。",
    oracle:
      "念头也有湿度。拿出来晾一晾，未必蒸发，却会轻一些。\n\n这点说不清的念头，要不要也拿到风口轻轻晾一晾？",
  },
];

export function buildLocalDivineFallback(question?: string): LocalDivineResult {
  const seed =
    (question || "").length +
    (typeof Date !== "undefined" ? Date.now() % POOL.length : 0);
  const base = POOL[Math.abs(seed) % POOL.length]!;
  return { ...base, provider: "local" };
}
