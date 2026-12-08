import { NextResponse } from "next/server";
import {
  resolveDoubaoVisionConfig,
  resolvePreferredExternalConfig,
} from "@/lib/aiConfig";
import { runWithPreferredProvider } from "@/lib/aiProvider";
import {
  buildRecognizeGodSystemPrompt,
  buildRecognizeGodUserPrompt,
} from "@/lib/recognizeGodPrompt";
import { stripSectionPrefix } from "@/lib/godCodexText";
import { normalizeSubjectBox, type SubjectBox } from "@/lib/portraitFocus";
import { callChatCompletions } from "@/lib/openaiCompatibleClient";

export const runtime = "nodejs";
export const maxDuration = 60;

const VISION_TIMEOUT_MS = 35_000;

export type RecognizeGodResult = {
  polarity: "white" | "black";
  god_name: string;
  appearance_clue: string;
  duty: string;
  reminder: string;
  subject_box?: SubjectBox;
};

function stripCodeFence(text: string) {
  let raw = text.trim();
  raw = raw.replace(/^```(?:json|JSON)?\s*/u, "").replace(/\s*```$/u, "");
  return raw.trim();
}

function extractJsonObjectText(text: string) {
  const cleaned = stripCodeFence(text);
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first === -1 || last === -1 || last <= first) {
    throw new Error("未找到 JSON 对象");
  }
  return cleaned.slice(first, last + 1);
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function normalizePolarity(raw: string): "white" | "black" {
  const v = raw.trim().toLowerCase();
  if (
    v === "white" ||
    v === "昼" ||
    v === "白" ||
    v === "白神" ||
    v === "昼神" ||
    v === "白魔法" ||
    v.includes("light") ||
    v.includes("yang")
  ) {
    return "white";
  }
  if (
    v === "black" ||
    v === "夜" ||
    v === "黑" ||
    v === "黑神" ||
    v === "夜神" ||
    v === "黑魔法" ||
    v.includes("dark") ||
    v.includes("yin")
  ) {
    return "black";
  }
  // 未标明时随机，维持约一半
  return Math.random() < 0.5 ? "white" : "black";
}

function normalizeGodName(raw: string): string {
  const cleaned = raw.replace(/\s+/g, "").trim();
  if (!cleaned) return "";
  const chars = Array.from(cleaned);
  if (chars.length > 10) return chars.slice(0, 10).join("");
  return cleaned;
}

/** 仅清理空白与前缀，绝不按字数硬切、绝不强行补句号 */
function cleanOracleField(raw: string): string {
  return stripSectionPrefix(raw.replace(/\s+/g, "").trim());
}

function extractResult(text: string): RecognizeGodResult {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(extractJsonObjectText(text)) as Record<string, unknown>;
  } catch (error) {
    console.error("[recognize-god] 原始 content（解析失败）:\n", text);
    throw error instanceof Error ? error : new Error("JSON 解析失败");
  }

  const polarity = normalizePolarity(
    pickString(parsed, ["polarity", "阵营", "side", "aspect"]),
  );
  const god_name = normalizeGodName(
    pickString(parsed, ["god_name", "godName", "name", "封号", "神明"]),
  );
  const appearance_clue = pickString(parsed, [
    "appearance_clue",
    "appearanceClue",
    "past_life",
    "pastLife",
    "前世故事",
    "看相",
    "clue",
  ]);
  const duty = pickString(parsed, ["duty", "神职", "job"]);
  const reminder = pickString(parsed, [
    "reminder",
    "见神启示",
    "宇宙提醒",
    "insight",
    "message",
  ]);

  if (!god_name || !appearance_clue || !duty || !reminder) {
    console.error("[recognize-god] 字段不足", {
      god_name,
      appearance_clue,
      duty,
      reminder,
      keys: Object.keys(parsed),
    });
    throw new Error("模型返回格式不完整");
  }

  const subject_box =
    normalizeSubjectBox(parsed.subject_box) ??
    normalizeSubjectBox(parsed.subjectBox) ??
    normalizeSubjectBox(parsed.bbox) ??
    normalizeSubjectBox(parsed["主体框"]);

  return {
    polarity,
    god_name,
    // 只剥标签前缀，保留模型完整收尾（禁止硬截断）
    appearance_clue: cleanOracleField(appearance_clue),
    duty: cleanOracleField(duty),
    reminder: cleanOracleField(reminder),
    ...(subject_box ? { subject_box } : {}),
  };
}

function formatCaughtError(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  if (error.name === "AbortError" || /aborted|timeout/i.test(error.message)) {
    return "请求超时，请稍后重试";
  }
  return error.message || "识神失败，请稍后再试";
}

export async function POST(request: Request) {
  try {
    const preferredConfig = resolvePreferredExternalConfig();
    const visionConfig = resolveDoubaoVisionConfig();
    const doubaoVision = "error" in visionConfig ? null : visionConfig;
    const fallback = doubaoVision ?? preferredConfig;

    if (!fallback) {
      const message =
        ("error" in visionConfig && visionConfig.error) ||
        "请先配置 GEMINI_API_KEY 或豆包 ARK_API_KEY";
      console.error("[recognize-god] 无可用模型配置", message);
      return NextResponse.json({ error: message }, { status: 500 });
    }

    const formData = await request.formData();
    const photo = formData.get("photo");
    if (!(photo instanceof File) || photo.size === 0) {
      return NextResponse.json({ error: "请先拍一张或选一张照片" }, { status: 400 });
    }

    const buffer = Buffer.from(await photo.arrayBuffer());
    const mimeType = photo.type || "image/jpeg";
    const dataUrl = `data:${mimeType};base64,${buffer.toString("base64")}`;

    console.info("[recognize-god] 识神…");
    const startedAt = Date.now();
    const run = await runWithPreferredProvider({
      label: "recognize-god",
      preferred: preferredConfig,
      fallback,
      run: (config) =>
        callChatCompletions({
          config,
          systemPrompt: buildRecognizeGodSystemPrompt(),
          userContent: [
            { type: "text", text: buildRecognizeGodUserPrompt() },
            {
              type: "image_url",
              image_url: { url: dataUrl, detail: "low" },
            },
          ],
          timeoutMs: VISION_TIMEOUT_MS,
          temperature: 0.75,
          maxTokens: 800,
          jsonMode: true,
        }),
    });
    console.info(`[recognize-god] 耗时 ${Date.now() - startedAt}ms`);
    console.log(
      `[recognize-god] 最终结果 provider=${run.meta.provider} model=${run.meta.model}` +
        (run.meta.fallbackReason
          ? `（${run.meta.fallbackFrom} 失败后回退，原因：${run.meta.fallbackReason}）`
          : ""),
    );

    return NextResponse.json({
      ...extractResult(run.value),
      provider: run.meta.provider,
    });
  } catch (error) {
    const message = formatCaughtError(error) || "识神失败，请稍后再试";
    console.error("[recognize-god]", message, error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
