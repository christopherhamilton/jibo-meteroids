'use strict';

// The whole game as numbers: the rocks, the shots, the ship, the score. No
// PIXI and no clock of its own - every function is handed the time and the
// step, so the harness can play a whole game in a millisecond and the same
// numbers drive the face and the preview.
//
// Jibo is on the bottom of the screen and cannot be steered, so this is the
// turret half of Meteroids: rocks come down at him, and the gun goes to the rock
// the finger picked - not to the nearest one, because the nearest rock is often
// the one dropping harmlessly past him while another is on the line to his head.
// The barrel swings onto the chosen rock, a touch fires along the barrel where it
// is at that instant, and a hit splits the rock into two pieces that fly off.

var WIDTH = 1280;
var HEIGHT = 720;

var SHIP_X = WIDTH / 2;
var SHIP_Y = 592;
var SHIP_R = 18;

var LIVES = 3;
var WAVE_FIRST = 3;
var WAVE_MAX = 9;

// The ramp. Each wave is a little faster than the last and the safe blink after a
// hit gets shorter, so nine rocks a wave are a chore in wave four and a problem in
// wave nine. Every one of them has a floor, because a player who cannot win is not
// being challenged, just beaten.
var SPEED_STEP = 0.10;
// How far apart the rocks inside a wave leave. It went from 420 to 480 when the
// gun started waiting for the finger: a rock now costs two touches instead of
// one, and a slightly thinner stream is the only knob left that does not undo the
// rule. It is a cushion, not a cure - the playtest gives the bots the same
// medians at 420 and 480, and at 700 and 900 the curve is no better - so do not
// expect a number here to make the two-touch game as easy as the one-touch game.
// Taps per rock is the difficulty now, and that is the design, not a constant.
var SPAWN_MS = 480;
var SPEED_CAP = 2.4;

// No rest between waves. A wave is still the thing that speeds the rocks up and
// mixes in the smaller ones, but it is never announced and never a breather: the
// next batch leaves one breath after the sky clears. Under half a second, because
// a sky with nothing in it is not a game - it is a wait.
var WAVE_GAP = 260;
var INVULN_MS = 1800;
var INVULN_MIN = 700;
var INVULN_STEP = 90;

// How a rock arrives. Nothing here enters on the line that would take it straight
// to him: it comes in off to one side of that line and curls onto it, so the sky
// is full of arcs instead of spokes. Rocks come in from the top mostly, and from
// the sides once he is warmed up, which is the swoop across the face.
var CURL_MIN = 0.55;          // radians off the line, at least
var CURL_MAX = 1.25;
var CURL_LIFE = 1.05;         // seconds of curl, before it is committed
var SIDE_CHANCE = 0.25;       // share of rocks entering from a side edge
var MEDIUM_CHANCE = 0.18;     // share of rocks that arrive already broken in two
var SMALL_CHANCE = 0.10;      // share of rocks that arrive as a pebble
var SMALL_WAVE = 4;           // the first wave a pebble may enter on
var GAP_JITTER = 0.25;        // the breath between batches is 1x-1.25x, not a metronome

// Not every rock falls at the same rate. Wave one runs at one speed, so the start
// still reads slow; each wave after that pulls the slow ones slower and the fast
// ones faster, until the sky is a mix of drifters and streaks. A rock that hangs
// over him is a different problem from one that snaps down, and the difference is
// the point: a wave with one rhythm is a wave you can tap without looking.
var MIX_MIN = 0.05;           // spread either side at wave one
var MIX_STEP = 0.09;          // how much wider the spread gets each wave
var MIX_CAP = 0.55;           // the widest it runs: 0.45x to 1.55x the wave

// The end of a round, and how fast the gun swings.
var OVER_GAP = 900;

// 12 rad/s, which is a quarter of a second to swing right across the face and
// 0.16 s through a right angle. It was 4.5 until 1.9.0: at that rate a swing the
// width of the face took 0.7 s, and on the robot the owner's verdict was that the
// gun was "a little sluggish to turn round" - long enough that the touch you meant
// to be an aim and the touch you meant to be a shot both landed on a barrel still
// on its way. Do not make it instant: the miss is the game (a shot leaves along the
// barrel, not at the rock), and `tools/simulate.js` fails if the swing drops under
// 80 ms or climbs back over 320 ms.
var TURN_RATE = 12;

// The face cannot hand a skill a finger's coordinates, only which of several
// touch plates it landed on, so the face is cut into columns and a column is the
// whole of the choice. COLUMNS is 16 across 1280 px: 80 px a column, wide enough
// that a thumb lands in the one it aimed at, narrow enough to tell two rocks
// apart. TAP_REACH is how far from the finger a rock still counts as picked,
// a column and a half either side, so a touch on a rock's edge still takes it.
var COLUMNS = 16;
var TAP_REACH = 110;
var AIM_TOL = 0.035;          // radians: "the barrel is on it" for the trigger
var TAP_SKY_Y = 240;          // the height an empty touch is read as aiming at

var COOLDOWN_MS = 100;
var SHOT_SPEED = 1020;
var SHOT_LIFE = 1100;
var SHOT_R = 8;
var SHOT_MAX = 5;

// Three sizes, the way the arcade machine had them: a big rock takes one hit to
// become two mediums, a medium one hit to become two smalls, a small is gone.
// A hit is worth more the smaller the thing you hit. The radius is a base, not a
// promise: every rock draws its own 0.88x-1.12x on top of it, so a wave of big
// ones is not a row of identical boulders. The hit test follows the drawing,
// because both read rock.r.
var SIZES = {
    3: { r: 56, score: 20, speed: 104, spread: 30 },
    2: { r: 31, score: 50, speed: 122, spread: 40 },
    1: { r: 16, score: 100, speed: 158, spread: 46 }
};
var GROW_MIN = 0.88;
var GROW_MAX = 1.12;

// Outlines per size. field.js builds exactly this many and would draw nothing
// for an index past the end, so the two numbers have to be the same one.
var SHAPE_COUNT = 6;

// Park-Miller. Small enough that the multiply stays inside 2^53 on Node 6.
function rng(g) {
    g.seed = (g.seed * 16807) % 2147483647;
    return g.seed / 2147483647;
}

function create(options) {
    var opts = options || {};
    return {
        status: 'ready',
        seed: opts.seed || 20261227,
        seed0: opts.seed || 20261227,
        ship: { x: SHIP_X, y: SHIP_Y, angle: -Math.PI / 2, aim: -Math.PI / 2, target: null },
        rocks: [],
        queue: [],
        shots: [],
        score: 0,
        best: opts.best || 0,
        wave: 0,
        speed: 1,
        lives: LIVES,
        nextAt: 0,
        overAt: 0,
        waveAt: 0,
        lastShotAt: -99999,
        invulnUntil: 0,
        newBest: false,
        events: [],
        nextId: 1
    };
}

function startGame(g, now) {
    g.status = 'playing';
    g.score = 0;
    g.wave = 0;
    g.speed = 1;
    g.lives = LIVES;
    g.newBest = false;
    g.nextAt = 0;
    g.overAt = 0;
    // A different sky every game, the same sky every run of the harness.
    g.seed0 = (g.seed0 * 16807) % 2147483647;
    g.seed = g.seed0;
    g.rocks = [];
    g.queue = [];
    g.shots = [];
    g.events = [];
    g.lastShotAt = -99999;
    g.invulnUntil = now + 900;
    g.ship.angle = -Math.PI / 2;
    g.ship.aim = -Math.PI / 2;
    g.ship.target = null;
    g.waveAt = now;
    wave(g, now);
}

// How fast this particular rock falls, as a share of the wave's own speed. One
// draw per rock, so two rocks in the same wave can arrive at different rates.
function pace(g) {
    var mix = Math.min(MIX_CAP, MIX_MIN + (g.wave - 1) * MIX_STEP);
    return 1 + (rng(g) * 2 - 1) * mix;
}

// Where a rock appears. Anywhere along the top edge, and once he is warmed up a
// quarter of them from a side, so the direction of the next one is never known.
function entry(g, wave) {
    var side = 0;
    if (wave >= 2 && rng(g) < SIDE_CHANCE) side = rng(g) < 0.5 ? -1 : 1;
    if (side) return { x: side < 0 ? -60 : WIDTH + 60, y: 50 + rng(g) * 240 };
    return { x: 60 + rng(g) * (WIDTH - 120), y: -30 - rng(g) * 140 };
}

// How big the rock entering now is. Wave one and two are all big, so the opening
// is one thing to learn; from wave three some arrive as mediums and from wave
// four a few as smalls, which is the sky the cabinet drew - boulders, chunks and
// pebbles falling together, at different rates and in different outlines.
function sizeFor(g) {
    if (g.wave >= 3 && rng(g) < MEDIUM_CHANCE) return 2;
    if (g.wave >= SMALL_WAVE && rng(g) < SMALL_CHANCE) return 1;
    return 3;
}

// A wave is a stream, not a wall, and not a row. One rock leaves the moment the
// sky is clear, the rest follow at uneven intervals, the count drifts by one
// either way, and some of them are already broken in two. The only thing that is
// regular is that each wave is faster than the last.
function wave(g, now) {
    g.wave += 1;
    g.speed = 1 + Math.min(SPEED_CAP - 1, (g.wave - 1) * SPEED_STEP);
    var count = Math.min(WAVE_FIRST + (g.wave - 1), WAVE_MAX);
    if (g.wave >= 3) {
        count = Math.max(2, count + (rng(g) < 0.5 ? -1 : 1));
        count = Math.min(WAVE_MAX, count);
    }
    g.queue = [];
    var lead = 0;
    for (var i = 0; i < count; i++) {
        var size = sizeFor(g);
        var spot = entry(g, g.wave);
        if (i === 0) spawnRock(g, size, spot.x, spot.y);
        else g.queue.push({ at: now + lead, size: size, x: spot.x, y: spot.y });
        lead += SPAWN_MS * (0.55 + rng(g) * 1.0);
    }
    g.waveAt = now;
    g.events.push({ type: 'wave', n: g.wave });
}

// A rock enters off to one side of the line to him and curls onto it. The curl is
// spent in about a second, so the arc is visible but the rock commits and arrives:
// homing that never expires leaves a rock orbiting him forever, and a straight
// drop at a random angle is not a swoop. If the chosen swing would throw it back
// off the top of the screen, the other swing does the same job.
function spawnRock(g, size, x, y) {
    var spec = SIZES[size];
    var speed = spec.speed * g.speed * pace(g);
    var line = Math.atan2(g.ship.y - y, g.ship.x - x);
    var swing = CURL_MIN + rng(g) * (CURL_MAX - CURL_MIN);
    if (rng(g) < 0.5) swing = -swing;
    var heading = line + swing;
    if (Math.sin(heading) < 0.22) {
        swing = -swing;
        heading = line + swing;
        if (Math.sin(heading) < 0.22) { swing = 0; heading = line; }
    }
    var life = CURL_LIFE * (0.75 + rng(g) * 0.6);
    var grow = GROW_MIN + rng(g) * (GROW_MAX - GROW_MIN);
    g.rocks.push({
        id: g.nextId++,
        size: size,
        r: spec.r * grow,
        x: x,
        y: y,
        vx: Math.cos(heading) * speed,
        vy: Math.sin(heading) * speed,
        curl: swing ? -swing / life : 0,
        curlLeft: life,
        rot: rng(g) * 6.283185307,
        spin: (rng(g) - 0.5) * 0.9,
        shape: Math.floor(rng(g) * SHAPE_COUNT)
    });
}

// Two pieces where one was, thrown outward from the break. The downward bias is
// deliberate: debris that only ever flew up would never be the thing you died to.
function split(g, rock) {
    var size = rock.size - 1;
    var spec = SIZES[size];
    // The two halves leave in opposite directions, not on two random ones: with
    // random angles they drift off together at the same speed and the pair reads
    // as one lumpy rock instead of a rock that came apart.
    var away = rng(g) * 6.283185307;
    var offset = spec.r * 0.62;
    for (var i = 0; i < 2; i++) {
        var side = i ? 1 : -1;
        var angle = away + (i ? Math.PI : 0) + (rng(g) - 0.5) * 0.5;
        // The pieces keep the wave's pace, a shade quicker than a fresh rock of
        // their size: a slow rock breaking into slow pieces is the mix carrying on.
        var speed = spec.speed * g.speed * pace(g) * 1.18;
        var down = spec.speed * g.speed * 0.8;
        var vy = Math.sin(angle) * speed * 0.55 + down;
        // Every piece falls, and the bias is what makes that true rather than
        // likely. A fast piece thrown straight up used to out-climb the bias,
        // float off the top of the screen and never come back - and the wave only
        // clears when the sky is empty, so one of those stalls the game forever.
        if (vy < down * 0.45) vy = down * 0.45;
        g.rocks.push({
            id: g.nextId++,
            size: size,
            r: spec.r * (GROW_MIN + rng(g) * (GROW_MAX - GROW_MIN)),
            x: rock.x + Math.cos(angle) * offset,
            y: rock.y + Math.sin(angle) * offset,
            vx: Math.cos(angle) * speed,
            vy: vy,
            curl: 0,
            curlLeft: 0,
            rot: rng(g) * 6.283185307,
            spin: side * (0.5 + rng(g) * 1.2),
            shape: Math.floor(rng(g) * SHAPE_COUNT)
        });
    }
}

function near(rock, x, y, extra) {
    var dx = rock.x - x;
    var dy = rock.y - y;
    var reach = rock.r + extra;
    if (dx > reach || dx < -reach || dy > reach || dy < -reach) return false;
    return dx * dx + dy * dy <= reach * reach;
}

// The nearest rock on the screen. Straight up when the sky is empty, which is
// also what the ship does while a wave is being spawned.
function threat(g) {
    var best = null;
    var bestAt = 0;
    for (var i = 0; i < g.rocks.length; i++) {
        var rock = g.rocks[i];
        var dx = rock.x - g.ship.x;
        var dy = rock.y - g.ship.y;
        var at = dx * dx + dy * dy;
        if (!best || at < bestAt) { best = rock; bestAt = at; }
    }
    return best;
}

// A finger landed in one of the columns across the face, and this is what that
// means: the rock it picked is the one nearest the finger, within reach, and the
// gun starts swinging onto it. Nearest the finger, not nearest to him - the rock
// about to reach him may be further away than one drifting off to the side, and
// the player is the only one who can see which is which.
function choose(g, x) {
    var best = null;
    var bestAt = 0;
    for (var i = 0; i < g.rocks.length; i++) {
        var off = Math.abs(g.rocks[i].x - x);
        if (off > TAP_REACH) continue;
        if (!best || off < bestAt) { best = g.rocks[i]; bestAt = off; }
    }
    // A touch a little off the rock the gun is already on is a trigger pull, not a
    // new direction. Fingers drift, especially when a rock is being shot at
    // quickly, and losing the aim to a sloppy second touch would be the game
    // mishearing the player rather than the player missing.
    if (!best && g.ship.target && g.rocks.indexOf(g.ship.target) >= 0 &&
        Math.abs(g.ship.target.x - x) <= TAP_REACH) {
        best = g.ship.target;
    }
    var aim = best
        ? Math.atan2(best.y - g.ship.y, best.x - g.ship.x)
        : Math.atan2(TAP_SKY_Y - g.ship.y, x - g.ship.x);
    // True when the touch moved the gun: the same rock, or the same empty column,
    // is not a new direction, and a touch that is not a new direction shoots.
    var moved = g.ship.target !== best || Math.abs(aim - g.ship.aim) > AIM_TOL;
    g.ship.target = best;
    g.ship.aim = aim;
    return moved;
}

// The barrel follows the rock the finger chose, and only that one. When it breaks
// the gun holds the line it was on and waits to be told again: nothing swings to
// a rock nobody picked, which is the whole of the aiming now.
function track(g) {
    var target = g.ship.target;
    if (!target) return null;
    if (g.rocks.indexOf(target) < 0) { g.ship.target = null; return null; }
    g.ship.aim = Math.atan2(target.y - g.ship.y, target.x - g.ship.x);
    return target;
}

// 'shot' when a shot went out, '' when the trigger was still cool.
function fire(g, now) {
    if (g.status !== 'playing') return '';
    if (now - g.lastShotAt < COOLDOWN_MS) return '';
    if (g.shots.length >= SHOT_MAX) return '';

    // Along the barrel, not at the rock. The barrel is still swinging when a
    // touch lands early, and a shot that leaves off the line is a shot that
    // misses - which is the whole of the aiming in this game now.
    var angle = g.ship.angle;
    var reach = SHIP_R + 14;
    g.shots.push({
        id: g.nextId++,
        x: g.ship.x + Math.cos(angle) * reach,
        y: g.ship.y + Math.sin(angle) * reach,
        vx: Math.cos(angle) * SHOT_SPEED,
        vy: Math.sin(angle) * SHOT_SPEED,
        until: now + SHOT_LIFE
    });
    g.lastShotAt = now;
    g.events.push({ type: 'shot' });
    return 'shot';
}

function hitRock(g, rock) {
    g.score += SIZES[rock.size].score;
    if (g.score > g.best) { g.best = g.score; g.newBest = true; }
    g.events.push({ type: 'boom', x: rock.x, y: rock.y, r: rock.r });
    if (rock.size > 1) split(g, rock);
}

function hurt(g, now) {
    g.lives -= 1;
    g.invulnUntil = now + Math.max(INVULN_MIN, INVULN_MS - (g.wave - 1) * INVULN_STEP);
    g.events.push({ type: 'hurt', lives: g.lives, x: g.ship.x, y: g.ship.y });
    if (g.lives <= 0) {
        g.lives = 0;
        g.status = 'over';
        g.overAt = now;
        g.events.push({ type: 'over', score: g.score, best: g.best, newBest: g.newBest });
    }
}

// 'start' when a touch began a game, 'shot' when it fired, 'aim' when it turned
// the gun and the gun was still coming round, '' when it did nothing (still
// inside the cool-down, or the screen was still saying sorry).
//
// `x` is where the finger landed - the middle of the column it hit. Two jobs,
// two touches: the touch that gives the gun a new direction only points it, and
// every touch after that is the trigger. So the first touch on a rock swings the
// gun and fires nothing; the next touch fires, even if the barrel is still on its
// way round - and a shot from a barrel that has not arrived is a miss, which is
// the player's own doing, not the game's.
function tap(g, now, x) {
    if (g.status === 'playing') {
        if (typeof x === 'number' && choose(g, x)) return 'aim';
        return fire(g, now);
    }
    if (g.status === 'over' && now - g.overAt < OVER_GAP) return '';
    startGame(g, now);
    if (typeof x === 'number') choose(g, x);
    return 'start';
}

function turn(g, secs) {
    var delta = g.ship.aim - g.ship.angle;
    while (delta > Math.PI) delta -= 6.283185307;
    while (delta < -Math.PI) delta += 6.283185307;
    var most = TURN_RATE * secs;
    if (delta > most) delta = most;
    if (delta < -most) delta = -most;
    g.ship.angle += delta;
}

function step(g, dt, now) {
    if (g.status !== 'playing') return;
    var secs = Math.max(0, Math.min(dt, 60)) / 1000;
    track(g);
    turn(g, secs);

    var i;
    while (g.queue.length && now >= g.queue[0].at) {
        var next = g.queue.shift();
        spawnRock(g, next.size, next.x, next.y);
    }

    for (i = g.rocks.length - 1; i >= 0; i--) {
        var rock = g.rocks[i];
        if (rock.curlLeft > 0) {
            // The whole swoop: the heading turns a little each frame and the curl
            // runs out, which leaves the rock on the line it was always meant to
            // take. Rotating the velocity keeps the speed, so the arc is shape,
            // not a speed-up.
            var turned = rock.curl * (secs < rock.curlLeft ? secs : rock.curlLeft);
            rock.curlLeft -= secs;
            var spinCos = Math.cos(turned);
            var spinSin = Math.sin(turned);
            var wasX = rock.vx;
            rock.vx = wasX * spinCos - rock.vy * spinSin;
            rock.vy = wasX * spinSin + rock.vy * spinCos;
        }
        rock.x += rock.vx * secs;
        rock.y += rock.vy * secs;
        rock.rot += rock.spin * secs;
        if (rock.x < -rock.r) rock.x = WIDTH + rock.r;
        else if (rock.x > WIDTH + rock.r) rock.x = -rock.r;
        if (rock.y > HEIGHT + rock.r + 80) { g.rocks.splice(i, 1); continue; }
        if (now >= g.invulnUntil && near(rock, g.ship.x, g.ship.y, SHIP_R)) {
            g.rocks.splice(i, 1);
            hurt(g, now);
            if (g.status !== 'playing') return;
        }
    }

    for (i = g.shots.length - 1; i >= 0; i--) {
        var shot = g.shots[i];
        shot.x += shot.vx * secs;
        shot.y += shot.vy * secs;
        if (now >= shot.until || shot.y < -40 || shot.y > HEIGHT + 40 ||
            shot.x < -40 || shot.x > WIDTH + 40) {
            g.shots.splice(i, 1);
            continue;
        }
        for (var j = g.rocks.length - 1; j >= 0; j--) {
            if (near(g.rocks[j], shot.x, shot.y, SHOT_R)) {
                var taken = g.rocks[j];
                g.rocks.splice(j, 1);
                g.shots.splice(i, 1);
                hitRock(g, taken);
                break;
            }
        }
    }

    if (!g.rocks.length && !g.queue.length) {
        if (!g.nextAt) {
            g.nextAt = now + WAVE_GAP * (1 + rng(g) * GAP_JITTER);
        } else if (now >= g.nextAt) {
            g.nextAt = 0;
            wave(g, now);
        }
    }
}

function take(g) {
    var list = g.events;
    g.events = [];
    return list;
}

module.exports = {
    WIDTH: WIDTH,
    HEIGHT: HEIGHT,
    SHIP_X: SHIP_X,
    SHIP_Y: SHIP_Y,
    SHIP_R: SHIP_R,
    LIVES: LIVES,
    SIZES: SIZES,
    SHAPE_COUNT: SHAPE_COUNT,
    WAVE_MAX: WAVE_MAX,
    COOLDOWN_MS: COOLDOWN_MS,
    WAVE_GAP: WAVE_GAP,
    OVER_GAP: OVER_GAP,
    COLUMNS: COLUMNS,
    TAP_REACH: TAP_REACH,
    AIM_TOL: AIM_TOL,
    create: create,
    startGame: startGame,
    tap: tap,
    fire: fire,
    choose: choose,
    step: step,
    take: take,
    threat: threat
};
