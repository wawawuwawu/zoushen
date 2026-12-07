"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { pickSpiritClip } from "@/lib/spiritAnimations";

type SpiritClipProps = {
  /** intro：开场一次；wait：等待循环 */
  mode: "intro" | "wait";
  caption?: string;
  /** intro 自动结束毫秒（有无视频均默认 2500） */
  autoDismissMs?: number;
  /** @deprecated 已与 autoDismissMs 统一为 2500；保留兼容 */
  emptyDismissMs?: number;
  onDismiss?: () => void;
  className?: string;
};

const INTRO_LINE = "你刚才说啥？我走神了…";

/**
 * 实景涂鸦短片：iOS 微信兼容 muted + playsInline + autoPlay。
 * 无视频文件时优雅占位，不黑屏、不报错。
 */
export function SpiritClip({
  mode,
  caption,
  autoDismissMs = 2500,
  emptyDismissMs = 2500,
  onDismiss,
  className = "",
}: SpiritClipProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDismissRef = useRef(onDismiss);
  const [src, setSrc] = useState("");
  const [media, setMedia] = useState<"pending" | "video" | "empty">("pending");
  const dismissedRef = useRef(false);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    let cancelled = false;
    const picked = pickSpiritClip();

    if (!picked.src) {
      setMedia("empty");
      return;
    }

    setSrc(picked.src);

    const failSafe = window.setTimeout(() => {
      if (cancelled) return;
      setMedia((prev) => (prev === "pending" ? "empty" : prev));
    }, 1600);

    // 探测静态资源是否真实存在，避免 404 黑屏/报错
    void fetch(picked.src, { method: "HEAD" })
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setMedia("empty");
          setSrc("");
          return;
        }
        setMedia("video");
      })
      .catch(() => {
        if (cancelled) return;
        // HEAD 失败时仍尝试 video，由 onError 兜底
        setMedia("video");
      });

    return () => {
      cancelled = true;
      window.clearTimeout(failSafe);
    };
  }, []);

  useEffect(() => {
    if (mode !== "intro" || !onDismissRef.current) return;

    // 有无视频均从进入开场页起算，至少 2500ms，保证文案可读完
    const ms = Math.max(autoDismissMs, emptyDismissMs, 2500);
    const timer = window.setTimeout(() => {
      if (dismissedRef.current) return;
      dismissedRef.current = true;
      onDismissRef.current?.();
    }, ms);
    return () => window.clearTimeout(timer);
  }, [mode, autoDismissMs, emptyDismissMs]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !src || media !== "video") return;
    el.muted = true;
    const play = el.play();
    if (play && typeof play.catch === "function") {
      play.catch(() => {
        setMedia("empty");
      });
    }
  }, [src, media]);

  function handleSkip(event?: MouseEvent) {
    event?.stopPropagation();
    if (mode !== "intro" || !onDismissRef.current || dismissedRef.current) {
      return;
    }
    dismissedRef.current = true;
    onDismissRef.current();
  }

  const showVideo = media === "video" && Boolean(src);
  const showEmptyWait = mode === "wait" && (media === "empty" || media === "pending");
  const showIntroLine = mode === "intro";

  return (
    <div
      className={[
        "relative flex flex-col items-center justify-center",
        className,
      ].join(" ")}
    >
      {showVideo ? (
        <video
          ref={videoRef}
          key={src}
          src={src}
          className="max-h-[70dvh] w-auto max-w-[90%] rounded-sm object-contain"
          autoPlay
          loop={mode === "wait"}
          muted
          playsInline
          preload="auto"
          onError={() => setMedia("empty")}
        />
      ) : null}

      {showEmptyWait ? (
        <div className="flex h-40 w-40 items-center justify-center">
          <span className="text-[12px] tracking-[0.2em] text-[#7D7060]">
            · · ·
          </span>
        </div>
      ) : null}

      {showIntroLine ? (
        <p
          className={[
            "max-w-[18rem] text-center text-[16px] leading-[1.75] tracking-[0.14em] text-[#5C4F42]",
            showVideo ? "mt-6" : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {INTRO_LINE}
        </p>
      ) : null}

      {mode === "wait" && caption ? (
        <p className="mt-6 max-w-[18rem] text-center text-[14px] leading-6 tracking-[0.1em] text-[#7D7060]">
          {caption}
        </p>
      ) : null}

      {mode === "intro" ? (
        <button
          type="button"
          onClick={handleSkip}
          className="absolute right-4 bottom-4 text-[12px] tracking-[0.18em] text-[#b3a594] transition active:opacity-60"
        >
          跳过
        </button>
      ) : null}
    </div>
  );
}
