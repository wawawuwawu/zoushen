import type { OracleCardData } from "@/components/OracleCard";
import { renderOracleCard } from "@/lib/renderOracleCard";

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

export async function shareOrPreviewOracleCard(
  data: OracleCardData,
  options: {
    filename?: string;
    onPreview: (dataUrl: string) => void;
  },
) {
  const { blob, dataUrl } = await renderOracleCard(data);
  const filename = options.filename ?? `走神签-${Date.now()}.png`;
  const file = new File([blob], filename, { type: "image/png" });

  const preferNativeShare = !isWeChatBrowser() && canShareFiles(file);

  if (preferNativeShare) {
    try {
      await navigator.share({
        files: [file],
        title: "走神 · 今日卦象",
        text: "走神 · 即刻外应",
      });
      return { mode: "share" as const };
    } catch (error) {
      if (
        error instanceof Error &&
        /AbortError|canceled|cancelled/i.test(error.name + error.message)
      ) {
        return { mode: "cancelled" as const };
      }
      // Unexpected share failure → fall through to preview.
    }
  }

  options.onPreview(dataUrl);
  return { mode: "preview" as const };
}
