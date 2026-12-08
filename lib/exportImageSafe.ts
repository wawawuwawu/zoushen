/** 手机端控制截图像素倍率，降低内存爆掉导致的空白画布 */
export function safeExportPixelRatio(cap = 1.75): number {
  if (typeof window === "undefined") return 1.5;
  const dpr = window.devicePixelRatio || 1;
  // 窄屏 / 低内存设备更保守
  const narrow =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(max-width: 480px)").matches;
  const softCap = narrow ? Math.min(cap, 1.35) : cap;
  return Math.max(1, Math.min(softCap, dpr));
}

export async function waitTwoFrames() {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

export async function waitImageReady(
  img: HTMLImageElement,
  timeoutMs = 4_000,
): Promise<void> {
  if (!img.src) return;

  const withTimeout = <T,>(p: Promise<T>) =>
    Promise.race([
      p,
      new Promise<T>((_, reject) => {
        window.setTimeout(() => reject(new Error("图片加载超时")), timeoutMs);
      }),
    ]);

  if (!img.complete || img.naturalWidth === 0) {
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const onLoad = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error("图片加载失败"));
        };
        const cleanup = () => {
          img.removeEventListener("load", onLoad);
          img.removeEventListener("error", onError);
        };
        img.addEventListener("load", onLoad);
        img.addEventListener("error", onError);
      }),
    );
  }

  if (typeof img.decode === "function") {
    try {
      await img.decode();
    } catch {
      // 部分机型 decode 抛错但仍可绘制
    }
  }
}

/** 等容器内所有 <img> 就绪（complete + naturalWidth） */
export async function waitElementImages(
  root: HTMLElement,
  timeoutMs = 4_000,
): Promise<void> {
  const imgs = Array.from(root.querySelectorAll("img"));
  await Promise.all(
    imgs.map(async (img) => {
      try {
        // 非 data/blob 尽量声明跨域，便于 canvas 读像素
        if (
          img.src &&
          !img.src.startsWith("data:") &&
          !img.src.startsWith("blob:") &&
          !img.crossOrigin
        ) {
          img.crossOrigin = "anonymous";
        }
        await waitImageReady(img, timeoutMs);
      } catch {
        // 单张失败不阻断整卡导出，由后续 blank 检测 / 兜底处理
      }
    }),
  );
}

export function assertUsableDataUrl(dataUrl: string, minLen = 1_200) {
  if (!dataUrl.startsWith("data:image/")) {
    throw new Error("截图格式异常");
  }
  if (dataUrl.length < minLen) {
    throw new Error("截图内容过少");
  }
}

/** 抽样检测是否接近空白/纯色（灰白黑屏） */
export async function isMostlyBlankDataUrl(dataUrl: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const nw = img.naturalWidth || 0;
        const nh = img.naturalHeight || 0;
        if (nw < 4 || nh < 4) {
          resolve(true);
          return;
        }
        const w = Math.min(48, nw);
        const h = Math.min(48, nh);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(false);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);
        let sum = 0;
        let sumSq = 0;
        let n = 0;
        let opaque = 0;
        for (let i = 0; i < data.length; i += 16) {
          const a = data[i + 3]!;
          if (a < 12) continue;
          opaque += 1;
          const y =
            0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
          sum += y;
          sumSq += y * y;
          n += 1;
        }
        if (opaque < 8 || n < 8) {
          resolve(true);
          return;
        }
        const mean = sum / n;
        const variance = sumSq / n - mean * mean;
        // 几乎无对比度 → 空白/纯色灰白黑屏
        resolve(variance < 18);
      } catch {
        resolve(false);
      }
    };
    img.onerror = () => resolve(true);
    img.src = dataUrl;
  });
}

export async function assertNotBlankDataUrl(dataUrl: string) {
  assertUsableDataUrl(dataUrl);
  if (await isMostlyBlankDataUrl(dataUrl)) {
    throw new Error("截图接近空白");
  }
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label = "操作超时",
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      window.setTimeout(() => reject(new Error(label)), timeoutMs);
    }),
  ]);
}

/** dataURL → Blob，避免超大 base64 反复 fetch 失败 */
export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  if (!blob || blob.size < 80) {
    throw new Error("图片 Blob 无效");
  }
  return blob;
}

export function isWeChatBrowser() {
  if (typeof navigator === "undefined") return false;
  return /MicroMessenger/i.test(navigator.userAgent);
}

export function canShareFiles(file: File) {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  );
}
