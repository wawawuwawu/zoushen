import { formatDailyDate, getRelicById, type DailyRelic } from "@/lib/dailyRelics";
import type { DailyOracleRecord } from "@/lib/dailyOracleDb";

const CSS_WIDTH = 390;
const PIXEL_RATIO = 2;
const PAD_X = 28;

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
      if (ctx.measureText(next).width <= maxWidth) current = next;
      else {
        if (current) lines.push(current);
        current = char;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [""];
}

function splitParagraphs(text: string) {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function drawRelicIcon(
  ctx: CanvasRenderingContext2D,
  relic: DailyRelic,
  cx: number,
  cy: number,
  size: number,
) {
  const scale = size / 32;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(scale, scale);
  ctx.strokeStyle = "#8A7D6E";
  ctx.lineWidth = 1.15;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const d of relic.paths) {
    const path = new Path2D(d);
    ctx.stroke(path);
  }
  for (const circle of relic.circles ?? []) {
    ctx.beginPath();
    ctx.arc(circle.cx, circle.cy, circle.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export async function renderDailyOracleCard(record: DailyOracleRecord) {
  const relic = getRelicById(record.relicId);
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new Error("当前环境不支持 Canvas");

  const contentWidth = CSS_WIDTH - PAD_X * 2;
  const paragraphs = splitParagraphs(record.oracle);
  measure.font =
    "14px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  const lineHeight = 26;
  const paragraphGap = 12;
  const lineGroups = paragraphs.map((p) => wrapText(measure, p, contentWidth));

  let cssHeight = 36 + 14 + 18 + 56 + 18 + 34 + 18 + 16;
  lineGroups.forEach((lines, i) => {
    cssHeight += lines.length * lineHeight;
    if (i < lineGroups.length - 1) cssHeight += paragraphGap;
  });
  cssHeight += 40;

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(CSS_WIDTH * PIXEL_RATIO);
  canvas.height = Math.round(cssHeight * PIXEL_RATIO);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建绘图上下文");

  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  ctx.fillStyle = "#f6f3eb";
  ctx.fillRect(0, 0, CSS_WIDTH, cssHeight);
  ctx.strokeStyle = "#D9CFC3";
  ctx.strokeRect(12.5, 12.5, CSS_WIDTH - 25, cssHeight - 25);

  let y = 36;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#B3A594";
  ctx.font =
    "12px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  ctx.fillText(formatDailyDate(record.dateKey), CSS_WIDTH / 2, y);
  y += 28;

  drawRelicIcon(ctx, relic, CSS_WIDTH / 2, y + 24, 48);
  y += 56;
  ctx.fillStyle = "#8A7D6E";
  ctx.font =
    "12px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  ctx.fillText(relic.name, CSS_WIDTH / 2, y);
  y += 28;

  ctx.fillStyle = "#6D6256";
  ctx.font =
    "700 30px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  ctx.fillText(record.keyword, CSS_WIDTH / 2, y);
  y += 34;
  ctx.fillStyle = "#B3A594";
  ctx.font =
    "12px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  ctx.fillText(record.deity, CSS_WIDTH / 2, y);
  y += 26;

  ctx.textAlign = "left";
  ctx.fillStyle = "#6D6256";
  ctx.font =
    "14px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  lineGroups.forEach((lines, index) => {
    for (const line of lines) {
      ctx.fillText(line, PAD_X, y);
      y += lineHeight;
    }
    if (index < lineGroups.length - 1) y += paragraphGap;
  });

  y += 18;
  ctx.textAlign = "center";
  ctx.fillStyle = "#C2B6A6";
  ctx.font =
    "10px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  ctx.fillText("走神 · 每日神谕", CSS_WIDTH / 2, y);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("导出失败"))),
      "image/png",
    );
  });

  return { blob, dataUrl: canvas.toDataURL("image/png") };
}
