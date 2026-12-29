'use strict';

// The three best rounds, and the initials that go with them. Pure numbers and
// letters: no files, no clock, no drawing. The skill owns the disk and the
// frames and hands this the time, so a whole name can be typed in a
// millisecond by the harness.
//
// One button is all the robot offers: a tap walks the letter on, and a letter is
// kept by leaving it alone. That is the only way to type three letters with a
// single finger and no keyboard, and it means the third letter can be entered
// without ever telling him "done".

var TOP = 3;

// Long enough that a slow tapper is never cut off, short enough that a name is
// not a wait: the caret moves on after about a second of stillness.
var LOCK_MS = 1100;

// The face asks for a name out loud, and a person has to hear it, look up and
// reach out, which takes longer than a hold. So the hold does not start until a
// finger says it is there: a name is never saved before he has had his turn.
// This is the give-up - twenty seconds of nothing is nobody home.
var IDLE_MS = 20000;

var LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
var UNKNOWN = '---';
var START = 'AAA';

// 'a c!' -> 'AC'; anything that is not a letter is not an initial.
function clean(value) {
    return String(value == null ? '' : value).toUpperCase().replace(/[^A-Z]/g, '').slice(0, TOP);
}

function letters(value) {
    var out = clean(value).split('');
    while (out.length < TOP) out.push('A');
    return out;
}

function points(value) {
    var number = parseInt(value, 10);
    if (!(number > 0)) return 0;
    return Math.min(number, 99999);
}

// Whatever came off the disk, as a board: three rows at most, highest first,
// with the initials it was given or a dash where there were none.
function rows(list) {
    var out = [];
    if (!list || !list.length) return out;
    for (var i = 0; i < list.length; i++) {
        var row = list[i] || {};
        var value = points(row.score);
        if (!value) continue;
        out.push({ initials: clean(row.initials) || UNKNOWN, score: value });
    }
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, TOP);
}

// A file from before the board existed holds one number. It comes back as one
// unnamed row, which the first real score replaces.
function load(raw) {
    var board = { scores: [], last: '' };
    if (!raw || typeof raw !== 'object') return board;
    board.scores = rows(raw.scores);
    if (!board.scores.length && points(raw.best)) {
        board.scores = [{ initials: UNKNOWN, score: points(raw.best) }];
    }
    board.last = clean(raw.last);
    return board;
}

function best(board) {
    return (board && board.scores && board.scores[0]) ? board.scores[0].score : 0;
}

// A tie with the third place does not get in: otherwise the same score could
// add a row every time it was replayed.
function qualifies(board, value) {
    var score = points(value);
    if (!score) return false;
    var list = (board && board.scores) || [];
    if (list.length < TOP) return true;
    return score > list[list.length - 1].score;
}

function place(board, initials, value) {
    var list = ((board && board.scores) || []).slice(0);
    var name = clean(initials) || UNKNOWN;
    var score = points(value);
    if (score) list.push({ initials: name, score: score });
    return {
        scores: rows(list),
        last: name === UNKNOWN ? ((board && board.last) || '') : name
    };
}

// Typing starts from the last name entered, so a second round on the same day
// is a name already in place rather than twenty-six taps back to it.
function open(board, now) {
    return {
        letters: letters((board && board.last) || START),
        at: 0,
        since: now,
        done: false,
        started: false
    };
}

function word(entry) {
    return entry && entry.letters ? entry.letters.join('') : '';
}

// One tap, one letter further on. Z comes round to A, and every tap restarts the
// hold, so a fast tapper is never cut off mid-letter.
function tap(entry, now) {
    if (!entry || entry.done) return '';
    var letter = entry.letters[entry.at];
    var at = LETTERS.indexOf(letter);
    entry.letters[entry.at] = LETTERS.charAt((at < 0 ? 0 : at + 1) % LETTERS.length);
    entry.since = now;
    entry.started = true;
    return 'letter';
}

// A letter is kept by leaving it alone. 'lock' when the caret moved on, 'done'
// when the third letter went down and the round is ready to be saved.
function settle(entry, now) {
    if (!entry || entry.done) return '';
    if (entry.started === false) {
        // Nothing has touched the face yet: the name is not the robot's to keep.
        if (now - entry.since < IDLE_MS) return '';
        entry.done = true;
        return 'done';
    }
    if (now - entry.since < LOCK_MS) return '';
    entry.at += 1;
    entry.since = now;
    if (entry.at >= TOP) {
        entry.at = TOP - 1;
        entry.done = true;
        return 'done';
    }
    return 'lock';
}

// What the face shows while typing: the caret is the letter a tap is on. The
// letters already kept stay plain, so the line reads left to right as progress.
function marks(entry) {
    var out = [];
    for (var i = 0; i < TOP; i++) {
        var letter = entry && entry.letters ? entry.letters[i] : 'A';
        out.push(entry && i === entry.at && !entry.done ? '[' + letter + ']' : letter);
    }
    return out.join('   ');
}

module.exports = {
    TOP: TOP,
    LOCK_MS: LOCK_MS,
    IDLE_MS: IDLE_MS,
    START: START,
    UNKNOWN: UNKNOWN,
    clean: clean,
    letters: letters,
    points: points,
    rows: rows,
    load: load,
    best: best,
    qualifies: qualifies,
    place: place,
    open: open,
    word: word,
    tap: tap,
    settle: settle,
    marks: marks
};
