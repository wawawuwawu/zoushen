const DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com";
const DEFAULT_DEEPSEEK_MODEL = "deepseek-chat";
const DEFAULT_ARK_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3";

export type AiConfig = {
  provider: "deepseek" | "doubao" | "openai" | "gemini" | "openai-compatible";
  baseUrl: string;
  apiKey: string;
  model: string;
  /** 兼容旧字段；现仅豆包直连，一般不用 */
  resolvedModel?: string;
};

/**
 * @deprecated Gemini 已停用；保留空实现以免旧引用崩掉。
 */
export function resolveGeminiConfig(): AiConfig | null {
  return null;
}

/**
 * @deprecated OpenAI 已停用；保留空实现以免旧引用崩掉。
 */
export function resolveOpenAiConfig(): AiConfig | null {
  return null;
}

/**
 * @deprecated 外部优先模型已停用，一律直连豆包。
 */
export function resolvePreferredExternalConfig(): AiConfig | null {
  return null;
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
