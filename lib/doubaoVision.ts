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

const VISION_SYSTEM = `你是画面素描员。
每张图必须同时写出：①核心主体（最显眼的主角）；②主体旁的边缘细节/配角/光影。
${buildAngelNumberVisionHint()}
禁止修饰发挥、象征、占卜、心理与情绪。禁止 Markdown。只输出 JSON。`;

/**
 * 用豆包视觉模型描述三帧：主体 + 边缘细节。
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
      text: [
        "下面按顺序给出三张照片。",
        "每张图输出不超过 40 字的客观素描：先写核心主体，再写旁边的边缘细节/光影/小物。",
        "若清晰看见 111/1111/222/333/444/555/666/777/888/999 等连续叠数，如实写入素描。",
        "禁止比喻、解释、推断与情绪词。",
        '只返回 JSON：{"frames":["素描一","素描二","素描三"]}',
      ].join("\n"),
    },
  ];

  images.forEach((image, index) => {
    userContent.push({
      type: "text",
      text: `第${index + 1}张`,
    });
    userContent.push({
      type: "image_url",
      image_url: {
        url: `data:${image.mimeType};base64,${image.data}`,
        detail: "low",
      },
    });
  });

  const raw = await callChatCompletions({
    config,
    systemPrompt: VISION_SYSTEM,
    userContent,
    timeoutMs,
    temperature: 0.15,
    maxTokens: 180,
    jsonMode: true,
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
