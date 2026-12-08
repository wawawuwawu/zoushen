"use client";

import { useEffect, useState } from "react";
import {
  DIVINE_WAIT_HINT,
  DIVINE_WAIT_TITLE,
} from "@/lib/divineWaitCopy";

const LINES = [DIVINE_WAIT_TITLE, DIVINE_WAIT_HINT] as const;
/** 每句停留约 5 秒后轮换 */
const HOLD_MS = 5_000;
/** 淡入淡出时长 */
const FADE_MS = 420;

type DivineWaitStatusProps = {
  /** 全屏等待条（观物 splash）或居中识神等待 */
  variant?: "overlay" | "centered";
  className?: string;
};

/**
 * 出签/识神等待提示：单行轮换两句，柔和淡入淡出。
 */
export function DivineWaitStatus({
  variant = "overlay",
  className = "",
}: DivineWaitStatusProps) {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let fadeOutTimer: number | undefined;
    let swapTimer: number | undefined;
    let cancelled = false;

    const tick = window.setInterval(() => {
      if (cancelled) return;
      setVisible(false);
      fadeOutTimer = window.setTimeout(() => {
        if (cancelled) return;
        setIndex((prev) => (prev + 1) % LINES.length);
        // 下一帧再淡入，避免同帧闪烁
        swapTimer = window.setTimeout(() => {
          if (!cancelled) setVisible(true);
        }, 24);
      }, FADE_MS);
    }, HOLD_MS);

    return () => {
      cancelled = true;
      window.clearInterval(tick);
      if (fadeOutTimer) window.clearTimeout(fadeOutTimer);
      if (swapTimer) window.clearTimeout(swapTimer);
    };
  }, []);

  const line = LINES[index]!;
  const shellClass =
    variant === "centered"
      ? "divine-wait-status divine-wait-status--centered divine-wait-status--single"
      : "zs-wait-status zs-wait-status--single";

  return (
    <div
      className={[shellClass, className].filter(Boolean).join(" ")}
      role="status"
      aria-live="polite"
    >
      <p
        key={`${index}-${line}`}
        className={[
          "divine-wait-status__line",
          variant === "centered"
            ? "divine-wait-status__line--ink"
            : "divine-wait-status__line--light",
          visible ? "is-in" : "is-out",
        ].join(" ")}
        style={{ transitionDuration: `${FADE_MS}ms` }}
      >
        {line}
      </p>
    </div>
  );
}
