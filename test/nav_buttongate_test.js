'use strict';
/*
 * nav_buttongate_test.js - iDrive Buttons Service (tools/nav-buttongate, id nav-buttongate): the library in the HMI.
 * Built for this machine (g++) with a stand-in HMI and CommonAPI (tools/nav-buttongate/test): every message is
 * passed on, the same object; nothing changed while the gate file is missing, old or names no key; with it fresh, a
 * short NAV / MAP press is hidden from the HMI, a key held 2 s reaches it; the log has FrontCCU's changes, not its
 * repeats nor the knob; the line limit holds; no log folder: nothing written, nothing broken; with mgu-inputgate.so
 * before or after it, both are called.
 * The committed nav-buttongate.so (built by build.sh with glibc 2.27): x86-64, nothing newer than the unit has.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'tools', 'nav-buttongate');
const INC = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'renderd', 'inputgate', 'vsomeip-include', 'interface', 'compat');
const GATE = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'renderd', 'prebuilt', 'mgu-inputgate.so');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'nbg-'));
const LOG = path.join(T, 'log'), GATEF = path.join(T, 'gate'), PRESSF = path.join(T, 'press'), TURNF = path.join(T, 'turn'), KEYF = path.join(T, 'key');
const sh = (cmd, args, env) => execFileSync(cmd, args, { encoding: 'utf8', env: Object.assign({}, process.env, env || {}) });

sh('g++', ['-std=c++14', '-shared', '-fPIC', '-I' + INC, '-o', path.join(T, 'libfakecapi.so'), path.join(DIR, 'test', 'fake_capi.cpp')]);
sh('g++', ['-std=c++14', '-I' + INC, '-o', path.join(T, 'hmi'), path.join(DIR, 'test', 'fake_hmi.cpp'), '-L' + T, '-lfakecapi', '-Wl,-rpath,' + T]);
sh('g++', ['-std=c++14', '-O2', '-Wall', '-Wextra', '-Werror', '-shared', '-fPIC', '-I' + INC, '-DNBG_LOG_DIR="' + LOG + '"', '-DNBG_GATE="' + GATEF + '"', '-DNBG_PRESS="' + PRESSF + '"', '-DNBG_TURN="' + TURNF + '"', '-DNBG_KEY="' + KEYF + '"',
    '-o', path.join(T, 'nbg.so'), path.join(DIR, 'nav-buttongate.cpp'), '-ldl']);
const SO = path.join(T, 'nbg.so'), HMI = path.join(T, 'hmi');
const run = (n, preload) => sh(HMI, [String(n)], { LD_PRELOAD: preload || SO });
// FrontCCU's button bytes in, what the HMI got out (one line each); lines: [wait ms, NAV, MAP] or [wait, 'hex...']
const seq = (lines, preload) => execFileSync(HMI, ['seq'], { encoding: 'utf8', env: Object.assign({}, process.env, { LD_PRELOAD: preload || SO }),
    input: lines.map((l) => l[0] + ' ' + (typeof l[1] === 'string' ? l[1] : '00 00 00 00 00 ' + hex(l[1]) + ' ' + hex(l[2]) + ' 07')).join('\n') + '\n' })
    .trim().split('\n').map((x) => { const b = x.split(' '); return [parseInt(b[5], 16), parseInt(b[6], 16)]; });
const hex = (n) => (n < 16 ? '0' : '') + n.toString(16);
const gate = (words, ageMs) => { fs.writeFileSync(GATEF, words); if (ageMs) { const t = (Date.now() - ageMs) / 1000; fs.utimesSync(GATEF, t, t); } };
const log = () => fs.readFileSync(path.join(LOG, 'hmi.log'), 'utf8').split('\n').filter((l) => l);
const reset = () => { fs.rmSync(LOG, { recursive: true, force: true }); fs.mkdirSync(LOG); };

// passed on untouched (the stand-in HMI exits 1 otherwise), and written down
reset();
assert.strictEqual(run(3).trim(), 'calls 9 bad 0');
let l = log();
assert(/^\d{13} start nav-buttongate 0\.2\.7 pid \d+ hook ok$/.test(l[0]), l[0]);
assert(/^\d{13} new b508\.8001 t02 i0001 len 9: 01 00 00 00 00 00 01 00 00$/.test(l[1]), l[1]);
assert(/^\d{13} ccu b508\.8001 t02 i0001 len 9: 01 00 00 00 00 00 01 00 00$/.test(l[2]), 'the buttons as they changed');
assert(/^\d{13} new b508\.8002 t02 i0001 len 5: 05 00 10 00 00$/.test(l[3]), 'the knob: its first message only');
assert(/^\d{13} new 1234\.8003 t02 i0001 len 1$/.test(l[4]), 'another service: no bytes');
assert.strictEqual(l.length, 5, 'the same buttons again: not written');
assert.strictEqual(fs.statSync(path.join(LOG, 'hmi.log')).mode & 0o777, 0o644, 'NAV Probe can read it');
assert(Math.abs(Number(l[0].split(' ')[0]) - Date.now()) < 60000, 'wall clock ms');

// the gate: no file, an old one, one without the key: the HMI gets the press
const press = [[0, 0, 0], [0, 1, 0], [100, 1, 0], [50, 0, 0]];
reset();
fs.rmSync(GATEF, { force: true });
assert.deepStrictEqual(seq(press), [[0, 0], [1, 0], [1, 0], [0, 0]], 'no gate file');
gate('nav map', 2000);
assert.deepStrictEqual(seq(press), [[0, 0], [1, 0], [1, 0], [0, 0]], 'an old one');
gate('map');
assert.deepStrictEqual(seq(press), [[0, 0], [1, 0], [1, 0], [0, 0]], 'MAP only');
// fresh with the key: a short press hidden, the car's repeats too; the next key the same; held 2 s: the HMI gets a press
gate('nav map');
assert.deepStrictEqual(seq([[0, 0, 0], [0, 1, 0], [100, 1, 0], [50, 0, 0], [0, 0, 1], [0, 0, 0]]), [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], 'hidden');
assert(log().some((x) => / nav hidden$/.test(x)) && log().some((x) => / map hidden$/.test(x)));
assert.deepStrictEqual(seq([[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 0, 2], [0, 0, 0]]), [[0, 0], [0, 0], [0, 1], [0, 2], [0, 0]], 'held: BMW');
assert(log().some((x) => / map held: to BMW$/.test(x)));
gate('nav map+');
assert.deepStrictEqual(seq([[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 0, 0], [0, 1, 0], [0, 2, 0], [0, 0, 0]]), [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [1, 0], [0, 0]], 'map+: held too');
assert(log().some((x) => / map hidden, held too$/.test(x)));
// the gate goes old while a key is down: hidden until it is let go; the next press: the HMI's
assert.deepStrictEqual(seq([[0, 0, 0], [0, 1, 0], [700, 1, 0], [0, 0, 0], [0, 1, 0]]), [[0, 0], [0, 0], [0, 0], [0, 0], [1, 0]]);
// the other buttons and other lengths: as they are
gate('nav map');
assert.deepStrictEqual(execFileSync(HMI, ['seq'], { encoding: 'utf8', env: Object.assign({}, process.env, { LD_PRELOAD: SO }), input: '0 01 00 00 01 01 00 00 07\n0 00 01\n' }).trim().split('\n'),
    ['01 00 00 01 01 00 00 07', '00 01']);
// 0.2.1: COM (byte 3) and MEDIA (byte 4) the same way, each by its own word; MENU (byte 0) never
const raw = (input) => execFileSync(HMI, ['seq'], { encoding: 'utf8', env: Object.assign({}, process.env, { LD_PRELOAD: SO }), input }).trim().split('\n');
gate('com media+');
assert.deepStrictEqual(raw('0 00 00 00 00 00 00 00 07\n0 01 00 00 01 01 00 00 07\n100 01 00 00 01 01 00 00 07\n0 00 00 00 00 00 00 00 07\n'),
    ['00 00 00 00 00 00 00 07', '01 00 00 00 00 00 00 07', '01 00 00 00 00 00 00 07', '00 00 00 00 00 00 00 07'], 'COM and MEDIA hidden, MENU not');
assert(log().some((x) => / com hidden media hidden, held too$/.test(x)), "one line for both");
assert.deepStrictEqual(raw('0 00 00 00 00 00 00 00 07\n0 00 00 00 01 01 00 00 07\n0 00 00 00 02 02 00 00 07\n0 00 00 00 02 02 00 00 07\n0 00 00 00 00 00 00 00 07\n'),
    ['00 00 00 00 00 00 00 07', '00 00 00 00 00 00 00 07', '00 00 00 01 00 00 00 07', '00 00 00 02 00 00 00 07', '00 00 00 00 00 00 00 07'], 'COM held 2 s: BMW\'s COM menu; MEDIA (+) stays hidden');
gate('nav map');
assert.deepStrictEqual(raw('0 00 00 00 00 00 00 00 07\n0 00 00 00 01 01 00 00 07\n'), ['00 00 00 00 00 00 00 07', '00 00 00 01 01 00 00 07'], 'not named: COM and MEDIA are the HMI\'s');

// 0.2.3: the wheel's keys (0xb505): each change written once, never the menu key, the roller; nothing changed, also with the gate fresh
reset();
assert.deepStrictEqual(execFileSync(HMI, ['any'], { encoding: 'utf8', env: Object.assign({}, process.env, { LD_PRELOAD: SO }),
    input: ['b505 8003 00', 'b505 8003 01', 'b505 8003 01', 'b505 8004 01', 'b505 8003 02', 'b505 8003 00', 'b505 8005 01', 'b505 8007 80', 'b505 8008 01'].map((x) => '0 ' + x).join('\n') + '\n' }).trim().split('\n'),
['00', '01', '01', '01', '02', '00', '01', '80', '01'], 'all passed on as they are');
assert.deepStrictEqual(log().filter((x) => / wheel /.test(x)).map((x) => x.replace(/^\d+ wheel /, '')), ['8003 1: 00', '8003 1: 01', '8004 1: 01', '8003 1: 02', '8003 1: 00'].map((x) => 'b505.' + x.slice(0, 4) + ' t02 i0001 len ' + x.slice(5)));
fs.rmSync(GATEF, { force: true });

// 0.2.4: the voice key (b505.8004) with the word "voice": a short press is a hold for the HMI, a hold a short press.
// steps: [ms from the last one, byte]; other messages all along every `every` ms (on another connection with other = true);
// what the HMI got for the key: [byte, ms since the first press by the driver]
const voice = (steps, o) => {
    o = Object.assign({ every: 20, tail: 1800, touch: true, words: 'voice' }, o || {});
    const lines = [], times = [];
    let at = 0;
    steps.forEach((s) => { at += s[0]; times.push([at, s[1]]); });
    const lead = 1300, all = [];
    for (let t = 0; t <= lead + at + o.tail; t += o.every) all.push([t, (o.other ? '*' : '') + '%% 1234 8001 aa']);
    times.forEach((s) => all.push([lead + s[0], '%% b505 8004 ' + hex(s[1])]));
    all.push([lead, '%% b505 8009 55']);                          // marks the first press
    all.sort((a, b) => a[0] - b[0] || (/8009/.test(b[1]) ? 1 : 0) - (/8009/.test(a[1]) ? 1 : 0));
    let last = 0;
    all.forEach((x) => { lines.push(x[1].replace('%%', String(x[0] - last))); last = x[0]; });
    reset();
    if (o.words) gate(o.words); else fs.rmSync(GATEF, { force: true });
    if (o.age) { const t = Date.now() / 1000 + lead / 1000 + o.age; fs.utimesSync(GATEF, t, t); }
    const touch = o.words && o.touch ? require('child_process').spawn('sh', ['-c', 'while :; do touch "$0"; sleep 0.1; done', GATEF]) : null;
    try {
        const got = execFileSync(HMI, ['any'], { encoding: 'utf8', env: Object.assign({}, process.env, { LD_PRELOAD: SO, FAKE_SAY: '1' }), input: lines.join('\n') + '\n' }).trim().split('\n').map((x) => x.split(' '));
        const t0 = Number(got.find((x) => x[2] === '8009')[0]);
        assert.strictEqual(got.filter((x) => x[1] === '1234').length, lines.filter((x) => / 1234 /.test(x)).length, 'every other message passes');
        return got.filter((x) => x[2] === '8004').map((x) => [parseInt(x[3], 16), Number(x[0]) - t0]);
    } finally { if (touch) touch.kill(); }
};
const near = (got, want, why) => {
    assert.deepStrictEqual(got.map((x) => x[0]), want.map((x) => x[0]), why + ': ' + JSON.stringify(got));
    want.forEach((w, i) => assert(got[i][1] >= w[1] - 15 && got[i][1] <= w[1] + 250, why + ' at ' + got[i][1] + ' ms, not ' + w[1]));
};
const said = () => log().filter((x) => / voice/.test(x)).map((x) => x.replace(/^\d+ /, '').replace(/\d+ ms/, 'N ms'));
near(voice([[0, 1], [150, 0]]), [[1, 150], [0, 1350]], 'a press: held for Siri');
assert.deepStrictEqual(said(), ['voice pressed: kept, longest gap N ms', 'voice short: hold to the HMI (Siri)', 'voice: Siri let go']);
near(voice([[0, 1], [900, 0]]), [[1, 500], [0, 650]], 'a hold: a press for BMW');
assert.deepStrictEqual(said(), ['voice pressed: kept, longest gap N ms', 'voice held: short press to BMW', 'voice: short press let go']);
near(voice([[0, 1], [100, 1], [500, 1], [600, 1], [100, 0]]), [[1, 500], [0, 650]], 'repeats while held');
// 0.2.5: pressed again while the HMI is told "held": Siri is stopped, by a short press after the hold
near(voice([[0, 1], [150, 0], [300, 1], [150, 0], [100, 0]]), [[1, 150], [0, 1050], [1, 1110], [0, 1260]], 'pressed again before Siri is there: stopped as soon as it is');
near(voice([[0, 1], [150, 0], [1050, 1], [150, 0]]), [[1, 150], [0, 1200], [1, 1260], [0, 1410]], 'pressed again with Siri there: at once');
assert.deepStrictEqual(said().slice(2), ['voice: Siri let go, pressed again', 'voice: short press to stop Siri', 'voice: short press let go']);
near(voice([[0, 1], [150, 0], [300, 1], [100, 0], [100, 1], [100, 0]]), [[1, 150], [0, 1050], [1, 1110], [0, 1260]], 'and once more: one stop');
near(voice([[0, 1], [150, 0]], { words: 'speech' }), [[1, 0], [0, 150]], 'Siri is on: as in the original');
near(voice([[0, 1], [100, 0], [1500, 1], [100, 0]]), [[1, 100], [0, 1300], [1, 1700], [0, 2900]], 'twice');
near(voice([[0, 3]]), [[3, 0]], 'not valid: as it is');
near(voice([[0, 1], [100, 3], [100, 1], [100, 0]]), [[3, 100], [1, 300], [0, 1500]], 'not valid after a press');
near(voice([[0, 1], [150, 0]], { words: null }), [[1, 0], [0, 150]], 'no gate file');
near(voice([[0, 1], [150, 0]], { words: 'nav+ map com' }), [[1, 0], [0, 150]], 'the gate without the word (no CarPlay)');
near(voice([[0, 1], [150, 0]], { touch: false, age: -5 }), [[1, 0], [0, 150]], 'an old gate');
near(voice([[0, 1], [150, 0]], { touch: false, age: -0.3 }), [[1, 150], [0, 1350]], 'the gate goes old meanwhile: finished all the same');
near(voice([[0, 1], [150, 0]], { every: 500 }), [[1, 0], [0, 150]], 'too few messages: BMW has it');
assert(/^voice left to BMW: longest gap/.test(said()[0]), said()[0]);
near(voice([[0, 1], [150, 0]], { other: true }), [[1, 0], [0, 150]], 'messages on another connection do not count');
// 0.2.5: the joystick (b508.8002, byte 4) held with the app's word for that tilt: kept from the HMI; let go earlier: the car's own messages
const tilts = (steps, o) => {
    o = Object.assign({ words: 'nav+ tn400 tw700', every: 20 }, o || {});
    const all = [];
    let at = 0;
    steps.forEach((s, i) => { at += s[0]; all.push([1300 + at, 'b508 8002 ' + hex(i + 1) + ' 00 ' + hex(s[2] || 0) + ' 00 ' + hex(s[1])]); });
    for (let t = 0; t <= 1300 + at + 300; t += o.every) all.push([t, '1234 8001 aa']);
    all.sort((a, b) => a[0] - b[0]);
    let last = 0;
    const input = all.map((x) => { const l = (x[0] - last) + ' ' + x[1]; last = x[0]; return l; }).join('\n') + '\n';
    reset(); gate(o.words);
    const touch = require('child_process').spawn('sh', ['-c', 'while :; do touch "$0"; sleep 0.1; done', GATEF]);
    try {
        return execFileSync(HMI, ['any'], { encoding: 'utf8', env: Object.assign({}, process.env, { LD_PRELOAD: SO, FAKE_SAY: '1' }), input }).trim().split('\n').map((x) => x.split(' '))
            .filter((x) => x[2] === '8002').map((x) => ({ seq: parseInt(x[3], 16), knob: parseInt(x[5], 16), tilt: parseInt(x[7], 16), t: Number(x[0]) }));
    } finally { touch.kill(); }
};
const brief = (g) => g.map((x) => [x.seq, x.tilt]);
let g = tilts([[0, 0], [100, 1], [150, 0]]);
assert.deepStrictEqual(brief(g), [[1, 0], [2, 1], [3, 0]], 'short: the car\'s own messages, in order');
assert(g[2].t - g[1].t >= 55 && g[2].t - g[1].t < 200, 'with a time between them: ' + (g[2].t - g[1].t));
assert.deepStrictEqual(brief(tilts([[0, 0], [100, 1], [600, 0], [100, 0]])), [[1, 0], [3, 0], [4, 0]], 'held: the HMI never hears of it');
assert(log().some((x) => / tilt held: kept from BMW$/.test(x)));
g = tilts([[0, 0], [100, 10, 1], [300, 10, 2], [1700, 11, 2], [100, 0, 2]]);
assert.deepStrictEqual(g.map((x) => [x.seq, x.knob, x.tilt]), [[1, 0, 0], [3, 2, 0], [4, 2, 0], [5, 2, 0]], 'turned while held: the turn passes; "long" does not');
assert.deepStrictEqual(brief(tilts([[0, 0], [50, 4], [600, 0], [50, 7], [50, 0]])), [[1, 0], [2, 4], [3, 0], [4, 7], [5, 0]], 'the tilts without a word: BMW\'s');
assert.deepStrictEqual(brief(tilts([[0, 0], [50, 1], [100, 0], [20, 1], [100, 0]])), [[1, 0], [2, 1], [3, 0], [4, 1], [5, 0]], 'two quick short ones: both');
assert.deepStrictEqual(brief(tilts([[0, 0], [50, 1], [600, 4], [50, 0]])), [[1, 0], [3, 4], [4, 0]], 'over to another one');
assert.deepStrictEqual(brief(tilts([[0, 0], [50, 1], [100, 0]], { every: 500 })), [[1, 0], [2, 1], [3, 0]], 'few messages: both at once');
assert.deepStrictEqual(brief(tilts([[0, 0], [50, 1], [600, 0]], { words: 'nav+ media voice' })), [[1, 0], [2, 1], [3, 0]], 'no word: as in the original');
fs.rmSync(GATEF, { force: true });
// 0.2.6: the knob pressed for an app: each new time of the press file is one press, let go 0.1 s later
const knob = (steps, o) => {                                  // steps: [ms, seq, position, press, tilt]; asks: when the file is written, ms
    o = Object.assign({ every: 20, asks: [300], words: '', tail: 600 }, o || {});
    const all = [], lead = 1300;
    steps.forEach((s) => all.push([s[0] < 0 ? 0 : lead + s[0], 'b508 8002 ' + s.slice(1, 2).map(hex) + ' 00 ' + s.slice(2).map(hex).join(' ')]));
    for (let t = 0; t <= lead + Math.max(0, ...o.asks) + o.tail; t += o.every) all.push([t, '1234 8001 aa']);
    all.push([lead, '1234 8009 55']);
    all.sort((a, b) => a[0] - b[0]);
    let last = 0;
    const input = all.map((x) => { const l = (x[0] - last) + ' ' + x[1]; last = x[0]; return l; }).join('\n') + '\n';
    reset(); fs.rmSync(PRESSF, { force: true }); fs.rmSync(TURNF, { force: true });
    (o.turns || []).forEach((q) => { o.tail = Math.max(o.tail, q[0]); });
    if (o.old) { fs.writeFileSync(PRESSF, 'x'); const t = Date.now() / 1000 - 5; fs.utimesSync(PRESSF, t, t); }
    if (o.words) gate(o.words);
    const sh2 = [];
    const spawn = require('child_process').spawn;
    if (o.words) sh2.push(spawn('sh', ['-c', 'while :; do touch "$0"; sleep 0.1; done', GATEF]));
    (o.turns || []).forEach((q) => sh2.push(spawn('sh', ['-c', 'sleep ' + (lead + q[0]) / 1000 + '; printf %s "$1" > "$0"', TURNF, String(q[1])])));
    if (!o.old) o.asks.forEach((ms) => sh2.push(spawn('sh', ['-c', 'sleep ' + (lead + ms) / 1000 + '; echo 1 > "$0"', PRESSF])));
    try {
        const got = execFileSync(HMI, ['any'], { encoding: 'utf8', env: Object.assign({}, process.env, { LD_PRELOAD: SO, FAKE_SAY: '1' }), input }).trim().split('\n').map((x) => x.split(' '));
        const t0 = Number(got.find((x) => x[2] === '8009')[0]);
        return got.filter((x) => x[2] === '8002').map((x) => x.slice(3).map((b) => parseInt(b, 16)).concat(Number(x[0]) - t0));
    } finally { sh2.forEach((c) => c.kill()); fs.rmSync(GATEF, { force: true }); fs.rmSync(PRESSF, { force: true }); }
};
const bytes = (r) => r.map((x) => x.slice(0, 5)), kn = () => log().filter((x) => / knob: /.test(x)).map((x) => x.replace(/^\d+ knob: /, ''));
let k = knob([[-1, 5, 16, 0, 0]]);
assert.deepStrictEqual(bytes(k), [[5, 0, 16, 0, 0], [6, 0, 16, 1, 0], [7, 0, 16, 0, 0]], 'pressed and let go, the knob where it was');
assert(k[1][5] >= 280 && k[1][5] < 600 && k[2][5] - k[1][5] >= 95 && k[2][5] - k[1][5] < 250, JSON.stringify(k));
assert.deepStrictEqual(kn(), ['pressed for the app']);
assert.deepStrictEqual(bytes(knob([[-1, 14, 16, 0, 0]], { asks: [200, 700] })), [[14, 0, 16, 0, 0], [0, 0, 16, 1, 0], [1, 0, 16, 0, 0], [2, 0, 16, 1, 0], [3, 0, 16, 0, 0]], 'twice; the count goes round after 14');
assert.deepStrictEqual(bytes(knob([[-1, 5, 16, 0, 0]], { old: true })), [[5, 0, 16, 0, 0]], 'a file from before');
assert.deepStrictEqual(bytes(knob([[0, 5, 16, 1, 0], [600, 6, 16, 0, 0]])), [[5, 0, 16, 1, 0], [6, 0, 16, 0, 0]], 'the knob is pressed by hand');
assert.deepStrictEqual(kn(), ['not pressed, it is in use']);
assert.deepStrictEqual(bytes(knob([[-1, 5, 16, 0, 0]], { every: 500 })), [[5, 0, 16, 0, 0]]);
assert.deepStrictEqual(kn(), ['not pressed, too few messages']);
assert.deepStrictEqual(knob([], {}), [], 'the knob never said anything yet');
// the joystick beside it, with its word: kept from the HMI as before; and turned right after: every message of the car arrives
assert.deepStrictEqual(bytes(knob([[-1, 1, 0, 0, 0], [0, 2, 0, 0, 1], [600, 3, 0, 0, 0]], { asks: [900], words: 'tn400' })), [[1, 0, 0, 0, 0], [3, 0, 0, 0, 0], [4, 0, 0, 1, 0], [5, 0, 0, 0, 0]]);
k = bytes(knob([[-1, 5, 16, 0, 0]].concat(Array.from({ length: 20 }, (x, i) => [200 + 40 * i, i % 15, 17 + i, 0, 0]))));
assert.strictEqual(k.filter((x) => x[3] === 1).length, 1); k.forEach((x, i) => { if (x[3] === 1) assert.deepStrictEqual(k[i + 1].slice(1), [0, x[2], 0, 0], 'let go before the knob goes on'); });
assert.deepStrictEqual(Array.from(new Set(k.map((x) => x[2]))), [16].concat(Array.from({ length: 20 }, (x, i) => 17 + i)));

// 0.2.7: the knob turned for an app: the position goes on, and the car's own later ones too; a press after it is at the new place
const turned = (steps, turns, o) => bytes(knob(steps, Object.assign({ asks: [], turns, tail: 1100 }, o || {})));
assert.deepStrictEqual(turned([[-1, 5, 16, 0, 0], [800, 6, 17, 0, 0]], [[200, 1], [400, 1], [600, -1]]), [[5, 0, 16, 0, 0], [6, 0, 17, 0, 0], [7, 0, 18, 0, 0], [8, 0, 17, 0, 0], [6, 0, 18, 0, 0]]);
assert.deepStrictEqual(kn(), ['turned for the app'], 'one line for a row of them');
assert.deepStrictEqual(turned([[-1, 5, 0, 0, 0]], [[200, -2]]), [[5, 0, 0, 0, 0], [6, 255, 254, 0, 0]], 'below 0 it goes round');
assert.deepStrictEqual(turned([[-1, 5, 0, 0, 0]], [[200, -1]]), [[5, 0, 0, 0, 0], [6, 255, 254, 0, 0]], 'never ffff');
assert.deepStrictEqual(turned([[-1, 5, 255, 0, 0]], [[200, 1]]), [[5, 0, 255, 0, 0], [6, 1, 0, 0, 0]], 'both bytes');
assert.deepStrictEqual(turned([[-1, 5, 16, 0, 0]], [[200, 1]], { asks: [500] }), [[5, 0, 16, 0, 0], [6, 0, 17, 0, 0], [7, 0, 17, 1, 0], [8, 0, 17, 0, 0]], 'then pressed');
assert.deepStrictEqual(turned([[0, 5, 16, 1, 0]], [[200, 1]]), [[5, 0, 16, 1, 0]]); assert.deepStrictEqual(kn(), ['not turned, it is in use']);
for (const bad of [9, 0, 'x', '-']) assert.deepStrictEqual(turned([[-1, 5, 16, 0, 0]], [[200, bad]]), [[5, 0, 16, 0, 0]], String(bad));
assert.deepStrictEqual(turned([[-1, 5, 16, 0, 0]], [[200, 1]], { every: 500 }), [[5, 0, 16, 0, 0]]); assert.deepStrictEqual(kn(), ['not turned, too few messages']);
// 0.2.7: a button pressed for an app: down, 0.12 s later up; the car's own repeats meanwhile do not end it
const button = (steps, asks, o) => {                          // steps: [ms, eight bytes]; asks: [ms, name]
    o = Object.assign({ every: 20, words: '' }, o || {});
    const all = [], lead = 1300;
    steps.forEach((s) => all.push([s[0] < 0 ? 0 : lead + s[0], 'b508 8001 ' + s[1]]));
    for (let t = 0; t <= lead + 1100; t += o.every) all.push([t, '1234 8001 aa']);
    all.push([lead, '1234 8009 55']);
    all.sort((a, b) => a[0] - b[0]);
    let last = 0;
    const input = all.map((x) => { const l = (x[0] - last) + ' ' + x[1]; last = x[0]; return l; }).join('\n') + '\n';
    reset(); fs.rmSync(KEYF, { force: true });
    if (o.words) gate(o.words);
    const { spawn } = require('child_process'), kids = asks.map((q) => spawn('sh', ['-c', 'sleep ' + (lead + q[0]) / 1000 + '; printf %s "$1" > "$0"', KEYF, q[1]]));
    if (o.words) kids.push(spawn('sh', ['-c', 'while :; do touch "$0"; sleep 0.1; done', GATEF]));
    try {
        const got = execFileSync(HMI, ['any'], { encoding: 'utf8', env: Object.assign({}, process.env, { LD_PRELOAD: SO, FAKE_SAY: '1' }), input }).trim().split('\n').map((x) => x.split(' '));
        const t0 = Number(got.find((x) => x[2] === '8009')[0]);
        return got.filter((x) => x[2] === '8001' && x.length > 6).map((x) => [x.slice(3).map((b) => parseInt(b, 16)).join(''), Number(x[0]) - t0]);
    } finally { kids.forEach((c) => c.kill()); fs.rmSync(GATEF, { force: true }); fs.rmSync(KEYF, { force: true }); }
};
const bn = () => log().filter((x) => / button: /.test(x)).map((x) => x.replace(/^\d+ button: /, '')), Z = '00 00 00 00 00 00 00 07';
for (const [w, i] of [['menu', 0], ['com', 3], ['media', 4], ['nav', 5], ['map', 6]]) {
    const r = button([[-1, Z]], [[200, w]]), want = ['0', '0', '0', '0', '0', '0', '0', '7'];
    want[i] = '1';
    assert.deepStrictEqual(r.map((x) => x[0]), ['00000007', want.join(''), '00000007'], w);
    assert(r[2][1] - r[1][1] >= 115 && r[2][1] - r[1][1] < 220, w + ' ' + JSON.stringify(r));
    assert.deepStrictEqual(bn(), [w + ' pressed for the app']);
}
{
    const r = button([[-1, Z]].concat([0, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500].map((t) => [t, Z])), [[200, 'nav']]).map((x) => x[0]);
    const a = r.indexOf('00000107'), b = r.lastIndexOf('00000107');
    assert(a > 0 && b > a && r.slice(a, b + 1).every((x) => x === '00000107') && r[b + 1] === '00000007', 'the repeats: ' + r);
}
assert.deepStrictEqual(button([[-1, Z]], [[200, 'volume']]).length, 1); assert.deepStrictEqual(bn(), []);
assert.deepStrictEqual(button([[-1, Z]], [[200, 'map']], { every: 500 }).length, 1); assert.deepStrictEqual(bn(), ['map not pressed, too few messages']);
assert.deepStrictEqual(button([[0, '01 00 00 00 00 00 00 07']], [[200, 'map']]).length, 1); assert.deepStrictEqual(bn(), ['map not pressed, a button is held']);
// a button hidden from the HMI for the app is held too; and the app's sign for a button it has itself reaches the HMI
assert.deepStrictEqual(button([[-1, Z], [0, '00 00 00 00 00 01 00 07']], [[200, 'map']], { words: 'nav+' }).map((x) => x[0]), ['00000007', '00000007']); assert.deepStrictEqual(bn(), ['map not pressed, a button is held']);
assert.deepStrictEqual(button([[-1, Z]], [[200, 'nav']], { words: 'nav+' }).map((x) => x[0]), ['00000007', '00000107', '00000007']);
// the joystick kept for an app after a turn: its message has the new place too
assert.deepStrictEqual(turned([[-1, 1, 0, 0, 0], [500, 2, 0, 0, 1], [600, 3, 0, 0, 0]], [[200, 1]], { words: 'tn400' }).map((x) => x.slice(1)), [[0, 0, 0, 0], [0, 1, 0, 0], [0, 1, 0, 1], [0, 1, 0, 0]]);

// the line limit, and the size limit (256 KB, then a new file and one old one)
reset();
seq(Array.from({ length: 6000 }, (x, i) => [0, 0, i % 2]));
l = log();
assert(/line limit reached/.test(fs.readFileSync(path.join(LOG, 'hmi.log'), 'utf8')));
const old = fs.readFileSync(path.join(LOG, 'hmi.log.1'), 'utf8').split('\n').filter((x) => x);
assert(fs.statSync(path.join(LOG, 'hmi.log.1')).size <= 64 * 1024 + 200, 'the old file is about 64 KB: 128 KB in all');
assert(old.length && l.length && old.length + l.length < 5000, 'older lines are dropped');

// no log folder: nothing written, the HMI goes on
fs.rmSync(LOG, { recursive: true, force: true });
assert.strictEqual(run(2).trim(), 'calls 6 bad 0');
assert(!fs.existsSync(LOG));

// together with mgu-inputgate.so, in both orders: every message reaches the real function once, untouched (no app
// holds the controller here, so inputgate changes nothing either)
for (const order of [[GATE, SO], [SO, GATE]]) {
    reset();
    assert.strictEqual(run(2, order.join(' ')).trim(), 'calls 6 bad 0', order.join(' '));
    assert(/ new b508\.8001 /.test(log()[1]));
}

// the library that goes to the car
const bin = path.join(DIR, 'nav-buttongate.so');
assert(/ELF 64-bit LSB shared object, x86-64/.test(sh('file', [bin])));
const vers = Array.from(new Set(sh('objdump', ['-T', bin]).match(/\((GLIBC|GLIBCXX|CXXABI|GCC)_[0-9.]+\)/g)));
vers.forEach((v) => {
    const m = /\((\w+?)_([0-9.]+)\)/.exec(v), n = m[2].split('.').map(Number);
    if (m[1] === 'GLIBC') assert(n[0] === 2 && (n[1] || 0) <= 27, v + ': the unit has glibc 2.27');
    if (m[1] === 'GLIBCXX') assert((n[2] || 0) <= 24, v + ': the unit has GCC 7\'s libstdc++');
});
assert(/nav-buttongate 0\.2\.7: hides a short NAV\/MAP\/COM\/MEDIA press/.test(sh('strings', [bin])), 'the committed library is this version');

// the Store package: files, units, drop-in; the guard as mgu-inputgate's with our names
const comp = JSON.parse(fs.readFileSync(path.join(DIR, 'component.json'), 'utf8'));
assert.strictEqual(comp.version, '0.2.7');
assert.strictEqual(comp.title, 'iDrive Buttons Service');
assert.deepStrictEqual(comp.restart, [], 'an install restarts nothing: it loads at the next start');
sh('python3', [path.join(ROOT, 'release', 'pack_tool.py'), DIR, T]);
assert(fs.existsSync(path.join(T, 'nav-buttongate@' + comp.version + '.tgz')));
const guard = fs.readFileSync(path.join(DIR, 'guard.sh'), 'utf8');
sh('sh', ['-n', path.join(DIR, 'guard.sh')]);
assert(/MAX=2/.test(guard) && /chmod 1777 "\$D\/log"/.test(guard) && /chmod 1777 \/run\/nav-buttongate/.test(guard) && !/mgu-inputgate\.so/.test(guard));
assert(/After=mgu-inputgate-guard\.service/.test(fs.readFileSync(path.join(DIR, 'nav-buttongate-guard.service'), 'utf8')), 'the controller gate merged in');
assert('zz-nav-buttongate.conf' > 'zz-mgu-inputgate.conf', 'our drop-in is read last, its LD_PRELOAD holds both');
const ext = JSON.parse(fs.readFileSync(path.join(ROOT, 'release', 'extra_components.json'), 'utf8'));
const tool = ext.components.find((c) => c.id === 'nav-buttongate');
assert(tool && tool.kind === 'tool' && tool.title === comp.title, 'in the Store under its new name');
assert.strictEqual(tool.description, comp.description, 'the owner (2026-12-25): short, in English only');
assert(/^Needed for iDrive Buttons, Auto Drive Mode X and iDrive Touchpad\./.test(comp.description));
assert(ext.removed.indexOf('nav_probe') >= 0 && !ext.components.some((c) => c.id === 'nav_probe'), 'NAV Probe is out of the Store again: iDrive Touchpad does its work (2026-12-31)');

fs.rmSync(T, { recursive: true, force: true });
console.log('nav button gate: ok');
