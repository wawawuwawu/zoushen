"use client";

import { forwardRef } from "react";
import { formatHistoryTime } from "@/lib/historyDb";
import { parseOracleLayers } from "@/lib/oracleLayers";
import {
  modelMarkLabel,
  providerToModelMark,
} from "@/lib/modelMark";

export type OracleCardData = {
  /** 兼容旧签字段；新版可为空 */
  deity?: string;
  createdAt: number;
  question: string;
  keyword: string;
  /** 诗眼短语副题；旧签可能缺失 */
  subtitle?: string;
  detail: string;
  oracle: string;
  images: string[];
  /** gemini / doubao / local / openai — 页脚极浅暗标 */
  provider?: string;
};

type OracleCardProps = {
  data: OracleCardData;
  className?: string;
};

/** 新签为单字动词；旧四字签完整展示。 */
export function displayKeyword(keyword: string) {
  const chars = Array.from((keyword || "").replace(/\s+/g, ""));
  if (chars.length <= 1) return chars[0] ?? "";
  return chars.join("");
}

/** 把句末标点粘在前一字上，避免 。？ 单独掉到下一行。 */
function glueTrailingPunctuation(text: string) {
  return text.replace(
    /([^\s。．.？?！!…])([。．.？?！!…]+)/gu,
    "$1\u2060$2",
  );
}

/**
 * 签卡：朱砂单字印章 + 诗眼副题 + 四层诗签正文。
 */
export const OracleCard = forwardRef<HTMLDivElement, OracleCardProps>(
  function OracleCard({ data, className = "" }, ref) {
    const layers = parseOracleLayers(data.detail, data.oracle);
    const sealText = displayKeyword(data.keyword);
    const isSingle = Array.from(sealText).length === 1;
    const subtitle = (data.subtitle || "").trim();
    const hasSubtitle = Boolean(subtitle) && isSingle;

    return (
      <div
        ref={ref}
        className={[
          "oracle-card-root relative w-full overflow-hidden border border-[#DCD3C4] bg-white",
          className,
        ].join(" ")}
      >
        <div className="oracle-card-content relative z-10 px-4 pt-3 pb-3">
          <div className="flex flex-col gap-1">
            <span className="text-[12px] tracking-[0.08em] text-[#7D7060]/80">
              {formatHistoryTime(data.createdAt)}
            </span>
            <p className="text-left text-[12px] leading-[1.55] tracking-[0.03em] break-words text-[#7D7060]">
              {data.question ? `所问：${data.question}` : "所问：随缘"}
            </p>
          </div>

          <div
            className={[
              "oracle-keyword-plaque mt-3",
              isSingle ? "oracle-keyword-plaque--seal" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <h1
              className={[
                "oracle-keyword-title",
                isSingle ? "oracle-keyword-title--seal" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {sealText}
            </h1>
          </div>

          {hasSubtitle ? (
            <p className="oracle-poetic-subtitle" aria-label={`诗眼：${subtitle}`}>
              <span className="oracle-poetic-subtitle__dot" aria-hidden="true">
                ·
              </span>
              <span className="oracle-poetic-subtitle__text">{subtitle}</span>
              <span className="oracle-poetic-subtitle__dot" aria-hidden="true">
                ·
              </span>
            </p>
          ) : (
            <div className="oracle-keyword-rule mt-3 mb-3" aria-hidden="true" />
          )}

          <div
            className={[
              "text-left",
              hasSubtitle ? "oracle-card-body--after-subtitle" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {layers.kind === "layered" ? (
              <>
                <div className="oracle-eye-lines">
                  {layers.scenes.map((line, index) => (
                    <p
                      key={`${data.keyword}-scene-${index}`}
                      className="oracle-card-prose text-[14px] leading-[1.4] tracking-[0.02em] text-[#3D342C]"
                      style={{
                        marginBottom:
                          index < layers.scenes.length - 1 ? 14 : 0,
                      }}
                    >
                      {glueTrailingPunctuation(line)}
                    </p>
                  ))}
                </div>
                {layers.thread ? (
                  <p className="oracle-card-prose mt-2.5 text-[14px] leading-[1.55] tracking-[0.02em] text-[#5C4F42]">
                    {glueTrailingPunctuation(layers.thread)}
                  </p>
                ) : null}
                {layers.insight ? (
                  <p className="oracle-card-prose mt-3 text-[14px] leading-[1.6] tracking-[0.02em] text-[#2C2621]">
                    {glueTrailingPunctuation(layers.insight)}
                  </p>
                ) : null}
                {layers.closing ? (
                  <p className="oracle-card-prose mt-2.5 text-[14px] leading-[1.55] tracking-[0.03em] text-[#2C2621]">
                    {glueTrailingPunctuation(layers.closing)}
                  </p>
                ) : null}
              </>
            ) : (
              <div className="space-y-2">
                {layers.paragraphs.map((paragraph, index) => (
                  <p
                    key={`${data.keyword}-p-${index}`}
                    className="oracle-card-prose text-[14px] leading-[1.6] tracking-[0.02em] text-[#2C2621]"
                  >
                    {glueTrailingPunctuation(paragraph)}
                  </p>
                ))}
              </div>
            )}
          </div>

          {data.images.length > 0 ? (
            <div className="oracle-card-photos mt-3 grid grid-cols-3 gap-2">
              {data.images.slice(0, 3).map((image, index) => (
                <div
                  key={`${data.keyword}-${index}`}
                  className="oracle-card-photo aspect-[3/4] overflow-hidden rounded border border-[#DCD3C4]"
                >
                  <img
                    src={image}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </div>
              ))}
            </div>
          ) : null}

          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[10px] tracking-[0.28em] text-[#7D7060]/70">
            <span>走神 · 神藏身边</span>
            {(() => {
              const mark = providerToModelMark(data.provider);
              if (!mark) return null;
              return (
                <span
                  className="oracle-model-mark"
                  title={modelMarkLabel(mark)}
                  aria-label={`生成：${modelMarkLabel(mark)}`}
                >
                  · {mark}
                </span>
              );
            })()}
          </p>
        </div>
      </div>
    );
  },
);
