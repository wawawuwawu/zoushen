import type { OracleCardData } from "@/components/OracleCard";
import { displayKeyword } from "@/components/OracleCard";
import { formatHistoryTime } from "@/lib/historyDb";
import { parseOracleLayers } from "@/lib/oracleLayers";
import { providerToModelMark } from "@/lib/modelMark";

/** 与签文结果页同宽气质 */
const CSS_WIDTH = 390;
const PIXEL_RATIO = 2.5;
const PAGE_PAD_X = 20;
const CARD_PAD_X = 16;
const CARD_PAD_Y = 16;

const COLORS = {
  page: "#4BA8F7",
  card: "#FFFFFF",
  cardBorder: "rgba(255,255,255,0.55)",
  date: "rgba(255,255,255,0.72)",
  seal: "#FFFFFF",
  subtitle: "#FFE566",
  question: "#7D7060",
  scene: "#3D342C",
  thread: "#5C4F42",
  oracle: "#2C2621",
  photoBorder: "rgba(30,58,95,0.12)",
  watermark: "rgba(125,112,96,0.7)",
} as const;

const FONT =
  "'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', sans-serif";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("签卡照片加载失败"));
    // data/blob URL 无需 crossOrigin；外链则尽量匿名
    if (/^https?:/i.test(src)) img.crossOrigin = "anonymous";
    img.src = src;
  });
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const ir = img.naturalWidth / Math.max(img.naturalHeight, 1);
  const tr = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (ir > tr) {
    sw = img.naturalHeight * tr;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / tr;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const normalized = text.replace(/\r\n/g, "\n");
  const paragraphs = normalized.split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push("");
      continue;
    }

    let current = "";
    for (const char of paragraph) {
      const next = current + char;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
      } else {
        if (/[。．.？?！!…]/.test(char) && current) {
          current += char;
          lines.push(current);
          current = "";
          continue;
        }
        if (current) lines.push(current);
        current = char;
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [""];
}

function drawLeftWrappedBlock(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  leftX: number,
  startY: number,
  lineHeight: number,
) {
  let y = startY;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  for (const line of lines) {
    ctx.fillText(line, leftX, y);
    y += lineHeight;
  }
  return y;
}

function drawTrackedCentered(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  tracking = 0,
) {
  if (tracking <= 0) {
    ctx.fillText(text, centerX, y);
    return;
  }
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total =
    widths.reduce((sum, w) => sum + w, 0) +
    tracking * Math.max(chars.length - 1, 0);
  let x = centerX - total / 2;
  for (let i = 0; i < chars.length; i += 1) {
    ctx.fillText(chars[i]!, x + widths[i]! / 2, y);
    x += widths[i]! + tracking;
  }
}

/** 竖排短句：自上而下 */
function drawVerticalText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  lineHeight: number,
  maxHeight: number,
) {
  const chars = Array.from(text);
  let y = startY;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (const ch of chars) {
    if (y + lineHeight > startY + maxHeight) break;
    ctx.fillText(ch, x, y);
    y += lineHeight;
  }
}

export type RenderedOracleCard = {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
};

/**
 * 导出海报：对齐签文结果页（蓝底 + 右上签字/竖排副签 + 白卡正文 + 三图）。
 */
async function ensurePosterFonts() {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  try {
    await Promise.all([
      document.fonts.load(`12px ${FONT}`),
      document.fonts.load(`500 55px ${FONT}`),
      document.fonts.load(`14px ${FONT}`),
    ]);
    await document.fonts.ready;
  } catch {
    // 缺字回落系统黑体，不阻断导出
  }
}

export async function renderOracleCard(
  data: OracleCardData,
): Promise<RenderedOracleCard> {
  const imageSources = data.images.slice(0, 3).filter(Boolean);
  const [photos] = await Promise.all([
    Promise.all(imageSources.map((src) => loadImage(src))),
    ensurePosterFonts(),
  ]);

  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new Error("当前环境不支持 Canvas");

  const cardWidth = CSS_WIDTH - PAGE_PAD_X * 2;
  const contentWidth = cardWidth - CARD_PAD_X * 2;
  const sealText = displayKeyword(data.keyword);
  const isSingle = Array.from(sealText).length === 1;
  const subtitle = (data.subtitle || "").trim();
  const hasSubtitle = Boolean(subtitle) && isSingle;
  const mark = providerToModelMark(data.provider);
  const dateLine = mark
    ? `${formatHistoryTime(data.createdAt)}  · ${mark}`
    : formatHistoryTime(data.createdAt);
  const questionText = data.question?.trim()
    ? `所问：${data.question.trim()}`
    : "所问：随缘";

  // —— 页眉高度（蓝底上：左日期+所问，右签字+竖排）——
  const headerTop = 16;
  const sealSize = isSingle ? 55 : 28;
  const subtitleCharH = 14.5;
  const headerMetaW = cardWidth * 0.48;
  measure.font = `12px ${FONT}`;
  const headerQuestionLines = wrapText(measure, questionText, headerMetaW);
  const leftMetaH = 16 + 6 + headerQuestionLines.length * 17 + 8;
  const rightMetaH = hasSubtitle
    ? Math.min(100, 8 + subtitle.length * subtitleCharH)
    : sealSize + 8;
  const headerH = Math.max(78, leftMetaH, rightMetaH);

  // —— 白卡内文测量（所问已在页眉，卡内从正文起）——
  const layers = parseOracleLayers(data.detail || "", data.oracle || "");
  measure.font = `14px ${FONT}`;
  const sceneLineH = 24.5;
  const bodyLineH = 25.9;
  const sceneGap = 14;

  type BodyBlock = {
    lines: string[];
    lineHeight: number;
    color: string;
    gapAfter: number;
  };
  const bodyBlocks: BodyBlock[] = [];

  if (layers.kind === "layered") {
    layers.scenes.forEach((scene, index) => {
      bodyBlocks.push({
        lines: wrapText(measure, scene, contentWidth),
        lineHeight: sceneLineH,
        color: COLORS.scene,
        gapAfter: index < layers.scenes.length - 1 ? sceneGap : 12,
      });
    });
    if (layers.thread) {
      bodyBlocks.push({
        lines: wrapText(measure, layers.thread, contentWidth),
        lineHeight: bodyLineH,
        color: COLORS.thread,
        gapAfter: 12,
      });
    }
    if (layers.insight) {
      bodyBlocks.push({
        lines: wrapText(measure, layers.insight, contentWidth),
        lineHeight: bodyLineH,
        color: COLORS.oracle,
        gapAfter: layers.closing ? 12 : 0,
      });
    }
    if (layers.closing) {
      bodyBlocks.push({
        lines: wrapText(measure, layers.closing, contentWidth),
        lineHeight: bodyLineH,
        color: COLORS.oracle,
        gapAfter: 0,
      });
    }
  } else {
    const paras =
      layers.paragraphs.length > 0
        ? layers.paragraphs
        : [data.detail, data.oracle].filter(Boolean);
    paras.forEach((paragraph, index) => {
      bodyBlocks.push({
        lines: wrapText(measure, paragraph, contentWidth),
        lineHeight: bodyLineH,
        color: index === 0 ? COLORS.scene : COLORS.oracle,
        gapAfter: index < paras.length - 1 ? 12 : 0,
      });
    });
  }

  let cardInnerH = CARD_PAD_Y;
  bodyBlocks.forEach((block) => {
    cardInnerH += block.lines.length * block.lineHeight + block.gapAfter;
  });

  const photoGap = 8;
  const photoCount = photos.length;
  let photoW = 0;
  let photoH = 0;
  if (photoCount > 0) {
    photoW = (contentWidth - photoGap * (photoCount - 1)) / photoCount;
    photoH = (photoW * 4) / 3;
    cardInnerH += 20 + photoH;
  }
  cardInnerH += 16 + 12 + CARD_PAD_Y;

  const pageBottomPad = 28;
  const cssHeight = Math.ceil(headerTop + headerH + 16 + cardInnerH + pageBottomPad);

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(CSS_WIDTH * PIXEL_RATIO);
  canvas.height = Math.round(cssHeight * PIXEL_RATIO);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建绘图上下文");

  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 蓝底铺满
  ctx.fillStyle = COLORS.page;
  ctx.fillRect(0, 0, CSS_WIDTH, cssHeight);

  // —— 页眉：左日期+所问 / 右签字+竖排 ——
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = COLORS.date;
  ctx.font = `12px ${FONT}`;
  ctx.fillText(dateLine, PAGE_PAD_X, headerTop);
  let metaY = headerTop + 18;
  ctx.fillStyle = "rgba(255,255,255,0.78)";
  for (const line of headerQuestionLines) {
    ctx.fillText(line, PAGE_PAD_X, metaY);
    metaY += 17;
  }

  const vertColX = CSS_WIDTH - PAGE_PAD_X - 4;
  const sealRight = hasSubtitle ? vertColX - 16 : CSS_WIDTH - PAGE_PAD_X;
  ctx.textAlign = "right";
  ctx.fillStyle = COLORS.seal;
  ctx.font = isSingle
    ? `500 ${sealSize}px ${FONT}`
    : `500 28px ${FONT}`;
  ctx.textBaseline = "top";
  ctx.fillText(sealText, sealRight, headerTop - 2);

  if (hasSubtitle) {
    ctx.fillStyle = COLORS.subtitle;
    ctx.font = `12px ${FONT}`;
    drawVerticalText(
      ctx,
      subtitle,
      vertColX,
      headerTop + 2,
      subtitleCharH,
      100,
    );
  }

  // —— 白卡 ——
  const cardX = PAGE_PAD_X;
  const cardY = headerTop + headerH + 2;
  const cardH = cardInnerH;
  ctx.fillStyle = COLORS.card;
  ctx.fillRect(cardX, cardY, cardWidth, cardH);
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(cardX + 0.5, cardY + 0.5, cardWidth - 1, cardH - 1);

  let cursor = cardY + CARD_PAD_Y;
  const textLeft = cardX + CARD_PAD_X;

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `14px ${FONT}`;
  bodyBlocks.forEach((block) => {
    ctx.fillStyle = block.color;
    cursor = drawLeftWrappedBlock(
      ctx,
      block.lines,
      textLeft,
      cursor,
      block.lineHeight,
    );
    cursor += block.gapAfter;
  });

  if (photoCount > 0) {
    cursor += 8;
    for (let i = 0; i < photoCount; i += 1) {
      const x = textLeft + i * (photoW + photoGap);
      ctx.save();
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, cursor, photoW, photoH, 4);
      } else {
        ctx.rect(x, cursor, photoW, photoH);
      }
      ctx.clip();
      drawImageCover(ctx, photos[i]!, x, cursor, photoW, photoH);
      ctx.restore();
      ctx.strokeStyle = COLORS.photoBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x + 0.5, cursor + 0.5, photoW - 1, photoH - 1, 4);
      } else {
        ctx.rect(x + 0.5, cursor + 0.5, photoW - 1, photoH - 1);
      }
      ctx.stroke();
    }
    cursor += photoH + 16;
  } else {
    cursor += 16;
  }

  ctx.textAlign = "center";
  ctx.fillStyle = COLORS.watermark;
  ctx.font = `10px ${FONT}`;
  const footer = mark ? `走神 · 神藏身边  · ${mark}` : "走神 · 神藏身边";
  drawTrackedCentered(ctx, footer, CSS_WIDTH / 2, cursor, 2.4);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error("签卡图片生成失败"));
      },
      "image/png",
    );
  });

  return {
    blob,
    dataUrl: canvas.toDataURL("image/png"),
    width: canvas.width,
    height: canvas.height,
  };
}
