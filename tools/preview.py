#!/usr/bin/env python3
"""Draw the frames preview.js wrote down, white on black, the way field.js does.

    python3 tools/preview.py /tmp/screens.json preview/screens.png

The contact sheet is every moment at half size; each one is also kept at full
size beside it, because a rock is 56 px across and a picture is worth arguing
with.
"""

import json
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFont

WHITE = (255, 255, 255)
MUTED = (120, 128, 143)
BLACK = (0, 0, 0)
SS = 2  # supersampled, then shrunk: PIL has no anti-aliasing for lines

FONT_DIR = "/usr/share/fonts/truetype/dejavu"


def font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    try:
        return ImageFont.truetype(os.path.join(FONT_DIR, name), size * SS)
    except OSError:
        return ImageFont.load_default()


def text_centered(d, cx, cy, value, size, color=WHITE, bold=False):
    if not value:
        return
    f = font(size, bold)
    left, top, right, bottom = d.textbbox((0, 0), value, font=f)
    d.text((cx * SS - (right - left) / 2 - left, cy * SS - (bottom - top) / 2 - top),
           value, font=f, fill=color)


def text_left(d, x, cy, value, size, color=WHITE, bold=False):
    if not value:
        return
    f = font(size, bold)
    left, top, right, bottom = d.textbbox((0, 0), value, font=f)
    d.text((x * SS - left, cy * SS - (bottom - top) / 2 - top), value, font=f, fill=color)


def rotated(points, angle, ox, oy, scale=1.0):
    out = []
    cos, sin = math.cos(angle), math.sin(angle)
    for (x, y) in points:
        px, py = x * scale, y * scale
        out.append(((ox + px * cos - py * sin) * SS, (oy + px * sin + py * cos) * SS))
    return out


SHIP = [(26, 0), (-16, 15), (-8, 0), (-16, -15)]

# index.js LEAVE_X / LEAVE_Y / LEAVE_W / LEAVE_H, in the same units.
LEAVE = (1000, 626, 220, 68)

# The name picker's rows, the same numbers index.js builds them from: one plate a
# row, because the callback carries no coordinates - the plate a finger lands on
# is the choice.
PICK = (320, 424, 640, 58)


def closed(points):
    return points + [points[0]]


def draw_frame(data, frame):
    width, height = data["width"], data["height"]
    img = Image.new("RGB", (width * SS, height * SS), BLACK)
    d = ImageDraw.Draw(img)
    line = 3 * SS
    # A paused round is drawn faded, the way the skill fades the game layer.
    dim = data.get("pauseDim", 0.35) if frame.get("paused") else 1.0
    ink = (int(255 * dim),) * 3

    for rock in frame["rocks"]:
        shape = data["shapes"][str(rock["size"])][rock["shape"] % data.get("shapeCount", 3)]
        points = [(p["x"] * rock["r"], p["y"] * rock["r"]) for p in shape]
        d.line(closed(rotated(points, rock["rot"], rock["x"], rock["y"])),
               fill=ink, width=line, joint="curve")

    if frame["status"] != "over":
        d.line(closed(rotated(SHIP, frame["ship"]["angle"], frame["ship"]["x"], frame["ship"]["y"])),
               fill=ink, width=line, joint="curve")

    # The chosen rock wears four corner brackets - field.js drawAim: radius 30,
    # arm 12, scaled out to the rock, turning with it.
    aim = frame.get("aim")
    if aim:
        scale = (aim["r"] + 12) / 30.0
        shade = int(255 * dim * 0.65)
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            points = [(sx * 30, sy * 18), (sx * 30, sy * 30), (sx * 18, sy * 30)]
            d.line(closed(rotated(points, aim["rot"], aim["x"], aim["y"], scale)),
                   fill=(shade, shade, shade), width=line, joint="curve")

    for shot in frame["shots"]:
        x, y = shot["x"] * SS, shot["y"] * SS
        r = 3.5 * SS
        d.ellipse([x - r, y - r, x + r, y + r], fill=ink)

    for shard in frame["shards"]:
        shade = int(255 * dim * max(0.0, min(1.0, shard["alpha"])))
        x, y = shard["x"] * SS, shard["y"] * SS
        d.rectangle([x - 1.5 * SS, y - 1.5 * SS, x + 1.5 * SS, y + 1.5 * SS],
                    fill=(shade, shade, shade))

    text_left(d, 64, 48, frame["score"], 30)
    text_centered(d, width / 2, 300, frame["title"], 70, WHITE, bold=True)
    text_centered(d, width / 2, 380, frame["sub"], 26, MUTED)
    # The board is a column, not a caption: the initials all start at the same
    # x, the way they do in the skill, so the scores line up under each other.
    for at, value in enumerate(frame.get("rows") or []):
        text_left(d, 470, 448 + at * 52, value, 28)
    text_centered(d, width / 2, 474, frame.get("initials"), 62, WHITE, bold=True)
    text_centered(d, width / 2, 676, frame["hint"], 21, MUTED)

    # The way out: the box decorate() builds into the corner plate, drawn only when
    # screens.hud fills the word in - the three stopped screens, never a live round.
    if frame.get("leave"):
        left, top, wide, high = LEAVE
        d.rectangle([left * SS, top * SS, (left + wide) * SS, (top + high) * SS],
                    outline=WHITE, width=2 * SS)
        text_centered(d, left + wide / 2, top + high / 2, frame["leave"], 22)

    # The question the loop answers: the initials and the name a row at a time, in
    # the boxes showPick() draws, with TYPE MY OWN always the last row.
    names = [value for value in (frame.get("names") or []) if value]
    if frame.get("pick") or names:
        left, top, wide, high = PICK
        for at, value in enumerate((frame.get("names") or [])[:4]):
            if not value:
                continue
            y = top + at * high
            d.rectangle([left * SS, y * SS, (left + wide) * SS, (y + high) * SS],
                        outline=WHITE, width=2 * SS)
            text_centered(d, left + wide / 2, y + high / 2, value, 30)

    for i in range(min(frame["lives"], 5)):
        d.line(closed(rotated(SHIP, -math.pi / 2, 74 + i * 34, 100, 0.55)),
               fill=ink, width=int(1.6 * SS), joint="curve")

    return img.resize((width, height), Image.LANCZOS)


def main():
    source = sys.argv[1] if len(sys.argv) > 1 else "/tmp/screens.json"
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "preview", "screens.png")

    with open(source) as handle:
        data = json.load(handle)

    frames = [draw_frame(data, frame) for frame in data["frames"]]
    width, height = data["width"], data["height"]
    half = (width // 2, height // 2)

    # Two moments to a row, at half size, however many moments there are.
    shown = frames[:8]
    rows = (len(shown) + 1) // 2
    sheet = Image.new("RGB", (width, height * rows // 2), BLACK)
    for at, image in enumerate(shown):
        sheet.paste(image.resize(half, Image.LANCZOS), ((at % 2) * half[0], (at // 2) * half[1]))

    # A hairline between the moments, so the sheet reads as separate frames
    # rather than one very strange screen.
    rule = ImageDraw.Draw(sheet)
    for row in range(rows):
        rule.line([(half[0], row * half[1]), (half[0], (row + 1) * half[1])], fill=(46, 48, 54), width=1)
    for row in range(1, rows):
        rule.line([(0, row * half[1]), (width, row * half[1])], fill=(46, 48, 54), width=1)

    folder = os.path.dirname(os.path.abspath(out))
    os.makedirs(folder, exist_ok=True)
    sheet.save(out)
    print(out)

    for frame, image in zip(data["frames"], frames):
        name = frame["name"].replace(" ", "-") + ".png"
        path = os.path.join(folder, name)
        image.save(path)
        print(path)


if __name__ == "__main__":
    main()
