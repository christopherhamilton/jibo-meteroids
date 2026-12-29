'use strict';

// The arcade noise, made rather than shipped: a square-wave laser that bends
// downward on every shot, a low knock for a break, a thump for losing a life.
// Nothing here is an audio file on disk.
//
// Two ways out of the page, because on a robot that answered every other question
// but this one, the quiet is worth a second road:
//
//   1. Web Audio oscillators. The documented way to make a tone, no files, and
//      the one that sounds like a cabinet.
//   2. A generated WAV through an `<audio>` element. Web Audio hands back a
//      suspended context until Chrome decides the page may make noise, and a
//      suspended context swallows every note scheduled on it without an error.
//      A media element is a different pipeline and plays anyway.
//
// So a sound is scheduled on the context only while the context is awake, and
// otherwise comes out of the element. `report()` says which road was taken, so a
// still-silent robot can be diagnosed from BEacon's Console instead of guesswork.
//
// Every call is wrapped: a silent game is still a game.

// The pitches, in one place, so the two roads make the same noise.
var SOUNDS = {
    laser: { shape: 'square', from: 1600, to: 150, ms: 110, gain: 0.18 },
    boom: { shape: 'sawtooth', from: 160, to: 40, ms: 150, gain: 0.2 },
    thump: { shape: 'sine', from: 110, to: 30, ms: 320, gain: 0.26 },
    // The open of a round: a quick rise, the cabinet's coin drop. It is also the
    // first thing a player hears, so a quiet robot says so at the start instead
    // of halfway through a round.
    coin: { shape: 'square', from: 520, to: 1560, ms: 140, gain: 0.16 }
};

var RATE = 22050;       // plenty for a bleep, and small enough to build in a page

// ---- the element road -------------------------------------------------------

// A 16-bit mono WAV in a data URI, made from the same sweep the oscillator
// plays. Built once per sound and kept.
function waveUri(name) {
    var spec = SOUNDS[name];
    if (!spec) return null;
    var count = Math.round(RATE * spec.ms / 1000);
    var samples = new Int16Array(count);
    var phase = 0;
    var step = Math.pow(spec.to / spec.from, 1 / count);
    var freq = spec.from;
    for (var i = 0; i < count; i++) {
        var shape = 0;
        var cycle = phase % (Math.PI * 2);
        if (spec.shape === 'square') shape = cycle < Math.PI ? 1 : -1;
        else if (spec.shape === 'sawtooth') shape = (cycle / Math.PI) - 1;
        else shape = Math.sin(phase);
        // A straight fade to nothing: an arcade blip has no tail to speak of.
        var env = 1 - (i / count);
        samples[i] = Math.max(-32767, Math.min(32767, Math.round(shape * env * 0.6 * 32767)));
        phase += (Math.PI * 2 * freq) / RATE;
        freq *= step;
    }

    var bytes = new Uint8Array(44 + count * 2);
    var view = new DataView(bytes.buffer);
    var text = function (at, value) {
        for (var j = 0; j < value.length; j++) bytes[at + j] = value.charCodeAt(j);
    };
    text(0, 'RIFF');
    view.setUint32(4, 36 + count * 2, true);
    text(8, 'WAVE');
    text(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);            // PCM
    view.setUint16(22, 1, true);            // mono
    view.setUint32(24, RATE, true);
    view.setUint32(28, RATE * 2, true);     // byte rate
    view.setUint16(32, 2, true);            // block align
    view.setUint16(34, 16, true);           // bits
    text(36, 'data');
    view.setUint32(40, count * 2, true);
    var offset = 44;
    for (var k = 0; k < count; k++) {
        view.setInt16(offset, samples[k], true);
        offset += 2;
    }

    var binary = '';
    for (var b = 0; b < bytes.length; b += 4096) {
        binary += String.fromCharCode.apply(null, bytes.subarray(b, b + 4096));
    }
    var base64 = null;
    try {
        if (global.btoa) base64 = global.btoa(binary);
        else if (typeof Buffer !== 'undefined') base64 = Buffer.from(binary, 'binary').toString('base64');
    } catch (error) { base64 = null; }
    if (!base64) return null;
    return 'data:audio/wav;base64,' + base64;
}

function create(enabled) {
    var api = {
        on: !!enabled,
        ctx: null,
        dead: false,        // only when this build has no AudioContext at all
        fails: 0,           // how many times the context threw
        played: 0,          // notes put on the context
        elements: 0,        // notes played through an <audio> element
        lastError: null
    };

    var uris = {};
    var players = {};

    // The context, made on first use so it appears in a gesture's wake, and
    // woken whenever it is found asleep. A failure here is counted, not fatal:
    // the page may yet hand out a context on the next touch.
    api.ready = function () {
        try {
            if (!api.ctx) {
                var Ctor = global.AudioContext || global.webkitAudioContext;
                if (!Ctor) { api.dead = true; return null; }
                api.ctx = new Ctor();
            }
            if (api.ctx.state === 'suspended' && api.ctx.resume) api.ctx.resume();
            return api.ctx;
        } catch (error) {
            api.fails++;
            api.lastError = String(error && error.message || error);
            return null;
        }
    };

    // Whether the context will actually make a noise right now. Chrome hands back
    // 'suspended' outside a gesture and 'interrupted' when the system took the
    // device away; either one is silence with no error.
    api.awake = function (ctx) {
        if (!ctx) return false;
        var state = ctx.state;
        return state === undefined || state === null || state === 'running';
    };

    // The element road: one player per sound so two shots can overlap, each with
    // its own copy of the element.
    api.element = function (name) {
        var Audio = global.Audio || global.HTMLAudioElement;
        if (!Audio) return false;
        try {
            if (!players[name]) {
                if (!uris[name]) {
                    uris[name] = waveUri(name);
                    if (!uris[name]) return false;
                }
                players[name] = new Audio(uris[name]);
                players[name].volume = 0.9;
            }
            var player = players[name];
            try { player.currentTime = 0; } catch (error) { /* not loaded yet */ }
            var played = player.play();
            if (played && played.catch) played.catch(function () {});
            api.elements++;
            return true;
        } catch (error) {
            api.lastError = String(error && error.message || error);
            return false;
        }
    };

    // One note, on whichever road is open.
    api.blip = function (name) {
        if (!api.on) return;
        var spec = SOUNDS[name];
        if (!spec) return;
        var ctx = api.ready();
        if (api.awake(ctx)) {
            try {
                var at = ctx.currentTime;
                var length = spec.ms / 1000;
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.type = spec.shape;
                osc.frequency.setValueAtTime(spec.from, at);
                osc.frequency.exponentialRampToValueAtTime(spec.to, at + length);
                gain.gain.setValueAtTime(spec.gain, at);
                gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(at);
                osc.stop(at + length);
                api.played++;
                return;
            } catch (error) {
                api.fails++;
                api.lastError = String(error && error.message || error);
            }
        }
        api.element(name);
    };

    // The shot itself: the same square wave, but with a bend in the middle. A
    // single glide reads as a beep; the drop is what makes it say bweh.
    api.laser = function () {
        if (!api.on) return;
        var ctx = api.ready();
        if (api.awake(ctx)) {
            try {
                var spec = SOUNDS.laser;
                var at = ctx.currentTime;
                var length = spec.ms / 1000;
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.type = spec.shape;
                osc.frequency.setValueAtTime(1600, at);
                osc.frequency.exponentialRampToValueAtTime(520, at + 0.035);
                osc.frequency.exponentialRampToValueAtTime(150, at + length);
                gain.gain.setValueAtTime(spec.gain, at);
                gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(at);
                osc.stop(at + length);
                api.played++;
                return;
            } catch (error) {
                api.fails++;
                api.lastError = String(error && error.message || error);
            }
        }
        api.element('laser');
    };

    api.shot = function () { api.laser(); };
    api.coin = function () { api.blip('coin'); };
    api.boom = function () { api.blip('boom'); };
    api.thump = function () { api.blip('thump'); };

    // What happened, in one line for the log. The robot has no way to hand back a
    // recording, so this is the evidence if the quiet comes back.
    api.report = function () {
        var state = 'none';
        try { if (api.ctx) state = String(api.ctx.state); } catch (error) { state = 'unknown'; }
        return {
            on: api.on,
            context: api.ctx ? 'made' : (api.dead ? 'none' : 'not yet'),
            state: state,
            awake: api.awake(api.ctx),
            notes: api.played,
            elements: api.elements,
            fails: api.fails,
            last: api.lastError
        };
    };

    // The docs ask for this: an AudioContext left open keeps playing after the
    // skill leaves, and Chrome only allows a few at a time.
    api.close = function () {
        var ctx = api.ctx;
        api.ctx = null;
        players = {};
        try { if (ctx && ctx.close) ctx.close(); } catch (error) { /* already gone */ }
    };

    return api;
}

module.exports = { create: create, SOUNDS: SOUNDS, waveUri: waveUri };
