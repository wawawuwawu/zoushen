import type { OracleCardData } from "@/components/OracleCard";
import { displayKeyword } from "@/components/OracleCard";
import { formatHistoryTime } from "@/lib/historyDb";
import { parseOracleLayers } from "@/lib/oracleLayers";

const CSS_WIDTH = 390;
const PIXEL_RATIO = 2;
const PAD_X = 16;
const BORDER_INSET = 10;
const CONTENT_GAP = {
  afterOracle: 12,
  afterPhotos: 12,
} as const;

const COLORS = {
  bg: "#FFFFFF",
  border: "#DCD3C4",
  photoBorder: "#DCD3C4",
  date: "rgba(125, 112, 96, 0.8)",
  keyword: "#2C2621",
  plaqueBorder: "#B83B2A",
  plaqueInner: "rgba(184, 59, 42, 0.28)",
  subtitle: "#A63425",
  question: "#7D7060",
  scene: "#3D342C",
  thread: "#5C4F42",
  oracle: "#2C2621",
  rule: "#EAE2D6",
  watermark: "rgba(125, 112, 96, 0.7)",
} as const;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("签卡照片加载失败"));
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
  const ir = img.naturalWidth / img.naturalHeight;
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
        // 避免 。？ 等标点落到行首形成孤行：粘回上一行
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

function drawCenteredText(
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
  const gaps = Math.max(chars.length - 1, 0);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((sum, w) => sum + w, 0) + tracking * gaps;
  let x = centerX - total / 2;

  for (let i = 0; i < chars.length; i += 1) {
    ctx.fillText(chars[i]!, x + widths[i]! / 2, y);
    x += widths[i]! + tracking;
  }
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
  for (const line of lines) {
    ctx.fillText(line, leftX, y);
    y += lineHeight;
  }
  ctx.textAlign = "center";
  return y;
}

export type RenderedOracleCard = {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
};

export async function renderOracleCard(
  data: OracleCardData,
): Promise<RenderedOracleCard> {
  const imageSources = data.images.slice(0, 3).filter(Boolean);
  const photos = await Promise.all(imageSources.map((src) => loadImage(src)));

  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new Error("当前环境不支持 Canvas");

  const contentWidth = CSS_WIDTH - PAD_X * 2;
  const centerX = CSS_WIDTH / 2;
  const sealText = displayKeyword(data.keyword);
  const isSingle = Array.from(sealText).length === 1;
  const subtitle = (data.subtitle || "").trim();
  const hasSubtitle = Boolean(subtitle) && isSingle;
  const dateLine = formatHistoryTime(data.createdAt);

  const questionText = data.question ? `所问：${data.question}` : "所问：随缘";
  measure.font =
    "12px 'ZS Oilprint', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  const questionLines = wrapText(measure, questionText, contentWidth);
  const questionLineHeight = 17;

  const sealSize = isSingle ? 64 : 0;
  const keywordSize = isSingle ? 32 : 23;
  const keywordTracking = isSingle ? 0 : 4.14;
  const plaquePadX = 24;
  const plaquePadY = 8;
  const subtitleGapAfterSeal = 11;
  const subtitleLineHeight = 20;
  const bodyGapAfterSubtitle = 19;

  measure.font = isSingle
    ? "500 32px 'ZS Oilprint', 'PingFang SC', 'Hiragino Sans GB', sans-serif"
    : "500 24px 'ZS Oilprint', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  const keywordChars = Array.from(sealText);
  const keywordTextW =
    keywordChars.reduce((sum, ch) => sum + measure.measureText(ch).width, 0) +
    keywordTracking * Math.max(keywordChars.length - 1, 0);
  const plaqueW = isSingle
    ? sealSize
    : Math.min(contentWidth, keywordTextW + plaquePadX * 2);
  const plaqueH = isSingle ? sealSize : keywordSize + plaquePadY * 2;

  let y =
    12 +
    14 +
    questionLines.length * questionLineHeight +
    12 +
    plaqueH;

  if (hasSubtitle) {
    y += subtitleGapAfterSeal + subtitleLineHeight + bodyGapAfterSubtitle;
  } else {
    y += 12 + 1 + 12;
  }

  const layers = parseOracleLayers(data.detail || "", data.oracle || "");
  measure.font =
    "14px 'ZS Oilprint', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  const sceneLineHeight = 18.8;
  const bodyLineHeight = 20.8;
  const sceneGap = 14;
  const gapScenesToThread = 11;
  const gapThreadToInsight = 12;
  const gapInsightToClosing = 11;
  const legacyParagraphGap = 8;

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
        lineHeight: sceneLineHeight,
        color: COLORS.scene,
        gapAfter: index < layers.scenes.length - 1 ? sceneGap : gapScenesToThread,
      });
    });
    if (layers.thread) {
      bodyBlocks.push({
        lines: wrapText(measure, layers.thread, contentWidth),
        lineHeight: bodyLineHeight,
        color: COLORS.thread,
        gapAfter: layers.insight || layers.closing ? gapThreadToInsight : 0,
      });
    }
    if (layers.insight) {
      bodyBlocks.push({
        lines: wrapText(measure, layers.insight, contentWidth),
        lineHeight: bodyLineHeight,
        color: COLORS.oracle,
        gapAfter: layers.closing ? gapInsightToClosing : 0,
      });
    }
    if (layers.closing) {
      bodyBlocks.push({
        lines: wrapText(measure, layers.closing, contentWidth),
        lineHeight: bodyLineHeight,
        color: COLORS.oracle,
        gapAfter: 0,
      });
    }
  } else {
    layers.paragraphs.forEach((paragraph, index) => {
      bodyBlocks.push({
        lines: wrapText(measure, paragraph, contentWidth),
        lineHeight: bodyLineHeight,
        color: COLORS.oracle,
        gapAfter:
          index < layers.paragraphs.length - 1 ? legacyParagraphGap : 0,
      });
    });
  }

  bodyBlocks.forEach((block) => {
    y += block.lines.length * block.lineHeight;
    y += block.gapAfter;
  });
  y += CONTENT_GAP.afterOracle;

  const photoGap = 8;
  const photoCount = Math.max(photos.length, 0);
  let photoH = 0;
  let photoW = 0;
  if (photoCount > 0) {
    photoW = (contentWidth - photoGap * (photoCount - 1)) / photoCount;
    photoH = (photoW * 4) / 3;
    y += photoH + CONTENT_GAP.afterPhotos;
  }

  y += 8;
  y += 14;

  const cssHeight = Math.ceil(y);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(CSS_WIDTH * PIXEL_RATIO);
  canvas.height = Math.round(cssHeight * PIXEL_RATIO);

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建绘图上下文");

  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, CSS_WIDTH, cssHeight);

  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(
    BORDER_INSET + 0.5,
    BORDER_INSET + 0.5,
    CSS_WIDTH - BORDER_INSET * 2 - 1,
    cssHeight - BORDER_INSET * 2 - 1,
  );

  let cursor = 12;

  ctx.textAlign = "left";
  ctx.fillStyle = COLORS.date;
  ctx.font =
    "12px 'ZS Oilprint', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  ctx.fillText(dateLine, PAD_X, cursor);
  cursor += 16;

  ctx.fillStyle = COLORS.question;
  for (const line of questionLines) {
    ctx.fillText(line, PAD_X, cursor);
    cursor += questionLineHeight;
  }

  cursor += 12;
  const plaqueX = centerX - plaqueW / 2;
  const plaqueY = cursor;

  ctx.strokeStyle = COLORS.plaqueBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(plaqueX + 0.5, plaqueY + 0.5, plaqueW - 1, plaqueH - 1, 2);
  ctx.stroke();

  ctx.strokeStyle = COLORS.plaqueInner;
  ctx.beginPath();
  ctx.roundRect(plaqueX + 2.5, plaqueY + 2.5, plaqueW - 5, plaqueH - 5, 1);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = isSingle ? "middle" : "top";
  ctx.fillStyle = COLORS.keyword;
  ctx.font = isSingle
    ? "500 32px 'ZS Oilprint', 'PingFang SC', 'Hiragino Sans GB', sans-serif"
    : "500 24px 'ZS Oilprint', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  if (isSingle) {
    ctx.fillText(sealText, centerX, plaqueY + plaqueH / 2);
  } else {
    ctx.textBaseline = "top";
    drawCenteredText(
      ctx,
      sealText,
      centerX,
      plaqueY + plaquePadY,
      keywordTracking,
    );
  }
  ctx.textBaseline = "top";
  cursor += plaqueH;

  if (hasSubtitle) {
    cursor += subtitleGapAfterSeal;
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.subtitle;
    ctx.font =
      "400 14px 'ZS Oilprint', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
    drawCenteredText(ctx, `·  ${subtitle}  ·`, centerX, cursor, 2.2);
    cursor += subtitleLineHeight + bodyGapAfterSubtitle;
  } else {
    cursor += 12;
    ctx.strokeStyle = COLORS.rule;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD_X, cursor + 0.5);
    ctx.lineTo(PAD_X + contentWidth, cursor + 0.5);
    ctx.stroke();
    cursor += 12;
  }

  ctx.textAlign = "left";
  ctx.font =
    "14px 'ZS Oilprint', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  bodyBlocks.forEach((block) => {
    ctx.fillStyle = block.color;
    cursor = drawLeftWrappedBlock(
      ctx,
      block.lines,
      PAD_X,
      cursor,
      block.lineHeight,
    );
    cursor += block.gapAfter;
  });
  cursor += CONTENT_GAP.afterOracle;

  if (photoCount > 0) {
    for (let i = 0; i < photoCount; i += 1) {
      const x = PAD_X + i * (photoW + photoGap);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, cursor, photoW, photoH, 4);
      ctx.clip();
      drawImageCover(ctx, photos[i]!, x, cursor, photoW, photoH);
      ctx.restore();
      ctx.strokeStyle = COLORS.photoBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x + 0.5, cursor + 0.5, photoW - 1, photoH - 1, 4);
      ctx.stroke();
    }
    cursor += photoH + CONTENT_GAP.afterPhotos;
  }

  ctx.textAlign = "center";
  ctx.fillStyle = COLORS.watermark;
  ctx.font =
    "10px 'ZS Oilprint', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  drawCenteredText(ctx, "走神 · 神藏身边", centerX, cursor, 2.8);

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
