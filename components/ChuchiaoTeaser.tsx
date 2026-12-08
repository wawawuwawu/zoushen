"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type ChuchiaoTeaserProps = {
  open: boolean;
  unlocked?: boolean;
  onClose: () => void;
  onEnter?: () => void;
  onToggleDevMode: () => boolean;
};

function BodyPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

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
    <BodyPortal>
      <div
        className="chuchiao-teaser"
        role="dialog"
        aria-modal="true"
        onClick={onClose}
      >
        <div
          className="chuchiao-teaser__panel"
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
            className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center text-[18px] leading-none text-[var(--zs-accent-ink)]/55"
          >
            ×
          </button>

          <button
            type="button"
            onClick={handleTitleTap}
            className="chuchiao-teaser__title"
          >
            出窍 · 识神
          </button>

          <p className="chuchiao-teaser__body">
            {isUnlocked
              ? "通道已开。可以去辨认身边的烟火神明了。"
              : "魂儿还没飘稳呢，这个小机关快酿好了，敬请期待。"}
          </p>

          {isUnlocked && onEnter ? (
            <button
              type="button"
              onClick={onEnter}
              className="chuchiao-teaser__enter"
            >
              进入识神
            </button>
          ) : null}

          <p
            className={[
              "chuchiao-teaser__hint",
              hint ? "is-active" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {hint || "轻点空白处收起"}
          </p>
        </div>
      </div>
    </BodyPortal>
  );
}
