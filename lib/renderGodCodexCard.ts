import type { GodCodexCardData } from "@/components/GodCodexCard";
import { campLabel, lotNumberLabel } from "@/components/GodCodexCard";
import { stripSectionPrefix } from "@/lib/godCodexText";
import { formatHistoryTime } from "@/lib/historyDb";

const CSS_WIDTH = 390;
/** 标准竖版海报总高（≈3:5），与屏幕卡片 max-height 对齐 */
const CSS_HEIGHT = 660;
const PIXEL_RATIO = 2;
const PAD_X = 14;
/** 竖排区固定 225px，约 14 字/列 */
const CHARS_PER_COL = 14;
const BODY_CHAR_GAP = 15.2;
const OMIKUJI_H = 225;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图鉴照片加载失败"));
    img.src = src;
  });
}

function wrapVerticalColumns(
  text: string,
  maxCharsPerCol: number,
): string[][] {
  const chars = Array.from(text.replace(/\s+/g, ""));
  const cols: string[][] = [];
  let i = 0;
  while (i < chars.length) {
    cols.push(chars.slice(i, i + maxCharsPerCol));
    i += maxCharsPerCol;
  }
  return cols.length > 0 ? cols : [[""]];
}

/** vertical-rl：列从右往左排布 */
function drawVerticalColsRtl(
  ctx: CanvasRenderingContext2D,
  cols: string[][],
  startX: number,
  startY: number,
  colGap: number,
  charGap: number,
) {
  cols.forEach((col, colIndex) => {
    const x = startX - colIndex * colGap;
    col.forEach((ch, rowIndex) => {
      ctx.fillText(ch, x, startY + rowIndex * charGap);
    });
  });
}

function drawLabelWash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: number,
  isWhite: boolean,
) {
  const w = 16;
  const cx = x;
  const cy = y + h / 2;
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(w, h) * 0.55);
  if (isWhite) {
    g.addColorStop(0, "rgba(184,50,39,0.22)");
    g.addColorStop(0.55, "rgba(184,50,39,0.1)");
    g.addColorStop(1, "transparent");
  } else {
    g.addColorStop(0, "rgba(232,194,102,0.28)");
    g.addColorStop(0.55, "rgba(232,194,102,0.12)");
    g.addColorStop(1, "transparent");
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.55, h * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawCoverInPath(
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
    sy = Math.min((img.naturalHeight - sh) * 0.18, img.naturalHeight - sh);
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function organicPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + w * 0.46, y);
  ctx.bezierCurveTo(x + w * 0.72, y, x + w, y + h * 0.18, x + w, y + h * 0.42);
  ctx.bezierCurveTo(x + w, y + h * 0.72, x + w * 0.78, y + h, x + w * 0.48, y + h);
  ctx.bezierCurveTo(x + w * 0.2, y + h, x, y + h * 0.78, x, y + h * 0.48);
  ctx.bezierCurveTo(x, y + h * 0.18, x + w * 0.22, y, x + w * 0.46, y);
  ctx.closePath();
}

/** 静态兜底：浓郁多层金箔晕染（≈动画中段可见态，不依赖 opacity:0 帧） */
function drawSoftGoldHalo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  isWhite: boolean,
) {
  // 外扩约 30px 的圣光范围
  const extend = 32;
  const outerRx = rx + extend;
  const outerRy = ry + extend;

  const foil = isWhite
    ? [
        { rx: rx * 0.5, ry: ry * 0.5, rgb: "245,200,76", a: 0.95 },
        { rx: rx * 0.78, ry: ry * 0.78, rgb: "230,169,53", a: 0.7 },
        { rx: rx * 1.05, ry: ry * 1.05, rgb: "230,169,53", a: 0.38 },
        { rx: outerRx * 0.95, ry: outerRy * 0.95, rgb: "245,200,76", a: 0.18 },
        { rx: outerRx, ry: outerRy, rgb: "230,169,53", a: 0.08 },
      ]
    : [
        { rx: rx * 0.5, ry: ry * 0.5, rgb: "232,200,120", a: 0.75 },
        { rx: rx * 0.78, ry: ry * 0.78, rgb: "196,150,58", a: 0.55 },
        { rx: rx * 1.05, ry: ry * 1.05, rgb: "138,106,50", a: 0.32 },
        { rx: outerRx * 0.95, ry: outerRy * 0.95, rgb: "160,120,70", a: 0.16 },
        { rx: outerRx, ry: outerRy, rgb: "100,75,40", a: 0.07 },
      ];

  for (const layer of foil) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(layer.rx, layer.ry));
    g.addColorStop(0, `rgba(${layer.rgb},${layer.a})`);
    g.addColorStop(0.5, `rgba(${layer.rgb},${layer.a * 0.45})`);
    g.addColorStop(1, "transparent");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, layer.rx, layer.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 两圈静态“波纹”软环（模拟错峰动画中途的可见态）
  const rings = isWhite
    ? [
        { s: 1.05, rgb: "245,200,76", a: 0.42 },
        { s: 1.22, rgb: "230,169,53", a: 0.28 },
      ]
    : [
        { s: 1.05, rgb: "212,170,90", a: 0.36 },
        { s: 1.22, rgb: "140,100,50", a: 0.22 },
      ];

  for (const ring of rings) {
    const rrx = rx * ring.s + extend * 0.35;
    const rry = ry * ring.s + extend * 0.35;
    const g = ctx.createRadialGradient(cx, cy, Math.min(rrx, rry) * 0.55, cx, cy, Math.max(rrx, rry));
    g.addColorStop(0, "transparent");
    g.addColorStop(0.55, `rgba(${ring.rgb},${ring.a})`);
    g.addColorStop(0.78, `rgba(${ring.rgb},${ring.a * 0.35})`);
    g.addColorStop(1, "transparent");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rrx, rry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLabelColumn(
  ctx: CanvasRenderingContext2D,
  label: string[],
  x: number,
  y: number,
  gap: number,
  color: string,
  font: string,
) {
  ctx.fillStyle = color;
  ctx.font = font;
  label.forEach((ch, i) => {
    ctx.fillText(ch, x, y + i * gap);
  });
}

export async function renderGodCodexCard(data: GodCodexCardData) {
  const isWhite = data.polarity === "white";
  const colors = isWhite
    ? {
        bgTop: "#F7F1E6",
        bgWash: "rgba(255,186,140,0.14)",
        border: "#D7CBB8",
        date: "rgba(125,112,96,0.8)",
        chip: "#A63425",
        plaque: "#A63425",
        plaqueText: "#FAF3E8",
        label: "#B83227",
        body: "#2C2621",
        rail: "#C8B69E",
        footer: "rgba(125,112,96,0.72)",
        photoRim: "rgba(232,195,106,0.55)",
        photoInner: "rgba(255,245,230,0.28)",
      }
    : {
        bgTop: "#1A1917",
        bgWash: "rgba(90,70,130,0.2)",
        border: "#3A3630",
        date: "rgba(184,169,144,0.75)",
        chip: "#D4B896",
        plaque: "#151412",
        plaqueText: "#E8D5B0",
        label: "#E8C266",
        body: "#EFE6D6",
        rail: "#6A5D48",
        footer: "rgba(184,169,144,0.68)",
        photoRim: "rgba(196,165,116,0.55)",
        photoInner: "rgba(212,184,150,0.22)",
      };

  const photo = data.image ? await loadImage(data.image) : null;
  const contentWidth = CSS_WIDTH - PAD_X * 2;
  const centerX = CSS_WIDTH / 2;
  const dateLine = formatHistoryTime(data.createdAt);
  const lot = lotNumberLabel(data.createdAt);
  const badge = campLabel(data.polarity);

  const stageW = Math.min(140, contentWidth * 0.39);
  const stageH = (stageW * 4) / 3;
  const photoW = stageW * 0.82;
  const photoH = (photoW * 4) / 3;
  const plaqueH = 38;
  const haloPad = 18;

  const dutyText = stripSectionPrefix(data.duty);
  const pastLifeText = stripSectionPrefix(data.appearance_clue);
  const reminderText = stripSectionPrefix(data.reminder);

  const dutyLabel = Array.from("【神职】");
  const clueLabel = Array.from("【前世故事】");
  const mainLabel = Array.from("【见神启示】");
  const dutyCols = wrapVerticalColumns(dutyText, CHARS_PER_COL);
  const clueCols = wrapVerticalColumns(pastLifeText, CHARS_PER_COL);
  const reminderCols = wrapVerticalColumns(reminderText, CHARS_PER_COL);

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(CSS_WIDTH * PIXEL_RATIO);
  canvas.height = Math.round(CSS_HEIGHT * PIXEL_RATIO);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建绘图上下文");

  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  ctx.fillStyle = colors.bgTop;
  ctx.fillRect(0, 0, CSS_WIDTH, CSS_HEIGHT);

  const wash = ctx.createRadialGradient(70, 40, 10, 70, 40, 180);
  wash.addColorStop(0, colors.bgWash);
  wash.addColorStop(1, "transparent");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, CSS_WIDTH, CSS_HEIGHT);

  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(9.5, 9.5, CSS_WIDTH - 19, CSS_HEIGHT - 19);

  let cursor = 10;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillStyle = colors.date;
  ctx.font =
    "12px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  ctx.fillText(dateLine, PAD_X, cursor);

  ctx.textAlign = "right";
  ctx.fillStyle = colors.chip;
  ctx.font = "12px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  ctx.fillText(badge, CSS_WIDTH - PAD_X, cursor);
  cursor += 18;

  const plaqueW = contentWidth * 0.92;
  const plaqueX = centerX - plaqueW / 2;
  ctx.fillStyle = colors.plaque;
  ctx.beginPath();
  ctx.roundRect(plaqueX, cursor, plaqueW, plaqueH, [24, 24, 12, 12]);
  ctx.fill();
  if (!isWhite) {
    ctx.strokeStyle = colors.photoRim;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = colors.plaqueText;
  ctx.font = "500 16px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  ctx.fillText(data.god_name, centerX, cursor + 12);
  cursor += plaqueH + 10 + haloPad;

  const stageY = cursor;
  const haloCx = centerX;
  const haloCy = stageY + stageH / 2;
  drawSoftGoldHalo(ctx, haloCx, haloCy, photoW * 0.52, photoH * 0.52, isWhite);

  if (photo) {
    const px = centerX - photoW / 2;
    const py = haloCy - photoH / 2;
    ctx.save();
    organicPath(ctx, px, py, photoW, photoH);
    ctx.clip();
    drawCoverInPath(ctx, photo, px, py, photoW, photoH);
    ctx.restore();

    ctx.strokeStyle = colors.photoRim;
    ctx.lineWidth = 1.5;
    organicPath(ctx, px, py, photoW, photoH);
    ctx.stroke();

    ctx.strokeStyle = colors.photoInner;
    ctx.lineWidth = 1;
    organicPath(ctx, px + 3, py + 3, photoW - 6, photoH - 6);
    ctx.stroke();
  }
  cursor += stageH + haloPad + 10;

  // 从右往左：见神启示（主）| 前世故事 | 神职
  const zoneW = contentWidth;
  const smW = zoneW * 0.22;
  const railGap = 8;
  const dutyLeft = PAD_X + 6;
  const rail1X = PAD_X + smW + railGap * 0.5;
  const clueLeft = rail1X + railGap * 0.5 + 6;
  const rail2X = clueLeft + smW - 6;
  const mainRight = CSS_WIDTH - PAD_X - 8;
  const mainLabelX = mainRight;
  const dutyLabelX = dutyLeft + smW - 10;
  const clueLabelX = clueLeft + smW - 10;

  ctx.strokeStyle = colors.rail;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.moveTo(rail1X + 0.5, cursor);
  ctx.lineTo(rail1X + 0.5, cursor + OMIKUJI_H - 4);
  ctx.moveTo(rail2X + 0.5, cursor);
  ctx.lineTo(rail2X + 0.5, cursor + OMIKUJI_H - 4);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const labelGap = 15.2;
  const colGap = 18; // 左右列距，对应 line-height 1.85
  const labelFont =
    "700 12px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  const bodyFont = "14px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";

  // 神职（最左栏，标题在栏右侧）
  drawLabelWash(ctx, dutyLabelX, cursor, dutyLabel.length * labelGap, isWhite);
  drawLabelColumn(ctx, dutyLabel, dutyLabelX, cursor, labelGap, colors.label, labelFont);
  ctx.fillStyle = colors.body;
  ctx.font = bodyFont;
  drawVerticalColsRtl(
    ctx,
    dutyCols,
    dutyLabelX - colGap,
    cursor,
    colGap,
    BODY_CHAR_GAP,
  );

  // 前世故事（中栏）
  drawLabelWash(ctx, clueLabelX, cursor, clueLabel.length * labelGap, isWhite);
  drawLabelColumn(ctx, clueLabel, clueLabelX, cursor, labelGap, colors.label, labelFont);
  ctx.fillStyle = colors.body;
  ctx.font = bodyFont;
  drawVerticalColsRtl(
    ctx,
    clueCols,
    clueLabelX - colGap,
    cursor,
    colGap,
    BODY_CHAR_GAP,
  );

  // 见神启示（最右主栏）
  drawLabelWash(ctx, mainLabelX, cursor, mainLabel.length * labelGap, isWhite);
  drawLabelColumn(ctx, mainLabel, mainLabelX, cursor, labelGap, colors.label, labelFont);
  ctx.fillStyle = colors.body;
  ctx.font = bodyFont;
  drawVerticalColsRtl(
    ctx,
    reminderCols,
    mainLabelX - colGap,
    cursor,
    colGap,
    BODY_CHAR_GAP,
  );

  cursor += OMIKUJI_H + 8;

  ctx.textAlign = "left";
  ctx.fillStyle = colors.footer;
  ctx.font =
    "10px 'Taipei Sans TC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
  ctx.fillText(lot, PAD_X, cursor);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error("图鉴图片生成失败"));
    }, "image/png");
  });

  return {
    blob,
    dataUrl: canvas.toDataURL("image/png"),
    width: canvas.width,
    height: canvas.height,
  };
}
