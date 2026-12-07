"use client";

import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { LeafTag } from "@/components/daily/LeafTag";
import type { OracleLeaf } from "@/lib/oracleWall/types";

type SacredTreeProps = {
  swaying: boolean;
  swayOffset?: number;
  leaves?: OracleLeaf[];
  highlightLeafId?: string | null;
  onNudge: () => void;
  onCanopyOpen: (leafId?: string) => void;
  onGestureAuthorize?: () => void;
};

function pointInSvg(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
) {
  const rect = svg.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * 320,
    y: ((clientY - rect.top) / rect.height) * 420,
  };
}

function isCanopyPoint(x: number, y: number) {
  // Elliptical canopy hit region
  const dx = (x - 160) / 105;
  const dy = (y - 165) / 95;
  return dx * dx + dy * dy <= 1 && y < 260;
}

export function SacredTree({
  swaying,
  swayOffset = 0,
  leaves = [],
  highlightLeafId,
  onNudge,
  onCanopyOpen,
  onGestureAuthorize,
}: SacredTreeProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const pointerStart = useRef<{
    x: number;
    y: number;
    t: number;
    svgX: number;
    svgY: number;
    inCanopy: boolean;
  } | null>(null);
  const nudgedRef = useRef(false);

  function handlePointerDown(event: ReactPointerEvent) {
    event.preventDefault();
    onGestureAuthorize?.();
    nudgedRef.current = false;
    const svg = svgRef.current;
    if (!svg) return;
    const local = pointInSvg(svg, event.clientX, event.clientY);
    pointerStart.current = {
      x: event.clientX,
      y: event.clientY,
      t: Date.now(),
      svgX: local.x,
      svgY: local.y,
      inCanopy: isCanopyPoint(local.x, local.y),
    };
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent) {
    const start = pointerStart.current;
    if (!start || nudgedRef.current) return;
    const dx = event.clientX - start.x;
    // Horizontal flick anywhere on the tree still shakes for daily drop
    if (Math.abs(dx) >= 28) {
      nudgedRef.current = true;
      onNudge();
    }
  }

  function handlePointerUp(event: ReactPointerEvent) {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start || nudgedRef.current) return;

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const dt = Date.now() - start.t;
    const moved = Math.hypot(dx, dy);

    if (start.inCanopy && moved < 16 && dt < 450) {
      // Find nearest leaf for reader entry
      let nearest: OracleLeaf | undefined;
      let best = Infinity;
      for (const leaf of leaves) {
        const dist = Math.hypot(leaf.x - start.svgX, leaf.y - start.svgY);
        if (dist < best) {
          best = dist;
          nearest = leaf;
        }
      }
      onCanopyOpen(nearest?.id);
      return;
    }

    // Trunk / lower tree: light tap or small flick → daily drop
    if (!start.inCanopy && ((moved < 14 && dt < 420) || Math.abs(dx) >= 18)) {
      onNudge();
    }
  }

  const tilt = Math.max(-10, Math.min(10, swayOffset));

  return (
    <div className="sacred-tree-stage relative mx-auto w-full max-w-sm">
      <svg
        ref={svgRef}
        viewBox="0 0 320 420"
        className={[
          "sacred-tree touch-none mx-auto h-auto w-full select-none",
          swaying ? "tree-sway-active" : "tree-idle",
        ].join(" ")}
        style={
          swaying
            ? { transformOrigin: "160px 390px" }
            : {
                transform: `rotate(${tilt}deg)`,
                transformOrigin: "160px 390px",
              }
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          pointerStart.current = null;
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <filter id="paperInk" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.9"
              numOctaves="2"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="0.8"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>

        <g
          className={swaying ? "tree-canopy tree-canopy--sway" : "tree-canopy"}
          filter="url(#paperInk)"
          fill="none"
          stroke="#8a7d6e"
          strokeWidth="1.2"
          strokeLinecap="round"
        >
          <path d="M160 70 C120 90 95 130 100 170 C70 165 55 200 80 225 C60 250 95 275 130 265 C140 295 180 300 200 270 C240 285 270 250 250 220 C275 200 265 160 235 165 C240 120 200 85 160 70 Z" />
          <path d="M118 150 C130 130 150 125 165 140" opacity="0.55" />
          <path d="M175 135 C190 125 215 140 220 160" opacity="0.45" />
          <path d="M140 200 C155 190 175 195 190 210" opacity="0.4" />
        </g>

        {/* Dense wish-leaf canopy */}
        <g className={swaying ? "leaf-canopy leaf-canopy--sway" : "leaf-canopy"}>
          {leaves.map((leaf) => (
            <LeafTag
              key={leaf.id}
              leaf={leaf}
              swaying={swaying}
              highlight={highlightLeafId === leaf.id}
            />
          ))}
        </g>

        <g
          className={swaying ? "tree-twigs tree-twigs--sway" : "tree-twigs"}
          fill="none"
          stroke="#9a8d7d"
          strokeWidth="1"
          strokeLinecap="round"
        >
          <path d="M150 95 C135 85 120 88 108 98" />
          <path d="M170 92 C188 80 205 84 218 96" />
          <path d="M130 175 C115 168 100 172 90 185" />
          <path d="M200 168 C218 160 235 168 245 180" />
        </g>

        <g className="tree-trunk" filter="url(#paperInk)">
          <path
            d="M148 250 C146 290 142 330 138 370 C155 375 175 375 188 370 C182 330 176 290 172 250 C168 235 152 235 148 250 Z"
            fill="rgba(250,247,242,0.35)"
            stroke="#7a6f62"
            strokeWidth="1.4"
          />
          <path
            d="M156 255 C154 300 150 340 148 368"
            fill="none"
            stroke="#9a8d7d"
            strokeWidth="0.9"
            opacity="0.7"
          />
          <path
            d="M168 258 C166 305 164 345 170 368"
            fill="none"
            stroke="#9a8d7d"
            strokeWidth="0.8"
            opacity="0.55"
          />
          <rect x="110" y="250" width="100" height="140" fill="transparent" />
        </g>
      </svg>
    </div>
  );
}
