import { toBlob, toPng } from "html-to-image";
import type { GodCodexCardData } from "@/components/GodCodexCard";
import { campLabel } from "@/components/GodCodexCard";
import {
  assertNotBlankDataUrl,
  canShareFiles,
  dataUrlToBlob,
  isWeChatBrowser,
  safeExportPixelRatio,
  waitElementImages,
  waitImageReady,
  waitTwoFrames,
  withTimeout,
} from "@/lib/exportImageSafe";
import { bakePortraitDataUrl } from "@/lib/portraitFocus";
import { stripSectionPrefix } from "@/lib/godCodexText";

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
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
}

/** 不依赖 html-to-image：手绘一张可读图鉴，防手机空白导出 */
async function renderGodCodexFallbackPng(
  card: GodCodexCardData,
): Promise<string> {
  const W = 720;
  const pad = 36;
  const isWhite = card.polarity === "white";
  const bg = isWhite ? "#f7f1e4" : "#1E1D1B";
  const ink = isWhite ? "#1e3a5f" : "#f5efe4";
  const soft = isWhite ? "#6a5d4f" : "#c4b5a3";

  let portrait: HTMLImageElement | null = null;
  let portraitH = 0;
  try {
    const src = await bakePortraitDataUrl(card.image, card.subject_box, 420);
    portrait = new Image();
    portrait.src = src;
    await waitImageReady(portrait);
    const maxH = 360;
    const scale = Math.min(
      1,
      (W - pad * 2) / Math.max(1, portrait.naturalWidth),
      maxH / Math.max(1, portrait.naturalHeight),
    );
    portraitH = Math.round(portrait.naturalHeight * scale);
  } catch {
    portrait = null;
    portraitH = 0;
  }

  const canvas = document.createElement("canvas");
  canvas.width = W;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建画布");

  const name = card.god_name.replace(/\s+/g, "");
  const past = stripSectionPrefix(card.appearance_clue);
  const duty = stripSectionPrefix(card.duty);
  const reminder = stripSectionPrefix(card.reminder);
  const camp = campLabel(card.polarity);

  const bodyFont = "26px Taipei Sans TC, PingFang SC, sans-serif";
  const titleFont = "40px Taipei Sans TC, PingFang SC, sans-serif";
  ctx.font = bodyFont;
  const pastLines = wrapText(ctx, `前世 · ${past}`, W - pad * 2);
  const dutyLines = wrapText(ctx, `神职 · ${duty}`, W - pad * 2);
  const reminderLines = wrapText(ctx, `启示 · ${reminder}`, W - pad * 2);

  const textH =
    56 +
    (portraitH ? portraitH + 28 : 0) +
    pastLines.length * 36 +
    dutyLines.length * 36 +
    reminderLines.length * 36 +
    80;
  const H = Math.max(900, pad * 2 + textH);
  canvas.height = H;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = isWhite ? "rgba(30,58,95,0.25)" : "rgba(255,229,102,0.35)";
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, W - 36, H - 36);

  ctx.fillStyle = soft;
  ctx.font = "22px Taipei Sans TC, PingFang SC, sans-serif";
  ctx.fillText(camp, pad, pad + 28);

  ctx.fillStyle = ink;
  ctx.font = titleFont;
  ctx.fillText(name || "无名之神", pad, pad + 78);

  let y = pad + 110;
  if (portrait && portraitH > 0) {
    const pw = Math.round(
      portrait.naturalWidth * (portraitH / portrait.naturalHeight),
    );
    const x = Math.round((W - pw) / 2);
    ctx.fillStyle = isWhite ? "#ffffff" : "#2a2926";
    ctx.fillRect(x - 8, y - 8, pw + 16, portraitH + 16);
    ctx.drawImage(portrait, x, y, pw, portraitH);
    y += portraitH + 36;
  }

  ctx.fillStyle = ink;
  ctx.font = bodyFont;
  for (const line of [...pastLines, "", ...dutyLines, "", ...reminderLines]) {
    if (!line) {
      y += 12;
      continue;
    }
    ctx.fillText(line, pad, y);
    y += 36;
  }

  ctx.fillStyle = soft;
  ctx.font = "20px Taipei Sans TC, PingFang SC, sans-serif";
  ctx.fillText("走神 · 出窍识神", pad, H - pad);

  const dataUrl = canvas.toDataURL("image/png");
  await assertNotBlankDataUrl(dataUrl);
  return dataUrl;
}

async function captureDomPng(element: HTMLElement): Promise<string> {
  await waitElementImages(element, 4_000);
  // 肖像须为同源 dataURL，否则 html-to-image 常出空白椭圆
  const portrait = element.querySelector(
    "img.god-portrait-frame__img",
  ) as HTMLImageElement | null;
  if (portrait?.src && !portrait.src.startsWith("data:")) {
    throw new Error("肖像尚未烘焙完成");
  }
  if (portrait) {
    await waitImageReady(portrait).catch(() => undefined);
  }

  element.classList.add("god-codex-card--exporting");
  element.classList.add("god-codex-card--static");
  await waitTwoFrames();

  const pixelRatio = safeExportPixelRatio(1.6);
  const options = {
    cacheBust: true,
    pixelRatio,
    backgroundColor: undefined as string | undefined,
    skipFonts: false,
    // 过滤可能拖垮截图的动态层
    filter: (node: HTMLElement) => {
      if (!(node instanceof HTMLElement)) return true;
      if (node.classList.contains("god-tangka-mist--live")) return false;
      return true;
    },
  };

  try {
    const dataUrl = await withTimeout(
      (async () => {
        try {
          const blob = await toBlob(element, options);
          if (blob && blob.size > 200) {
            return await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = () => reject(new Error("预览图读取失败"));
              reader.readAsDataURL(blob);
            });
          }
        } catch (err) {
          console.warn("[share-god] toBlob 失败，改 toPng", err);
        }
        return toPng(element, options);
      })(),
      10_000,
      "截图超时",
    );
    await assertNotBlankDataUrl(dataUrl);
    return dataUrl;
  } finally {
    element.classList.remove("god-codex-card--exporting");
    if (element.getAttribute("data-motion") === "live") {
      element.classList.remove("god-codex-card--static");
    }
  }
}

/**
 * 对屏幕上正在展示的签文卡片 DOM 做截图；失败则 canvas 手绘兜底。
 * 绝不抛出未捕获异常到调用方之外的渲染树。
 */
export async function captureGodCodexElement(
  element: HTMLElement,
  card?: GodCodexCardData,
): Promise<{ blob: Blob; dataUrl: string }> {
  try {
    const dataUrl = await captureDomPng(element);
    const blob = await dataUrlToBlob(dataUrl);
    return { blob, dataUrl };
  } catch (primaryError) {
    console.warn("[share-god] DOM 截图失败，改用 canvas 兜底", primaryError);
    if (!card) throw primaryError;
    const dataUrl = await renderGodCodexFallbackPng(card);
    const blob = await dataUrlToBlob(dataUrl);
    return { blob, dataUrl };
  }
}

export async function shareOrPreviewGodCodex(options: {
  element: HTMLElement;
  card?: GodCodexCardData;
  filename?: string;
  godName?: string;
  onPreview: (dataUrl: string) => void;
}) {
  try {
    const { blob, dataUrl } = await captureGodCodexElement(
      options.element,
      options.card,
    );
    const name =
      options.filename ?? `走神识神-${options.godName || "图鉴"}.png`;
    const file = new File([blob], name, { type: "image/png" });

    const preferNativeShare = !isWeChatBrowser() && canShareFiles(file);

    if (preferNativeShare) {
      try {
        await navigator.share({
          files: [file],
          title: "走神 · 识神图鉴",
          text: `${options.godName || "图鉴"} · 众生皆神`,
        });
        // 仍给预览，避免用户以为没生成
        options.onPreview(dataUrl);
        return { mode: "share" as const };
      } catch (error) {
        if (
          error instanceof Error &&
          /AbortError|canceled|cancelled/i.test(error.name + error.message)
        ) {
          options.onPreview(dataUrl);
          return { mode: "cancelled" as const };
        }
        console.warn("[share-god] 系统分享失败，降级预览", error);
      }
    }

    options.onPreview(dataUrl);
    return { mode: "preview" as const };
  } catch (error) {
    console.error("[share-god] 导出失败", error);
    // 最后兜底：若有 card 再试一次纯 canvas（忽略 DOM）
    if (options.card) {
      try {
        const dataUrl = await renderGodCodexFallbackPng(options.card);
        options.onPreview(dataUrl);
        return { mode: "preview" as const };
      } catch (fallbackError) {
        console.error("[share-god] canvas 兜底也失败", fallbackError);
      }
    }
    throw error instanceof Error ? error : new Error("存图失败，请改用截屏");
  }
}
