import type { DailyRelic } from "@/lib/dailyRelics";

type RelicIconProps = {
  relic: DailyRelic;
  className?: string;
};

export function RelicIcon({ relic, className = "h-16 w-16" }: RelicIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.15"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {relic.paths.map((d) => (
        <path key={d} d={d} />
      ))}
      {relic.circles?.map((circle) => (
        <circle
          key={`${circle.cx}-${circle.cy}-${circle.r}`}
          cx={circle.cx}
          cy={circle.cy}
          r={circle.r}
        />
      ))}
    </svg>
  );
}
