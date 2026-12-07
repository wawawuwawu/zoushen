"use client";

import { forwardRef, useEffect, useMemo, useState } from "react";
import { formatHistoryTime } from "@/lib/historyDb";
import type { GodPolarity } from "@/lib/godCodexDb";
import { stripSectionPrefix } from "@/lib/godCodexText";
import {
  bakePortraitDataUrl,
  type SubjectBox,
} from "@/lib/portraitFocus";

export type GodCodexCardData = {
  createdAt: number;
  polarity: GodPolarity;
  god_name: string;
  appearance_clue: string;
  duty: string;
  reminder: string;
  image: string;
  subject_box?: SubjectBox;
};

/** live = 新抽签动态预览；static = 图鉴回看 / 存图导出友好 */
export type GodCodexMotion = "live" | "static";

type GodCodexCardProps = {
  data: GodCodexCardData;
  className?: string;
  motion?: GodCodexMotion;
};

const CN_DIGITS = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"] as const;

export function sealForPolarity(polarity: GodPolarity) {
  return polarity === "white" ? "白" : "黑";
}

export function campLabel(polarity: GodPolarity) {
  return polarity === "white" ? "白魔法" : "黑魔法";
}

export function lotNumberLabel(createdAt: number) {
  const n = (Math.abs(createdAt) % 99) + 1;
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  let body = "";
  if (tens === 0) body = CN_DIGITS[ones]!;
  else if (tens === 1) body = ones === 0 ? "十" : `十${CN_DIGITS[ones]}`;
  else body = ones === 0 ? `${CN_DIGITS[tens]}十` : `${CN_DIGITS[tens]}十${CN_DIGITS[ones]}`;
  return `第 ${body} 签`;
}

/** 唐卡圣光晕染：纯径向渐变云雾（无实线边框） */
function TangkaGlowMist({ animated }: { animated: boolean }) {
  return (
    <div
      className={[
        "god-tangka-mist",
        animated ? "god-tangka-mist--live" : "god-tangka-mist--static",
      ].join(" ")}
      aria-hidden="true"
    >
      <span className="god-tangka-mist__inner" />
      <span className="god-tangka-mist__outer" />
    </div>
  );
}

/** 金箔双线光圈（贴肖像外缘） */
function StaticFoilRing({ polarity }: { polarity: GodPolarity }) {
  return (
    <div
      className={[
        "god-thangka-foil",
        polarity === "white" ? "god-thangka-foil--day" : "god-thangka-foil--night",
      ].join(" ")}
      aria-hidden="true"
    />
  );
}

function TitleSparkles() {
  return (
    <div className="god-title-sparkles" aria-hidden="true">
      <span className="god-title-sparkle god-title-sparkle--tr">✦</span>
      <span className="god-title-sparkle god-title-sparkle--tr2">✧</span>
      <span className="god-title-sparkle god-title-sparkle--bl">✦</span>
      <span className="god-title-sparkle god-title-sparkle--bl2">✧</span>
    </div>
  );
}

/**
 * 识神图鉴卡：标准三段式流式布局（顶栏 / 主视觉 / 三栏神谕）。
 */
export const GodCodexCard = forwardRef<HTMLDivElement, GodCodexCardProps>(
  function GodCodexCard({ data, className = "", motion = "live" }, ref) {
    const isWhite = data.polarity === "white";
    const isLive = motion === "live";
    const lot = useMemo(() => lotNumberLabel(data.createdAt), [data.createdAt]);
    const badge = campLabel(data.polarity);
    const duty = useMemo(() => stripSectionPrefix(data.duty), [data.duty]);
    const pastLife = useMemo(
      () => stripSectionPrefix(data.appearance_clue),
      [data.appearance_clue],
    );
    const reminder = useMemo(
      () => stripSectionPrefix(data.reminder),
      [data.reminder],
    );
    const [portraitSrc, setPortraitSrc] = useState("");
    const [portraitBaked, setPortraitBaked] = useState(false);
    useEffect(() => {
      let cancelled = false;
      setPortraitBaked(false);
      if (!data.image) {
        setPortraitSrc("");
        return;
      }
      // 一律先离屏裁切成同源 JPEG dataURL，预览/回看/存图共用
      void bakePortraitDataUrl(data.image, data.subject_box)
        .then((url) => {
          if (cancelled) return;
          setPortraitSrc(url);
          setPortraitBaked(true);
        })
        .catch(() => {
          if (cancelled) return;
          // 回退：仅当已是同源 data/blob 时仍可展示
          const fallback = data.image;
          setPortraitSrc(fallback);
          setPortraitBaked(
            fallback.startsWith("data:") || fallback.startsWith("blob:"),
          );
        });
      return () => {
        cancelled = true;
      };
    }, [data.image, data.subject_box]);

    const titleChars = useMemo(
      () => Array.from(data.god_name.replace(/\s+/g, "")),
      [data.god_name],
    );
    const titleTwoCols = titleChars.length > 5;
    const titleCols = useMemo(() => {
      if (!titleTwoCols) return [titleChars.join("")];
      const mid = Math.ceil(titleChars.length / 2);
      return [titleChars.slice(0, mid).join(""), titleChars.slice(mid).join("")];
    }, [titleChars, titleTwoCols]);

    return (
      <div
        ref={ref}
        className={[
          "god-codex-card",
          isWhite ? "god-codex-card--white" : "god-codex-card--black",
          isLive ? "god-codex-card--live" : "god-codex-card--static",
          className,
        ].join(" ")}
        data-portrait-baked={portraitBaked ? "1" : "0"}
        data-motion={motion}
      >
        <div className="god-codex-wash" aria-hidden="true" />

        <div className="god-codex-card__inner">
          <div className="god-codex-meta">
            <span className="god-codex-date">{formatHistoryTime(data.createdAt)}</span>
            <span className="god-camp-chip">{badge}</span>
          </div>

          <div className="god-hero">
            <div
              className={[
                "god-portrait-stage",
                isLive ? "god-portrait-stage--live" : "god-portrait-stage--static",
              ].join(" ")}
            >
              {/* 光雾在裁剪框外；存图/回看定格静态光雾 */}
              <TangkaGlowMist animated={isLive} />
              <StaticFoilRing polarity={data.polarity} />
              <div className="god-portrait-frame">
                <span className="god-portrait-frame__rim" aria-hidden="true" />
                {portraitSrc ? (
                  <img
                    src={portraitSrc}
                    alt=""
                    crossOrigin="anonymous"
                    className="god-portrait-frame__img"
                  />
                ) : null}
              </div>
            </div>

            <div
              className={[
                "god-title-panel",
                isWhite ? "god-title-panel--day" : "god-title-panel--night",
              ].join(" ")}
            >
              {isLive ? <div className="god-title-glow" aria-hidden="true" /> : null}
              <div className="god-title-frame" aria-hidden="true" />
              <TitleSparkles />
              <h1
                className={[
                  "god-title-name",
                  titleTwoCols ? "is-two-cols" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {titleCols.map((col, i) => (
                  <span key={i} className="god-title-name__col">
                    {col}
                  </span>
                ))}
              </h1>
            </div>
          </div>

          <div className="god-omikuji">
            <div className="god-omikuji__col">
              <div className="god-omikuji__label-col">
                <h2 className="god-omikuji__label">
                  <span className="god-omikuji__label-wash" aria-hidden="true" />
                  <span className="god-omikuji__label-text">【神职】</span>
                </h2>
              </div>
              <div className="god-omikuji__body-col">
                <p className="god-omikuji__text">{duty}</p>
              </div>
            </div>
            <div className="god-omikuji__col">
              <div className="god-omikuji__label-col">
                <h2 className="god-omikuji__label">
                  <span className="god-omikuji__label-wash" aria-hidden="true" />
                  <span className="god-omikuji__label-text">【前世故事】</span>
                </h2>
              </div>
              <div className="god-omikuji__body-col">
                <p className="god-omikuji__text">{pastLife}</p>
              </div>
            </div>
            <div className="god-omikuji__col">
              <div className="god-omikuji__label-col">
                <h2 className="god-omikuji__label">
                  <span className="god-omikuji__label-wash" aria-hidden="true" />
                  <span className="god-omikuji__label-text">【见神启示】</span>
                </h2>
              </div>
              <div className="god-omikuji__body-col">
                <p className="god-omikuji__text">{reminder}</p>
              </div>
            </div>
          </div>

          <div className="god-codex-footer">
            <span className="god-codex-lot">{lot}</span>
          </div>
        </div>
      </div>
    );
  },
);
