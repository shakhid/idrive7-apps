'use strict';
/*
 * nav_buttongate_test.js - the NAV button gate (tools/nav-buttongate), step 1: the library only writes down.
 * Built for this machine (g++) with a stand-in HMI and CommonAPI (tools/nav-buttongate/test): every message is
 * passed on, the same object, untouched; the log has FrontCCU's messages but the knob's; the line limit holds; no log
 * folder: nothing written, nothing broken; with mgu-inputgate.so before or after it, both are called.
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
const LOG = path.join(T, 'log');
const sh = (cmd, args, env) => execFileSync(cmd, args, { encoding: 'utf8', env: Object.assign({}, process.env, env || {}) });

sh('g++', ['-std=c++14', '-shared', '-fPIC', '-I' + INC, '-o', path.join(T, 'libfakecapi.so'), path.join(DIR, 'test', 'fake_capi.cpp')]);
sh('g++', ['-std=c++14', '-I' + INC, '-o', path.join(T, 'hmi'), path.join(DIR, 'test', 'fake_hmi.cpp'), '-L' + T, '-lfakecapi', '-Wl,-rpath,' + T]);
sh('g++', ['-std=c++14', '-O2', '-Wall', '-Wextra', '-Werror', '-shared', '-fPIC', '-I' + INC, '-DNBG_LOG_DIR="' + LOG + '"',
    '-o', path.join(T, 'nbg.so'), path.join(DIR, 'nav-buttongate.cpp'), '-ldl']);
const SO = path.join(T, 'nbg.so'), HMI = path.join(T, 'hmi');
const run = (n, preload) => sh(HMI, [String(n)], { LD_PRELOAD: preload || SO });
const log = () => fs.readFileSync(path.join(LOG, 'hmi.log'), 'utf8').split('\n').filter((l) => l);
const reset = () => { fs.rmSync(LOG, { recursive: true, force: true }); fs.mkdirSync(LOG); };

// passed on untouched (the stand-in HMI exits 1 otherwise), and written down
reset();
assert.strictEqual(run(3).trim(), 'calls 9 bad 0');
let l = log();
assert(/^\d{13} start nav-buttongate 0\.1\.0 pid \d+ hook ok$/.test(l[0]), l[0]);
assert(/^\d{13} new b508\.8001 t02 i0001 len 9: 01 00 00 00 00 00 01 00 00$/.test(l[1]), l[1]);
assert(/^\d{13} new b508\.8002 t02 i0001 len 5: 05 00 10 00 00$/.test(l[2]), 'the knob: its first message only');
assert(/^\d{13} new 1234\.8003 t02 i0001 len 1$/.test(l[3]), 'another service: no bytes');
assert.strictEqual(l.length, 6, 'then FrontCCU 8001 twice, nothing for the knob or the other service');
assert(l.slice(4).every((x) => / ccu b508\.8001 /.test(x)));
assert.strictEqual(fs.statSync(path.join(LOG, 'hmi.log')).mode & 0o777, 0o644, 'NAV Probe can read it');
assert(Math.abs(Number(l[0].split(' ')[0]) - Date.now()) < 60000, 'wall clock ms');

// the line limit, and the size limit (256 KB, then a new file and one old one)
reset();
assert.strictEqual(run(6000).trim(), 'calls 18000 bad 0');
l = log();
const old = fs.readFileSync(path.join(LOG, 'hmi.log.1'), 'utf8').split('\n').filter((x) => x);
assert(fs.statSync(path.join(LOG, 'hmi.log.1')).size <= 256 * 1024 + 200, 'the old file is about 256 KB');
assert.strictEqual(old.length + l.length, 5000);
assert(/line limit reached/.test(l[l.length - 1]));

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
assert(/nav-buttongate 0\.1\.0: log only/.test(sh('strings', [bin])), 'the committed library is this version');

// the Store package: files, units, drop-in; the guard as mgu-inputgate's with our names
const comp = JSON.parse(fs.readFileSync(path.join(DIR, 'component.json'), 'utf8'));
assert.strictEqual(comp.version, '0.1.0');
assert.deepStrictEqual(comp.restart, [], 'an install restarts nothing: it loads at the next start');
sh('python3', [path.join(ROOT, 'release', 'pack_tool.py'), DIR, T]);
assert(fs.existsSync(path.join(T, 'nav-buttongate@0.1.0.tgz')));
const guard = fs.readFileSync(path.join(DIR, 'guard.sh'), 'utf8');
sh('sh', ['-n', path.join(DIR, 'guard.sh')]);
assert(/MAX=2/.test(guard) && /chmod 1777 "\$D\/log"/.test(guard) && !/mgu-inputgate\.so/.test(guard));
assert(/After=mgu-inputgate-guard\.service/.test(fs.readFileSync(path.join(DIR, 'nav-buttongate-guard.service'), 'utf8')), 'the controller gate merged in');
assert('zz-nav-buttongate.conf' > 'zz-mgu-inputgate.conf', 'our drop-in is read last, its LD_PRELOAD holds both');
const ext = JSON.parse(fs.readFileSync(path.join(ROOT, 'release', 'extra_components.json'), 'utf8'));
const probe = ext.components.find((c) => c.id === 'nav_probe');
assert.deepStrictEqual(probe.requires, { 'nav-buttongate': comp.version });
assert(ext.components.some((c) => c.id === 'nav-buttongate' && c.kind === 'tool') && ext.removed.indexOf('nav_probe') < 0);

fs.rmSync(T, { recursive: true, force: true });
console.log('nav button gate: ok');
