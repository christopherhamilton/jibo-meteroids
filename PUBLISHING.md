# Publishing Meteroids to the 5x1 Store

The Store does not take uploads. It lists **public GitHub repositories**, and robots
download a **published release** from one. So there are four steps: put the files on
GitHub, cut a release, ask the Store to list it, and wait for a person to merge it.

**Where it stands (2026-12-29).** Steps 1 and 2 are done: the repository at
`https://github.com/christopherhamilton/jibo-meteroids` is public, and releases `v1.7.1`,
`v1.7.3`, `v1.8.0`, `v1.8.1`, `v1.8.2`, `v1.8.3`, `v1.9.0` and `v1.9.1` each carry their kit. Step 3 is
[JRG5x1/store#13](https://github.com/JRG5x1/store/pull/13), open and waiting on a person.
**1.9.1 is the current build**: 1.7.2 fixed the initials (one touch typed three letters),
1.7.3 made the barrel the thing that aims, 1.8.0 made the touch pick the rock instead of the
game picking the nearest one, 1.8.1 added a `LEAVE` box to the corner of the pause, title and
game-over screens, because on the robot a swiping pause would not open again with another
swipe, 1.8.2 is the name alone — `manifest.json` says **Meteroids**, not *Jibo Meteroids*, so the
menu, BEacon and the Store card all read the one word — and 1.8.3 is the initials, which the robot
still would not take: one touch is three deliveries and no page press to number them, so only the
framework's delivery types now, and the hold waits for the first touch. 1.9.0 stops typing the name
altogether: the initials come off the robot's own loop (`CH` for Christopher Hamilton), one person
in the loop files the round with no touch, several people get a row of names to tap, and an empty or
silent loop falls back to the old letters. It also turns the gun up from 4.5 to 12 rad/s, because on
the robot 0.7 s across the face read as sluggish. 1.9.1 is the sound: the Arcade sounds switch was
reading a setting the 5x1 image does not have (`jibo.settings`) instead of
`/opt/jibo/Knowledge/jibo-meteroids/settings.json`, and a suspended AudioContext swallows every
scheduled note with no error, so a sound now goes on the context only while it is awake and through
a generated WAV on an audio element otherwise; the laser is louder and a round opens with a rising
note. A release only needs three version bumps committed (they are already made here),
`sh tools/build.sh`, the push, and a new tag `v1.9.1` with the new ZIP attached. The listing PR is once.

Everything the Store wants is already in this folder:

| Thing | Where it is | Rule it meets |
| --- | --- | --- |
| `manifest.json` | project root | `supported: 3.2.0` — the minimum the Store accepts |
| `icon.png` | project root | 330 × 330, the menu icon |
| `banner.png` | project root | 1280 × 720 (16:9), 36 KB — the Store card picture |
| `README.md` | project root | its first paragraph becomes the card's description |
| the skill itself | `meteroids/` | one folder, one `package.json` |
| the installer | `jibo-meteroids-kit-1.9.1.zip` | the release download |

`tools/` and `preview/` are fine to publish too — the Store ignores them, and the other
skill repos in the Store carry their own tooling the same way.

## 1. Put it on GitHub

Nothing needs a terminal; the browser uploader is enough.

1. Sign in at github.com, then **+ → New repository**.
2. Name it `jibo-meteroids`, set it **Public**, and create it (no README, no .gitignore).
3. On the empty repo page click **uploading an existing file**.
4. Drag in `manifest.json`, `icon.png`, `banner.png`, `README.md`, the `meteroids` folder,
   and — if you want them public — `tools` and `preview`.
5. **Commit changes**.

Drag the files themselves, not the enclosing folder: the docs require `manifest.json` at the
**root** of the repository. (A manifest one folder deep is tolerated for the tag ZIP, but the
Store reads the card's manifest, README and banner from the root.)

## 2. Cut a release

Robots install only published releases. Branch commits and drafts are ignored, and the Store
always uses the **latest stable** release.

1. On the repo, open **Releases → Draft a new release**.
2. Tag: `v1.9.1` — create it on the default branch.
3. Title: `Meteroids 1.9.1`.
4. Attach `jibo-meteroids-kit-1.9.1.zip` (there is only one ZIP, so its name does not matter —
   with two or more, the one named `<repository>.zip` is the one used).
5. **Publish release**.

Two rules the download is checked against:

- The ZIP must be 32 MB or smaller — this one is 58,735 bytes (about 57 KB).
- The `manifest.json` **inside the ZIP** must match the `manifest.json` in the repo **at that
  tag**. So if you edit `manifest.json` (a version bump, a new phrase), run
  `sh tools/build.sh` and attach the new ZIP to a new tag in the same sitting.

## 3. Ask the Store to list it

The list lives in [JRG5x1/store](https://github.com/JRG5x1/store), `manifest.json`, branch
`master`. Entries come in pairs: the display name, then an object with the URL.

1. Open `https://github.com/JRG5x1/store`, click **Fork**.
2. In your fork, open `manifest.json`, click the pencil, and add this inside the `"skills"`
   array — after the last entry, before the closing `]`:

```json
        "Meteroids", {
            "url": "https://github.com/christopherhamilton/jibo-meteroids"
        }
```

3. **Commit changes**, then **Contribute → Open pull request** on the original repo.
   Say what it is in one line: a 1979-style rock shooter for the face, no permissions, no
   network, sound synthesised on the robot.

A person reviews every listing before it merges. After it does: the Store's copy of the repo
refreshes every 15 minutes and robots refresh the Store every 30, so it appears within about
an hour. Robots show **Update** when a newer release exists, and robots with automatic updates
on install it by themselves. Copies installed by **Upload ZIP** are never updated that way.

## What the reviewer will look at

From the [Store Guidelines](https://store.5x1.com/guidelines.html):

- **Permissions:** `manifest.json` asks for none, and the skill opens no network connection.
  Nothing leaves the robot and no camera or microphone is touched.
- **Rights:** no third-party art, sound or font. The rocks are drawn as polygons in code, the
  text uses the system font, and every noise is generated by an oscillator at play time —
  no audio files ship in the ZIP.
- **Name:** it is *Meteroids*, not *Asteroids*; Atari's trademark is why, and the README says
  so. Nothing here uses Atari's code, art or name. Since 1.8.2 the manifest calls it *Meteroids*
  with no *Jibo* in front, so the menu and the Store card agree with his face.
- **Clean install and close:** the skill opens from the menu, closes with a touch on `LEAVE`
  (or a second swipe down), and its only stored file is the high score in
  `/opt/jibo/Knowledge/jibo-meteroids/`.
- **A name with no keyboard:** the board takes its initials from the robot's own loop, so a
  round can be filed by a player who never types. It reads the loop and writes nothing else;
  with nobody enrolled it asks for the letters exactly as it used to.

The *test it on a real robot* box is ticked, and it is 1.7.1 that earned it: installed through
BEacon and played on a physical Jibo (2026-12-28). Everything after that — 1.7.2, 1.7.3,
1.8.0, 1.8.1, 1.8.2, 1.8.3, 1.9.0 and 1.9.1 — runs in the 70-step harness that drives the framework's own event path,
plus the ZIP check and the screenshot preview, and has not been back on the robot. Say exactly that in a PR to this Store: the robot run is the part a
reviewer cares about, and overclaiming it would be worse than the gap.

## Shorthand

Public repo with `manifest.json`, `icon.png`, `banner.png` and a README → release tagged
`v1.9.1` with the kit ZIP attached → one-line PR to `JRG5x1/store` → wait for review. Later
versions: raise `version` in `manifest.json` (and `meteroids/package.json` and
`screens.VERSION`), rebuild the ZIP, publish a new release.
