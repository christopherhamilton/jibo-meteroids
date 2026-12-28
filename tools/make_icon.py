#!/usr/bin/env python3
"""Draw the manifest icon: a wireframe meteoroid, white on nothing.

Jibo's icon slot wants 330x330 with transparency; white reads on every theme he
has. The rock is drawn the way the game draws it - one white outline, no fill -
with two craters and three bits of debris coming off it, so the icon says what
the game is without a word on it.
"""

import math
import os

from PIL import Image, ImageDraw

SIZE = 330
SS = 4  # drawn supersampled, then shrunk: the PNG has no anti-aliasing of its own


def rock_points(cx, cy, radius, points, seed, wobble=0.11):
    out = []
    at = seed
    for i in range(points):
        at = (at * 16807) % 2147483647
        jitter = radius - radius * wobble + (at / 2147483647) * radius * wobble * 2
        angle = (i / points) * math.tau - 0.35
        out.append((cx + math.cos(angle) * jitter, cy + math.sin(angle) * jitter))
    out.append(out[0])
    return out


def build():
    canvas = Image.new("RGBA", (SIZE * SS, SIZE * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)
    s = SIZE * SS
    white = (255, 255, 255, 255)
    stroke = int(0.040 * s)

    cx, cy = 0.50 * s, 0.50 * s
    d.line(rock_points(cx, cy, 0.335 * s, 9, 20261227), fill=white, width=stroke, joint="curve")

    # Two craters, outlines only, the way the vector machine would have drawn them.
    for (ox, oy, r) in [(-0.105, -0.080, 0.072), (0.095, 0.085, 0.048)]:
        x, y = cx + ox * s, cy + oy * s
        d.ellipse([x - r * s, y - r * s, x + r * s, y + r * s], outline=white, width=stroke)

    # Debris: three bits off the shoulder, getting smaller.
    for (bx, by, r) in [(0.285, -0.275, 0.036), (0.375, -0.150, 0.024), (0.300, 0.255, 0.020)]:
        x, y = cx + bx * s, cy + by * s
        d.rectangle([x - r * s, y - r * s, x + r * s, y + r * s], fill=white)

    return canvas.resize((SIZE, SIZE), Image.LANCZOS)


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(os.path.dirname(here), "icon.png")
    image = build()
    image.save(out)
    print("%s, %dx%d" % (out, image.width, image.height))


if __name__ == "__main__":
    main()
