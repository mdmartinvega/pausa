#!/usr/bin/env python3
"""Generate crisp Pausa PWA icons: cream paper, terracotta pause mark, sage ring."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

CREAM = (246, 240, 230, 255)
PAPER = (251, 247, 240, 255)
TERRACOTTA = (184, 92, 66, 255)
SAGE = (109, 124, 98, 255)
SAND = (196, 168, 130, 255)


def rounded_bar(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], radius: int, fill: tuple[int, int, int, int]) -> None:
    draw.rounded_rectangle(box, radius=radius, fill=fill)


def paint(size: int, maskable: bool) -> Image.Image:
    img = Image.new("RGBA", (size, size), CREAM)
    draw = ImageDraw.Draw(img)

    inset = int(size * (0.18 if maskable else 0.08))
    draw.ellipse((inset, inset, size - inset, size - inset), fill=PAPER)

    ring = int(size * (0.22 if maskable else 0.14))
    stroke = max(2, size // 64)
    draw.ellipse((ring, ring, size - ring, size - ring), outline=SAGE, width=stroke)

    inner = int(size * (0.28 if maskable else 0.22))
    draw.ellipse((inner, inner, size - inner, size - inner), outline=SAND, width=max(1, stroke // 2))

    bar_w = int(size * 0.09)
    bar_h = int(size * 0.34)
    gap = int(size * 0.07)
    radius = max(4, bar_w // 2)
    cx = size // 2
    cy = size // 2
    left = cx - gap // 2 - bar_w
    right = cx + gap // 2
    top = cy - bar_h // 2
    bottom = cy + bar_h // 2
    rounded_bar(draw, (left, top, left + bar_w, bottom), radius, TERRACOTTA)
    rounded_bar(draw, (right, top, right + bar_w, bottom), radius, TERRACOTTA)
    return img


def save(img: Image.Image, path: Path) -> None:
    img.save(path, format="PNG", optimize=True)
    print(f"wrote {path} ({img.size[0]}x{img.size[1]})")


def main() -> None:
    save(paint(192, False), OUT / "icon-192.png")
    save(paint(512, False), OUT / "icon-512.png")
    save(paint(192, True), OUT / "icon-192-maskable.png")
    save(paint(512, True), OUT / "icon-512-maskable.png")
    save(paint(180, False), ROOT / "public" / "apple-touch-icon.png")
    save(paint(32, False), ROOT / "public" / "favicon-32.png")
    save(paint(48, False), ROOT / "public" / "favicon.png")

    ico = paint(48, False)
    ico.save(ROOT / "public" / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])
    print("wrote favicon.ico")


if __name__ == "__main__":
    main()
