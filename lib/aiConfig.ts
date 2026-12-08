const DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com";
const DEFAULT_DEEPSEEK_MODEL = "deepseek-chat";
const DEFAULT_ARK_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3";
const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_OPENAI_MODEL = "gpt-4o";
/** Google 原生 generateContent 根路径（非 OpenAI 兼容） */
const DEFAULT_GEMINI_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export type AiConfig = {
  provider: "deepseek" | "doubao" | "openai" | "gemini" | "openai-compatible";
  baseUrl: string;
  apiKey: string;
  model: string;
  /** 运行时写入：Gemini 模型链实际命中的模型名 */
  resolvedModel?: string;
};

/**
 * Google Gemini（gemini-2.5-flash 看图+写签）。
 * Key：process.env.GEMINI_API_KEY。
 * 有 Key 即返回配置；无 Key 返回 null。
 */
export function resolveGeminiConfig(): AiConfig | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
  if (!apiKey) return null;

  return {
    provider: "gemini",
    baseUrl: (
      process.env.GEMINI_BASE_URL?.trim() || DEFAULT_GEMINI_BASE_URL
    ).replace(/\/+$/, ""),
    apiKey,
    model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  };
}

/**
 * OpenAI（gpt-4o 看图+写签）。
 * Key：process.env.zoushen 优先，兼容 OPENAI_API_KEY。
 */
export function resolveOpenAiConfig(): AiConfig | null {
  const apiKey =
    process.env.zoushen?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    "";
  if (!apiKey) return null;

  return {
    provider: "openai",
    baseUrl: (
      process.env.OPENAI_BASE_URL?.trim() || DEFAULT_OPENAI_BASE_URL
    ).replace(/\/+$/, ""),
    apiKey,
    model: process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL,
  };
}

/**
 * 外部优先模型：有 GEMINI_API_KEY 用 Gemini；否则若有 OpenAI Key 用 OpenAI。
 * 都没有则返回 null，调用方走豆包。
 */
export function resolvePreferredExternalConfig(): AiConfig | null {
  return resolveGeminiConfig() ?? resolveOpenAiConfig();
}

/** DeepSeek 写签（文本） */
export function resolveDeepseekConfig(): AiConfig | { error: string } {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim() || "";
  if (!apiKey) {
    return { error: "请先在 .env.local 中填写 DEEPSEEK_API_KEY" };
  }

  return {
    provider: "deepseek",
    baseUrl: (
      process.env.DEEPSEEK_BASE_URL?.trim() || DEFAULT_DEEPSEEK_BASE_URL
    ).replace(/\/+$/, ""),
    apiKey,
    model:
      process.env.DEEPSEEK_MODEL?.trim() ||
      process.env.AI_MODEL_NAME?.trim() ||
      DEFAULT_DEEPSEEK_MODEL,
  };
}

function resolveArkCredentials():
  | { apiKey: string; baseUrl: string }
  | { error: string } {
  const apiKey =
    process.env.ARK_API_KEY?.trim() ||
    process.env.DOUBAO_API_KEY?.trim() ||
    process.env.AI_API_KEY?.trim() ||
    "";
  if (!apiKey) {
    return {
      error:
        "请先在 .env.local 中填写 ARK_API_KEY（或 DOUBAO_API_KEY / AI_API_KEY）",
    };
  }

  return {
    apiKey,
    baseUrl: (
      process.env.ARK_BASE_URL?.trim() ||
      process.env.DOUBAO_BASE_URL?.trim() ||
      DEFAULT_ARK_BASE_URL
    ).replace(/\/+$/, ""),
  };
}

/** 豆包 / 火山方舟视觉（看图） */
export function resolveDoubaoVisionConfig(): AiConfig | { error: string } {
  const creds = resolveArkCredentials();
  if ("error" in creds) {
    return {
      error: `${creds.error}（用于豆包看图）`,
    };
  }

  const model =
    process.env.ARK_VISION_ENDPOINT_ID?.trim() ||
    process.env.ARK_ENDPOINT_ID?.trim() ||
    process.env.DOUBAO_VISION_MODEL?.trim() ||
    process.env.DOUBAO_MODEL?.trim() ||
    "";

  if (!model) {
    return {
      error:
        "请先在 .env.local 中填写 ARK_ENDPOINT_ID（或 DOUBAO_VISION_MODEL）用于豆包视觉端点",
    };
  }

  return {
    provider: "doubao",
    baseUrl: creds.baseUrl,
    apiKey: creds.apiKey,
    model,
  };
}

/**
 * 豆包 / 火山方舟写签（文本）。
 * 优先 ARK_WRITE_ENDPOINT_ID；未配置时回退到 ARK_ENDPOINT_ID。
 */
export function resolveDoubaoWriteConfig(): AiConfig | { error: string } {
  const creds = resolveArkCredentials();
  if ("error" in creds) {
    return {
      error: `${creds.error}（用于豆包写签）`,
    };
  }

  const model =
    process.env.ARK_WRITE_ENDPOINT_ID?.trim() ||
    process.env.DOUBAO_WRITE_MODEL?.trim() ||
    process.env.DOUBAO_CHAT_MODEL?.trim() ||
    process.env.ARK_ENDPOINT_ID?.trim() ||
    process.env.DOUBAO_MODEL?.trim() ||
    "";

  if (!model) {
    return {
      error:
        "请先在 .env.local 中填写 ARK_WRITE_ENDPOINT_ID 或 ARK_ENDPOINT_ID（用于豆包写签）",
    };
  }

  return {
    provider: "doubao",
    baseUrl: creds.baseUrl,
    apiKey: creds.apiKey,
    model,
  };
}

/** @deprecated 请改用 resolveDoubaoWriteConfig / resolveDoubaoVisionConfig */
export function resolveAiConfig(): AiConfig | { error: string } {
  return resolveDoubaoWriteConfig();
}

export function isVolcengineArk(baseUrl: string) {
  return /ark\.cn-beijing\.volces\.com/i.test(baseUrl);
}

export function isDeepseekProvider(config: AiConfig) {
  return (
    config.provider === "deepseek" || /api\.deepseek\.com/i.test(config.baseUrl)
  );
}
