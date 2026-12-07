"use client";

export type HomeMode = "guanwu" | "chuchiao";

type ModeSwitchProps = {
  mode: HomeMode;
  onChange: (mode: HomeMode) => void;
};

/**
 * 首页双模式轻量胶囊：观物 / 出窍。
 */
export function ModeSwitch({ mode, onChange }: ModeSwitchProps) {
  return (
    <div className="mode-switch" role="tablist" aria-label="玩法切换">
      <button
        type="button"
        role="tab"
        aria-selected={mode === "guanwu"}
        onClick={() => onChange("guanwu")}
        className={[
          "mode-switch__item",
          mode === "guanwu" ? "is-active" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        观物 · 走神签
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "chuchiao"}
        onClick={() => onChange("chuchiao")}
        className={[
          "mode-switch__item",
          mode === "chuchiao" ? "is-active" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        出窍 · 识神
      </button>
    </div>
  );
}
