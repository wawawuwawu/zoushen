"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { pointsToPath } from "@/lib/oracleWall/oracleWallService";
import type { BrushColor, LeafStroke } from "@/lib/oracleWall/types";

const BRUSHES: Array<{ color: BrushColor; label: string }> = [
  { color: "#2C2C2C", label: "炭笔" },
  { color: "#B84A39", label: "朱砂" },
  { color: "#4A6B5D", label: "松烟" },
];

type LeafSketchDrawerProps = {
  open: boolean;
  onClose: () => void;
  onHang: (payload: { text: string; strokes: LeafStroke[] }) => Promise<void>;
};

export function LeafSketchDrawer({
  open,
  onClose,
  onHang,
}: LeafSketchDrawerProps) {
  const [color, setColor] = useState<BrushColor>("#2C2C2C");
  const [strokes, setStrokes] = useState<LeafStroke[]>([]);
  const [draft, setDraft] = useState<LeafStroke | null>(null);
  const [text, setText] = useState("");
  const [hanging, setHanging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drawing = useRef(false);
  const currentPoints = useRef<{ x: number; y: number }[]>([]);
  const svgRef = useRef<SVGSVGElement>(null);

  if (!open) return null;

  function toLocalPoint(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return { x: 24, y: 24 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 48,
      y: ((clientY - rect.top) / rect.height) * 48,
    };
  }

  function handlePointerDown(event: ReactPointerEvent) {
    event.preventDefault();
    drawing.current = true;
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    currentPoints.current = [toLocalPoint(event.clientX, event.clientY)];
    setDraft({
      color,
      width: 1.6,
      d: pointsToPath(currentPoints.current),
      points: [...currentPoints.current],
    });
  }

  function handlePointerMove(event: ReactPointerEvent) {
    if (!drawing.current) return;
    currentPoints.current.push(toLocalPoint(event.clientX, event.clientY));
    setDraft({
      color,
      width: 1.6,
      d: pointsToPath(currentPoints.current),
      points: [...currentPoints.current],
    });
  }

  function handlePointerUp() {
    if (!drawing.current) return;
    drawing.current = false;
    const points = currentPoints.current;
    currentPoints.current = [];
    setDraft(null);
    if (points.length < 2) return;
    setStrokes((prev) => [
      ...prev,
      { color, width: 1.6, d: pointsToPath(points), points },
    ]);
  }

  async function handleHang() {
    setError(null);
    setHanging(true);
    try {
      await onHang({ text: text.trim(), strokes });
      setStrokes([]);
      setText("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "挂签失败");
    } finally {
      setHanging(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#6d6256]/25">
      <div className="w-full max-w-md border border-[rgba(255,255,255,0.4)] bg-[var(--zs-paper)] px-4 pt-4 pb-8">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[14px] tracking-[0.22em] text-[#6d6256]">
            挂一片我的签
          </p>
          <button
            type="button"
            onClick={onClose}
            className="text-[12px] tracking-[0.16em] text-[var(--zs-ink-soft)]"
          >
            收起
          </button>
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          {BRUSHES.map((brush) => (
            <button
              key={brush.color}
              type="button"
              onClick={() => setColor(brush.color)}
              className={[
                "flex items-center gap-1.5 border px-2.5 py-1.5 text-[12px] tracking-[0.12em]",
                color === brush.color
                  ? "border-[#6d6256] text-[#6d6256]"
                  : "border-[rgba(255,255,255,0.35)] text-[var(--zs-ink-mute)]",
              ].join(" ")}
            >
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: brush.color }}
              />
              {brush.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setStrokes((prev) => prev.slice(0, -1))}
            className="border border-[rgba(255,255,255,0.35)] px-2.5 py-1.5 text-[12px] tracking-[0.12em] text-[var(--zs-ink-soft)]"
          >
            撤销
          </button>
          <button
            type="button"
            onClick={() => setStrokes([])}
            className="border border-[rgba(255,255,255,0.35)] px-2.5 py-1.5 text-[12px] tracking-[0.12em] text-[var(--zs-ink-soft)]"
          >
            清空
          </button>
        </div>

        <svg
          ref={svgRef}
          viewBox="0 0 48 48"
          className="touch-none h-52 w-full border border-[rgba(255,255,255,0.35)] bg-white/40"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {strokes.map((stroke, index) => (
            <path
              key={`stroke-${index}`}
              d={stroke.d}
              fill="none"
              stroke={stroke.color}
              strokeWidth={stroke.width}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {draft ? (
            <path
              d={draft.d}
              fill="none"
              stroke={draft.color}
              strokeWidth={draft.width}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
        </svg>

        <input
          value={text}
          maxLength={35}
          onChange={(event) => setText(event.target.value)}
          placeholder="写一句短话（35字内）"
          className="mt-3 w-full border border-[rgba(255,255,255,0.35)] bg-transparent px-3 py-2.5 text-[14px] tracking-[0.04em] text-[#6d6256] outline-none placeholder:text-[var(--zs-ink-mute)]"
        />
        <p className="mt-1 text-right text-[10px] tracking-[0.08em] text-[var(--zs-ink-mute)]">
          {text.length}/35
        </p>

        {error ? (
          <p className="mt-2 text-[12px] text-[#b08978]">{error}</p>
        ) : null}

        <button
          type="button"
          disabled={hanging}
          onClick={() => void handleHang()}
          className="mt-3 w-full border border-[#c4a882] bg-[#c4a882]/15 py-3 text-[14px] tracking-[0.22em] text-[#7a6548] disabled:opacity-40"
        >
          {hanging ? "飘上去…" : "挂上树梢"}
        </button>
      </div>
    </div>
  );
}
