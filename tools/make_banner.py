#!/usr/bin/env python3
"""Compose the 5x1 Store banner: 1280x720, the game's own black sky.

The Store crops the card picture to fill, so the picture is the real frame the
game draws - rocks where the sky actually put them - with the wordmark set low
to the left, in the one corner of the frame the game leaves empty. A soft black
pool behind the words keeps a rock from fighting a letter; the ship is punched
out of that pool so it stays bright, because a dim ship reads as a smudge.

    python3 tools/make_banner.py

Writes banner.png next to manifest.json. It is not part of the kit ZIP: the
Store reads the README, banner and manifest from the release tag, and
tools/build.sh ships the four files BEacon needs and nothing else.
"""

import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(ROOT, "preview", "first-rocks.png")
OUT = os.path.join(ROOT, "banner.png")

W, H = 1280, 720
TITLE = "METEROIDS"
TAG = "Shoot the rocks before they reach me"

FONT_DIRS = ("/usr/share/fonts/truetype/liberation", "/usr/share/fonts/truetype/dejavu")
FONT_NAMES = ("LiberationSans-Bold.ttf", "DejaVuSans-Bold.ttf")


def font(size):
    for directory in FONT_DIRS:
        for name in FONT_NAMES:
            path = os.path.join(directory, name)
            if os.path.exists(path):
                return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def main():
    base = Image.open(BASE).convert("RGB").resize((W, H))

    # the frame's own bottom hint would read as a caption under the wordmark
    ImageDraw.Draw(base).rectangle((520, 640, 780, 700), fill=(0, 0, 0))

    pool = Image.new("L", (W, H), 0)
    mask = ImageDraw.Draw(pool)
    mask.rectangle((0, 430, 760, 720), fill=255)
    mask.rectangle((500, 460, 800, 720), fill=0)
    pool = pool.filter(ImageFilter.GaussianBlur(60))
    base = Image.composite(Image.new("RGB", (W, H), (0, 0, 0)), base, pool)

    draw = ImageDraw.Draw(base)
    tfont = font(88)
    x, y = 56, 430
    draw.text((x + 3, y + 3), TITLE, font=tfont, fill=(0, 0, 0))
    draw.text((x, y), TITLE, font=tfont, fill=(255, 255, 255))
    draw.text((x + 4, y + 118), TAG, font=font(24), fill=(150, 150, 150))

    base.save(OUT)
    print("%s %dx%d %d bytes" % (OUT, base.size[0], base.size[1], os.path.getsize(OUT)))


main()
