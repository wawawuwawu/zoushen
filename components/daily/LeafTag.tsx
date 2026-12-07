import type { OracleLeaf } from "@/lib/oracleWall/types";

type LeafTagProps = {
  leaf: OracleLeaf;
  swaying?: boolean;
  highlight?: boolean;
};

/** Tiny paper tag for far-view canopy density */
export function LeafTag({ leaf, swaying, highlight }: LeafTagProps) {
  return (
    <g transform={`translate(${leaf.x} ${leaf.y}) rotate(${leaf.rotate}) scale(${leaf.scale * 0.42})`}>
      <g
        className={swaying ? "leaf-tag leaf-tag--sway" : "leaf-tag"}
        style={{
          ["--leaf-delay" as string]: `${(Math.round(leaf.x + leaf.y) % 17) * 100}ms`,
        }}
      >
        <rect
          x={-18}
          y={-12}
          width={36}
          height={24}
          rx={1.5}
          fill={highlight ? "rgba(250,247,242,0.98)" : "rgba(250,247,242,0.82)"}
          stroke={highlight ? "#c4a882" : "#d9cfc3"}
          strokeWidth={1}
        />
        <g transform="translate(-14 -8) scale(0.55)" opacity={0.72}>
          {leaf.strokes.map((stroke, index) => (
            <path
              key={`${leaf.id}-s-${index}`}
              d={stroke.d}
              fill="none"
              stroke={stroke.color}
              strokeWidth={stroke.width}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </g>
        <text
          x={0}
          y={7}
          textAnchor="middle"
          fill="#8a7d6e"
          fontSize="5.5"
          opacity={0.85}
          style={{ fontFamily: "var(--zs-font-kai)" }}
        >
          {leaf.text.slice(0, 4)}
        </text>
      </g>
    </g>
  );
}
