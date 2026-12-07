import type { CSSProperties } from "react";

/** 归一化 0–1000：[ymin, xmin, ymax, xmax] */
export type SubjectBox = [number, number, number, number];

function clamp1000(n: number) {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1000, Math.max(0, n));
}

export function normalizeSubjectBox(raw: unknown): SubjectBox | undefined {
  if (!Array.isArray(raw) || raw.length < 4) return undefined;
  const nums = raw.slice(0, 4).map((v) => clamp1000(Number(v)));
  const [ymin, xmin, ymax, xmax] = nums as SubjectBox;
  if (ymax <= ymin || xmax <= xmin) return undefined;
  return [ymin, xmin, ymax, xmax];
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith("data:") && !src.startsWith("blob:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("肖像加载失败"));
    img.src = src;
  });
}

/**
 * 按 subject_box 离屏裁成 3:4 同源 JPEG dataURL。
 * 导出截图不再依赖 CSS transform:scale，避免头像空白。
 */
export async function bakePortraitDataUrl(
  imageSrc: string,
  box?: SubjectBox | null,
  outWidth = 512,
): Promise<string> {
  const img = await loadImageElement(imageSrc);
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  if (!nw || !nh) throw new Error("肖像尺寸无效");

  const targetRatio = 3 / 4; // w/h
  let sx = 0;
  let sy = 0;
  let sw = nw;
  let sh = nh;

  if (box) {
    const [ymin, xmin, ymax, xmax] = box;
    let x0 = (xmin / 1000) * nw;
    let y0 = (ymin / 1000) * nh;
    let x1 = (xmax / 1000) * nw;
    let y1 = (ymax / 1000) * nh;
    const padX = (x1 - x0) * 0.22;
    const padY = (y1 - y0) * 0.22;
    x0 = Math.max(0, x0 - padX);
    y0 = Math.max(0, y0 - padY);
    x1 = Math.min(nw, x1 + padX);
    y1 = Math.min(nh, y1 + padY);

    let bw = x1 - x0;
    let bh = y1 - y0;
    const cover = Math.max(bw / nw, bh / nh);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;

    // 主角偏小时推近；再规范成 3:4
    if (cover > 0 && cover < 0.5) {
      bw = Math.max(bw * 1.65, nw * 0.32);
      bh = bw / targetRatio;
      if (bh < (y1 - y0) * 1.5) {
        bh = (y1 - y0) * 1.5;
        bw = bh * targetRatio;
      }
    } else if (bw / bh > targetRatio) {
      bh = bw / targetRatio;
    } else {
      bw = bh * targetRatio;
    }

    sx = Math.max(0, Math.min(nw - bw, cx - bw / 2));
    sy = Math.max(0, Math.min(nh - bh, cy - bh / 2));
    sw = Math.min(bw, nw - sx);
    sh = Math.min(bh, nh - sy);
  } else {
    const ir = nw / nh;
    if (ir > targetRatio) {
      sh = nh;
      sw = sh * targetRatio;
      sx = (nw - sw) / 2;
      sy = 0;
    } else {
      sw = nw;
      sh = sw / targetRatio;
      sx = 0;
      sy = Math.min((nh - sh) * 0.18, nh - sh);
    }
  }

  const outH = Math.round(outWidth / targetRatio);
  const canvas = document.createElement("canvas");
  canvas.width = outWidth;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建裁切画布");
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outWidth, outH);
  return canvas.toDataURL("image/jpeg", 0.92);
}

/** 裁切后的肖像仅用 cover 居中，不再 transform scale */
export function portraitFocusStyle(): CSSProperties {
  return {
    objectFit: "cover",
    objectPosition: "center 18%",
  };
}
