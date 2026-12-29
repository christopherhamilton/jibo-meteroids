'use strict';

// Every word that reaches the face. The game itself tells us nothing but the
// score and the lives; this turns that into the lines the view has, so the
// numbers on screen always agree with the numbers in the game.
//
// The board is the only thing here that the game does not own: three rows of
// initials and scores, and the typing line that fills them in.

var board = require('./board');

var VERSION = '1.9.0';

function pad(value) {
    var text = String(Math.max(0, Math.floor(value || 0)));
    while (text.length < 5) text = '0' + text;
    return text;
}

// 'ACE  05470' - the initials first, because the score is the thing you read
// second and the name is the thing you look for. A name from the robot's loop can
// be two letters (CH), so the column is padded rather than the scores moved: the
// numbers still line up under each other.
function row(value) {
    var name = String(value.initials || '');
    while (name.length < board.TOP) name += ' ';
    return name + '   ' + pad(value.score);
}

function rows(vm, list) {
    var scores = board.rows(list);
    for (var i = 0; i < board.TOP; i++) {
        vm['b' + (i + 1)] = scores[i] ? row(scores[i]) : '';
    }
    return vm;
}

// `paused` is the skill's, not the game's: the game does not know it has been
// stopped, it just stops being stepped. `entry` is the initials being typed, and
// `scores` is the board as it stands.
function hud(g, opts) {
    var o = opts || {};
    var vm = {
        score: 'SCORE ' + pad(g.score),
        title: '',
        sub: '',
        hint: '',
        // The word in the corner box: the way out, and it is only there while the
        // game is stopped. During play that corner is a shot.
        leave: '',
        initials: '',
        b1: '',
        b2: '',
        b3: '',
        // The name picker: one row per person the robot knows, and the last row is
        // the way back to letters. `pick` is the flag that tells the view to make
        // those rows targets; the four lines are empty the rest of the time.
        n1: '',
        n2: '',
        n3: '',
        n4: '',
        pick: false,
        version: VERSION
    };

    if (o.pick) {
        var names = o.pick.names || [];
        vm.title = 'NEW HIGH SCORE';
        vm.sub = 'SCORE ' + pad(g.score);
        // The rows are filled from the top with no holes: a blank row between the
        // last name and the way back to letters reads as a missing person.
        var at = 1;
        for (var i = 0; i < 3 && i < names.length; i++) {
            vm['n' + at] = names[i].initials + '     ' + names[i].name;
            at += 1;
        }
        vm['n' + at] = 'TYPE MY OWN';
        vm.hint = 'Tap the name that played';
        vm.leave = 'LEAVE';
        vm.pick = names.length > 0;
        return vm;
    }

    if (o.entry) {
        vm.title = 'NEW HIGH SCORE';
        vm.sub = 'SCORE ' + pad(g.score);
        vm.initials = board.marks(o.entry);
        vm.hint = 'Tap for the next letter \u00b7 hold to keep it';
        return vm;
    }

    if (g.status === 'ready') {
        vm.title = 'METEROIDS';
        rows(vm, o.scores);
        vm.sub = (o.scores && o.scores.length) ? 'HIGH SCORES' : 'Shoot the rocks before they reach me';
        vm.hint = 'Touch to start';
        vm.leave = 'LEAVE';
        return vm;
    }

    if (g.status === 'over') {
        vm.title = 'GAME OVER';
        rows(vm, o.scores);
        vm.sub = 'SCORE ' + pad(g.score) + (g.newBest ? ' \u00b7 NEW BEST' : '');
        vm.hint = 'Touch to play again';
        vm.leave = 'LEAVE';
        return vm;
    }

    if (o.paused) {
        vm.title = 'PAUSED';
        vm.sub = 'Swipe down again, or touch LEAVE';
        vm.hint = 'Touch to keep playing';
        vm.leave = 'LEAVE';
        return vm;
    }

    // Two jobs, two touches, so the face says which one it is waiting for: a touch
    // that should point the gun, or a touch that should pull the trigger. It goes
    // back to "take aim" the moment the marked rock is gone, which is the only cue
    // the player gets that the gun has nothing to shoot at.
    vm.hint = g.ship.target ? 'Tap to fire' : 'Tap a rock to take aim';
    return vm;
}

module.exports = {
    VERSION: VERSION,
    hud: hud,
    pad: pad,
    row: row
};
