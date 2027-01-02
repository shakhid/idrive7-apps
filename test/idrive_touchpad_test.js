'use strict';
/**
 * test/idrive_touchpad_test.js - iDrive Touchpad: what a finger on the knob does (touch.js and hand.js on a fake clock: the drags and
 * their directions, the zooms, the map's own buttons in CarPlay, the knob being turned, touch mode on only when allowed and never a
 * fight), main.js with a stand-in car, the drawn pages in both languages, and app.json, the words and the font.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..'), APP = path.join(ROOT, 'apps', 'idrive_touchpad');
const KIT = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit');
const spec = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
const FILES = fs.readdirSync(APP).filter((f) => /\.js$/.test(f));
const S = fs.mkdtempSync(path.join(os.tmpdir(), 'idtp_'));
process.on('exit', () => fs.rmSync(S, { recursive: true, force: true }));
FILES.forEach((f) => fs.copyFileSync(path.join(APP, f), path.join(S, f)));
fs.cpSync(path.join(KIT, 'runtime'), path.join(S, 'kit'), { recursive: true });
fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__idtp = a; } };\n');
const { createTouch, CARPLAY, BMW_MAP, MAX_ASKS } = require(path.join(S, 'touch'));
const { createHand, MAPS, BMW_HERE } = require(path.join(S, 'hand'));

let passed = 0;
const tests = [], test = (name, fn) => tests.push([name, fn]);
const flush = () => new Promise((res) => setImmediate(res));
const defaults = () => { const c = {}; spec.settings.forEach((s) => { c[s.key] = s.default; }); return c; };
// most tests turn the pages with one finger

/** a PDU back to its fingers */
function fingers(b) {
    const d = Buffer.alloc(48);
    for (let w = 0; w < 12; w++) b.copy(d, 4 * w, 20 + 8 * w, 24 + 8 * w);
    return Array.from({ length: d[17] }, (x, i) => ({ x: d.readUInt16BE(18 + 6 * i), y: d.readUInt16BE(20 + 6 * i), ev: d[23 + 6 * i] >> 4, id: d[23 + 6 * i] & 15 }));
}
function rig(cfg, screen) {
    const r = { cfg: Object.assign(defaults(), cfg), screen: screen || 20022, parked: true, sent: [], modes: [], logs: [], flags: [], mode: 3 };
    let t = 1000;
    const timers = [], setT = (fn, ms) => { timers.push({ fn, at: t + ms }); };
    r.hand = createHand({ now: () => t, setTimeout: setT, send: (b) => r.sent.push(fingers(b)), log() {}, middle: () => 960, gain: () => r.cfg.speed / 100, coast: () => r.cfg.glide });
    r.sign = [];
    const sg = (n) => (v) => { r.sign.push(v ? [n, v.length] : [n]); };
    r.t = createTouch({ signs: { hold: () => r.hold || 0, begin: sg('begin'), more: () => !!r.more, line() {}, done: (p) => r.sign.push(['done', p]), cancel: sg('cancel') },
        now: () => t, setTimeout: setT, hand: r.hand, log: (l) => r.logs.push(l), get: (k) => r.cfg[k], screen: () => r.screen, parked: () => r.parked, standing: () => !!r.standing,
        setMode: (on) => { r.modes.push(on); return r.fail ? Promise.reject(new Error('no')) : Promise.resolve(); }, flag: (on) => r.flags.push(on) });
    r.advance = async (ms) => {
        const end = t + ms;
        for (;;) {
            timers.sort((a, b) => a.at - b.at);
            if (!timers.length || timers[0].at > end) break;
            const q = timers.shift(); t = Math.max(t, q.at); q.fn(); await flush();
        }
        t = end; await flush();
    };
    r.sample = (a, b) => r.t.feed({ statusSystemModeFrontSide: r.mode, touchCoordinatesX1FrontSide: a ? a[0] : 0, touchCoordinatesY1FrontSide: a ? a[1] : 0,
        touchCcoordinatesX2FrontSide: b ? b[0] : 0, touchCoordinatesY2FrontSide: b ? b[1] : 0, touchCoordinatesZ1FrontSide: a ? 1 : 2 });
    /* from -> to in n samples of 20 ms; two fingers when from2 is there; then up */
    r.stroke = async (from, to, from2, to2, keep) => {
        const n = 15, mid = (a, b, i) => a.map((v, k) => Math.round(v + (b[k] - v) * i / n));
        for (let i = 0; i <= n; i++) { r.sample(mid(from, to, i), from2 && mid(from2, to2, i)); await r.advance(20); }
        if (!keep) { r.sample(null); await r.advance(400); }
    };
    r.start = async () => { await r.t.update(); await flush(); r.sample(null); r.sent.length = 0; return r; };
    /* where one finger went on the screen: [dx, dy], and that it came up again */
    r.went = () => {
        const f = [].concat(...r.sent).filter((q) => q.id === 0);
        r.sent.length = 0;
        if (!f.length) return null;
        assert.deepStrictEqual([f[0].ev, f[f.length - 1].ev], [1, 3], 'down first, up last');
        return [f[f.length - 1].x - f[0].x, f[f.length - 1].y - f[0].y];
    };
    /* the presses: every finger down and up on the spot */
    r.presses = () => { const f = [].concat(...r.sent).filter((q) => q.ev === 1).map((q) => [q.x, q.y]); r.sent.length = 0; return f; };
    return r;
}
const RIGHT = [[100, 230], [350, 230]], UP = [[230, 100], [230, 350]];
const at = (p) => [p.x, p.y];

test('the maps go both ways as chosen, CarPlay\'s and BMW\'s; BMW\'s other screens nothing at all', async () => {
    const r = await rig().start(), two = [[150, 100], [150, 350], [300, 100], [300, 350]], apart = [[200, 230], [100, 230], [260, 230], [360, 230]];
    for (const s of [20022, 20032, 550]) { r.screen = s; for (const q of [RIGHT, UP, two, apart]) { await r.stroke(...q); assert.strictEqual(r.sent.length, 0, s + ' ' + q); } }
    r.sample([150, 230], [300, 230]); await r.advance(120); r.sample(null); await r.advance(500); assert.strictEqual(r.sent.length, 0, 'a tap in a list presses nothing');
    r.screen = CARPLAY;
    await r.stroke(...RIGHT); assert.ok(r.went()[0] < -200, 'CarPlay: one finger moves the map'); await r.stroke(...UP); assert.ok(r.went()[1] > 200);
    r.screen = BMW_MAP;
    await r.stroke(...RIGHT); assert.ok(r.went()[0] < -200); await r.stroke(...UP); assert.ok(r.went()[1] > 200, 'the map goes with the finger both ways');
    r.cfg.pan = 'reverse'; await r.stroke(...UP); assert.ok(r.went()[1] < -200);
});

test('the switches of BMW, CarPlay and BMW\'s map; a tap, a rest and an unknown screen touch nothing', async () => {
    const r = await rig({ padMaps: false }).start();
    for (const s of [20022, CARPLAY, BMW_MAP]) { r.screen = s; await r.stroke(...RIGHT); assert.strictEqual(r.went(), null, String(s)); }
    r.screen = BMW_MAP; await r.stroke([200, 230], [100, 230], [260, 230], [360, 230]); assert.strictEqual(r.sent.length, 0, 'no zoom either');
    Object.assign(r.cfg, defaults(), { padMaps: true });
    await r.stroke([200, 200], [210, 205]); assert.strictEqual(r.went(), null);
    r.screen = 0; await r.stroke(...RIGHT); assert.strictEqual(r.went(), null);
    r.screen = CARPLAY; await r.stroke(...RIGHT); assert.ok(r.went());
});

test('the speed and the glide', async () => {
    const dist = async (cfg) => { const r = await rig(Object.assign({ glide: false }, cfg), BMW_MAP).start(); await r.stroke([100, 230], [250, 230]); return Math.abs(r.went()[0]); };
    const a = await dist(), b = await dist({ speed: 200 }), c = await dist({ glide: true });
    assert.ok(a > 190 && a < 215, String(a)); assert.ok(b > 1.8 * a, a + ' ' + b); assert.ok(c > a + 20, a + ' ' + c);
});

test('BMW\'s map: two fingers apart or together are two on the screen, also when the second came late; elsewhere on BMW\'s screens nothing', async () => {
    const r = await rig({}, BMW_MAP).start();
    await r.stroke([200, 230], [100, 230], [260, 230], [360, 230]);
    assert.ok(r.sent.some((f) => f.length === 2)); const last = r.sent.filter((f) => f.length === 2 && f.every((q) => q.ev === 2)).pop();
    assert.ok(Math.abs(last[0].x - last[1].x) > 300 && r.sent[r.sent.length - 1].length === 0, 'apart, and all up in the end');
    assert.ok(/^finger: zoom 60 > 260, map 20027, \d+ ms$/.test(r.logs[r.logs.length - 1]), r.logs.join('\n'));
    const late = async (s) => { r.screen = s; r.sent.length = 0; await r.stroke([200, 130], [200, 230], null, null, true); await r.stroke([200, 230], [100, 230], [260, 230], [360, 230]); return r.sent.some((f) => f.length === 2 && f.every((q) => q.ev !== 3)); };
    assert.strictEqual(await late(BMW_MAP), true); assert.strictEqual(await late(20022), false);
});

test('CarPlay, two fingers together: nothing moves and nothing is pressed (no pages, the owner 2026-12-31), also after a zoom or a sign that opened a map', async () => {
    const r = await rig({}, CARPLAY).start(), two = () => r.stroke([100, 200], [300, 200], [160, 260], [360, 260]);
    await two(); await r.advance(9000); assert.strictEqual(r.sent.length, 0);
    r.t.map(); await two(); assert.strictEqual(r.sent.length, 0);
    await r.stroke([200, 230], [100, 230], [260, 230], [360, 230]); await r.advance(12000); assert.ok(r.logs.some((l) => /^press: \+/.test(l))); r.sent.length = 0;
    await two(); await r.advance(9000); assert.strictEqual(r.sent.length, 0, 'after a zoom');
    await r.stroke(...RIGHT); assert.ok(r.went()[0] < -200, 'one finger moves the map');
});

test('as the app comes: every map moves with one finger, two together do nothing in CarPlay; the second finger may leave first', async () => {
    const r = await rig(defaults(), CARPLAY).start(), two = (a, b) => r.stroke(a, b, a.map((v, k) => v + (k ? 0 : 70)), b.map((v, k) => v + (k ? 0 : 70)));
    for (const q of [RIGHT, UP, [[100, 200], [350, 260]]]) { await two(...q); assert.strictEqual(r.went(), null); }
    for (const s of [CARPLAY, BMW_MAP]) { r.screen = s; await r.stroke(...RIGHT); assert.ok(r.went()[0] < -200, 'a map, one finger'); await r.stroke(...UP); assert.ok(r.went()[1] > 200); }
});

test('panBy two: one finger does nothing, two side by side move the map and CarPlay, apart or together still zoom, a tap is a tap; a sign is drawn with one', async () => {
    const r = await rig({ panBy: 'two' }, CARPLAY).start(), two = (a, b, k) => r.stroke(a, b, [a[0] + 70, a[1]], [b[0] + 70, b[1]], k);
    for (const s of [CARPLAY, BMW_MAP]) {
        r.screen = s; r.cfg.pan = 'finger';
        for (const q of [RIGHT, UP]) { await r.stroke(...q); await r.advance(3000); assert.strictEqual(r.sent.length, 0, s + ': one finger'); }
        await two([80, 230], [330, 230]); let w = r.went(); assert.ok(w[0] < -200 && Math.abs(w[1]) < 20, s + ' ' + w);
        await two([180, 100], [180, 350]); w = r.went(); assert.ok(w[1] > 200 && Math.abs(w[0]) < 20, s + ' ' + w);
        r.cfg.pan = 'reverse'; await two([80, 230], [330, 230]); assert.ok(r.went()[0] > 200, 'as on a phone');
        // one of the two leaves first and the other goes on: nothing jumps, no second drag; the next stroke works
        await two([80, 230], [330, 230], true); await r.stroke([330, 230], [100, 100]); assert.strictEqual([].concat(...r.sent).filter((q) => q.ev === 1).length, 1); assert.ok(r.went()[0] > 200);
        await two([80, 230], [330, 230]); assert.ok(r.went());
    }
    assert.ok(!r.logs.some((l) => /zoom/.test(l)), 'moved together is no zoom');
    await r.stroke([200, 230], [100, 230], [260, 230], [360, 230]); assert.ok(r.sent.some((f) => f.length === 2), 'BMW\'s map zooms'); r.sent.length = 0;
    r.screen = CARPLAY; await r.stroke([200, 230], [140, 230], [260, 230], [320, 230]); await r.advance(4000); assert.ok(r.presses().some((q) => q[1] === MAPS.waze.plus.y), 'CarPlay zooms');
    for (let i = 0; i < 6; i++) { r.sample([150, 230], [300, 230]); await r.advance(20); } r.sample(null); await r.advance(4000); assert.deepStrictEqual(r.presses().pop(), at(MAPS.waze.done), 'a tap brings it back');
    r.cfg.padMaps = false; await two([80, 230], [330, 230]); assert.strictEqual(r.sent.length, 0); r.cfg.padMaps = true;
    r.screen = 20022; await two([80, 230], [330, 230]); assert.strictEqual(r.sent.length, 0, 'BMW\'s lists stay');
    r.screen = CARPLAY; r.hold = 300; for (let i = 0; i < 20; i++) { r.sample([150, 230]); await r.advance(20); } await r.stroke([150, 230], [300, 230]); await r.advance(1500); assert.deepStrictEqual(r.sign.map((x) => x[0]), ['begin', 'done']); assert.strictEqual(r.sent.length, 0);
});

test('CarPlay, two fingers apart or together: presses of the chosen map\'s + and -; its mode is opened before and closed after', async () => {
    const r = await rig({}, CARPLAY).start(), W = MAPS.waze, A = MAPS.apple;
    const apart = () => r.stroke([200, 230], [140, 230], [260, 230], [320, 230]), closer = () => r.stroke([140, 230], [200, 230], [320, 230], [260, 230]);
    await apart(); await r.advance(12000);
    assert.deepStrictEqual(r.presses(), [at(W.pan), at(W.pan), at(W.plus), at(W.plus)], 'the arrows twice: the first touch only brings the bar back');
    await closer(); await r.advance(12000);
    assert.deepStrictEqual(r.presses(), [at(W.minus), at(W.minus)], 'Waze\'s mode stays open: only a tap closes it');
    // the next pinch on the heels of the first cuts no press short; the knob used: nothing more is pressed, not even Done
    r.sent.length = 0; await r.stroke([200, 230], [140, 230], [260, 230], [320, 230], true); r.sample(null); await closer(); await r.advance(12000);
    const f = [].concat(...r.sent).filter((q) => q.id === 0), n = f.filter((q) => q.ev === 1).length; assert.strictEqual(f.filter((q) => q.ev === 3).length, n); r.sent.length = 0;
    r.t.onKnob({ frontRotaryEncoderOperation: 1 }); await apart(); r.presses(); r.t.onKnob({ frontRotaryEncoderOperation: 2 }); await r.advance(12000); assert.deepStrictEqual(r.presses(), []);
    r.cfg.map = 'apple'; await apart(); await r.advance(12000);
    assert.deepStrictEqual(r.presses(), [at(A.plus), at(A.plus)], 'no mode there');
    r.cfg.map = 'google'; await apart(); r.screen = 20022; await r.advance(12000);
    assert.ok(r.presses().every((q) => q[0] !== MAPS.google.done.x), 'CarPlay left: nothing more is pressed');
    r.screen = CARPLAY; await r.advance(12000); assert.strictEqual(r.sent.length, 0);
});

test('Waze: its top bar hides itself outside the arrows mode and stays inside it or hides there too; one tap centres and presses Done, the microphone is never pressed', async () => {
    const W = MAPS.waze, is = (q, p) => q[0] === p.x && q[1] === p.y;
    // drag: does a dragged map bring the bar back; shown: it is there at first though we touched nothing (a finger on the screen)
    let raced = 0, runs = 0;                          // the bar went in the half second before Done: a second tap, and seldom
    for (const HIDES of [4200, 5000, 5900]) for (const drag of [false, true]) for (const shown of [false, true]) for (const then of ['soon', 'tap', 'wait', 'long', 'away', 'knob', 'moved', 'again', 'first', 'many', 'hand']) for (const inside of ['stays', 'hides', 'hides, centre']) {
        const r = await rig({}, CARPLAY).start(), name = [HIDES, drag, shown, then, inside].join(' '), hides = inside !== 'stays', centre = /centre/.test(inside);
        let mode = false, bar = shown, ms = 0, at0 = 0, cameAt = 0, centred = 0, hidAt = -1, zooms = 0, down = null, doneAt = 0, flewAt = -Infinity;
        const touched = (q, moved) => {
            at0 = ms;
            if (moved) { if (drag) bar = true; return; }
            if (is(q, W.plus)) { assert.ok(mode, name + ': the search'); zooms++; return; }
            if (!bar) { bar = true; cameAt = ms; return; }
            // his video of 2027-01-01, 22:58: a bar that has just come takes no press for about half a second, and none while the map flies to the car
            if (mode && ms - cameAt < 560) { bar = false; return; }
            if (is(q, W.done) && ms - flewAt < 1000) return;
            if (is(q, W.done)) { assert.ok(mode, name + ': the microphone'); mode = false; doneAt = ms; } else if (is(q, W.pan) && !mode) { mode = true; cameAt = ms; } else if (is(q, W.pan) && centre) { centred++; flewAt = ms; } else bar = false;
        };
        const go = async (n) => {                       // Waze lives on while the time goes by
            for (let i = 0; i < n; i += 20) {
                await r.advance(20); ms += 20;
                if (bar && !mode && ms - at0 >= HIDES) bar = false;
                if (bar && mode && hides && ms - cameAt >= HIDES + 800) { bar = false; hidAt = ms; }      // his two videos of 2027-01-01: no press keeps it; 5.0 s there both times, 5.0 to 6.7 here
                r.sent.splice(0).forEach((f) => f.forEach((q) => { const p = [q.x, q.y]; if (q.ev === 1) down = { p, far: false }; else if (down && Math.hypot(p[0] - down.p[0], p[1] - down.p[1]) > 20) down.far = true; if (q.ev === 3 && down) { touched(down.p, down.far); down = null; } }));
            }
        };
        const apart = async () => { for (let i = 0; i <= 15; i++) { r.sample([200 - 4 * i, 230], [260 + 4 * i, 230]); await go(20); } r.sample(null); };
        const move = async () => { for (let i = 0; i <= 15; i++) { r.sample([150 + 10 * i, 230]); await go(20); } r.sample(null); await go(600); };
        const tap2 = async () => { for (let i = 0; i < 6; i++) { r.sample([150, 230], [300, 230]); await go(20); } r.sample(null); };
        // back with one tap within so many ms; when the bar was not known, the second tap does it
        const back = async (within, second) => {
            const t0 = ms; await tap2(); await go(hides ? 3700 : 5600);      // that second tap has to be through while the bar of the first is there
            if ((second || hidAt > t0) && mode) { raced += !second; await tap2(); await go(5600); } else assert.ok(!mode && doneAt - t0 <= within, name + ': ' + (doneAt - t0) + ' ms');
            assert.ok(!mode, name + ': still open');
        };
        if (then === 'first') { await move(); await go(1500); }            // the map was dragged a moment ago: is the bar there?
        await apart(); await go(3200); assert.ok(mode && zooms === 2, name + ': zoomed');
        const lost = centre ? false : hides || shown || then === 'first' && drag, second = lost;       // hidden and no Centre: only then a second tap
        if (then === 'soon') await back(2600, lost);
        else if (then === 'tap') { await go(2000); await back(2600, lost); }
        else if (then === 'moved') { for (let i = 0; i < 3; i++) await move(); await back(2600, lost); }       // 0.6.2 waited 6 s after this
        else if (then === 'first') await back(2600, lost);
        else if (then === 'many') {                     // the owner's log, 0.6.0: the second tap a second after Done opened the mode again
            const t0 = ms;
            await tap2(); await go(900); await tap2(); await go(700); await tap2(); await go(900); await tap2(); await go(hides && !centre ? 2000 : 3500);
            if ((lost || hidAt > t0) && mode) { raced += !lost; await tap2(); await go(3500); } assert.ok(!mode, name + ': opened again');
        } else if (then === 'again') {                  // in and out, many times, no pause
            await back(2600, lost); await go(9000);
            for (let i = 0; i < 4; i++) { zooms = 0; await apart(); await go(2600); assert.ok(mode && zooms === 2, name + ' ' + i + ', zoomed ' + zooms); await go(i * 1000); const t0 = ms; await tap2(); await go(2600); if ((second || hidAt > t0) && mode) { raced += !second; await go(2000); await tap2(); await go(3500); } assert.ok(!mode && (second || hidAt > t0 || doneAt - t0 <= 2600), name + ' ' + i); }
        } else if (then === 'hand') {                   // closed by the person's own finger, over a minute ago; then the map is moved and tapped: no microphone
            mode = false; bar = true; at0 = ms; await go(70000); await tap2(); await go(3500);
        } else {
            // it stays as Waze has it, and + works on in it; then a tap, also ten minutes later or after another screen
            await go(then === 'long' ? 600000 : 14000); assert.ok(mode, name + ': closed by itself');
            if (then === 'away') { r.screen = 20022; r.t.onScreen(); await go(3000); r.screen = CARPLAY; r.t.onScreen(); await go(1000); }
            if (then === 'knob') { r.t.onKnob({ frontRotaryEncoderOperation: 1 }); r.t.onKnob({ frontRotaryEncoderOperation: 2 }); await go(1000); }
            if (then === 'away' || then === 'knob') { zooms = 0; await apart(); await go(4000); assert.ok(mode && zooms === 2, name + ' ' + zooms); }
            // a tap long after the last press goes the sure way: the arrows twice, then Done
            await back(then === 'long' ? 2600 : 2600, lost);
        }
        await go(14000); assert.ok(!mode, name + ': still open');
        if (centre && then !== 'hand') assert.ok(centred > 0, name + ': Centre not pressed');
        await tap2(); await go(16000); assert.ok(!mode, name + ': a tap too many'); runs++;
    }
    assert.ok(raced < runs / 10, raced + ' of ' + runs); if (process.env.SHOW) console.log('raced', raced, 'of', runs);
});
test('CarPlay: the frame over the icons is gone (the owner, X 0.6.4): a tap with two fingers with no map moved does nothing', async () => {
    const r = await rig(defaults(), CARPLAY).start();
    for (let i = 0; i < 6; i++) { r.sample([150, 230], [300, 230]); await r.advance(20); } r.sample(null); await r.advance(3000); assert.strictEqual(r.sent.length, 0); assert.ok(/nothing to do$/.test(r.logs.pop()));
});
test('a button asked of the service, and what became of it', async () => {
    const { createKnob, KEY } = require(path.join(S, 'knob')), said = [], wrote = [];
    let later = null, log = '', fail = null;
    const k = createKnob({ write: (f, t) => { if (fail) throw fail; wrote.push([f, t]); }, tail: () => { if (log === null) throw new Error('none'); return log; }, setTimeout: (fn) => { later = fn; }, now: () => 1798700000000, log: (l) => said.push(l) });
    let p = k.key('media'); assert.deepStrictEqual(wrote, [[KEY, 'media']]);
    log = '1798699990000 button: media not pressed, the HMI is busy\n1798700000060 button: media pressed for the app\n1798700000900 nav hidden\n'; later(); assert.strictEqual(await p, true); assert.strictEqual(said.pop(), 'button: media pressed for the app');
    p = k.key('nav'); later(); assert.strictEqual(await p, false, 'another button'); p = k.key('media'); log = '1798699990000 button: media pressed for the app\n'; later(); assert.strictEqual(await p, false, 'an older line'); assert.ok(/no answer/.test(said.pop()));
    p = k.key('media'); log = null; later(); assert.strictEqual(await p, false);
    fail = Object.assign(new Error('x'), { code: 'ENOENT' }); assert.strictEqual(await k.key('media'), false); assert.strictEqual(said.pop(), 'button: media not pressed, no service (ENOENT)');
});
test('BMW\'s map, a tap with two fingers: its own button is pressed, only once the map was moved or zoomed', async () => {
    const r = await rig({}, 20027).start();
    const tap2 = async (ms) => { for (let i = 0; i < (ms || 120); i += 20) { r.sample([150 + i / 20 % 3, 230], [300, 230]); await r.advance(20); } r.sample(null); await r.advance(1000); return r.presses(); };
    const B = [at(BMW_HERE)];
    assert.deepStrictEqual(await tap2(), []);
    await r.stroke([150, 230], [300, 230]); await r.advance(1000); r.presses();
    assert.deepStrictEqual(await tap2(900), [], 'two that rest'); assert.deepStrictEqual(await tap2(), B); assert.deepStrictEqual(await tap2(), []);
    await r.stroke([200, 230], [120, 230], [280, 230], [380, 230]); await r.advance(1000); r.presses(); assert.deepStrictEqual(await tap2(), B, 'after a zoom');
    r.cfg.tap2 = 'off'; await r.stroke([150, 230], [300, 230]); await r.advance(1000); r.presses(); assert.deepStrictEqual(await tap2(), []);
});
test('the map goes back by itself: off by default, 7 to 20 s after the last move or zoom, one finger or two; the knob, another screen, a sign or a tap ends the waiting', async () => {
    const d = defaults(); assert.deepStrictEqual([d.mapBack, d.mapBackAfter], [false, 10]);
    const spec0 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'idrive_touchpad', 'app.json'), 'utf8')).settings.find((s) => s.key === 'mapBackAfter'); assert.deepStrictEqual(spec0.steps, Array.from({ length: 14 }, (x, i) => i + 7));
    const W = MAPS.waze, G = MAPS.google, A = MAPS.apple, apart = [[200, 230], [140, 230], [260, 230], [320, 230]], side = [[150, 230], [300, 230], [200, 230], [350, 230]];
    const back = { [BMW_MAP]: [at(BMW_HERE)], [CARPLAY]: [at(A.here)] };
    for (const s of [BMW_MAP, CARPLAY]) for (const panBy of ['one', 'two']) for (const how of ['move', 'zoom']) for (const n of [7, 10, 20]) {
        const r = await rig({ mapBack: true, mapBackAfter: n, panBy, map: 'apple', glide: false }, s).start(), what = [s, panBy, how, n].join();
        await r.stroke(...(how === 'zoom' ? apart : panBy === 'two' ? side : RIGHT)); await r.advance(2500); assert.ok(r.sent.length, what); r.sent.length = 0;
        await r.advance(n * 1000 - 2900 - 300); assert.deepStrictEqual(r.presses(), [], 'not yet ' + what);
        await r.advance(700); assert.deepStrictEqual(r.presses(), back[s], what); await r.advance(60000); assert.deepStrictEqual(r.presses(), [], 'once ' + what);
    }
    // Waze and Google: the same way as the tap
    let r = await rig({ mapBack: true, glide: false }, CARPLAY).start(); await r.stroke(...RIGHT); r.sent.length = 0; await r.advance(13000); assert.deepStrictEqual(r.presses(), [at(W.here), at(W.here)]);
    await r.stroke(...apart); await r.advance(2500); r.sent.length = 0; await r.advance(12000); assert.deepStrictEqual(r.presses(), [at(W.pan), at(W.pan), at(W.done)]);
    r = await rig({ mapBack: true, glide: false, map: 'google' }, CARPLAY).start(); await r.stroke(...RIGHT); r.sent.length = 0; await r.advance(14000); assert.deepStrictEqual(r.presses(), [at(G.pan), at(G.back), at(G.done)]);
    // from the last move on; not under a finger; with the tap switched off too
    r = await rig({ mapBack: true, tap2: 'off', glide: false }, BMW_MAP).start();
    for (let i = 0; i < 4; i++) { await r.stroke(...RIGHT); r.sent.length = 0; await r.advance(8000); assert.deepStrictEqual(r.presses(), [], 'moved again'); }
    for (let i = 0; i < 300; i++) { r.sample([230, 230]); await r.advance(20); } assert.deepStrictEqual(r.presses().filter((p) => p[0] === BMW_HERE.x && p[1] === BMW_HERE.y), [], 'a finger is there'); r.sample(null); r.sent.length = 0; await r.advance(1500); assert.deepStrictEqual(r.presses(), [at(BMW_HERE)]);
    // what ends it
    const ends = { knob: () => { r.t.onKnob({ frontRotaryEncoderOperation: 1 }); r.t.onKnob({ frontRotaryEncoderOperation: 2 }); }, screen: () => { const was = r.screen; r.screen = 20022; r.t.onScreen(); r.screen = was; r.t.onScreen(); },
        sign: () => r.t.map(), setting: () => { r.cfg.mapBack = false; }, maps: () => { r.cfg.padMaps = false; }, off: async () => { r.parked = false; await r.t.update(); } };
    for (const s of [BMW_MAP, CARPLAY]) for (const k of Object.keys(ends)) { r = await rig({ mapBack: true, glide: false }, s).start(); await r.stroke(...RIGHT); r.sent.length = 0; await r.advance(3000); await ends[k](); await r.advance(30000); assert.deepStrictEqual(r.presses(), [], s + ' ' + k); }
    r = await rig({ mapBack: true, glide: false }, BMW_MAP).start(); await r.stroke(...RIGHT); r.sent.length = 0; r.sample([150, 230], [300, 230]); await r.advance(20); r.sample([150, 230], [300, 230]); await r.advance(20); r.sample(null); await r.advance(30000); assert.deepStrictEqual(r.presses(), [at(BMW_HERE)], 'a tap: not a second time');
    r = await rig({ glide: false }, BMW_MAP).start(); await r.stroke(...RIGHT); r.sent.length = 0; await r.advance(60000); assert.deepStrictEqual(r.presses(), [], 'off');
    for (const bad of [0, 6, 21, 'x', null]) { r = await rig({ mapBack: true, mapBackAfter: bad, glide: false }, BMW_MAP).start(); await r.stroke(...RIGHT); r.sent.length = 0; await r.advance(9000); assert.deepStrictEqual(r.presses(), []); await r.advance(1500); assert.deepStrictEqual(r.presses(), [at(BMW_HERE)], 'a broken number: 10 s'); }
});
test('CarPlay, a tap with two fingers: the moved map goes back to the car, an open mode is closed first; no other tap presses anything', async () => {
    const r = await rig({}, CARPLAY).start(), W = MAPS.waze, A = MAPS.apple;
    const tap2 = async (ms) => { for (let i = 0; i < (ms || 120); i += 20) { r.sample([150 + i / 20 % 3, 230], [300, 230]); await r.advance(20); } r.sample(null); await r.advance(12000); return r.presses(); };
    const move = async () => { await r.stroke(...RIGHT); assert.ok(r.went()); }, knob = (n) => r.t.onKnob({ frontRotaryEncoderOperation: n });
    assert.deepStrictEqual(await tap2(), [], 'nothing was moved: it may be a list');
    await move(); assert.deepStrictEqual(await tap2(), [at(W.here), at(W.here)]); assert.deepStrictEqual(await tap2(), [], 'it is back already');
    const apart = () => r.stroke([200, 230], [140, 230], [260, 230], [320, 230]);
    await apart(); await r.advance(2500); r.presses(); assert.deepStrictEqual(await tap2(), [at(W.pan), at(W.pan), at(W.done)], 'whatever the bar does');
    knob(1); await apart(); await r.advance(2500); r.presses(); knob(2); await r.advance(12000); assert.deepStrictEqual(r.presses(), []);
    assert.deepStrictEqual(await tap2(), [at(W.pan), at(W.pan), at(W.done)], 'open or not: closed after this');
    await r.advance(20000); await move(); await r.stroke([150, 230], [165, 230], [300, 230], [330, 230]); await r.advance(4000); assert.deepStrictEqual(r.presses(), [at(W.here), at(W.here)], 'a tap that shakes');
    await move(); assert.deepStrictEqual(await tap2(900), [], 'two that rest'); for (let i = 0; i < 2; i++) await r.stroke([150, 230], [150, 230], null, null, true); assert.deepStrictEqual(await tap2(), [], 'the second came late');
    r.screen = 20022; r.t.onScreen(); r.screen = CARPLAY; assert.deepStrictEqual(await tap2(), [], 'CarPlay was left');
    await move(); r.cfg.tap2 = 'off'; assert.deepStrictEqual(await tap2(), []); r.cfg.tap2 = 'home';
    r.cfg.map = 'apple'; assert.deepStrictEqual(await tap2(), [at(A.here)]);
    r.cfg.map = 'google'; const G = MAPS.google; await move(); assert.deepStrictEqual(await tap2(), [at(G.pan), at(G.back), at(G.done)], 'through the mode'); assert.deepStrictEqual(await tap2(), []);
    await apart(); await r.advance(2500); r.presses(); assert.deepStrictEqual(await tap2(), [at(G.back), at(G.done)]);
    await move(); await r.advance(301000); assert.deepStrictEqual(await tap2(), [], 'long ago');
});

test('the knob turned or pushed, or another screen: the stroke stops at once and does nothing more', async () => {
    const r = await rig({}, BMW_MAP).start(), knob = (n) => r.t.onKnob({ frontRotaryEncoderOperation: n, frontRotaryEncoderPushButton: 'KEINE_BETAETIGUNG', frontRotaryEncoderDeflection: 'MITTELSTELLUNG' });
    knob(1); knob(1);
    await r.stroke([100, 230], [200, 230], null, null, true); assert.ok(r.sent.length); knob(1); r.sent.length = 0;
    await r.stroke([200, 230], [260, 230], null, null, true); assert.ok(r.sent.length, 'the same message again is no turn');
    knob(2); assert.strictEqual(r.sent[r.sent.length - 2][0].ev, 3, 'up at once'); r.sent.length = 0;
    await r.stroke([260, 230], [100, 230]); assert.strictEqual(r.sent.length, 0);
    assert.ok(/^finger: map moved, stopped: the knob was used, map 20027, /.test(r.logs.pop()));
    await r.stroke(...RIGHT); assert.ok(r.went(), 'the next one works');
    await r.stroke([100, 230], [200, 230], null, null, true); r.screen = CARPLAY; r.sent.length = 0;
    await r.stroke([200, 230], [400, 230]); assert.ok(r.sent.every((f) => f.every((q) => q.ev === 3)));
});

test('a pad gone quiet: the finger comes up by itself', async () => {
    const r = await rig({}, BMW_MAP).start();
    await r.stroke([100, 230], [250, 230], null, null, true); await r.advance(1000);
    assert.ok(r.went()); const n = r.sent.length; await r.advance(5000); assert.strictEqual(r.sent.length, n, 'and nothing runs on');
});

test('touch mode: on only when allowed, off after with every finger up; asked again less and less often', async () => {
    const r = rig({}, BMW_MAP); r.parked = false;
    await r.t.update(); assert.deepStrictEqual(r.modes, []); await r.stroke(...RIGHT); assert.strictEqual(r.sent.length, 0, 'not in P: nothing');
    r.parked = true; await r.t.update(); await r.t.update(); assert.deepStrictEqual(r.modes, [true]); assert.deepStrictEqual(r.flags, [true]);
    r.sample(null); await r.stroke([100, 230], [250, 230], null, null, true);
    r.parked = false; await r.t.update(); await flush(); assert.deepStrictEqual(r.modes, [true, false]); assert.strictEqual(r.flags.pop(), false);
    assert.ok(r.went(), 'the finger came up'); r.cfg.when = 'always'; await r.t.update(); assert.strictEqual(r.modes.pop(), true);
    r.cfg.enabled = false; await r.t.update(); assert.strictEqual(r.modes.pop(), false); r.cfg.enabled = true; r.modes.length = 0; await r.t.update();
    r.sample(null); r.mode = 1;
    for (let i = 0; i < 100; i++) { r.sample(null); await r.advance(500); }
    assert.ok(r.modes.length >= MAX_ASKS && r.modes.length <= 9, '50 s: ' + r.modes.length); assert.strictEqual(r.logs.filter((l) => l === 'BMW keeps touch mode off').length, 1);
    await r.advance(3000); let n = r.modes.length; r.t.onScreen(); await r.advance(1600); assert.strictEqual(r.modes.length, n + 1, 'at once on another screen');
    r.mode = 3; r.sample(null); await r.advance(12000); r.sample(null); r.mode = 1; r.sample(null); await r.advance(2000); r.sample(null); await flush();
    assert.ok(r.modes.length > n + 1, 'it held for a while: asked again');
    const f = rig(); f.fail = true; f.t.update(); await flush(); await f.advance(60000); assert.ok(f.modes.length >= MAX_ASKS && f.modes.length <= 10, 'a refusal: more tries, ever slower');
    const o = rig(); o.parked = false; await o.t.off(); assert.deepStrictEqual([o.modes, o.flags], [[false], [true, false]]);
});

test('after BMW\'s own letter input: touch mode comes back though the pad is silent (the owner\'s car, 2026-12-31)', async () => {
    const r = await rig({}, BMW_MAP).start();
    await r.advance(20000);
    // BMW switches it off, ours comes back, BMW switches it off once more 0.2 s later, and then the pad says nothing at all
    r.mode = 0; r.sample(null); await flush(); assert.strictEqual(r.modes.length, 2);
    r.mode = 3; await r.advance(100); r.sample(null); await r.advance(100); r.mode = 0; r.sample(null); await flush(); assert.strictEqual(r.modes.length, 2, 'not at once');
    await r.advance(1600); assert.strictEqual(r.modes.length, 3, 'asked by the clock');
    r.mode = 3; r.sample(null); await r.advance(60000); assert.strictEqual(r.modes.length, 3, 'there: no more asking');
    await r.stroke(...RIGHT); assert.ok(r.went(), 'and it works again');
    assert.ok(r.logs.indexOf('touch mode lost: 0, screen 20027') >= 0 && r.logs.indexOf('touch mode is back') >= 0);
    // many letters, each switching it off: it still comes back after more than five
    for (let i = 0; i < 9; i++) { r.mode = 0; r.sample(null); await r.advance(700); r.mode = 3; r.sample(null); await r.advance(700); }
    r.mode = 0; r.sample(null); await r.advance(11000); r.mode = 3; r.sample(null); await r.stroke(...RIGHT); assert.ok(r.went());
    r.parked = false; await r.t.update(); const k = r.modes.length; r.mode = 0; r.sample(null); await r.advance(60000); assert.strictEqual(r.modes.length, k, 'not wanted: nothing is asked');
});

/* what the owner drew on the knob in the car (its log, 2026-12-30): seven M, the rest other lines */
const DRAWN = [
    '42,224 43,227 51,252 66,316 83,381 101,422 113,438 125,447 133,440 147,382 161,330 176,293 190,280 207,291 245,333 304,394 335,412 357,413 362,400 342,337 320,274 308,228 302,214 302,216',
    '159,278 158,279 158,287 158,319 159,390 164,430 173,459 177,462 190,447 221,395 243,368 281,408 302,461 311,471 316,456 331,390 340,360 343,357 341,356 340,348 337,328 338,310 340,297 342,299',
    '114,116 109,127 105,154 105,208 105,291 100,330 102,342 124,321 164,258 176,237 190,221 201,229 229,252 267,282 296,302 303,308 302,309 305,294 307,251 296,192 285,148 282,134 280,128 280,123',
    '132,130 134,146 140,195 150,306 148,368 147,378 155,358 173,287 185,230 190,228 230,314 258,369 265,363 278,329 286,263 287,227 287,208 288,208 288,192 288,168 288,145 286,136 284,134 282,132',
    '192,357 189,348 187,341 175,305 162,276 151,255 146,263 148,309 155,362 160,394 162,392 167,379 176,353 188,319 202,286 218,257 223,251 223,251 223,250 223,250 224,251 224,252 228,255 230,258',
    '180,199 188,223 237,364 265,426 276,430 297,388 340,269 354,227 360,247 374,323 394,397 403,404 412,373 422,322 429,267 431,259 432,264 436,270 438,272 424,248 397,199 380,173 375,166 376,165',
    '109,229 104,226 98,223 96,229 118,357 123,374 136,397 144,410 146,409 156,386 180,347 204,314 213,304 218,301 233,328 274,386 290,405 291,404 292,387 293,331 292,282 293,270 291,269 289,270',
    '103,439 104,431 107,396 115,334 124,275 130,245 135,247 154,279 183,324 223,375 241,392 244,367 240,316 240,278 242,266 254,289 282,330 326,378 351,406 367,417 367,418 367,418 361,416 352,417',
    '363,370 348,381 326,386 239,404 200,410 187,408 191,396 199,358 196,325 173,258 166,237 159,207 155,189 150,163 150,155 150,154 153,153 172,148 208,142 273,138 295,138 298,139 294,143 288,152',
    '367,119 364,118 359,117 344,121 305,130 251,139 235,139 233,144 229,169 231,221 259,290 299,366 308,399 310,415 310,412 317,411 343,407 377,396 382,394 396,392 411,390 415,391 413,391 408,392',
    '237,394 240,389 244,377 245,369 245,344 244,328 239,302 238,294 234,288 233,288 229,290 228,292 221,298 219,300 212,307 209,309 204,313 202,315 197,320 195,323 191,327 190,329 189,331 190,332',
    '146,396 159,397 183,396 241,393 267,389 286,386 290,384 286,382 279,366 267,320 258,268 253,236 239,181 230,152 225,138 225,133 225,133 215,134 188,140 154,147 130,153 123,155 128,156 133,157'
].map((l) => l.split(' ').map((q) => q.split(',').map(Number)));
const { createSigns, MAX } = require(path.join(S, 'signs')), { IDS } = require(path.join(S, 'actions'));
const book = (saved) => { const b = { kept: saved || null }; b.s = createSigns({ acts: IDS, load: () => b.kept, save: (l) => { b.kept = JSON.parse(JSON.stringify(l)); } }); return b; };
const teach = (b, three, act) => { const d = []; three.forEach((i) => { const c = b.s.check(DRAWN[i], d); assert.ok(c.ok, i + ' ' + c.no); d.push(c.ok); }); assert.ok(b.s.add(d, act)); };

test('signs: the owner\'s M from the car is known, other lines and swipes are not; size and place do not matter, the way does', () => {
    const b = book(), M = [0, 1, 2, 3, 5, 6];      // (4: an M with a tail, on the edge)
    teach(b, [0, 1, 3], 'waze');
    const act = (p) => { const s = b.s.match(p); return s && s.act; };
    M.forEach((i) => assert.strictEqual(act(DRAWN[i]), 'waze', 'M ' + i));
    DRAWN.forEach((p, i) => { if (i !== 4 && M.indexOf(i) < 0) assert.strictEqual(act(p), null, 'not M ' + i); });
    assert.strictEqual(act(DRAWN[0].map((q) => [q[0] / 2 + 150, q[1] / 2 + 20])), 'waze');
    assert.strictEqual(act(DRAWN[0].slice().reverse().map((q) => [q[0], -q[1]])), null);
    [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]].forEach((d) => assert.strictEqual(act([0, 100, 200, 300].map((k) => [230 + d[0] * k, 230 + d[1] * k])), null, 'a swipe'));
    // letters a person may choose are told apart: W is no V, no N, no line (V and U are too near: the second is not taken)
    const L = { V: [[0, 1], [.5, 0], [1, 1]], N: [[0, 0], [0, 1], [1, 0], [1, 1]], Z: [[0, 1], [1, 1], [0, 0], [1, 0]], L: [[0, 1], [0, 0], [.7, 0]], W: [[0, 1], [.25, 0], [.5, .6], [.75, 0], [1, 1]], line: [[0, 0], [1, 0]] };
    Object.keys(L).forEach((k) => { const c = book(), d = c.s.check(L[k].map((q) => [q[0] * 300 + 1, q[1] * 300 + 1]), []).ok; c.s.add([d, d, d], 'waze'); Object.keys(L).forEach((j) => assert.strictEqual(!!c.s.match(L[j].map((q) => [q[0] * 200 + 9, q[1] * 180 + 9])), j === k, k + ' ' + j)); });
    assert.strictEqual(act([[200, 200], [210, 205]]), null); assert.strictEqual(b.s.nearest([[200, 200], [210, 205]]), undefined);
    assert.ok(/^waze \d\.\d\d$/.test(b.s.nearest(DRAWN[7])));
    assert.strictEqual(b.s.check(DRAWN[2], []).no, 'known'); assert.strictEqual(b.s.check([[1, 1], [9, 9]], []).no, 'small');
    const c = b.s.check(DRAWN[7], []); assert.ok(c.ok); assert.strictEqual(b.s.check(DRAWN[8], [c.ok]).no, 'other');
    b.s.setAct(0, 'apps'); b.s.setAct(0, 'nonsense'); assert.strictEqual(book(b.kept).s.list()[0].act, 'apps', 'kept');
    assert.strictEqual(b.s.add([c.ok], 'waze'), false, 'three drawings are needed'); b.s.remove(0); assert.deepStrictEqual(b.kept, []);
    for (let i = 0; i < 20; i++) b.s.add([c.ok, c.ok, c.ok], 'waze'); assert.strictEqual(b.s.list().length, MAX); assert.ok(b.s.full());
    [null, 5, {}, [null], [{ act: 'waze', draws: [[1]] }], [{ act: 'x', draws: [c.ok] }]].forEach((x) => assert.deepStrictEqual(book(x).s.list(), [], 'a broken file'));
});

test('letters of several lines: known however shaky, told apart, also when the lines are cut otherwise; old one-line signs go on working', () => {
    const { shape, apart, NEAR } = require(path.join(S, 'signs'));
    let seed = 7; const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 - 0.5; };
    const L = { A: [[[0, 0], [.45, 1], [.9, 0]], [[.2, .4], [.7, .4]]], H: [[[0, 1], [0, 0]], [[.8, 1], [.8, 0]], [[0, .5], [.8, .5]]], T: [[[0, 1], [.9, 1]], [[.45, 1], [.45, 0]]], X: [[[0, 1], [.8, 0]], [[.8, 1], [0, 0]]],
        K: [[[0, 1], [0, 0]], [[.7, 1], [0, .5], [.7, 0]]], E: [[[.7, 1], [0, 1], [0, 0], [.7, 0]], [[0, .5], [.6, .5]]], W: [[[0, 1], [.25, 0], [.5, .6], [.75, 0], [1, 1]]], G: [[[.9, .8], [.5, 1], [.1, .7], [0, .4], [.3, 0], [.8, .1], [.9, .45], [.5, .45]]] };
    const pen = (k) => { const w = 220 * (1 + rnd() / 3), h = 280 * (1 + rnd() / 3), l = []; L[k].forEach((s, n) => { const c = s.map((q) => [80 + q[0] * w + rnd() * 26, 60 + q[1] * h + rnd() * 26]);
        for (let i = 1; i < c.length; i++) for (let j = i > 1 ? 1 : 0; j <= 10; j++) l.push([c[i - 1][0] + (c[i][0] - c[i - 1][0]) * j / 10, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * j / 10].concat(n && i === 1 && !j ? 1 : [])); }); return l; };
    const b = book(), keys = Object.keys(L); let good = 0, bad = 0;
    keys.forEach((k, i) => { const d = []; while (d.length < 3) { const c = b.s.check(pen(k), d); if (c.ok) d.push(c.ok); } b.s.add(d, IDS[i]); });
    for (let n = 0; n < 40; n++) keys.forEach((k, i) => { const m = b.s.match(pen(k)); if (m && m.act === IDS[i]) good++; else if (m) bad++; });
    assert.strictEqual(bad, 0); assert.ok(good >= 0.95 * 40 * keys.length, good + ' of ' + 40 * keys.length); assert.strictEqual(book(b.kept).s.list().length, keys.length, 'the file keeps them');
    // when the next line is waited for: only what may go on
    const first = (p) => p.slice(0, p.findIndex((q, i) => i && q[2])); const w = b.s.more(pen('W')), a = b.s.more(first(pen('A')));
    assert.deepStrictEqual([w, a, b.s.more(pen('A'))], [false, true, false]); const o = book(); teach(o, [0, 1, 3], 'waze'); assert.deepStrictEqual([o.s.more(DRAWN[8]), o.s.more(DRAWN[2]), book().s.more(DRAWN[8])], [true, false, false], 'no sign yet: a line may follow, a sign of one line may be drawn in two');
    const cut = (p) => { const q = p.map((z) => z.slice()); q[10] = q[10].concat(1); return q; }, z = pen('A'); assert.ok(apart(shape(z), shape(cut(z))) < NEAR / 2, 'a leg by itself');
    const roof = (p) => first(p); const old = book(), d = [0, 1, 2].map(() => shape(roof(pen('A')))); old.s.add(d, 'apple'); assert.strictEqual(old.s.match(roof(pen('A'))).act, 'apple'); assert.strictEqual(old.s.more(roof(pen('A'))), false);
});

test('an X is an X from whichever end and in whichever order its lines are drawn, also uneven: the owner\'s own from the photos, refused by 0.1.8', () => {
    const X = [[[[.33, .78], [.75, .25]], [[.8, .8], [.55, .55], [.33, .13]]], [[[.35, .8], [.77, .3]], [[.95, .72], [.75, .65], [.33, .25]]], [[[.2, .7], [.9, .13]], [[.65, .85], [.35, .2]]]];
    const pen = (l, how) => { let s = l.map((z, i) => (how >> i & 1 ? z.slice().reverse() : z)); if (how & 4) s = s.slice().reverse(); const r = [];
        s.forEach((z, i) => z.forEach((p, j) => { if (!j) { r.push([p[0] * 400, p[1] * 400].concat(i ? 1 : [])); return; } const a = z[j - 1]; for (let t = 1; t <= 10; t++) r.push([(a[0] + (p[0] - a[0]) * t / 10) * 400, (a[1] + (p[1] - a[1]) * t / 10) * 400]); })); return r; };
    for (let how = 0; how < 8; how++) {
        const b = book(), d = []; X.forEach((x, i) => { const c = b.s.check(pen(x, (how + i * 3) % 8), d); assert.ok(c.ok, how + ' ' + i + ' ' + c.no); d.push(c.ok); }); b.s.add(d, 'waze');
        for (let k = 0; k < 8; k++) X.forEach((x) => assert.ok(b.s.match(pen(x, k))));
        const one = pen(X[0], how); assert.strictEqual(b.s.more(one.slice(0, one.findIndex((q) => q[2]))), true, 'after its first line, whichever it is');
        DRAWN.forEach((m, i) => assert.strictEqual(b.s.match(m), null, 'no X: ' + i));
    }
    const b = book(), v = (l) => b.s.check(pen(l, 0), []).ok, x = v(X[0]); b.s.add([x, x, x], 'waze');
    assert.deepStrictEqual(b.s.check(pen(X[0], 5), []), { no: 'known', n: 0 }); assert.strictEqual(b.s.check(pen([[[0, 0], [1, 0]]], 0), [x]).no, 'other', 'a line is quite another sign');
});

test('an O and a U side by side: closed or open tells them apart, also an O that is not quite closed', () => {
    let seed = 5; const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 - 0.5; };
    const arc = (a, b, ry, cy) => Array.from({ length: 17 }, (x, i) => { const t = (a + (b - a) * i / 16) * Math.PI / 180; return [.4 + .4 * Math.cos(t), cy + ry * Math.sin(t)]; });
    const pen = (k) => { const c = k === 'O' ? arc(90, 450 - 25 * (rnd() + .5), .5, .5) : [[0, 1]].concat(arc(180, 360, .35, .35), [[.8, 1]]), w = 240 * (1 + rnd() / 4), h = 280 * (1 + rnd() / 4), l = [];
        c.map((q) => [90 + q[0] * w + rnd() * 24, 60 + q[1] * h + rnd() * 24]).forEach((q, i, z) => { const a = z[i - 1]; if (a) for (let t = 1; t <= 6; t++) l.push([a[0] + (q[0] - a[0]) * t / 6, a[1] + (q[1] - a[1]) * t / 6]); }); return l; };
    let refused = 0, wrong = 0, good = 0;
    for (let n = 0; n < 20; n++) {
        const b = book(), three = (k) => { const d = []; for (let i = 0; i < 20 && d.length < 3; i++) { const c = b.s.check(pen(k), d); if (c.no === 'known') return null; if (c.ok) d.push(c.ok); } return d; };
        b.s.add(three('O'), 'waze'); const u = three('U'); if (!u) { refused++; continue; } b.s.add(u, 'apple');
        for (let i = 0; i < 5; i++) ['O', 'U'].forEach((k, j) => { const m = b.s.match(pen(k)); if (m && m.act === ['waze', 'apple'][j]) good++; else if (m) wrong++; });
    }
    assert.strictEqual(wrong, 0); assert.ok(refused <= 2, 'U refused ' + refused + ' times of 20'); assert.ok(good >= 0.97 * 10 * (20 - refused), good + ' known');
});

test('Maps switched off (Auto Drive Mode X): nothing is touched, the settings below stay', async () => {
    const r = await rig({ padMaps: false }).start();
    for (const s of [CARPLAY, BMW_MAP]) {
        r.screen = s; await r.stroke(...UP); await r.stroke([60, 230], [310, 230], [130, 230], [380, 230]); await r.stroke([200, 230], [100, 230], [260, 230], [360, 230]); await r.advance(9000);
        assert.strictEqual(r.sent.length, 0, String(s)); assert.ok(!r.logs.some((l) => /^press/.test(l)), 'no zoom');
    }
    assert.strictEqual(r.cfg.bmwMap, true);
});

test('a finger that rests first draws and scrolls nothing; without a rest, or without signs, it scrolls the same as ever', async () => {
    const r = await rig({ glide: false }, BMW_MAP).start(), rest = async (ms) => { for (let i = 0; i < ms; i += 20) { r.sample([100 + (i / 20 % 3), 230]); await r.advance(20); } };
    await r.stroke(...RIGHT); const plain = r.went(); r.hold = 500;
    await r.stroke(...RIGHT); assert.deepStrictEqual(r.went(), plain); assert.deepStrictEqual(r.sign, []);
    await rest(300); await r.stroke(...RIGHT); assert.ok(r.went()); assert.deepStrictEqual(r.sign, [], 'too short a rest');
    for (const s of [20022, CARPLAY, BMW_MAP]) {
        r.screen = s; r.sign.length = 0; await rest(600); await r.stroke(...RIGHT);
        assert.strictEqual(r.sent.length, 0, 'the screen is not touched'); assert.deepStrictEqual(r.sign.map((x) => x[0]), ['begin', 'done']);
        const p = r.sign[1][1]; assert.ok(p.length > 10 && p[0][0] < 105 && p[p.length - 1][0] === 350);
    }
    r.sign.length = 0; await rest(4000); await r.stroke(...RIGHT); assert.ok(r.went(), 'a hand that lay on the knob scrolls'); assert.deepStrictEqual(r.sign, []);
    await rest(700); r.sample(null); await r.advance(2000); assert.deepStrictEqual([r.sent.length, r.sign.length], [0, 0], 'a rest alone does nothing');
    const knob = (n) => r.t.onKnob({ frontRotaryEncoderOperation: n, frontRotaryEncoderPushButton: 0, frontRotaryEncoderDeflection: 0 });
    knob(1); await rest(600); await r.stroke([100, 230], [200, 230], null, null, true); knob(2); await r.stroke([200, 230], [300, 230]);
    assert.deepStrictEqual(r.sign.map((x) => x[0]), ['begin', 'cancel'], 'the knob was used'); r.sign.length = 0;
    await rest(600); await r.stroke([100, 230], [200, 230], null, null, true); r.parked = false; await r.t.update(); assert.deepStrictEqual(r.sign.map((x) => x[0]), ['begin', 'cancel']);
});

test('a sign of several lines: the next line needs no rest, the drawing ends a moment after the last; the knob ends it at once', async () => {
    const r = await rig({ glide: false }, BMW_MAP).start(); r.hold = 500; r.more = true;
    const rest = async () => { for (let i = 0; i < 30; i++) { r.sample([100, 230]); await r.advance(20); } }, bar = [[150, 100], [300, 100]];
    await rest(); await r.stroke(...RIGHT); assert.deepStrictEqual(r.sign.map((x) => x[0]), ['begin'], 'it waits'); await r.stroke(...bar); await r.advance(1000);
    assert.deepStrictEqual(r.sign.map((x) => x[0]), ['begin', 'done']); assert.strictEqual(r.sent.length, 0); const p = r.sign[1][1], cut = p.filter((q) => q[2]); assert.deepStrictEqual(cut, [[150, 100, 1]]); assert.deepStrictEqual(p[p.length - 1], [300, 100]);
    await r.stroke(...RIGHT); assert.ok(r.went(), 'after that it scrolls again'); r.sign.length = 0;
    await rest(); await r.stroke(...RIGHT); await r.stroke([200, 200], [205, 200]); await r.advance(1000); assert.ok(r.sign[1][1].every((q) => !q[2]), 'a slip is no line'); r.sign.length = 0;
    const knob = (n) => r.t.onKnob({ frontRotaryEncoderOperation: n }); knob(1); await rest(); await r.stroke(...RIGHT); knob(2); await r.advance(2000); assert.deepStrictEqual(r.sign.map((x) => x[0]), ['begin', 'cancel']);
    await r.stroke(...RIGHT); assert.ok(r.went()); const got = []; r.t.record((q, over) => { if (over) got.push(q.filter((z) => z[2]).length); });
    await r.stroke(...RIGHT); await r.stroke(...bar); await r.advance(1000); await r.stroke(...RIGHT); await r.advance(1000); assert.deepStrictEqual(got, [1, 0]);
});

test('recording: every stroke goes to the page, none to the screen, also with no rest; afterwards it scrolls again', async () => {
    const r = await rig({}, BMW_MAP).start(), got = []; r.t.record((p, over) => got.push([p.length, over]));
    await r.stroke(...RIGHT); await r.advance(600); assert.strictEqual(r.sent.length, 0); assert.ok(got.length > 10 && got[got.length - 1][1] && got[got.length - 1][0] > 10);
    r.screen = 0; got.length = 0; await r.stroke(...UP); assert.ok(got.length); r.screen = BMW_MAP;
    r.t.record(null); got.length = 0; await r.stroke(...RIGHT); assert.ok(r.went()); assert.strictEqual(got.length, 0);
    // in D: the pad comes on for the recording alone, and only while the car stands
    r.parked = false; await r.t.update(); assert.strictEqual(r.t.on(), false); r.t.record((p) => got.push(p.length)); assert.strictEqual(r.t.on(), false, 'the car moves');
    r.t.record(null); r.standing = true; r.t.record((p) => got.push(p.length)); await flush(); assert.strictEqual(r.t.on(), true); r.sample(null); r.sent.length = 0;
    await r.stroke(...RIGHT); assert.ok(got.length > 10); assert.strictEqual(r.sent.length, 0);
    r.standing = false; await r.t.update(); assert.strictEqual(r.t.on(), false); r.standing = true; await r.t.update(); r.t.record(null); await flush(); assert.strictEqual(r.t.on(), false);
});

test('what a sign opens: CarPlay by its url, BMW\'s screens by their numbers, maps: when the maps app is refused, nothing of CarPlay without an iPhone', async () => {
    const { createActions, ACTS, KEYS, SCREENS } = require(path.join(S, 'actions')); let asked = [], phone, bad = [];
    const a = createActions({ log() {}, phone: () => phone, carplay: async (u) => { asked.push(u); return { RequestProjectedScreenError: bad.indexOf(u) >= 0 ? 'INVALID_URL' : 'NO_ERROR' }; }, screen: async (n) => { asked.push(n); return { errorCode: 'OK' }; } });
    assert.strictEqual(await a.open('waze'), 'ok'); assert.strictEqual(await a.open('apps'), 'ok'); assert.deepStrictEqual(asked, ['waze://', 'apps']);
    asked = []; bad = ['waze://']; assert.strictEqual(await a.open('waze'), 'ok'); assert.deepStrictEqual(asked, ['waze://', 'maps:']);
    asked = []; const en = (e) => e; assert.strictEqual(a.title('apple', en), 'Opening Apple Maps'); await a.open('apple'); assert.deepStrictEqual(asked, ['map://'], 'the one that opened it in the car'); assert.strictEqual(a.title('waze', en), 'Opening Waze');
    bad = ['waze://', 'maps:']; assert.strictEqual(await a.open('waze'), 'failed');
    asked = []; phone = false; assert.strictEqual(await a.open('cpmusic'), 'phone'); assert.deepStrictEqual(asked, []); assert.strictEqual(await a.open('sport'), 'ok');
    ACTS.forEach((x) => assert.ok(x.length === 3 && (SCREENS[x[0]] || KEYS[x[0]] || ['next', 'prev', 'waze', 'google', 'apple', 'cpmaps', 'cpmusic', 'cpnow', 'cpphone', 'carplay'].indexOf(x[0]) >= 0)));
});

test('the picture over the screen: placed inside it, drawn, kept alive, gone after the last word and on a cancel; no renderer: no harm', async () => {
    const { createOverlay } = require(path.join(S, 'overlay')), { Recorder } = require(path.join(S, 'kit', 'record'));
    let t = 0, timers = [], log = [], made = [], closed = 0, broken = false;
    let where; const o = createOverlay({ place: () => where, setTimeout: (fn, ms) => { const q = { at: t + ms, fn }; timers.push(q); return q; }, clearTimeout: (q) => { timers = timers.filter((x) => x !== q); }, log: (l) => log.push(l), closed: () => closed++, recorder: (w, h) => new Recorder(w, h),
        client: () => { if (broken) throw new Error('gone'); const g = { frames: 0, on: (n, f) => { g.ready = f; }, place: (p) => { g.at = p; }, show: (v) => { g.v = v; }, connect() {}, close() { g.closed = true; }, frame: () => { g.frames++; } }; made.push(g); return g; } });
    const go = (ms) => { const end = t + ms; for (;;) { timers.sort((a, b) => a.at - b.at); if (!timers.length || timers[0].at > end) break; const q = timers.shift(); t = q.at; q.fn(); } t = end; };
    o.begin('x'); const g = made[0]; g.ready(); assert.ok(g.at.x >= 0 && g.at.x + g.at.w <= 1920 && g.at.y >= 0 && g.at.y + g.at.h <= 720);
    const n = g.frames; o.line([[100, 100], [200, 200]]); o.line([[100, 100], [200, 200], [300, 200]]); go(60); assert.strictEqual(g.frames, n + 1, 'many places, one frame'); go(3000); assert.ok(g.frames >= n + 3);
    o.end('Opening Waze', true); go(1000); assert.ok(!g.closed); go(1000); assert.ok(g.closed && g.v === false && closed === 1 && !timers.length);
    o.begin('x'); o.hide(); assert.ok(made[1].closed && !timers.length);
    const xs = ['left', 'middle', 'right', 'x'].map((p) => { where = p; o.begin('x'); const q = made[made.length - 1]; o.hide(); return q.at.x; }); assert.ok(xs[0] >= 150 && xs[0] + 400 < 760 && xs[1] === 760 && xs[2] === g.at.x && xs[3] === xs[2]);
    broken = true; o.begin('x'); o.line([[1, 1]]); o.end('y', true); o.begin('x'); o.hide(); assert.strictEqual(log.length, 1); assert.ok(!timers.length);
});

const wait = (ms) => new Promise((res) => setTimeout(res, ms));
test('main.js: connects to the car, on in P and standing, off on leaving it, the flag file, the menu and its reset', async () => {
    const h = {}, sets = [], cfg = defaults(), ls = [], data = fs.mkdtempSync(path.join(S, 'data'));
    const settings = { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; ls.forEach((f) => f(k, v)); }, onChange: (f) => ls.push(f) };
    const signals = { watch: async (i, n, x) => { Object.assign(h, x); return { proxy: { i } }; }, set: async (p, f, v) => { sets.push([p.i, f, v]); }, call: async (p, m, a) => { calls.push([m, a]); return {}; } }, calls = [];
    fs.writeFileSync(path.join(data, 'idrive_touchpad-pad.on'), '1');
    require(path.join(S, 'main')); const app = global.__idtp;
    const bg = app.background({ settings, signals, spec, dataDir: data, log: { info() {}, warn(m) { if (!/^renderd: /.test(m)) throw new Error(m); }, error() {} } });
    await wait(40);
    const on = () => sets.map((x) => x[2].controlTouchActiveFrontSide), flag = () => fs.existsSync(path.join(data, 'idrive_touchpad-pad.on'));
    assert.deepStrictEqual(on(), ['TOUCH_NICHT_AKTIV'], 'left on by a crash: off'); assert.strictEqual(flag(), false);
    assert.strictEqual(sets[0][1], 'ccsControlTouchCCU');
    h.statusCarSpeed2({ speedVehicleCentreOfGravity: 0 }); h.statusGearboxDrive({ statusActualStageDrive: 1 }); await wait(10);
    assert.strictEqual(on().pop(), 'TOUCH_AKTIV'); assert.ok(flag()); assert.ok(sets[1][2].aliveControlTouchZBEFrontSide !== sets[0][2].aliveControlTouchZBEFrontSide);
    h.currentGraphicalContext({ visibleContext: 21238 });
    h.statusGearboxDrive({ statusActualStageDrive: 4 }); await wait(10); assert.strictEqual(on().pop(), 'TOUCH_NICHT_AKTIV'); assert.strictEqual(flag(), false);
    // a saved sign, drawn after a rest, opens Waze; without an iPhone nothing is asked
    h.statusGearboxDrive({ statusActualStageDrive: 1 }); await wait(10);
    const sg = (() => { const d = []; [0, 1, 3].forEach((i) => d.push(bg.signs.check(DRAWN[i], d).ok)); return d; })();
    assert.ok(bg.signs.add(sg, 'waze')); assert.ok(fs.existsSync(path.join(data, 'idrive_touchpad-signs.json')));
    const pad = (q) => h.ZBETouchFrontSide({ statusSystemModeFrontSide: 3, touchCoordinatesX1FrontSide: q ? q[0] : 0, touchCoordinatesY1FrontSide: q ? q[1] : 0, touchCoordinatesZ1FrontSide: q ? 1 : 2 });
    const draw = async () => { pad(DRAWN[2][0]); await wait(560); DRAWN[2].forEach(pad); pad(null); await wait(20); };
    pad(null); h.entryButtonSetup(15); cfg.map = 'google'; await draw(); assert.deepStrictEqual(calls, [['requestProjectedScreen', { url: 'waze://' }]]); assert.strictEqual(cfg.map, 'waze', 'the map it opened is the one it presses');
    calls.length = 0; h.entryButtonSetup(0); await draw(); assert.deepStrictEqual(calls, []);
    bg.signs.setAct(0, 'apps'); await draw(); assert.deepStrictEqual(calls, [['requestGraphicalContext', { initiator: 'SPEECH', context: { visibleContext: 20588, focusIndex: 23259, listIndex: 1 } }]]);
    h.statusGearboxDrive({ statusActualStageDrive: 4 }); await wait(10);
    const texts = {}, clicks = {}, opened = [];
    await app.start({ settings, background: bg, dataDir: data, spec, log: { warn() {} }, loop() {}, theme: () => ({}), canvas: () => ({}),
        ui: { text: async (n, t) => { texts[n] = t; }, visible: async () => {}, open: async (n) => { opened.push(n); }, onClick: (n, fn) => { clicks[n] = fn; }, isVisible: () => false, onVisible() {}, onFocus() {} } });
    assert.strictEqual(texts.STATUS, 'Waits for P');
    cfg.speed = 150; cfg.map = 'apple'; clicks.BTN_RESET(); assert.strictEqual(cfg.speed, 150, 'the first press asks'); clicks.BTN_RESET();
    assert.deepStrictEqual(cfg, defaults());
    fs.writeFileSync(path.join(data, 'idrive_touchpad.log'), '2026-12-31T12:00:00.000Z INFO finger: zoom 100 > 220, carplay 21238, 640 ms\n');
    await clicks.BTN_LOG(); assert.deepStrictEqual(opened, ['LOG']); assert.ok(/finger: zoom/.test(texts.LOG_1));
    spec.screens.forEach((s) => (s.items || []).concat((s.buttons || []).map((b) => ['button', b[0]]), (s.settings || []).filter(Array.isArray)).filter((b) => b[0] === 'button' && /^BTN_/.test(b[1]) && b[1] !== 'BTN_PAGE').forEach((b) => assert.ok(clicks[b[1]], b[1])));
});

const words = JSON.parse(execFileSync('python3', ['-c', 'import sys, json; sys.path.insert(0, "ru"); import app_words as a; print(json.dumps(a.APP_WORDS["idrive_touchpad"]))'], { cwd: ROOT, encoding: 'utf8' }));
const glyphs = new Set();
JSON.parse(fs.readFileSync(path.join(KIT, 'localization', 'fonts', 'cyrillic-ru.json'), 'utf8')).sizes.forEach((s) => Object.keys(s.glyphs).forEach((g) => glyphs.add(Number(g))));

test('the pages: every setting is there once, both languages, inside the picture; the reset asks; the log in Russian', () => {
    const { Recorder } = require(path.join(S, 'kit', 'record')), themes = require(path.join(S, 'kit', 'themes')), i18n = require(path.join(S, 'kit', 'i18n')), D = require(path.join(S, 'draw'));
    const file = path.join(S, 'x.log'), seen = [], text = D.text;
    fs.writeFileSync(file, ['starting idrive_touchpad 0.1.0', 'gear P', 'touch mode on', 'touch mode off failed: x', 'BMW keeps touch mode off', 'the HMI listens for touches: no', 'finger: scroll, stopped: the knob was used, carplay 21238, 300 ms', 'finger: zoom 100 > 200, map 20027, 5 ms', 'press: arrows of Waze', 'press: + of Google Maps', 'press: Done of Waze', 'press: centre of Waze', 'press: centre of BMW', 'press: bar of Waze', 'press: knob of BMW', 'knob: pressed for the app', 'knob: turned for the app', 'knob: not turned, it is in use', 'finger: icons, carplay 21238, 900 ms', 'knob: not pressed, it is in use', 'knob: not pressed, no service (ENOENT)', 'knob: no answer, iDrive must be restarted after the update', 'tap: two fingers', 'tap: two fingers, nothing to do', 'press: Reset of Google Maps', 'map in CarPlay: Google Maps', 'sign: recording, touchpad off', 'sign: drawing 2 taken', 'sign: drawing not taken: other', 'sign: drawing broken off, 3 places', 'sign: waze opened', 'sign: cpnow saved', 'sign: sport not opened: no iPhone', 'sign: not known, nearest waze 0.31', 'sign: not known, too small', 'all settings reset']
        .map((l) => '2026-12-31T12:00:00.000Z INFO ' + l).join('\n') + '\n');
    let lang = 'en';
    i18n.getLanguage = () => lang; i18n.t = (s) => (lang === 'ru' ? words[s] || s : s);
    D.text = function (cv, s) { seen.push(String(s)); return text.apply(null, arguments); };
    const pages = require(path.join(S, 'pages'));
    ['en', 'ru'].forEach((l) => {
        lang = l; seen.length = 0;
        const cfg = defaults(), state = {}; let resets = 0, sheet = null, keys = [];
        const b = book(), rec = { on: true, fn: null }, touch = { on: () => rec.on, record: (f) => { rec.fn = f; } }, saved = [];
        const pg = pages.createPages({ signs: b.s, touch, note: (a) => saved.push(a), state, later() {}, reset() { resets++; }, logFile: file, ctx: { spec, log: { warn(m) { throw new Error(m); } }, theme: () => themes.theme(),
            settings: { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; } }, display: { own: () => true, openSheet: (s) => { sheet = s; return true; } } } });
        let targets;
        const draw = () => { const cv = new Recorder(1600, 520, {}); pg.draw(cv); targets = cv.targets; targets.forEach((q) => assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.w <= 1600 && q.y + q.h <= 520, q.key)); return targets.map((q) => q.key); };
        const press = (k) => { draw(); targets.find((q) => q.key === k).run(); };
        pg.tabs().forEach((tab) => { pg.go(tab); keys = keys.concat(draw()); });
        pg.helpers.open('about', 'x'); keys = keys.concat(draw());
        assert.deepStrictEqual(Array.from(new Set(keys.filter((k) => !/^(sec:|sign:|reset$)/.test(k)).map((k) => k.replace(/-?1$/, '')))).sort(), spec.settings.map((s) => s.key).sort());
        pg.go('maps'); press('speed1'); assert.strictEqual(cfg.speed, 110); press('speed-1'); assert.strictEqual(cfg.speed, 100);
        press('pan'); assert.ok(sheet); sheet.move(1); sheet.press(); sheet.onClose(); assert.strictEqual(cfg.pan, 'reverse');
        // a sign: added from three drawings, changed, deleted; the page left while recording
        const three = (l) => l.forEach((i) => { rec.fn(DRAWN[i].slice(0, 5), false); draw(); rec.fn(DRAWN[i], true); draw(); });
        pg.go('signs'); press('sign:add'); assert.ok(rec.fn); rec.on = false; draw(); rec.on = true; rec.fn([[1, 1]], true); rec.fn([], true); draw(); three([0]);
        assert.ok(draw().indexOf('rec:save') < 0); three([8, 1, 3, 5]); press('rec:save'); assert.strictEqual(rec.fn, null); assert.strictEqual(b.s.list().length, 1); assert.ok(saved.indexOf('waze saved') > 0 && saved.indexOf('drawing 1 taken') > 0 && saved.indexOf('drawing not taken: other') > 0, saved.join());
        assert.strictEqual(b.s.list()[0].draws.length, 3); press('sign:add'); three([2]); press('rec:again'); assert.strictEqual(rec.fn, null, 'nothing drawn yet: cancelled');
        press('sign:0'); sheet.move(1); sheet.press(); sheet.onClose(); assert.strictEqual(b.s.list()[0].act, 'google');
        press('sign:add'); three([7]); press('rec:again'); assert.ok(rec.fn, 'drawn again'); press('rec:act'); sheet.move(2); sheet.press(); sheet.onClose(); pg.go('maps'); assert.strictEqual(rec.fn, null); pg.go('signs');
        const c = b.s.check(DRAWN[7], []).ok; for (let i = 0; i < MAX; i++) b.s.add([c, c, c], IDS[i]);
        assert.strictEqual(b.s.list().length, 15); const on = (i) => draw().indexOf('sign:' + i) >= 0;
        for (let i = 0; i < 15; i += 3) { assert.ok(on(i) && on(i + 2), 'page of ' + i); press('sign:more'); } assert.ok(on(0), 'round'); press('sign:back'); assert.ok(on(12)); press('sign:back'); assert.ok(on(9)); press('sign:more');
        press('sign:del14'); assert.strictEqual(b.s.list().length, 15); press('sign:del14'); assert.strictEqual(b.s.list().length, 14); assert.ok(on(11) && on(13)); press('sign:back'); assert.ok(on(9)); press('sign:back'); press('sign:back'); press('sign:back'); assert.ok(on(0)); 
        press('signs'); assert.strictEqual(cfg.signs, false); press('signMs1'); assert.strictEqual(cfg.signMs, 550);
        pg.go('settings'); pg.helpers.open('work', 'x'); press('reset'); assert.strictEqual(resets, 0); press('reset'); assert.strictEqual(resets, 1);
        pg.helpers.open('log', 'x'); draw(); press('log:qr'); draw(); pg.close();
        if (l === 'ru') seen.concat(require(path.join(S, 'applog')).rows(file)).forEach((s) => {
            [...s].forEach((ch) => assert.ok(ch.codePointAt(0) < 128 || glyphs.has(ch.codePointAt(0)), 'font: ' + s));
            assert.ok(!/[a-z]{4}/.test(s.replace(/idrive_touchpad|github\.com\S*|Waze|Google( Maps)?|Apple Maps|CarPlay|Sport Displays|iPhone|Apps|iDrive|Buttons|Service|maps:\S*/g, '')), 'left in English: ' + s);
        });
    });
    D.text = text;
});

test('app.json, the Store, the words; closed pages are forgotten; nothing newer than the car\'s Node 8', () => {
    assert.deepStrictEqual([spec.id, spec.title, spec.autostart, spec.settings[1].default], ['idrive_touchpad', 'iDrive Touchpad', true, 'park']);
    const png = fs.readFileSync(path.join(APP, 'icon.png')); assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [140, 140]);
    // not in the Store since 2026-12-31: it moves into Auto Drive Mode X
    const store = JSON.parse(fs.readFileSync(path.join(ROOT, 'release', 'extra_components.json'), 'utf8'));
    assert.ok(!store.components.some((c) => c.id === spec.id) && store.removed.indexOf(spec.id) >= 0); assert.ok(!/[•а-я]/i.test(spec.description) && spec.description.length < 1000);
    assert.deepStrictEqual(spec.screens[1].settings.filter((x) => typeof x === 'string'), spec.settings.map((x) => x.key).filter((k) => k !== 'language'));
    const lang = spec.settings.find((s) => s.key === 'language'); assert.deepStrictEqual([lang.default, lang.options.map((q) => q[0])], ['car', ['car', 'ru', 'en']]);
    const shown = [spec.title, spec.description, 'Reset everything', 'Log'];
    spec.screens[2].items.forEach((x) => { if (x[2]) shown.push(x[2]); }); spec.screens[3].buttons.forEach((x) => shown.push(x[1]));
    spec.settings.forEach((s) => { shown.push(s.label); (s.options || []).forEach((q) => { if (/[a-z]/.test(q[1])) shown.push(q[1]); }); });
    shown.forEach((e) => assert.ok(words[e], 'ru: ' + e)); assert.strictEqual(words[spec.title], spec.title);
    ['screen.js', 'draw.js'].forEach((f) => assert.strictEqual(fs.readFileSync(path.join(APP, f), 'utf8'), fs.readFileSync(path.join(ROOT, 'apps', 'auto_drive_mode', f), 'utf8'), f + ' = apps/auto_drive_mode/' + f));
    const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
    assert.ok(main.indexOf("process.env.MGU_RENDERER = 'software'") < main.indexOf("require('./kit/mgu')"));
    const used = new Set(), look = (f) => { if (used.has(f)) return; used.add(f); (fs.readFileSync(path.join(APP, f + '.js'), 'utf8').match(/require\('\.\/([a-z]+)'\)/g) || []).forEach((q) => look(/\.\/([a-z]+)/.exec(q)[1])); };
    look('pages'); ['view', 'applog', 'padlog', 'actions', 'signs'].forEach((k) => used.delete(k));
    assert.deepStrictEqual(Array.from(used).sort(), main.match(/const PAGE_FILES = \[(.*?)\]/)[1].replace(/['\s]/g, '').split(',').sort());
    FILES.forEach((f) => { const s = fs.readFileSync(path.join(APP, f), 'utf8');
        [/\?\.[a-z([]/i, /\?\?/, /catch \{/, /\{ ?\.\.\.(?!args)/, /\.flat(Map)?\(/, /fromEntries|matchAll|replaceAll|\.at\(/, /[^\w.]\d[\d_]*n\b/].forEach((re) => assert.ok(!re.test(s), f + ' ' + re)); });
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
    }
    console.log('idrive touchpad: ' + passed + '/' + tests.length);
    process.exit(process.exitCode || 0);
})();
