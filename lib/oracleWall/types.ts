export type BrushColor = "#2C2C2C" | "#B84A39" | "#4A6B5D";

export type StrokePoint = {
  x: number;
  y: number;
};

/** Compact stroke payload — ready for cloud sync later */
export type LeafStroke = {
  color: BrushColor;
  width: number;
  /** SVG path `d` for this stroke */
  d: string;
  /** Optional raw points for future editing / analytics */
  points?: StrokePoint[];
};

export type LeafWeather =
  | "晴"
  | "多云"
  | "微风"
  | "小雨"
  | "夜色"
  | "薄雾"
  | "晨光"
  | "月光";

export type OracleLeaf = {
  id: string;
  text: string;
  strokes: LeafStroke[];
  /** Canopy placement in SVG viewBox units (320×420) */
  x: number;
  y: number;
  rotate: number;
  scale: number;
  weather: LeafWeather;
  createdAt: number;
  seals: number;
  /** True when created by the current device */
  isLocal?: boolean;
  /** Seed / local / remote source for sync layer */
  source: "seed" | "local" | "remote";
};

export type HangLeafInput = {
  text: string;
  strokes: LeafStroke[];
  weather?: LeafWeather;
};
