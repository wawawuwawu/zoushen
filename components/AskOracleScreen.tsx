"use client";

import { useEffect, useRef, useState } from "react";
import {
  OracleCard,
  displayKeyword,
  type OracleCardData,
} from "@/components/OracleCard";
import {
  addHistoryRecord,
  countHistoryRecords,
  deleteHistoryRecord,
  fileToDataUrl,
  formatHistoryTime,
  listHistoryRecords,
  type HistoryRecord,
} from "@/lib/historyDb";
import { saveAskMemory } from "@/lib/askMemory";
import { compressImageToJpeg } from "@/lib/compressImage";
import { parseOracleLayers } from "@/lib/oracleLayers";
import { shareOrPreviewOracleCard } from "@/lib/shareOracle";
import { splashUrl, WAIT_SPLASH_SRC } from "@/lib/splashPool";
import { trackSilent } from "@/lib/statsClient";
import { buildLocalDivineFallback } from "@/lib/localDivineFallback";
import {
  modelMarkLabel,
  providerToModelMark,
} from "@/lib/modelMark";
import {
  readRecentSignChars,
  rememberSignChar,
} from "@/lib/signCharPick";

const MAX_OFFERINGS = 3;
/** 略短于 Vercel maxDuration=60 */
const DIVINE_TIMEOUT_MS = 58_000;
/** 仅保留很短底噪，不再人为空等 8 秒 */
const WAIT_MIN_MS = 1_600;
const LOADING_SRC = splashUrl(WAIT_SPLASH_SRC);
const SLOT_HINTS = ["第一眼", "第二眼", "第三眼"] as const;
const WAIT_STATUS_STEPS = [
  { afterMs: 0, text: "正在细看三张照片…" },
  { afterMs: 4_000, text: "正在把画面串成线索…" },
  { afterMs: 10_000, text: "正在请示天意…" },
  { afterMs: 18_000, text: "签文还在路上，再等片刻…" },
] as const;

type AskOracleScreenProps = {
  prologueDone?: boolean;
  onOpenChuchiao?: () => void;
};

type Offering = {
  id: string;
  url: string;
  file: File;
};

type DivineResult = {
  keyword: string;
  subtitle?: string;
  oracle: string;
  detail: string;
  /** gemini / doubao / local / openai */
  provider?: string;
};

type Phase = "idle" | "loading" | "result";
type Screen = "oracle" | "history";

function glueTrailingPunctuation(text: string) {
  return text.replace(
    /([^\s。．.？?！!…])([。．.？?！!…]+)/gu,
    "$1\u2060$2",
  );
}

export function AskOracleScreen({
  prologueDone = true,
  onOpenChuchiao,
}: AskOracleScreenProps) {
  const [slots, setSlots] = useState<(Offering | null)[]>([null, null, null]);
  const [question, setQuestion] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [screen, setScreen] = useState<Screen>("oracle");
  const [result, setResult] = useState<DivineResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [historyRecords, setHistoryRecords] = useState<HistoryRecord[]>([]);
  const [historyCount, setHistoryCount] = useState(0);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(
    null,
  );
  const [resultCreatedAt, setResultCreatedAt] = useState<number>(Date.now());
  const [resultImages, setResultImages] = useState<string[]>([]);
  const [sharePreviewUrl, setSharePreviewUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [waitMediaFailed, setWaitMediaFailed] = useState(false);
  const [waitStatus, setWaitStatus] = useState<string>(WAIT_STATUS_STEPS[0].text);
  const slotsRef = useRef(slots);
  const albumInputRef = useRef<HTMLInputElement>(null);
  const slotInputRefs = useRef<Array<HTMLInputElement | null>>([
    null,
    null,
    null,
  ]);

  slotsRef.current = slots;

  useEffect(() => {
    return () => {
      slotsRef.current.forEach((item) => {
        if (item) URL.revokeObjectURL(item.url);
      });
    };
  }, []);

  useEffect(() => {
    void refreshHistoryCount();
  }, []);

  async function refreshHistoryCount() {
    try {
      setHistoryCount(await countHistoryRecords());
    } catch {
      setHistoryCount(0);
    }
  }

  async function openHistory() {
    try {
      const rows = await listHistoryRecords();
      setHistoryRecords(rows);
      setHistoryCount(rows.length);
      setExpandedHistoryId(null);
      setScreen("history");
    } catch (err) {
      setError(err instanceof Error ? err.message : "打开旧签失败");
    }
  }

  async function handleDeleteHistory(id: string) {
    const confirmed = window.confirm("确定删除这张旧签？删除后无法恢复。");
    if (!confirmed) return;

    try {
      await deleteHistoryRecord(id);
      const rows = await listHistoryRecords();
      setHistoryRecords(rows);
      setHistoryCount(rows.length);
      if (expandedHistoryId === id) setExpandedHistoryId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除旧签失败");
    }
  }

  async function handleShareCard(data: OracleCardData) {
    if (sharing) return;
    setSharing(true);
    setError(null);
    try {
      await shareOrPreviewOracleCard(data, {
        filename: `走神签-${data.keyword || "身边"}.png`,
        onPreview: (dataUrl) => setSharePreviewUrl(dataUrl),
      });
      trackSilent("share_save");
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成签卡失败");
    } finally {
      setSharing(false);
    }
  }

  const orderedOfferings =
    slots.length === MAX_OFFERINGS &&
    slots.every((item): item is Offering => item !== null)
      ? slots
      : null;
  const canDivine =
    orderedOfferings !== null && phase === "idle" && !compressing;

  async function makeOffering(file: File): Promise<Offering> {
    // 三图问卜：再压一档，优先缩短上传与看图耗时
    const compressed = await compressImageToJpeg(file, {
      maxSide: 640,
      quality: 0.58,
    });
    return {
      id: `${compressed.name}-${compressed.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
      url: URL.createObjectURL(compressed),
      file: compressed,
    };
  }

  async function fillSlotFromFile(
    slotIndex: number,
    fileList: FileList | null,
  ) {
    const file = fileList?.[0];
    if (!file || (!file.type.startsWith("image/") && file.type)) return;

    setCompressing(true);
    setError(null);

    try {
      const next = await makeOffering(file);
      setSlots((prev) => {
        const copy = [...prev];
        const old = copy[slotIndex];
        if (old) URL.revokeObjectURL(old.url);
        copy[slotIndex] = next;
        return copy;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "图片处理失败");
    } finally {
      setCompressing(false);
    }
  }

  function removeOffering(slotIndex: number) {
    setSlots((prev) => {
      const copy = [...prev];
      const target = copy[slotIndex];
      if (target) URL.revokeObjectURL(target.url);
      copy[slotIndex] = null;
      return copy;
    });
    setError(null);
  }

  /** 点槽位直接唤起相机；失败时短提示，引导改用相册 */
  function openSlotCamera(slotIndex: number) {
    if (compressing) return;
    const input = slotInputRefs.current[slotIndex];
    if (!input) {
      setError("暂时无法打开相机，请改用「从相册选取」");
      return;
    }
    try {
      input.click();
    } catch {
      setError("暂时无法打开相机，请改用「从相册选取」");
    }
  }

  async function fillFromAlbum(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;

    const emptyIndexes = slots
      .map((item, index) => (item ? -1 : index))
      .filter((index) => index >= 0);

    if (emptyIndexes.length === 0) return;

    const picked = Array.from(fileList)
      .filter((file) => file.type.startsWith("image/") || !file.type)
      .slice(0, emptyIndexes.length);

    if (picked.length === 0) return;

    setCompressing(true);
    setError(null);

    try {
      const created = await Promise.all(picked.map((file) => makeOffering(file)));
      setSlots((prev) => {
        const copy = [...prev];
        created.forEach((item, offset) => {
          const target = emptyIndexes[offset];
          if (target === undefined) return;
          const old = copy[target];
          if (old) URL.revokeObjectURL(old.url);
          copy[target] = item;
        });
        return copy;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "照片压缩失败");
    } finally {
      setCompressing(false);
    }
  }

  async function askOracle() {
    if (!orderedOfferings || phase !== "idle") return;

    setPhase("loading");
    setError(null);
    setResult(null);
    setWaitMediaFailed(false);
    setWaitStatus(WAIT_STATUS_STEPS[0].text);

    const startedAt = Date.now();
    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      DIVINE_TIMEOUT_MS,
    );
    const statusTimers = WAIT_STATUS_STEPS.slice(1).map((step) =>
      window.setTimeout(() => setWaitStatus(step.text), step.afterMs),
    );

    /** 默认必须走真实 /api/divine；只有彻底失败才本地兜底 */
    let usedLocalFallback = false;
    let apiErrorMessage = "";

    try {
      const formData = new FormData();
      formData.append("question", question.trim());
      const recentSignChars = readRecentSignChars();
      formData.append("recentSignChars", JSON.stringify(recentSignChars));
      saveAskMemory(question.trim());
      orderedOfferings.forEach((item, index) => {
        formData.append("photos", item.file, `photo-${index + 1}.jpg`);
      });

      console.info(
        `[divine] 开始请求 /api/divine photos=${orderedOfferings.length} recent=[${recentSignChars.join("")}]`,
      );
      const response = await fetch("/api/divine", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      const raw = await response.text();
      let data: (DivineResult & { error?: string }) | null = null;
      try {
        data = JSON.parse(raw) as DivineResult & { error?: string };
      } catch {
        throw new Error(
          raw
            ? `服务器返回非 JSON（HTTP ${response.status}）：${raw.slice(0, 180)}`
            : `接收失败（HTTP ${response.status}，空响应）`,
        );
      }

      if (!response.ok) {
        throw new Error(data.error || `接收指引失败（HTTP ${response.status}）`);
      }

      if (!data.keyword || !data.oracle || !data.detail) {
        throw new Error("指引格式不完整");
      }

      const provider =
        typeof data.provider === "string" && data.provider.trim()
          ? data.provider.trim()
          : "doubao";
      console.info(
        `[divine] /api/divine 成功 provider=${provider} elapsed=${Date.now() - startedAt}ms`,
      );

      const createdAt = Date.now();
      const images = await Promise.all(
        orderedOfferings.map((item) => fileToDataUrl(item.file)),
      );

      const elapsed = Date.now() - startedAt;
      if (elapsed < WAIT_MIN_MS) {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, WAIT_MIN_MS - elapsed);
        });
      }

      setResult({
        keyword: data.keyword,
        subtitle: data.subtitle?.trim() || undefined,
        oracle: data.oracle,
        detail: data.detail,
        provider,
      });
      setResultCreatedAt(createdAt);
      setResultImages(images);
      setPhase("result");
      rememberSignChar(data.keyword);
      trackSilent("divine_success");

      try {
        await addHistoryRecord({
          createdAt,
          deity: "",
          question: question.trim(),
          images,
          keyword: data.keyword,
          subtitle: data.subtitle?.trim() || undefined,
          detail: data.detail,
          oracle: data.oracle,
          provider,
        });
        await refreshHistoryCount();
      } catch (saveError) {
        console.error("[history]", saveError);
      }
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        apiErrorMessage = `请求超时（${DIVINE_TIMEOUT_MS / 1000}秒）`;
      } else if (err instanceof Error) {
        apiErrorMessage = err.message;
      } else {
        apiErrorMessage = "接收指引失败";
      }
      console.warn(
        `[divine] /api/divine 失败，启用本地兜底签：${apiErrorMessage}`,
      );
      usedLocalFallback = true;

      const fallback = buildLocalDivineFallback(
        question.trim(),
        readRecentSignChars(),
      );
      const createdAt = Date.now();
      let images: string[] = [];
      try {
        images = await Promise.all(
          orderedOfferings.map((item) => fileToDataUrl(item.file)),
        );
      } catch {
        images = [];
      }

      const elapsed = Date.now() - startedAt;
      if (elapsed < WAIT_MIN_MS) {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, WAIT_MIN_MS - elapsed);
        });
      }

      setResult({
        keyword: fallback.keyword,
        subtitle: fallback.subtitle,
        oracle: fallback.oracle,
        detail: fallback.detail,
        provider: "local",
      });
      setResultCreatedAt(createdAt);
      setResultImages(images);
      setError(`天意线路不稳（${apiErrorMessage}），已用本地轻签 · L`);
      setPhase("result");
      rememberSignChar(fallback.keyword);
      trackSilent("divine_success");

      try {
        await addHistoryRecord({
          createdAt,
          deity: "",
          question: question.trim(),
          images,
          keyword: fallback.keyword,
          subtitle: fallback.subtitle,
          detail: fallback.detail,
          oracle: fallback.oracle,
          provider: "local",
        });
        await refreshHistoryCount();
      } catch (saveError) {
        console.error("[history]", saveError);
      }
    } finally {
      window.clearTimeout(timeoutId);
      statusTimers.forEach((id) => window.clearTimeout(id));
      if (usedLocalFallback) {
        console.info("[divine] 本轮结果 provider=local（fallback）");
      }
    }
  }

  function askAnother() {
    slots.forEach((item) => {
      if (item) URL.revokeObjectURL(item.url);
    });
    setSlots([null, null, null]);
    setQuestion("");
    setResult(null);
    setResultImages([]);
    setError(null);
    setPhase("idle");
  }

  function SharePreviewOverlay() {
    if (!sharePreviewUrl) return null;

    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-[var(--zs-paper)] px-4 pt-10 pb-8">
        <p className="select-none mb-5 px-2 text-center text-[14px] leading-6 tracking-[0.08em] text-[var(--zs-ink-soft)]">
          若系统分享菜单未弹出，可长按下方图片保存到相册
        </p>
        <div className="min-h-0 flex-1 overflow-auto">
          <img
            src={sharePreviewUrl}
            alt="签卡预览"
            className="mx-auto w-full max-w-sm border border-[#d9cfc3]"
          />
        </div>
        <button
          type="button"
          onClick={() => setSharePreviewUrl(null)}
          className="mt-5 border border-[rgba(255,255,255,0.45)] bg-[var(--zs-accent)] py-3 text-[14px] tracking-[0.22em] text-[var(--zs-accent-ink)]"
        >
          关闭预览
        </button>
      </div>
    );
  }

  if (!prologueDone && phase === "idle" && screen === "oracle") {
    return <main className="ask-shrine-page relative mx-auto h-full w-full max-w-md" />;
  }

  if (screen === "history") {
    return (
      <>
        <main className="relative mx-auto flex min-h-full w-full max-w-md flex-col px-4 pt-10 pb-10">
          <div className="relative z-[45] mb-6 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setScreen("oracle")}
              className="text-[14px] tracking-[0.16em] text-[var(--zs-ink-soft)]"
            >
              返回
            </button>
            <h1 className="text-[16px] tracking-[0.2em] text-[var(--zs-ink)]">旧签</h1>
            {onOpenChuchiao ? (
              <button
                type="button"
                onClick={onOpenChuchiao}
                className="min-w-[2.5rem] text-right text-[14px] tracking-[0.2em] text-[var(--zs-accent)]"
              >
                出窍 · 识神
              </button>
            ) : (
              <span className="w-10" />
            )}
          </div>

          {historyRecords.length === 0 ? (
            <p className="mt-20 text-center text-[14px] tracking-[0.12em] text-[var(--zs-ink-mute)]">
              还没有旧签。先去拍三样东西吧。
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {historyRecords.map((record) => {
                const expanded = expandedHistoryId === record.id;
                const seal = displayKeyword(record.keyword);

                return (
                  <article
                    key={record.id}
                    className="border border-[rgba(255,255,255,0.55)] bg-white px-3.5 py-3.5"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedHistoryId(expanded ? null : record.id)
                      }
                      className="w-full text-left"
                    >
                      <div className="flex w-full items-center gap-3">
                        <div className="flex shrink-0 gap-1">
                          {record.images.slice(0, 3).map((image, index) => (
                            <div
                              key={`${record.id}-${index}`}
                              className="h-11 w-[33px] shrink-0 overflow-hidden rounded-sm border border-[rgba(30,58,95,0.12)]"
                            >
                              <img
                                src={image}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            </div>
                          ))}
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
                          <span className="truncate text-[12px] tracking-[0.04em] text-[var(--zs-ink-mute)]">
                            {formatHistoryTime(record.createdAt)}
                          </span>
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="zs-kai inline-flex h-8 min-w-8 shrink-0 items-center justify-center border border-[var(--zs-danger)] px-1.5 text-[16px] font-medium leading-none text-[#2C2621]">
                              {seal}
                            </span>
                            {record.subtitle?.trim() ? (
                              <span className="zs-kai truncate text-[12px] font-normal tracking-[0.12em] text-[var(--zs-danger)]">
                                {record.subtitle.trim()}
                              </span>
                            ) : record.deity ? (
                              <span className="truncate text-[12px] tracking-[0.1em] text-[#7D7060]/70">
                                {record.deity}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </button>

                    {expanded ? (
                      <div className="mt-4 border-t border-[rgba(30,58,95,0.1)] pt-4">
                        <OracleCard
                          data={{
                            deity: record.deity,
                            createdAt: record.createdAt,
                            question: record.question,
                            keyword: record.keyword,
                            subtitle: record.subtitle,
                            detail: record.detail,
                            oracle: record.oracle,
                            images: record.images,
                            provider: record.provider,
                          }}
                        />
                        <div className="mt-4 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            disabled={sharing}
                            onClick={() =>
                              void handleShareCard({
                                deity: record.deity,
                                createdAt: record.createdAt,
                                question: record.question,
                                keyword: record.keyword,
                                subtitle: record.subtitle,
                                detail: record.detail,
                                oracle: record.oracle,
                                images: record.images,
                                provider: record.provider,
                              })
                            }
                            className="text-[12px] tracking-[0.12em] text-[var(--zs-ink-soft)] transition active:opacity-70 disabled:opacity-40"
                          >
                            {sharing ? "生成中…" : "存签 / 分享"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteHistory(record.id)}
                            className="text-[12px] tracking-[0.12em] text-[#b08978] transition active:opacity-70"
                          >
                            删除这张旧签
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </main>
        <SharePreviewOverlay />
      </>
    );
  }

  if (phase === "loading") {
    return (
      <main className="zs-wait-screen" aria-busy="true" aria-label="正在生成签文">
        {!waitMediaFailed ? (
          <img
            src={LOADING_SRC}
            alt=""
            className="zs-wait-media"
            decoding="async"
            draggable={false}
            onError={() => setWaitMediaFailed(true)}
          />
        ) : (
          <div className="zs-wait-placeholder" aria-hidden="true" />
        )}
        <p className="zs-wait-status" role="status">
          {waitStatus}
        </p>
      </main>
    );
  }

  if (phase === "result" && result) {
    const resultCardData: OracleCardData = {
      deity: "",
      createdAt: resultCreatedAt,
      question: question.trim(),
      keyword: result.keyword,
      subtitle: result.subtitle,
      detail: result.detail,
      oracle: result.oracle,
      images: resultImages,
      provider: result.provider,
    };
    const layers = parseOracleLayers(result.detail, result.oracle);
    const sealText = displayKeyword(result.keyword);
    const subtitle = (result.subtitle || "").trim();
    const resultMark = providerToModelMark(result.provider);

    return (
      <>
        <main className="relative z-20 mx-auto flex min-h-full w-full max-w-md flex-col gap-4 px-5 pt-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
          {/* 签头：自然高度，不超过 110px */}
          <header className="flex max-h-[110px] items-start justify-between gap-3 overflow-hidden">
            <div className="min-w-0 shrink">
              <button
                type="button"
                onClick={() => void openHistory()}
                className="text-left text-[12px] tracking-[0.14em] text-[var(--zs-ink-soft)] transition active:opacity-70"
              >
                旧签{historyCount > 0 ? ` · ${historyCount}` : ""}
              </button>
              <p className="mt-1 flex items-center gap-1.5 text-[12px] tracking-[0.06em] text-[var(--zs-ink-mute)]">
                <span>{formatHistoryTime(resultCreatedAt)}</span>
                {resultMark ? (
                  <span
                    className="oracle-model-mark"
                    style={{ color: "rgba(255,255,255,0.42)" }}
                    title={modelMarkLabel(resultMark)}
                    aria-label={`生成：${modelMarkLabel(resultMark)}`}
                  >
                    · {resultMark}
                  </span>
                ) : null}
              </p>
            </div>
            <div className="flex max-h-[110px] shrink-0 items-start gap-2 overflow-hidden zs-pixel">
              <h1 className="m-0 text-[55px] font-medium leading-none text-[var(--zs-ink)]">
                {sealText}
              </h1>
              {subtitle ? (
                <p
                  className="m-0 max-h-[96px] overflow-hidden text-[12px] leading-[1.2] tracking-[0.12em] text-[var(--zs-accent)]"
                  style={{ writingMode: "vertical-rl" }}
                  aria-label={`诗眼：${subtitle}`}
                >
                  {subtitle}
                </p>
              ) : null}
            </div>
          </header>

          {/* 签文卡片：紧跟签头（外层 gap-4 ≈ 16px） */}
          <div className="w-full border border-[rgba(255,255,255,0.55)] bg-white px-4 py-4">
            {question.trim() ? (
              <p className="mb-3 text-[12px] tracking-[0.04em] text-[#7D7060]">
                所问：{question.trim()}
              </p>
            ) : null}

            <div className="text-left">
              {layers.kind === "layered" ? (
                <>
                  <div className="oracle-eye-lines">
                    {layers.scenes.map((line, index) => (
                      <p
                        key={`scene-${index}`}
                        className="oracle-card-prose text-[14px] leading-[1.75] tracking-[0.02em] text-[#3D342C]"
                        style={{
                          marginBottom:
                            index < layers.scenes.length - 1 ? 14 : 0,
                        }}
                      >
                        {glueTrailingPunctuation(line)}
                      </p>
                    ))}
                  </div>
                  {layers.thread ? (
                    <p className="oracle-card-prose mt-3 text-[14px] leading-[1.8] tracking-[0.02em] text-[#5C4F42]">
                      {glueTrailingPunctuation(layers.thread)}
                    </p>
                  ) : null}
                  {layers.insight ? (
                    <p className="oracle-card-prose mt-4 text-[14px] leading-[1.85] tracking-[0.02em] text-[#2C2621]">
                      {glueTrailingPunctuation(layers.insight)}
                    </p>
                  ) : null}
                  {layers.closing ? (
                    <p className="oracle-card-prose mt-3 text-[14px] leading-[1.8] tracking-[0.03em] text-[#2C2621]">
                      {glueTrailingPunctuation(layers.closing)}
                    </p>
                  ) : null}
                </>
              ) : (
                <div className="space-y-3">
                  {(layers.paragraphs.length > 0
                    ? layers.paragraphs
                    : [result.detail, result.oracle].filter(Boolean)
                  ).map((paragraph, index) => (
                    <p
                      key={`p-${index}`}
                      className={[
                        "oracle-card-prose text-[14px] leading-[1.85] tracking-[0.02em]",
                        index === 0
                          ? "text-[#3D342C]"
                          : index === 1
                            ? "text-[#5C4F42]"
                            : "text-[#2C2621]",
                      ].join(" ")}
                    >
                      {glueTrailingPunctuation(paragraph)}
                    </p>
                  ))}
                </div>
              )}
            </div>

            {resultImages.length > 0 ? (
              <div className="mt-5 grid grid-cols-3 gap-2">
                {resultImages.slice(0, 3).map((image, index) => (
                  <div
                    key={`thumb-${index}`}
                    className="aspect-[3/4] overflow-hidden rounded border border-[rgba(30,58,95,0.12)]"
                  >
                    <img
                      src={image}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </div>
                ))}
              </div>
            ) : null}

            <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[10px] tracking-[0.28em] text-[#7D7060]/70">
              <span>走神 · 神藏身边</span>
              {resultMark ? (
                <span
                  className="oracle-model-mark"
                  title={modelMarkLabel(resultMark)}
                  aria-label={`生成：${modelMarkLabel(resultMark)}`}
                >
                  · {resultMark}
                </span>
              ) : null}
            </p>
          </div>

        </main>

        <div className="ask-float-dock ask-float-dock--result" data-html2canvas-ignore>
          <div className="ask-float-capsule ask-float-capsule--stretch">
            <button
              type="button"
              disabled={sharing}
              onClick={() => void handleShareCard(resultCardData)}
              className="ask-float-capsule__action ask-float-capsule__action--grow"
            >
              {sharing ? "生成中…" : "存图 / 分享"}
            </button>
          </div>
          <button
            type="button"
            onClick={askAnother}
            aria-label="再拍三样"
            className="ask-float-primary is-ready"
          >
            <span className="ask-float-primary__glyph ask-float-primary__glyph--sm">
              再拍
            </span>
          </button>
        </div>
        <SharePreviewOverlay />
      </>
    );
  }

  const offeringsCount = slots.filter(Boolean).length;

  return (
    <>
      <main className="ask-shrine-page relative mx-auto h-full w-full max-w-md">
        <div className="ask-shrine-stage flex flex-col" aria-label="身边三物">
          <div className="ask-offering-dock">
            <section className="ask-offering-compact" aria-label="三眼选图">
              <div className="ask-slot-row">
                {SLOT_HINTS.map((hint, index) => {
                  const item = slots[index];

                  if (item) {
                    return (
                      <div
                        key={hint}
                        className="ask-slot ask-slot--filled relative overflow-hidden"
                      >
                        <img
                          src={item.url}
                          alt={hint}
                          className="h-full w-full object-cover object-center"
                        />
                        <span className="ask-slot-badge">{hint}</span>
                        <button
                          type="button"
                          aria-label={`删除${hint}`}
                          onClick={() => removeOffering(index)}
                          className="ask-slot-remove"
                        >
                          ×
                        </button>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={hint}
                      type="button"
                      disabled={compressing}
                      aria-label={`${hint}，拍照`}
                      className={[
                        "ask-slot ask-slot--empty",
                        compressing ? "is-busy" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => openSlotCamera(index)}
                    >
                      <span className="ask-slot-label">{hint}</span>
                      <span className="ask-slot-hint" aria-hidden="true">
                        <svg
                          className="ask-slot-camera-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M4.5 8.2h2.1l1.2-2.1h8.4l1.2 2.1h2.1c1 0 1.8.8 1.8 1.8v8.2c0 1-.8 1.8-1.8 1.8H4.5c-1 0-1.8-.8-1.8-1.8V10c0-1 .8-1.8 1.8-1.8Z" />
                          <circle cx="12" cy="13.2" r="3.2" />
                        </svg>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="ask-actions-tail">
                <div className="ask-album-row">
                  <button
                    type="button"
                    disabled={compressing || offeringsCount >= MAX_OFFERINGS}
                    onClick={() => albumInputRef.current?.click()}
                    className="ask-album-btn"
                  >
                    从相册选取
                  </button>
                </div>

                <input
                  type="text"
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  maxLength={120}
                  placeholder="想问老天奶的事（选填）"
                  className="ask-question-field"
                />

                <button
                  type="button"
                  disabled={!canDivine}
                  onClick={() => void askOracle()}
                  className={[
                    "ask-divine-btn",
                    canDivine ? "is-ready" : "is-wait",
                  ].join(" ")}
                >
                  请教天意
                </button>

                {error ? <p className="ask-error">{error}</p> : null}
              </div>
            </section>
          </div>
        </div>

        {/* 每槽独立唤起相机；相册入口另开，无 capture，避免中间选择层 */}
        {SLOT_HINTS.map((hint, index) => (
          <input
            key={`slot-camera-${hint}`}
            ref={(node) => {
              slotInputRefs.current[index] = node;
            }}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(event) => {
              void fillSlotFromFile(index, event.target.files);
              event.target.value = "";
            }}
          />
        ))}
        <input
          ref={albumInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            void fillFromAlbum(event.target.files);
            event.target.value = "";
          }}
        />
      </main>
    </>
  );
}
