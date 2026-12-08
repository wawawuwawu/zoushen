import type { AiConfig } from "@/lib/aiConfig";

function formatProviderError(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  if (error.name === "AbortError" || /aborted|timeout/i.test(error.message)) {
    return "请求超时";
  }
  if (/429|quota|rate.?limit|resource.?exhausted|免费额度/i.test(error.message)) {
    return `额度/限流：${error.message}`;
  }
  return error.message || "调用失败";
}

function sameConfig(a: AiConfig, b: AiConfig) {
  return (
    a.apiKey === b.apiKey && a.model === b.model && a.baseUrl === b.baseUrl
  );
}

/**
 * 有 preferred（Gemini / OpenAI 等）时优先调用；
 * 报错、429 额度、超时后无感回退 fallback（豆包）。
 * 无 preferred 时直接跑 fallback。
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
}): Promise<T> {
  const canPrefer = !!preferred && !sameConfig(preferred, fallback);

  if (canPrefer && preferred) {
    try {
      console.info(
        `[${label}] 优先 ${preferred.provider} ${preferred.model} @ ${preferred.baseUrl}`,
      );
      return await run(preferred);
    } catch (error) {
      console.warn(
        `[${label}] ${preferred.provider} 失败/限流/超时，回退 ${fallback.provider}：${formatProviderError(error)}`,
      );
    }
  }

  console.info(
    `[${label}] ${fallback.provider} ${fallback.model} @ ${fallback.baseUrl}`,
  );
  return run(fallback);
}
