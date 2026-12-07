import { SEED_LEAVES } from "@/lib/oracleWall/seedLeaves";
import type { HangLeafInput, LeafWeather, OracleLeaf } from "@/lib/oracleWall/types";

const STORAGE_KEY = "zoushen:oracle-wall:v1";
const SEALS_KEY = "zoushen:oracle-wall-seals:v1";

type WallStore = {
  leaves: OracleLeaf[];
  sealedIds: string[];
};

type SealMap = Record<string, number>;

/**
 * Async-ready data layer for the wish-tree wall.
 * Currently localStorage-backed; swap adapters to wire Supabase later.
 */
export const oracleWallService = {
  async listLeaves(): Promise<OracleLeaf[]> {
    const local = readLocalLeaves();
    const seals = readSealBoosts();
    const merged = [...SEED_LEAVES, ...local].map((leaf) => ({
      ...leaf,
      seals: leaf.seals + (seals[leaf.id] ?? 0),
    }));
    // Newest local leaves float slightly denser near top-right gaps
    return merged.sort((a, b) => a.createdAt - b.createdAt);
  },

  async hangLeaf(input: HangLeafInput): Promise<OracleLeaf> {
    const text = input.text.trim().slice(0, 35);
    if (!text) throw new Error("先写一句短话再挂上吧");
    if (!input.strokes.length) throw new Error("先随便画两笔再挂上吧");

    const existing = await this.listLeaves();
    const slot = findCanopySlot(existing);

    const leaf: OracleLeaf = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text,
      strokes: input.strokes,
      x: slot.x,
      y: slot.y,
      rotate: slot.rotate,
      scale: slot.scale,
      weather: input.weather ?? guessWeather(),
      createdAt: Date.now(),
      seals: 0,
      isLocal: true,
      source: "local",
    };

    const store = readStore();
    store.leaves = [...store.leaves, leaf];
    writeStore(store);

    // Reserved cloud hook:
    // await supabase.from('oracle_leaves').insert(leaf)

    return leaf;
  },

  async sealLeaf(id: string): Promise<OracleLeaf | null> {
    const store = readStore();
    if (store.sealedIds.includes(id)) {
      const all = await this.listLeaves();
      return all.find((item) => item.id === id) ?? null;
    }

    store.sealedIds = [...store.sealedIds, id];
    writeStore(store);

    const seals = readSealBoosts();
    seals[id] = (seals[id] ?? 0) + 1;
    writeSealBoosts(seals);

    // Reserved cloud hook:
    // await supabase.rpc('seal_oracle_leaf', { leaf_id: id })

    const all = await this.listLeaves();
    return all.find((item) => item.id === id) ?? null;
  },

  async hasSealed(id: string): Promise<boolean> {
    return readStore().sealedIds.includes(id);
  },
};

function readStore(): WallStore {
  if (typeof window === "undefined") return { leaves: [], sealedIds: [] };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { leaves: [], sealedIds: [] };
    const parsed = JSON.parse(raw) as Partial<WallStore>;
    return {
      leaves: Array.isArray(parsed.leaves) ? parsed.leaves : [],
      sealedIds: Array.isArray(parsed.sealedIds) ? parsed.sealedIds : [],
    };
  } catch {
    return { leaves: [], sealedIds: [] };
  }
}

function writeStore(store: WallStore) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore
  }
}

function readLocalLeaves() {
  return readStore().leaves;
}

function readSealBoosts(): SealMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(SEALS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SealMap;
  } catch {
    return {};
  }
}

function writeSealBoosts(map: SealMap) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SEALS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function guessWeather(): LeafWeather {
  const hour = new Date().getHours();
  if (hour < 6) return "夜色";
  if (hour < 9) return "晨光";
  if (hour < 17) return "微风";
  if (hour < 20) return "多云";
  return "月光";
}

function findCanopySlot(existing: OracleLeaf[]) {
  // Prefer a soft gap in the upper canopy ring
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const angle = Math.random() * Math.PI * 2;
    const r = 0.4 + Math.random() * 0.55;
    const x = 160 + Math.cos(angle) * 92 * r;
    const y = 150 + Math.sin(angle) * 70 * r;
    const crowded = existing.some(
      (leaf) => Math.hypot(leaf.x - x, leaf.y - y) < 14,
    );
    if (!crowded) {
      return {
        x: Math.round(x * 10) / 10,
        y: Math.round(Math.max(90, Math.min(240, y)) * 10) / 10,
        rotate: Math.round((Math.random() * 40 - 20) * 10) / 10,
        scale: Math.round((0.78 + Math.random() * 0.2) * 100) / 100,
      };
    }
  }
  return {
    x: 160 + (Math.random() * 40 - 20),
    y: 140 + (Math.random() * 30 - 10),
    rotate: Math.round((Math.random() * 30 - 15) * 10) / 10,
    scale: 0.85,
  };
}

/** Points → compact SVG path */
export function pointsToPath(points: { x: number; y: number }[]) {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const p = points[0]!;
    return `M${round(p.x)} ${round(p.y)} l0.01 0`;
  }
  let d = `M${round(points[0]!.x)} ${round(points[0]!.y)}`;
  for (let i = 1; i < points.length; i += 1) {
    d += ` L${round(points[i]!.x)} ${round(points[i]!.y)}`;
  }
  return d;
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}

export function formatLeafAmbience(leaf: OracleLeaf) {
  const date = new Date(leaf.createdAt);
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${m}.${d} ${hh}:${mm} · ${leaf.weather}`;
}
