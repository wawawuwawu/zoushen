type GodSketchHintProps = {
  className?: string;
};

/**
 * 识神拍照区上方：虚线简笔画神像 + 轻柔浮动
 * （项目内无现成虚线素材，用 SVG 虚线描边实现）
 */
export function GodSketchHint({ className }: GodSketchHintProps) {
  return (
    <div
      className={["god-sketch-hint", className].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      <svg
        className="god-sketch-hint__svg"
        viewBox="0 0 120 148"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* 头光 */}
        <circle
          className="god-sketch-hint__stroke god-sketch-hint__halo"
          cx="60"
          cy="34"
          r="24"
        />
        <circle
          className="god-sketch-hint__stroke god-sketch-hint__halo-inner"
          cx="60"
          cy="34"
          r="18"
        />
        {/* 头 */}
        <ellipse
          className="god-sketch-hint__stroke"
          cx="60"
          cy="38"
          rx="11"
          ry="13"
        />
        {/* 肩袍 */}
        <path
          className="god-sketch-hint__stroke"
          d="M38 58
             C46 50 74 50 82 58
             C90 68 94 86 92 104
             C88 122 72 132 60 134
             C48 132 32 122 28 104
             C26 86 30 68 38 58 Z"
        />
        {/* 领口折线 */}
        <path
          className="god-sketch-hint__stroke"
          d="M52 60 C56 68 64 68 68 60"
        />
        {/* 合十手 */}
        <path
          className="god-sketch-hint__stroke"
          d="M54 86 C56 78 58 72 60 70 C62 72 64 78 66 86"
        />
        <path
          className="god-sketch-hint__stroke"
          d="M54 86 L66 86"
        />
        {/* 底座虚线 */}
        <path
          className="god-sketch-hint__stroke god-sketch-hint__base"
          d="M34 138 C46 144 74 144 86 138"
        />
      </svg>
    </div>
  );
}
