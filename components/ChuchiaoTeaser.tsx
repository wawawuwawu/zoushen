"use client";

import { useEffect, useRef, useState } from "react";

type ChuchiaoTeaserProps = {
  open: boolean;
  unlocked?: boolean;
  onClose: () => void;
  onEnter?: () => void;
  onToggleDevMode: () => boolean;
};

/**
 * 普通用户点「出窍」只见悬念，不进功能。
 * 标题连点 5 次可切换开发者解锁（完整识神）。
 * 已解锁时可一键进入识神。
 */
export function ChuchiaoTeaser({
  open,
  unlocked = false,
  onClose,
  onEnter,
  onToggleDevMode,
}: ChuchiaoTeaserProps) {
  const tapsRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [isUnlocked, setIsUnlocked] = useState(unlocked);

  useEffect(() => {
    if (!open) {
      tapsRef.current = 0;
      setHint(null);
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    setIsUnlocked(unlocked);
  }, [open, unlocked]);

  if (!open) return null;

  function handleTitleTap() {
    tapsRef.current += 1;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      tapsRef.current = 0;
    }, 1600);

    if (tapsRef.current >= 5) {
      tapsRef.current = 0;
      const next = onToggleDevMode();
      setIsUnlocked(next);
      setHint(next ? "出窍通道已开" : "出窍通道已关");
    }
  }

  return (
    <div
      className="chuchiao-teaser fixed inset-0 z-[55] flex items-center justify-center bg-[rgba(30,58,95,0.38)] px-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="chuchiao-teaser__panel relative box-border w-full min-w-0 max-w-[20rem] border border-[rgba(255,229,102,0.75)] bg-white px-5 py-6 shadow-[0_12px_28px_rgba(30,58,95,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="pointer-events-none absolute right-0 top-0 h-0 w-0 border-b-[18px] border-r-[18px] border-b-transparent border-r-[var(--zs-accent)]"
          aria-hidden
        />
        <button
          type="button"
          aria-label="关闭"
          onClick={onClose}
          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center text-[18px] leading-none text-[var(--zs-accent-ink)]/55"
        >
          ×
        </button>

        <button
          type="button"
          onClick={handleTitleTap}
          className="zs-pixel mx-auto block text-[14px] tracking-[0.28em] text-[var(--zs-paper-deep)]"
        >
          出窍 · 识神
        </button>

        <p className="zs-pixel mt-5 text-center text-[13px] leading-[1.85] tracking-[0.06em] text-[var(--zs-accent-ink)]">
          {isUnlocked
            ? "通道已开。可以去辨认身边的烟火神明了。"
            : "魂儿还没飘稳呢，这个小机关快酿好了，敬请期待。"}
        </p>

        {isUnlocked && onEnter ? (
          <button
            type="button"
            onClick={onEnter}
            className="mt-5 w-full border border-[var(--zs-accent)] bg-[var(--zs-accent)] py-2.5 text-[13px] tracking-[0.18em] text-[var(--zs-accent-ink)]"
          >
            进入识神
          </button>
        ) : null}

        {hint ? (
          <p className="mt-4 text-center text-[11px] tracking-[0.1em] text-[var(--zs-paper-deep)]">
            {hint}
          </p>
        ) : (
          <p className="mt-4 text-center text-[11px] tracking-[0.1em] text-[rgba(30,58,95,0.45)]">
            轻点空白处收起
          </p>
        )}
      </div>
    </div>
  );
}
