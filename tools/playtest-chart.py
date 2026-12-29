#!/usr/bin/env python3
"""Draw the difficulty curve the bots found, for people who would rather look.

    node tools/playtest.js 60 --json > /tmp/playtest.json
    python3 tools/playtest-chart.py /tmp/playtest.json preview/difficulty.png

Top panel: how close a rock ever got to him in that wave. Up is closer, so the lines
climbing is the game getting harder. Bottom panel: how many of the games were still
going when that wave started — the same runs thinning out, which is the other half of
"harder". Waves only one or two runs reached are cut, because their medians are noise.
"""

import json
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

WHITE = "#ffffff"
INK = "#050505"
MUTED = "#8b8b8b"
COLORS = ["#ff5a5a", "#6ecbff", "#9ae66e"]
# Five bots play, three are drawn: the two rhythms and the one that has learned the
# two touches. The slipping thumb and the careless pair add nothing a line can show.
DRAWN = ["casual", "intent", "pair  (150 ms)"]
ENOUGH = 5          # a wave needs this many runs before its median means anything


def main():
    source = sys.argv[1] if len(sys.argv) > 1 else "/tmp/playtest.json"
    out = sys.argv[2] if len(sys.argv) > 2 else "preview/difficulty.png"
    data = json.load(open(source))

    fig, (top, bottom) = plt.subplots(
        2, 1, figsize=(11, 7.2), sharex=True, facecolor=WHITE,
        gridspec_kw={"height_ratios": [3, 1.5], "hspace": 0.14})

    games = max(w["played"] for waves in data.values() for w in waves)

    picked = [(name, waves) for name, waves in data.items()
              if any(name.startswith(d) for d in DRAWN)]

    for at, (name, waves) in enumerate(picked):
        colour = COLORS[at % len(COLORS)]
        shown = [w for w in waves if w["played"] >= ENOUGH]
        drawn = shown[-1]["wave"]
        usual = max(w["wave"] for w in waves if w["played"] * 2 >= games)
        xs = [w["wave"] for w in shown]
        top.plot(xs, [w["closest"] for w in shown], color=colour, lw=2.5, marker="o",
                 ms=5, label=name)
        walk = [(w["wave"], w["played"]) for w in waves if w["wave"] <= drawn]
        bottom.step([n for n, _ in walk], [p for _, p in walk], where="post",
                    color=colour, lw=2.2)
        at_wave = [w for w in shown if w["wave"] == usual]
        if at_wave:
            top.annotate("usual end\nwave %d" % usual, (usual, at_wave[0]["closest"]),
                         textcoords="offset points", xytext=(9, 4), fontsize=9, color=colour)

    top.axhspan(-40, 30, color="#ff5a5a", alpha=0.10)
    top.text(0.6, 7, "a hit lives down here", fontsize=9, color="#b23b3b")
    top.set_ylabel("closest a rock got\n(pixels — up is harder)", color=INK)
    top.set_ylim(-40, 220)
    top.invert_yaxis()
    top.set_title("Meteroids: a bot's round, wave by wave", color=INK, fontsize=15, loc="left")
    top.legend(loc="lower left", frameon=False, fontsize=10)

    bottom.set_ylabel("games still going", color=INK)
    bottom.set_ylim(0, games * 1.12)
    bottom.set_xlabel("wave  —  %d games each" % games, color=INK)

    for ax in (top, bottom):
        ax.set_facecolor(WHITE)
        for side in ("top", "right"):
            ax.spines[side].set_visible(False)
        for side in ("left", "bottom"):
            ax.spines[side].set_color("#dddddd")
        ax.tick_params(colors=MUTED)
        ax.grid(axis="y", color="#eeeeee", lw=0.8)
        ax.set_axisbelow(True)
    top.set_xlim(0.5, max(w["wave"] for waves in data.values() for w in waves
                          if w["played"] >= ENOUGH) + 0.5)

    fig.savefig(out, dpi=110, bbox_inches="tight", facecolor=WHITE)
    print(out)


if __name__ == "__main__":
    main()
