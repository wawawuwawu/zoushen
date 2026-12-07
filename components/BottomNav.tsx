"use client";

export type AppTab = "ask" | "daily";

type BottomNavProps = {
  active: AppTab;
  onChange: (tab: AppTab) => void;
};

export function BottomNav({ active, onChange }: BottomNavProps) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[rgba(255,255,255,0.28)] bg-[var(--zs-paper)]/92 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-md items-stretch">
        <button
          type="button"
          onClick={() => onChange("ask")}
          className={[
            "flex flex-1 items-center justify-center text-[14px] tracking-[0.2em] transition",
            active === "ask" ? "text-[var(--zs-accent)]" : "text-[var(--zs-ink-mute)]",
          ].join(" ")}
        >
          走神问卜
        </button>
        <button
          type="button"
          onClick={() => onChange("daily")}
          className={[
            "flex flex-1 items-center justify-center text-[14px] tracking-[0.2em] transition",
            active === "daily" ? "text-[var(--zs-accent)]" : "text-[var(--zs-ink-mute)]",
          ].join(" ")}
        >
          每日神谕
        </button>
      </div>
      <div className="h-[env(safe-area-inset-bottom,0px)]" />
    </nav>
  );
}
