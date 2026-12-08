import { NextResponse } from "next/server";
import {
  resolveDoubaoVisionConfig,
  resolvePreferredExternalConfig,
} from "@/lib/aiConfig";
import {
  runWithPreferredProvider,
  type ProviderRunMeta,
} from "@/lib/aiProvider";
import {
  normalizeBlessingText,
  pickBlessingFallback,
} from "@/lib/heavenNoteBlessings";
import {
  buildHeavenNoteSystemPrompt,
  buildHeavenNoteUserPrompt,
  type HeavenNotePeriod,
} from "@/lib/heavenNotePrompt";
import { callChatCompletions } from "@/lib/openaiCompatibleClient";
import { localDateKey } from "@/lib/heavenNoteStorage";

export const runtime = "nodejs";
export const maxDuration = 60;

const VISION_TIMEOUT_MS = 30_000;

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

function normalizePeriod(raw: string, fallback: HeavenNotePeriod): HeavenNotePeriod {
  const v = raw.trim().toLowerCase();
  if (v === "morning" || v === "am" || v.includes("早") || v.includes("日")) {
    return "morning";
  }
  if (v === "evening" || v === "night" || v.includes("晚") || v.includes("夜")) {
    return "evening";
  }
  return fallback;
}

function normalizeNoteText(raw: string): string {
  const cleaned = raw
    .replace(/\s+/g, "")
    .replace(/[「」『』“”"'‘’]/gu, "")
    .trim();
  const chars = Array.from(cleaned);
  if (chars.length === 0) return "";
  // 小纸条约 20–40 字；略留余量，过长时温和收束
  if (chars.length > 44) return chars.slice(0, 44).join("");
  return cleaned;
}

function extractResult(text: string, fallbackPeriod: HeavenNotePeriod) {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(extractJsonObjectText(text)) as Record<string, unknown>;
  } catch (error) {
    console.error("[heaven-note] 原始 content（解析失败）:\n", text);
    throw error instanceof Error ? error : new Error("JSON 解析失败");
  }

  const noteText = normalizeNoteText(
    pickString(parsed, ["text", "note", "纸条", "content", "message"]),
  );
  const period = normalizePeriod(
    pickString(parsed, ["period", "时段", "slot"]),
    fallbackPeriod,
  );
  let blessing = normalizeBlessingText(
    pickString(parsed, ["blessing", "小祝福", "祝福", "wish"]),
  );
  if (!blessing) {
    blessing = pickBlessingFallback(localDateKey());
  }

  if (!noteText) {
    console.error("[heaven-note] 字段不足", { keys: Object.keys(parsed) });
    throw new Error("模型返回格式不完整");
  }

  return { text: noteText, blessing, period };
}

function formatCaughtError(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  if (error.name === "AbortError" || /aborted|timeout/i.test(error.message)) {
    return "请求超时，请稍后重试";
  }
  return error.message || "小纸条生成失败，请稍后再试";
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
      console.error("[heaven-note] 无可用模型配置", message);
      return NextResponse.json({ error: message }, { status: 500 });
    }

    const formData = await request.formData();
    const photo = formData.get("photo");
    if (!(photo instanceof File) || photo.size === 0) {
      return NextResponse.json({ error: "请先拍一张或选一张照片" }, { status: 400 });
    }

    const periodRaw = String(formData.get("period") ?? "").trim().toLowerCase();
    const period: HeavenNotePeriod =
      periodRaw === "evening" || periodRaw === "night" ? "evening" : "morning";

    const buffer = Buffer.from(await photo.arrayBuffer());
    const mimeType = photo.type || "image/jpeg";
    const dataUrl = `data:${mimeType};base64,${buffer.toString("base64")}`;

    console.info(`[heaven-note] 生成小纸条 period=${period}…`);
    const startedAt = Date.now();
    const run = await runWithPreferredProvider({
      label: "heaven-note",
      preferred: preferredConfig,
      fallback,
      run: (config) =>
        callChatCompletions({
          config,
          systemPrompt: buildHeavenNoteSystemPrompt(period),
          userContent: [
            { type: "text", text: buildHeavenNoteUserPrompt(period) },
            {
              type: "image_url",
              image_url: { url: dataUrl, detail: "low" },
            },
          ],
          timeoutMs: VISION_TIMEOUT_MS,
          temperature: 0.8,
          maxTokens: 280,
          jsonMode: true,
        }),
    });
    const meta: ProviderRunMeta = run.meta;
    console.info(`[heaven-note] 耗时 ${Date.now() - startedAt}ms`);
    if (meta.fallbackFrom && meta.fallbackReason) {
      console.log(
        `[heaven-note] 最终结果 provider=${meta.provider} model=${meta.model}` +
          `（${meta.fallbackFrom} 失败后回退，原因：${meta.fallbackReason}）`,
      );
    } else {
      console.log(
        `[heaven-note] 最终结果 provider=${meta.provider} model=${meta.model}`,
      );
    }

    return NextResponse.json({
      ...extractResult(run.value, period),
      provider: meta.provider,
    });
  } catch (error) {
    const message = formatCaughtError(error) || "小纸条生成失败，请稍后再试";
    console.error("[heaven-note]", message, error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
