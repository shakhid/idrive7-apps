'use strict';
/*
 * hmilog.js - the lines the NAV button gate (tool nav-buttongate, tools/nav-buttongate) writes inside the HMI:
 * what the HMI itself receives for the iDrive buttons. Read only, for the QR events.
 *
 * A line of the file: "<epoch ms> start ..." or "<epoch ms> new|ccu <service>.<method> t<type> i<instance> len <n>[: hex]".
 * "new" is the first time a service/method pair passed the hook; only FrontCCU's (b508) are kept here, the others
 * are counted. "ccu" is every FrontCCU message but the knob's.
 * "wheel" (service 0.2.3): a key of the steering wheel changed (b505). lines({ wheel: true }): only those and the starts.
 */
const fs = require('fs');

const FILE = '/var/opt/nav-buttongate/log/hmi.log';
const NEWEST = 150;

const two = (n) => (n < 10 ? '0' : '') + n;
const stamp = (d) => two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + '.' + String(d.getMilliseconds() + 1000).slice(1);

/** The QR lines: a heading, the starts, FrontCCU's lines (the newest), how many other pairs the hook saw. */
function lines(opts) {
    const o = opts || {};
    const file = o.file || FILE, newest = o.newest || NEWEST;
    let text;
    try { text = (o.read || ((f) => fs.readFileSync(f, 'utf8')))(file); } catch (e) {
        return ['== HMI log: ' + (e && e.code === 'ENOENT' ? 'none (NAV button gate not installed, or the car not restarted since)' : String(e && e.message || e).slice(0, 80))];
    }
    const keep = [];
    let others = 0;
    text.split('\n').forEach((l) => {
        const m = /^(\d{10,})\s+(.*)$/.exec(l);
        if (!m) { if (l.trim()) keep.push(l.slice(0, 200)); return; }
        const rest = m[2];
        if (/^new /.test(rest) && !/^new b50[58]\./.test(rest)) { others++; return; }
        if (o.wheel && !/^(start|wheel|new b505\.)/.test(rest)) return;
        keep.push(stamp(new Date(Number(m[1]))) + ' ' + rest);
    });
    const starts = keep.filter((l) => / start /.test(l)).length;
    return ['== HMI log (' + starts + ' starts, ' + others + ' other services seen)'].concat(keep.slice(-newest));
}

module.exports = { lines, FILE };
