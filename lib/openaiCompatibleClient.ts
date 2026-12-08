import type { AiConfig } from "@/lib/aiConfig";
import { isVolcengineArk } from "@/lib/aiConfig";
import { callGeminiGenerateContent } from "@/lib/geminiClient";

export type ChatContentPart =
  | { type: "text"; text: string }
  | {
      type: "image_url";
      image_url: { url: string; detail?: "low" | "high" | "auto" };
    };

/**
 * 统一聊天入口：
 * - gemini → Google 原生 generateContent（含模型 404 回退链）
 * - 其余 → OpenAI 兼容 chat/completions（DeepSeek / 豆包等）
 */
export async function callChatCompletions({
  config,
  systemPrompt,
  userContent,
  timeoutMs,
  temperature = 0.7,
  maxTokens = 500,
  jsonMode = true,
  extraBody,
}: {
  config: AiConfig;
  systemPrompt: string;
  userContent: string | ChatContentPart[];
  timeoutMs: number;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  extraBody?: Record<string, unknown>;
}) {
  if (config.provider === "gemini") {
    const { text, model } = await callGeminiGenerateContent({
      config,
      systemPrompt,
      userContent,
      timeoutMs,
      temperature,
      maxTokens,
      jsonMode,
    });
    config.resolvedModel = model;
    return text;
  }

  const controller = new AbortController();
  // timeoutMs<=0：不主动 abort（仍受平台 maxDuration 约束）
  const timer =
    timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;
  const url = `${config.baseUrl}/chat/completions`;

  const body: Record<string, unknown> = {
    model: config.model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    temperature,
    max_tokens: maxTokens,
    stream: false,
    ...extraBody,
  };

  if (jsonMode) {
    body.response_format = { type: "json_object" };
  }

  if (isVolcengineArk(config.baseUrl) && !("thinking" in body)) {
    body.thinking = { type: "disabled" };
  }

  try {
    console.info(
      `[chat] POST ${config.model} @ ${config.baseUrl} | provider=${config.provider} | timeout=${timeoutMs > 0 ? `${timeoutMs}ms` : "off"}`,
    );

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: timeoutMs > 0 ? controller.signal : undefined,
    });

    const raw = await response.text();
    let payload: {
      error?: { message?: string; code?: string | number; type?: string };
      choices?: Array<{ message?: { content?: string | null } }>;
    };

    try {
      payload = JSON.parse(raw) as typeof payload;
    } catch {
      const preview = raw.slice(0, 240);
      console.error("[chat] 非 JSON 响应", response.status, preview);
      throw new Error(
        raw
          ? `模型接口返回非 JSON（HTTP ${response.status}）：${preview}`
          : `模型接口空响应（HTTP ${response.status}）`,
      );
    }

    if (!response.ok) {
      const message =
        payload.error?.message ||
        `模型请求失败（HTTP ${response.status}${payload.error?.code ? ` / ${payload.error.code}` : ""}）`;
      console.error("[chat] API error", response.status, message);
      console.error("[chat] 响应正文:", raw.slice(0, 1200));
      // 带上 HTTP 状态，便于上层识别 429 额度并回退豆包
      throw new Error(
        response.status === 429
          ? `HTTP 429 额度/限流：${message}`
          : `HTTP ${response.status}：${message}`,
      );
    }

    const content = payload.choices?.[0]?.message?.content?.trim();
    if (!content) {
      console.error("[chat] 无文本候选", JSON.stringify(payload).slice(0, 400));
      throw new Error("模型未返回内容（请检查 API Key、模型名或配额）");
    }

    return content;
  } catch (error) {
    if (error instanceof Error) {
      console.error("[chat] 调用失败", error.message, error.cause ?? "");
    } else {
      console.error("[chat] 调用失败", error);
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
