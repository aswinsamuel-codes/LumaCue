"""Render the LumaCue app icons from the "Precision grid" logo.

Writes desktop/icon.png (512 px), desktop/icon.ico (16–256 px) and app/favicon.ico (16–48 px).
Run with any Python that has Pillow:  python desktop/make_icons.py
The geometry matches components/LogoMark.tsx and public/lumacue-logo.svg.
"""
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
S = 1024                      # draw big, then downsample for smooth edges
K = S / 128.0
TILE, DIM, LIT, CUE = (0x0B, 0x0A, 0x12, 255), (0x1C, 0x1A, 0x28, 255), (0xE5, 0xE7, 0xEB, 255), (0xEC, 0x48, 0x99, 255)
CELL, GAP, ORIGIN = 20, 4, 18
L_CELLS = [(0, 0), (0, 1), (0, 2), (0, 3), (1, 3), (2, 3)]
CUE_CELL = (3, 0)


def box(cx, cy):
    x, y = ORIGIN + cx * (CELL + GAP), ORIGIN + cy * (CELL + GAP)
    return [x * K, y * K, (x + CELL) * K - 1, (y + CELL) * K - 1]


def render():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(28 * K), fill=TILE)
    for cy in range(4):
        for cx in range(4):
            colour = CUE if (cx, cy) == CUE_CELL else LIT if (cx, cy) in L_CELLS else DIM
            d.rounded_rectangle(box(cx, cy), radius=int(3 * K), fill=colour)
    return img


def main():
    big = render()
    png = big.resize((512, 512), Image.LANCZOS)
    png.save(os.path.join(HERE, "icon.png"))
    png.save(os.path.join(HERE, "icon.ico"), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    png.save(os.path.join(HERE, "..", "app", "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])
    print("wrote desktop/icon.png, desktop/icon.ico and app/favicon.ico")


if __name__ == "__main__":
    main()
