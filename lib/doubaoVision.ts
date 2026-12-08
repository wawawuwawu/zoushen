import type { AiConfig } from "@/lib/aiConfig";
import { isVolcengineArk } from "@/lib/aiConfig";
import { buildAngelNumberVisionHint } from "@/lib/angelNumbers";
import {
  callChatCompletions,
  type ChatContentPart,
} from "@/lib/openaiCompatibleClient";

export type FrameImage = {
  mimeType: string;
  data: string;
};

/** 短系统提示：单次请求同时写主体+边缘，勿拆成两次调用 */
const VISION_SYSTEM = `画面素描员。每张图一句：核心主体 + 一处边缘细节/光影。
${buildAngelNumberVisionHint()}
禁比喻、象征、占卜、情绪。只输出 JSON。`;

/**
 * 单次豆包视觉请求描述三帧（主体+边缘合在同一次调用里）。
 */
export async function describeThreeFrames({
  config,
  images,
  timeoutMs,
}: {
  config: AiConfig;
  images: FrameImage[];
  timeoutMs: number;
}): Promise<[string, string, string]> {
  if (images.length !== 3) {
    throw new Error("看图需要恰好三张照片");
  }

  const userContent: ChatContentPart[] = [
    {
      type: "text",
      text: '三张图各≤36字客观素描（主体+边缘）。叠数111–999如实记。禁情绪词。JSON：{"frames":["…","…","…"]}',
    },
  ];

  images.forEach((image, index) => {
    userContent.push({
      type: "text",
      text: `#${index + 1}`,
    });
    userContent.push({
      type: "image_url",
      image_url: {
        url: `data:${image.mimeType};base64,${image.data}`,
        detail: "low",
        image_pixel_limit: { max_pixels: 262_144 },
      },
    });
  });

  const raw = await callChatCompletions({
    config,
    systemPrompt: VISION_SYSTEM,
    userContent,
    timeoutMs,
    temperature: 0.1,
    maxTokens: 160,
    jsonMode: true,
    preferFast: true,
    extraBody: isVolcengineArk(config.baseUrl)
      ? { thinking: { type: "disabled" } }
      : undefined,
  });

  const cleaned = raw
    .trim()
    .replace(/^```(?:json|JSON)?\s*/u, "")
    .replace(/\s*```$/u, "");
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first === -1 || last <= first) {
    throw new Error("看图未返回 JSON");
  }

  const parsed = JSON.parse(cleaned.slice(first, last + 1)) as {
    frames?: unknown;
  };
  const frames = Array.isArray(parsed.frames) ? parsed.frames : [];
  const normalized = [0, 1, 2].map((i) => {
    const value = frames[i];
    return typeof value === "string" ? value.trim() : "";
  }) as [string, string, string];

  if (normalized.some((item) => !item)) {
    throw new Error("看图结果不完整");
  }

  return normalized;
}
