# Jibo Meteroids — 5x1 / BEacon installer

The 1979 arcade cabinet, as much of it as a face and one finger can carry:
`jibo-meteroids-kit-1.7.3.zip`. The file name carries the version, so an older download
sitting in your Downloads folder can never be mistaken for this one.

**The name.** *Asteroids* is Atari's trademark for its 1979 game, so this build is
**Meteroids** — the same rocks, its own name, with the ordinary astronomy word
(*meteoroid*) hiding in it. Nothing here uses Atari's code, art or name.

White wireframe rocks on a black sky, falling toward a little ship at the bottom of his
screen. Touch the face and he fires at whichever rock is closest. Hit a big one and it
breaks into two mediums; hit a medium and it breaks into two smalls; hit a small one and
it is gone. Every piece that comes off a rock keeps falling at you. Three lives, and the
score is worth more the smaller the thing you hit — 20 for a big rock, 50 for a medium,
100 for a small.

## Install (no terminal)

1. Build the ZIP (or use the one already here): `sh tools/build.sh`
2. On the Jibo, open BEacon: `http://<jibo-ip>:8123` → **Store** → **Upload ZIP** →
   `jibo-meteroids-kit-1.7.3.zip`. Upload the ZIP file itself. On the zo.pub page click the
   `jibo-meteroids-kit-1.7.3.zip` row, or use the direct link; do **not** use the page's *download
   all* button. That button wraps every file in a second ZIP, and BEacon refuses it with
   "ZIP needs one root manifest.json, optionally inside one folder" — the same message an
   unrelated ZIP gets, because what arrived has no `manifest.json` in it at all.
   The download is one file, no page and no buttons:
   `https://christopherhamilton.zo.space/meteroids/jibo-meteroids-kit-1.7.3.zip`. If the file in
   your Downloads folder will not install, open it and look at the top level: it must contain
   `manifest.json`, `icon.png` and a `meteroids` folder, and nothing else above them.
3. Launch **Jibo Meteroids** from the menu, or say one of its phrases: "Hey Jibo, play
   meteroids", "meteroids", "meteoroids", "space rocks", "shoot the rocks", "rock
   blaster" or "meteor game".
1.7.3 changes how the gun works, and it is the change the robot asked for: **the shot leaves
the barrel, not the rock.** The barrel swings onto the nearest rock at a speed you can watch
(four and a half radians a second, about a quarter turn in a fifth of a second), and a touch
fires along it at the instant it lands. Point it at the rock and the shot goes in; touch while
it is still coming round, or let a fast rock slide out of the line, and the shot goes past.
Nothing aims for you any more: if you miss, you miss. The barrel is drawn, so what it will hit
is on the screen before you touch it.

1.7.2 changed one thing, and it is the one thing that did not work: **the initials.** A tap
on this robot reaches the skill more than once for the same finger — the framework's hit
test fires, and so do both of the plate's own Pixi tap events — so one touch walked the
letter on three times and no name could be entered. The page now numbers the presses it
sees, and a letter is only typed for a press that has not typed one already; a fast tapper
is not slowed down, and Chrome's separate mouse copy of the touch is not counted at all.
The same rule stops the tap that every downward flick drags along with it, so a swipe
pauses and stays paused instead of picking the round straight back up. Nothing in the game
itself changed: every number below — speeds, sizes, shapes, scores — is 1.7.0's.

"Meteroids" is the launch word; "asteroids" is deliberately not one of the phrases, since
that is the name this one is being kept away from. Adding it back is one line in
`manifest.json` if you would rather have it as a spoken alias.

If the 1.0.0 kit ("Jibo Asteroids") is already installed, this uploads as a **second**
entry, because the name in `manifest.json` is the skill's identity in BEacon. Delete the
old one after the new one shows its title. The old high score is left behind with it: the
number lives in `/opt/jibo/Knowledge/jibo-meteroids/score.json` now, and it starts again
from zero.

Saying "*what's my best score*" while it is running shows the board instead of starting
a round.

**Swipe down does not end a round by accident.** The robot hands a skill no distance and no
speed for a swipe: a ten-pixel flick and a deliberate drag down the face arrive as the same
event, so one-handed play used to end in the main eye without warning. Now the first swipe
down **pauses**: the sky dims, `PAUSED` comes up, and `Touch to keep playing` puts the round
back exactly where it stopped. A second swipe down leaves. On the title screen and the
game-over screen there is nothing to lose, so a swipe goes straight out, as it does
everywhere else.

The ZIP has `manifest.json` and `icon.png` at the top plus one package folder one level
down (`meteroids/`). BEacon's own check is the same one written down at docs.5x1.com/skills/anatomy;
`node tools/check-zip.js ../jibo-meteroids-kit-1.7.3.zip` repeats it before an upload. A Phoenix build (`skill.json` + `app.json`) will not install here —
that is a different platform.

## How you play it

**Touch anywhere to fire, and the shot follows the gun.** He sits at the bottom of the screen
and cannot be steered; the barrel swings by itself onto whichever rock is nearest, and a
touch fires along the barrel where it has got to at that moment. Misses are real: the swing
takes time (a quarter turn in about a fifth of a second), so a touch that lands while the gun
is still coming round is a shot into the sky, and a fast rock can slide out of the line
between the shot leaving and the shot arriving. What the barrel will hit is on the screen
before you touch it — that is the whole of the aiming.

There is a reason it is not done by the finger instead: this runtime does not hand a skill a
usable finger position. The touch arrives as a framework action whose callback is called with
no arguments, and the coordinates HammerJS had are gone by then. A skill that wanted them
would have to register its own gesture on the face, which risks a second tap for every finger
on top of the framework's own. So the gun aims, the player times the touch, and every rock is
aimed at him when it appears, which is why the nearest one is always the real threat.

- **Fire rate** — one shot per 100 ms, five in the air at once.
- **Three lives.** A rock that reaches you costs one, and you get a blink of safety
  afterwards — 1.8 seconds at the start, down to 0.7 by wave twelve. The little ships under
  the score are what is left.
- **No breaks, and no wave counter.** Three rocks in the first, one more each time, up to
  nine, arriving as a stream rather than a wall: the first leaves as the sky clears and the
  rest follow about half a second apart, unevenly. The next batch leaves **0.26 seconds**
  after the sky is clear — up to a quarter longer, so it is not a metronome — which is a
  breath, not a rest: the rocks simply keep coming. The number of the wave is never shown,
  because there is nothing to wait for between them. It is still the thing that makes each
  batch faster and mixes in the smaller rocks, and it is still what the playtest prints. From
  wave three the count wanders by one either way, so no two batches are the same length.
- **No rows and no spokes.** Rocks come in anywhere along the top and, from wave two, a
  quarter of them sweep in from the left or right edge instead. Each one enters off to one
  side of the line to him and **curls onto it** — the arc is spent in about a second, so it
  looks like a swoop and still arrives. Nothing drops straight down and nothing comes in
  along the line it would take anyway; a rock that appears next to another is an accident,
  not a formation.
- **Some arrive already broken.** From wave three, about one rock in five is a medium that
  splits into two smalls instead of three. From wave four one rock in ten is a small that
  needs only one hit, and the mediums keep coming — waves one and two stay all big, so the
  opening is one kind of rock at one pace.
- **They do not all fall at one speed.** Wave one is a single slow speed, so the start reads
  clean. Every wave after that widens the spread, until the sky is drifters and streaks at
  the same time: by wave six the slowest rock is still falling at wave-one pace while the
  fastest is more than twice that, and from wave seven the difference stops growing at about
  half to one and a half times the wave's own speed. A slow one hangs over you and a fast
  one snaps down, so a wave stops being one rhythm you can tap without looking. A rock that
  breaks keeps the pace it arrived with, so a slow rock breaks into slow pieces.
- **No two rocks are drawn alike.** Each size has six outlines — jagged chunks, near-round
  boulders, anything from six corners to eleven — and every rock takes its own radius,
  between 0.88 and 1.12 of its size, so a big rock can read as a fat boulder or a lopsided
  shard. The hit test uses the radius that was drawn, so what you see is what you hit.
- **The top three, with names on them.** A round that makes the board is not just a
  number: he asks for your initials, three letters, and they stay beside the score. The
  face has one input, so the letters are typed by **tapping for the next letter and
  holding still for about a second to keep it** - the letter inside the brackets is the
  one a tap changes, and the caret moves along by itself. Three kept letters save it, and
  nothing has to be confirmed. One touch is one letter: the robot reports the same finger
  more than once, so the page numbers its presses and a press that has already typed one
  does not type another. The last name you used is already there next time, so a
  second good round is two taps and a pause. A swipe down while typing also keeps it, so a
  stray flick cannot throw a round away. Below the third place he just says the score and
  the board is left alone; a score equal to the third place does not get in, so replaying
  the same round cannot fill the board with it. The title screen and the game-over screen
  both show the three rows.
- **The board** is saved on the robot at
  `/opt/jibo/Knowledge/jibo-meteroids/score.json` and survives a restart: the three rows,
  the best of them, and the last name used. A `score.json` from before 1.7.0 holds one
  number, and it comes back as a single unnamed row (`---`) for the first real score to
  replace. Losing the file only costs the board.

## Settings

One switch in BEacon, under **Jibo Meteroids → Settings**:

| Setting | Default | What it does |
| --- | --- | --- |
| Arcade sounds | on | The laser on every shot, the knock on a break, the thump when a rock reaches you. The laser is a square wave dropping from 1600 Hz to 150 Hz in a tenth of a second; two quick taps overlap and give the doubled *bweh-bweh* of the cabinet. All of it is made in software — the kit ships no audio files. Chrome will not make a sound before the first touch, so the game is silent until you play. |

`preview/laser.mp3` is those sounds rendered offline from the same numbers (three taps, a break,
a thump), so the laser can be heard without installing anything. It is a preview, not part of
the ZIP.

## Tuning it

Everything that decides how the game feels is a number at the top of
`meteroids/game.js`:

| Name | Value | What it changes |
| --- | --- | --- |
| `LIVES` | 3 | Lives per game |
| `WAVE_FIRST` / `WAVE_MAX` | 3 / 9 | Rocks in wave one, and the ceiling |
| `SPEED_STEP` / `SPEED_CAP` | 0.10 / 2.4 | How much faster each wave falls, and the fastest it ever gets |
| `SPAWN_MS` | 420 | Gap between the rocks inside one wave, ms — each one actually lands between 0.55× and 1.55× this |
| `CURL_MIN` / `CURL_MAX` / `CURL_LIFE` | 0.55 / 1.25 / 1.05 | How far off the line to him a rock enters, in radians, and how many seconds it takes to curl onto it (times 0.75–1.35 per rock) |
| `SIDE_CHANCE` | 0.25 | Share of rocks that sweep in from a side edge instead of the top |
| `MEDIUM_CHANCE` | 0.18 | Share of rocks that arrive already broken in two |
| `SMALL_CHANCE` / `SMALL_WAVE` | 0.10 / 4 | Share of rocks that arrive as a small needing one hit, and the first wave they can |
| `SHAPE_COUNT` | 6 | Silhouettes drawn per size; `field.js` builds exactly this many, so the two cannot drift |
| `GROW_MIN` / `GROW_MAX` | 0.88 / 1.12 | How much smaller or bigger than its class a rock is drawn, which is also its hitbox |
| `GAP_JITTER` | 0.25 | How much longer than `WAVE_GAP` the breath between batches can run |
| `MIX_MIN` / `MIX_STEP` / `MIX_CAP` | 0.05 / 0.09 / 0.55 | How far either side of the wave's speed one rock can fall: the spread in wave one, how much wider it gets each wave, and the widest it ever runs |
| `WAVE_GAP` | 260 | The breath before the next batch, ms — there is no rest, and no ramp on it |
| `INVULN_MS` / `INVULN_MIN` / `INVULN_STEP` | 1800 / 700 / 90 | Blinking safety after a hit, its floor, and how much each wave eats off it |
| `TURN_RATE` | 4.5 | How fast the barrel swings onto the nearest rock, radians a second — the number that decides how much a shot can miss |
| `COOLDOWN_MS` | 100 | Fastest possible tap rate, ms |
| `SHOT_SPEED` / `SHOT_MAX` | 1020 / 5 | Shot speed, px/s, and shots in the air |
| `SIZES` | 3 / 2 / 1 | Radius, score and fall speed per rock size |
| `SHIP_Y` | 592 | How high up the face the ship sits |

The ramp numbers all carry a floor, on purpose: a game you cannot win is not a challenge.

The board has two numbers of its own, at the top of `meteroids/board.js`:

| Name | Value | What it changes |
| --- | --- | --- |
| `TOP` | 3 | How many rows the board keeps |
| `LOCK_MS` | 1100 | How long a letter has to be left alone to be kept, ms - it is also how long a player who walks away from the screen waits before the name saves itself |

Run `node tools/simulate.js` after changing any of them — it plays whole games through
`game.js` with PIXI replaced by a stub and fails if a rock stops splitting, a score stops
adding up, a life loss stops granting safety, or the tap stops landing. `node
tools/preview.js > /tmp/screens.json && python3 tools/preview.py /tmp/screens.json
preview/screens.png` redraws the pictures in `preview/` from the same numbers.

## It gets harder

`node tools/playtest.js` plays whole rounds with two stand-ins for people — a casual thumb
that taps about twice a second and gets distracted, and an intent one at four taps a second
— and prints what each wave asked of them. Sixty games each:

| | casual (~2 taps/s) | intent (~4 taps/s) |
| --- | --- | --- |
| died in | 60 of 60 | 60 of 60 |
| last wave: worst / median / best | 3 / 5 / 8 | 4 / 8 / 17 |
| game length, median | 59 s | 98 s |
| score, median | 3,680 | 9,570 |

The bots cannot watch the barrel — they tap on a rhythm, whichever rock is nearest, hit or
miss — so the table is the shape of the curve rather than a prediction. A person who waits
for the gun to come round does better than either column: these are the numbers for playing
the game badly on purpose, which is why 1.7.3 costs the bots about a wave and a third of the
score compared with the auto-aimed 1.7.0.

Waves one to three are the same easy chore for both: nothing comes near. From wave four the
rocks are falling faster than a casual tap rate can clear them, so the closest one stops
retreating and starts hovering at the ship; an intent player holds out past wave seven before
that happens. The bot is not a person and never flinches at the right moment, so treat the
numbers as the shape of the curve, not a prediction of your score. `preview/difficulty.png`
is that table drawn. Three changes moved these numbers: the swooping sky of 1.3.0 is worth
about one extra wave to a perfect aimer (median nine to eleven), because an arc is longer
than a straight line; the speed mix of 1.4.0 is worth one more (eleven to twelve), because
the slow rocks sit in the air long enough to be worth a second tap while the fast ones
arrive sooner. The shapes and sizes of 1.5.0 are worth one more to the aimer (twelve to
thirteen) and nothing to the casual thumb, which still ends at six: a pebble needs one tap
and arrives on its own, so an aimer gets cheap targets without working for the break first.
Taking the rest out of the wave break in 1.6.0 moved the two players apart rather than
together: the aimer's median held at thirteen but its best run went from twenty-four waves to
thirty-two, because a player who clears the sky is no longer paid for with a wait, while the
casual thumb loses about ten seconds a round (82 s to 71 s) since nothing gives it time to
breathe either. The gun of 1.7.3 costs both of them again — about a wave, and a third of the
score — but that one is the bots' fault rather than the game's: they tap on a rhythm and
never wait for the barrel.

## What has been proven, and where

1.7.0 was installed on a real Jibo through BEacon and played there, not only in the
harness — the owner's own robot, 2026-12-28 — so the touch, the split rocks and the score are
running on the hardware rather than being predicted for it. What the robot then showed was
the initials: a name could not be typed, because one touch moved the letter on three times.
That is what 1.7.2 fixed. The robot's own next complaint was the gun: touching the left of
the face fired off to the right, because the shot was placed on the line to the nearest rock
whatever the barrel was doing. 1.7.3 makes the barrel the thing that aims, so what the
player sees and what the shot does are the same thing. **1.7.2 and 1.7.3 have not been on a
robot** — the first things to try are a round that makes the top three (one tap per letter),
and a round where you deliberately touch early to watch the shot go past. The harness, the ZIP check and the
preview still gate every change before it reaches the robot.

The touch is the part that took the most care, and it is worth knowing why: a real Jibo tap
only fires through the framework's own hit test, so the whole face is one see-through plate
with a gesture element on it rather than a target per rock. If a future build's touch ever
stops landing, the reading and the fix are in `Projects/JiboSkills/AGENTS.md` (the
`plate`/`Element` rule) — not in the game logic, which the harness covers.

## Putting it in the 5x1 Store

The Store does not take uploads: it lists public GitHub repositories and installs their
latest release. `PUBLISHING.md` is the four-step version of that — files at the repo root, a
release tagged `v1.7.3` with this ZIP attached, a one-line pull request to `JRG5x1/store`,
then a person reviews it. `banner.png` (1280 × 720) is the card picture the Store shows;
`tools/build.sh` leaves it out of the ZIP, because the Store reads the README, the banner and
the manifest from the release tag rather than from the download.
