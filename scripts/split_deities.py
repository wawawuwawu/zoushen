#!/usr/bin/env python3
"""从 deities-sheet.png 用谷底切断 + 连通域核心 + 近邻归属拆出三尊独立 PNG。"""
from __future__ import annotations

from collections import deque
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SHEET = ROOT / "public/images/deities-sheet.png"
OUT = ROOT / "public/images/deities"


def main() -> None:
    src = Image.open(SHEET).convert("RGBA")
    w, h = src.size
    px = src.load()

    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            m = min(r, g, b)
            if m >= 252:
                px[x, y] = (255, 255, 255, 0)
            elif m >= 242:
                alpha = int(255 * (252 - m) / 10)
                px[x, y] = (r, g, b, max(0, min(255, alpha)))

    ink = [sum(1 for y in range(h) if px[x, y][3] >= 40) for x in range(w)]
    v1 = min(range(w // 3 - 80, w // 3 + 80), key=lambda x: ink[x])
    v2 = min(range(2 * w // 3 - 80, 2 * w // 3 + 80), key=lambda x: ink[x])

    mask = Image.new("L", (w, h), 0)
    mp = mask.load()
    for y in range(h):
        for x in range(w):
            if px[x, y][3] >= 50:
                mp[x, y] = 255

    for vx in (v1, v2):
        for x in range(vx - 2, vx + 3):
            if 0 <= x < w:
                for y in range(h):
                    mp[x, y] = 0

    mask = mask.filter(ImageFilter.MinFilter(3))
    mp = mask.load()

    visited = [[False] * w for _ in range(h)]
    comps: list[dict] = []
    for y in range(h):
        for x in range(w):
            if visited[y][x] or mp[x, y] < 128:
                continue
            q = deque([(x, y)])
            visited[y][x] = True
            cells: list[tuple[int, int]] = []
            sx = sy = 0
            while q:
                cx, cy = q.popleft()
                cells.append((cx, cy))
                sx += cx
                sy += cy
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if (
                        0 <= nx < w
                        and 0 <= ny < h
                        and not visited[ny][nx]
                        and mp[nx, ny] >= 128
                    ):
                        visited[ny][nx] = True
                        q.append((nx, ny))
            if len(cells) < 2000:
                continue
            comps.append({"cells": cells, "cx": sx / len(cells), "n": len(cells)})

    comps.sort(key=lambda c: c["n"], reverse=True)
    top3 = sorted(comps[:3], key=lambda c: c["cx"])
    if len(top3) != 3:
        raise SystemExit(f"expected 3 cores, got {len(top3)}")

    samples = []
    for c in top3:
        pts = c["cells"]
        step = max(1, len(pts) // 800)
        samples.append(pts[::step])

    def nearest_owner(x: int, y: int) -> int:
        best_i, best_d = 0, 1e18
        for i, samp in enumerate(samples):
            dmin = 1e18
            for sx, sy in samp:
                d = (sx - x) * (sx - x) + (sy - y) * (sy - y)
                if d < dmin:
                    dmin = d
            if dmin < best_d:
                best_d = dmin
                best_i = i
        return best_i

    layers = [Image.new("RGBA", (w, h), (255, 255, 255, 0)) for _ in range(3)]
    lpx = [im.load() for im in layers]
    seam = 40
    for y in range(h):
        for x in range(w):
            if px[x, y][3] <= 0:
                continue
            if x < v1 - seam:
                i = 0
            elif x > v2 + seam:
                i = 2
            elif v1 + seam < x < v2 - seam:
                i = 1
            else:
                i = nearest_owner(x, y)
            lpx[i][x, y] = px[x, y]

    OUT.mkdir(parents=True, exist_ok=True)
    names = ["dog", "cat", "centaur"]
    for i, name in enumerate(names):
        im = layers[i]
        pp = im.load()
        vis = [[False] * w for _ in range(h)]
        best: list[tuple[int, int]] = []
        for y in range(h):
            for x in range(w):
                if vis[y][x] or pp[x, y][3] < 35:
                    continue
                q = deque([(x, y)])
                vis[y][x] = True
                cells: list[tuple[int, int]] = []
                while q:
                    cx, cy = q.popleft()
                    cells.append((cx, cy))
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = cx + dx, cy + dy
                        if (
                            0 <= nx < w
                            and 0 <= ny < h
                            and not vis[ny][nx]
                            and pp[nx, ny][3] >= 35
                        ):
                            vis[ny][nx] = True
                            q.append((nx, ny))
                if len(cells) > len(best):
                    best = cells
        keep = set(best)
        fringe: set[tuple[int, int]] = set()
        for x, y in keep:
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and pp[nx, ny][3] > 0:
                        fringe.add((nx, ny))
        keep |= fringe
        for y in range(h):
            for x in range(w):
                if pp[x, y][3] > 0 and (x, y) not in keep:
                    pp[x, y] = (255, 255, 255, 0)

        bbox = im.split()[-1].getbbox()
        if bbox:
            l, t, r, b = bbox
            im = im.crop((max(0, l - 4), max(0, t - 4), min(w, r + 4), min(h, b + 4)))
        im.save(OUT / f"{name}.png", optimize=True)
        print(name, im.size)

    print("valleys", v1, v2)


if __name__ == "__main__":
    main()
