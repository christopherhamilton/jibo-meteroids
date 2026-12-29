'use strict';

// The pixels: white wireframe on black, the way the machine drew it in 1979.
// Nothing here decides anything - it reads the game state and puts it on the
// stage, and it owns every object it makes so the next game starts clean.

var WIDTH = 1280;
var HEIGHT = 720;

var WHITE = 0xffffff;
var LINE = 3;

var SHARDS = 44;
var SHARD_MS = 620;

// How much of the sky is left when a round is paused: enough to see where the
// rocks were, faded enough that the pause words read over them.
var PAUSE_DIM = 0.35;

// Irregular polygons, made once from a seed so a rock looks the same from frame
// to frame and from one wave to the next. Radius 1: the rock's own size scales
// it at draw time.
//
// Several outlines per size, and they are not one silhouette at three radii: the
// corner count and the lumpiness change together, so a wave holds jagged chunks
// and near-round boulders and no two are drawn from the same outline. The count
// has to match game.SHAPE_COUNT exactly - a shape index past the end of this
// array draws nothing and the rock disappears.
var SHAPE_COUNT = require('./game').SHAPE_COUNT;

// Few corners and a wide wobble is a jagged chunk; many corners and a narrow
// wobble is nearly round. Both are in the sky at the same time.
var CORNERS = [7, 9, 6, 11, 8, 10];
var LUMPY = [[0.64, 1.16], [0.80, 1.10], [0.70, 1.22], [0.86, 1.06], [0.60, 1.18], [0.74, 1.14]];

function polygon(count, seed, lo, hi) {
    var out = [];
    var at = seed;
    for (var i = 0; i < count; i++) {
        at = (at * 16807) % 2147483647;
        var wob = at / 2147483647;
        var wobble = lo + wob * (hi - lo);
        var angle = (i / count) * 6.283185307 - 0.3 + (wob - 0.5) * 0.16;
        out.push({ x: Math.cos(angle) * wobble, y: Math.sin(angle) * wobble });
    }
    return out;
}

function buildShapes() {
    var out = {};
    [3, 2, 1].forEach(function (size) {
        out[size] = [];
        for (var v = 0; v < SHAPE_COUNT; v++) {
            var corners = CORNERS[(v + size) % CORNERS.length];
            var band = LUMPY[(v * 3 + size) % LUMPY.length];
            out[size].push(polygon(corners, size * 7919 + v * 104729, band[0], band[1]));
        }
    });
    return out;
}

var SHAPES = buildShapes();

function drawRock(rock) {
    var PIXI = global.PIXI;
    var points = SHAPES[rock.size][rock.shape % SHAPE_COUNT];
    var gfx = new PIXI.Graphics();
    gfx.lineStyle(LINE, WHITE, 1);
    gfx.moveTo(points[0].x * rock.r, points[0].y * rock.r);
    for (var i = 1; i < points.length; i++) {
        gfx.lineTo(points[i].x * rock.r, points[i].y * rock.r);
    }
    gfx.lineTo(points[0].x * rock.r, points[0].y * rock.r);
    gfx.x = rock.x;
    gfx.y = rock.y;
    gfx.rotation = rock.rot;
    return gfx;
}

function drawShip(scale) {
    var PIXI = global.PIXI;
    var gfx = new PIXI.Graphics();
    gfx.lineStyle(LINE, WHITE, 1);
    gfx.moveTo(26 * scale, 0);
    gfx.lineTo(-16 * scale, 15 * scale);
    gfx.lineTo(-8 * scale, 0);
    gfx.lineTo(-16 * scale, -15 * scale);
    gfx.lineTo(26 * scale, 0);
    return gfx;
}

function drawShot() {
    var PIXI = global.PIXI;
    var gfx = new PIXI.Graphics();
    gfx.beginFill(WHITE, 1);
    gfx.drawCircle(0, 0, 3.5);
    gfx.endFill();
    return gfx;
}

// Four corner marks around the rock the finger picked. The gun follows one rock at
// a time, and a rock you chose three seconds ago is not something to remember -
// the mark says which one the next touch will shoot.
function drawAim() {
    var PIXI = global.PIXI;
    var gfx = new PIXI.Graphics();
    var r = 30;
    var arm = 12;
    gfx.lineStyle(3, WHITE, 0.65);
    var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (var i = 0; i < 4; i++) {
        var sx = corners[i][0];
        var sy = corners[i][1];
        gfx.moveTo(sx * r, sy * (r - arm));
        gfx.lineTo(sx * r, sy * r);
        gfx.lineTo(sx * (r - arm), sy * r);
    }
    return gfx;
}

function drawShard() {
    var PIXI = global.PIXI;
    var gfx = new PIXI.Graphics();
    gfx.beginFill(WHITE, 1);
    gfx.drawRect(-1.5, -1.5, 3, 3);
    gfx.endFill();
    return gfx;
}

// Everything the field owns goes under the words: the caller puts this layer in
// at depth 1, so the score and the title are always readable over the rocks.
function create(stage) {
    var PIXI = global.PIXI;
    var layer = new PIXI.Container();
    stage.addChildAt(layer, 1);

    var field = {
        layer: layer,
        rocks: {},
        shots: {},
        shards: [],
        ship: drawShip(1),
        aim: drawAim(),
        lives: [],
        shake: 0
    };
    field.aim.visible = false;
    if (!field.aim.scale) field.aim.scale = { x: 1, y: 1 };
    layer.addChild(field.aim);
    layer.addChild(field.ship);
    for (var i = 0; i < 5; i++) {
        var life = drawShip(0.55);
        life.x = 74 + i * 34;
        life.y = 100;
        life.visible = false;
        layer.addChild(life);
        field.lives.push(life);
    }
    for (var s = 0; s < SHARDS; s++) {
        var shard = { gfx: drawShard(), x: 0, y: 0, vx: 0, vy: 0, until: 0, live: false };
        shard.gfx.visible = false;
        layer.addChild(shard.gfx);
        field.shards.push(shard);
    }
    return field;
}

function destroy(field) {
    if (!field) return;
    var i;
    for (i in field.rocks) kill(field, field.rocks, i);
    for (i in field.shots) kill(field, field.shots, i);
    field.rocks = {};
    field.shots = {};
    try { if (field.layer && field.layer.parent) field.layer.parent.removeChild(field.layer); } catch (error) { /* gone */ }
    try { field.layer.destroy(); } catch (error) { /* gone */ }
}

function kill(field, book, id) {
    var gfx = book[id];
    delete book[id];
    if (!gfx) return;
    try { field.layer.removeChild(gfx); } catch (error) { /* gone */ }
    try { gfx.destroy(); } catch (error) { /* gone */ }
}

// Where the bits of a break go. Pure, so the preview draws the same ring the
// robot does instead of a picture of what a break might look like.
function spray(x, y, size) {
    var count = size > 40 ? 12 : (size > 24 ? 8 : 5);
    var out = [];
    for (var i = 0; i < count; i++) {
        var angle = (i / count) * 6.283185307 + (size % 7) * 0.21;
        var speed = 90 + (size % 5) * 26;
        out.push({ x: x, y: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
    }
    return out;
}

// A break: square bits that live for half a second. Reused from the pool, so a
// long game never makes a new object.
function burst(field, x, y, size) {
    if (!field) return;
    var bits = spray(x, y, size);
    var made = 0;
    for (var i = 0; i < field.shards.length && made < bits.length; i++) {
        var shard = field.shards[i];
        if (shard.live) continue;
        var bit = bits[made];
        shard.x = bit.x;
        shard.y = bit.y;
        shard.vx = bit.vx;
        shard.vy = bit.vy;
        shard.left = SHARD_MS;
        shard.live = true;
        shard.gfx.visible = true;
        shard.gfx.x = bit.x;
        shard.gfx.y = bit.y;
        made++;
    }
    field.shake = 1;
}

function step(field, dt) {
    if (!field) return;
    var secs = Math.min(dt, 60) / 1000;
    for (var i = 0; i < field.shards.length; i++) {
        var shard = field.shards[i];
        if (!shard.live) continue;
        shard.left -= dt;
        if (shard.left <= 0) {
            shard.live = false;
            shard.gfx.visible = false;
            continue;
        }
        shard.x += shard.vx * secs;
        shard.y += shard.vy * secs;
        shard.gfx.x = shard.x;
        shard.gfx.y = shard.y;
        shard.gfx.alpha = Math.min(1, shard.left / (SHARD_MS * 0.5));
    }
    if (field.shake > 0) field.shake = Math.max(0, field.shake - dt / 220);
}

function sync(field, g, now) {
    if (!field) return;

    var seen = {};
    var i;
    for (i = 0; i < g.rocks.length; i++) {
        var rock = g.rocks[i];
        var gfx = field.rocks[rock.id];
        if (!gfx) {
            gfx = drawRock(rock);
            field.rocks[rock.id] = gfx;
            field.layer.addChild(gfx);
        }
        gfx.x = rock.x;
        gfx.y = rock.y;
        gfx.rotation = rock.rot;
        seen[rock.id] = true;
    }
    for (i in field.rocks) {
        if (!seen[i]) kill(field, field.rocks, i);
    }

    var flying = {};
    for (i = 0; i < g.shots.length; i++) {
        var shot = g.shots[i];
        var dot = field.shots[shot.id];
        if (!dot) {
            dot = drawShot();
            field.shots[shot.id] = dot;
            field.layer.addChild(dot);
        }
        dot.x = shot.x;
        dot.y = shot.y;
        flying[shot.id] = true;
    }
    for (i in field.shots) {
        if (!flying[i]) kill(field, field.shots, i);
    }

    // The rock the gun is on gets the corner marks, so the choice is on the face
    // and not in the player's head. Nothing chosen, nothing marked.
    var aim = field.aim;
    var chosen = g.ship.target;
    var marked = null;
    if (chosen && g.status === 'playing') {
        for (i = 0; i < g.rocks.length; i++) {
            if (g.rocks[i] === chosen) { marked = chosen; break; }
        }
    }
    if (marked) {
        aim.visible = true;
        aim.x = marked.x;
        aim.y = marked.y;
        aim.rotation = marked.rot;
        var scale = (marked.r + 12) / 30;
        aim.scale.x = scale;
        aim.scale.y = scale;
    } else {
        aim.visible = false;
    }

    var ship = field.ship;
    ship.x = g.ship.x;
    ship.y = g.ship.y;
    ship.rotation = g.ship.angle;
    ship.visible = g.status !== 'over';
    if (now < g.invulnUntil && g.status === 'playing') {
        ship.alpha = Math.floor(now / 130) % 2 ? 0.2 : 1;
    } else {
        ship.alpha = 1;
    }

    for (i = 0; i < field.lives.length; i++) {
        field.lives[i].visible = i < g.lives;
    }

    // The whole field kicks once when something breaks, then settles.
    if (field.shake > 0) {
        field.layer.x = Math.round((field.shake * 7) * ((now % 3) - 1));
        field.layer.y = Math.round((field.shake * 5) * ((now % 2) ? 1 : -1));
    } else if (field.layer.x || field.layer.y) {
        field.layer.x = 0;
        field.layer.y = 0;
    }
}

module.exports = {
    WIDTH: WIDTH,
    HEIGHT: HEIGHT,
    create: create,
    destroy: destroy,
    burst: burst,
    spray: spray,
    SHARD_MS: SHARD_MS,
    step: step,
    sync: sync,
    SHAPES: SHAPES,
    SHAPE_COUNT: SHAPE_COUNT,
    PAUSE_DIM: PAUSE_DIM
};
