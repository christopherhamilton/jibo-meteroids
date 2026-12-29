'use strict';

// Checks the installer ZIP against the rules BEacon enforces, so a failed
// install on the robot is never a surprise. Run after build.sh:
//
//   node tools/check-zip.js
//   node tools/check-zip.js ../jibo-meteroids-kit-1.7.2.zip

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// The kit names itself after the manifest, so the default is this project's own ZIP and
// not whatever happened to be next to it: this file came from the phone project and
// defaulted to `jibo-phone-kit.zip` until 1.7.2, so the one command meant to catch a bad
// installer was reading a different installer.
const version = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8')).version;
const file = process.argv[2] || path.join(__dirname, '..', '..', 'jibo-meteroids-kit-' + version + '.zip');
const raw = fs.readFileSync(file);

function fail(message) {
    console.error('FAIL ' + message);
    process.exitCode = 1;
}

function entries() {
    // Walk the central directory backwards: no dependency, works on Node 6.
    const out = [];
    let end = raw.length - 22;
    while (end > 0 && raw.readUInt32LE(end) !== 0x06054b50) end--;
    if (end <= 0) throw new Error('not a zip');
    const count = raw.readUInt16LE(end + 10);
    let offset = raw.readUInt32LE(end + 16);
    for (let i = 0; i < count; i++) {
        if (raw.readUInt32LE(offset) !== 0x02014b50) break;
        const method = raw.readUInt16LE(offset + 10);
        const compressed = raw.readUInt32LE(offset + 20);
        const size = raw.readUInt32LE(offset + 24);
        const nameLength = raw.readUInt16LE(offset + 28);
        const extraLength = raw.readUInt16LE(offset + 30);
        const commentLength = raw.readUInt16LE(offset + 32);
        const localOffset = raw.readUInt32LE(offset + 42);
        const name = raw.toString('utf8', offset + 46, offset + 46 + nameLength);
        out.push({ name, method, compressed, size, localOffset });
        offset += 46 + nameLength + extraLength + commentLength;
    }
    return out;
}

function readEntry(entry) {
    const nameLength = raw.readUInt16LE(entry.localOffset + 26);
    const extraLength = raw.readUInt16LE(entry.localOffset + 28);
    const start = entry.localOffset + 30 + nameLength + extraLength;
    const body = raw.slice(start, start + entry.compressed);
    return entry.method === 0 ? body : zlib.inflateRawSync(body);
}

const list = entries();
const names = list.map((entry) => entry.name).filter((name) => !name.endsWith('/'));

if (raw.length > 32 * 1024 * 1024) fail('ZIP is larger than 32 MB');
if (list.length > 1024) fail('more than 1024 files');

const manifestEntry = list.find((entry) => /(^|\/)manifest\.json$/.test(entry.name));
if (!manifestEntry) fail('no manifest.json');
const depth = manifestEntry ? manifestEntry.name.split('/').length - 1 : 0;
if (depth > 1) fail('manifest.json is deeper than one folder');

let manifest = {};
try {
    manifest = JSON.parse(readEntry(manifestEntry).toString('utf8'));
} catch (error) {
    fail('manifest.json is not valid JSON: ' + error.message);
}

if (manifest.type !== 'skill') fail('manifest type must be "skill"');
if (!/^\d+\.\d+\.\d+/.test(String(manifest.version))) fail('version must be semantic');
if (!manifest.supported || String(manifest.supported) < '3.2.0') fail('supported must be 3.2.0 or newer');

const root = manifestEntry ? manifestEntry.name.replace(/manifest\.json$/, '') : '';
if (!names.includes(root + 'icon.png')) fail('icon.png must sit next to manifest.json');

const packages = list.filter((entry) => /(^|\/)package\.json$/.test(entry.name) &&
    (entry.name.split('/').length - 1) <= 1);
if (packages.length !== 1) fail('exactly one package.json at the top or one folder down, found ' + packages.length);

const packageEntry = packages[0];
let pkg = {};
try {
    pkg = JSON.parse(readEntry(packageEntry).toString('utf8'));
} catch (error) {
    fail('package.json is not valid JSON: ' + error.message);
}
if (!/^@be\/[a-z0-9-]{1,80}$/.test(String(pkg.name))) fail('package name must be @be/<lower-case-dashes>');
if (!pkg.jibo || pkg.jibo.type !== 'asset-pack') fail('package.json jibo.type must be "asset-pack"');
const packageDir = packageEntry.name.replace(/package\.json$/, '');
const main = packageDir + String(pkg.main || '');
if (!names.includes(main)) fail('package main ' + main + ' is not in the ZIP');
if (pkg.jibo.background && !names.includes(packageDir + pkg.jibo.background)) {
    fail('background script ' + packageDir + pkg.jibo.background + ' is not in the ZIP');
}
if (pkg.jibo.main && !names.includes(packageDir + pkg.jibo.main)) fail('jibo.main is not in the ZIP');

const allowed = ['microphone', 'camera', 'background', 'local-network', 'jibo-apis',
    'read-jibo-files', 'edit-jibo-files', 'read-kb', 'edit-kb', 'run-programs'];
(manifest.permissions || []).forEach((permission) => {
    if (allowed.indexOf(permission) < 0) fail('unknown permission ' + permission);
});

// Launch phrases must be specific: the words before the first slot (or the whole
// phrase) need at least one word that isn't an everyday word, or BEacon refuses
// the ZIP with "... is too general to be a launch phrase".
const EVERYDAY = [
    'a', 'an', 'the', 'me', 'my', 'mine', 'us', 'our', 'you', 'your', 'it', 'its',
    'this', 'that', 'these', 'those', 'what', 'how', 'why', 'when', 'who', 'which',
    'is', 'are', 'was', 'were', 'be', 'been', 'am', 'do', 'does', 'did', 'have', 'has',
    'can', 'could', 'would', 'will', 'shall', 'should', 'may', 'might', 'must',
    'tell', 'say', 'says', 'speak', 'play', 'show', 'open', 'start', 'stop', 'go',
    'read', 'reading', 'again', 'please', 'now', 'more', 'some', 'any', 'all',
    'to', 'for', 'of', 'in', 'on', 'at', 'with', 'and', 'or', 'but', 'from', 'by',
    'i', 'we', 'he', 'she', 'they', 'them', 'him', 'her', 'there', 'here',
    'story', 'stories', 'book', 'books', 'joke', 'song', 'music'
];
const phrases = manifest.phrases || [];
if (!phrases.length) fail('no launch phrases (BEacon accepts skills without them, but a menu-only skill needs ?menuButton)');
if (phrases.length > 20) fail('more than 20 launch phrases');
phrases.forEach((phrase) => {
    const text = String(phrase);
    if (text.length > 100) fail('phrase too long: ' + text);
    if (/\{[^}]+\}\s+\{[^}]+\}/.test(text)) fail('two slots next to each other: ' + text);
    const beforeSlot = text.split('{')[0];
    const words = beforeSlot.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    if (!words.length) fail('phrase starts with a slot: ' + text);
    const specific = words.filter((word) => EVERYDAY.indexOf(word) < 0);
    if (!specific.length) fail('phrase is too general for BEacon: "' + text + '"');
});

if (pkg.name && packages.length === 1) {
    const iconPath = root + 'icon.png';
    const icon = list.find((entry) => entry.name === iconPath);
    if (icon) {
        const bytes = readEntry(icon);
        if (bytes.slice(1, 4).toString() !== 'PNG') fail('icon.png is not a PNG');
        const width = bytes.readUInt32BE(16);
        const height = bytes.readUInt32BE(20);
        if (width !== 330 || height !== 330) fail('icon.png should be 330x330, is ' + width + 'x' + height);
        console.log('icon ' + width + 'x' + height + ', ' + bytes.length + ' bytes');
    }
}

if (!process.exitCode) {
    console.log('ok   ' + path.basename(file) + ', ' + names.length + ' files, ' +
        Math.round(raw.length / 1024) + ' KB, ' + manifest.name + ' ' + manifest.version);
}
