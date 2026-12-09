#!/usr/bin/env python3
"""从 fonts-source 中的 Taipei Sans TTF 生成 public/fonts 轻量 woff2 子集。"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "fonts-source"
PUB = ROOT / "public" / "fonts"
UNI_FILE = SRC / "taipei-subset-unicodes.txt"

JOBS = [
    ("TaipeiSansTCBeta-Regular.ttf", "taipei-sans-regular.woff2"),
    ("TaipeiSansTCBeta-Bold.ttf", "taipei-sans-bold.woff2"),
]


def build_unicodes() -> None:
    ranges = [
        (0x0020, 0x007E),
        (0x00A0, 0x00FF),
        (0x2000, 0x206F),
        (0x3000, 0x303F),
        (0x3040, 0x30FF),
        (0xFF00, 0xFFEF),
    ]
    codes: set[int] = set()
    for a, b in ranges:
        codes.update(range(a, b + 1))

    for high in range(0xA1, 0xF8):
        for low in range(0xA1, 0xFF):
            try:
                ch = bytes([high, low]).decode("gb2312")
            except Exception:
                continue
            if ch:
                codes.add(ord(ch))

    extra = "·—…“”‘’【】《》『』「」～•※★☆→←↑↓✓✗●○◇◆□■△▲"
    codes.update(ord(c) for c in extra)

    SRC.mkdir(parents=True, exist_ok=True)
    UNI_FILE.write_text(
        "\n".join(f"U+{c:04X}" for c in sorted(codes)) + "\n",
        encoding="utf-8",
    )
    print(f"unicodes {len(codes)} -> {UNI_FILE}")


def subset() -> None:
    build_unicodes()
    PUB.mkdir(parents=True, exist_ok=True)
    for src_name, out_name in JOBS:
        inp = SRC / src_name
        out = PUB / out_name
        if not inp.exists():
            raise SystemExit(f"missing source font: {inp}")
        cmd = [
            sys.executable,
            "-m",
            "fontTools.subset",
            str(inp),
            f"--output-file={out}",
            "--flavor=woff2",
            f"--unicodes-file={UNI_FILE}",
            "--layout-features=*",
            "--glyph-names",
            "--symbol-cmap",
            "--legacy-cmap",
            "--notdef-glyph",
            "--notdef-outline",
            "--recommended-glyphs",
            "--name-IDs=*",
            "--name-legacy",
            "--name-languages=*",
        ]
        print(f"subsetting {src_name} ...")
        subprocess.run(cmd, check=True)
        print(f"wrote {out} ({out.stat().st_size / 1024 / 1024:.2f} MB)")


if __name__ == "__main__":
    subset()
