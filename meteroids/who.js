'use strict';

// Who lives here. The robot already keeps a list of the people in its loop -
// first name, last name, nickname - and the app that set him up filled it in.
// So the initials on the board do not have to be typed with one finger on a
// face that is not a keyboard: they can be read off the list, and the only
// question left is which person just played.
//
// This module is the reading, not the asking: it takes whatever `kb` object it
// is given, so the harness can hand it a fake list and the robot hands it the
// real one.

var board = require('./board');

// The most rows the face has room for, including "type my own".
var MAX = 3;

// 'Christopher', 'Hamilton' -> 'CH'. Either half missing is no initials at all:
// a name made of one letter is not worth putting on a board.
function initials(first, last) {
    var a = String(first == null ? '' : first).toUpperCase().replace(/[^A-Z]/g, '');
    var b = String(last == null ? '' : last).toUpperCase().replace(/[^A-Z]/g, '');
    if (!a || !b) return '';
    return (a.charAt(0) + b.charAt(0)).slice(0, board.TOP);
}

// One loop member as the picker wants it. `node.data` is where jibo-kb keeps the
// fields; getWrittenName() prefers the nickname, which is what he is called.
function person(node, owner) {
    if (!node || node.isJibo) return null;
    var data = node.data || {};
    var mark = initials(data.firstName, data.lastName);
    if (!mark) return null;
    var name = '';
    try { name = String(node.getWrittenName() || ''); } catch (error) { name = ''; }
    if (!name) {
        name = String(data.firstName || '') + ' ' + String(data.lastName || '');
    }
    name = name.replace(/\s+/g, ' ').trim().toUpperCase();
    return { initials: mark, name: name, owner: !!owner };
}

// The people who could have played, the owner first because the odds are he is
// the one holding the controller.
function order(list) {
    var out = [];
    var i;
    for (i = 0; i < list.length; i++) if (list[i].owner) out.push(list[i]);
    for (i = 0; i < list.length; i++) if (!list[i].owner) out.push(list[i]);
    return out.slice(0, MAX);
}

// Read the loop. `callback(error, people)`, and people is [] rather than an
// error whenever the answer is simply "nobody is enrolled" - a robot with no
// names is not broken, it just has to ask for one the old way.
function read(kb, callback) {
    var done = false;
    var finish = function (error, people) {
        if (done) return;
        done = true;
        callback(error || null, people || []);
    };
    if (!kb || !kb.loop || typeof kb.loop.loadLoop !== 'function') {
        return finish(null, []);
    }
    // The owner is only a sort order, so a root that will not load means the
    // list comes back in whatever order the loop holds, not that it is lost.
    var load = function (ownerId) {
        try {
            kb.loop.loadLoop(function (error, nodes) {
                if (error || !nodes || !nodes.length) return finish(error, []);
                var people = [];
                for (var i = 0; i < nodes.length; i++) {
                    var node = nodes[i];
                    var made = person(node, ownerId && node && node.id === ownerId);
                    if (made) people.push(made);
                }
                finish(null, order(people));
            });
        } catch (error) {
            finish(null, []);
        }
    };
    if (typeof kb.loop.loadRoot !== 'function') return load(null);
    try {
        kb.loop.loadRoot(function (error, root) {
            var ownerId = null;
            try {
                var edges = (root && root.getEdges) ? (root.getEdges('owner') || []) : [];
                if (edges.length) ownerId = edges[0];
            } catch (error2) { ownerId = null; }
            load(ownerId);
        });
    } catch (error) {
        load(null);
    }
}

module.exports = {
    MAX: MAX,
    initials: initials,
    person: person,
    order: order,
    read: read
};
