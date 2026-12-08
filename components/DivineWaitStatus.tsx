import {
  DIVINE_WAIT_HINT,
  DIVINE_WAIT_TITLE,
} from "@/lib/divineWaitCopy";

type DivineWaitStatusProps = {
  /** 全屏等待条（观物 splash）或居中识神等待 */
  variant?: "overlay" | "centered";
  className?: string;
};

/**
 * 出签/识神等待提示：固定两句，无定时器轮播。
 */
export function DivineWaitStatus({
  variant = "overlay",
  className = "",
}: DivineWaitStatusProps) {
  if (variant === "centered") {
    return (
      <div
        className={["divine-wait-status divine-wait-status--centered", className]
          .filter(Boolean)
          .join(" ")}
        role="status"
        aria-live="polite"
      >
        <p className="divine-wait-status__title">{DIVINE_WAIT_TITLE}</p>
        <p className="divine-wait-status__hint">{DIVINE_WAIT_HINT}</p>
      </div>
    );
  }

  return (
    <div
      className={["zs-wait-status", className].filter(Boolean).join(" ")}
      role="status"
      aria-live="polite"
    >
      <p className="zs-wait-status__title">{DIVINE_WAIT_TITLE}</p>
      <p className="zs-wait-status__hint">{DIVINE_WAIT_HINT}</p>
    </div>
  );
}
