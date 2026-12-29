'use strict';

// Plays four moments of the game through the real game.js and writes down what
// is on the face at each of them, for preview.py to draw.
//
//   node tools/preview.js            > /tmp/screens.json
//   python3 tools/preview.py /tmp/screens.json preview/screens.png

const path = require('path');

const SKILL = path.join(__dirname, '..', 'meteroids');
const game = require(path.join(SKILL, 'game.js'));
const field = require(path.join(SKILL, 'field.js'));
const screens = require(path.join(SKILL, 'screens.js'));
const board = require(path.join(SKILL, 'board.js'));

let now = 0;
const frames = [];

// The same decay field.step uses, so the bits land where they really land.
function advanceShards(list, dt) {
    const secs = dt / 1000;
    list.forEach((bit) => {
        bit.left -= dt;
        bit.x += bit.vx * secs;
        bit.y += bit.vy * secs;
    });
    return list.filter((bit) => bit.left > 0);
}

// The corner marks field.js puts on the chosen rock, written down the same way
// it decides to show them: a target that is still in the sky, in a live round.
function aimOf(g) {
    const chosen = g.ship.target;
    if (!chosen || g.status !== 'playing') return null;
    if (g.rocks.indexOf(chosen) < 0) return null;
    return { x: chosen.x, y: chosen.y, r: chosen.r, rot: chosen.rot };
}

function capture(g, shards, name, opts) {
    const o = opts || {};
    const hud = screens.hud(g, {
        paused: !!o.paused, scores: o.scores, entry: o.entry, pick: o.pick
    });
    frames.push({
        name: name,
        score: hud.score,
        title: hud.title,
        sub: hud.sub,
        hint: hud.hint,
        initials: hud.initials,
        leave: hud.leave,
        rows: [hud.b1, hud.b2, hud.b3],
        names: [hud.n1, hud.n2, hud.n3, hud.n4],
        pick: !!hud.pick,
        status: g.status,
        paused: !!o.paused,
        ship: { x: g.ship.x, y: g.ship.y, angle: g.ship.angle },
        aim: aimOf(g),
        lives: g.lives,
        rocks: g.rocks.map((r) => ({ x: r.x, y: r.y, r: r.r, rot: r.rot, size: r.size, shape: r.shape })),
        shots: g.shots.map((s) => ({ x: s.x, y: s.y })),
        shards: shards.map((b) => ({ x: b.x, y: b.y, alpha: Math.min(1, b.left / (field.SHARD_MS * 0.5)) }))
    });
}

function run(g, dt, shards) {
    now += dt;
    game.step(g, dt, now);
    game.take(g).forEach((event) => {
        if (event.type === 'boom') {
            field.spray(event.x, event.y, event.r).forEach((bit) => {
                shards.push({ x: bit.x, y: bit.y, vx: bit.vx, vy: bit.vy, left: field.SHARD_MS });
            });
        }
    });
    return advanceShards(shards, dt);
}

// 1. The title screen.
const g = game.create({ seed: 168 });
let shards = [];
capture(g, shards, 'title', { scores: [] });

// 2. The first rocks: one touch put the gun on a rock and marked it, the next
//    touch sent a shot off along the barrel, still swinging.
game.startGame(g, now);
for (let i = 0; i < 280; i++) shards = run(g, 16, shards);
const goal = g.rocks[0];
game.tap(g, now += 100, goal.x);
for (let i = 0; i < 4; i++) shards = run(g, 16, shards);
game.tap(g, now += 140, goal.x);
for (let i = 0; i < 6; i++) shards = run(g, 16, shards);
capture(g, shards, 'first rocks');

// 3. A rock breaking close in, the debris on its way down. The gun is already
//    on it by the time this frame opens, so the first touch here is a shot.
const close = { id: 77, size: 3, r: game.SIZES[3].r, x: game.SHIP_X + 90, y: 300, vx: 0, vy: 0, rot: 0.4, spin: 0, shape: 1 };
g.rocks = [close];
g.shots = [];
g.ship.target = null;
// One touch puts the gun on it, the barrel comes round, the next touch shoots.
game.tap(g, now += 200, close.x);
for (let i = 0; i < 24; i++) shards = run(g, 16, shards);
game.tap(g, now += 60, close.x);
const before = g.score;
for (let i = 0; i < 40 && g.score === before; i++) shards = run(g, 16, shards);
for (let i = 0; i < 24; i++) shards = run(g, 16, shards);
capture(g, shards, 'a break');

// 4. The pause a stray swipe gets.
capture(g, shards, 'paused', { paused: true });

// 5. The last life gone, and the score that made the board waiting for a name.
g.score = 1450;
g.lives = 1;
g.invulnUntil = 0;
g.ship.target = null;
g.rocks = [{ id: 78, size: 1, r: game.SIZES[1].r, x: game.SHIP_X, y: game.SHIP_Y, vx: 0, vy: 0, rot: 0, spin: 0, shape: 2 }];
for (let i = 0; i < 6; i++) shards = run(g, 16, shards);
const kept = { scores: [{ initials: 'BOB', score: 3110 }], last: 'JCH' };
capture(g, shards, 'initials', { scores: kept.scores, entry: board.open(kept, now) });

// 5b. The question the loop answers: up to three people, owner first, and the
// way back to the letters as the last row. Nothing on the board yet.
capture(g, shards, 'who played', {
    pick: { names: [
        { initials: 'CH', name: 'CHRISTOPHER HAMILTON' },
        { initials: 'DR', name: 'DANA REYES' }
    ] }
});

// 6. The board it went on, with the name against it.
capture(g, shards, 'game over', {
    scores: [{ initials: 'ACE', score: 5470 }, { initials: 'JCH', score: 1450 }, { initials: 'BOB', score: 3110 }]
});

process.stdout.write(JSON.stringify({
    width: game.WIDTH,
    height: game.HEIGHT,
    shipY: game.SHIP_Y,
    shapes: field.SHAPES,
    shapeCount: field.SHAPE_COUNT,
    pauseDim: field.PAUSE_DIM,
    frames: frames
}));
