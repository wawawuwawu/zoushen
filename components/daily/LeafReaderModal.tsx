"use client";

import { useEffect, useRef, useState } from "react";
import { formatLeafAmbience } from "@/lib/oracleWall/oracleWallService";
import type { OracleLeaf } from "@/lib/oracleWall/types";

type LeafReaderModalProps = {
  leaves: OracleLeaf[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onSeal: (id: string) => void;
  sealedIds: Set<string>;
};

export function LeafReaderModal({
  leaves,
  index,
  onIndexChange,
  onClose,
  onSeal,
  sealedIds,
}: LeafReaderModalProps) {
  const leaf = leaves[index];
  const startX = useRef<number | null>(null);
  const [sealing, setSealing] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") onIndexChange(Math.max(0, index - 1));
      if (event.key === "ArrowRight")
        onIndexChange(Math.min(leaves.length - 1, index + 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, leaves.length, onClose, onIndexChange]);

  if (!leaf) return null;

  const sealed = sealedIds.has(leaf.id);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--zs-paper)]/96 px-4 pt-10 pb-8">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          className="text-[14px] tracking-[0.18em] text-[var(--zs-ink-soft)]"
        >
          收回目光
        </button>
        <p className="text-[12px] tracking-[0.16em] text-[var(--zs-ink-mute)]">
          {index + 1} / {leaves.length}
        </p>
        <span className="w-16" />
      </div>

      <div
        className="mx-auto flex min-h-0 w-full max-w-sm flex-1 items-center"
        onPointerDown={(event) => {
          startX.current = event.clientX;
        }}
        onPointerUp={(event) => {
          if (startX.current == null) return;
          const dx = event.clientX - startX.current;
          startX.current = null;
          if (dx > 48) onIndexChange(Math.max(0, index - 1));
          if (dx < -48) onIndexChange(Math.min(leaves.length - 1, index + 1));
        }}
      >
        <article className="leaf-reader-card relative w-full border border-[rgba(255,255,255,0.4)] bg-[var(--zs-paper)] px-5 pt-6 pb-5">
          <p className="text-center text-[12px] tracking-[0.14em] text-[var(--zs-ink-mute)]">
            {formatLeafAmbience(leaf)}
          </p>

          <div className="mx-auto mt-5 flex h-40 w-full items-center justify-center border border-[#ebe3d8] bg-white/35">
            <svg viewBox="0 0 48 48" className="h-36 w-36">
              {leaf.strokes.map((stroke, strokeIndex) => (
                <path
                  key={`${leaf.id}-full-${strokeIndex}`}
                  d={stroke.d}
                  fill="none"
                  stroke={stroke.color}
                  strokeWidth={stroke.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </svg>
          </div>

          <p className="mt-5 text-center text-[16px] leading-8 tracking-[0.04em] text-[#6d6256]">
            {leaf.text}
          </p>

          <div className="mt-6 flex items-end justify-between">
            <p className="text-[12px] tracking-[0.12em] text-[var(--zs-ink-mute)]">
              左右滑动，继续看
            </p>
            <button
              type="button"
              disabled={sealed || sealing}
              onClick={() => {
                if (sealed) return;
                setSealing(true);
                onSeal(leaf.id);
                window.setTimeout(() => setSealing(false), 500);
              }}
              className={[
                "relative border px-3 py-2 text-[12px] tracking-[0.12em] transition",
                sealed
                  ? "border-[#b84a39]/50 text-[#b84a39]"
                  : "border-[rgba(255,255,255,0.4)] text-[var(--zs-ink-soft)] active:border-[#b84a39]/60",
              ].join(" ")}
            >
              {sealed ? "已盖印" : "盖个小印章"}
              <span className="mt-0.5 block text-[10px] tracking-[0.08em] text-[var(--zs-ink-mute)]">
                共鸣 {leaf.seals}
              </span>
              {sealing || sealed ? (
                <span className="leaf-seal-mark pointer-events-none absolute -top-2 -right-2 rotate-12 text-[18px] text-[#b84a39]/85">
                  印
                </span>
              ) : null}
            </button>
          </div>
        </article>
      </div>
    </div>
  );
}
