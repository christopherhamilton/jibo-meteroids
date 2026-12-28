'use strict';

// The arcade noise, made rather than shipped: a square-wave laser that bends
// downward on every shot, a low knock for a break, a thump for losing a life.
// Nothing here is an audio file. Chrome on the robot will only make an
// AudioContext after a touch, which is exactly when the first sound is wanted,
// and every call is wrapped because a silent game is still a game.

function create(enabled) {
    var api = { on: !!enabled, ctx: null, dead: false };

    api.ready = function () {
        if (api.dead) return null;
        if (api.ctx) {
            // Chrome hands back a suspended context when it was made outside a
            // gesture, and a suspended context is a silent game. Wake it on the
            // way past; there is nothing to do if this build has no resume().
            try {
                if (api.ctx.state === 'suspended' && api.ctx.resume) api.ctx.resume();
            } catch (error) { /* an old build without it */ }
            return api.ctx;
        }
        try {
            var Ctor = global.AudioContext || global.webkitAudioContext;
            if (!Ctor) { api.dead = true; return null; }
            api.ctx = new Ctor();
        } catch (error) {
            api.dead = true;
            api.ctx = null;
        }
        return api.ctx;
    };

    // type is the oscillator shape, ms the length, from/to the pitch sweep.
    api.blip = function (type, from, to, ms, volume) {
        if (!api.on) return;
        var ctx = api.ready();
        if (!ctx) return;
        try {
            var at = ctx.currentTime;
            var length = (ms || 90) / 1000;
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = type || 'square';
            osc.frequency.setValueAtTime(from, at);
            if (to && to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + length);
            gain.gain.setValueAtTime(volume || 0.06, at);
            gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(at);
            osc.stop(at + length);
        } catch (error) { /* the game carries on without it */ }
    };

    // The shot. A square wave dropping more than three octaves in a tenth of a
    // second: the drop is the whole effect, and a single glide reads as a beep,
    // so the bend in the middle is what makes it say bweh. Two taps in a row
    // overlap and give the doubled bweh-bweh of the cabinet.
    api.laser = function (volume) {
        if (!api.on) return;
        var ctx = api.ready();
        if (!ctx) return;
        try {
            var at = ctx.currentTime;
            var length = 0.11;
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = 'square';
            osc.frequency.setValueAtTime(1600, at);
            osc.frequency.exponentialRampToValueAtTime(520, at + 0.035);
            osc.frequency.exponentialRampToValueAtTime(150, at + length);
            gain.gain.setValueAtTime(volume || 0.08, at);
            gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(at);
            osc.stop(at + length);
        } catch (error) { /* the game carries on without it */ }
    };

    api.shot = function () { api.laser(0.08); };
    api.boom = function () { api.blip('sawtooth', 160, 40, 150, 0.09); };
    api.thump = function () { api.blip('sine', 110, 30, 320, 0.14); };

    return api;
}

module.exports = { create: create };
