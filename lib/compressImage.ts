/**
 * 竖屏正立压缩：兼容手机 EXIF 方向，输出 3:4 竖图 JPEG。
 * 用于系统相机 / 相册选图（无 getUserMedia 实时流时同样适用）。
 */

/** 长边上线：兼顾豆包看图清晰度与 Vercel 上传体积 */
const MAX_IMAGE_SIDE = 1024;
const JPEG_QUALITY = 0.7;
/** 竖屏成片比例：宽 / 高 = 3 / 4 */
const PORTRAIT_RATIO = 3 / 4;

function yieldToMain() {
  return new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

async function loadImageElement(file: File) {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("图片解码失败"));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** 从 JPEG 读取 EXIF Orientation（1–8）；失败则返回 1 */
async function readExifOrientation(file: File): Promise<number> {
  try {
    const buffer = await file.slice(0, 128 * 1024).arrayBuffer();
    const view = new DataView(buffer);
    if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return 1;

    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      const marker = view.getUint16(offset);
      offset += 2;
      if ((marker & 0xff00) !== 0xff00) break;
      if (marker === 0xffe1) {
        // APP1
        break;
      }
      if (marker === 0xffda) return 1; // SOS
      const size = view.getUint16(offset);
      if (size < 2) return 1;
      offset += size;
    }

    if (offset + 8 > view.byteLength) return 1;
    const app1Length = view.getUint16(offset);
    offset += 2;
    if (offset + 6 > view.byteLength) return 1;
    // "Exif\0\0"
    if (
      view.getUint32(offset) !== 0x45786966 ||
      view.getUint16(offset + 4) !== 0
    ) {
      return 1;
    }
    const tiffStart = offset + 6;
    if (tiffStart + 8 > view.byteLength) return 1;

    const little =
      view.getUint16(tiffStart) === 0x4949; /* II */
    const get16 = (o: number) =>
      little ? view.getUint16(o, true) : view.getUint16(o, false);
    const get32 = (o: number) =>
      little ? view.getUint32(o, true) : view.getUint32(o, false);

    if (get16(tiffStart + 2) !== 0x002a) return 1;
    const ifd0 = tiffStart + get32(tiffStart + 4);
    if (ifd0 + 2 > view.byteLength) return 1;
    const entries = get16(ifd0);
    for (let i = 0; i < entries; i++) {
      const entry = ifd0 + 2 + i * 12;
      if (entry + 12 > view.byteLength) break;
      if (get16(entry) === 0x0112) {
        const value = get16(entry + 8);
        return value >= 1 && value <= 8 ? value : 1;
      }
    }
    return 1;
  } catch {
    return 1;
  }
}

/**
 * 按 EXIF orientation 把源图画到目标尺寸的画布上（像素已正立）。
 * orientation 约定同 EXIF 1–8。
 */
function drawOriented(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  source: CanvasImageSource,
  sw: number,
  sh: number,
  orientation: number,
) {
  const dw = orientation >= 5 ? sh : sw;
  const dh = orientation >= 5 ? sw : sh;

  switch (orientation) {
    case 2:
      ctx.translate(dw, 0);
      ctx.scale(-1, 1);
      break;
    case 3:
      ctx.translate(dw, dh);
      ctx.rotate(Math.PI);
      break;
    case 4:
      ctx.translate(0, dh);
      ctx.scale(1, -1);
      break;
    case 5:
      ctx.rotate(0.5 * Math.PI);
      ctx.scale(1, -1);
      break;
    case 6:
      ctx.rotate(0.5 * Math.PI);
      ctx.translate(0, -sh);
      break;
    case 7:
      ctx.rotate(0.5 * Math.PI);
      ctx.translate(dw, -sh);
      ctx.scale(-1, 1);
      break;
    case 8:
      ctx.rotate(-0.5 * Math.PI);
      ctx.translate(-sw, 0);
      break;
    default:
      break;
  }
  ctx.drawImage(source, 0, 0, sw, sh);
  return { width: dw, height: dh };
}

/** 居中 cover 裁成竖屏 3:4 */
function portraitCoverRect(sw: number, sh: number) {
  const srcRatio = sw / sh;
  if (srcRatio > PORTRAIT_RATIO) {
    const tw = sh * PORTRAIT_RATIO;
    return { sx: (sw - tw) / 2, sy: 0, sw: tw, sh };
  }
  const th = sw / PORTRAIT_RATIO;
  return { sx: 0, sy: (sh - th) / 2, sw, sh: th };
}

async function canvasToJpegFile(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  fileName: string,
  quality = JPEG_QUALITY,
): Promise<File> {
  const q = Math.min(1, Math.max(0.4, quality));
  const blob =
    "convertToBlob" in canvas
      ? await canvas.convertToBlob({
          type: "image/jpeg",
          quality: q,
        })
      : await new Promise<Blob>((resolve, reject) => {
          (canvas as HTMLCanvasElement).toBlob(
            (result) => {
              if (result) resolve(result);
              else reject(new Error("图片压缩失败"));
            },
            "image/jpeg",
            q,
          );
        });

  return new File([blob], fileName, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
}

export type CompressImageOptions = {
  /** 默认 true：竖屏 3:4 cover（三张牌/识神）；小纸条传 false 保留横屏原比例 */
  portraitCover?: boolean;
  maxSide?: number;
  /** JPEG 质量，默认 0.7 */
  quality?: number;
};

/**
 * 解码 → 正立（尊重 EXIF）→（可选）竖屏 3:4 cover → 压缩 JPEG。
 */
export async function compressImageToJpeg(
  file: File,
  options: CompressImageOptions = {},
): Promise<File> {
  const portraitCover = options.portraitCover !== false;
  const maxSide = options.maxSide ?? MAX_IMAGE_SIDE;
  const quality = options.quality ?? JPEG_QUALITY;
  await yieldToMain();
  const outName = `${(file.name.replace(/\.[^.]+$/, "") || "photo").slice(0, 40)}.jpg`;

  try {
    let upright: ImageBitmap | HTMLCanvasElement;
    let uw: number;
    let uh: number;

    // 优先：浏览器按 EXIF 自动摆正
    if (typeof createImageBitmap === "function") {
      try {
        const oriented = await createImageBitmap(file, {
          imageOrientation: "from-image",
        } as ImageBitmapOptions);
        upright = oriented;
        uw = oriented.width;
        uh = oriented.height;
      } catch {
        const raw = await createImageBitmap(file);
        const orientation = await readExifOrientation(file);
        if (orientation === 1) {
          upright = raw;
          uw = raw.width;
          uh = raw.height;
        } else {
          const ow = orientation >= 5 ? raw.height : raw.width;
          const oh = orientation >= 5 ? raw.width : raw.height;
          const canvas = document.createElement("canvas");
          canvas.width = ow;
          canvas.height = oh;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("无法创建画布");
          drawOriented(ctx, raw, raw.width, raw.height, orientation);
          raw.close();
          upright = canvas;
          uw = ow;
          uh = oh;
        }
      }
    } else {
      const image = await loadImageElement(file);
      const orientation = await readExifOrientation(file);
      const ow = orientation >= 5 ? image.naturalHeight : image.naturalWidth;
      const oh = orientation >= 5 ? image.naturalWidth : image.naturalHeight;
      const canvas = document.createElement("canvas");
      canvas.width = ow;
      canvas.height = oh;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("无法创建画布");
      drawOriented(
        ctx,
        image,
        image.naturalWidth,
        image.naturalHeight,
        orientation,
      );
      upright = canvas;
      uw = ow;
      uh = oh;
    }

    await yieldToMain();

    const crop = portraitCover
      ? portraitCoverRect(uw, uh)
      : { sx: 0, sy: 0, sw: uw, sh: uh };
    const cropW = crop.sw;
    const cropH = crop.sh;
    const scale = Math.min(1, maxSide / Math.max(cropW, cropH));
    const tw = Math.max(1, Math.round(cropW * scale));
    const th = Math.max(1, Math.round(cropH * scale));

    const out =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(tw, th)
        : document.createElement("canvas");
    if ("width" in out) {
      out.width = tw;
      out.height = th;
    }
    const ctx = out.getContext("2d") as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) throw new Error("无法创建画布");

    ctx.drawImage(
      upright,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      0,
      0,
      tw,
      th,
    );

    if ("close" in upright && typeof upright.close === "function") {
      upright.close();
    }

    return await canvasToJpegFile(out, outName, quality);
  } catch {
    // 兜底：尽量正立缩放，不做裁切也比横着好
    try {
      await yieldToMain();
      const orientation = await readExifOrientation(file);
      const image = await loadImageElement(file);
      const ow =
        orientation >= 5 ? image.naturalHeight : image.naturalWidth;
      const oh =
        orientation >= 5 ? image.naturalWidth : image.naturalHeight;
      const scale = Math.min(1, maxSide / Math.max(ow, oh));
      const tw = Math.max(1, Math.round(ow * scale));
      const th = Math.max(1, Math.round(oh * scale));
      const canvas = document.createElement("canvas");
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.save();
      // 缩放到目标后再画方向：先在逻辑尺寸上变换
      const full = document.createElement("canvas");
      full.width = ow;
      full.height = oh;
      const fctx = full.getContext("2d");
      if (!fctx) return file;
      drawOriented(
        fctx,
        image,
        image.naturalWidth,
        image.naturalHeight,
        orientation,
      );
      ctx.drawImage(full, 0, 0, tw, th);
      return await canvasToJpegFile(canvas, outName, quality);
    } catch {
      return file;
    }
  }
}
