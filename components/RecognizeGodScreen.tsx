"use client";

import {
  Component,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import {
  GodCodexCard,
  sealForPolarity,
  type GodCodexCardData,
} from "@/components/GodCodexCard";
import { GodSketchHint } from "@/components/GodSketchHint";
import { compressImageToJpeg } from "@/lib/compressImage";
import {
  addGodCodexRecord,
  countGodCodexRecords,
  deleteGodCodexRecord,
  listGodCodexRecords,
  type GodCodexRecord,
  type GodPolarity,
} from "@/lib/godCodexDb";
import { fileToDataUrl, formatHistoryTime } from "@/lib/historyDb";
import type { SubjectBox } from "@/lib/portraitFocus";
import { shareOrPreviewGodCodex } from "@/lib/shareGodCodex";
import { trackSilent } from "@/lib/statsClient";

const RECOGNIZE_TIMEOUT_MS = 55_000;

type Phase = "idle" | "loading" | "result";
type Screen = "main" | "history";

type RecognizeResult = {
  polarity: GodPolarity;
  god_name: string;
  appearance_clue: string;
  duty: string;
  reminder: string;
  subject_box?: SubjectBox;
};

class RecognizeGodErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[recognize-god] render crash", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="recognize-god-page relative mx-auto flex min-h-[100dvh] w-full flex-col items-center justify-center bg-transparent px-6">
          <p className="text-center text-[15px] tracking-[0.12em] text-[var(--zs-ink)]">
            识神页暂时走神了
          </p>
          <p className="mt-3 text-center text-[13px] tracking-[0.08em] text-[var(--zs-ink-soft)]">
            存图或展示出了点岔子，卡片数据还在。可点下方重试，或改用截屏。
          </p>
          <button
            type="button"
            className="mt-6 border border-[var(--zs-accent)] bg-[var(--zs-accent)] px-6 py-2.5 text-[14px] tracking-[0.18em] text-[var(--zs-accent-ink)]"
            onClick={() => this.setState({ hasError: false })}
          >
            重试
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

function RecognizeGodScreenInner() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [screen, setScreen] = useState<Screen>("main");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [result, setResult] = useState<RecognizeResult | null>(null);
  const [resultImage, setResultImage] = useState("");
  const [resultCreatedAt, setResultCreatedAt] = useState(Date.now());
  const [error, setError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [sharePreviewUrl, setSharePreviewUrl] = useState<string | null>(null);
  const [shareHint, setShareHint] = useState<string | null>(null);
  const [historyCount, setHistoryCount] = useState(0);
  const [historyRecords, setHistoryRecords] = useState<GodCodexRecord[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const albumInputRef = useRef<HTMLInputElement>(null);
  const resultCardRef = useRef<HTMLDivElement>(null);
  const historyCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    void refreshCount();
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function refreshCount() {
    try {
      setHistoryCount(await countGodCodexRecords());
    } catch {
      setHistoryCount(0);
    }
  }

  async function openHistory() {
    try {
      setHistoryRecords(await listGodCodexRecords());
      setExpandedId(null);
      setScreen("history");
    } catch (err) {
      setError(err instanceof Error ? err.message : "打开图鉴失败");
    }
  }

  async function handlePick(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setError(null);
    setCompressing(true);
    try {
      const compressed = await compressImageToJpeg(file, {
        maxSide: 1024,
        quality: 0.7,
      });
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const url = URL.createObjectURL(compressed);
      setPreviewUrl(url);
      setPhotoFile(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "图片处理失败");
    } finally {
      setCompressing(false);
    }
  }

  function clearPhoto() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPhotoFile(null);
  }

  async function recognize() {
    if (!photoFile) {
      setError("请先拍一张或选一张照片");
      return;
    }
    setError(null);
    setPhase("loading");

    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      RECOGNIZE_TIMEOUT_MS,
    );

    try {
      const formData = new FormData();
      formData.append("photo", photoFile);

      const response = await fetch("/api/recognize-god", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
      const raw = await response.text();
      let data: RecognizeResult & { error?: string };
      try {
        data = JSON.parse(raw) as RecognizeResult & { error?: string };
      } catch {
        throw new Error(
          raw
            ? `服务器返回非 JSON（HTTP ${response.status}）：${raw.slice(0, 180)}`
            : `识神失败（HTTP ${response.status}）`,
        );
      }
      if (!response.ok) {
        throw new Error(data.error || `识神失败（HTTP ${response.status}）`);
      }
      if (
        !data.god_name ||
        !data.appearance_clue ||
        !data.duty ||
        !data.reminder ||
        (data.polarity !== "white" && data.polarity !== "black")
      ) {
        throw new Error("图鉴格式不完整");
      }

      const createdAt = Date.now();
      const image = await fileToDataUrl(photoFile);
      setResult({
        polarity: data.polarity,
        god_name: data.god_name,
        appearance_clue: data.appearance_clue,
        duty: data.duty,
        reminder: data.reminder,
        ...(data.subject_box ? { subject_box: data.subject_box } : {}),
      });
      setResultImage(image);
      setResultCreatedAt(createdAt);
      setPhase("result");

      try {
        await addGodCodexRecord({
          createdAt,
          polarity: data.polarity,
          god_name: data.god_name,
          appearance_clue: data.appearance_clue,
          duty: data.duty,
          reminder: data.reminder,
          image,
          ...(data.subject_box ? { subject_box: data.subject_box } : {}),
        });
        await refreshCount();
      } catch (saveError) {
        console.error("[god-codex]", saveError);
      }
    } catch (err) {
      const soft = "天机信号有点弱，再拍一次或轻点重试";
      let message = soft;
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        message = soft;
      } else if (err instanceof Error && err.message.trim()) {
        message = err.message.trim();
      }
      setError(message);
      setPhase("idle");
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  function resetForAnother() {
    clearPhoto();
    setResult(null);
    setResultImage("");
    setError(null);
    setPhase("idle");
  }

  async function handleShare(
    data: GodCodexCardData,
    element: HTMLElement | null | undefined,
  ) {
    if (!element) {
      setError("卡片尚未就绪，请稍后再试");
      return;
    }
    // 不清空 result / resultImage，避免导出失败时卡片消失
    setSharing(true);
    setError(null);
    setShareHint("正在生成可保存的图片…");
    try {
      const mode = await shareOrPreviewGodCodex({
        element,
        card: data,
        godName: data.god_name,
        filename: `走神识神-${data.god_name}.png`,
        onPreview: (url) => {
          setSharePreviewUrl(url);
          setShareHint("长按下方图片即可保存到相册或转发给好友");
        },
      });
      if (mode.mode === "share") {
        setShareHint("已打开系统分享；也可长按预览图保存");
      } else if (mode.mode === "cancelled") {
        setShareHint("已取消系统分享；可长按预览图保存");
      }
      trackSilent("share_save");
    } catch (err) {
      console.error("[recognize-god] share failed", err);
      // 绝不重置 phase/result
      setError(
        err instanceof Error
          ? `存图失败：${err.message}。请改用手机截屏`
          : "存图失败，请改用手机截屏",
      );
      setShareHint("原卡片仍在，可直接截屏保存");
    } finally {
      setSharing(false);
    }
  }

  async function handleDelete(id: string) {
    const confirmed = window.confirm("确定删除这张图鉴？删除后无法恢复。");
    if (!confirmed) return;
    try {
      await deleteGodCodexRecord(id);
      setHistoryRecords((prev) => prev.filter((item) => item.id !== id));
      setExpandedId((prev) => (prev === id ? null : prev));
      await refreshCount();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  }

  function SharePreviewOverlay() {
    if (!sharePreviewUrl) return null;
    return (
      <div className="fixed inset-0 z-50 flex w-full max-w-[100vw] flex-col bg-[rgba(30,58,95,0.35)] px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <p className="mb-5 px-2 text-center text-[14px] leading-6 tracking-[0.08em] text-[var(--zs-ink-soft)]">
          {shareHint || "长按下方图片保存到相册；关闭后原卡片仍在"}
        </p>
        <div className="min-h-0 w-full flex-1 overflow-auto">
          <img
            src={sharePreviewUrl}
            alt="图鉴预览"
            className="mx-auto w-full max-w-sm border border-[rgba(255,255,255,0.45)] bg-white"
            onError={() => {
              // 不关 overlay、不清卡片，只提示
              setShareHint("预览图异常，请关闭后改用手机截屏保存原卡片");
              setError("预览图损坏，请改用截屏");
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setSharePreviewUrl(null);
            setShareHint(null);
          }}
          className="mt-4 w-full border border-[rgba(255,255,255,0.45)] bg-[var(--zs-accent)] py-2.5 text-[14px] tracking-[0.22em] text-[var(--zs-accent-ink)]"
        >
          关闭
        </button>
      </div>
    );
  }

  if (screen === "history") {
    return (
      <>
        <main className="recognize-god-page relative mx-auto flex min-h-[100dvh] w-full flex-col bg-transparent px-4 pt-14 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
          <div className="mb-6 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setScreen("main")}
              className="text-[14px] tracking-[0.16em] text-[var(--zs-ink-soft)]"
            >
              返回
            </button>
            <h1 className="text-[16px] tracking-[0.2em] text-[var(--zs-ink)]">
              神明图鉴
            </h1>
            <span className="w-10" />
          </div>

          {historyRecords.length === 0 ? (
            <p className="mt-20 text-center text-[14px] tracking-[0.12em] text-[var(--zs-ink-mute)]">
              还没有图鉴。先去识一位吧。
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {historyRecords.map((record) => {
                const expanded = expandedId === record.id;
                return (
                  <article
                    key={record.id}
                    className="border border-[rgba(255,255,255,0.55)] bg-white px-3.5 py-3.5"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId(expanded ? null : record.id)
                      }
                      className="w-full text-left"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-14 w-[42px] shrink-0 overflow-hidden rounded-sm border border-[rgba(30,58,95,0.12)]">
                          <img
                            src={record.image}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] tracking-[0.04em] text-[rgba(30,58,95,0.55)]">
                            {formatHistoryTime(record.createdAt)}
                          </p>
                          <div className="mt-1.5 flex min-w-0 items-center gap-2">
                            <span
                              className={[
                                "zs-kai inline-flex h-8 min-w-8 shrink-0 items-center justify-center border px-1.5 text-[16px] font-medium leading-none",
                                record.polarity === "white"
                                  ? "border-[var(--zs-paper-deep)] text-[var(--zs-accent-ink)]"
                                  : "border-[var(--zs-accent)] bg-[#1E1D1B] text-[var(--zs-accent)]",
                              ].join(" ")}
                            >
                              {sealForPolarity(record.polarity)}
                            </span>
                            <span className="truncate text-[14px] tracking-[0.08em] text-[var(--zs-accent-ink)]">
                              {record.god_name}
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>

                    {expanded ? (
                      <div className="mt-4 border-t border-[rgba(30,58,95,0.12)] pt-4">
                        <GodCodexCard
                          ref={(node) => {
                            if (node) historyCardRefs.current.set(record.id, node);
                            else historyCardRefs.current.delete(record.id);
                          }}
                          motion="static"
                          data={{
                            createdAt: record.createdAt,
                            polarity: record.polarity,
                            god_name: record.god_name,
                            appearance_clue: record.appearance_clue,
                            duty: record.duty,
                            reminder: record.reminder,
                            image: record.image,
                            ...(record.subject_box
                              ? { subject_box: record.subject_box }
                              : {}),
                          }}
                        />
                        <div className="god-codex-actions mt-4 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            disabled={sharing}
                            onClick={() =>
                              void handleShare(
                                {
                                  createdAt: record.createdAt,
                                  polarity: record.polarity,
                                  god_name: record.god_name,
                                  appearance_clue: record.appearance_clue,
                                  duty: record.duty,
                                  reminder: record.reminder,
                                  image: record.image,
                                  ...(record.subject_box
                                    ? { subject_box: record.subject_box }
                                    : {}),
                                },
                                historyCardRefs.current.get(record.id),
                              )
                            }
                            className="text-[12px] tracking-[0.12em] text-[rgba(30,58,95,0.7)] disabled:opacity-40"
                          >
                            {sharing ? "生成中…" : "存图 / 分享"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(record.id)}
                            className="text-[12px] tracking-[0.12em] text-[var(--zs-danger)]"
                          >
                            删除这张图鉴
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
      <main className="recognize-god-page relative mx-auto flex h-[100dvh] max-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden bg-transparent px-6">
        <p className="max-w-[16rem] break-words text-center text-[14px] leading-[1.75] tracking-[0.12em] text-[var(--zs-ink)]">
          正在拨开烟火气，辨认真身……
        </p>
        <p className="mt-4 text-[12px] tracking-[0.18em] text-[var(--zs-accent)]">
          · · ·
        </p>
      </main>
    );
  }

  if (phase === "result" && result) {
    const cardData: GodCodexCardData = {
      createdAt: resultCreatedAt,
      polarity: result.polarity,
      god_name: result.god_name,
      appearance_clue: result.appearance_clue,
      duty: result.duty,
      reminder: result.reminder,
      image: resultImage,
      ...(result.subject_box ? { subject_box: result.subject_box } : {}),
    };

    return (
      <>
        <main className="recognize-god-page relative mx-auto flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-x-hidden overflow-y-auto bg-transparent px-4 pt-8 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => void openHistory()}
            className="ask-history-badge absolute top-[3.15rem] right-4 z-20 transition active:opacity-80"
          >
            图鉴{historyCount > 0 ? ` · ${historyCount}` : ""}
          </button>
          <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center overflow-x-hidden overflow-y-auto pt-12">
            <GodCodexCard
              ref={resultCardRef}
              motion="live"
              data={cardData}
              className="w-full max-w-full shrink-0"
            />
          </div>
          <div className="god-codex-actions mt-3 grid shrink-0 grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={sharing}
              onClick={() => void handleShare(cardData, resultCardRef.current)}
              className="border border-[rgba(255,255,255,0.45)] bg-white py-2 text-[14px] tracking-[0.22em] text-[var(--zs-accent-ink)] disabled:opacity-40"
            >
              {sharing ? "生成中…" : "存图 / 分享"}
            </button>
            <button
              type="button"
              onClick={resetForAnother}
              className="border border-[var(--zs-accent)] bg-[var(--zs-accent)] py-2 text-[14px] tracking-[0.22em] text-[var(--zs-accent-ink)]"
            >
              再识一位
            </button>
          </div>
        </main>
        <SharePreviewOverlay />
      </>
    );
  }

  return (
    <main className="recognize-god-page relative mx-auto flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-hidden bg-transparent px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <button
        type="button"
        onClick={() => void openHistory()}
        className="ask-history-badge absolute top-[3.15rem] right-4 z-20 transition active:opacity-80"
      >
        图鉴{historyCount > 0 ? ` · ${historyCount}` : ""}
      </button>

      <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center px-2 pt-14">
        <p className="zs-kai mx-auto mb-5 w-full max-w-[18rem] break-words px-1 text-center text-[16px] leading-[1.75] tracking-[0.08em] text-[var(--zs-ink)]">
          拍一张人物或动物
          <br />
          识别ta体内住着哪尊烟火神明
        </p>

        {previewUrl ? (
          <div className="relative aspect-[3/4] w-[min(58%,12rem)] max-w-full overflow-hidden rounded-lg border border-[rgba(255,255,255,0.55)]">
            <img
              src={previewUrl}
              alt=""
              className="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={clearPhoto}
              className="absolute top-1.5 right-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-[rgba(30,58,95,0.72)] text-[12px] text-white"
            >
              ×
            </button>
          </div>
        ) : (
          <div className="flex w-full max-w-[16rem] flex-col items-center gap-2.5">
            <GodSketchHint />
            <button
              type="button"
              disabled={compressing}
              onClick={() => cameraInputRef.current?.click()}
              className="w-full border border-[var(--zs-accent)] bg-[var(--zs-accent)] py-3 text-[14px] tracking-[0.18em] text-[var(--zs-accent-ink)] disabled:opacity-50"
            >
              {compressing ? "处理中…" : "拍照识神"}
            </button>
            <button
              type="button"
              disabled={compressing}
              onClick={() => albumInputRef.current?.click()}
              className="w-full border border-[rgba(255,255,255,0.55)] bg-white py-3 text-[14px] tracking-[0.18em] text-[var(--zs-accent-ink)] disabled:opacity-50"
            >
              从相册选取
            </button>
          </div>
        )}

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(event) => {
            void handlePick(event.target.files);
            event.target.value = "";
          }}
        />
        <input
          ref={albumInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            void handlePick(event.target.files);
            event.target.value = "";
          }}
        />

        {previewUrl ? (
          <button
            type="button"
            disabled={compressing}
            onClick={() => void recognize()}
            className="mt-6 w-full max-w-[16rem] border border-[var(--zs-accent)] bg-[var(--zs-accent)] py-3 text-[14px] tracking-[0.22em] text-[var(--zs-accent-ink)] disabled:opacity-40"
          >
            辨认真身
          </button>
        ) : null}

        {error ? (
          <p className="mt-4 max-w-[18rem] text-center text-[12px] tracking-[0.06em] text-[var(--zs-danger)]">
            {error}
          </p>
        ) : null}
        {shareHint && !sharePreviewUrl ? (
          <p className="mt-3 max-w-[18rem] text-center text-[12px] tracking-[0.06em] text-[var(--zs-ink-soft)]">
            {shareHint}
          </p>
        ) : null}
      </div>
    </main>
  );
}

export function RecognizeGodScreen() {
  return (
    <RecognizeGodErrorBoundary>
      <RecognizeGodScreenInner />
    </RecognizeGodErrorBoundary>
  );
}
