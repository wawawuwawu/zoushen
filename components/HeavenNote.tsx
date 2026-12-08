"use client";

import {
  Component,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ErrorInfo,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { toPng } from "html-to-image";
import {
  resolveHeavenNotePeriod,
  type HeavenNotePeriod,
} from "@/lib/heavenNotePrompt";
import { compressImageToJpeg } from "@/lib/compressImage";
import { pickBlessingFallback } from "@/lib/heavenNoteBlessings";
import { formatHeavenNoteDateStamp } from "@/lib/heavenNoteDate";
import {
  localDateKey,
  readHeavenNoteEntryPos,
  readHeavenNoteSheetOpen,
  readTodayHeavenNote,
  saveHeavenNoteEntryPos,
  saveTodayHeavenNote,
  writeHeavenNoteSheetOpen,
  type HeavenNoteEntryPos,
  type HeavenNoteRecord,
} from "@/lib/heavenNoteStorage";

type View = "closed" | "capture" | "loading" | "card";

const ENTRY_W = 44;
const ENTRY_H = 112;
const EDGE_PAD = 10;
const DEFAULT_TOP = 120;
const DEFAULT_RIGHT = 10;
const TAP_MOVE_MAX = 10;
const TAP_MS_MAX = 420;
/** 仅结果展示态：展示完成后多久才允许点遮罩收起 */
const RESULT_DISMISS_GUARD_MS = 400;
/** 打开系统相机/相册后的防穿透关闭宽限 */
const PICKER_LOCK_MS = 2500;

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("FileReader 读取失败"));
    reader.readAsDataURL(file);
  });
}

/** 外层加中文双引号；已有则不重复套 */
export function wrapHeavenNoteQuotes(text: string): string {
  const t = text.trim();
  if (!t) return "“”";
  const pairs: Array<[string, string]> = [
    ["“", "”"],
    ["「", "」"],
    ["『", "』"],
    ['"', '"'],
    ["'", "'"],
  ];
  for (const [a, b] of pairs) {
    if (t.startsWith(a) && t.endsWith(b) && t.length >= 2) return t;
  }
  return `“${t}”`;
}

function measureEntry(el: HTMLElement | null): { w: number; h: number } {
  if (!el) return { w: ENTRY_W, h: ENTRY_H };
  const r = el.getBoundingClientRect();
  return {
    w: Math.max(1, Math.min(ENTRY_W, Math.round(r.width) || ENTRY_W)),
    h: Math.max(1, Math.min(ENTRY_H, Math.round(r.height) || ENTRY_H)),
  };
}

function defaultEntryPos(size = { w: ENTRY_W, h: ENTRY_H }): HeavenNoteEntryPos {
  if (typeof window === "undefined") {
    return { left: 320, top: DEFAULT_TOP };
  }
  const vw = window.innerWidth || 375;
  return {
    left: Math.max(EDGE_PAD, vw - size.w - DEFAULT_RIGHT),
    top: DEFAULT_TOP,
  };
}

function clampPos(
  left: number,
  top: number,
  size = { w: ENTRY_W, h: ENTRY_H },
): HeavenNoteEntryPos {
  const vw = window.innerWidth || 375;
  const vh = window.visualViewport?.height || window.innerHeight || 667;
  const maxL = Math.max(0, vw - size.w);
  const maxT = Math.max(0, vh - size.h);
  return {
    left: Math.min(maxL, Math.max(0, left)),
    top: Math.min(maxT, Math.max(0, top)),
  };
}

function snapToEdge(
  pos: HeavenNoteEntryPos,
  size = { w: ENTRY_W, h: ENTRY_H },
): HeavenNoteEntryPos {
  const vw = window.innerWidth || 375;
  const mid = pos.left + size.w / 2;
  const snappedLeft =
    mid < vw / 2 ? EDGE_PAD : Math.max(EDGE_PAD, vw - size.w - EDGE_PAD);
  return clampPos(snappedLeft, pos.top, size);
}

type HeavenNoteProps = {
  visible?: boolean;
};

/** 挂到 body，避开页面 overflow:hidden / max-w 祖先把 fixed 弹层挤成窄条 */
function BodyPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

type HeavenNoteBoundaryState = { hasError: boolean };

/** 保存/渲染异常兜底，避免整页黑屏白屏 */
class HeavenNoteErrorBoundary extends Component<
  { children: ReactNode },
  HeavenNoteBoundaryState
> {
  state: HeavenNoteBoundaryState = { hasError: false };

  static getDerivedStateFromError(): HeavenNoteBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[heaven-note] render crash", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <BodyPortal>
          <div
            className="heaven-note-preview"
            role="alert"
            onClick={() => this.setState({ hasError: false })}
          >
            <div
              className="heaven-note-preview__panel"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="heaven-note-preview__title">小纸条暂时走神了</p>
              <p className="heaven-note-preview__hint">
                保存或展示出了点岔子，可改用截屏，或点下方重试
              </p>
              <button
                type="button"
                className="heaven-note-preview__back"
                onClick={() => this.setState({ hasError: false })}
              >
                重试
              </button>
            </div>
          </div>
        </BodyPortal>
      );
    }
    return this.props.children;
  }
}

function HeavenNoteInner({ visible = true }: HeavenNoteProps) {
  const [view, setView] = useState<View>("closed");
  const [record, setRecord] = useState<HeavenNoteRecord | null>(null);
  const [alreadyDrawn, setAlreadyDrawn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionHint, setActionHint] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<"share" | "save" | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"share" | "save">("save");
  const photoImgRef = useRef<HTMLImageElement>(null);
  const [pos, setPos] = useState<HeavenNoteEntryPos>(() => defaultEntryPos());
  const [dragging, setDragging] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const entryRef = useRef<HTMLButtonElement>(null);
  const viewRef = useRef<View>("closed");
  const busyRef = useRef(false);
  const resultShownAtRef = useRef(0);
  const pickerLockUntilRef = useRef(0);
  const requestIdRef = useRef(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originLeft: number;
    originTop: number;
    startAt: number;
    moved: boolean;
  } | null>(null);

  function setBusySafe(next: boolean) {
    busyRef.current = next;
    setBusy(next);
  }

  function setViewSafe(next: View) {
    viewRef.current = next;
    setView(next);
    if (next === "closed") writeHeavenNoteSheetOpen(false);
    else writeHeavenNoteSheetOpen(true);
    if (next === "card") {
      resultShownAtRef.current = Date.now();
    }
  }

  function armPickerLock() {
    pickerLockUntilRef.current = Date.now() + PICKER_LOCK_MS;
    writeHeavenNoteSheetOpen(true);
  }

  function canCloseSheet() {
    if (busyRef.current) return false;
    if (viewRef.current === "loading") return false;
    if (Date.now() < pickerLockUntilRef.current) return false;
    return true;
  }

  function restoreSheetIfNeeded() {
    const today = readTodayHeavenNote();
    if (today) setRecord(today);

    if (!readHeavenNoteSheetOpen()) return;

    // 生成进行中：保持 loading，勿打断
    if (busyRef.current || viewRef.current === "loading") {
      writeHeavenNoteSheetOpen(true);
      return;
    }

    if (today) {
      setAlreadyDrawn(true);
      setError(null);
      setBusySafe(false);
      setViewSafe("card");
      return;
    }

    // 冷启动勿强开拍摄层：系统相机返回后残留 sheet-open 会盖住主界面，像「蓝屏卡住」
    writeHeavenNoteSheetOpen(false);
  }

  useEffect(() => {
    setRecord(readTodayHeavenNote());
    const size = measureEntry(entryRef.current);
    const saved = readHeavenNoteEntryPos();
    setPos(saved ? clampPos(saved.left, saved.top, size) : defaultEntryPos(size));
    restoreSheetIfNeeded();
  }, []);

  useEffect(() => {
    const onResize = () => {
      const size = measureEntry(entryRef.current);
      setPos((p) => clampPos(p.left, p.top, size));
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        // 相机返回：延长防关闭，并恢复弹层
        armPickerLock();
        restoreSheetIfNeeded();
      }
    };
    const onPageShow = () => {
      armPickerLock();
      restoreSheetIfNeeded();
    };

    window.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  function openEntry() {
    setError(null);
    setActionHint(null);
    const existing = readTodayHeavenNote();
    if (existing?.text?.trim()) {
      setRecord(existing);
      setAlreadyDrawn(true);
      setViewSafe("card");
      return;
    }
    setAlreadyDrawn(false);
    setViewSafe("capture");
  }

  function closeAll() {
    if (!canCloseSheet()) return;
    setViewSafe("closed");
    setError(null);
    setBusySafe(false);
  }

  /** 仅结果态且展示超过 400ms 才可点遮罩收起 */
  function tryDismissResultSurface() {
    if (viewRef.current !== "card") return;
    if (Date.now() - resultShownAtRef.current < RESULT_DISMISS_GUARD_MS) return;
    if (!canCloseSheet()) return;
    closeAll();
  }

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originLeft: pos.left,
      originTop: pos.top,
      startAt: Date.now(),
      moved: false,
    };
    setDragging(true);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > TAP_MOVE_MAX || Math.abs(dy) > TAP_MOVE_MAX) {
      d.moved = true;
    }
    const size = measureEntry(e.currentTarget);
    setPos(clampPos(d.originLeft + dx, d.originTop + dy, size));
  }

  function onPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const elapsed = Date.now() - d.startAt;
    const wasTap = !d.moved && elapsed <= TAP_MS_MAX;
    dragRef.current = null;
    setDragging(false);

    if (wasTap) {
      openEntry();
      return;
    }

    const size = measureEntry(e.currentTarget);
    setPos((prev) => {
      const snapped = snapToEdge(prev, size);
      saveHeavenNoteEntryPos(snapped);
      return snapped;
    });
  }

  function openCameraPicker(e: ReactMouseEvent) {
    e.stopPropagation();
    armPickerLock();
    cameraRef.current?.click();
  }

  function openAlbumPicker(e: ReactMouseEvent) {
    e.stopPropagation();
    armPickerLock();
    albumRef.current?.click();
  }

  function onFilePicked(
    e: React.ChangeEvent<HTMLInputElement>,
    source: "camera" | "album",
  ) {
    e.stopPropagation();
    e.preventDefault();
    // 先拷出 File，再清空 input——避免某些浏览器清空后 FileList 变空
    const raw = e.target.files?.[0] ?? null;
    e.target.value = "";
    armPickerLock();
    void handlePhoto(raw, source);
  }

  async function handlePhoto(
    raw: File | null,
    source: "camera" | "album" = "album",
  ) {
    writeHeavenNoteSheetOpen(true);

    if (!raw) {
      // 取消选图或 FileList 失效：绝不关闭，也不写今日记录
      setBusySafe(false);
      setError(
        source === "camera"
          ? "没有拿到照片，请再拍一次（或改用相册）"
          : "没有拿到图片，请重新从相册选择",
      );
      setViewSafe("capture");
      return;
    }

    const requestId = ++requestIdRef.current;
    setBusySafe(true);
    setError(null);
    setViewSafe("loading");

    const period = resolveHeavenNotePeriod();
    let step = "准备";

    try {
      step = "压缩图片";
      // 小纸条保留横屏原比例，不做 3:4 竖裁
      const compressed = await compressImageToJpeg(raw, {
        portraitCover: false,
        maxSide: 1024,
        quality: 0.7,
      });
      if (requestId !== requestIdRef.current) return;

      step = "转存预览";
      const imageDataUrl = await fileToDataUrl(compressed);
      if (requestId !== requestIdRef.current) return;

      step = "请求接口";
      const formData = new FormData();
      formData.append("photo", compressed, "note.jpg");
      formData.append("period", period);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 55_000);
      let response: Response;
      try {
        response = await fetch("/api/heaven-note", {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });
      } finally {
        window.clearTimeout(timeoutId);
      }
      if (requestId !== requestIdRef.current) return;

      step = "解析结果";
      let data: {
        text?: string;
        blessing?: string;
        period?: HeavenNotePeriod;
        error?: string;
      } = {};
      try {
        data = (await response.json()) as typeof data;
      } catch {
        throw new Error(
          `接口返回不是 JSON（HTTP ${response.status}）`,
        );
      }

      const noteText = typeof data.text === "string" ? data.text.trim() : "";
      if (!response.ok || !noteText) {
        const detail =
          data.error?.trim() ||
          (!response.ok
            ? `HTTP ${response.status}`
            : "返回文案为空");
        // 失败：绝不写入「今日已抽」
        throw new Error(`生成失败：${detail}`);
      }

      const dateKey = localDateKey();
      const next: HeavenNoteRecord = {
        date: dateKey,
        period: data.period === "evening" ? "evening" : period,
        text: noteText,
        blessing:
          typeof data.blessing === "string" && data.blessing.trim()
            ? data.blessing.trim()
            : pickBlessingFallback(dateKey),
        imageDataUrl,
        createdAt: Date.now(),
      };

      // 仅成功且文案有效时才写入当日记录
      saveTodayHeavenNote(next);
      if (requestId !== requestIdRef.current) return;

      setRecord(next);
      setAlreadyDrawn(false);
      setError(null);
      setBusySafe(false);
      setViewSafe("card");
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      let message = "生成失败，请稍后再试";
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        message = "请求超时，请稍后重试";
      } else if (err instanceof Error && err.message) {
        message = err.message;
      }
      setBusySafe(false);
      setError(`【${step}】${message}`);
      // 失败绝不写 localStorage，也不关闭弹层
      setViewSafe("capture");
    }
  }

  function retryCapture() {
    setError(null);
    setBusySafe(false);
    setViewSafe("capture");
  }

  function isWeChatBrowser() {
    if (typeof navigator === "undefined") return false;
    return /MicroMessenger/i.test(navigator.userAgent);
  }

  function canShareFiles(file: File) {
    return (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    );
  }

  async function waitImageReady(img: HTMLImageElement) {
    if (!img.src) return;
    if (!img.complete || img.naturalWidth === 0) {
      await new Promise<void>((resolve, reject) => {
        const onLoad = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error("照片解码失败"));
        };
        const cleanup = () => {
          img.removeEventListener("load", onLoad);
          img.removeEventListener("error", onError);
        };
        img.addEventListener("load", onLoad);
        img.addEventListener("error", onError);
      });
    }
    if (typeof img.decode === "function") {
      try {
        await img.decode();
      } catch {
        // 部分机型 decode 抛错但仍可绘制
      }
    }
  }

  /** 把任意 src 再画进 canvas，产出稳定同源 JPEG DataURL，规避黑块 */
  async function rasterizeToStableDataUrl(src: string): Promise<string> {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    await waitImageReady(img);
    const w = Math.max(1, img.naturalWidth || img.width);
    const h = Math.max(1, img.naturalHeight || img.height);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建画布");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.92);
  }

  function assertUsableDataUrl(dataUrl: string) {
    if (!dataUrl.startsWith("data:image/")) {
      throw new Error("截图格式异常");
    }
    // 过短几乎一定是空图/坏图
    if (dataUrl.length < 800) {
      throw new Error("截图内容过少");
    }
  }

  /** 兜底：不依赖 html-to-image，用 canvas 手绘一张可读小纸条 */
  async function renderFallbackCardPng(): Promise<string> {
    if (!record) throw new Error("没有可保存的纸条");
    const W = 720;
    const pad = 36;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建画布");

    const quoted = wrapHeavenNoteQuotes(record.text);
    const blessing =
      record.blessing?.trim() || pickBlessingFallback(record.date);
    const title = `老天奶的小纸条 · ${record.period === "morning" ? "早间" : "晚间"}`;
    const stamp = formatHeavenNoteDateStamp(record.date);

    let photoH = 0;
    let photoBitmap: HTMLImageElement | null = null;
    if (record.imageDataUrl) {
      try {
        const stable = await rasterizeToStableDataUrl(record.imageDataUrl);
        photoBitmap = new Image();
        photoBitmap.src = stable;
        await waitImageReady(photoBitmap);
        const maxPhotoH = 280;
        const scale = Math.min(
          1,
          (W - pad * 2) / Math.max(1, photoBitmap.naturalWidth),
          maxPhotoH / Math.max(1, photoBitmap.naturalHeight),
        );
        photoH = Math.round(photoBitmap.naturalHeight * scale);
      } catch {
        photoBitmap = null;
        photoH = 0;
      }
    }

    const wrapText = (text: string, maxWidth: number, font: string) => {
      ctx.font = font;
      const lines: string[] = [];
      let line = "";
      for (const ch of text) {
        const next = line + ch;
        if (ctx.measureText(next).width > maxWidth && line) {
          lines.push(line);
          line = ch;
        } else {
          line = next;
        }
      }
      if (line) lines.push(line);
      return lines;
    };

    const bodyFont = "28px ZS Oilprint, PingFang SC, sans-serif";
    const smallFont = "22px ZS Oilprint, PingFang SC, sans-serif";
    const bodyLines = wrapText(quoted, W - pad * 2, bodyFont);
    const blessLines = blessing
      ? wrapText(blessing, W - pad * 2, smallFont)
      : [];
    const textBlockH =
      bodyLines.length * 44 + (blessLines.length ? 28 + blessLines.length * 34 : 0);
    const H = Math.max(
      640,
      pad + 70 + (photoH ? photoH + 24 : 0) + textBlockH + pad + 40,
    );
    canvas.height = H;

    ctx.fillStyle = "#fffaf0";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#f3e8d6";
    ctx.fillRect(18, 18, W - 36, H - 36);

    ctx.fillStyle = "#c4b5a3";
    ctx.font = "20px ZS Oilprint, PingFang SC, sans-serif";
    ctx.fillText(stamp, pad, pad + 28);
    ctx.fillStyle = "#a63425";
    ctx.font = "24px ZS Oilprint, PingFang SC, sans-serif";
    ctx.fillText(title, pad, pad + 62);

    let y = pad + 86;
    if (photoBitmap && photoH > 0) {
      const pw = W - pad * 2;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(pad, y, pw, photoH);
      ctx.drawImage(photoBitmap, pad, y, pw, photoH);
      y += photoH + 28;
    }

    ctx.fillStyle = "#3d342c";
    ctx.font = bodyFont;
    for (const line of bodyLines) {
      ctx.fillText(line, pad, y);
      y += 44;
    }
    if (blessLines.length) {
      y += 12;
      ctx.fillStyle = "#b9a894";
      ctx.font = "20px ZS Oilprint, PingFang SC, sans-serif";
      ctx.fillText("老天奶的小祝福", pad, y);
      y += 32;
      ctx.fillStyle = "#6a5d4f";
      ctx.font = smallFont;
      for (const line of blessLines) {
        ctx.fillText(line, pad, y);
        y += 34;
      }
    }

    return canvas.toDataURL("image/png");
  }

  /** 截图前：照片 → 稳定 DataURL；失败则走 canvas 兜底，避免黑屏白屏 */
  async function captureCardPng(): Promise<string> {
    const root = cardRef.current;
    if (!root || !record) throw new Error("卡片未就绪");

    const photo = photoImgRef.current;
    const previousSrc = photo?.getAttribute("src") || "";
    if (photo && record.imageDataUrl) {
      try {
        const stableSrc = await rasterizeToStableDataUrl(record.imageDataUrl);
        photo.src = stableSrc;
        await waitImageReady(photo);
      } catch {
        // 照片预处理失败不阻断整卡导出
      }
    }

    root.classList.add("is-capturing");
    try {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      });

      const htmlShot = await Promise.race([
        toPng(root, {
          cacheBust: true,
          pixelRatio: Math.min(2, window.devicePixelRatio || 1.5),
          backgroundColor: "#fffaf0",
          filter: (node) => {
            if (!(node instanceof HTMLElement)) return true;
            if (node.classList.contains("heaven-note-card__tape")) return false;
            if (node.classList.contains("heaven-note-photo-frame")) return false;
            return true;
          },
        }),
        new Promise<string>((_, reject) => {
          window.setTimeout(() => reject(new Error("截图超时")), 8_000);
        }),
      ]);
      assertUsableDataUrl(htmlShot);
      return htmlShot;
    } finally {
      root.classList.remove("is-capturing");
      if (photo && previousSrc && photo.getAttribute("src") !== previousSrc) {
        try {
          photo.src = previousSrc;
        } catch {
          // ignore
        }
      }
    }
  }

  async function captureCardPngSafe(): Promise<string> {
    try {
      return await captureCardPng();
    } catch (primaryError) {
      console.warn("[heaven-note] html-to-image 失败，改用 canvas 兜底", primaryError);
      const fallback = await renderFallbackCardPng();
      assertUsableDataUrl(fallback);
      return fallback;
    }
  }

  async function shareCard() {
    if (!record) return;
    setActionBusy("share");
    setError(null);
    setActionHint(null);
    try {
      const dataUrl = await captureCardPngSafe();
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File(
        [blob],
        `老天奶的小纸条-${record.date}.png`,
        { type: "image/png" },
      );
      const text = wrapHeavenNoteQuotes(record.text);
      const wechat = isWeChatBrowser();

      // 优先：系统分享图片+文案（非微信且支持 files）
      if (!wechat && canShareFiles(file)) {
        try {
          await navigator.share({
            files: [file],
            title: "老天奶的小纸条",
            text,
          });
          setActionHint("已打开系统分享");
          window.setTimeout(() => setActionHint(null), 1600);
          return;
        } catch (err) {
          if (
            err instanceof Error &&
            /AbortError|canceled|cancelled/i.test(err.name + err.message)
          ) {
            return;
          }
        }
      }

      // 次优：仅分享文案
      if (
        !wechat &&
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function"
      ) {
        try {
          await navigator.share({ title: "老天奶的小纸条", text });
          setActionHint("已分享文案");
          window.setTimeout(() => setActionHint(null), 1600);
          return;
        } catch (err) {
          if (
            err instanceof Error &&
            /AbortError|canceled|cancelled/i.test(err.name + err.message)
          ) {
            return;
          }
        }
      }

      // 不支持系统分享（常见于微信）：明确提示 + 分享预览图 + 可复制文案
      let copiedOk = false;
      try {
        await navigator.clipboard.writeText(text);
        copiedOk = true;
      } catch {
        copiedOk = false;
      }
      setPreviewMode("share");
      setPreviewUrl(dataUrl);
      setActionHint(
        wechat
          ? copiedOk
            ? "微信里暂不支持系统分享，文案已复制，可长按图片转发给好友"
            : "微信里暂不支持系统分享，请长按图片转发给好友"
          : copiedOk
            ? "当前浏览器暂不支持系统分享，文案已复制，可长按图片分享"
            : "当前浏览器暂不支持系统分享，请长按图片分享",
      );
    } catch {
      setError("分享失败，请改用保存或截屏");
    } finally {
      setActionBusy(null);
    }
  }

  async function saveCardImage() {
    if (!record) {
      setError("没有可保存的纸条");
      setActionHint("请先抽出今日小纸条");
      return;
    }
    setActionBusy("save");
    setError(null);
    setActionHint("正在生成可保存的图片…");
    try {
      const dataUrl = await captureCardPngSafe();
      setPreviewMode("save");
      setPreviewUrl(dataUrl);
      setActionHint("长按下方图片即可保存到相册");
    } catch (err) {
      console.error("[heaven-note] save failed", err);
      setPreviewUrl(null);
      const detail =
        err instanceof Error && err.message ? err.message : "未知原因";
      setError(`保存失败：${detail}`);
      setActionHint("可改用手机截屏保存这张纸条");
    } finally {
      setActionBusy(null);
    }
  }

  async function copyQuotedText() {
    if (!record?.text) return;
    try {
      await navigator.clipboard.writeText(wrapHeavenNoteQuotes(record.text));
      setActionHint("已复制纸条文案");
      window.setTimeout(() => setActionHint(null), 1600);
    } catch {
      setActionHint("复制失败，请长按文案手动选择");
    }
  }

  if (!visible && view === "closed") return null;

  const quoted = record ? wrapHeavenNoteQuotes(record.text) : "";
  const blessingLine = record
    ? record.blessing?.trim() || pickBlessingFallback(record.date)
    : "";
  const sheetLocked = busy || view === "loading";

  return (
    <>
      {visible ? (
        <button
          ref={entryRef}
          type="button"
          className={[
            "heaven-note-entry",
            dragging ? "is-dragging" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          aria-label="老天奶的小纸条"
          data-html2canvas-ignore="true"
          data-ignore-screenshot="true"
          style={
            {
              ["--hn-x"]: `${pos.left}px`,
              ["--hn-y"]: `${pos.top}px`,
            } as CSSProperties
          }
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <span className="heaven-note-entry__fold" aria-hidden />
          <span className="heaven-note-entry__label">老天奶的小纸条</span>
        </button>
      ) : null}

      {view === "capture" || view === "loading" ? (
        <BodyPortal>
        <div
          className="heaven-note-capture"
          role="dialog"
          aria-modal="true"
          aria-label="抽取小纸条"
        >
          <div
            className="heaven-note-capture__panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="heaven-note-capture__title">抽一张小纸条</p>
              <button
                type="button"
                disabled={sheetLocked}
                onClick={(e) => {
                  e.stopPropagation();
                  closeAll();
                }}
                className="heaven-note-capture__back"
              >
                返回
              </button>
            </div>
            <p className="heaven-note-capture__desc">
              拍一张或选一张身边的照片。每天只能抽一次。
            </p>
            {error ? (
              <div className="mt-3 border border-[#E8D0C4] bg-[#FFF8F4] px-3 py-2.5">
                <p className="break-words text-[12px] leading-5 tracking-[0.04em] text-[var(--zs-danger)]">
                  {error}
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    retryCapture();
                  }}
                  className="mt-2 w-full border border-[rgba(30,58,95,0.18)] bg-white py-2 text-[12px] tracking-[0.14em] text-[var(--zs-accent-ink)]"
                >
                  再试一次
                </button>
              </div>
            ) : null}
            <div className="heaven-note-capture__actions">
              <button
                type="button"
                disabled={sheetLocked}
                onClick={openCameraPicker}
              >
                {sheetLocked ? "生成中…" : "拍照"}
              </button>
              <button
                type="button"
                disabled={sheetLocked}
                onClick={openAlbumPicker}
              >
                相册
              </button>
            </div>
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onFilePicked(e, "camera")}
            />
            <input
              ref={albumRef}
              type="file"
              accept="image/*"
              className="hidden"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onFilePicked(e, "album")}
            />
            {view === "loading" ? (
              <p className="mt-4 text-center text-[12px] tracking-[0.1em] text-[var(--zs-ink-soft)]">
                老天奶正在折纸条…
              </p>
            ) : null}
          </div>
        </div>
        </BodyPortal>
      ) : null}

      {view === "card" && record ? (
        <BodyPortal>
        <div
          className="heaven-note-modal"
          role="dialog"
          aria-modal="true"
          aria-label="老天奶的小纸条"
          onClick={tryDismissResultSurface}
        >
          <div
            className="heaven-note-modal__panel"
            onClick={tryDismissResultSurface}
          >
            <div ref={cardRef} className="heaven-note-card">
              <div className="heaven-note-card__sheet">
                <div className="heaven-note-card__tape heaven-note-card__tape--tl" aria-hidden />
                <div className="heaven-note-card__tape heaven-note-card__tape--br" aria-hidden />

                <p className="heaven-note-card__stamp">
                  {formatHeavenNoteDateStamp(record.date)}
                </p>

                <p className="heaven-note-card__title">
                  老天奶的小纸条
                  <span>
                    {record.period === "morning" ? "· 早间" : "· 晚间"}
                  </span>
                </p>

                {record.imageDataUrl ? (
                  <div className="heaven-note-photo-wrap">
                    <svg
                      className="heaven-note-photo-frame"
                      viewBox="0 0 320 220"
                      preserveAspectRatio="none"
                      aria-hidden
                    >
                      <path
                        className="heaven-note-photo-frame__fill"
                        d="M14,18 C40,10 90,14 160,12 C230,10 280,16 306,20 C312,70 308,140 304,198 C270,208 200,206 160,204 C90,206 40,200 16,196 C10,140 8,70 14,18 Z"
                      />
                      <path
                        className="heaven-note-photo-frame__stroke"
                        d="M14,18 C40,10 90,14 160,12 C230,10 280,16 306,20 C312,70 308,140 304,198 C270,208 200,206 160,204 C90,206 40,200 16,196 C10,140 8,70 14,18 Z"
                        fill="none"
                      />
                    </svg>
                    <div className="heaven-note-photo">
                      <img
                        ref={photoImgRef}
                        src={record.imageDataUrl}
                        alt=""
                        decoding="async"
                        className="heaven-note-photo__img"
                      />
                    </div>
                  </div>
                ) : null}

                <p className="heaven-note-card__text">{quoted}</p>
                {blessingLine ? (
                  <p className="heaven-note-card__blessing">
                    <span className="heaven-note-card__blessing-label">
                      老天奶的小祝福
                    </span>
                    <span className="heaven-note-card__blessing-body">
                      {blessingLine}
                    </span>
                  </p>
                ) : null}
              </div>
            </div>

            {alreadyDrawn ? (
              <p className="mt-2.5 text-center text-[12px] tracking-[0.08em] text-[var(--zs-ink-soft)]">
                今天已抽取过，明天再来
              </p>
            ) : null}
            {error ? (
              <p className="mt-2 text-center text-[12px] text-[var(--zs-danger)]">{error}</p>
            ) : null}
            {actionHint ? (
              <p className="mt-2 text-center text-[12px] tracking-[0.06em] text-[var(--zs-ink-soft)]">
                {actionHint}
              </p>
            ) : null}

            <div className="mt-3 flex gap-3">
              {/* 分享暂关：导出黑屏未修好前不露出入口 */}
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={(e) => {
                  e.stopPropagation();
                  void saveCardImage();
                }}
                className="flex-1 border border-[rgba(255,255,255,0.45)] bg-white py-2.5 text-[13px] tracking-[0.14em] text-[var(--zs-accent-ink)] disabled:opacity-40"
              >
                {actionBusy === "save" ? "生成中…" : "保存"}
              </button>
            </div>

            <p className="mt-3 text-center text-[11px] tracking-[0.1em] text-[var(--zs-ink-mute)]">
              轻点任意处收起
            </p>
          </div>
        </div>
        </BodyPortal>
      ) : null}

      {previewUrl ? (
        <BodyPortal>
        <div
          className="heaven-note-preview"
          onClick={() => {
            setPreviewUrl(null);
            setActionHint(null);
          }}
        >
          <div
            className="heaven-note-preview__panel"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="heaven-note-preview__title">保存小纸条</p>
            <p className="heaven-note-preview__hint">长按图片保存到相册</p>
            <img
              src={previewUrl}
              alt="小纸条预览"
              className="heaven-note-preview__img"
              onError={() => {
                setPreviewUrl(null);
                setError("预览图损坏，请改用截屏保存");
                setActionHint("可直接截下小纸条卡片");
              }}
            />
            <button
              type="button"
              className="heaven-note-preview__back"
              onClick={() => {
                setPreviewUrl(null);
                setActionHint(null);
                setError(null);
              }}
            >
              返回
            </button>
          </div>
        </div>
        </BodyPortal>
      ) : null}
    </>
  );
}

export function HeavenNote(props: HeavenNoteProps) {
  return (
    <HeavenNoteErrorBoundary>
      <HeavenNoteInner {...props} />
    </HeavenNoteErrorBoundary>
  );
}
