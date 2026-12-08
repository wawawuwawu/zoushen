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
/** Gemini 试探要短，避免卡满导致豆包来不及救场、前端落到 L */
const GEMINI_ONESHOT_MS = 18_000;
const DOUBAO_ONESHOT_MS = 36_000;
const VISION_TIMEOUT_MS = 22_000;
const WRITE_TIMEOUT_MS = 16_000;
const WRITE_MIN_MS = 8_000;

function buildJsonOutputLock(forcedSignChar: string) {
  const ch = forcedSignChar || "（词库单字）";
  return `
只输出一个 JSON 对象，不要 Markdown，不要代码围栏，不要前后说明。
推荐：{"signChar":"${ch}","subTitle":"有锋芒的五到七字","content":"图一具体素描……\\n\\n图二具体素描……\\n\\n图三具体素描……\\n\\n解读收束（三图反差，冷冽有余味）……\\n\\n呼应「${ch}」的问句？"}
兼容：{"title":"${ch}","subtitle":"有锋芒的五到七字","body":"素描一……\\n\\n素描二……\\n\\n素描三……\\n\\n……\\n\\n……？"}
signChar 必须恰好是「${ch}」；subTitle 5–7 字，禁「轻轻${ch}一下」万能句；content 五段均用 \\n\\n 分隔。
严禁「第一眼/第二眼/第三眼」机械开场；前三段直接写看得见的物件/生物/色彩/材质。
前三段：每段约 45–75 字；严禁「物事还在原位」「光线没有催促」等空话；禁同构排比；禁编造画面没有的东西。
后两段与前三段合计约 1:1：第 4 段约 70–120 字串联三图张力；问句禁审问/鸡汤/负面贴标签。
外应术语勿罗列。字段值里禁止提示词标签、括号说明、结构小标题。`;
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

function looksLikeLabeledEyes(parts: string[]): boolean {
  return (
    parts.length >= 3 &&
    parts[0]!.startsWith("第一眼") &&
    parts[1]!.startsWith("第二眼") &&
    parts[2]!.startsWith("第三眼")
  );
}

/** 去掉机械「第一眼/第二眼/第三眼」前缀，保留素描正文 */
function stripEyeLabel(text: string): string {
  const stripped = text
    .replace(/^第[一二三]眼[，,：:\s]*/u, "")
    .trim();
  return stripped || text.trim();
}

function normalizeSceneParagraphs(parts: string[]): [string, string, string] {
  return [
    stripEyeLabel(parts[0]!),
    stripEyeLabel(parts[1]!),
    stripEyeLabel(parts[2]!),
  ];
}

/**
 * 新签三帧素描：detail = 段1\\n\\n段2\\n\\n段3；oracle = 金句\\n\\n问句
 * 旧签四层：仍走 composeOracleStorage
 */
function splitBody(body: string): { detail: string; oracle: string } {
  const normalized = body.replace(/\r\n/g, "\n").trim();
  const byBlank = normalized
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);

  // 五段：三帧素描 + 金句 + 问句（现行；可有/无「第一眼」旧标签）
  if (byBlank.length >= 5) {
    const scenes = normalizeSceneParagraphs(byBlank);
    return {
      detail: `${scenes[0]}\n\n${scenes[1]}\n\n${scenes[2]}`,
      oracle: `${byBlank[3]!}\n\n${byBlank.slice(4).join("\n\n")}`,
    };
  }

  // 兼容旧：三眼挤在一块 + 金句 + 问句
  if (byBlank.length === 3) {
    const eyeLines = byBlank[0]!
      .split(/\n+/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (looksLikeLabeledEyes(eyeLines) || eyeLines.length >= 3) {
      const scenes = normalizeSceneParagraphs(eyeLines);
      return {
        detail: `${scenes[0]}\n\n${scenes[1]}\n\n${scenes[2]}`,
        oracle: `${byBlank[1]!}\n\n${byBlank[2]!}`,
      };
    }
    return {
      detail: byBlank[0]!,
      oracle: `${byBlank[1]!}\n\n${byBlank[2]!}`,
    };
  }

  // 四段及以上：前三当素描；否则旧四层
  if (byBlank.length >= 4) {
    if (looksLikeLabeledEyes(byBlank) || byBlank.length === 4) {
      const scenes = normalizeSceneParagraphs(byBlank);
      return {
        detail: `${scenes[0]}\n\n${scenes[1]}\n\n${scenes[2]}`,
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

  // 入库前剥掉机械「第一眼」前缀，避免签卡再显生硬模板
  const detailBlocks = detail
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (detailBlocks.length === 3) {
    const scenes = normalizeSceneParagraphs(detailBlocks);
    detail = `${scenes[0]}\n\n${scenes[1]}\n\n${scenes[2]}`;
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
    "严格按 system：content 五段空行分隔。前三段直接写对应帧的具体物件与色彩反差，禁止「第一眼/第二眼/第三眼」开场，禁止空洞排比；第 4 段冷冽串联三图张力并撑住篇幅；问句呼应签眼。",
    `签眼已抽定：signChar 必须是「${forcedSignChar}」；subTitle 禁止「轻轻${forcedSignChar}一下」。范例勿抄。只返回 JSON：signChar / subTitle / content。`,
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
    "你直接看着三张照片写签：每张图先抓住不可替换的物件、色彩与反差，再写成有密度的五段 content；勿输出看图草稿，勿写「第一张图」「第一眼」等元话语或机械标签，勿用空洞排比敷衍，勿编造画面没有的东西。",
  ].join("\n");

  const userContent: ChatContentPart[] = [
    {
      type: "text",
      text: [
        question ? `所问：${question}` : "未填具体问题。",
        "三张图按顺序对应 content 前三段素描；每段必须写进该图具体细节，直接开写，不要用「第一眼/第二眼/第三眼」。",
        `签眼必须是「${forcedSignChar}」；副签与问句要让这个字立得住。只返回 JSON：signChar / subTitle / content。`,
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

    // 1a) Gemini/OpenAI 短超时试探（失败快退，把预算留给豆包）
    let preferredFailedReason = "";
    if (preferredConfig) {
      try {
        const oneshotStartedAt = Date.now();
        console.info(
          `[divine] oneshot 试探 ${preferredConfig.provider} timeout=${GEMINI_ONESHOT_MS}ms`,
        );
        text = await divineOneShot({
          config: preferredConfig,
          question,
          images,
          timeoutMs: GEMINI_ONESHOT_MS,
          forcedSignChar,
          poolForPrompt,
        });
        const oneshotMs = Date.now() - oneshotStartedAt;
        console.info(
          `[divine] oneshot 耗时 ${oneshotMs}ms provider=${preferredConfig.provider}`,
        );
        return NextResponse.json(
          withProvider(
            extractJson(text, forcedSignChar),
            {
              provider: preferredConfig.provider,
              model: preferredConfig.resolvedModel || preferredConfig.model,
            },
            "oneshot",
          ),
        );
      } catch (preferredError) {
        preferredFailedReason = formatCaughtError(preferredError);
        console.warn(
          `[divine] ${preferredConfig.provider} oneshot 失败，改走豆包：${preferredFailedReason}`,
        );
      }
    }

    // 1b) 豆包 oneshot（主救场路径）
    if (doubaoVision) {
      try {
        const remain = Math.max(
          12_000,
          ROUTE_BUDGET_MS - (Date.now() - routeStartedAt),
        );
        const doubaoTimeout = Math.min(DOUBAO_ONESHOT_MS, remain);
        const oneshotStartedAt = Date.now();
        console.info(
          `[divine] oneshot 豆包救场 timeout=${doubaoTimeout}ms`,
        );
        text = await divineOneShot({
          config: doubaoVision,
          question,
          images,
          timeoutMs: doubaoTimeout,
          forcedSignChar,
          poolForPrompt,
        });
        const oneshotMs = Date.now() - oneshotStartedAt;
        console.info(`[divine] oneshot 耗时 ${oneshotMs}ms provider=doubao`);
        return NextResponse.json(
          withProvider(
            extractJson(text, forcedSignChar),
            {
              provider: "doubao",
              model: doubaoVision.model,
              ...(preferredFailedReason
                ? {
                    fallbackFrom: preferredConfig?.provider,
                    fallbackReason: preferredFailedReason,
                  }
                : {}),
            },
            "oneshot",
          ),
        );
      } catch (doubaoOneshotError) {
        console.warn(
          "[divine] 豆包 oneshot 失败，回退两步看图+写签",
          formatCaughtError(doubaoOneshotError),
        );
      }
    }

    // 2) 两步：看图 + 写签（不再优先 Gemini，避免再次空耗）
    const visionFallback = doubaoVision ?? preferredConfig;
    const writeFallback = doubaoWrite ?? preferredConfig;
    if (!visionFallback || !writeFallback) {
      const missing =
        (!visionFallback && "缺少看图模型配置") ||
        (!writeFallback && "缺少写签模型配置") ||
        "缺少模型配置";
      return NextResponse.json({ error: missing }, { status: 500 });
    }

    console.info("[divine] fallback step1 看图（豆包优先）…");
    const visionStartedAt = Date.now();
    const visionRun = await runWithPreferredProvider({
      label: "divine/vision",
      preferred: null,
      fallback: visionFallback,
      run: (config) =>
        describeThreeFrames({
          config,
          images,
          timeoutMs: Math.min(
            VISION_TIMEOUT_MS,
            Math.max(10_000, ROUTE_BUDGET_MS - (Date.now() - routeStartedAt)),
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
        preferred: null,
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
            maxTokens: 700,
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
          {
            ...writeRun.meta,
            ...(preferredFailedReason
              ? {
                  fallbackFrom: preferredConfig?.provider || writeRun.meta.fallbackFrom,
                  fallbackReason:
                    preferredFailedReason || writeRun.meta.fallbackReason,
                }
              : {}),
          },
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
