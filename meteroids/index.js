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
var who = require('./who');
var field = require('./field');
var screens = require('./screens');
var sound = require('./sound');

var WIDTH = game.WIDTH;
var HEIGHT = game.HEIGHT;

var STORE = '/opt/jibo/Knowledge/jibo-meteroids';
var SCORES = STORE + '/score.json';
// Set from BEacon's Settings page. The framework leaves the values here, not on
// the jibo object: one file per skill, and a key that was never touched is absent.
var SETTINGS = STORE + '/settings.json';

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

// A touch reaches this skill more than once for the same finger: the plate answers
// Pixi's `pointertap` and its older `tap`, and the framework's hit test fires the
// plate's element as well. Firing a shot twice was invisible - the gun has a
// cooldown - but a letter walked on for every delivery, so one touch typed three
// letters and a name could not be entered. So every press the page sees is numbered
// (watchPresses) and an action is only taken for a press that has not taken one.
//
// A time window would have been the easy way and the wrong one: to swallow three
// deliveries it has to be long enough to swallow a fast tapper too.
var PRESS_MEMORY = 400;     // how long a lifted press is still known about

// The press numbering only works if the page itself sees the finger, and on the
// robot it does not: the face is not a touchscreen the browser reports, so the
// three deliveries of one touch arrive with no press to number them and one tap
// still typed three letters. So the plate's own two copies are dropped outright
// while a name is being typed (the framework's element is the delivery the robot
// has proven), and anything else inside this window is the same finger too.
// Long enough to swallow the mouse echo Chrome sends behind a touch (a frame or
// two), short enough that a person typing quickly still gets a letter per tap.
// It applies only to the letters: the gun keeps its own 100 ms cooldown, where a
// swallowed repeat would be a lost shot.
var TYPED_GAP = 200;

// Chrome echoes a touch as a mouse event a moment later, and Pixi reports that echo
// as yet another tap. It is the same finger, so it is not counted as a press at all.
var MOUSE_GAP = 600;

// A press that travels is a drag, not a tap - and the tap every flick drags along
// with it would otherwise undo the pause it just caused.
var DRAG_PX = 30;
var FLICK_PX = 70;
var TAP_AFTER_SWIPE = 250;

// The way out, in the bottom-right corner: a word in a box a finger can land on.
//
// A second swipe is the documented exit and it stays, but it is a gesture the
// framework has to recognise, and one flick can reach this skill as a tap and a
// swipe in either order - resumed by the tap, paused again by the swipe, which
// looks exactly like a pause with no way home. A touch on a plate is the one
// input this robot has proven, so the exit is a touch. It is turned off while a
// round is running: the same corner is a shot at the right-hand rocks then.
var LEAVE_X = 1000;
var LEAVE_Y = 626;
var LEAVE_W = 220;
var LEAVE_H = 68;

// The name picker: the robot already knows who lives here, so the answer to "who
// just played" is a row of names rather than a keyboard. Four rows, the people
// first and 'type my own' last, which is the only row that leads back to letters.
var PICK_X = 320;
var PICK_W = 640;
var PICK_Y = 424;
var PICK_H = 58;
var PICK_ROWS = 4;

// The loop is a service on the robot, and a service can be slow or gone. Past
// this the face stops waiting and asks the old way, because a name to type beats
// a screen that never says anything.
var LOOKUP_MS = 1500;

// Node 6 has no mkdir -p, and /opt/jibo/Knowledge may itself be missing.
function mkdirp(dir) {
    var parts = String(dir).split('/').filter(Boolean);
    var at = '';
    for (var i = 0; i < parts.length; i++) {
        at += '/' + parts[i];
        try { fs.mkdirSync(at, 493); } catch (error) { /* already there */ }
    }
}

// The robot's own knowledge base, where the loop lives. It is a property of the
// runtime, not of the skill, so it can be absent - on a stripped install, or
// while the service behind it is still coming up. The caller decides what an
// absent one means; this only refuses to throw.
function knowledge() {
    try { return jibo.kb || null; } catch (error) { return null; }
}

// Where a press landed, whether that comes as a touch or as a mouse.
function where(event) {
    var touch = null;
    try {
        var list = event.changedTouches || event.touches;
        if (list && list.length) touch = list[0];
    } catch (error) { touch = null; }
    var x = touch && touch.clientX != null ? touch.clientX : event.clientX;
    var y = touch && touch.clientY != null ? touch.clientY : event.clientY;
    if (x == null || y == null) return null;
    return { x: x, y: y };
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
        this.pick = null;
        this.typedAt = 0;
        this.leftAt = 0;
        this.press = null;
        this.pressId = 0;
        this.tappedPress = 0;
        this.touchedAt = 0;
        this.watchPresses();
    }

    // The page's own reading of a finger: down, moved, up. It is what tells one
    // finger from the three reports of it (see PRESS_MEMORY), and a downward flick
    // is a second way to reach the pause if the framework's gesture never fires.
    watchPresses() {
        var self = this;
        if (typeof window === 'undefined' || !window.addEventListener) return false;

        var down = function (event) {
            if (self.closed) return;
            var mouse = event.type === 'mousedown';
            if (mouse && self.rawNow() - self.touchedAt < MOUSE_GAP) return;
            if (!mouse) self.touchedAt = self.rawNow();
            var at = where(event);
            if (!at) return;
            self.pressId += 1;
            self.press = { id: self.pressId, x: at.x, y: at.y, moved: false,
                flick: false, at: self.rawNow() };
        };

        var along = function (event) {
            var press = self.press;
            if (!press || self.closed) return;
            var at = where(event);
            if (!at) return;
            var dx = at.x - press.x;
            var dy = at.y - press.y;
            if (dx * dx + dy * dy > DRAG_PX * DRAG_PX) press.moved = true;
            press.at = self.rawNow();
        };

        var up = function (event) {
            var press = self.press;
            if (!press) return;
            if (event.type === 'touchend') self.touchedAt = self.rawNow();
            var at = where(event);
            if (at) {
                var dx = at.x - press.x;
                var dy = at.y - press.y;
                if (dx * dx + dy * dy > DRAG_PX * DRAG_PX) press.moved = true;
                if (dy > FLICK_PX && dy > Math.abs(dx) * 1.2) press.flick = true;
            }
            press.at = self.rawNow();
            if (press.flick && !self.closed) self.swiped();
        };

        var lost = function () {
            if (self.press) self.press.at = self.rawNow();
        };

        try {
            window.addEventListener('touchstart', down, true);
            window.addEventListener('touchmove', along, true);
            window.addEventListener('touchend', up, true);
            window.addEventListener('touchcancel', lost, true);
            window.addEventListener('mousedown', down, true);
            window.addEventListener('mousemove', along, true);
            window.addEventListener('mouseup', up, true);
        } catch (error) { return false; }
        return true;
    }

    // True while the press under the finger travelled: what the framework reports
    // at the end of a flick is not a tap.
    dragged() {
        var press = this.press;
        if (!press || !press.moved) return false;
        return this.rawNow() - press.at <= PRESS_MEMORY;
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

    // The switch on BEacon's Settings page is a boolean in settings.json; a key
    // that was never touched is absent, and absent means on. jibo.settings is
    // read as well because some builds put it there instead, but on the 5x1 image
    // it is not a thing, so the file is the one that counts.
    reloadSettings() {
        var on = true;
        var saved = null;
        try { saved = JSON.parse(fs.readFileSync(SETTINGS, 'utf8')); } catch (error) { saved = null; }
        if (saved && typeof saved === 'object') {
            if (saved.sound === false || saved.sound === 'false') on = false;
            else if (saved.sound === true || saved.sound === 'true') on = true;
        } else {
            var live = {};
            try { live = jibo.settings || {}; } catch (error) { live = {}; }
            if (live && (live.sound === false || live.sound === 'false')) on = false;
        }
        if (this.sound) this.sound.close();
        this.sound = sound.create(on);
        this.soundSaid = false;
        return on;
    }

    // One line, once a session, saying which road the sound took. If the game is
    // quiet again, BEacon's Console has the answer in it instead of a guess.
    announceSound() {
        if (this.soundSaid || !this.sound) return;
        this.soundSaid = true;
        try { this.log.info('[sound] ' + JSON.stringify(this.sound.report())); } catch (error) { /* no log here */ }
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
        try { this.log.info('[sound] ' + JSON.stringify(this.sound.report())); } catch (error) { /* no log here */ }
        if (this.sound) this.sound.close();
        try { jibo.tts.stop(); } catch (error) { /* already quiet */ }
        try { jibo.embodied.speech.stop(); } catch (error) { /* already quiet */ }
        this.view = null;
        jibo.face.views.changeView({ removeAll: true, leaveEmpty: true },
            () => done(), () => done());
    }

    destroy(done) {
        this.stopLoop();
        this.dropField();
        if (this.sound) this.sound.close();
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
        this.plates = null;
        this.leavePlate = null;
        this.leaveOn = false;
        this.lastAt = 0;
        this.paused = false;
        this.pausedAt = 0;
        this.pausedTotal = 0;
        this.swipedAt = 0;
        this.entry = null;
        this.typedAt = 0;
        this.leftAt = 0;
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

    // A touch on the box is three deliveries, and a second exit while the first is
    // still closing is at best nothing; but a refused exit must not leave the face
    // with a box that never works again, so this is a second of quiet rather than
    // a latch.
    leave() {
        if (this.closed) return;
        var at = this.rawNow();
        if (at - this.leftAt < 1000) return;
        this.leftAt = at;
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
        // The picker's rows: a name and its initials, and the last one is the way
        // back to letters. Empty unless the picker is up, because the board owns
        // this part of the face the rest of the time.
        for (var row = 0; row < PICK_ROWS; row++) {
            list.push(label('n' + (row + 1), PICK_Y + row * PICK_H + PICK_H / 2, 30, INK,
                { font: LIGHT, width: PICK_W }));
        }
        list.push(label('hint', 676, 21, MUTED, { font: LIGHT }));
        // The way out: one word inside the box decorate() makes. Empty unless the
        // game is stopped, which is what screens.hud decides.
        list.push(label('leave', LEAVE_Y + LEAVE_H / 2, 22, INK,
            { anchor: 0.5, x: LEAVE_X + LEAVE_W / 2, width: LEAVE_W }));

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

        // Nothing drawn, so nothing is covered: these are only targets for a
        // finger. Without them a touch would land on a label, and a label owns no
        // gesture, so the tap would go nowhere.
        //
        // One plate per column, not one plate for the whole face, because the
        // framework hands the callback no coordinates - the plate a finger lands
        // on is the only thing that reaches the game, and the plate is therefore
        // the choice of rock. Columns are disjoint, so exactly one answers.
        var columns = game.COLUMNS || 16;
        var each = WIDTH / columns;
        this.plates = [];
        for (var i = 0; i < columns; i++) {
            var plate = new PIXI.Graphics();
            plate.interactive = true;
            plate.buttonMode = true;
            plate.hitArea = new PIXI.Rectangle(i * each, 0, each, HEIGHT);
            view.stage.addChild(plate);
            this.plates.push(plate);
            var mine = this.hit(i * each + each / 2, 'pixi');
            plate.on('pointertap', mine);
            plate.on('tap', mine);
            this.zone(plate, this.hit(i * each + each / 2, 'element'));
        }

        this.pickPlates = [];
        for (var row = 0; row < PICK_ROWS; row++) {
            this.pickPlates.push(this.makePick(row));
        }

        this.leavePlate = this.makeLeave();
    }

    // One row of the name picker. A plate per row rather than one plate and a
    // height, for the same reason the face is cut into columns: the framework
    // hands the callback no coordinates, so the thing a finger lands on has to be
    // the answer.
    makePick(row) {
        var PIXI = global.PIXI;
        if (!PIXI || !this.view || !this.view.stage) return null;
        var plate = new PIXI.Graphics();
        plate.hitArea = new PIXI.Rectangle(PICK_X, PICK_Y + row * PICK_H, PICK_W, PICK_H);
        plate.interactive = false;
        plate.buttonMode = false;
        this.view.stage.addChild(plate);
        var own = () => this.pickTapped(row, 'pixi');
        plate.on('pointertap', own);
        plate.on('tap', own);
        this.zone(plate, () => this.pickTapped(row, 'element'));
        return plate;
    }

    // A row's answer, read the same way the gun reads a finger: a drag is not a
    // tap, a tap that trails a downward flick belongs to the flick, and the
    // plate's own two deliveries are not a second finger.
    pickTapped(index, from) {
        if (this.closed || !this.pick) return '';
        if (this.dragged()) return '';
        if (this.rawNow() - this.swipedAt < TAP_AFTER_SWIPE) return '';
        if (from === 'pixi') return '';
        return this.choose(index);
    }

    // The boxes under the rows, drawn once per change of state the way the LEAVE
    // box is, and off entirely while the game runs so they are not targets the
    // gun cannot see.
    showPick(on) {
        if (!this.pickPlates || !this.pickPlates.length) return false;
        if (on === this.pickOn) return false;
        this.pickOn = on;
        for (var i = 0; i < this.pickPlates.length; i++) {
            var plate = this.pickPlates[i];
            if (!plate) continue;
            plate.interactive = on;
            plate.buttonMode = on;
            plate.clear();
            if (!on) continue;
            plate.lineStyle(2, 0xFFFFFF, 0.7);
            plate.beginFill(0xFFFFFF, 0.05);
            plate.drawRect(PICK_X, PICK_Y + i * PICK_H, PICK_W, PICK_H);
            plate.endFill();
        }
        return true;
    }

    // A plate's callback. The middle of its column is where a finger on it is
    // taken to be, which is all the accuracy the face has to offer.
    hit(x, from) {
        return () => this.tap(x, from);
    }

    // The robot's own hit test finds the display under the finger and fires the
    // element that owns it; a bare PIXI shape owns nothing. The plate's own
    // events stay as a backstop for a desktop browser.

    // The way out: one plate above all the columns, in the corner screens.hud
    // says to fill. On top because that is the corner a finger must reach the
    // exit from, not the gun; off while playing, because the same corner is the
    // right-hand rocks then.
    makeLeave() {
        var PIXI = global.PIXI;
        if (!PIXI || !this.view || !this.view.stage) return null;
        var plate = new PIXI.Graphics();
        plate.hitArea = new PIXI.Rectangle(LEAVE_X, LEAVE_Y, LEAVE_W, LEAVE_H);
        plate.interactive = false;
        plate.buttonMode = false;
        this.view.stage.addChild(plate);
        var tap = () => this.leave();
        plate.on('pointertap', tap);
        plate.on('tap', tap);
        this.zone(plate, tap);   // leave() refuses a second time by itself
        return plate;
    }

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
        this.plateElement = element;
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
        for (var row = 0; row < PICK_ROWS; row++) {
            this.setText('n' + (row + 1), vm['n' + (row + 1)] || '');
        }
        this.setText('hint', vm.hint || '');
        this.setText('leave', vm.leave || '');
        this.showPick(!!vm.pick);
        this.showLeave(!!vm.leave);
    }

    // The box in the corner, filled in only while the game is stopped. Drawn once
    // per change of state, not once per frame.
    showLeave(on) {
        if (!this.leavePlate) return false;
        if (on === this.leaveOn) return false;
        this.leaveOn = on;
        this.leavePlate.interactive = on;
        this.leavePlate.buttonMode = on;
        this.leavePlate.clear();
        if (!on) return true;
        this.leavePlate.lineStyle(2, 0xFFFFFF, 0.85);
        this.leavePlate.beginFill(0xFFFFFF, 0.05);
        this.leavePlate.drawRect(LEAVE_X, LEAVE_Y, LEAVE_W, LEAVE_H);
        this.leavePlate.endFill();
        return true;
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
        // The question is a screen like any other, so it is drawn from the same
        // place: a picker drawn only where it is asked for would be painted over
        // by the end of this very step, which is one frame of nothing.
        this.showScreen(screens.hud(this.state, {
            paused: this.paused,
            scores: this.board.scores,
            entry: this.entry,
            pick: this.pick
        }));
    }

    // ---- the initials ------------------------------------------------------

    // A letter is kept by leaving it alone, so the typing has to be watched even
    // when nothing is touched: this is the clock the board does not have.
    // The picker settles nothing by itself: a name is chosen, not spelled, and a
    // row that filed itself after a pause would be the same fault as a name that
    // typed itself. No finger, no row.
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

    // The old way: three letters and a finger. Opened when the robot has nobody
    // to name, when the list is slow, or when the player taps TYPE MY OWN.
    openEntry() {
        if (this.closed || !this.state) return null;
        this.pick = null;
        this.entry = board.open(this.board, this.rawNow());
        this.typedAt = 0;
        this.advance(0);
        this.say('Tap in your initials.');
        return this.entry;
    }

    // More than one person in the loop: the face asks which of them just played.
    // The rows are the loop in order, the owner first, and the last row is the way
    // back to letters. Nothing is filed until a finger lands on a row.
    pickName(people) {
        if (this.closed || !this.state) return null;
        this.entry = null;
        this.pick = { names: people || [], at: this.rawNow() };
        this.advance(0);
        this.say('Who is this?');
        return this.pick;
    }

    // The row a finger landed on, by number. The last row is not a person: it is
    // "type my own", and it hands the face back to the letters.
    choose(index) {
        var pick = this.pick;
        if (!pick || this.closed) return '';
        var names = pick.names || [];
        if (index >= names.length) {
            this.pick = null;
            this.openEntry();
            return 'type';
        }
        var person = names[index];
        if (!person || !person.initials) return '';
        return this.fileName(person.initials, person);
    }

    // A name is known, so the row is written without asking anything else. This
    // is the whole point of 1.9.0: the board carries a real name and the player
    // never touches the face to give it one.
    fileName(initials, person) {
        var name = board.clean(initials);
        var score = this.state ? this.state.score : 0;
        this.entry = null;
        this.pick = null;
        if (!name || !score) return '';
        this.board = board.place(this.board, name, score);
        this.saveBoard();
        this.advance(0);
        var said = person && person.name ? person.name : name.split('').join(' ');
        this.say(said + '.');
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

    // `from` is which of the three deliveries this is: 'element' for the
    // framework's own hit test (the one a real finger produces), 'pixi' for the
    // plate's own pointertap/tap backstop. Only the element types.
    tap(x, from) {
        if (this.closed || !this.view || !this.state) return '';
        if (this.dragged()) return '';
        if (this.rawNow() - this.swipedAt < TAP_AFTER_SWIPE) return '';
        // One finger, one action: the press is the finger (see PRESS_MEMORY).
        var press = this.press;
        if (press && press.id) {
            if (press.id === this.tappedPress && this.rawNow() - press.at <= PRESS_MEMORY) return '';
            this.tappedPress = press.id;
        }
        if (this.pick) return '';
        if (this.entry) {
            if (from === 'pixi') return '';
            var at = this.rawNow();
            if (at - this.typedAt < TYPED_GAP) return '';
            this.typedAt = at;
            return this.typed();
        }
        this.sound.ready();
        this.announceSound();
        if (this.paused) {
            this.resume();
            return 'resume';
        }
        var what = game.tap(this.state, this.now(), x);
        if (what === 'start') this.sound.coin();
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
        if (this.pick) return this.choose(0);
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

    // The round is over. If it made the board it needs a name, because a score
    // with a name on it is the thing on the wall; otherwise it is just a score
    // and the board is left alone.
    //
    // The name comes from the robot first. He already keeps a list of the people
    // in his loop, so the initials on this board are the letters of a real name
    // rather than three letters jabbed at a face that is not a keyboard. Typing
    // only happens when the list is empty or the player says so.
    finish(event) {
        var line = 'Game over. ' + event.score + (event.score === 1 ? ' point.' : ' points.');
        if (event.newBest) line += ' That is a new best.';
        // Said before the question, because the two go to the same speaker and the
        // score is the news: the name is asked for after it, never in front of it.
        if (board.qualifies(this.board, event.score)) {
            line += ' Top three.';
            this.say(line);
            this.askWho();
            return;
        }
        this.say(line);
    }

    // Who is it? The loop is a service on the robot, so this waits with a clock:
    // a service that never answers must not leave the game-over screen mute, and
    // a name to type is better than a screen that never asks.
    askWho() {
        var self = this;
        var answered = false;
        var timer = setTimeout(function () {
            if (answered) return;
            answered = true;
            self.openEntry();
        }, LOOKUP_MS);
        who.read(knowledge(), function (error, people) {
            if (answered) return;
            answered = true;
            try { clearTimeout(timer); } catch (error2) { /* nothing to clear */ }
            if (error || !people || !people.length) return self.openEntry();
            if (people.length === 1) return self.fileName(people[0].initials, people[0]);
            return self.pickName(people);
        });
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
        // The question is a screen like any other, so it is drawn from the same
        // place: a picker drawn only where it is asked for would be painted over
        // by the end of this very step, which is one frame of nothing.
        this.showScreen(screens.hud(this.state, {
            paused: this.paused,
            scores: this.board.scores,
            entry: this.entry,
            pick: this.pick
        }));
    }
}

module.exports = MeteroidsSkill;
