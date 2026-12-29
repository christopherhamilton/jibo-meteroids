'use strict';

// Plays whole games through game.js with stand-ins for people, and prints what each
// wave asked of them. The point is the shape of the difficulty curve, not a score.
//
//   node tools/playtest.js            40 games of each player
//   node tools/playtest.js 200        more games, steadier medians
//
// Two touches per rock: the one that gives the gun a new direction only points
// it, the next one fires along the barrel wherever it has got to. So a bot is a
// rhythm plus a habit. A casual thumb at about twice a second that gets
// distracted (it taps once and the gun swings; it taps again and may still be
// swinging), an intent one at four, a third that keeps touching the column
// beside the rock it meant, and two that have learned to tap twice on the same
// rock - the pair is short when the player is watching, long when they are not.
// The shorter the pair, the more often the second touch lands on a barrel that
// has arrived, which is the whole skill of the game.

const path = require('path');
const game = require(path.join(__dirname, '..', 'meteroids', 'game.js'));

const GAMES = Number(process.argv[2] || 40);
const DT = 1000 / 60;
const LIMIT = 8 * 60 * 1000;          // nobody plays for ten minutes; stop there

const PLAYERS = [
    { name: 'casual  (~2 taps/s)', mean: 520, fumble: 0.04, pause: 0.03 },
    { name: 'intent  (~4 taps/s)', mean: 240, fumble: 0.02, pause: 0.01 },
    { name: 'slipping (~2 taps/s)', mean: 520, fumble: 0.04, pause: 0.03, slip: 0.5 },
    { name: 'pair  (150 ms)', mean: 520, fumble: 0.04, pause: 0.03, pair: 150 },
    { name: 'pair, careless (400 ms)', mean: 520, fumble: 0.04, pause: 0.03, pair: 400 }
];

let seed = 424242;
function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

function nearestRock(g) {
    let best = null;
    let bestAt = 0;
    for (const rock of g.rocks) {
        const dx = rock.x - g.ship.x;
        const dy = rock.y - g.ship.y;
        const at = dx * dx + dy * dy;
        if (!best || at < bestAt) { best = rock; bestAt = at; }
    }
    return best;
}

function nextGap(p) {
    if (rnd() < p.fumble) return 700 + rnd() * 500;      // hit the wrong part of the face
    if (rnd() < p.pause) return 1200 + rnd() * 900;      // looked away
    return Math.max(110, p.mean * (0.55 + rnd() * 0.9));
}

function play(player, seedValue) {
    const g = game.create({ seed: seedValue });
    let now = 1000;
    game.startGame(g, now);

    const waves = [];
    let sinceTap = 0;
    let pending = 0;          // when the second touch of a pair is due
    let waveStart = now;
    let waveHits = 0;
    let lastWave = g.wave;
    let closest = Infinity;
    let lives = g.lives;

    while (g.status === 'playing' && now - 1000 < LIMIT) {
        sinceTap += DT;
        if (pending && now >= pending) {
            // The second touch of a pair: same rock, wherever it has drifted to,
            // which is where a person who is watching would put it.
            pending = 0;
            if (g.rocks.length) {
                const shot = g.ship.target && g.rocks.indexOf(g.ship.target) > -1
                    ? g.ship.target : nearestRock(g);
                game.tap(g, now, shot.x);
            }
        } else if (g.rocks.length && sinceTap >= nextGap(player)) {
            sinceTap = 0;
            // The rock a player goes for without thinking: the nearest one. A
            // slipping thumb lands a column or two beside it and shoots whatever
            // is there instead, which is the miss this game is made of.
            const x = nearestRock(g).x;
            const wrong = player.slip && rnd() < player.slip
                ? (rnd() < 0.5 ? -160 : 160) : 0;
            const what = game.tap(g, now, x + wrong);
            if (what === 'aim' && player.pair) pending = now + player.pair;
        }
        game.step(g, DT, now);

        for (const rock of g.rocks) {
            const dx = rock.x - g.ship.x;
            const dy = rock.y - g.ship.y;
            const at = Math.sqrt(dx * dx + dy * dy) - rock.r;
            if (at < closest) closest = at;
        }

        for (const e of game.take(g)) {
            if (e.type === 'boom') waveHits++;
            if (e.type === 'hurt') lives = e.lives;
            if (e.type === 'wave' && e.n > lastWave) {
                waves.push({ n: lastWave, hits: waveHits, seconds: (now - waveStart) / 1000,
                    lives: g.lives, closest: closest, died: e.type === 'hurt' });
                waveHits = 0;
                closest = Infinity;
                waveStart = now;
                lastWave = e.n;
            }
        }
        now += DT;
    }
    waves.push({ n: lastWave, hits: waveHits, seconds: (now - waveStart) / 1000,
        lives: g.lives, closest: closest });
    return { waves, score: g.score, wave: g.wave, lives: g.lives,
        dead: g.status !== 'playing', seconds: (now - 1000) / 1000 };
}

function median(list) {
    const sorted = list.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
}

function report(player) {
    const runs = [];
    for (let i = 0; i < GAMES; i++) runs.push(play(player, 9001 + i * 7919));

    const byWave = new Map();
    for (const run of runs) {
        for (const w of run.waves) {
            if (!byWave.has(w.n)) byWave.set(w.n, []);
            byWave.get(w.n).push(w);
        }
    }

    console.log('');
    console.log('=== ' + player.name + ' — ' + GAMES + ' games ===');
    console.log('');
    console.log('wave  played   seconds (med)   hits (med)   closest rock (med)   lives after');
    const top = Math.max(...runs.map((r) => r.wave));
    for (let n = 1; n <= Math.min(top, 12); n++) {
        const list = byWave.get(n) || [];
        if (!list.length) continue;
        console.log([
            String(n).padStart(4),
            String(list.length).padStart(7),
            median(list.map((w) => w.seconds)).toFixed(1).padStart(14),
            median(list.map((w) => w.hits)).toFixed(0).padStart(12),
            Math.max(-40, median(list.map((w) => w.closest))).toFixed(0).padStart(20),
            median(list.map((w) => w.lives)).toFixed(0).padStart(12)
        ].join('  '));
    }
    if (top > 12) console.log('   … waves 13–' + top + ' played by a few runs only');

    const died = runs.filter((r) => r.dead).length;
    console.log('');
    console.log('died in ' + died + ' of ' + GAMES + ' games' +
        (died ? '' : '  (every game hit the ' + (LIMIT / 60000) + '-minute stop, still alive)'));
    console.log('last wave: worst ' + Math.min(...runs.map((r) => r.wave)) +
        ', median ' + median(runs.map((r) => r.wave)) +
        ', best ' + Math.max(...runs.map((r) => r.wave)));
    console.log('score:     worst ' + Math.min(...runs.map((r) => r.score)) +
        ', median ' + median(runs.map((r) => r.score)) +
        ', best ' + Math.max(...runs.map((r) => r.score)));
    console.log('game length: median ' + median(runs.map((r) => r.seconds)).toFixed(0) + ' s');
}

if (process.argv.indexOf('--json') > -1) {
    const out = {};
    for (const player of PLAYERS) {
        const runs = [];
        for (let i = 0; i < GAMES; i++) runs.push(play(player, 9001 + i * 7919));
        const byWave = {};
        for (const run of runs) {
            for (const w of run.waves) {
                if (!byWave[w.n]) byWave[w.n] = { seconds: [], hits: [], closest: [], lives: [], played: 0 };
                byWave[w.n].seconds.push(w.seconds);
                byWave[w.n].hits.push(w.hits);
                byWave[w.n].closest.push(w.closest);
                byWave[w.n].lives.push(w.lives);
                byWave[w.n].played++;
            }
        }
        out[player.name] = Object.keys(byWave).map((n) => ({
            wave: Number(n),
            played: byWave[n].played,
            seconds: median(byWave[n].seconds),
            hits: median(byWave[n].hits),
            closest: Math.max(-40, median(byWave[n].closest)),
            lives: median(byWave[n].lives)
        }));
    }
    console.log(JSON.stringify(out));
    process.exit(0);
}

for (const player of PLAYERS) report(player);
console.log('');
