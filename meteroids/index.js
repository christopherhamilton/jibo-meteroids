'use strict';

// Jibo Meteroids: the 1979 machine, as much of it as a face and one finger can
// carry. He sits at the bottom of the screen and the rocks come down at him;
// every touch fires at the nearest one, and what is left of a rock flies on its
// own. The game itself is game.js (plain numbers), the drawing is field.js, and
// this file is the stage, the loop and the taps.
//
// Runtime is Node 6 + Chrome 53: CommonJS, ES2015, no async/await.

var fs = require('fs');

var jibo = require('jibo');
var BeSkill = require('@be/be-framework').BeSkill;

var board = require('./board');
var game = require('./game');
var field = require('./field');
var screens = require('./screens');
var sound = require('./sound');

var WIDTH = game.WIDTH;
var HEIGHT = game.HEIGHT;

var STORE = '/opt/jibo/Knowledge/jibo-meteroids';
var SCORES = STORE + '/score.json';

var FONT = 'Proxima Nova Soft';
var LIGHT = 'Proxima Nova Light';

var INK = '#FFFFFF';
var MUTED = '#78808F';

var BLACK = 0x000000;

// A swipe callback carries no distance and no speed, so the framework cannot tell
// a flick from a deliberate drag - and the same flick can arrive twice, because
// the gesture is registered on the view and on the strip. Anything inside this
// window of the last one is the same gesture.
var SWIPE_GUARD = 600;

// Node 6 has no mkdir -p, and /opt/jibo/Knowledge may itself be missing.
function mkdirp(dir) {
    var parts = String(dir).split('/').filter(Boolean);
    var at = '';
    for (var i = 0; i < parts.length; i++) {
        at += '/' + parts[i];
        try { fs.mkdirSync(at, 493); } catch (error) { /* already there */ }
    }
}

function clip(value, max) {
    var clean = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    if (clean.length <= max) return clean;
    return clean.slice(0, Math.max(1, max - 1)).replace(/[,;:. ]+$/, '') + '\u2026';
}

class MeteroidsSkill extends BeSkill {
    constructor() {
        super(...arguments);
        this.view = null;
        this.closed = true;
        this.ready = false;
        this.routed = false;
        this.closing = false;
        this.generation = 0;
        this.running = false;
        this.raf = 0;
        this.lastAt = 0;
        this.field = null;
        this.state = null;
        this.sound = sound.create(false);
        this.spoke = false;
        this.paused = false;
        this.pausedAt = 0;
        this.pausedTotal = 0;
        this.swipedAt = 0;
        this.board = board.load(null);
        this.entry = null;
    }

    // ---- lifecycle ---------------------------------------------------------

    postInit(done) {
        this.reloadSettings();
        done();
    }

    preload(done) {
        this.reloadSettings();
        this.loadBoard();
        done();
    }

    reloadSettings() {
        var live = {};
        try { live = jibo.settings || {}; } catch (error) { live = {}; }
        var on = live.sound === undefined || live.sound === null ? true : !!live.sound;
        this.sound = sound.create(on);
        return on;
    }

    // The file holds the three best rounds and the name that goes with the last
    // one saved. A file from before the board existed holds one number, and
    // board.load() turns that into a single unnamed row.
    loadBoard() {
        var saved = null;
        try { saved = JSON.parse(fs.readFileSync(SCORES, 'utf8')); } catch (error) { saved = null; }
        this.board = board.load(saved);
        this.best = board.best(this.board) || (saved && parseInt(saved.best, 10)) || 0;
        return this.board;
    }

    saveBoard() {
        this.best = board.best(this.board);
        try {
            mkdirp(STORE);
            fs.writeFileSync(SCORES, JSON.stringify({
                best: this.best,
                scores: this.board.scores,
                last: this.board.last,
                at: Date.now()
            }));
        } catch (error) { /* a read-only disk only costs the high score */ }
    }

    open(result) {
        if (this.view) {
            var again = result;
            this.close(() => this.open(again));
            return;
        }
        this.closed = false;
        this.routed = false;
        this.closing = false;
        this.generation++;
        this.spoke = false;
        this.reloadSettings();
        this.start(result || {});
    }

    close(done) {
        if (this.closing) { done(); return; }
        this.keepEntry();
        this.closing = true;
        this.closed = true;
        this.stopLoop();
        this.dropField();
        try { jibo.tts.stop(); } catch (error) { /* already quiet */ }
        try { jibo.embodied.speech.stop(); } catch (error) { /* already quiet */ }
        this.view = null;
        jibo.face.views.changeView({ removeAll: true, leaveEmpty: true },
            () => done(), () => done());
    }

    destroy(done) {
        this.stopLoop();
        this.dropField();
        if (done) done();
    }

    start(result) {
        var views = jibo.face.views;
        var generation = this.generation;
        var view = views.createView('View', {
            viewConfig: {
                type: 'View', id: 'jiboMeteroids', category: 'gui',
                ignoreSwipeDown: true, transitionStageOnly: true
            },
            componentConfigs: this.components()
        });
        this.view = view;
        this.field = null;
        this.bg = null;
        this.strip = null;
        this.lastAt = 0;
        this.paused = false;
        this.pausedAt = 0;
        this.pausedTotal = 0;
        this.swipedAt = 0;
        this.entry = null;
        this.loadBoard();
        this.state = game.create({ best: this.best || 0 });

        // Swipe down, registered twice on purpose: once on the view, and once on
        // the full-screen touch strip, because the strip is the display under the
        // finger everywhere on this screen. Both go to swiped(), which pauses a
        // round instead of throwing it away.
        view.addAction(views.ActionData.CALLBACK, { callback: () => this.swiped() },
            true, false, views.GESTURE.SWIPE_DOWN);

        var first = () => {
            if (this.closed || this.generation !== generation) return;
            this.ready = true;
            if (this.routed) return;
            this.routed = true;
            this.route(result);
        };
        views.changeView(
            { addView: view, transitionOpen: views.TRANSITION.IN, transitionClose: views.TRANSITION.OUT },
            first,
            () => { if (this.generation === generation && !this.closed) this.leave(); },
            () => {
                if (this.closed || this.generation !== generation) return;
                this.decorate();
                first();
            });
    }

    leave() {
        if (this.closed) return;
        this.exit({ noElementsOfSurprise: true });
    }

    // ---- the face ----------------------------------------------------------

    components() {
        var list = [];
        var label = function (id, y, size, color, options) {
            var opts = options || {};
            var config = {
                type: 'Label', id: id, text: '',
                position: { x: opts.x == null ? WIDTH / 2 : opts.x, y: y },
                targetAnchor: { x: opts.anchor == null ? 0.5 : opts.anchor, y: 0.5 },
                bounds: { width: opts.width || 1120, height: size + 26 },
                style: {
                    fontFamily: opts.font || FONT,
                    fontSize: size,
                    fill: color,
                    align: opts.align || 'center',
                    wordWrap: !!opts.wordWrap,
                    wordWrapWidth: opts.width || 1120
                }
            };
            if (opts.bold) config.style.fontWeight = 'bold';
            return config;
        };

        list.push(label('score', 48, 30, INK, { anchor: 0, x: 64, align: 'left' }));
        list.push(label('title', 300, 70, INK, { bold: true }));
        list.push(label('sub', 380, 26, MUTED, { font: LIGHT }));
        // The board and the typing line never show at the same time: three rows
        // on the title and the game-over screen, one big line while a name is
        // being typed.
        var rowof = function (id, y) {
            return label(id, y, 28, INK, { font: LIGHT, anchor: 0, x: 470, align: 'left', width: 360 });
        };
        list.push(rowof('b1', 448));
        list.push(rowof('b2', 500));
        list.push(rowof('b3', 552));
        list.push(label('initials', 474, 62, INK, { bold: true }));
        list.push(label('hint', 676, 21, MUTED, { font: LIGHT }));

        return list;
    }

    // Black sky at the bottom of the stage, the rocks above it, the words over
    // both, and a see-through strip on top that takes every touch.
    decorate() {
        var PIXI = global.PIXI;
        var view = this.view;
        if (!PIXI || !view || !view.stage) return;

        var bg = new PIXI.Graphics();
        bg.beginFill(BLACK, 1);
        bg.drawRect(0, 0, WIDTH, HEIGHT);
        bg.endFill();
        view.stage.addChildAt(bg, 0);
        this.bg = bg;

        this.field = field.create(view.stage);

        // Nothing drawn, so nothing is covered: this is only a target for a
        // finger. Without it a touch would land on a label, and a label owns no
        // gesture, so the tap would go nowhere.
        var strip = new PIXI.Graphics();
        strip.interactive = true;
        strip.buttonMode = true;
        strip.hitArea = new PIXI.Rectangle(0, 0, WIDTH, HEIGHT);
        view.stage.addChild(strip);
        this.strip = strip;

        var tap = () => this.tap();
        strip.on('pointertap', tap);
        strip.on('tap', tap);
        this.zone(strip, tap);
    }

    // The robot's own hit test finds the display under the finger and fires the
    // element that owns it; a bare PIXI shape owns nothing. The plate's own
    // events stay as a backstop for a desktop browser.
    zone(plate, tap) {
        var views = null;
        try { views = jibo.face.views; } catch (error) { views = null; }
        if (!views || !views.Element || !views.ActionData) return null;
        var element = null;
        try {
            element = new views.Element();
            element.parentGroup = this.view;
            element.display = plate;
        } catch (error) {
            return null;
        }
        try {
            element.addAction(views.ActionData.CALLBACK, { callback: tap }, false, false,
                views.GESTURE ? views.GESTURE.TAP : 'tap');
        } catch (error) { /* the plate's own events are still there */ }
        try {
            if (views.GESTURE && views.GESTURE.SWIPE_DOWN) {
                element.addAction(views.ActionData.CALLBACK, { callback: () => this.swiped() },
                    false, false, views.GESTURE.SWIPE_DOWN);
            }
        } catch (error) { /* the view still has its own swipe-down */ }
        this.stripElement = element;
        return element;
    }

    dropField() {
        if (!this.field) return;
        try { field.destroy(this.field); } catch (error) { /* gone */ }
        this.field = null;
    }

    setText(id, value) {
        var component = this.view && this.view.getComponentById(id);
        if (component && component.text !== value) component.text = value;
    }

    showScreen(vm) {
        if (!this.view || this.closed) return;
        this.vm = vm;
        this.setText('score', vm.score || '');
        this.setText('title', vm.title || '');
        this.setText('sub', vm.sub || '');
        this.setText('b1', vm.b1 || '');
        this.setText('b2', vm.b2 || '');
        this.setText('b3', vm.b3 || '');
        this.setText('initials', vm.initials || '');
        this.setText('hint', vm.hint || '');
    }

    // ---- the loop ----------------------------------------------------------

    rawNow() {
        return this.clock ? this.clock() : Date.now();
    }

    // The clock the game sees. Time spent paused is taken back out, so a round
    // picks up on the same frame it stopped on instead of paying for the pause
    // with a rock through the ship.
    now() {
        if (this.paused) return this.pausedAt - this.pausedTotal;
        return this.rawNow() - this.pausedTotal;
    }

    canAnimate() {
        return typeof global.requestAnimationFrame === 'function' &&
            typeof global.cancelAnimationFrame === 'function';
    }

    startLoop() {
        if (this.running) return;
        this.running = true;
        this.lastAt = this.now();
        // One drawing immediately, so the title screen is there even if this
        // runtime has no animation frames.
        this.advance(0);
        if (this.canAnimate()) this.raf = this.requestFrame();
    }

    stopLoop() {
        this.running = false;
        if (this.raf && this.canAnimate()) {
            try { global.cancelAnimationFrame(this.raf); } catch (error) { /* gone */ }
        }
        this.raf = 0;
    }

    requestFrame() {
        var self = this;
        return global.requestAnimationFrame(function () { self.frame(); });
    }

    frame() {
        this.raf = 0;
        if (!this.running || this.closed) return;
        var now = this.now();
        var dt = now - this.lastAt;
        if (!(dt > 0) || dt > 100) dt = 16;
        this.lastAt = now;
        this.advance(dt);
        if (!this.running || this.closed) return;
        this.raf = this.requestFrame();
    }

    // One step of the world, and one drawing of it. The harness calls this
    // directly with the step it wants; the loop calls it with the real one.
    advance(dt) {
        if (!this.view || this.closed || !this.state) return;
        var now = this.now();
        if (this.paused) {
            dt = 0;
        } else {
            game.step(this.state, dt, now);
        }
        this.drain();
        this.settle();
        if (this.field) {
            field.step(this.field, dt);
            field.sync(this.field, this.state, now);
            this.field.layer.alpha = this.paused ? field.PAUSE_DIM : 1;
        }
        this.showScreen(screens.hud(this.state, {
            paused: this.paused,
            scores: this.board.scores,
            entry: this.entry
        }));
    }

    // ---- the initials ------------------------------------------------------

    // A letter is kept by leaving it alone, so the typing has to be watched even
    // when nothing is touched: this is the clock the board does not have.
    settle() {
        if (!this.entry) return '';
        var what = board.settle(this.entry, this.rawNow());
        if (what === 'done') this.keepEntry();
        return what;
    }

    // The third letter went down, or the view is closing, or a swipe said "that
    // is me": whatever is showing goes on the board. A round is never lost to a
    // name half typed.
    keepEntry() {
        if (!this.entry) return '';
        var name = board.word(this.entry);
        var score = this.state ? this.state.score : 0;
        this.entry = null;
        if (!name || !score) return '';
        this.board = board.place(this.board, name, score);
        this.saveBoard();
        this.advance(0);
        return name;
    }

    typed() {
        if (!this.entry) return '';
        this.sound.ready();
        var what = board.tap(this.entry, this.rawNow());
        this.advance(0);
        return what;
    }

    drain() {
        var events = game.take(this.state);
        for (var i = 0; i < events.length; i++) {
            var event = events[i];
            if (event.type === 'boom') {
                if (this.field) field.burst(this.field, event.x, event.y, event.r);
                this.sound.boom();
            } else if (event.type === 'shot') {
                this.sound.shot();
            } else if (event.type === 'hurt') {
                if (this.field) field.burst(this.field, event.x, event.y, 60);
                this.sound.thump();
            } else if (event.type === 'over') {
                this.finish(event);
            }
        }
    }

    // ---- the touch ---------------------------------------------------------

    tap() {
        if (this.closed || !this.view || !this.state) return '';
        if (this.entry) return this.typed();
        this.sound.ready();
        if (this.paused) {
            this.resume();
            return 'resume';
        }
        var what = game.tap(this.state, this.now());
        if (what) this.advance(0);
        return what;
    }

    // ---- the pause ---------------------------------------------------------

    // One flick of a finger down is not a request to throw the round away: the
    // robot cannot tell a flick from a drag, so the first swipe stops the game
    // and says so, and a second one leaves. On the title and the game-over
    // screen there is nothing to lose, so a swipe goes straight out.
    swiped() {
        if (this.closed || !this.state) return '';
        var at = this.rawNow();
        if (at - this.swipedAt < SWIPE_GUARD) return '';
        this.swipedAt = at;
        // Nothing is running while a name is typed, so a flick there is a "that
        // is me" and not a way out: the round is kept and the board shows.
        if (this.entry) {
            var kept = this.keepEntry();
            if (kept) this.say('Saved. ' + kept.split('').join(' ') + '.');
            return 'keep';
        }
        if (this.state.status === 'playing' && !this.paused) {
            this.pause();
            return 'pause';
        }
        this.leave();
        return 'leave';
    }

    pause() {
        if (this.paused || this.closed) return false;
        this.paused = true;
        this.pausedAt = this.rawNow();
        this.advance(0);
        return true;
    }

    resume() {
        if (!this.paused) return false;
        this.pausedTotal += this.rawNow() - this.pausedAt;
        this.paused = false;
        this.pausedAt = 0;
        this.lastAt = this.now();
        this.advance(0);
        return true;
    }

    // The round is over. If it made the board he asks for the initials, because
    // a score with a name on it is the thing on the wall; otherwise it is just a
    // score and the board is left alone.
    finish(event) {
        var line = 'Game over. ' + event.score + (event.score === 1 ? ' point.' : ' points.');
        if (event.newBest) line += ' That is a new best.';
        if (board.qualifies(this.board, event.score)) {
            this.entry = board.open(this.board, this.rawNow());
            line += ' Top three. Tap in your initials.';
        }
        this.say(line);
    }

    say(text) {
        var words = clip(text, 200);
        if (!words) return Promise.resolve();
        try {
            return jibo.embodied.speech.speak(words)['catch'](function () {});
        } catch (error) {
            return Promise.resolve();
        }
    }

    // Named reloadScreen, never refresh or redirect: Be refuses a class that
    // overrides those.
    reloadScreen() {
        if (!this.state) return;
        this.advance(0);
    }

    // ---- what he was asked -------------------------------------------------

    route(result) {
        var said = '';
        try { said = String((result && result.nlu && result.nlu.text) || '').toLowerCase(); } catch (error) { said = ''; }
        this.startLoop();
        if (said.indexOf('score') >= 0 || said.indexOf('best') >= 0) {
            this.showScreen(screens.hud(this.state, {
                scores: this.board.scores,
                entry: null
            }));
            return;
        }
        if (said.indexOf('start') >= 0 || said.indexOf('play') >= 0 || said.indexOf('go') >= 0) {
            game.startGame(this.state, this.now());
            this.advance(0);
            return;
        }
        this.showScreen(screens.hud(this.state, {
            paused: this.paused,
            scores: this.board.scores,
            entry: this.entry
        }));
    }
}

module.exports = MeteroidsSkill;
