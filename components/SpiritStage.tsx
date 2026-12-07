"use client";

import type { ReactNode } from "react";

type SpiritStageProps = {
  children: ReactNode;
};

/**
 * 应用蓝底壳：内容全幅铺开，无外围粉框
 */
export function SpiritStage({ children }: SpiritStageProps) {
  return <div className="zs-spirit-app">{children}</div>;
}
