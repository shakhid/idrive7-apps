'use strict';
/*
 * pages.js - what is on the drawn screen: the tabs "Scrolling", "Maps", "Signs" and "Settings" (the log is a section of it) in the look of
 * BMW M (the kit's theme M Tricolour), worked by touch and by the iDrive controller, as in iDrive Buttons. Every value is a
 * setting of app.json: the same one in the car's own menu (the MENU screen, which is what opens without the GPU renderer).
 * screen.js loads this when the screen opens and throws it away when it is closed: nothing here may outlive that.
 */
const G = require('./kit/gauges');
const { t } = require('./kit/i18n');
const D = require('./draw');
const { tr } = require('./view');

const ARM_MS = 5000;
const TABS = { scroll: () => tr('Scrolling', 'Листание'), maps: () => tr('Maps', 'Карты'), signs: () => tr('Signs', 'Знаки'), settings: () => tr('Settings', 'Настройки') };
const ALL = Object.keys(TABS);

/* o: { ctx, state { tab, section } (kept from one opening to the next), later() (draw again), reset() (every setting back), logFile,
 *      signs (signs.js), touch (touch.js), note(line for the log) } */
function createPages(o) {
    const ctx = o.ctx, settings = ctx.settings, d = ctx.display, log = ctx.log, state = o.state, later = o.later;
    if (ALL.indexOf(state.tab) < 0) state.tab = ALL[0];
    let armed = null, taps = [];
    const logPage = require('./pagelog').createLogPage({ file: o.logFile, name: ctx.spec.id + ' ' + ctx.spec.version });
    const signs = require('./pagesigns').createSignsPage({ signs: o.signs, touch: o.touch, note: o.note || (() => {}), d, log, later });
    const own = () => typeof d.own === 'function' && d.own();

    /* ---------- the settings, as the pages show them ---------- */
    const item = (key) => (ctx.spec.settings || []).find((s) => s.key === key);
    const values = (key) => { const s = item(key); return s.type === 'choice' ? s.options : (s.steps || []).map((v) => [v, String(v)]); };
    const p = {
        version: ctx.spec.version, item, log: logPage,
        get: (key) => settings.get(key),
        numeric: (key) => item(key).type === 'number',
        number: (key) => String(settings.get(key)),
        unit: (key) => { const u = /, ([^,]*)$/.exec(t(item(key).label)); return u ? u[1] : ''; },
        focus: (key) => own() && d.focusKey === 'tgt:' + key,
        /* a setting's own name; the unit after a comma is beside the number */
        label: (key) => (p.numeric(key) ? t(item(key).label).replace(/, [^,]*$/, '') : t(item(key).label)),
        name: (key) => t((values(key).find((v) => v[0] === settings.get(key)) || [0, String(settings.get(key))])[1]),
        /* is the controller on this field? (the kit moves it, display.js) */
        on: (key) => own() && !d.sheet && d.focusKey === 'tgt:' + key,
        flip: (key) => settings.set(key, !settings.get(key)),
        step(key, by) {
            const v = values(key), i = v.findIndex((q) => q[0] === settings.get(key));
            const n = v[Math.max(0, Math.min(v.length - 1, i + by))];
            if (n && n[0] !== settings.get(key)) settings.set(key, n[0]);
        },
        choose(key) {
            if (!d.openSheet(D.choiceSheet(p.label(key), values(key), settings.get(key), (v) => settings.set(key, v)))) log.warn('pages: no list here (the renderer is away)');
        },
        section: () => state.section,
        /* key: the field pressed; opened with the controller, it goes on to the section's first row */
        open(id, key) {
            const by = d.focusKey === 'tgt:' + key;
            state.section = id;
            if (id === 'log') logPage.open();
            if (by) d.focusKey = 'tgt:' + require('./pagesettings').firstRow(id);
            later();
        },
        armed: () => !!armed,
        /* the first press asks, a second one within 5 s resets */
        reset() {
            if (armed) { clearTimeout(armed); armed = null; o.reset(); later(); return; }
            armed = setTimeout(() => { armed = null; later(); }, ARM_MS);
            later();
        },
        /* a place that only touch reaches */
        tap: (x, y, w, h, run) => taps.push({ x, y, w, h, run }),
        paint: () => later(),
    };

    const logShown = () => state.tab === 'settings' && state.section === 'log';
    return {
        helpers: p, log: logPage, tabs: () => ALL,
        go(key) { signs.stop(); state.tab = key; if (logShown()) logPage.open(); },
        /* the screen opens: the log is read again */
        open() { if (logShown()) logPage.open(); },
        /* the screen is closed: no question is left open */
        close() { signs.stop(); if (armed) { clearTimeout(armed); armed = null; } },
        draw(cv) {
            const th = ctx.theme(), tab = state.tab;
            taps = [];
            cv.clear(th.bg);
            // (required here, by its name: loaded when the page is opened first)
            if (tab === 'scroll') require('./pagescroll').draw(cv, p);
            else if (tab === 'maps') require('./pagemaps').draw(cv, p);
            else if (tab === 'signs') signs.draw(cv, p);
            else require('./pagesettings').draw(cv, p);
            G.frame(cv, th, ALL.map((k) => TABS[k]()), ALL.indexOf(tab), settings.get('enabled') !== false ? [] : [{ text: tr('OFF', 'ВЫКЛЮЧЕНО'), color: D.C.dim }]);
        },
        tap(x, y) { const q = taps.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h); if (q) q.run(); },
        scroll: (dy) => logShown() && logPage.scroll(dy),
        setting() {},
    };
}

module.exports = { createPages, TABS };
