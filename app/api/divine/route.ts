import { NextResponse } from "next/server";
import {
  resolveDoubaoVisionConfig,
  resolveDoubaoWriteConfig,
  resolvePreferredExternalConfig,
  type AiConfig,
} from "@/lib/aiConfig";
import {
  runWithPreferredProvider,
  type ProviderRunMeta,
} from "@/lib/aiProvider";
import { describeThreeFrames, type FrameImage } from "@/lib/doubaoVision";
import {
  buildSystemPrompt,
  IMAGE_LABELS,
  SIGN_CHAR_POOL,
} from "@/lib/divinePrompt";
import { composeOracleStorage } from "@/lib/oracleLayers";
import {
  callChatCompletions,
  type ChatContentPart,
} from "@/lib/openaiCompatibleClient";
import {
  parseRecentSignChars,
  pickSignCharUniform,
  shuffledSignCharPool,
} from "@/lib/signCharPick";

export const runtime = "nodejs";
export const maxDuration = 60;

/** 优先单次「看图+写签」；失败再回退两步。合计贴近平台 60s。 */
const ROUTE_BUDGET_MS = 58_000;
const ONESHOT_TIMEOUT_MS = 48_000;
const VISION_TIMEOUT_MS = 28_000;
const WRITE_TIMEOUT_MS = 18_000;
const WRITE_MIN_MS = 10_000;

function buildJsonOutputLock(forcedSignChar: string) {
  const ch = forcedSignChar || "（词库单字）";
  return `
只输出一个 JSON 对象，不要 Markdown，不要代码围栏，不要前后说明。
推荐：{"signChar":"${ch}","subTitle":"五到七字短句","content":"第一眼……\\n\\n第二眼……\\n\\n第三眼……\\n\\n解读收束……\\n\\n呼应「${ch}」的轻盈问句？"}
兼容：{"title":"${ch}","subtitle":"五到七字短句","body":"第一眼……\\n\\n第二眼……\\n\\n第三眼……\\n\\n……\\n\\n……？"}
signChar 必须恰好是「${ch}」；subTitle 5–7 字；content 五段均用 \\n\\n 分隔。
前三段（第一眼/第二眼/第三眼）= 干净客观素描，每段约 30–55 字，禁情绪比喻与因果升华抢戏；至少一处角落细节；禁“先有/接着/后来”、禁三眼单换行挤在一起。
后两段（解读收束 + 轻盈问句）总篇幅须与前三段合计约 1:1：因果串联、能量张力、金句化用与天使数字彩蛋放后段；问句禁审问/催促/负面贴标签。
外应六象只作内部感应，勿在正文罗列术语。绝对禁止在字段值里出现提示词标签、括号说明、结构小标题。`;
}

const SIGN_CHAR_SET = new Set<string>(SIGN_CHAR_POOL);

type DivineResult = {
  keyword: string;
  subtitle: string;
  oracle: string;
  detail: string;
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

function looksLikeThreeEyes(parts: string[]): boolean {
  return (
    parts.length >= 3 &&
    parts[0]!.startsWith("第一眼") &&
    parts[1]!.startsWith("第二眼") &&
    parts[2]!.startsWith("第三眼")
  );
}

/**
 * 新签「三眼」：detail = 第一眼\\n\\n第二眼\\n\\n第三眼；oracle = 金句\\n\\n问句
 * 旧签四层：仍走 composeOracleStorage
 */
function splitBody(body: string): { detail: string; oracle: string } {
  const normalized = body.replace(/\r\n/g, "\n").trim();
  const byBlank = normalized
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);

  // 五段：三眼 + 金句 + 问句（现行）
  if (byBlank.length >= 5 && looksLikeThreeEyes(byBlank)) {
    return {
      detail: `${byBlank[0]!}\n\n${byBlank[1]!}\n\n${byBlank[2]!}`,
      oracle: `${byBlank[3]!}\n\n${byBlank.slice(4).join("\n\n")}`,
    };
  }

  // 兼容旧：三眼挤在一块 + 金句 + 问句
  if (byBlank.length === 3) {
    const eyeLines = byBlank[0]!
      .split(/\n+/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (looksLikeThreeEyes(eyeLines)) {
      return {
        detail: `${eyeLines[0]!}\n\n${eyeLines[1]!}\n\n${eyeLines[2]!}`,
        oracle: `${byBlank[1]!}\n\n${byBlank[2]!}`,
      };
    }
    return {
      detail: byBlank[0]!,
      oracle: `${byBlank[1]!}\n\n${byBlank[2]!}`,
    };
  }

  // 四段及以上：若前三为三眼则按新签；否则旧四层
  if (byBlank.length >= 4) {
    if (looksLikeThreeEyes(byBlank)) {
      return {
        detail: `${byBlank[0]!}\n\n${byBlank[1]!}\n\n${byBlank[2]!}`,
        oracle: byBlank.slice(3).join("\n\n"),
      };
    }
    const sceneBlock = byBlank[0]!;
    const thread = byBlank[1]!;
    const insight = byBlank.slice(2, -1).join("\n");
    const closing = byBlank[byBlank.length - 1]!;
    return composeOracleStorage({
      scenes: (() => {
        const lines = sceneBlock
          .split(/\n+/)
          .map((item) => item.trim())
          .filter(Boolean);
        if (lines.length >= 3) {
          return [lines[0]!, lines[1]!, lines[2]!];
        }
        return [sceneBlock, sceneBlock, sceneBlock];
      })(),
      thread,
      insight,
      closing,
    });
  }

  if (byBlank.length === 2) {
    return {
      detail: byBlank[0]!,
      oracle: byBlank[1]!,
    };
  }

  if (byBlank.length > 3) {
    return {
      detail: byBlank[0]!,
      oracle: byBlank.slice(1).join("\n\n"),
    };
  }

  const lines = normalized
    .split(/\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (lines.length >= 2) {
    const mid = Math.ceil(lines.length / 2);
    return {
      detail: lines.slice(0, mid).join("\n"),
      oracle: lines.slice(mid).join("\n"),
    };
  }

  const sentences = normalized
    .split(/(?<=[。！？!?])/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (sentences.length >= 2) {
    const mid = Math.ceil(sentences.length / 2);
    return {
      detail: sentences.slice(0, mid).join(""),
      oracle: sentences.slice(mid).join(""),
    };
  }

  return { detail: normalized, oracle: normalized };
}

function pickStringArray(
  obj: Record<string, unknown>,
  keys: string[],
): string[] {
  for (const key of keys) {
    const value = obj[key];
    if (Array.isArray(value)) {
      return value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }
  return [];
}

/** 优先取动词库中的 1 个汉字；否则取首字。 */
function normalizeKeyword(raw: string): string {
  const chars = Array.from(raw.replace(/\s+/g, ""));
  if (chars.length === 0) return "";
  for (const ch of chars) {
    if (SIGN_CHAR_SET.has(ch)) return ch;
  }
  return chars[0]!;
}

/** 副签：去标点空格；目标 5–7 字，过长时不硬截断以免半句。 */
function normalizeSubtitle(raw: string): string {
  const cleaned = raw
    .replace(/[「」『』“”"'‘’《》【】\[\]()（）·•、，。！？!?：:；;…—\-_/\\]/gu, "")
    .replace(/\s+/g, "")
    .trim();
  return cleaned;
}

function extractJson(text: string, forcedSignChar?: string): DivineResult {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(extractJsonObjectText(text)) as Record<string, unknown>;
  } catch (error) {
    console.error("[divine] 原始 content（解析失败）:\n", text);
    throw error instanceof Error ? error : new Error("JSON 解析失败");
  }

  const keywordRaw = pickString(parsed, [
    "signChar",
    "title",
    "keyword",
    "签眼",
    "签题",
    "标题",
    "动词",
  ]);
  const subtitleRaw = pickString(parsed, [
    "subTitle",
    "subtitle",
    "副签",
    "副题",
    "诗眼",
    "phrase",
  ]);

  let detail = pickString(parsed, ["detail", "观象", "observation"]);
  let oracle = pickString(parsed, ["oracle", "神谕", "judgment", "断语"]);
  const body = pickString(parsed, ["content", "body", "text", "签文", "正文"]);

  const scenes = pickStringArray(parsed, ["scenes", "lines", "白描"]);
  const thread = pickString(parsed, ["thread", "link", "串联", "起承转合"]);
  const insight = pickString(parsed, ["insight", "金句", "judgment_body"]);
  const closing = pickString(parsed, [
    "closing",
    "question_line",
    "问句",
    "收尾",
  ]);

  if (
    !detail &&
    !oracle &&
    scenes.length >= 3 &&
    thread &&
    (insight || closing)
  ) {
    const composed = composeOracleStorage({
      scenes: [scenes[0]!, scenes[1]!, scenes[2]!],
      thread,
      insight: insight || closing,
      closing: insight ? closing : "",
    });
    detail = composed.detail;
    oracle = composed.oracle;
  }

  if ((!detail || !oracle) && body) {
    const split = splitBody(body);
    if (!detail) detail = split.detail;
    if (!oracle) oracle = split.oracle;
  }

  if (keywordRaw && body && (!detail || !oracle)) {
    const split = splitBody(body);
    detail = detail || split.detail;
    oracle = oracle || split.oracle;
  }

  // 服务端抽定的签眼优先，杜绝模型偏爱「歇/晃」等前几字
  const forced = forcedSignChar?.trim().slice(0, 1) || "";
  const keyword = forced && SIGN_CHAR_SET.has(forced)
    ? forced
    : normalizeKeyword(keywordRaw);
  let subtitle = normalizeSubtitle(subtitleRaw);
  if (forced && subtitle && !subtitle.includes(forced)) {
    // 副签未点出签眼时，温和补进，仍保持短句
    const glued = normalizeSubtitle(`${subtitle}${forced}`);
    subtitle = glued.length <= 7 ? glued : subtitle;
  }

  if (!keyword || !detail || !oracle) {
    console.error("[divine] 原始 content（字段不足）:\n", text);
    console.error("[divine] 解析结果", {
      keyword,
      subtitle,
      detail,
      oracle,
      keys: Object.keys(parsed),
    });
    throw new Error(
      "模型返回格式不完整（需要 signChar/subTitle/content，或 keyword/detail/oracle）",
    );
  }

  return {
    keyword,
    subtitle,
    detail,
    oracle,
  };
}

function formatCaughtError(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  if (error.name === "AbortError" || /aborted|timeout/i.test(error.message)) {
    return "请求超时，请稍后重试";
  }
  const anyError = error as Error & { cause?: unknown; code?: string };
  const chunks = [anyError.message];
  if (anyError.code) chunks.push(`code=${anyError.code}`);
  if (anyError.cause instanceof Error) {
    chunks.push(`cause=${anyError.cause.message}`);
  } else if (typeof anyError.cause === "string") {
    chunks.push(`cause=${anyError.cause}`);
  }
  return chunks.join(" | ");
}

function buildWriteUserMessage(
  question: string,
  frames: [string, string, string],
  forcedSignChar: string,
) {
  return [
    question ? `所问：${question}` : "未填具体问题。",
    "以下是三帧客观描述（主体+边缘细节，由看图模型提供，请据此写签，勿再要求看图）：",
    `${IMAGE_LABELS[0]}：${frames[0]}`,
    `${IMAGE_LABELS[1]}：${frames[1]}`,
    `${IMAGE_LABELS[2]}：${frames[2]}`,
    "严格按 system：content 五段均用空行（\\n\\n）分隔——第一眼 / 第二眼 / 第三眼 / 哲理金句 / 轻盈问句；三眼须为过去—现在—未来强因果（源头伏笔→现状关口→走向契机），严禁“先有/接着/后来”、严禁三眼单换行挤在一起、严禁孤立看图说话；至少一处背景/角落细节；金句禁鸡汤爹味负面标签；问句禁审问/逼问。",
    `签眼已抽定：signChar 必须是「${forcedSignChar}」；subTitle 与问句须呼应此字。范例勿抄。只返回 JSON：signChar / subTitle / content。`,
  ].join("\n");
}

/** 单次请求：边看三图边写签，省掉「看图→写签」二次往返 */
async function divineOneShot({
  config,
  question,
  images,
  timeoutMs,
  forcedSignChar,
  poolForPrompt,
}: {
  config: AiConfig;
  question: string;
  images: FrameImage[];
  timeoutMs: number;
  forcedSignChar: string;
  poolForPrompt: string[];
}) {
  const systemPrompt = [
    buildSystemPrompt(question, forcedSignChar, poolForPrompt),
    buildJsonOutputLock(forcedSignChar),
    "你直接看着三张照片写签：先在心里记下每张图的核心主体与一处边缘细节，再写成五段 content；勿输出看图草稿，勿写「第一张图」等元话语。",
  ].join("\n");

  const userContent: ChatContentPart[] = [
    {
      type: "text",
      text: [
        question ? `所问：${question}` : "未填具体问题。",
        "三张图按顺序对应第一眼 / 第二眼 / 第三眼。",
        `签眼必须是「${forcedSignChar}」。只返回 JSON：signChar / subTitle / content。`,
      ].join("\n"),
    },
  ];

  images.forEach((image, index) => {
    userContent.push({ type: "text", text: `#${index + 1}` });
    userContent.push({
      type: "image_url",
      image_url: {
        url: `data:${image.mimeType};base64,${image.data}`,
        detail: "low",
      },
    });
  });

  return callChatCompletions({
    config,
    systemPrompt,
    userContent,
    timeoutMs,
    temperature: 0.6,
    maxTokens: 700,
    jsonMode: true,
  });
}

export async function POST(request: Request) {
  try {
    const preferredConfig = resolvePreferredExternalConfig();
    const visionConfig = resolveDoubaoVisionConfig();
    const writeConfig = resolveDoubaoWriteConfig();

    if (!preferredConfig && "error" in visionConfig) {
      console.error("[divine] 无可用模型配置", visionConfig.error);
      return NextResponse.json({ error: visionConfig.error }, { status: 500 });
    }

    const formData = await request.formData();
    const question = String(formData.get("question") ?? "").trim().slice(0, 120);
    const recentSignChars = parseRecentSignChars(
      formData.get("recentSignChars"),
    );
    const forcedSignChar = pickSignCharUniform(recentSignChars);
    const poolForPrompt = shuffledSignCharPool();
    console.info(
      `[divine] 签眼抽定 signChar=${forcedSignChar} recent=[${recentSignChars.join("")}] poolSize=${SIGN_CHAR_POOL.length}`,
    );

    const photos = formData
      .getAll("photos")
      .filter((item): item is File => item instanceof File && item.size > 0);

    if (photos.length !== 3) {
      return NextResponse.json(
        { error: "请按顺序拍满三张照片后再请示" },
        { status: 400 },
      );
    }

    const routeStartedAt = Date.now();
    const images = await Promise.all(
      photos.map(async (file) => {
        const buffer = Buffer.from(await file.arrayBuffer());
        return {
          mimeType: file.type || "image/jpeg",
          data: buffer.toString("base64"),
        };
      }),
    );

    const payloadBytes = images.reduce((n, img) => n + img.data.length, 0);
    console.info(`[divine] oneshot 看图写签… bytes≈${payloadBytes}`);

    let text = "";
    const doubaoVision = "error" in visionConfig ? null : visionConfig;
    const doubaoWrite = "error" in writeConfig ? null : writeConfig;

    const withProvider = (
      payload: DivineResult,
      meta: ProviderRunMeta,
      path: "oneshot" | "two-step",
    ) => {
      const durationMs = Date.now() - routeStartedAt;
      const provider =
        meta.provider === "gemini" ||
        meta.provider === "doubao" ||
        meta.provider === "openai"
          ? meta.provider
          : String(meta.provider || "doubao");
      if (meta.fallbackFrom && meta.fallbackReason) {
        console.log(
          `[divine] DONE path=${path} provider=${provider} model=${meta.model}` +
            ` durationMs=${durationMs}` +
            `（由 ${meta.fallbackFrom} 失败后回退，原因：${meta.fallbackReason}）`,
        );
      } else {
        console.log(
          `[divine] DONE path=${path} provider=${provider} model=${meta.model}` +
            ` durationMs=${durationMs}`,
        );
      }
      return {
        ...payload,
        provider,
        durationMs,
      };
    };

    // 1) 优先 Gemini（或 OpenAI）单次看图写签；失败/429/超时再豆包 oneshot
    const oneshotFallback = doubaoVision ?? preferredConfig;
    if (oneshotFallback) {
      try {
        const oneshotStartedAt = Date.now();
        const oneshot = await runWithPreferredProvider({
          label: "divine/oneshot",
          preferred: preferredConfig,
          fallback: oneshotFallback,
          run: (config) =>
            divineOneShot({
              config,
              question,
              images,
              timeoutMs: ONESHOT_TIMEOUT_MS,
              forcedSignChar,
              poolForPrompt,
            }),
        });
        text = oneshot.value;
        const oneshotMs = Date.now() - oneshotStartedAt;
        console.info(
          `[divine] oneshot 耗时 ${oneshotMs}ms provider=${oneshot.meta.provider}`,
        );
        return NextResponse.json(
          withProvider(
            extractJson(text, forcedSignChar),
            oneshot.meta,
            "oneshot",
          ),
        );
      } catch (oneshotError) {
        console.warn(
          "[divine] oneshot 失败，回退两步看图+写签",
          formatCaughtError(oneshotError),
        );
      }
    }

    // 2) 两步：看图 + 写签（仍优先 Gemini，再豆包）
    const visionFallback = doubaoVision ?? preferredConfig;
    const writeFallback = doubaoWrite ?? preferredConfig;
    if (!visionFallback || !writeFallback) {
      const missing =
        (!visionFallback && "缺少看图模型配置") ||
        (!writeFallback && "缺少写签模型配置") ||
        "缺少模型配置";
      return NextResponse.json({ error: missing }, { status: 500 });
    }

    console.info("[divine] fallback step1 看图…");
    const visionStartedAt = Date.now();
    const visionRun = await runWithPreferredProvider({
      label: "divine/vision",
      preferred: preferredConfig,
      fallback: visionFallback,
      run: (config) =>
        describeThreeFrames({
          config,
          images,
          timeoutMs: Math.min(
            VISION_TIMEOUT_MS,
            Math.max(12_000, ROUTE_BUDGET_MS - (Date.now() - routeStartedAt)),
          ),
        }),
    });
    const frames = visionRun.value;
    const visionMs = Date.now() - visionStartedAt;
    console.info(`[divine] 看图耗时 ${visionMs}ms provider=${visionRun.meta.provider}`);
    console.info("[divine] step1 frames:", frames);

    const writeTimeoutMs = Math.min(
      WRITE_TIMEOUT_MS,
      Math.max(WRITE_MIN_MS, ROUTE_BUDGET_MS - (Date.now() - routeStartedAt)),
    );
    console.info(
      `[divine] fallback step2 写签（timeout=${writeTimeoutMs}ms）…`,
    );
    const systemPrompt = `${buildSystemPrompt(question, forcedSignChar, poolForPrompt)}\n${buildJsonOutputLock(forcedSignChar)}`;
    try {
      const writeStartedAt = Date.now();
      const writeRun = await runWithPreferredProvider({
        label: "divine/write",
        preferred: preferredConfig,
        fallback: writeFallback,
        run: (config) =>
          callChatCompletions({
            config,
            systemPrompt,
            userContent: buildWriteUserMessage(
              question,
              frames,
              forcedSignChar,
            ),
            timeoutMs: writeTimeoutMs,
            temperature: 0.65,
            maxTokens: 650,
            jsonMode: true,
          }),
      });
      text = writeRun.value;
      const writeMs = Date.now() - writeStartedAt;
      console.info(
        `[divine] 写签耗时 ${writeMs}ms provider=${writeRun.meta.provider}`,
      );
      console.info(
        `[divine] 两步合计 ${visionMs + writeMs}ms（看图=${visionRun.meta.provider} 写签=${writeRun.meta.provider}）`,
      );
      return NextResponse.json(
        withProvider(
          extractJson(text, forcedSignChar),
          writeRun.meta,
          "two-step",
        ),
      );
    } catch (error) {
      if (text) console.error("[divine] 原始 content（最终失败）:\n", text);
      throw error;
    }
  } catch (error) {
    const message = formatCaughtError(error) || "接收指引失败，请稍后再试";
    console.error("[divine] FAIL", message, error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
