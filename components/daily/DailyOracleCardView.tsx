"use client";

import { RelicIcon } from "@/components/daily/RelicIcon";
import { formatDailyDate, getRelicById } from "@/lib/dailyRelics";
import type { DailyOracleRecord } from "@/lib/dailyOracleDb";

type DailyOracleCardViewProps = {
  record: DailyOracleRecord;
  className?: string;
};

function splitParagraphs(text: string) {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function DailyOracleCardView({
  record,
  className = "",
}: DailyOracleCardViewProps) {
  const relic = getRelicById(record.relicId);
  const paragraphs = splitParagraphs(record.oracle);

  return (
    <article
      className={[
        "daily-oracle-card relative w-full overflow-hidden border border-[rgba(255,229,102,0.55)] bg-white px-6 pt-7 pb-6",
        className,
      ].join(" ")}
    >
      <div className="pointer-events-none absolute inset-0 opacity-40" aria-hidden>
        <div className="absolute inset-0 bg-[radial-gradient(70%_50%_at_50%_0%,rgba(75,168,247,0.18),transparent_70%)]" />
      </div>

      <div className="relative z-10 text-center">
        <p className="text-[12px] tracking-[0.2em] text-[rgba(30,58,95,0.55)]">
          {formatDailyDate(record.dateKey)}
        </p>
        <div className="mt-4 flex flex-col items-center text-[var(--zs-accent-ink)]">
          <RelicIcon relic={relic} className="h-14 w-14" />
          <p className="mt-2 text-[12px] tracking-[0.24em]">{relic.name}</p>
        </div>

        <h2 className="mt-5 text-[30px] leading-none tracking-[0.18em] text-[var(--zs-accent-ink)]">
          {record.keyword}
        </h2>
        <p className="mt-2 text-[12px] tracking-[0.2em] text-[rgba(30,58,95,0.55)]">
          {record.deity}
        </p>
      </div>

      <div className="relative z-10 mt-5 space-y-3 text-left">
        {paragraphs.map((paragraph, index) => (
          <p
            key={`${record.id}-${index}`}
            className="text-[14px] leading-7 tracking-[0.02em] break-words text-[var(--zs-accent-ink)]"
          >
            {paragraph}
          </p>
        ))}
      </div>

      <p className="relative z-10 mt-6 text-center text-[10px] tracking-[0.28em] text-[var(--zs-ink-mute)]">
        走神 · 每日神谕
      </p>
    </article>
  );
}
