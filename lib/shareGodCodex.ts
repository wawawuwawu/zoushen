import { toBlob, toPng } from "html-to-image";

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

async function waitTwoFrames() {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

/** 等肖像烘焙成同源 dataURL 且 img 解码完成，避免截图空白椭圆 */
async function waitPortraitBaked(element: HTMLElement, timeoutMs = 3500) {
  const getImg = () =>
    element.querySelector(
      "img.god-portrait-frame__img",
    ) as HTMLImageElement | null;

  const ready = () => {
    const img = getImg();
    if (!img?.src?.startsWith("data:")) return false;
    return img.complete && img.naturalWidth > 0;
  };

  if (ready()) return;
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const img = getImg();
    if (img?.src?.startsWith("data:") && !img.complete) {
      try {
        await img.decode();
      } catch {
        /* ignore decode race */
      }
    }
    if (ready()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

/**
 * 对屏幕上正在展示的签文卡片 DOM 做高清截图。
 * 导出时强制静态模式（无动态波纹 / 无滤镜），肖像必须为同源 dataURL。
 */
export async function captureGodCodexElement(element: HTMLElement) {
  await waitPortraitBaked(element);
  element.classList.add("god-codex-card--exporting");
  element.classList.add("god-codex-card--static");
  await waitTwoFrames();

  const options = {
    cacheBust: true,
    pixelRatio: 2,
    backgroundColor: undefined as string | undefined,
    skipFonts: false,
  };

  try {
    const blob = await toBlob(element, options);
    if (!blob) {
      const dataUrl = await toPng(element, options);
      const res = await fetch(dataUrl);
      return { blob: await res.blob(), dataUrl };
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("预览图读取失败"));
      reader.readAsDataURL(blob);
    });
    return { blob, dataUrl };
  } finally {
    element.classList.remove("god-codex-card--exporting");
    // 结果页原本是 live：去掉临时 static；图鉴回看本身已是 static，保留无妨
    if (element.getAttribute("data-motion") === "live") {
      element.classList.remove("god-codex-card--static");
    }
  }
}

export async function shareOrPreviewGodCodex(options: {
  element: HTMLElement;
  filename?: string;
  godName?: string;
  onPreview: (dataUrl: string) => void;
}) {
  const { blob, dataUrl } = await captureGodCodexElement(options.element);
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
      return { mode: "share" as const };
    } catch (error) {
      if (
        error instanceof Error &&
        /AbortError|canceled|cancelled/i.test(error.name + error.message)
      ) {
        return { mode: "cancelled" as const };
      }
    }
  }

  options.onPreview(dataUrl);
  return { mode: "preview" as const };
}
