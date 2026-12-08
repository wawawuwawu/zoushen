/** 签卡暗标：D=豆包；历史签可能仍有 G/L/O */
export type ModelMark = "G" | "D" | "L" | "O" | "";

export function providerToModelMark(provider?: string | null): ModelMark {
  const p = (provider || "").trim().toLowerCase();
  if (p === "doubao") return "D";
  if (p === "gemini") return "G";
  if (p === "local" || p === "fallback") return "L";
  if (p === "openai" || p === "openai-compatible") return "O";
  return "";
}

export function modelMarkLabel(mark: ModelMark) {
  if (mark === "D") return "豆包";
  if (mark === "G") return "Gemini";
  if (mark === "L") return "本地兜底";
  if (mark === "O") return "OpenAI";
  return "";
}
