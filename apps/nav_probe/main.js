'use strict';
/*
 * nav_probe - "NAV Probe": a test program for finding out how the NAV button could always open CarPlay. Read only:
 * it subscribes to a few values and reads a file; it asks the car for nothing and sends nothing.
 *
 *   - Events: what the car reports while you press the buttons and start or stop a route in CarPlay: the controller's
 *     buttons (FrontCCU.statusPushButtonsState: which id is NAV), CarPlay's and Android Auto's "the phone is guiding"
 *     (projectedGuidanceActive, projectedGuidanceMetadataAvailable) and BMW's guidance (guidanceState, guidingProvider).
 *     Each change once, with the time to the millisecond; kept in the app's data folder (nav_probe-events.txt), so a
 *     restart of the head unit does not lose them. Mark puts a numbered line in between, to tell the steps apart.
 *   - Interfaces, Details, Types: what the head unit's SOME/IP catalog (/etc/oap/someip/someip-interfaces.json) has
 *     about the buttons, CarPlay and the HMI's screens and applications (finder.js).
 *   - QR events, QR catalog: the same as QR codes (the kit's QR log: kit/runtime/qrlog.js) for phone photos or a
 *     video (Auto: a page every 3 seconds); kit/tools/qrlog_decode.py turns them back into text.
 *
 * Started with the car (app.json autostart), so the events are there with or without the screen opened.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const qr = require('./kit/qr');
const qrlog = require('./kit/qrlog');
const { t } = require('./kit/i18n');
const { scan, detail, shape, eventLines, services } = require('./finder');

const CATALOG = process.env.MGU_SOMEIP_CATALOG || '/etc/oap/someip/someip-interfaces.json';
const AUTO_MS = 3000;     // the QR pages' slide show: a page every 3 seconds, round and round
// what is watched (read only); the instance from the catalog when it names one, else this one
const LIVE = [
    { iface: 'de.bmw.infotainment.controlelements.FrontCCU', inst: '1', fields: ['statusPushButtonsState'] },
    { iface: 'de.bmw.infotainment.a4a.carplay.CarPlayManager', inst: 'CarPlayManagerInst1', fields: ['projectedGuidanceActive', 'projectedGuidanceMetadataAvailable'] },
    { iface: 'de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager', inst: 'AndroidAutoProjectedManagerInst1', fields: ['projectedGuidanceActive', 'projectedGuidanceMetadataAvailable'] },
    { iface: 'de.bmw.infotainment.navigation.guiding.Guidance', inst: 'Main_Instance', fields: ['guidanceState', 'guidingProvider'] },
];
const SHORT = { FrontCCU: 'BTN', CarPlayManager: 'CP', AndroidAutoProjectedManager: 'AA', Guidance: 'NAV' };
const MAX_EVENTS = 600;
const SECTIONS = ['Events', 'Interfaces', 'Details', 'Types', 'Services', 'QR events', 'QR catalog'];
const EVENTS_VIEW = 0, SERVICES_VIEW = 4, QR_EVENTS = 5, QR_CATALOG = 6;
const W = 1600, H = 520, PITCH = 33, TOP = 112, LINES = 12;
const SIZES = ['large', 'medium', 'small'];

const two = (n) => (n < 10 ? '0' : '') + n;
const stamp = (d) => two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + '.' + String(d.getMilliseconds() + 1000).slice(1);

function load(log) {
    let db;
    try { db = JSON.parse(fs.readFileSync(CATALOG, 'utf8')); } catch (e) {
        const why = String(e && e.message || e);
        log.warn('catalog: ' + why);
        return { db: null, total: 0, ifaces: ['(no catalog: ' + why.slice(0, 70) + ')'], core: ['(no catalog)'], types: ['(no catalog)'], shape: [] };
    }
    const r = scan(db);
    r.db = db;
    r.types = detail(db);
    r.shape = shape(db);
    log.info('catalog: ' + r.total + ' interfaces, ' + r.ifaces.length + ' interface lines, ' + r.core.length + ' detail lines');
    return r;
}

function background(bg) {
    const { log } = bg;
    const result = load(log);
    const file = path.join(bg.dataDir || '.', 'nav_probe-events.txt');
    // the events kept from earlier runs (oldest first), then this run's
    let events = [];
    try { events = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.length).slice(-MAX_EVENTS); } catch (e) { /* the first run */ }
    const lastValue = {}, latest = {}, subs = {};
    let listener = null, marks = 0;
    const save = () => {
        try { fs.writeFileSync(file, events.join('\n') + '\n'); } catch (e) { log.warn('events: ' + (e && e.message || e)); }
    };
    const push = (lines) => {
        events.push(...lines);
        if (events.length > MAX_EVENTS) events = events.slice(-MAX_EVENTS);
        save();
        if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } }
    };
    push(['==== start ' + bg.spec.version + ' ' + new Date().toISOString().slice(0, 10) + ' ' + stamp(new Date())]);
    const instanceOf = (it) => {
        const ids = result.db && result.db.instanceIDs && result.db.instanceIDs[it.iface];
        const names = ids && typeof ids === 'object' ? Object.keys(ids) : [];
        return names.indexOf(it.inst) >= 0 || !names.length ? it.inst : names[0];
    };
    const handler = (name) => (v) => {
        const key = JSON.stringify(v);
        latest[name] = v;
        if (lastValue[name] === key) return;   // the car repeats itself: each change once
        lastValue[name] = key;
        push(eventLines(stamp(new Date()), name, v));
    };
    // read only: subscriptions, one interface at a time
    LIVE.reduce((p, it) => p.then(() => {
        const handlers = {}, tag = SHORT[it.iface.split('.').pop()];
        it.fields.forEach((f) => { handlers[f] = handler(tag + '.' + f); });
        return bg.signals.watch(it.iface, instanceOf(it), handlers, log)
            .then((sub) => { subs[it.iface] = sub || null; if (sub && sub.error) push(['no ' + it.iface.split('.').pop() + ': ' + String(sub.error).slice(0, 70)]); });
    }).catch((e) => push(['watch: ' + String(e && e.message || e).slice(0, 80)])), Promise.resolve());
    return {
        result: () => result,
        events: () => events,
        // the latest value of each field on top, then the changes, newest first
        live: () => {
            const now = [];
            LIVE.forEach((it) => it.fields.forEach((f) => {
                const n = SHORT[it.iface.split('.').pop()] + '.' + f;
                now.push(...eventLines('now', n, latest[n] === undefined ? '-' : latest[n]));
            }));
            return now.concat(['-- changes, newest first:'], events.slice().reverse());
        },
        mark: () => { marks++; push(['---- mark ' + marks + ' ' + stamp(new Date()) + ' ----']); },
        services: () => services(subs),
        setListener: (fn) => { listener = fn; },
    };
}

mgu.run({
    background,
    async start(ctx) {
        const { ui, log } = ctx;
        const bgx = ctx.background;
        const r = bgx.result();
        const none = (s) => [s];
        const lines = (m) => [bgx.live(), r.ifaces.length ? r.ifaces : none('(no matching interfaces)'),
            r.core.length ? r.core : none('(no matching interfaces)'), r.types, bgx.services()][m] || [];
        // the QR texts: the events oldest first (the newest stay when they don't all fit), and the catalog's sections
        const qrText = (m) => (m === QR_EVENTS ? ['== Services'].concat(bgx.services(), ['== Events'], bgx.events()).join('\n')
            : ['== Catalog', r.total + ' interfaces'].concat(r.shape || [], ['== Interfaces'], r.ifaces, ['== Details'], r.core, ['== Types'], r.types).join('\n'));
        let m = 0, n = 0, size = 1, qrList = null, qrCodes = {}, dirty = true, auto = false, flipAt = 0;
        const isQr = () => m === QR_EVENTS || m === QR_CATALOG;
        const qrLoad = () => { qrList = qrlog.pages(qrText(m), SIZES[size], 'nav_probe ' + ctx.spec.version + (m === QR_EVENTS ? ' events' : ' catalog')); qrCodes = {}; n = Math.min(n, qrList.length - 1); };
        const pageCount = () => (isQr() ? (qrList ? qrList.length : 1) : Math.max(1, Math.ceil(lines(m).length / LINES)));

        function drawQr(cv, th) {
            if (!qrList) qrLoad();
            const ver = qrlog.SIZES[SIZES[size]].version;
            const q = qrCodes[n] || (qrCodes[n] = qr.encode(qrList[n], { version: ver, ecl: 'L' }));
            // as big as the page allows, black on white with its quiet zone (4 modules), each module a whole number of screen pixels
            const box = H - 100, sc = cv.textScale || 1, cnt = q.size + 8;
            const dev = Math.max(1, Math.floor(box * sc / cnt)), side = dev * cnt / sc;
            const x0 = 40, y0 = 88;
            const ox = Math.round((x0 + (box - side) / 2) * sc), oy = Math.round((y0 + (box - side) / 2) * sc);
            const at = (o, k) => (o + k * dev) / sc;
            cv.fillRect(at(ox, 0), at(oy, 0), side, side, '#ffffff');
            for (let y = 0; y < q.size; y++) {
                for (let x = 0; x < q.size;) {
                    if (!q.get(x, y)) { x++; continue; }
                    let e = x;
                    while (e < q.size && q.get(e, y)) e++;
                    cv.fillRect(at(ox, x + 4), at(oy, y + 4), (e - x) * dev / sc, dev / sc, '#000000');
                    x = e;
                }
            }
            const tx = x0 + box + 60;
            cv.text(t('Page') + ' ' + (n + 1) + ' / ' + qrList.length, tx, 150, 34, th.text, { font: 'bold', literal: true });
            ['Easiest: press Auto and film the screen', 'for one round (every page, 3 s each).', 'Or photograph every page.', '',
                'Size: large is the easiest to scan,', 'small holds the most text per code.'].forEach((h, i) => cv.text(h, tx, 206 + i * 34, 24, th.dim));
            cv.text(t('Size') + ': ' + t(SIZES[size]) + '     ' + t('Auto') + ': ' + t(auto ? 'on' : 'off'), tx, 440, 28, th.accent, { font: 'bold', literal: true });
        }

        async function render() {
            const th = ctx.theme();
            const cv = ctx.canvas(W, H).clear(th.bg);
            cv.text('NAV Probe', 40, 52, 34, th.text, { font: 'bold', literal: true });
            cv.text(t(SECTIONS[m]) + '   ' + (n + 1) + '/' + pageCount(), W - 40, 52, 30, th.accent, { align: 'right', font: 'bold', literal: true });
            cv.fillRect(24, 68, W - 48, 2, th.tick);
            if (isQr()) drawQr(cv, th);
            else lines(m).slice(n * LINES, (n + 1) * LINES).forEach((l, i) => cv.text(l, 40, TOP + i * PITCH, 25, th.text, { literal: true }));
            await ui.image('MAIN_GFX', cv);
            dirty = false;
        }
        const go = () => { dirty = true; return render(); };
        ui.onClick('BTN_NEXT', () => { n = (n + 1) % pageCount(); return go(); });
        ui.onClick('BTN_PREV', () => { n = (n + pageCount() - 1) % pageCount(); return go(); });
        ui.onClick('BTN_MARK', () => { bgx.mark(); if (m === QR_EVENTS) qrLoad(); return go(); });
        ui.onClick('BTN_MODE', () => { m = (m + 1) % SECTIONS.length; n = 0; auto = false; if (isQr()) qrLoad(); return go(); });
        ui.onClick('BTN_SIZE', () => { size = (size + 1) % SIZES.length; if (isQr()) { n = 0; qrLoad(); } return go(); });
        ui.onClick('BTN_AUTO', () => {
            auto = !auto; flipAt = Date.now();
            if (auto && !isQr()) m = QR_EVENTS;
            if (auto) { n = 0; qrLoad(); }
            return go();
        });
        bgx.setListener(() => { if (m === EVENTS_VIEW || m === SERVICES_VIEW) dirty = true; });
        // redraws only when something changed (a button, a new event on the events page, the slide show)
        ctx.loop('MAIN', 4, () => {
            if (auto && isQr() && Date.now() - flipAt >= AUTO_MS) { flipAt = Date.now(); n = (n + 1) % pageCount(); dirty = true; }
            return dirty ? render() : null;
        });
        render().then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + e));
    },
});
