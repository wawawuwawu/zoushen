"use client";

/** 合图从左到右：狗神 | 猫神 | 双头牛马神 */
export type DeityPortraitId = "dog" | "cat" | "oxhorse";

const DEITY_SRC: Record<DeityPortraitId, string> = {
  dog: "/shrine/dog.png",
  cat: "/shrine/cat.png",
  oxhorse: "/shrine/niuma.png",
};

const NAME_TO_ID: Record<string, DeityPortraitId> = {
  狗神: "dog",
  猫神: "cat",
  双头牛马神: "oxhorse",
  // 兼容旧签卡历史
  半人马神: "oxhorse",
};

export function deityIdFromName(name: string): DeityPortraitId | null {
  const trimmed = name.trim();
  if (trimmed in NAME_TO_ID) return NAME_TO_ID[trimmed]!;
  if (trimmed.includes("狗")) return "dog";
  if (trimmed.includes("猫")) return "cat";
  if (
    trimmed.includes("牛马") ||
    trimmed.includes("人马") ||
    trimmed.includes("牛")
  ) {
    return "oxhorse";
  }
  return null;
}

type DeityPortraitProps = {
  id: DeityPortraitId;
  className?: string;
  variant?: "full" | "icon";
  label?: string;
};

/**
 * 单尊透明立绘（public/shrine）。
 */
export function DeityPortrait({
  id,
  className = "",
  variant = "full",
  label,
}: DeityPortraitProps) {
  return (
    <img
      src={DEITY_SRC[id]}
      alt={label ?? id}
      draggable={false}
      suppressHydrationWarning
      className={[
        "pointer-events-none h-auto w-full max-w-none select-none object-contain [-webkit-touch-callout:none] [-webkit-user-select:none]",
        variant === "icon" ? "object-top" : "object-bottom",
        className,
      ].join(" ")}
    />
  );
}
