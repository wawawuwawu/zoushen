import type { AiConfig } from "@/lib/aiConfig";
import type { ChatContentPart } from "@/lib/openaiCompatibleClient";

const DEFAULT_NATIVE_BASE =
  "https://generativelanguage.googleapis.com/v1beta";

/** 404 时按序尝试；首个为配置模型（默认 gemini-2.5-flash） */
const MODEL_FALLBACKS = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-flash-latest",
] as const;

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

function parseDataUrl(url: string): { mimeType: string; data: string } | null {
  const match = url.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (!match) return null;
  return { mimeType: match[1]!.trim(), data: match[2]!.trim() };
}

function toGeminiParts(userContent: string | ChatContentPart[]): GeminiPart[] {
  if (typeof userContent === "string") {
    return [{ text: userContent }];
  }

  const parts: GeminiPart[] = [];
  for (const part of userContent) {
    if (part.type === "text") {
      if (part.text) parts.push({ text: part.text });
      continue;
    }
    const parsed = parseDataUrl(part.image_url.url);
    if (!parsed) {
      throw new Error("Gemini 仅支持 data URL 图片（base64 inlineData）");
    }
    parts.push({
      inlineData: {
        mimeType: parsed.mimeType || "image/jpeg",
        data: parsed.data,
      },
    });
  }
  return parts;
}

function buildModelList(primary: string): string[] {
  const ordered = [primary, ...MODEL_FALLBACKS];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const model of ordered) {
    const name = model.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    list.push(name);
  }
  return list;
}

function nativeBaseUrl(config: AiConfig): string {
  const raw = (config.baseUrl || DEFAULT_NATIVE_BASE).replace(/\/+$/, "");
  // 旧 OpenAI 兼容路径 → 原生 v1beta
  if (/\/openai$/i.test(raw) || /\/openai\//i.test(raw)) {
    return DEFAULT_NATIVE_BASE;
  }
  if (/generativelanguage\.googleapis\.com/i.test(raw)) {
    // 允许已是 .../v1beta
    return raw.replace(/\/openai$/i, "") || DEFAULT_NATIVE_BASE;
  }
  return DEFAULT_NATIVE_BASE;
}

function extractText(payload: {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  error?: { message?: string; status?: string; code?: number };
}): string {
  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .map((p) => (typeof p.text === "string" ? p.text : ""))
    .join("")
    .trim();
  return text;
}

async function generateOnce({
  apiKey,
  baseUrl,
  model,
  systemPrompt,
  userContent,
  timeoutMs,
  temperature,
  maxTokens,
  jsonMode,
  signal,
}: {
  apiKey: string;
  baseUrl: string;
  model: string;
  systemPrompt: string;
  userContent: string | ChatContentPart[];
  timeoutMs: number;
  temperature: number;
  maxTokens: number;
  jsonMode: boolean;
  signal?: AbortSignal;
}): Promise<string> {
  const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const body: Record<string, unknown> = {
    contents: [
      {
        role: "user",
        parts: toGeminiParts(userContent),
      },
    ],
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens,
      ...(jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  if (systemPrompt.trim()) {
    body.systemInstruction = {
      parts: [{ text: systemPrompt }],
    };
  }

  console.info(`[gemini] POST generateContent model=${model} @ ${baseUrl}`);

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  const raw = await response.text();
  let payload: {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
    error?: { message?: string; status?: string; code?: number };
  };

  try {
    payload = JSON.parse(raw) as typeof payload;
  } catch {
    const preview = raw.slice(0, 600);
    console.error(
      `[gemini] 非 JSON 响应 HTTP ${response.status} model=${model}`,
      preview,
    );
    throw new Error(
      `HTTP ${response.status}：Gemini 返回非 JSON：${preview || "(空)"}`,
    );
  }

  if (!response.ok) {
    const message =
      payload.error?.message ||
      `模型请求失败（HTTP ${response.status}${payload.error?.status ? ` / ${payload.error.status}` : ""}）`;
    console.error(
      `[gemini] API error HTTP ${response.status} model=${model}`,
      message,
    );
    console.error(`[gemini] 响应正文 model=${model}:`, raw.slice(0, 1200));
    throw new Error(
      response.status === 429
        ? `HTTP 429 额度/限流：${message}`
        : `HTTP ${response.status}：${message}`,
    );
  }

  const text = extractText(payload);
  if (!text) {
    console.error(
      `[gemini] 无文本候选 model=${model}`,
      JSON.stringify(payload).slice(0, 800),
    );
    throw new Error("Gemini 未返回内容（请检查 API Key、模型名或配额）");
  }

  return text;
}

/**
 * Google 原生 generateContent：
 * - URL: /v1beta/models/{model}:generateContent?key=...
 * - 图片：inlineData base64
 * - 404 时自动尝试 gemini-2.0-flash / gemini-flash-latest
 */
export async function callGeminiGenerateContent({
  config,
  systemPrompt,
  userContent,
  timeoutMs,
  temperature = 0.7,
  maxTokens = 500,
  jsonMode = true,
}: {
  config: AiConfig;
  systemPrompt: string;
  userContent: string | ChatContentPart[];
  timeoutMs: number;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}): Promise<{ text: string; model: string }> {
  const controller = new AbortController();
  const timer =
    timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

  const baseUrl = nativeBaseUrl(config);
  const models = buildModelList(config.model || MODEL_FALLBACKS[0]);
  const errors: string[] = [];
  const startedAt = Date.now();
  /** 单个模型短超时：总预算 18s 时约 9s/模，尽快失败把时间留给豆包 */
  const perModelCapMs =
    timeoutMs > 0
      ? Math.min(10_000, Math.max(6_000, Math.floor(timeoutMs * 0.5)))
      : 10_000;

  try {
    for (let i = 0; i < models.length; i++) {
      const model = models[i]!;
      const elapsed = Date.now() - startedAt;
      const remain =
        timeoutMs > 0 ? Math.max(0, timeoutMs - elapsed) : perModelCapMs;
      if (timeoutMs > 0 && remain < 3_000) {
        throw new Error(
          `HTTP 408：Gemini 预算耗尽（已试 ${errors.length} 个模型）`,
        );
      }
      const attemptMs =
        timeoutMs > 0 ? Math.min(perModelCapMs, remain) : perModelCapMs;
      const attemptController = new AbortController();
      const onParentAbort = () => attemptController.abort();
      if (timeoutMs > 0) {
        controller.signal.addEventListener("abort", onParentAbort, {
          once: true,
        });
      }
      const attemptTimer = setTimeout(
        () => attemptController.abort(),
        attemptMs,
      );
      try {
        const text = await generateOnce({
          apiKey: config.apiKey,
          baseUrl,
          model,
          systemPrompt,
          userContent,
          timeoutMs: attemptMs,
          temperature,
          maxTokens,
          jsonMode,
          signal: attemptController.signal,
        });
        console.info(`[gemini] 成功 model=${model}`);
        return { text, model };
      } catch (error) {
        const reason =
          error instanceof Error ? error.message : String(error);
        errors.push(`${model}: ${reason}`);
        const is404 = /HTTP 404/i.test(reason);
        const isAbort =
          (error instanceof Error && error.name === "AbortError") ||
          /aborted|timeout|408/i.test(reason);
        const hasNext = i < models.length - 1;
        if (is404 && hasNext) {
          console.warn(
            `[gemini] model=${model} 返回 404，尝试下一模型 ${models[i + 1]}`,
          );
          continue;
        }
        if (isAbort && hasNext && remain - attemptMs > 4_000) {
          console.warn(
            `[gemini] model=${model} 超时/中断，尚有预算，试下一模型 ${models[i + 1]}`,
          );
          continue;
        }
        // 429/401 等或已无下一模型：立刻交给上层回退豆包
        throw error instanceof Error ? error : new Error(reason);
      } finally {
        clearTimeout(attemptTimer);
        if (timeoutMs > 0) {
          controller.signal.removeEventListener("abort", onParentAbort);
        }
      }
    }

    throw new Error(
      `Gemini 全部模型失败：${errors.join(" | ") || "未知错误"}`,
    );
  } catch (error) {
    if (error instanceof Error) {
      console.error("[gemini] 调用失败", error.message, error.cause ?? "");
    } else {
      console.error("[gemini] 调用失败", error);
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
