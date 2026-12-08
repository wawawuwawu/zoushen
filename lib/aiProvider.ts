import type { AiConfig } from "@/lib/aiConfig";

export type ProviderLabel = "gemini" | "doubao" | "openai" | "deepseek" | string;

export type ProviderRunMeta = {
  /** 最终实际生成用的 provider */
  provider: ProviderLabel;
  model: string;
  /** 若发生回退：原先尝试的 provider */
  fallbackFrom?: ProviderLabel;
  /** 若发生回退：失败原因（含 429 / 超时等） */
  fallbackReason?: string;
};

export type ProviderRunResult<T> = {
  value: T;
  meta: ProviderRunMeta;
};

export function formatProviderError(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  if (error.name === "AbortError" || /aborted|timeout/i.test(error.message)) {
    return "请求超时";
  }
  if (/429|quota|rate.?limit|resource.?exhausted|免费额度/i.test(error.message)) {
    return `额度/限流：${error.message}`;
  }
  return error.message || "调用失败";
}

/** 对外 JSON / 日志统一成 gemini | doubao | openai … */
export function normalizeProviderLabel(provider: string): ProviderLabel {
  const p = provider.trim().toLowerCase();
  if (p === "gemini") return "gemini";
  if (p === "doubao") return "doubao";
  if (p === "openai" || p === "openai-compatible") return "openai";
  if (p === "deepseek") return "deepseek";
  return p || "unknown";
}

function sameConfig(a: AiConfig, b: AiConfig) {
  return (
    a.apiKey === b.apiKey && a.model === b.model && a.baseUrl === b.baseUrl
  );
}

function metaFromConfig(
  config: AiConfig,
  extra?: Pick<ProviderRunMeta, "fallbackFrom" | "fallbackReason">,
): ProviderRunMeta {
  return {
    provider: normalizeProviderLabel(config.provider),
    model: config.resolvedModel || config.model,
    ...extra,
  };
}

/**
 * 有 preferred（Gemini / OpenAI 等）时优先调用；
 * 报错、429 额度、超时后无感回退 fallback（豆包）。
 * 返回 value + meta，便于路由日志与 JSON.provider。
 */
export async function runWithPreferredProvider<T>({
  label,
  preferred,
  fallback,
  run,
}: {
  label: string;
  preferred: AiConfig | null;
  fallback: AiConfig;
  run: (config: AiConfig) => Promise<T>;
}): Promise<ProviderRunResult<T>> {
  const canPrefer = !!preferred && !sameConfig(preferred, fallback);

  if (canPrefer && preferred) {
    try {
      console.info(
        `[${label}] 优先 ${preferred.provider} ${preferred.model} @ ${preferred.baseUrl}`,
      );
      const value = await run(preferred);
      const meta = metaFromConfig(preferred);
      console.info(
        `[${label}] 最终 provider=${meta.provider} model=${meta.model}`,
      );
      return { value, meta };
    } catch (error) {
      const reason = formatProviderError(error);
      console.warn(
        `[${label}] ${preferred.provider} 失败/限流/超时，回退 ${fallback.provider}：${reason}`,
      );
      console.info(
        `[${label}] ${fallback.provider} ${fallback.model} @ ${fallback.baseUrl}`,
      );
      const value = await run(fallback);
      const meta = metaFromConfig(fallback, {
        fallbackFrom: normalizeProviderLabel(preferred.provider),
        fallbackReason: reason,
      });
      console.info(
        `[${label}] 最终 provider=${meta.provider} model=${meta.model}` +
          `（由 ${meta.fallbackFrom} 回退，原因：${meta.fallbackReason}）`,
      );
      return { value, meta };
    }
  }

  console.info(
    `[${label}] ${fallback.provider} ${fallback.model} @ ${fallback.baseUrl}`,
  );
  const value = await run(fallback);
  const meta = metaFromConfig(fallback);
  console.info(
    `[${label}] 最终 provider=${meta.provider} model=${meta.model}`,
  );
  return { value, meta };
}
