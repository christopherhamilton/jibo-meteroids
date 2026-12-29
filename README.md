# Meteroids — 5x1 / BEacon installer

The 1979 arcade cabinet, as much of it as a face and one finger can carry:
`jibo-meteroids-kit-1.9.1.zip`. The file name carries the version, so an older download
sitting in your Downloads folder can never be mistaken for this one.

**The name.** *Asteroids* is Atari's trademark for its 1979 game, so this build is
**Meteroids** — the same rocks, its own name, with the ordinary astronomy word
(*meteoroid*) hiding in it. Nothing here uses Atari's code, art or name. That is the whole
name: it is *Meteroids* in the robot's menu, in BEacon and on his face, with no *Jibo* in
front of it.

White wireframe rocks on a black sky, falling toward a little ship at the bottom of his
screen. Touch a rock and the gun turns to it; touch again and it fires along the barrel
wherever it has got to, hit or miss. Hit a big one and it breaks into two mediums; hit a
medium and it breaks into two smalls; hit a small one and it is gone. Every piece that comes off a rock keeps falling at you. Three lives, and the
score is worth more the smaller the thing you hit — 20 for a big rock, 50 for a medium,
100 for a small.

## Install (no terminal)

1. Build the ZIP (or use the one already here): `sh tools/build.sh`
2. On the Jibo, open BEacon: `http://<jibo-ip>:8123` → **Store** → **Upload ZIP** →
   `jibo-meteroids-kit-1.9.1.zip`. Upload the ZIP file itself. On the zo.pub page click the
   `jibo-meteroids-kit-1.9.1.zip` row, or use the direct link; do **not** use the page's *download
   all* button. That button wraps every file in a second ZIP, and BEacon refuses it with
   "ZIP needs one root manifest.json, optionally inside one folder" — the same message an
   unrelated ZIP gets, because what arrived has no `manifest.json` in it at all.
   The download is one file, no page and no buttons:
   `https://christopherhamilton.zo.space/meteroids/jibo-meteroids-kit-1.9.1.zip`. If the file in
   your Downloads folder will not install, open it and look at the top level: it must contain
   `manifest.json`, `icon.png` and a `meteroids` folder, and nothing else above them.
3. Launch **Meteroids** from the menu, or say one of its phrases: "Hey Jibo, play
   meteroids", "meteroids", "meteoroids", "space rocks", "shoot the rocks", "rock
   blaster" or "meteor game".

## 1.9.1 — the sound, made two ways

The robot played the game in silence. Two things were wrong, and both are fixed here:

- **The Arcade sounds switch did nothing.** The skill was looking for a setting the robot does not
  have on its `jibo` object; the real value is a file BEacon writes,
  `/opt/jibo/Knowledge/jibo-meteroids/settings.json`. It reads that now, so turning the switch off
  really turns the sounds off, and no file at all means on.
- **A sleeping audio context is silence with no error.** Chrome only lets a page make noise after
  it has been touched, and until then hands back a *suspended* context that swallows every note
  without complaining. So the sounds now take whichever road is open: the oscillators when the
  context is awake, and a tiny generated `WAV` through an audio element when it is not. Same
  pitches either way, one player per sound so two shots can overlap.

The zap is also about twice as loud, and a round opens with a rising note, so you can hear whether
the sound is working the moment you start playing rather than halfway through. Leaving the game now
closes the audio context, which the 5x1 docs ask for. If it is *still* silent, BEacon's Console logs
a `[sound]` line once a session with what the browser did — send me that line.

## 1.9.0 — the name is already on the robot

Typing was the wrong idea. The robot keeps a list of the people in his loop, with their first
and last names, and the initials on the board are the first letter of each — **Christopher
Hamilton** is `CH`. So 1.9.0 reads that list instead of asking the face to be a keyboard:

- **One person in the loop** — the round files itself. Play a round into the top three and the
  board says `CH   00xxx` with no touch at all, and he says whose round it was.
- **More than one** — the face asks which of them just played: up to three names, the owner
  first, each with its initials beside it, and `TYPE MY OWN` as the last row. Nothing is
  written until a finger lands on a row. It waits as long as it has to; a name that appears
  without a finger is the same fault 1.8.3 was answering.
- **Nobody, or the list will not answer** — the old letters come back by themselves: after a
  second and a half of silence from the list, or straight away if the loop is empty or the
  robot has never been set up. `TYPE MY OWN` goes there on purpose.

The rows are only targets while the question is up, so during a round that part of the face is
still the gun. Two letters on a board are padded to the old three-column shape, so the scores
still line up under each other.

The gun turns faster in the same build: `TURN_RATE` is 12 rad/s where it was 4.5, so a swing right
across the face takes a quarter of a second instead of seven tenths. 4.5 was slow enough that the
touch meant to aim and the touch meant to fire both landed on a barrel still on its way. The miss
is still the game — a shot leaves along the barrel, not at the rock — and the harness fails if the
swing drops under 80 ms (a snap turn) or climbs back past 320 ms.

His own suggestion — *say* the initials instead of typing them — is not in this build, and the
reason is the robot rather than the idea: a skill on 5x1 listens through a wake word and then a
cloud speech service, and that service is gone. The stock image may still have a local
recogniser on port 8088; until that is tried on the robot itself, a spoken name would be a
screen that waits for a microphone nobody has proven works.

1.8.3 is the initials, again, and this time the cause is the robot rather than the browser's
habits. The robot hands a skill one finger as **three** deliveries - the plate's `pointertap`, the
plate's older `tap`, and the framework's own hit test - and 1.7.2 answered that by numbering the
press the page sees and letting one press type one letter. That works in a browser and not on him:
the face is not a touchscreen the page reports, so there is no press to number, and every delivery
typed. Three letters a touch is not slow typing, it is no typing at all. Two things changed:

- **Only the framework's delivery types.** The plate's own two copies are dropped while a name is
  being typed (they are still the desktop backstop for the gun), and anything inside 200 ms of the
  letter before it is the same finger. A person's next tap is never that fast; the gun is
  untouched, because there a swallowed repeat would be a lost shot.
- **The name cannot be kept before you have touched the face.** The hold that saves each letter ran
  from the moment the screen appeared, so three letters of nothing meant the name saved itself as
  yesterday's while you were still reaching out. It now waits for the first touch, and only a
  twenty-second silence gives up.

1.8.2 is only the name. It is **Meteroids** and nothing else — the menu, BEacon and the card
all said "Jibo Meteroids", and Jibo is the thing it runs on, not part of what it is called. No
game code changed. Because BEacon treats the name in `manifest.json` as the skill's identity, this
one installs as a **second** entry beside "Jibo Meteroids": delete the old one once the new title
shows. Your board comes with it — the scores live in
`/opt/jibo/Knowledge/jibo-meteroids/score.json`, which is a folder name, not the skill's name, so
the three rows and the last initials are still there.

1.8.1 adds the way out that does not depend on a gesture. Swiping down pauses, and on the
robot a pause that a swipe had just made would not open again with a second swipe: the flick
arrived as a touch and a swipe together, the touch put the round back and the swipe stopped it
again, so the face stayed on `PAUSED` however often it was swiped. A gesture that can
arrive in either order cannot be the only door. So the pause screen now has a word in the
bottom-right corner — `LEAVE` — and touching it goes home. The title and the game-over screens
carry the same box, because the corner is in the same place on the screens where there is
nothing to lose. The box is off while a round is running, so that corner is still a shot, and
it is absent while initials are being typed. The second swipe down still works; it is no
longer the only thing that does. The bottom line of the pause names both: `Swipe down again,
or touch LEAVE`.

1.8.0 is the aiming, and it is the change you asked for: **the tap carries your choice, not
the computer's.** The old build swung the gun onto whichever rock was nearest, so the gun
could be pointing at something you had not chosen. Now:

- **Your first touch picks the rock.** The gun turns to the one your finger landed on, and
  four little corner marks appear around it so you can see what you have picked.
- **Every touch after that is the shot.** It leaves along the barrel at that instant, so a
  touch while the gun is still coming round goes past the rock. If you miss, you miss.
- **A touch that drifts a little keeps your rock** rather than changing your mind: anything
  within about an inch and a half of the marked rock still counts as the trigger.
- **The bottom line says which touch it wants** — `Tap a rock to take aim` until something
  is marked, `Tap to fire` after. When the marked rock is gone it goes back to the first one,
  because the gun then has nothing to shoot at until you pick something.

The rocks come a shade less thickly than in 1.7 (480 ms apart inside a batch instead of
420) so that two touches per rock still fit where one used to.

1.7.3 changes how the gun works, and it is the change the robot asked for: **the shot leaves
the barrel, not the rock.** The barrel swings onto the nearest rock at a speed you can watch
(four and a half radians a second, about a quarter turn in a fifth of a second), and a touch
fires along it at the instant it lands. Point it at the rock and the shot goes in; touch while
it is still coming round, or let a fast rock slide out of the line, and the shot goes past.
Nothing aims for you any more: if you miss, you miss. The barrel is drawn, so what it will hit
is on the screen before you touch it. 1.8.0 keeps every number in this paragraph and changes
only *which* rock the barrel swings to: the one you touched, not the nearest one.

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

If an older kit is already installed, this uploads as a **second** entry, because the name in
`manifest.json` is the skill's identity in BEacon — that is true of the 1.0.0 kit ("Jibo
Asteroids") and of every build before 1.8.2, which called itself "Jibo Meteroids". Delete the old
one after the new one shows its title. From 1.8.2 the board comes across, because it lives in
`/opt/jibo/Knowledge/jibo-meteroids/score.json` and the folder is named after the project rather
than the skill; that first old kit left its number somewhere else, so only it starts again from
zero.

Saying "*what's my best score*" while it is running shows the board instead of starting
a round.

**Swipe down does not end a round by accident.** The robot hands a skill no distance and no
speed for a swipe: a ten-pixel flick and a deliberate drag down the face arrive as the same
event, so one-handed play used to end in the main eye without warning. Now the first swipe
down **pauses**: the sky dims, `PAUSED` comes up, and `Touch to keep playing` puts the round
back exactly where it stopped. A second swipe down leaves, and so does touching the `LEAVE`
box in the bottom-right corner of that screen — the box is there because on the robot a swipe
that pauses does not reliably unpause: a flick reaches the skill as a touch and a swipe in
either order, and when the touch comes last it puts the round back and the swipe stops it
again. On the title screen and the game-over screen there is nothing to lose, so a swipe goes
straight out, as it does everywhere else, and those two screens carry the same `LEAVE` box.
While a round is running the box is off, so a touch in that corner is a shot like any other.

The ZIP has `manifest.json` and `icon.png` at the top plus one package folder one level
down (`meteroids/`). BEacon's own check is the same one written down at docs.5x1.com/skills/anatomy;
`node tools/check-zip.js ../jibo-meteroids-kit-1.9.1.zip` repeats it before an upload. A Phoenix build (`skill.json` + `app.json`) will not install here —
that is a different platform.

## How you play it

**Two touches: one to aim, one to shoot.** He sits at the bottom of the screen and cannot be
steered. The first touch on a new rock turns the gun to it and marks it with four corner
brackets - no shot. The next touch fires along the barrel where it has got to at that
instant, so if you touch again while the gun is still swinging the shot goes wide of the
marked rock. That is the whole of the aiming, and it is why you choose the rock instead of
the game choosing it for you: the nearest rock may be the one that is no threat at all, and a
rock further off may be the one about to reach you, or the fat one worth twenty points, or
the pebble worth a hundred.

A touch that drifts up to about 110 px from the marked rock keeps the rock and fires, because
fingers drift and losing your aim mid-tap would be the game mishearing you. A touch further
away is a new choice: the gun turns there and the shot waits for the next touch.

**Getting out.** A swipe down pauses. To leave, touch the `LEAVE` box in the bottom-right
corner of the pause, the title or the game-over screen; a second swipe down still works, but
the box is the one that does not depend on a gesture arriving in the right order. During a
round the corner is a plain piece of face and a touch there is a shot.

How the face is divided, and why: this runtime does not hand a skill the finger's
coordinates. A touch arrives as a framework action on whichever display the finger landed
on, and the display it landed on is the only thing the skill is told. So the face is cut into
**sixteen columns**, each with its own invisible plate, and the column you land in is the
choice the game hears; the finger's height is not known and does not matter (a touch near
the bottom of the face aims at the sky above unless it lands on a rock). Sixteen columns is
about an inch of face each, which is finer than a rock at the top of the screen and coarser
than one at the bottom, and it is the same mechanism the snake game already uses for its
four quarters.

- **Fire rate** — one shot per 100 ms, five in the air at once, and a shot costs one touch
  on top of the touch that aimed the gun.
- **Three lives.** A rock that reaches you costs one, and you get a blink of safety
  afterwards — 1.8 seconds at the start, down to 0.7 by wave twelve. The little ships under
  the score are what is left.
- **No breaks, and no wave counter.** Three rocks in the first, one more each time, up to
  nine, arriving as a stream rather than a wall: the first leaves as the sky clears and the
  rest follow about half a second apart (0.48 s, mostly), unevenly. The next batch leaves **0.26 seconds**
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

One switch in BEacon, under **Meteroids → Settings**:

| Setting | Default | What it does |
| --- | --- | --- |
| Arcade sounds | on | The rising note that opens a round, the laser on every shot, the knock on a break, the thump when a rock reaches you. The laser is a square wave dropping from 1600 Hz to 150 Hz in a tenth of a second; two quick taps overlap and give the doubled *bweh-bweh* of the cabinet. All of it is made in software — the kit ships no audio files. |

The switch is stored by BEacon in `/opt/jibo/Knowledge/jibo-meteroids/settings.json`; with no file
there the sounds are on.

Sounds are made two ways so a quiet robot is less likely: Web Audio oscillators when the browser
will let them run, and a small generated WAV played through an audio element when it will not —
a browser hands back a *suspended* audio context outside a touch, and everything scheduled on one
of those is silent with no error. Chrome will not make a sound before the first touch, so the game
is quiet until you play. If it is still silent after that, open BEacon's Console: the skill logs
one `[sound]` line per session saying which way the sound went (`notes` or `elements`) and what the
audio context was doing.

`preview/laser.mp3` is those sounds rendered offline from the same numbers (the start note, three
taps, a break, a thump), so the arcade can be heard without installing anything. It is a preview,
not part of the ZIP.

## Tuning it

Everything that decides how the game feels is a number at the top of
`meteroids/game.js`:

| Name | Value | What it changes |
| --- | --- | --- |
| `LIVES` | 3 | Lives per game |
| `WAVE_FIRST` / `WAVE_MAX` | 3 / 9 | Rocks in wave one, and the ceiling |
| `SPEED_STEP` / `SPEED_CAP` | 0.10 / 2.4 | How much faster each wave falls, and the fastest it ever gets |
| `SPAWN_MS` | 480 | Gap between the rocks inside one wave, ms — each one actually lands between 0.55× and 1.55× this. It was 420 until the gun started waiting for the finger; the rocks came a little less thickly so two touches per rock fit where one used to |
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
| `TURN_RATE` | 12 | How fast the barrel swings onto the rock you picked, radians a second — the number that decides how much a shot can miss. 4.5 until 1.9.0, which took 0.7 s to cross the face and read as a sluggish gun on the robot |
| `COLUMNS` / `TAP_REACH` | 16 / 110 | How many columns of the face the touch plates cut him into, and how far a touch may drift from the marked rock and still count as the trigger, px |
| `AIM_TOL` / `TAP_SKY_Y` | 0.035 / 240 | How little a touch has to turn the gun before it counts as fire rather than a new choice, radians; and the height over the ship that a touch on empty sky is taken to mean, px |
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

`node tools/playtest.js` plays whole rounds with five stand-ins for people and prints what
each wave asked of them. Sixty games each:

| | casual (~2 taps/s) | intent (~4 taps/s) | pair, 150 ms | pair, careless, 400 ms | slipping |
| --- | --- | --- | --- | --- | --- |
| died in | 60 of 60 | 60 of 60 | 60 of 60 | 60 of 60 | 60 of 60 |
| last wave: worst / median / best | 2 / 3 / 6 | 3 / 5 / 9 | 2 / 4 / 7 | 1 / 3 / 6 | 2 / 2 / 4 |
| game length, median | 40 s | 64 s | 52 s | 40 s | 27 s |
| score, median | 1,560 | 4,370 | 2,720 | 1,770 | 390 |

Casual, intent and slipping tap on a rhythm at the nearest rock, which is the best a player
can do without thinking; **pair** is a thumb that has learned the rule and touches the same rock
twice, 150 ms apart, so the second touch lands on a barrel that has already arrived;
**pair, careless** is that thumb with a slower second touch, and **slipping** is one that
keeps landing a column or two beside the rock it meant and never quite gets there.

Two touches per rock is the whole of the difference from 1.7.3, and it costs about a wave and
a half: a rhythm-tapper used to spend every tap on a shot and now spends every other tap on
turning the gun. The pair column is the one to read - a player who double-taps reaches wave
four at the median against the five the auto-aiming 1.7.3 gave a casual thumb, which is the
"a little more challenging" this build is for, and the bots that ignore the rule fall further.
The stream was the only other lever, and it is a small one: the rocks come 480 ms apart
instead of 420, a cushion so two touches per rock fit where one used to. Measured, it is a
cushion and not a cure — 420 and 480 give the bots the same medians, and at 700 ms the casual
median is four while at 900 it is back to three. Speeding the swing up does not help either:
`TURN_RATE` at 6, 8, 10 and 14 leaves the medians where they are. So the difficulty of this
build is taps per rock and nothing else, which is the rule itself rather than a number that
can be tuned around it.

Waves one to three are the same easy chore for every player: nothing comes near. From wave
four the rocks are falling faster than a two-touch rhythm can clear them, so the closest one
stops retreating and starts hovering at the ship; an intent player holds out past wave seven
before that happens. The bot is not a person and never flinches at the right moment, so treat the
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
never wait for the barrel. The two touches of 1.8.0 cost the rhythm-tappers a wave and a half
for the real reason and not the bots': half of every player's taps now turn the gun instead
of firing, and the bots cannot tell the difference. The pair column is the fair reading of
the change, and it is one wave below what 1.7.3 gave a casual thumb.

## What has been proven, and where

1.7.0 was installed on a real Jibo through BEacon and played there, not only in the
harness — the owner's own robot, 2026-12-28 — so the touch, the split rocks and the score are
running on the hardware rather than being predicted for it. What the robot then showed was
the initials: a name could not be typed, because one touch moved the letter on three times.
That is what 1.7.2 fixed. The robot's own next complaint was the gun: touching the left of
the face fired off to the right, because the shot was placed on the line to the nearest rock
whatever the barrel was doing. 1.7.3 makes the barrel the thing that aims, so what the
player sees and what the shot does are the same thing, 1.8.0 puts the choice of rock in
the finger instead of in the game, 1.8.2 is the name only, 1.8.3 is the initials, 1.9.0
takes the initials off the robot's own list of people instead of off the face, and 1.9.1 is the
sound. **1.7.2, 1.7.3, 1.8.0, 1.8.1, 1.8.2, 1.8.3, 1.9.0 and 1.9.1 have not been on a robot**
— the first things to try are a touch on a rock you did not want (it should mark that rock and
only that rock), a second touch before the swing finishes (it should go past), and the bottom
line switching from `Tap a rock to take aim` to `Tap to fire`. Then the way out: the robot's
report was that swiping down paused but would not go home, so the thing to try is a touch on
`LEAVE` while paused, and a swipe down while paused as well, to see which of the two the
robot now obeys. And the initials: play a round into the top three and see what the face does. If
the loop has one person in it the board should already say two letters and he should say the name;
with more than one the face should offer the names and wait. A round that files itself with nobody
having touched the face is the bug, and so is a list that never answers without the old letters
coming back. The harness, the ZIP check and the preview still gate every change before it
reaches the robot, and the corner box is in all three of them: the checks assert that it says
`LEAVE` on the three stopped screens, that touching it exits once without resuming the round,
and that it is switched off and inert during play so that corner is still a shot.

The touch is the part that took the most care, and it is worth knowing why: a real Jibo tap
only fires through the framework's own hit test, and the framework's own hit test stops at
the topmost display under the finger, so what a skill can learn is *which plate* was touched
and nothing else. That is why the face is sixteen see-through columns rather than a target
per rock: the column is the answer the robot actually gives, and every column carries its own
gesture element. Two facts hold it up — a finger across a boundary lands on exactly one
column, and the columns draw nothing, so they can sit over the words without hiding them. If
a future build's touch ever stops landing, the reading and the fix are in
`Projects/JiboSkills/AGENTS.md` (the `plate`/`Element` rule) — not in the game logic, which
the harness covers.

## Putting it in the 5x1 Store

The Store does not take uploads: it lists public GitHub repositories and installs their
latest release. `PUBLISHING.md` is the four-step version of that — files at the repo root, a
release tagged `v1.9.1` with this ZIP attached, a one-line pull request to `JRG5x1/store`,
then a person reviews it. `banner.png` (1280 × 720) is the card picture the Store shows;
`tools/build.sh` leaves it out of the ZIP, because the Store reads the README, the banner and
the manifest from the release tag rather than from the download.
