/** 签卡暗标：G=Gemini · D=豆包 · L=本地兜底 · O=OpenAI */
export type ModelMark = "G" | "D" | "L" | "O" | "";

export function providerToModelMark(provider?: string | null): ModelMark {
  const p = (provider || "").trim().toLowerCase();
  if (p === "gemini") return "G";
  if (p === "doubao") return "D";
  if (p === "local" || p === "fallback") return "L";
  if (p === "openai" || p === "openai-compatible") return "O";
  return "";
}

export function modelMarkLabel(mark: ModelMark) {
  if (mark === "G") return "Gemini";
  if (mark === "D") return "豆包";
  if (mark === "L") return "本地兜底";
  if (mark === "O") return "OpenAI";
  return "";
}
