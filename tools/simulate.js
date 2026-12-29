'use strict';

// Plays Jibo Meteroids on Node against SDK doubles, so a bad component id, a
// shot that never lands or a rock that never splits fails here instead of on
// the robot.
//
//   node tools/simulate.js
//
// Two halves: the game's own numbers first (no PIXI, no clock, a whole game in
// a millisecond), then the skill on a fake stage - the title, the touch strip,
// the drawing, the loop and the high score.

const Module = require('module');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const SKILL = path.join(ROOT, 'meteroids');
const STORE = '/opt/jibo/Knowledge/jibo-meteroids';

const game = require(path.join(SKILL, 'game.js'));
const board = require(path.join(SKILL, 'board.js'));
const screens = require(path.join(SKILL, 'screens.js'));

const failures = [];
let passed = 0;

function check(name, fn) {
    try {
        fn();
        passed++;
        console.log('ok   ' + name);
    } catch (error) {
        failures.push(name + ': ' + error.message);
        console.log('FAIL ' + name + ' -- ' + error.message);
    }
}

function want(condition, message) {
    if (!condition) throw new Error(message);
}

// ---- the game's own numbers ----------------------------------------------

// A wave is a stream: one rock leaves at once and the rest follow about a third of
// a second apart, so anything that wants the whole wave on screen lets the clock run.
function clean(seed) {
    const g = game.create({ seed: seed || 7 });
    game.startGame(g, 0);
    for (let now = 16; now <= 2000; now += 16) game.step(g, 16, now);
    g.events = [];
    return g;
}

// The barrel has to come round on its own now - a touch fires where it is
// pointing - so a step that wants a hit has to give it the frames to get there.
function train(g, now, frames) {
    g.queue = [];
    for (let i = 0; i < frames; i++) game.step(g, 16, (now += 16));
    return now;
}

// A player's touch, for the steps that want a hit: the finger lands on the rock
// they mean, and the column it lands in is what the game is told about. These
// steps stand in for someone who can see the face.
function tapNear(g, now, target) {
    return game.tap(g, now, target.x);
}

// A rock takes two touches: the first points the gun at it, the second shoots it
// once the barrel has come round. This is that rhythm, for the steps that want a
// hit rather than a measurement of the swing.
function shoot(g, now, target) {
    var what = tapNear(g, now, target);
    if (what === 'shot') return now;
    now = train(g, now, 60);
    tapNear(g, now, target);
    return now;
}

// The rock a player would go for without thinking: the one nearest the ship, so
// the numbers stay comparable with the older builds.
function nearestRock(g) {
    var best = null;
    var bestAt = 0;
    for (var i = 0; i < g.rocks.length; i++) {
        var dx = g.rocks[i].x - g.ship.x;
        var dy = g.rocks[i].y - g.ship.y;
        var at = dx * dx + dy * dy;
        if (!best || at < bestAt) { best = g.rocks[i]; bestAt = at; }
    }
    return best;
}

function rock(size, x, y, vx, vy) {
    return {
        id: 900 + size, size: size, r: game.SIZES[size].r,
        x: x, y: y, vx: vx || 0, vy: vy || 0, rot: 0, spin: 0, shape: 0
    };
}

check('a touch starts a game', () => {
    const g = game.create({ seed: 7 });
    want(g.status === 'ready', 'a new game does not begin at ready');
    want(g.rocks.length === 0, 'the title screen already has rocks on it');
    const what = game.tap(g, 1000);
    want(what === 'start', 'the first touch answered "' + what + '" instead of start');
    want(g.status === 'playing', 'the first touch did not start the game');
    want(g.wave === 1, 'the first wave is ' + g.wave);
    want(g.rocks.length === 1, 'wave one opened with ' + g.rocks.length + ' rocks at once, not 1');
    // The wave is a stream, so wait for the stream to empty rather than for a
    // fixed second: the spacing between rocks is a knob, the count is not.
    for (let now = 1016; now <= 6000 && g.queue.length; now += 16) game.step(g, 16, now);
    want(g.rocks.length === 3, 'wave one came to ' + g.rocks.length + ' rocks, not 3');
    want(g.lives === 3, 'he starts with ' + g.lives + ' lives');
    want(g.score === 0, 'the score starts at ' + g.score);
    want(g.events.some((e) => e.type === 'wave'), 'nothing announced the wave');
});

function headingOff(rock) {
    const toShip = Math.atan2(game.SHIP_Y - rock.y, game.SHIP_X - rock.x);
    const heading = Math.atan2(rock.vy, rock.vx);
    return Math.abs(Math.atan2(Math.sin(toShip - heading), Math.cos(toShip - heading)));
}

check('every rock swoops in and ends up aimed at him', () => {
    const g = clean(11);
    g.rocks.forEach((r) => {
        want(r.vy > 0, 'a rock is not falling: vy ' + r.vy.toFixed(1));
        const speed = Math.sqrt(r.vx * r.vx + r.vy * r.vy);
        if (r.curlLeft > 0) {
            want(Math.abs(r.curl) > 0.1, 'a rock is curling at ' + r.curl.toFixed(2) + ' rad/s');
            return;
        }
        const off = headingOff(r);
        want(off < 0.6, 'a spent rock is ' + Math.round(off * 57) + ' degrees off the ship');
        const now = Math.sqrt(r.vx * r.vx + r.vy * r.vy);
        want(Math.abs(now - speed) < 0.001, 'the curl changed a rock\'s speed');
    });

    // The arc has to be a real one: the heading a rock enters on is well off the
    // line to him, and the curl brings it onto that line without changing speed.
    const one = game.create({ seed: 5 });
    game.startGame(one, 0);
    const fresh = one.rocks[0];
    const entryOff = headingOff(fresh);
    const entrySpeed = Math.sqrt(fresh.vx * fresh.vx + fresh.vy * fresh.vy);
    want(entryOff > 0.4, 'a rock enters only ' + Math.round(entryOff * 57) + ' degrees off the line, so there is no swoop');
    for (let n = 16; n < 3000; n += 16) game.step(one, 16, n);
    want(fresh.curlLeft <= 0, 'the curl never expires');
    want(headingOff(fresh) < 0.4, 'after the swoop the rock is ' + Math.round(headingOff(fresh) * 57) + ' degrees off him');
    const settled = Math.sqrt(fresh.vx * fresh.vx + fresh.vy * fresh.vy);
    want(Math.abs(settled - entrySpeed) < entrySpeed * 0.001, 'the swoop sped a rock up: ' + entrySpeed.toFixed(1) + ' -> ' + settled.toFixed(1));
});

check('the sky is random, not a row', () => {
    const g = clean(21);
    let now = 4000;
    const xs = [];
    const ys = [];
    const sizes = [];
    const arrivals = [];
    for (let w = 1; w <= 14; w++) {
        const first = g.rocks[0];
        xs.push(first.x); ys.push(first.y); sizes.push(first.size); arrivals.push(now);
        g.queue.forEach((q) => {
            xs.push(q.x); ys.push(q.y); sizes.push(q.size); arrivals.push(q.at);
        });
        g.rocks = [];
        g.queue = [];
        while (g.wave <= w && now < 60000) { now += 16; game.step(g, 16, now); }
    }

    const sides = xs.filter((x) => x < 0 || x > game.WIDTH).length;
    want(sides >= 2, sides + ' rocks came in from a side edge in fourteen waves');
    const spread = Math.max(...xs) - Math.min(...xs);
    want(spread > 600, 'every rock enters within ' + Math.round(spread) + ' px of the last');

    arrivals.sort((a, b) => a - b);
    const steps = arrivals.slice(1).map((t, i) => t - arrivals[i]).filter((d) => d > 1);
    const fast = Math.min(...steps);
    const slow = Math.max(...steps);
    want(slow > fast * 1.4, 'every rock arrives ' + Math.round(fast) + ' ms after the last: a metronome');

    want(new Set(sizes).size > 1, 'every rock in fourteen waves arrived the same size');
});

check('the rocks are not all one shape', () => {
    const field = require(path.join(SKILL, 'field.js'));
    want(field.SHAPE_COUNT === game.SHAPE_COUNT,
        'field draws ' + field.SHAPE_COUNT + ' outlines, the game picks from ' + game.SHAPE_COUNT);
    want(game.SHAPE_COUNT >= 5, 'only ' + game.SHAPE_COUNT + ' outlines per size: three silhouettes again');
    [3, 2, 1].forEach((size) => {
        const outlines = field.SHAPES[size] || [];
        want(outlines.length === game.SHAPE_COUNT, 'size ' + size + ' has ' + outlines.length + ' outlines');
        outlines.forEach((o, i) => {
            want(o.length >= 6, 'outline ' + i + ' of size ' + size + ' has ' + o.length + ' corners');
        });
        const corners = new Set(outlines.map((o) => o.length));
        want(corners.size >= 3, 'every size ' + size + ' outline has ' + Array.from(corners).join('/') +
            ' corners: one silhouette at six radii');
        // Two outlines of one size must differ in shape, not just be the same one rotated.
        const a = outlines[0].map((p) => Math.sqrt(p.x * p.x + p.y * p.y));
        const b = outlines[1].map((p) => Math.sqrt(p.x * p.x + p.y * p.y));
        const differs = a.length !== b.length || a.some((v, i) => Math.abs(v - b[i]) > 0.05);
        want(differs, 'outlines 0 and 1 of size ' + size + ' are the same rock');
    });

    // And the game only ever asks for an outline that exists.
    const g = clean(9);
    g.invulnUntil = 1e12;
    const wanted = new Set();
    let now = 4000;
    for (let n = 0; n < 60 * 200 && g.wave < 10; n++) {
        now += 16;
        game.step(g, 16, now);
        g.rocks.forEach((r) => wanted.add(r.shape));
    }
    const over = Array.from(wanted).filter((i) => i >= game.SHAPE_COUNT || i < 0);
    want(!over.length, 'the game asked for shape ' + over.join(', ') + ' of ' + game.SHAPE_COUNT);
    want(wanted.size > 3, wanted.size + ' shape indices in ten waves: a sky of lookalikes');
});

check('a wave holds more than one size of rock', () => {
    const g = clean(41);
    g.invulnUntil = 1e12;
    let now = 4000;
    const fresh = [];
    g.rocks.forEach((r) => { r.seen = true; fresh.push({ wave: 1, size: r.size, r: r.r }); });
    for (let n = 0; n < 60 * 240 && g.wave < 12; n++) {
        now += 16;
        game.step(g, 16, now);
        g.rocks.forEach((r) => {
            if (r.seen || !(r.curlLeft > 0)) return;   // entries only, never break debris
            r.seen = true;
            fresh.push({ wave: g.wave, size: r.size, r: r.r });
        });
    }

    const one = fresh.filter((f) => f.wave === 1);
    want(one.length >= 3, 'wave one only showed ' + one.length + ' rocks');
    want(one.every((f) => f.size === 3), 'wave one already mixes sizes: ' +
        one.map((f) => f.size).join(', '));

    const early = fresh.filter((f) => f.wave <= 6);
    const kinds = new Set(early.map((f) => f.size));
    want(kinds.size > 1, 'six waves of ' + early.length + ' entries arrived all size ' + Array.from(kinds).join('/'));
    want(fresh.some((f) => f.size < 3), 'no medium or pebble ever entered on its own');

    [3, 2, 1].forEach((size) => {
        const radii = fresh.filter((f) => f.size === size).map((f) => f.r);
        if (radii.length < 3) return;
        const spread = Math.max.apply(null, radii) / Math.min.apply(null, radii);
        want(spread > 1.14, 'every size ' + size + ' rock is ' + Math.round(spread * 100) / 100 +
            'x the last: identical boulders');
    });
});

check('the rocks do not all fall at one rate', () => {
    const g = clean(33);
    let now = 4000;
    g.invulnUntil = 1e12;              // measure the sky, do not play it
    const shares = [];
    const share = (r) => Math.sqrt(r.vx * r.vx + r.vy * r.vy) / (game.SIZES[r.size].speed * g.speed);
    // clean() has already let wave one arrive, so those rocks are the first sample.
    g.rocks.forEach((r) => { r.seen = true; shares.push({ wave: 1, share: share(r) }); });
    let last = 1;
    for (let n = 0; n < 60 * 240 && last < 14; n++) {
        now += 16;
        game.step(g, 16, now);
        if (g.wave !== last) last = g.wave;
        g.rocks.forEach((r) => {
            if (r.seen || !(r.curlLeft > 0)) return;   // only the fresh ones, not debris
            r.seen = true;
            shares.push({ wave: g.wave, share: share(r) });
        });
    }

    const waveOne = shares.filter((s) => s.wave === 1).map((s) => s.share);
    want(waveOne.length >= 3, 'wave one only showed ' + waveOne.length + ' rocks');
    want(Math.max(...waveOne) - Math.min(...waveOne) < 0.2,
        'wave one already mixes speeds: ' + Math.min(...waveOne).toFixed(2) + 'x to ' + Math.max(...waveOne).toFixed(2) + 'x');

    const late = shares.filter((s) => s.wave >= 6).map((s) => s.share);
    want(late.length >= 20, 'only ' + late.length + ' rocks by wave six');
    const slow = Math.min(...late);
    const fast = Math.max(...late);
    want(slow < 0.8, 'the slowest rock after wave six still runs at ' + slow.toFixed(2) + 'x the wave');
    want(fast > 1.2, 'the fastest rock after wave six only runs at ' + fast.toFixed(2) + 'x the wave');
    want(slow > 0.4 && fast < 1.6, 'the mix runs ' + slow.toFixed(2) + 'x to ' + fast.toFixed(2) + 'x, outside 0.45-1.55');
});

check('every piece of a break falls', () => {
    // A piece thrown upward with enough speed used to out-climb the downward bias,
    // leave the top of the screen and never come back. The wave only clears when the
    // sky is empty, so that one piece stalled the whole game - and the bit of the
    // code that did it was debris, which no other step looks at.
    const g = game.create({ seed: 4 });
    let now = 1000;
    game.startGame(g, now);
    const seen = new Set(g.rocks.map((r) => r.id));
    let pieces = 0;
    for (let n = 0; n < 60 * 400 && g.status === 'playing'; n++) {
        now += 16;
        const aim = nearestRock(g);
        if (aim) tapNear(g, now, aim);
        game.step(g, 16, now);
        for (const r of g.rocks) {
            if (seen.has(r.id)) continue;
            seen.add(r.id);
            want(r.vy > 0, 'a new rock is climbing the screen: vy ' + r.vy.toFixed(1));
            pieces++;
        }
    }
    want(pieces > 20, 'only ' + pieces + ' rocks appeared, so nothing was broken');
});

check('a touch picks the rock under the finger, not the nearest one', () => {
    // The nearest rock is the one on the left; the finger goes to the one on the
    // right. The nearest rock is what a turret would have shot by itself, and it
    // is the wrong rock: it is dropping past him, off the line to his head.
    const g = clean(7);
    const left = rock(3, game.SHIP_X - 360, 240);
    const right = rock(2, game.SHIP_X + 200, 300);
    left.id = 31;
    right.id = 32;
    g.rocks = [left, right];
    const hoped = Math.atan2(right.y - game.SHIP_Y, right.x - game.SHIP_X);
    let now = 5000;
    now = train(g, now, 2);
    want(g.ship.target !== left, 'the gun picked the nearest rock with nothing touched');
    want(Math.abs(g.ship.aim + Math.PI / 2) < 0.001, 'the gun is pointed at ' + g.ship.aim.toFixed(3) + ' on an untouched screen');

    // The first touch only turns the gun. Firing from where the barrel happens to
    // be is exactly the lie the owner complained about, in the other direction.
    want(tapNear(g, now, right) === 'aim', 'a touch across the face fired before the gun had turned');
    want(g.shots.length === 0, 'the first touch fired a shot anyway');
    want(g.ship.target === right, 'the touch picked ' + (g.ship.target === left ? 'the nearest rock' : 'nothing'));
    want(Math.abs(g.ship.aim - hoped) < 0.001, 'the gun aims at ' + g.ship.aim.toFixed(3) + ', the rock the finger chose is at ' + hoped.toFixed(3));
    want(Math.abs(g.ship.angle - hoped) > 0.2, 'the barrel jumped across the face instead of swinging');

    // The touch after the aiming one is the trigger, from wherever the barrel has
    // got to - which is the miss the owner asked for: fire early and it goes past.
    want(tapNear(g, now, right) === 'shot', 'the touch after the aiming touch did not fire');
    for (let i = 0; i < 40; i++) game.step(g, 16, (now += 16));
    want(g.score === 0, 'a shot from a barrel still on its way round scored ' + g.score);
    want(g.rocks.length === 2, 'the early shot took a rock it was not pointing at');

    now = train(g, now + 100, 60);
    want(Math.abs(g.ship.angle - hoped) < 0.02, 'the barrel stopped at ' + g.ship.angle.toFixed(3) + ', the rock is at ' + hoped.toFixed(3));
    want(tapNear(g, now, right) === 'shot', 'the touch with the barrel on the rock did not fire');
    for (let i = 0; i < 60 && g.score === 0; i++) game.step(g, 16, (now += 16));
    want(g.score === game.SIZES[2].score, 'the chosen rock scored ' + g.score);
    want(g.rocks.some((r) => r.id === 31), 'the rock nobody chose was shot');
});

check('the gun comes round fast enough to feel like a gun, and not so fast it cannot miss', () => {
    const g = clean(7);
    // The worst swing the game can ask for: one rock at each edge of the face, at
    // the same height, so the barrel has to cross most of a half turn.
    const left = rock(3, 60, 300);
    left.id = 51;
    const right = rock(3, game.WIDTH - 60, 300);
    right.id = 52;
    g.rocks = [left, right];
    let now = 6000;
    now = train(g, now, 2);
    want(tapNear(g, now, left) === 'aim', 'the touch across the face fired instead of aiming');
    const aim = g.ship.aim;
    let frames = 0;
    while (Math.abs(g.ship.angle - aim) > game.AIM_TOL && frames < 240) {
        game.step(g, 16, (now += 16));
        frames += 1;
    }
    const ms = frames * 16;
    want(frames < 240, 'the barrel never came round: it is at ' + g.ship.angle.toFixed(3) +
        ', the rock is at ' + aim.toFixed(3));
    // Sluggish was 700 ms across the face (4.5 rad/s, before 1.9.0). A third of a
    // second is the outside of what a thumb reads as the gun turning; under 80 ms
    // is a snap turn, and the miss this game is built on would be gone.
    want(ms <= 320, 'the barrel took ' + ms + ' ms to come round, which reads as sluggish');
    want(ms >= 80, 'the barrel snapped round in ' + ms + ' ms, so the guess-and-miss is gone');
});

check('the gun follows the rock you chose, and holds the line when it breaks', () => {
    const g = clean(7);
    const one = rock(3, game.SHIP_X + 240, 260);
    one.id = 41;
    g.rocks = [one];
    let now = 6000;
    want(tapNear(g, now, one) === 'aim', 'a touch on a rock the gun was not on fired at once');
    one.x = game.SHIP_X + 60;     // the rock swoops across the face
    now = train(g, now + 400, 80);
    const hoped = Math.atan2(one.y - game.SHIP_Y, one.x - game.SHIP_X);
    want(Math.abs(g.ship.angle - hoped) < 0.02,
        'the barrel is at ' + g.ship.angle.toFixed(3) + ' while the chosen rock moved to ' + hoped.toFixed(3));
    const held = g.ship.angle;
    g.rocks = [];                 // it broke, and nothing else is chosen
    now = train(g, now + 400, 60);
    want(g.ship.target === null, 'the gun is still chasing a rock that is gone');
    want(Math.abs(g.ship.angle - held) < 0.001, 'the barrel drifted to ' + g.ship.angle.toFixed(3) + ' with nothing chosen');
});

check('a touch on empty sky is a shot that misses', () => {
    // Nothing under the finger, so nothing is picked: the gun turns where the
    // finger went and the shot goes there, and the rock on the other side of the
    // face is untouched. This is the miss the game is built on now.
    const g = clean(7);
    const right = rock(3, game.SHIP_X + 420, 300);
    right.id = 51;
    g.rocks = [right];
    g.ship.angle = -Math.PI / 2;
    let now = 5000;
    want(game.tap(g, now, 120) === 'aim', 'a touch on empty sky fired before the gun had turned');
    want(g.shots.length === 0, 'a touch on empty sky fired at once');
    want(g.ship.target === null, 'a rock 500 px away was taken from a touch that was nowhere near it');
    now = train(g, now + 100, 40);
    want(game.tap(g, now, 120) === 'shot', 'the touch with the barrel on the empty sky did not fire');
    const first = g.shots[0];
    want(first.vx < -100, 'the shot left at ' + first.vx.toFixed(1) + ' across, not where the finger went');
    for (let i = 0; i < 40; i++) game.step(g, 16, (now += 16));
    want(g.score === 0, 'the shot hit the rock it was never pointed at: score ' + g.score);
    want(g.rocks.length === 1, 'a rock left the sky without a hit');

    // The same rock, touched twice: aim, then shoot.
    now = train(g, now + 200, 10);
    want(tapNear(g, now, right) === 'aim', 'the touch on the rock fired before the gun had turned');
    now = train(g, now + 100, 60);
    want(tapNear(g, now, right) === 'shot', 'the touch with the barrel on the rock did not fire');
    for (let i = 0; i < 60 && g.score === 0; i++) game.step(g, 16, (now += 16));
    want(g.score === game.SIZES[3].score, 'the touch on the rock scored ' + g.score);
});

check('the trigger has a cool-down and a full screen of shots', () => {
    const g = clean(7);
    g.rocks = [rock(3, game.SHIP_X, 200)];
    want(game.tap(g, 5000) === 'shot', 'the first shot did not fire');
    want(game.tap(g, 5010) === '', 'a second shot fired 10ms later');
    want(game.tap(g, 5150) === 'shot', 'the trigger was still cold 150ms later');
    for (let i = 0; i < 12; i++) game.tap(g, 5200 + i * 200);
    want(g.shots.length <= 5, 'he has ' + g.shots.length + ' shots in the air, over the limit of 5');
});

check('a hit splits a rock in two and scores', () => {
    const g = clean(7);
    g.rocks = [rock(3, game.SHIP_X, 300)];
    let now = train(g, 4000, 60);
    want(game.tap(g, now) === 'shot', 'the shot did not fire');
    for (let i = 0; i < 60 && g.rocks.length === 1; i++) game.step(g, 16, (now += 16));
    want(g.score === 20, 'a large rock scored ' + g.score);
    want(g.rocks.length === 2, 'the break left ' + g.rocks.length + ' pieces');
    want(g.rocks.every((r) => r.size === 2), 'the pieces are not mediums');
    want(g.events.some((e) => e.type === 'boom'), 'nothing announced the break');
    want(g.best === 20, 'the best score did not follow the score: ' + g.best);

    g.rocks = [rock(2, game.SHIP_X, 300)];
    now = train(g, now + 1000, 60);
    game.tap(g, now);
    for (let i = 0; i < 60 && g.rocks.length === 1; i++) game.step(g, 16, (now += 16));
    want(g.score === 70, 'a medium rock came to ' + g.score + ', not 70');
    want(g.rocks.every((r) => r.size === 1), 'a medium did not break into smalls');

    g.rocks = [rock(1, game.SHIP_X, 300)];
    now = train(g, now + 1000, 60);
    game.tap(g, now);
    for (let i = 0; i < 60 && g.rocks.length === 1; i++) game.step(g, 16, (now += 16));
    want(g.score === 170, 'a small rock came to ' + g.score + ', not 170');
    want(g.rocks.length === 0, 'a small rock left ' + g.rocks.length + ' pieces');
});

check('a shot leaves the far rock alone', () => {
    const g = clean(7);
    const near = rock(3, game.SHIP_X - 300, 200);
    const far = rock(3, game.SHIP_X + 300, 120);
    near.id = 11;
    far.id = 12;
    g.rocks = [near, far];
    let now = train(g, 4000, 90);
    now = shoot(g, now, near);
    for (let i = 0; i < 40 && g.score === 0; i++) game.step(g, 16, (now += 16));
    want(g.score === 20, 'the shot never reached the near rock');
    want(g.rocks.some((r) => r.id === 12), 'the shot took the far rock as well');
});

check('a rock reaching him costs a life, and then he is safe for a moment', () => {
    const g = clean(7);
    g.invulnUntil = 0;
    g.rocks = [rock(3, game.SHIP_X, game.SHIP_Y, 0, 0)];
    let now = 4000;
    game.step(g, 16, now);
    want(g.lives === 2, 'a rock on top of him left ' + g.lives + ' lives');
    want(g.status === 'playing', 'one hit ended the game');
    want(g.invulnUntil > now, 'he is not invulnerable after a hit');
    g.rocks = [rock(3, game.SHIP_X, game.SHIP_Y, 0, 0)];
    game.step(g, 16, now + 100);
    want(g.lives === 2, 'a second rock hit him while he was still blinking');
    want(g.rocks.length === 1, 'the rock that should have been ignored was taken off the screen');
});

check('three hits and the game is over, with the score kept', () => {
    const g = clean(7);
    g.score = 340;
    g.best = 340;
    let now = 4000;
    for (let life = 0; life < 3; life++) {
        g.invulnUntil = 0;
        g.rocks = [rock(1, game.SHIP_X, game.SHIP_Y, 0, 0)];
        game.step(g, 16, now);
        now += 2000;
    }
    want(g.status === 'over', 'the game is still ' + g.status + ' after three hits');
    want(g.lives === 0, 'he has ' + g.lives + ' lives left at the end');
    want(g.best === 340, 'the best score came out as ' + g.best);
    const over = g.events.filter((e) => e.type === 'over');
    want(over.length === 1, 'the end was announced ' + over.length + ' times');
    want(over[0].score === 340, 'the end screen was told ' + over[0].score);
});

check('a touch too soon after the end does nothing, then a new game', () => {
    const g = clean(7);
    g.score = 500;
    g.best = 500;
    g.lives = 1;
    g.invulnUntil = 0;
    g.rocks = [rock(1, game.SHIP_X, game.SHIP_Y, 0, 0)];
    const over = 4000;
    game.step(g, 16, over);
    want(g.status === 'over', 'the game did not end: ' + g.status);
    want(game.tap(g, over + 100) === '', 'a touch 100ms after the end restarted the game');
    want(g.status === 'over', 'the game restarted inside the quiet moment');
    const what = game.tap(g, over + game.OVER_GAP + 50);
    want(what === 'start', 'the touch after the quiet moment answered "' + what + '"');
    want(g.score === 0 && g.lives === 3 && g.wave === 1, 'the new game did not start clean');
    want(g.best === 500, 'the best score was lost: ' + g.best);
});

check('the sky clears and the next batch is bigger, after a breath', () => {
    const g = clean(7);
    let now = 4000;
    g.rocks = [];
    game.step(g, 16, now);
    want(g.nextAt > now, 'there is no wait at all before the next batch');
    const waited = g.nextAt - now;
    want(waited >= game.WAVE_GAP && waited <= game.WAVE_GAP * 1.26,
        'the wait before the next batch is ' + Math.round(waited) + ' ms');
    want(waited < 400, 'the wait before the next batch is ' + Math.round(waited) +
        ' ms, which is a rest, not a breath');
    while (g.wave === 1 && now < 20000) { now += 16; game.step(g, 16, now); }
    want(g.wave === 2, 'the second wave is wave ' + g.wave);
    want(g.rocks.length === 1, 'wave two put ' + g.rocks.length + ' rocks out at once, not 1');
    for (let i = 0; i < 200; i++) { now += 16; game.step(g, 16, now); }
    want(g.rocks.length === 4, 'wave two came to ' + g.rocks.length + ' rocks, not 4');
    for (let i = 0; i < 400; i++) { g.rocks = []; g.queue = []; now += game.WAVE_GAP * 1.3 + 20; game.step(g, 16, now); }
    want(g.wave > 8, 'the waves stopped at ' + g.wave);
    want(g.rocks.length <= game.WAVE_MAX, 'a late wave has ' + g.rocks.length + ' rocks, over the cap of ' + game.WAVE_MAX);
    want(g.speed > 1.5, 'wave ' + g.wave + ' runs at ' + g.speed.toFixed(2) + 'x, so nothing got faster');
    want(g.speed <= 2.4, 'the speed ramp ran past its cap at ' + g.speed.toFixed(2) + 'x');
});

check('the ramp is gentle at the start and capped at the end', () => {
    const g = clean(7);
    let now = 4000;
    want(g.speed === 1, 'wave one runs at ' + g.speed + 'x, not 1x');
    const firstRock = g.rocks[0];
    const firstReach = Math.sqrt(firstRock.vx * firstRock.vx + firstRock.vy * firstRock.vy);
    let lateRock = null;
    for (let i = 0; i < 60 && g.wave < 12; i++) {
        g.rocks = [];
        g.queue = [];
        now += game.WAVE_GAP * 1.3 + 20;
        game.step(g, 16, now);
        if (g.wave >= 12 && g.rocks.length) lateRock = g.rocks[0];
    }
    want(!!lateRock, 'no rock appeared in sixty late waves');
    const lateReach = Math.sqrt(lateRock.vx * lateRock.vx + lateRock.vy * lateRock.vy);
    want(lateReach > firstReach * 1.5, 'a wave-' + g.wave + ' rock falls at ' + lateReach.toFixed(0) +
        ' px/s and a wave-one rock at ' + firstReach.toFixed(0) + ', so the ramp is not reaching the rocks');
    // A hit late in a game must not leave him blinking for longer than one early on.
    g.wave = 12;
    g.rocks = [];
    g.invulnUntil = 0;
    g.lives = 3;
    g.rocks = [rock(3, game.SHIP_X, game.SHIP_Y, 0, 0)];
    game.step(g, 16, now);
    const late = g.invulnUntil - now;
    want(late <= 1800 && late >= 700, 'a wave-12 hit leaves ' + late + ' ms of safety');
});

check('debris flies off and settles', () => {
    const g = clean(7);
    g.rocks = [rock(3, game.SHIP_X, 300)];
    let now = train(g, 4000, 60);
    game.tap(g, now);
    for (let i = 0; i < 60 && g.score === 0; i++) game.step(g, 16, (now += 16));
    const pieces = g.rocks.slice();
    want(pieces.length === 2, 'no debris to fly');
    const spread = Math.abs(pieces[0].vx - pieces[1].vx) + Math.abs(pieces[0].vy - pieces[1].vy);
    want(spread > 30, 'both pieces are going the same way: ' + spread.toFixed(1));
    want(pieces.every((r) => r.vy > 0), 'a piece is drifting up and away instead of down');
});

// ---- the stage ------------------------------------------------------------

class FakeGraphics {
    constructor() {
        this.children = [];
        this.x = 0; this.y = 0; this.rotation = 0;
        this.visible = true; this.alpha = 1;
        this.interactive = false; this.buttonMode = false;
        this.handlers = {};
        this.calls = { lineStyle: 0, fill: 0, line: 0, circle: 0, rect: 0 };
        this.parent = null;
        this.destroyed = false;
    }
    lineStyle() { this.calls.lineStyle++; return this; }
    beginFill() { this.calls.fill++; return this; }
    drawRect() { this.calls.rect++; return this; }
    drawRoundedRect() { this.calls.rect++; return this; }
    drawCircle() { this.calls.circle++; return this; }
    moveTo() { this.calls.line++; return this; }
    lineTo() { this.calls.line++; return this; }
    endFill() { return this; }
    clear() { return this; }
    on(name, fn) { this.handlers[name] = fn; return this; }
    off() { return this; }
    destroy() { this.destroyed = true; this.parent = null; }
    fire(name) { if (this.handlers[name]) this.handlers[name]({ data: { global: { x: 0, y: 0 } } }); }
}

class FakeContainer {
    constructor() {
        this.children = [];
        this.x = 0; this.y = 0;
        this.parent = null;
        this.destroyed = false;
    }
    addChild(child) {
        this.children.push(child);
        child.parent = this;
        return child;
    }
    addChildAt(child, at) {
        const index = Math.max(0, Math.min(at, this.children.length));
        this.children.splice(index, 0, child);
        child.parent = this;
        return child;
    }
    removeChild(child) {
        const at = this.children.indexOf(child);
        if (at >= 0) this.children.splice(at, 1);
        child.parent = null;
        return child;
    }
    destroy() { this.destroyed = true; }
}

class FakeElement {
    constructor() { this.actions = []; this.parentGroup = null; this._display = null; }
    // The framework's Element owns its display: assigning one is what gives a
    // plate a parentElement, and that is the thing the robot's hit test looks
    // for. A double without this would let a broken zone() pass.
    set display(plate) {
        this._display = plate;
        if (plate) plate.parentElement = this;
    }
    get display() { return this._display; }
    addAction(action, data, clear, front, gesture) { this.actions.push({ action: action, data: data, gesture: gesture }); }
    triggerActions(gesture) {
        let answered = '';
        this.actions.forEach((item) => {
            if (item.action === 'callback' && item.gesture === gesture && item.data.callback) {
                answered = item.data.callback();
            }
        });
        return answered;
    }
}

const calls = { speech: [], exits: 0 };

class FakeView {
    constructor(kind, config) {
        this.components = {};
        this.stage = new FakeContainer();
        this.gestures = {};
        const list = (config && config.componentConfigs) || [];
        list.forEach((cfg) => {
            const component = { id: cfg.id, text: '', component: cfg.id, display: { visible: true } };
            this.components[cfg.id] = component;
            this.stage.addChild(component);
        });
    }
    addAction(type, data, clear, front, gesture) { this.gestures[gesture] = data; }
    getComponentById(id) { return this.components[id] || null; }
}

let activeView = null;

// The robot's knowledge base. The loop is the list of people in the house, and
// it is the service 1.9.0 reads a name out of; a robot that has never been set
// up, or whose loop is still coming up, has no `kb` at all, so it starts empty
// here and a step that wants people sets them.
let loopPeople = [];
let loopOwner = null;
let loopDelay = 0;      // > 0 answers late, like the service does; 0 answers at once

function loopNode(first, last, id, more) {
    const data = { firstName: first, lastName: last };
    if (more && more.nickname) data.nickName = more.nickname;
    const node = {
        id: id,
        isJibo: !!(more && more.jibo),
        data: data,
        getWrittenName() { return data.nickName || data.firstName || 'Jibo'; }
    };
    return node;
}

function loopKb(people, owner) {
    const answer = (callback, value) => {
        if (loopDelay > 0) return setTimeout(() => callback(null, value), loopDelay);
        callback(null, value);
        return null;
    };
    return {
        loop: {
            loadRoot(callback) {
                return answer(callback, {
                    getEdges(kind) { return kind === 'owner' && owner ? [owner] : []; }
                });
            },
            loadLoop(callback) {
                return answer(callback, people);
            }
        }
    };
}

const jibo = {
    settings: {},
    kb: null,
    face: {
        views: {
            createView(kind, config) {
                return new FakeView(kind, config);
            },
            changeView(options, onComplete, onFail, onLoaded) {
                if (options.addView) activeView = options.addView;
                if (options.removeAll) activeView = null;
                if (onLoaded) onLoaded();
                if (onComplete) setTimeout(onComplete, 0);
            },
            ActionData: { CALLBACK: 'callback' },
            Element: FakeElement,
            GESTURE: { SWIPE_DOWN: 'swipe', SWIPE_UP: 'swipeUp', TAP: 'tap' },
            TRANSITION: { IN: 'in', OUT: 'out', NONE: 'none' }
        }
    },
    embodied: {
        speech: {
            speak(text) {
                calls.speech.push(text);
                return Promise.resolve();
            },
            stop() {}
        }
    },
    tts: { stop() {} },
    utils: { PathUtils: { getAssetUri: (name) => name } }
};

class BeSkill {
    constructor() {
        this.log = { info() {}, warn() {}, error() {} };
    }
    exit() { calls.exits++; }
}

const originalLoad = Module._load;
Module._load = function (request) {
    if (request === 'jibo') return jibo;
    if (request === '@be/be-framework') return { BeSkill };
    return originalLoad.apply(this, arguments);
};

global.PIXI = {
    Graphics: FakeGraphics,
    Container: FakeContainer,
    Rectangle: class { constructor(x, y, w, h) { this.x = x; this.y = y; this.width = w; this.height = h; } }
};

global.document = {
    createElement() { return { style: {}, appendChild() {}, addEventListener() {} }; },
    body: { appendChild() {} }
};

// ---- the skill ------------------------------------------------------------

fs.rmSync(STORE, { recursive: true, force: true });

const Skill = require(path.join(SKILL, 'index.js'));

let fakeNow = 1000000;
let scored = 0;
let typedName = '';

function boot() {
    const skill = new Skill();
    skill.clock = () => fakeNow;
    activeView = null;
    skill.open({});
    return skill;
}

// The first eight are the ones every screen has had since 1.7.0, in order; the
// ninth is the word in the corner box and the last four are the name picker's
// rows, appended so no existing index moved.
function labels(view) {
    return ['score', 'title', 'sub', 'hint', 'initials', 'b1', 'b2', 'b3', 'leave',
        'n1', 'n2', 'n3', 'n4']
        .map((id) => String((view.getComponentById(id) || {}).text || ''));
}

// The last life, taken. `score` is whatever the round has made.
function endRound(skill, score) {
    skill.state.score = score;
    skill.state.lives = 1;
    skill.state.invulnUntil = 0;
    skill.state.rocks = [{
        id: 4343, size: 1, r: game.SIZES[1].r,
        x: game.SHIP_X, y: game.SHIP_Y, vx: 0, vy: 0, rot: 0, spin: 0, shape: 0
    }];
    fakeNow += 16;
    skill.advance(16);
    return skill.state.status;
}

// Let the clock run without touching anything, which is how a letter is kept.
function hold(skill, frames) {
    for (let i = 0; i < frames; i++) { fakeNow += 16; skill.advance(16); }
}

// Every word on the face, whatever it is filed under, so a line that comes back
// from the dead cannot hide behind a new id.
function face(view) {
    return Object.keys(view.components).map((id) => String(view.components[id].text || '')).join(' | ');
}

// The robot's own hit test: the topmost display under the finger, then the
// element that owns it. A display with no element owns nothing.
function tapAt(x, y) {
    const kids = activeView.stage.children;
    for (let at = kids.length - 1; at >= 0; at--) {
        const kid = kids[at];
        if (!kid || !kid.interactive || !kid.hitArea) continue;
        const box = kid.hitArea;
        if (x < kidHitX(kid, box) || y < kidHitY(kid, box)) continue;
        if (x > kidHitX(kid, box) + box.width || y > kidHitY(kid, box) + box.height) continue;
        if (!kid.parentElement) return false;
        return kid.parentElement.triggerActions('tap');
    }
    return false;
}

// A rock takes two touches: the first turns the gun, the second shoots it once
// the barrel has come round. The face gets the frames in between.
function shootAt(x) {
    tapAt(x, 100);
    for (let i = 0; i < 40; i++) { fakeNow += 16; live.advance(16); }
    return tapAt(x, 100);
}

function kidHitX(kid, box) { return (kid.x || 0) + box.x; }
function kidHitY(kid, box) { return (kid.y || 0) + box.y; }

const live = boot();

check('he opens on the title screen', () => {
    want(activeView, 'no view was created');
    const [score, title, sub, hint] = labels(activeView);
    want(title === 'METEROIDS', 'the title says "' + title + '"');
    want(/SCORE 00000/.test(score), 'the score line says "' + score + '"');
    want(!activeView.getComponentById('wave'), 'the face still has a wave counter on it');
    want(sub.length > 0, 'there is nothing under the title');
    want(/Touch to start/.test(hint), 'the hint says "' + hint + '"');
    want(live.state.status === 'ready', 'the game is already ' + live.state.status);
});

check('the black sky is at the bottom and the words are over it', () => {
    const kids = activeView.stage.children;
    const firstLabel = kids.findIndex((kid) => kid && kid.component);
    want(firstLabel > 0, 'nothing was drawn under the words');
    const layerAt = kids.findIndex((kid) => kid instanceof FakeContainer);
    want(layerAt === 1, 'the game layer sits at ' + layerAt + ', not 1');
    // Three kinds of plate: the strip (one column each, as tall as the face), the
    // LEAVE box in the corner, and the four rows of the name picker. Only the strip
    // and the boxes beside it are targets; the picker rows are off until they are
    // up, and this is the title screen.
    const all = kids.filter((kid) => kid && kid.hitArea);
    const plates = all.filter((plate) => plate.hitArea.height === game.HEIGHT);
    const exits = all.filter((plate) => plate.hitArea.height !== game.HEIGHT);
    want(plates.length === game.COLUMNS, 'the face has ' + plates.length + ' touch columns, not ' + game.COLUMNS);
    want(exits.length === 5, 'the face has ' + exits.length + ' boxes beside the strip, not five (the LEAVE box and four names)');
    const out = exits.filter((plate) => plate.hitArea.width === 220)[0];
    want(!!out, 'none of the boxes beside the strip is the LEAVE box');
    want(kids.indexOf(out) > kids.indexOf(plates[plates.length - 1]),
        'the way out is under the strip, so a finger in that corner would reach the gun instead');
    const box = out.hitArea;
    want(box.x >= 0 && box.y >= 0 && box.x + box.width <= game.WIDTH && box.y + box.height <= game.HEIGHT,
        'the way out hangs off the face: ' + JSON.stringify(box));
    want(box.width < game.WIDTH / 2 && box.height < game.HEIGHT / 4,
        'the way out is ' + box.width + 'x' + box.height + ', too big to be a corner');
    want(!!out.parentElement, 'the way out has no framework element, so a finger would miss it');
    const highestLabel = kids.reduce((at, kid, i) => (kid && kid.component ? i : at), -1);
    plates.forEach((plate) => {
        want(kids.indexOf(plate) > highestLabel, 'a touch plate is under the words');
        want(!!plate.parentElement, 'a touch plate has no framework element, so a finger would miss it');
        want(plate.calls.fill === 0 && plate.calls.rect === 0,
            'a touch plate draws something, so it covers the face');
    });
    // The plates have to cover the whole face and not overlap: one column each.
    const each = game.WIDTH / game.COLUMNS;
    plates.forEach((plate) => {
        const box = plate.hitArea;
        want(Math.abs(box.width - each) < 0.001, 'a plate is ' + box.width.toFixed(1) + ' px wide, not ' + each.toFixed(1));
        want(box.height === game.HEIGHT, 'a plate is ' + box.height + ' px tall, not the whole face');
    });
    for (let x = 1; x < game.WIDTH; x += 7) {
        const hits = plates.filter((plate) => x >= plate.hitArea.x && x <= plate.hitArea.x + plate.hitArea.width).length;
        want(hits === 1 || (x === each * Math.round(x / each) && hits === 2),
            x + ' px across is on ' + hits + ' plates');
    }
    // The four name rows: on the face, above the ship's strip, all the same width,
    // stacked without gaps, and not targets while there is no name to pick.
    const names = exits.filter((plate) => plate !== out);
    want(names.length === 4, 'there are ' + names.length + ' name rows, not four');
    names.forEach((plate) => {
        const box = plate.hitArea;
        want(box.x >= 0 && box.y >= 0 && box.x + box.width <= game.WIDTH && box.y + box.height <= game.HEIGHT,
            'a name row hangs off the face: ' + JSON.stringify(box));
        want(!plate.interactive, 'a name row is a target while no name is being picked');
        want(!!plate.parentElement, 'a name row has no framework element, so a finger would miss it');
        want(plate.calls.fill === 0 && plate.calls.rect === 0,
            'a name row draws something while it is off, so it covers the face');
    });
    names.sort((a, b) => a.hitArea.y - b.hitArea.y);
    names.forEach((plate, at) => {
        if (!at) return;
        const above = names[at - 1].hitArea;
        want(Math.abs(plate.hitArea.y - (above.y + above.height)) < 0.001,
            'name rows ' + (at - 1) + ' and ' + at + ' do not stack: ' + JSON.stringify([plate.hitArea, above]));
        want(plate.hitArea.width === above.width, 'the name rows are different widths');
    });
});

check('the ship and three spare ships are drawn, no rocks yet', () => {
    const layer = live.field.layer;
    const graphics = layer.children;
    want(graphics.length >= 4, 'the field has only ' + graphics.length + ' objects');
    want(live.field.ship.visible, 'the ship is hidden on the title screen');
    const shown = live.field.lives.filter((life) => life.visible).length;
    want(shown === 3, 'the spare-ship row shows ' + shown);
});

check('a touch anywhere starts the game', () => {
    fakeNow += 100;
    const hit = tapAt(640, 300);
    want(hit, 'a touch on the middle of the face hit nothing');
    want(live.state.status === 'playing', 'the game is ' + live.state.status + ' after a touch');
    const [, title, , hint] = labels(activeView);
    want(!/WAVE/i.test(face(activeView)), 'the face announced a wave: "' + face(activeView) + '"');
    want(title === '', 'the title is still on the face: "' + title + '"');
    want(/take aim/.test(hint), 'a fresh round is waiting for a direction, but the hint says "' + hint + '"');
    want(Object.keys(live.field.rocks).length === 1, 'the stage showed ' + Object.keys(live.field.rocks).length + ' rocks at once, not the one that starts a wave');
    for (let i = 0; i < 90; i++) { fakeNow += 16; live.advance(16); }
    want(Object.keys(live.field.rocks).length === 3, 'the rest of wave one never arrived: the stage shows ' + Object.keys(live.field.rocks).length);
});

check('the hint says which of the two touches it wants', () => {
    const g = live.state;
    want(!g.ship.target, 'a fresh round already has a target');
    want(/take aim/.test(labels(activeView)[3]), 'with nothing marked the hint is "' + labels(activeView)[3] + '"');
    const rock = g.rocks[0];
    const landed = tapAt(rock.x, 320);
    want(landed === 'aim', 'the touch on the marked rock answered "' + landed + '"');
    want(g.ship.target === rock, 'the touch did not take the rock');
    want(/Tap to fire/.test(labels(activeView)[3]), 'with a rock marked the hint is "' + labels(activeView)[3] + '"');
    g.rocks = g.rocks.filter((r) => r !== rock);
    fakeNow += 16;
    live.advance(16);
    want(!g.ship.target, 'the target outlived its rock');
    want(/take aim/.test(labels(activeView)[3]), 'with the target gone the hint is "' + labels(activeView)[3] + '"');
});

check('the rocks come down the face', () => {
    const rock = live.state.rocks[0];
    const gfx = live.field.rocks[rock.id];
    want(gfx, 'a rock has no drawing');
    const before = gfx.y;
    for (let i = 0; i < 30; i++) { fakeNow += 16; live.advance(16); }
    want(gfx.y > before + 10, 'the rock did not move: ' + before + ' -> ' + gfx.y);
    want(gfx.rotation !== 0, 'the rock is not turning');
});

check('a touch fires and the shot is drawn', () => {
    fakeNow += 500;
    const before = Object.keys(live.field.shots).length;
    const what = shootAt(400);
    want(what === 'shot', 'the second touch answered "' + what + '"');
    want(Object.keys(live.field.shots).length === before + 1, 'the shot did not appear on the stage');
    want(live.state.shots.length === 1, 'the game holds ' + live.state.shots.length + ' shots');
});

check('the column a finger lands in is the choice the game hears', () => {
    // End to end: a touch at 320 px is in the fifth column, whose middle is 360,
    // and the rock near that column is the one that gets picked - not the nearer
    // one on the far side of the face.
    live.state.shots = [];
    live.state.rocks = [
        { id: 4301, size: 2, r: game.SIZES[2].r, x: 300, y: 300, vx: 0, vy: 0, rot: 0, spin: 0, shape: 0 },
        { id: 4302, size: 3, r: game.SIZES[3].r, x: 900, y: 200, vx: 0, vy: 0, rot: 0, spin: 0, shape: 0 }
    ];
    fakeNow += 200;
    tapAt(320, 100);
    const picked = live.state.ship.target;
    want(picked && picked.id === 4301, 'the touch at 320 px picked ' +
        (picked ? 'the rock at ' + picked.x : 'nothing'));
    const hoped = Math.atan2(picked.y - game.SHIP_Y, picked.x - game.SHIP_X);
    want(Math.abs(live.state.ship.aim - hoped) < 0.001,
        'the gun aims at ' + live.state.ship.aim.toFixed(3) + ', the picked rock is at ' + hoped.toFixed(3));
    // And the column, not the finger: the middle of the plate is what reaches the
    // game, which is 360 px, and the rock it takes is the one within reach of that.
    want(Math.abs(picked.x - 360) <= game.TAP_REACH, 'the chosen rock is ' + Math.abs(picked.x - 360) + ' px from the column, past its reach');
});

check('a rock breaks: score, shards and the shake', () => {
    // Put one large rock straight above him, let the barrel come round, and shoot.
    const live2 = () => live.field.shards.filter((shard) => shard.live).length;
    live.state.score = 0;
    live.state.shots = [];      // a shot from the step before is still in the air
    live.state.rocks = [{
        id: 4242, size: 3, r: game.SIZES[3].r,
        x: game.SHIP_X, y: 340, vx: 0, vy: 0, rot: 0, spin: 0, shape: 0
    }];
    for (let i = 0; i < 90; i++) { fakeNow += 16; live.advance(16); }
    shootAt(640);
    // Wait for the break to be drawn rather than for the score: an earlier step
    // may already have scored, so the score is not a signal here.
    for (let i = 0; i < 40 && live2() === 0; i++) { fakeNow += 16; live.advance(16); }
    want(live.state.score === 20, 'the break scored ' + live.state.score);
    want(live2() > 0, 'no shards were made');
    want(live.field.shake >= 0, 'the shake went negative');
    want(Object.keys(live.field.rocks).length === 2, 'the stage shows ' + Object.keys(live.field.rocks).length + ' pieces, not 2');
    want(/SCORE 00020/.test(labels(activeView)[0]), 'the score line says "' + labels(activeView)[0] + '"');
    for (let i = 0; i < 60; i++) { fakeNow += 16; live.advance(16); }
    const left = live2();
    want(left === 0, 'the shards never died: ' + left + ' still flying');
});

check('a game over that makes the board asks for a name', () => {
    scored = live.state.score;
    want(scored > 0, 'nothing has been scored going into the last life');
    want(endRound(live, scored) === 'over', 'the game is ' + live.state.status + ' after the last hit');
    const [, title, sub, hint, initials] = labels(activeView);
    want(title === 'NEW HIGH SCORE', 'the title says "' + title + '"');
    want(sub === 'SCORE ' + screens.pad(scored), 'the line under it says "' + sub + '"');
    want(initials.indexOf('[') >= 0, 'the initials line says "' + initials + '", with no letter to change');
    want(/Tap/.test(hint), 'the hint says "' + hint + '"');
    want(!live.field.ship.visible, 'the ship is still on the face after the end');
    // Two things, in this order: the score, then the question. The name is never
    // said before the news it belongs to.
    want(calls.speech.length === 2, 'he said ' + calls.speech.length + ' things at the end');
    want(/Game over/.test(calls.speech[0]), 'he said "' + calls.speech[0] + '"');
    want(/initials/i.test(calls.speech[1]), 'he never asked for the name: "' + calls.speech[1] + '"');
    // Nothing is on the disk yet: a score with no name on it must not reach the
    // board, so a half-typed name cannot cost a round.
    want(!fs.existsSync(path.join(STORE, 'score.json')),
        'the score was written before the name was');
});

check('a tap walks the letter on, and a letter is kept by leaving it alone', () => {
    want(!!live.entry, 'no name is being typed');
    const first = labels(activeView)[4];
    const what = tapAt(640, 500);
    want(what === 'letter', 'a tap during typing answered "' + what + '"');
    const after = labels(activeView)[4];
    want(after !== first, 'the tap changed nothing: "' + after + '"');
    want(after.indexOf('[') === 0, 'the caret left the first letter: "' + after + '"');
    want(after.length === first.length, 'the letters line changed shape: "' + first + '" -> "' + after + '"');

    // A second of stillness keeps the letter and moves the caret on.
    hold(live, 70);
    const moved = labels(activeView)[4];
    want(moved.indexOf('[', 1) > 0, 'a held letter did not move the caret on: "' + moved + '"');
    want(live.entry !== null, 'the name finished after two letters');
});

check('the third letter puts the round on the board', () => {
    tapAt(640, 500);          // the middle letter, changed
    hold(live, 70);           // kept, and the caret moves to the last one
    const name = board.word(live.entry);
    hold(live, 70);           // the third kept: that is the name
    want(live.entry === null, 'the name is still being typed after three letters');
    const [, title, sub, hint, initials, b1] = labels(activeView);
    want(title === 'GAME OVER', 'the title says "' + title + '"');
    want(initials === '', 'the typing line is still on the face: "' + initials + '"');
    want(sub.indexOf('SCORE ' + screens.pad(scored)) >= 0, 'the line under it says "' + sub + '"');
    want(/play again/.test(hint), 'the hint says "' + hint + '"');
    want(b1 === screens.row({ initials: name, score: scored }),
        'the board shows "' + b1 + '" instead of "' + screens.row({ initials: name, score: scored }) + '"');
    typedName = name;

    const saved = JSON.parse(fs.readFileSync(path.join(STORE, 'score.json'), 'utf8'));
    want(saved.best === scored, 'the high score on disk is ' + saved.best + ', not ' + scored);
    want(saved.scores.length === 1, 'the disk holds ' + saved.scores.length + ' rows');
    want(saved.scores[0].initials === name, 'the row on disk is named "' + saved.scores[0].initials + '"');
    want(saved.scores[0].score === scored, 'the row on disk holds ' + saved.scores[0].score);
    want(saved.last === name, 'the name remembered for next time is "' + saved.last + '"');
});

check('the board comes back off the disk', () => {
    const saved = JSON.parse(fs.readFileSync(path.join(STORE, 'score.json'), 'utf8'));
    const back = board.load(saved);
    want(back.scores.length === 1 && back.scores[0].initials === typedName,
        'the board read back as ' + JSON.stringify(back.scores));
    want(board.best(back) === scored, 'the best read back as ' + board.best(back));
});

check('touching again starts a clean game with the old best', () => {
    // The first sound of a round is the rising coin note, so it is here, on the
    // tap that starts the round, that the sound is listened to.
    const heard = fakeAudio(0);
    const hadCtor = global.AudioContext;
    global.AudioContext = heard.Context;
    live.reloadSettings();
    fakeNow += game.OVER_GAP + 100;
    tapAt(640, 500);
    want(heard.made.length === 1,
        'the tap that started the round made ' + heard.made.length + ' sounds, not one');
    const coin = heard.made[0];
    want(coin.connected && coin.gain && coin.gain.target, 'the start note was never connected to the speaker');
    want(coin.ramps.length === 1 && coin.ramps[0].to > coin.from,
        'the start note sweeps ' + coin.from + ' Hz to ' + (coin.ramps[0] && coin.ramps[0].to) + ', which does not rise');
    global.AudioContext = hadCtor;
    want(live.state.status === 'playing', 'the game is ' + live.state.status);
    want(live.state.score === 0, 'the new game starts at ' + live.state.score);
    want(live.state.best === scored, 'the best is ' + live.state.best + ', not ' + scored);
    want(Object.keys(live.field.rocks).length === 1, 'the new game opened with ' + Object.keys(live.field.rocks).length + ' rocks, not 1');
    for (let i = 0; i < 90; i++) { fakeNow += 16; live.advance(16); }
    want(Object.keys(live.field.rocks).length === 3, 'the new wave never filled in: ' + Object.keys(live.field.rocks).length + ' rocks');
    const stale = Object.keys(live.field.rocks).filter((id) => live.field.rocks[id].destroyed);
    want(stale.length === 0, stale.length + ' dead rock drawings are still on the stage');
    want(live.field.ship.visible, 'the ship did not come back');
});

check('no wave number is ever shown, and the sky is never left empty', () => {
    // Thirty-eight seconds of play with the lives held up: this is about the
    // flow of rocks, not about how good the player is.
    let named = '';
    let waves = new Set();
    let emptyFor = 0;
    let longest = 0;
    let seen = false;
    for (let i = 0; i < 60 * 38; i++) {
        live.state.lives = game.LIVES;
        fakeNow += 16;
        live.advance(16);
        waves.add(live.state.wave);
        if (/WAVE/i.test(face(activeView))) named = face(activeView);
        if (live.state.rocks.length) {
            if (seen && emptyFor > longest) longest = emptyFor;
            emptyFor = 0;
            seen = true;
        } else {
            emptyFor += 16;
        }
    }
    want(!named, 'the face still announces waves: "' + named + '"');
    want(live.state.wave >= 3, 'after thirty-eight seconds the game is only on wave ' + live.state.wave);
    want(longest < 500, 'the sky was empty for ' + longest + ' ms between batches');
    want(waves.size >= 3, 'the game went through ' + waves.size + ' waves');
});

// The strip is the whole face, and it is the display under the finger. The LEAVE
// box has a hitArea too and sits on top of the strip, so the strip is the plate as
// tall as the face, not simply the last one made.
function flick() {
    const plate = activeView.stage.children
        .filter((kid) => kid && kid.hitArea && kid.hitArea.height >= 700).pop();
    if (!plate || !plate.parentElement) return 'no strip';
    return plate.parentElement.triggerActions('swipe');
}

check('a swipe down pauses the round instead of throwing it away', () => {
    want(live.state.status === 'playing', 'the round is not running: ' + live.state.status);
    const exits = calls.exits;
    const score = live.state.score;
    flick();
    want(live.paused === true, 'a swipe down did not pause the round');
    want(calls.exits === exits, 'a swipe down during play left the skill');
    want(live.state.status === 'playing', 'the round ended on a swipe: ' + live.state.status);
    want(live.state.score === score, 'the pause changed the score');
    const [, title, sub, hint] = labels(activeView);
    want(title === 'PAUSED', 'the face says "' + title + '"');
    want(/Swipe down again/.test(sub), 'the line under it says "' + sub + '"');
    want(/keep playing/i.test(hint), 'the hint says "' + hint + '"');
});

check('the clock stands still while the round is paused', () => {
    const frozen = live.now();
    const rock = live.state.rocks[0];
    want(!!rock, 'there is no rock on the face to watch');
    const at = { x: rock.x, y: rock.y };
    const score = live.state.score;
    for (let i = 0; i < 60; i++) { fakeNow += 16; live.advance(16); }
    want(live.now() === frozen, 'the game clock ran on while paused: ' + frozen + ' -> ' + live.now());
    const same = live.state.rocks.filter((r) => r.id === rock.id)[0];
    want(!!same && same.x === at.x && same.y === at.y,
        'a rock moved while the round was paused');
    want(live.state.score === score, 'the score changed while the round was paused');
    want(labels(activeView)[1] === 'PAUSED', 'the pause screen went away on its own');
});

check('a touch picks the round up exactly where it stopped', () => {
    const frozen = live.now();
    const what = tapAt(640, 620);
    want(live.paused === false, 'the touch did not resume the round');
    want(what === 'resume', 'the touch answered "' + what + '"');
    want(live.now() === frozen, 'resuming moved the clock: ' + frozen + ' -> ' + live.now());
    want(labels(activeView)[1] === '', 'the pause words are still on the face: "' + labels(activeView)[1] + '"');
    const rock = live.state.rocks[0];
    const y = rock.y;
    for (let i = 0; i < 10; i++) { fakeNow += 16; live.advance(16); }
    want(rock.y > y, 'nothing moved after the resume: ' + y + ' -> ' + rock.y);
    want(/aim|fire/.test(labels(activeView)[3]), 'the hint is "' + labels(activeView)[3] + '"');
});

// The exit a finger can simply land on. A second swipe is a gesture the framework
// has to recognise, and it can deliver one flick as a tap and a swipe in either
// order - the tap resumes, the swipe pauses again, and the player is stuck on a
// paused round with nothing that answers. A plate tap is the one input that has
// run on the robot.
check('a paused round has a box you can touch to leave', () => {
    const skill = new Skill();
    skill.clock = () => fakeNow;
    fakeNow += 1000;
    skill.open({});
    fakeNow += 100;
    tapAt(640, 300);
    want(skill.state.status === 'playing', 'the round did not start: ' + skill.state.status);
    fakeNow += 700;
    flick();
    want(skill.paused === true, 'a swipe did not pause the round');
    const [, title, sub, hint, , , , , leave] = labels(activeView);
    want(title === 'PAUSED', 'the face says "' + title + '"');
    want(/LEAVE/.test(sub), 'the line under it does not name the box: "' + sub + '"');
    want(hint === 'Touch to keep playing', 'the hint says "' + hint + '"');
    want(leave === 'LEAVE', 'the corner box says "' + leave + '"');
    const exits = calls.exits;
    tapAt(1110, 660);
    want(calls.exits === exits + 1, 'touching the LEAVE box did not leave');
    want(skill.paused === true, 'the LEAVE box resumed the round instead of leaving');
});

check('the LEAVE box is off while the round is running, so that corner is a shot', () => {
    const skill = new Skill();
    skill.clock = () => fakeNow;
    fakeNow += 1000;
    skill.open({});
    fakeNow += 100;
    tapAt(640, 300);
    want(skill.state.status === 'playing', 'the round did not start: ' + skill.state.status);
    want(labels(activeView)[8] === '', 'the corner offers "' + labels(activeView)[8] + '" during play');
    const out = activeView.stage.children.filter((kid) => kid && kid.hitArea && kid.hitArea.height < game.HEIGHT)[0];
    want(!!out && out.interactive === false, 'the corner box is still live during play');
    const exits = calls.exits;
    const rock = { id: 99, size: 1, r: game.SIZES[1].r, x: 1100, y: 200, vx: 0, vy: 0, rot: 0, spin: 0, shape: 0 };
    skill.state.rocks = [rock];
    const what = tapAt(1110, 660);
    want(calls.exits === exits, 'a touch in the corner left the skill mid-round');
    want(what === 'aim', 'the corner touch answered "' + what + '" instead of aiming at the rock');
    want(skill.state.ship.target === rock, 'the corner touch did not pick the rock under it');
});

check('the title screen and the game-over screen have the same way out', () => {
    const skill = new Skill();
    skill.clock = () => fakeNow;
    fakeNow += 1000;
    skill.open({});
    want(labels(activeView)[1] === 'METEROIDS', 'the title says "' + labels(activeView)[1] + '"');
    want(labels(activeView)[8] === 'LEAVE', 'the title screen has no way out: "' + labels(activeView)[8] + '"');
    let exits = calls.exits;
    tapAt(1110, 660);
    want(calls.exits === exits + 1, 'the LEAVE box on the title screen did nothing');

    const over = new Skill();
    over.clock = () => fakeNow;
    fakeNow += 1000;
    over.open({});
    fakeNow += 100;
    tapAt(640, 300);
    endRound(over, 60);
    want(over.state.status === 'over', 'the round did not end: ' + over.state.status);
    over.keepEntry();
    want(labels(activeView)[1] === 'GAME OVER', 'the face says "' + labels(activeView)[1] + '"');
    want(labels(activeView)[8] === 'LEAVE', 'the game-over screen has no way out: "' + labels(activeView)[8] + '"');
    exits = calls.exits;
    tapAt(1110, 660);
    want(calls.exits === exits + 1, 'the LEAVE box on the game-over screen did nothing');
});

check('one flick is one action, and the second swipe leaves', () => {
    const skill = new Skill();
    skill.clock = () => fakeNow;
    fakeNow += 1000;
    skill.open({});
    tapAt(640, 300);
    want(skill.state.status === 'playing', 'the round did not start: ' + skill.state.status);
    const exits = calls.exits;
    // Both registrations fire for the same flick, and that has to be one action.
    flick();
    activeView.gestures['swipe'].callback();
    want(skill.paused === true, 'a flick did not pause the round');
    want(calls.exits === exits, 'one flick left the skill: both swipe registrations acted');
    want(skill.state.status === 'playing', 'one flick threw the round away');
    fakeNow += 700;
    flick();
    want(calls.exits === exits + 1, 'a second swipe did not leave');
});

check('a swipe on the title screen leaves at once', () => {
    const skill = new Skill();
    skill.clock = () => fakeNow;
    fakeNow += 1000;
    skill.open({});
    want(skill.state.status === 'ready', 'the skill did not open on the title screen');
    const exits = calls.exits;
    activeView.gestures['swipe'].callback();
    want(calls.exits === exits + 1, 'a swipe on the title screen did nothing');
    want(skill.paused === false, 'the title screen paused the game');
});

check('the loop asks for the next frame and stops when the view closes', () => {
    const queue = [];
    global.requestAnimationFrame = (fn) => { queue.push(fn); return queue.length; };
    global.cancelAnimationFrame = () => { queue.length = 0; };
    live.stopLoop();
    live.startLoop();
    want(live.running, 'the loop did not start');
    want(queue.length === 1, 'the loop asked for ' + queue.length + ' frames, not 1');
    const frame = queue.shift();
    fakeNow += 16;
    frame();
    want(queue.length === 1, 'the frame did not ask for the next one');
    live.stopLoop();
    want(!live.running, 'the loop is still running');
    want(queue.length === 0, 'a frame stayed queued after the loop stopped');
    delete global.requestAnimationFrame;
    delete global.cancelAnimationFrame;
});

check('closing takes the drawing and the loop with it', () => {
    const layer = live.field.layer;
    live.close(() => {});
    want(live.field === null, 'the field outlived the view');
    want(layer.destroyed, 'the game layer was left on the stage');
    want(!live.running, 'the loop is still running after a close');
    want(live.closed, 'the skill thinks it is still open');
});

check('the three version numbers agree', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(path.join(SKILL, 'package.json'), 'utf8'));
    want(manifest.version === screens.VERSION,
        'manifest.json says ' + manifest.version + ' and the face says ' + screens.VERSION);
    want(pkg.version === screens.VERSION,
        'package.json says ' + pkg.version + ' and the face says ' + screens.VERSION);
});

// The owner's decision, 2026-12-29: the skill is called Meteroids and nothing
// else. The manifest name is what BEacon and the robot's menu list it under, so
// a stray "Jibo" in front of it is a label on his face he did not ask for.
check('the menu entry is Meteroids, not Jibo Meteroids', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(path.join(SKILL, 'package.json'), 'utf8'));
    want(manifest.name === 'Meteroids', 'the menu says "' + manifest.name + '"');
    want(/^Meteroids$/.test(pkg.jibo.prompt), 'the package prompt says "' + pkg.jibo.prompt + '"');
    want(manifest.phrases.indexOf('meteroids') !== -1, 'the plain name is not a launch phrase');
});

// ---- the board's own rules -------------------------------------------------

check('the board keeps three, highest first, and a tie never gets in', () => {
    const kept = board.rows([
        { initials: 'bob', score: 300 },
        { initials: 'a c!', score: 900 },
        { initials: '', score: 100 },
        { initials: 'ZZZ', score: 0 },
        { initials: 'DEB', score: 600 }
    ]);
    want(kept.length === 3, 'the board kept ' + kept.length + ' rows');
    want(kept[0].initials === 'AC' && kept[0].score === 900, 'the top row is ' + JSON.stringify(kept[0]));
    want(kept[1].initials === 'DEB' && kept[2].initials === 'BOB', 'the order is ' + JSON.stringify(kept));
    want(!kept.some((r) => r.score === 0), 'a zero score made the board');
    want(kept.some((r) => r.initials === 'BOB'), 'a name was not uppercased: ' + JSON.stringify(kept));

    const full = { scores: kept, last: '' };
    want(board.qualifies(full, 301) === true, '300+ was refused a place on the board');
    want(board.qualifies(full, 300) === false, 'a tie with third place got in');
    want(board.qualifies(full, 299) === false, '299 got in');
    want(board.qualifies({ scores: [] }, 1) === true, 'the first point ever scored was refused');
    want(board.qualifies(full, 0) === false, 'a score of zero qualified');

    // A file from before the board existed is one number, and it comes back as
    // one unnamed row instead of throwing the best away.
    const old = board.load({ best: 1230 });
    want(old.scores.length === 1 && old.scores[0].score === 1230,
        'the old high score read back as ' + JSON.stringify(old.scores));
    want(old.scores[0].initials === '---', 'the old score was given a name: ' + old.scores[0].initials);
});

check('three letters, one finger: the tap walks, the stillness keeps', () => {
    want(board.clean('a c!') === 'AC', 'clean("a c!") is "' + board.clean('a c!') + '"');
    want(board.clean(null) === '', 'clean(null) is not empty');
    want(board.letters('AB').join('') === 'ABA', 'letters("AB") is "' + board.letters('AB').join('') + '"');
    want(board.points('42x') === 42, 'points("42x") is ' + board.points('42x'));
    want(board.points(-5) === 0, 'points(-5) is ' + board.points(-5));

    const start = board.open({ scores: [], last: 'JCH' }, 5000);
    want(board.word(start) === 'JCH', 'the last name was not remembered: ' + board.word(start));
    want(board.marks(start) === '[J]   C   H', 'the typing line is "' + board.marks(start) + '"');
    want(board.tap(start, 5016) === 'letter', 'a tap did not count as a letter');
    want(board.word(start) === 'KCH', 'the tap did not change the letter: ' + board.word(start));
    want(board.settle(start, 5100) === '', 'a letter was kept before the wait was over');
    want(start.at === 0, 'the caret moved before the wait was over');
    want(board.settle(start, 6300) === 'lock', 'the letter was not kept after a second of stillness');
    want(board.word(start) === 'KCH', 'keeping a letter changed it');

    // Z wraps to A, so every letter is reachable by tapping forward only.
    const wrap = { letters: ['Z', 'A', 'A'], at: 0, since: 0, done: false };
    board.tap(wrap, 10);
    want(board.word(wrap) === 'ZAA'.replace('Z', 'A'), 'Z did not wrap to A: ' + board.word(wrap));

    // The third letter is the end of the name, with no done button anywhere.
    const last = { letters: ['A', 'B', 'C'], at: 2, since: 0, done: false };
    want(board.settle(last, board.LOCK_MS + 1) === 'done', 'the third letter did not finish the name');
    want(last.done === true, 'the entry is not marked done');
});

check('a round below the board never asks for a name', () => {
    fs.mkdirSync(STORE, { recursive: true });
    fs.writeFileSync(path.join(STORE, 'score.json'), JSON.stringify({
        best: 900,
        scores: [{ initials: 'ACE', score: 900 }, { initials: 'BOB', score: 500 }, { initials: 'CID', score: 200 }],
        last: 'ACE'
    }));
    const skill = boot();
    const [, title, sub, , , b1, b2, b3] = labels(activeView);
    want(title === 'METEROIDS', 'the title says "' + title + '"');
    want(/HIGH SCORES/.test(sub), 'the title screen does not name the board: "' + sub + '"');
    want(b1 === 'ACE   00900' && b2 === 'BOB   00500' && b3 === 'CID   00200',
        'the title screen shows "' + b1 + '" / "' + b2 + '" / "' + b3 + '"');

    tapAt(640, 300);
    want(skill.state.status === 'playing', 'the round did not start: ' + skill.state.status);
    const said = calls.speech.length;
    want(endRound(skill, 100) === 'over', 'the round did not end: ' + skill.state.status);
    want(!skill.entry, 'a round below the third place still asked for a name');
    const [, over, overSub, overHint, initials] = labels(activeView);
    want(over === 'GAME OVER', 'the title says "' + over + '"');
    want(initials === '', 'the typing line is on the face: "' + initials + '"');
    want(/play again/.test(overHint), 'the hint says "' + overHint + '"');
    want(/Game over/.test(calls.speech[said]) && !/initials/i.test(calls.speech[said]),
        'he asked for a name anyway: "' + calls.speech[said] + '"');

    const saved = JSON.parse(fs.readFileSync(path.join(STORE, 'score.json'), 'utf8'));
    want(saved.scores.length === 3 && saved.scores[0].initials === 'ACE',
        'the board on disk changed: ' + JSON.stringify(saved.scores));
    want(saved.best === 900, 'the best on disk is ' + saved.best);
});

check('a swipe while a name is typed keeps the round instead of leaving', () => {
    fs.writeFileSync(path.join(STORE, 'score.json'), JSON.stringify({ best: 0, scores: [], last: '' }));
    const skill = boot();
    tapAt(640, 300);
    want(skill.state.status === 'playing', 'the round did not start');
    want(endRound(skill, 40) === 'over', 'the round did not end');
    want(!!skill.entry, 'no name is being typed');
    const name = board.word(skill.entry);

    const exits = calls.exits;
    const said = calls.speech.length;
    const what = flick();
    want(what === 'keep', 'a swipe during typing answered "' + what + '"');
    want(calls.exits === exits, 'a swipe during typing left the skill');
    want(skill.entry === null, 'the swipe threw the name away');
    want(/Saved/.test(String(calls.speech[said] || '')), 'he did not say the name was kept: "' + calls.speech[said] + '"');
    const [, title, , , initials] = labels(activeView);
    want(title === 'GAME OVER', 'the face says "' + title + '" instead of the board');
    want(initials === '', 'the typing line is still on the face');
    const saved = JSON.parse(fs.readFileSync(path.join(STORE, 'score.json'), 'utf8'));
    want(saved.scores.length === 1 && saved.scores[0].initials === name && saved.scores[0].score === 40,
        'the kept round is ' + JSON.stringify(saved.scores));
});

check('the board is on the title screen when he comes back', () => {
    const skill = boot();
    const [, title, sub, hint, initials, b1] = labels(activeView);
    want(title === 'METEROIDS', 'the title says "' + title + '"');
    want(/HIGH SCORES/.test(sub), 'the title screen does not name the board: "' + sub + '"');
    want(b1.indexOf('   00040') > 0, 'the board row reads "' + b1 + '"');
    want(initials === '', 'the typing line is on the title screen');
    want(/Touch to start/.test(hint), 'the hint says "' + hint + '"');
    want(skill.entry === null, 'the skill opened mid-name');
});

// The browser's WebAudio, as much of it as sound.js touches, with every sweep
// written down: the laser can be argued about without ears.
const AT = 3.5;

function fakeAudio(at) {
    const made = [];
    const T = at;                       // the clock the page's sounds are dated from

    function FakeContext() {
        this.currentTime = T;
        this.destination = { name: 'speaker' };
        this.made = made;
        this.state = 'suspended';      // what Chrome 53 hands back outside a gesture
        this.resumed = 0;
    }

    FakeContext.prototype.resume = function () {
        this.resumed++;
        this.state = 'running';
    };

    FakeContext.prototype.createOscillator = function () {
        const osc = { type: 'sine', from: null, ramps: [], stoppedAt: null, connected: false, gain: null };
        osc.frequency = {
            setValueAtTime(value) { osc.from = value; },
            exponentialRampToValueAtTime(value, when) { osc.ramps.push({ to: value, at: when - T }); },
        };
        osc.connect = function (target) { osc.connected = !!target; osc.gain = target; };
        osc.start = function () {};
        osc.stop = function (when) { osc.stoppedAt = when - T; };
        made.push(osc);
        return osc;
    };

    FakeContext.prototype.createGain = function () {
        const node = { volume: null, target: null };
        node.gain = {
            setValueAtTime(value) { node.volume = value; },
            exponentialRampToValueAtTime() {},
        };
        node.connect = function (target) { node.target = target; };
        return node;
    };

    return { Context: FakeContext, made };
}

check('a shot is the laser: a square falling three octaves in a tenth of a second', () => {
    const fake = fakeAudio(AT);
    global.AudioContext = fake.Context;
    const sound = require(path.join(SKILL, 'sound.js')).create(true);
    sound.shot();
    want(fake.made.length === 1, 'one shot made ' + fake.made.length + ' sounds');
    const osc = fake.made[0];
    want(osc.type === 'square', 'the laser is a ' + osc.type + ' wave');
    want(osc.connected, 'the oscillator was never connected, so a shot is silent');
    want(osc.gain && osc.gain.target, 'the gain was never connected to the speaker');
    want(osc.from >= 1000, 'the shot starts at ' + osc.from + ' Hz, which is not a laser');
    want(osc.ramps.length >= 2, 'the sweep is one straight glide, which reads as a beep, not a bweh');
    const last = osc.ramps[osc.ramps.length - 1];
    want(last.to <= 300, 'the shot lands on ' + last.to + ' Hz, which is not a drop');
    want(last.at <= 0.2, 'the drop takes ' + last.at + ' s, which is a siren, not a shot');
    want(osc.stoppedAt >= 0.07 && osc.stoppedAt <= 0.2, 'the shot lasts ' + osc.stoppedAt + ' s');
    sound.shot();
    want(fake.made.length === 2, 'a second shot made no sound of its own (no bweh-bweh)');
    want(sound.ctx.state === 'running', 'a suspended context was left asleep, so the laser is silent');
    want(sound.ctx.resumed >= 1, 'resume() was never called on the sleeping context');
    global.AudioContext = undefined;
});

// A page with no WebAudio but with media elements: the road the robot falls back
// to when the context will not wake. Every play() is written down.
function fakeElementAudio() {
    const played = [];
    function FakeAudio(uri) {
        this.uri = uri;
        this.volume = 1;
        this.currentTime = 0;
        this.play = () => { played.push(this.uri); return Promise.resolve(); };
    }
    return { Audio: FakeAudio, played };
}

check('with no WebAudio the zap comes out of an audio element', () => {
    const fake = fakeElementAudio();
    const hadCtor = global.AudioContext;
    const hadAudio = global.Audio;
    const hadBtoa = global.btoa;
    global.AudioContext = undefined;
    global.webkitAudioContext = undefined;
    global.Audio = fake.Audio;
    if (!global.btoa) global.btoa = (text) => Buffer.from(text, 'binary').toString('base64');
    delete require.cache[require.resolve(path.join(SKILL, 'sound.js'))];
    const sound = require(path.join(SKILL, 'sound.js')).create(true);
    sound.shot();
    sound.boom();
    want(fake.played.length === 2, 'two sounds made ' + fake.played.length + ' WAV players');
    want(/^data:audio\/wav;base64,UklGR/.test(fake.played[0]),
        'the player was handed "' + String(fake.played[0]).slice(0, 24) + '", not a WAV');
    want(fake.played[0] !== fake.played[1], 'the laser and the boom share one player, so a shot cuts the last one off');
    want(sound.report().elements === 2, 'the report says ' + sound.report().elements + ' elements');
    sound.close();
    global.AudioContext = hadCtor;
    global.Audio = hadAudio;
    if (!hadBtoa) delete global.btoa;
    delete require.cache[require.resolve(path.join(SKILL, 'sound.js'))];
});

check('a context that will not wake sends the note to the element instead', () => {
    const fake = fakeElementAudio();
    const hadCtor = global.AudioContext;
    const hadAudio = global.Audio;
    const hadBtoa = global.btoa;
    function Stuck() {
        this.state = 'suspended';
        this.currentTime = 0;
        this.destination = {};
        this.resume = () => {};                     // a resume that never lands
        this.createOscillator = () => { throw new Error('scheduled on a sleeping context'); };
        this.createGain = () => { throw new Error('scheduled on a sleeping context'); };
    }
    global.AudioContext = Stuck;
    global.Audio = fake.Audio;
    if (!global.btoa) global.btoa = (text) => Buffer.from(text, 'binary').toString('base64');
    delete require.cache[require.resolve(path.join(SKILL, 'sound.js'))];
    const sound = require(path.join(SKILL, 'sound.js')).create(true);
    sound.shot();
    sound.thump();
    want(fake.played.length === 2, 'a sleeping context swallowed the notes: ' + fake.played.length + ' played');
    want(sound.report().awake === false, 'the report calls a suspended context awake');
    sound.close();
    global.AudioContext = hadCtor;
    global.Audio = hadAudio;
    if (!hadBtoa) delete global.btoa;
    delete require.cache[require.resolve(path.join(SKILL, 'sound.js'))];
});

check('leaving the game closes the context', () => {
    let closed = 0;
    const hadCtor = global.AudioContext;
    function Ctor() {
        this.state = 'running';
        this.currentTime = 0;
        this.destination = {};
        this.close = () => { closed++; };
    }
    global.AudioContext = Ctor;
    delete require.cache[require.resolve(path.join(SKILL, 'sound.js'))];
    const sound = require(path.join(SKILL, 'sound.js')).create(true);
    sound.ready();
    sound.close();
    want(closed === 1, 'the context was closed ' + closed + ' times, not once');
    sound.close();
    want(closed === 1, 'a second close closed it again');
    global.AudioContext = hadCtor;
    delete require.cache[require.resolve(path.join(SKILL, 'sound.js'))];
});

check('the Arcade sounds switch is the settings file', () => {
    const SETTINGS = path.join(STORE, 'settings.json');
    fs.mkdirSync(STORE, { recursive: true });
    const had = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS, 'utf8') : null;
    fs.writeFileSync(SETTINGS, JSON.stringify({ sound: false }));
    want(live.reloadSettings() === false, 'a saved false was read as on');
    want(live.sound.on === false, 'the sound object stayed on');
    fs.writeFileSync(SETTINGS, JSON.stringify({ sound: true }));
    want(live.reloadSettings() === true, 'a saved true was read as off');
    fs.writeFileSync(SETTINGS, '{}');
    want(live.reloadSettings() === true, 'a file with no sound key turned the sounds off');
    fs.unlinkSync(SETTINGS);
    want(live.reloadSettings() === true, 'with no file at all the sounds are off');
    if (had !== null) fs.writeFileSync(SETTINGS, had);
});

check('with no audio on the robot the game still runs', () => {
    global.AudioContext = undefined;
    const sound = require(path.join(SKILL, 'sound.js')).create(true);
    sound.ready();
    sound.shot();
    sound.boom();
    sound.thump();
    const off = require(path.join(SKILL, 'sound.js')).create(false);
    off.shot();
    want(true, 'the sound module threw');
});

// The page the face is drawn in, as the skill finds it: listeners in the capture
// phase on the window, and a touch with the numbers on it.
function openPage() {
    const handlers = {};
    global.window = {
        innerHeight: 720,
        addEventListener(name, fn) { (handlers[name] = handlers[name] || []).push(fn); }
    };
    const fire = (name, point) => (handlers[name] || []).forEach((fn) => fn({
        type: name,
        changedTouches: [{ clientX: point.x, clientY: point.y }],
        clientX: point.x, clientY: point.y,
        preventDefault() {}
    }));
    return { fire: fire, close() { delete global.window; } };
}

check('one finger is one letter, because a touch arrives three times', () => {
    const page = openPage();
    try {
        const typed = boot();
        fakeNow += 1000;
        typed.state.status = 'over';
        typed.board = board.load(null);
        typed.entry = board.open(typed.board, fakeNow);
        typed.advance(0);
        const [, title, , , before] = labels(activeView);
        want(title === 'NEW HIGH SCORE', 'the face says "' + title + '" instead of asking for a name');
        want(before === '[A]   A   A', 'the initials line reads "' + before + '"');
        // One physical touch, delivered the way the robot delivers it: the plate's
        // own pointertap, the plate's older tap, then the framework's hit test.
        page.fire('touchstart', { x: 640, y: 500 });
        page.fire('touchend', { x: 640, y: 500 });
        tapAt(640, 500);
        tapAt(640, 500);
        tapAt(640, 500);
        let line = labels(activeView)[4];
        want(line === '[B]   A   A', 'one touch typed "' + line + '" instead of "[B]   A   A"');
        // Chrome echoes the touch as a mouse press, and that echo is reported as
        // yet another tap. It is the same finger, so it is no letter.
        fakeNow += 5;
        page.fire('mousedown', { x: 640, y: 500 });
        page.fire('mouseup', { x: 640, y: 500 });
        tapAt(640, 500);
        line = labels(activeView)[4];
        want(line === '[B]   A   A', 'the mouse echo typed a letter: "' + line + '"');
        // A fifth of a second later is still the same finger's echo: the robot
        // hands the face three deliveries of one touch and no press to tell them
        // apart, so the letters take one per TYPED_GAP and a person's next tap is
        // never that fast.
        fakeNow += 120;
        page.fire('touchstart', { x: 640, y: 500 });
        page.fire('touchend', { x: 640, y: 500 });
        tapAt(640, 500);
        line = labels(activeView)[4];
        want(line === '[B]   A   A', 'a tap inside the gap typed "' + line + '"');
        // Past the gap, a finger lifted and put down again is a second letter.
        fakeNow += 300;
        page.fire('touchstart', { x: 640, y: 500 });
        page.fire('touchend', { x: 640, y: 500 });
        tapAt(640, 500);
        line = labels(activeView)[4];
        want(line === '[C]   A   A', 'the second touch typed "' + line + '"');
        // The hold still keeps the letter and moves the caret on.
        hold(typed, 70);
        line = labels(activeView)[4];
        want(line === 'C   [A]   A', 'after the hold the line reads "' + line + '"');
        page.close();
    } catch (error) {
        page.close();
        throw error;
    }
});

check('a touch types one letter even when the page never sees the finger', () => {
    // What the robot did on 1.8.1: the face is not a touchscreen the browser
    // reports, so there is no press to number and the three deliveries of one
    // touch all reached the letters. No page events at all here - just the
    // framework's own hit test, fired three times, the way one finger arrives.
    const blind = boot();
    fakeNow += 1000;
    blind.state.status = 'over';
    blind.board = board.load(null);
    blind.entry = board.open(blind.board, fakeNow);
    blind.advance(0);
    want(labels(activeView)[4] === '[A]   A   A', 'the letters did not start at A');

    tapAt(640, 500);
    tapAt(640, 500);
    tapAt(640, 500);
    let line = labels(activeView)[4];
    want(line === '[B]   A   A', 'one blind touch typed "' + line + '"');
    want(blind.entry && blind.entry.letters[0] === 'B',
        'the entry holds "' + (blind.entry ? blind.entry.letters.join('') : 'nothing') + '"');

    // A real second tap, at the speed a person types, is still a letter.
    fakeNow += 400;
    tapAt(640, 500);
    tapAt(640, 500);
    tapAt(640, 500);
    line = labels(activeView)[4];
    want(line === '[C]   A   A', 'the second blind touch typed "' + line + '"');

    // The plate's own two copies are a desktop backstop, and a desktop is not a
    // robot: while a name is being typed they are not letters either, or a browser
    // report of one finger would still walk the letter on three times.
    fakeNow += 400;
    const plate = blind.plates[8];
    plate.fire('pointertap');
    plate.fire('tap');
    line = labels(activeView)[4];
    want(line === '[C]   A   A', 'the plate\'s own handlers typed "' + line + '"');
});

check('the plate still answers a desktop click on the title screen', () => {
    // Dropping the plate's own handlers while a name is typed must not drop them
    // everywhere: they are the only way a mouse can start a round.
    const desk = boot();
    fakeNow += 1000;
    desk.plates[8].fire('pointertap');
    want(desk.state.status === 'playing', 'a click on the title screen left it at ' + desk.state.status);
});

check('the name is not kept before a finger has touched the face', () => {
    // The robot says "Tap in your initials" out loud, and reaching out takes
    // longer than the hold. If the hold ran from the moment the screen appeared,
    // the name would save itself as AAA (or yesterday's) before he arrived, and
    // the screen he was reaching for would be gone - which reads exactly like a
    // face that will not take a name.
    const slow = boot();
    fakeNow += 1000;
    slow.state.status = 'over';
    slow.board = board.load(null);
    slow.entry = board.open(slow.board, fakeNow);
    slow.advance(0);
    const letters = slow.entry.letters.join('');
    hold(slow, 200);           // three and a bit seconds of nothing
    want(slow.entry !== null, 'the name was saved ' + (200 * 16) + ' ms after he was asked');
    want(slow.entry && slow.entry.letters.join('') === letters, 'the letters moved on their own');
    want(labels(activeView)[4].indexOf('[') === 0, 'the caret left the first letter with no touch');

    // And a touch starts the clock: the hold then behaves as it always did.
    tapAt(640, 500);
    want(slow.entry && slow.entry.started === true, 'the touch did not start the entry');
    hold(slow, 70);
    want(labels(activeView)[4] === 'B   [A]   A', 'after the hold the line reads "' + labels(activeView)[4] + '"');
});

check('a swipe is not a tap, and the tap it drags along with it is dropped', () => {
    const page = openPage();
    try {
        const round = boot();
        fakeNow += 1000;
        tapAt(640, 300);
        want(round.state.status === 'playing', 'the round did not start');
        // A thumb from the middle of his face down towards the bottom: the press
        // travelled, so the page calls the swipe itself as well as the framework.
        page.fire('touchstart', { x: 640, y: 240 });
        page.fire('touchmove', { x: 642, y: 300 });
        page.fire('touchmove', { x: 644, y: 360 });
        page.fire('touchend', { x: 646, y: 420 });
        want(round.press.moved === true, 'the page did not see the press travel');
        want(round.paused === true, 'a drag down the page did not pause the round');
        // The browser reports a tap at the end of the flick as well as the flick.
        fakeNow += 60;
        want(tapAt(640, 500) === '', 'the tap under the swipe was taken as a tap');
        want(round.paused === true, 'the tap under the swipe resumed the round');
        want(round.closed === false, 'the tap under the swipe threw the round away');
        // The same tap again, past the swipe's own guard: the press it belongs to
        // still travelled, and that is what says it is not a tap.
        fakeNow += 300;
        want(tapAt(640, 500) === '', 'a tap 360 ms after the swipe was taken as a tap');
        want(round.paused === true, 'the tap a moment after the swipe resumed the round');
        // A still finger a moment later is a tap again, and picks the round up.
        fakeNow += game.OVER_GAP;
        page.fire('touchstart', { x: 640, y: 500 });
        page.fire('touchend', { x: 640, y: 500 });
        tapAt(640, 500);
        want(round.paused === false, 'a still finger did not resume the round');
        want(round.state.status === 'playing', 'the round is ' + round.state.status + ' after resuming');
        page.close();
    } catch (error) {
        page.close();
        throw error;
    }
});

// ---- 1.9.0: the name comes from the robot's own list ----------------------
//
// The face never was a keyboard. The robot already keeps the people in his loop
// - first name, last name - so the initials are read off that list, and the only
// question left is which of them just played.

const who = require(path.join(SKILL, 'who.js'));

function emptyBoard() {
    fs.mkdirSync(STORE, { recursive: true });
    fs.writeFileSync(path.join(STORE, 'score.json'),
        JSON.stringify({ best: 0, scores: [], last: '' }));
}

function readBoard() {
    return JSON.parse(fs.readFileSync(path.join(STORE, 'score.json'), 'utf8'));
}

check('who: two letters off a real name, and the owner first', () => {
    want(typeof who.initials === 'function', 'who.js has no initials()');
    want(typeof who.read === 'function', 'who.js has no read()');
    want(who.initials('Christopher', 'Hamilton') === 'CH',
        'initials of Christopher Hamilton is "' + who.initials('Christopher', 'Hamilton') + '"');
    want(who.initials('  jibo ', 'hiss') === 'JH',
        'initials did not tidy the spacing: "' + who.initials('  jibo ', 'hiss') + '"');
    // A half name is no name: one letter on a board is a worse guess than asking.
    want(who.initials('Christopher', '') === '', 'a first name alone gave "' + who.initials('Christopher', '') + '"');
    want(who.initials(null, undefined) === '', 'nothing at all gave "' + who.initials(null, undefined) + '"');

    const owner = loopNode('Christopher', 'Hamilton', 'u1');
    const other = loopNode('Dana', 'Reyes', 'u2');
    const himself = loopNode('Jibo', 'Robot', 'root', { jibo: true });
    const made = who.person(owner, true);
    want(made && made.initials === 'CH', 'the owner came out as ' + JSON.stringify(made));
    want(made && made.name === 'CHRISTOPHER', 'the row under the initials says "' + (made && made.name) + '"');
    want(who.person(himself, false) === null, 'the robot put himself on the board');
    want(who.person(loopNode('Jibo', '', 'u3'), false) === null, 'a person with one name was offered');

    const sorted = who.order([who.person(other, false), who.person(owner, true)]);
    want(sorted.length === 2 && sorted[0].initials === 'CH',
        'the owner is not first: ' + sorted.map((one) => one.initials).join(','));
    const crowded = [other, owner, loopNode('Ann', 'Bell', 'u4'), loopNode('Cal', 'Dee', 'u5')]
        .map((node) => who.person(node, false));
    want(who.order(crowded).length === who.MAX,
        'the face was offered more rows than it has room for');

    // Nobody enrolled is not a failure: the face has to be able to say so.
    let answer = null;
    who.read(null, (error, people) => { answer = { error: error, people: people }; });
    want(answer && answer.people.length === 0, 'a missing knowledge base answered ' + JSON.stringify(answer));

    answer = null;
    who.read(loopKb([other, owner], 'u1'), (error, people) => { answer = { error: error, people: people }; });
    want(answer && answer.people.length === 2, 'the loop read back as ' + JSON.stringify(answer));
    want(answer.people[0].initials === 'CH', 'the loop came back in the wrong order: ' + answer.people.map((one) => one.initials).join(','));
});

check('his initials come from the robot, so a good round files itself', () => {
    emptyBoard();
    loopPeople = [loopNode('Christopher', 'Hamilton', 'u1')];
    loopOwner = 'u1';
    jibo.kb = loopKb(loopPeople, loopOwner);

    const skill = boot();
    tapAt(640, 300);
    want(skill.state.status === 'playing', 'the round did not start: ' + skill.state.status);
    const said = calls.speech.length;
    want(endRound(skill, 70) === 'over', 'the round did not end: ' + skill.state.status);

    // No touch, no letters: the name was already on the robot.
    want(skill.entry === null, 'the keyboard opened with a name sitting on the robot');
    want(skill.pick === null, 'the face asked which person it was when there is only one');
    const [, title, sub, , initials, b1] = labels(activeView);
    want(title === 'GAME OVER', 'the title says "' + title + '" instead of the board');
    want(/SCORE 00070/.test(sub), 'the line under it says "' + sub + '"');
    want(initials === '', 'the typing line is on the face: "' + initials + '"');
    want(b1 === screens.row({ initials: 'CH', score: 70 }),
        'the board shows "' + b1 + '" instead of "' + screens.row({ initials: 'CH', score: 70 }) + '"');

    const saved = readBoard();
    want(saved.scores.length === 1, 'the disk holds ' + saved.scores.length + ' rows');
    want(saved.scores[0].initials === 'CH', 'the row on disk is named "' + saved.scores[0].initials + '"');
    want(saved.scores[0].score === 70, 'the row on disk holds ' + saved.scores[0].score);
    // The score first, then the name: two things, in that order.
    want(calls.speech.length === said + 2, 'he said ' + (calls.speech.length - said) + ' things at the end of a round');
    want(/Game over/.test(calls.speech[said]), 'he said "' + calls.speech[said] + '"');
    want(/CHRISTOPHER/.test(String(calls.speech[said + 1] || '')),
        'he did not say whose round it was: "' + calls.speech[said + 1] + '"');
});

check('with more than one person the face asks which, and files nothing on its own', () => {
    emptyBoard();
    loopPeople = [loopNode('Dana', 'Reyes', 'u2'), loopNode('Christopher', 'Hamilton', 'u1')];
    loopOwner = 'u1';
    jibo.kb = loopKb(loopPeople, loopOwner);

    const skill = boot();
    tapAt(640, 300);
    want(endRound(skill, 80) === 'over', 'the round did not end');
    want(!!skill.pick, 'the face did not ask which person just played');
    want(skill.entry === null, 'the keyboard opened instead of the question');

    const [, title, sub, hint, initials, , , , leave, n1, n2, n3, n4] = labels(activeView);
    want(title === 'NEW HIGH SCORE', 'the title says "' + title + '"');
    want(sub === 'SCORE ' + screens.pad(80), 'the line under it says "' + sub + '"');
    want(initials === '', 'the typing line is on the face too: "' + initials + '"');
    want(/Tap the name/.test(hint), 'the hint says "' + hint + '"');
    want(leave === 'LEAVE', 'the way out is missing while the question is up');
    // The owner first, even though the loop named him second: the odds are he is
    // the one holding the controller.
    want(/^CH\s+CHRISTOPHER$/.test(n1), 'the first row is "' + n1 + '"');
    want(/^DR\s+DANA$/.test(n2), 'the second row is "' + n2 + '"');
    // The rows are filled with no holes: the way back to letters sits directly
    // under the last name, not at the bottom of the screen with a blank between.
    want(n3 === 'TYPE MY OWN', 'the row after the last name is "' + n3 + '"');
    want(n4 === '', 'a fourth row with two people in the loop: "' + n4 + '"');

    // A name that lands on the board without a finger is the fault 1.8.x was
    // answering, so the question waits as long as it has to.
    hold(skill, 1400);
    want(!!skill.pick, 'the question gave up after ' + (1400 * 16 / 1000).toFixed(1) + ' s');
    let saved = readBoard();
    want(saved.scores.length === 0, 'a row was written before a finger touched the face');
    want(saved.best === 0, 'the best on disk is ' + saved.best);

    // The second row, tapped where a person would put a finger.
    const what = tapAt(640, 511);
    want(what === 'DR', 'a tap on the second name answered "' + what + '"');
    want(skill.pick === null, 'the question is still up after it was answered');
    const b1 = labels(activeView)[5];
    want(b1 === screens.row({ initials: 'DR', score: 80 }),
        'the board shows "' + b1 + '" after the tap');
    saved = readBoard();
    want(saved.scores.length === 1 && saved.scores[0].initials === 'DR',
        'the disk holds ' + JSON.stringify(saved.scores));
});

check('the row after the last name is the way back to the keyboard', () => {
    emptyBoard();
    loopPeople = [loopNode('Christopher', 'Hamilton', 'u1'), loopNode('Dana', 'Reyes', 'u2')];
    loopOwner = 'u1';
    jibo.kb = loopKb(loopPeople, loopOwner);

    const skill = boot();
    tapAt(640, 300);
    want(endRound(skill, 90) === 'over', 'the round did not end');
    want(!!skill.pick, 'the face did not ask which person played');
    // Two names, so the way back to letters is the third row down.
    want(labels(activeView)[11] === 'TYPE MY OWN', 'the third row is "' + labels(activeView)[11] + '"');
    const what = tapAt(640, 424 + 2 * 58 + 29);
    want(what === 'type', 'the third row answered "' + what + '"');
    want(skill.pick === null, 'the question is still up');
    want(!!skill.entry, 'the keyboard did not open');
    const [, title, , , initials] = labels(activeView);
    want(title === 'NEW HIGH SCORE', 'the title says "' + title + '"');
    want(initials.indexOf('[') >= 0, 'the typing line says "' + initials + '", with no letter to change');
    want(readBoard().scores.length === 0, 'a row was written by asking for the keyboard');
});

check('a robot with nobody in its loop still asks the old way', () => {
    emptyBoard();
    jibo.kb = loopKb([], null);
    let skill = boot();
    tapAt(640, 300);
    want(endRound(skill, 55) === 'over', 'the round did not end');
    want(!!skill.entry, 'an empty loop left the face with no way to take a name');
    want(skill.pick === null, 'the face offered a picker with nobody in it');
    want(labels(activeView)[4].indexOf('[') >= 0, 'the typing line never appeared');

    // The same with no knowledge base at all, which is a robot still coming up.
    emptyBoard();
    jibo.kb = null;
    skill = boot();
    tapAt(640, 300);
    want(endRound(skill, 56) === 'over', 'the round did not end');
    want(!!skill.entry, 'a missing knowledge base left the face with no way to take a name');
});

check('a loop that never answers still asks the old way, on its own clock', () => {
    emptyBoard();
    // The service is up but silent: no callback ever comes back.
    jibo.kb = { loop: { loadRoot() {}, loadLoop() {} } };
    const skill = boot();
    tapAt(640, 300);
    want(skill.state.status === 'playing', 'the round did not start');

    // The harness never turns the event loop, so the guard's clock is caught here
    // and run by hand - which is exactly what the robot's loop would do.
    const realSet = global.setTimeout;
    const armed = [];
    let ended = '';
    global.setTimeout = (fn, ms) => { armed.push({ fn: fn, ms: ms }); return { guard: true }; };
    try { ended = endRound(skill, 60); } finally { global.setTimeout = realSet; }

    want(ended === 'over', 'the round did not end');
    want(skill.entry === null, 'the face opened the keyboard without waiting for the loop');
    want(armed.length === 1, 'the wait set ' + armed.length + ' clocks, not one');
    want(armed[0].ms === 1500, 'the wait is ' + armed[0].ms + ' ms, not 1500');
    armed[0].fn();
    want(!!skill.entry, 'the clock ran out and the face still said nothing');
    want(labels(activeView)[4].indexOf('[') >= 0, 'the clock ran out and the typing line is not there');
});

check('with no name being picked the rows are not targets, so that strip is still the gun', () => {
    emptyBoard();
    loopPeople = [loopNode('Christopher', 'Hamilton', 'u1'), loopNode('Dana', 'Reyes', 'u2')];
    loopOwner = 'u1';
    jibo.kb = loopKb(loopPeople, loopOwner);
    const skill = boot();
    tapAt(640, 300);
    want(skill.state.status === 'playing', 'the round did not start');
    // The middle of where row two sits, while a round is running.
    const what = tapAt(640, 511);
    want(what === 'aim' || what === 'shot',
        'a touch where the name rows sit answered "' + what + '" instead of reaching the gun');
    want(skill.pick === null, 'a name question opened during a round');
    want(skill.entry === null, 'the keyboard opened during a round');
});

// ---- report --------------------------------------------------------------

console.log('');
if (failures.length) {
    failures.forEach((line) => console.log('  ' + line));
    console.log(passed + ' passed, ' + failures.length + ' failed');
    process.exitCode = 1;
} else {
    console.log(passed + ' passed, 0 failed');
}
