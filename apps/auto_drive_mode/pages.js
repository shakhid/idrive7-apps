'use strict';
/*
 * pages.js - what is on the drawn screen: the tabs "Modes", "Buttons", "Touchpad" and "Settings" (the log is a section of it) in the look of BMW M (the kit's theme
 * M Tricolour), worked by touch and by the iDrive controller. Every value is a setting of app.json: the same one on every page and
 * in the car's own menu (the MENU screen, which is what opens without the GPU renderer). Nothing of the car (speed, mode) is on it.
 * The same file in Auto Drive Mode X, the plain Auto Drive Mode and iDrive Buttons (a test looks): an app has the tabs whose
 * settings it has.
 * screen.js loads this when the screen opens and throws it away when it is closed: nothing here may outlive that.
 */
const G = require('./kit/gauges');
const { t } = require('./kit/i18n');
const D = require('./draw');
const { tr } = require('./view');

const ARM_MS = 5000;
const TABS = { modes: () => tr('Modes', 'Режимы'), buttons: () => tr('Buttons', 'Кнопки'), pad: () => tr('Touchpad', 'Сенсор'), settings: () => tr('Settings', 'Настройки') };

/* o: { ctx, state { tab, section } (kept from one opening to the next), later() (draw again), reset() (every button setting back),
 *      logFile, service (optional, pagelog.js), pad (optional: the touchpad on the knob, pad.js) } */
function createPages(o) {
    const ctx = o.ctx, settings = ctx.settings, d = ctx.display, log = ctx.log, state = o.state, later = o.later;
    const item = (key) => (ctx.spec.settings || []).find((s) => s.key === key);
    // the switch of the buttons: "keys" in X, in iDrive Buttons the app's own "enabled"
    const SW = item('keys') ? 'keys' : 'enabled';
    const all = [].concat(item('low') ? 'modes' : [], item('navCarplay') ? 'buttons' : [], item('pad') ? 'pad' : [], 'settings');
    if (all.indexOf(state.tab) < 0) state.tab = all[0];
    let armed = null, taps = [], padPage = null;
    const logPage = require('./pagelog').createLogPage({ file: o.logFile, name: ctx.spec.id + ' ' + ctx.spec.version, service: o.service });
    const keysOn = () => settings.get(SW) === true;
    const tabs = () => all.filter((k) => (k === 'buttons' ? keysOn() : k !== 'pad' || settings.get('pad') === true));

    /* ---------- the settings, as the pages show them ---------- */
    const values = (key) => { const s = item(key); return s.type === 'choice' ? s.options : (s.steps || []).map((v) => [v, String(v)]); };
    const optionOf = (key) => values(key).find((v) => v[0] === settings.get(key)) || [settings.get(key), String(settings.get(key))];
    const NUMERIC = { menuHold: 1, knobHold: 1 };                    // choices that are numbers
    const p = {
        version: ctx.spec.version,
        get: (key) => settings.get(key),
        set: (key, v) => settings.set(key, v),
        item, values, sw: SW, log: logPage,
        numeric: (key) => item(key).type === 'number' || !!NUMERIC[key],
        /* a number as text, in the car's language (0.5 / 0,5) */
        number: (key) => String(settings.get(key)).replace('.', tr('.', ',')),
        unit: (key) => (NUMERIC[key] ? tr('ms', 'мс') : key === 'delay' || key === 'mapBackAfter' ? tr('s', 'с') : key === 'signMs' ? tr('ms', 'мс') : key === 'speed' ? '%' : tr('km/h', 'км/ч')),
        /* a setting's own name; the unit after a comma is beside the number */
        label: (key) => (p.numeric(key) ? t(item(key).label).replace(/, [^,]*$/, '') : t(item(key).label)),
        name: (key) => t(optionOf(key)[1]),
        /* the same, short enough for a field of the Buttons page */
        short(key) {
            const v = settings.get(key);
            if (key === 'voiceKey' && v === 'siri') return tr('Siri, hold: BMW', 'Siri, удерж.: BMW');
            if (key === 'noPhoneWhen' && v === 'both') return tr('Press and hold', 'Нажатие и удерж.');
            return p.name(key).replace(/ \([^()]*\)$/, '');              // without "(default)"
        },
        /* is the controller on this field? (the kit moves it, display.js) */
        on: (key) => own() && !d.sheet && d.focusKey === 'tgt:' + key,
        focus: (key) => own() && d.focusKey === 'tgt:' + key,
        flip: (key) => settings.set(key, !settings.get(key)),
        step(key, by) {
            const v = values(key), i = v.findIndex((q) => q[0] === settings.get(key));
            const n = v[Math.max(0, Math.min(v.length - 1, i + by))];
            if (n && n[0] !== settings.get(key)) settings.set(key, n[0]);
        },
        choose(key) { p.sheet(D.choiceSheet(p.label(key), values(key), settings.get(key), (v) => settings.set(key, v))); },
        sheet(sh) { if (!d.openSheet(sh)) log.warn('pages: no list here (the renderer is away)'); },
        section: () => state.section,
        /* key: the field pressed; opened with the controller, it goes on to the section's first row */
        open(id, key) {
            const by = d.focusKey === 'tgt:' + key;
            state.section = id;
            if (id === 'log') logPage.open();
            const row = by ? require('./pagesettings').firstRow(p, id) : null;
            if (row) d.focusKey = 'tgt:' + row;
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
    const own = () => typeof d.own === 'function' && d.own();

    const logShown = () => state.tab === 'settings' && state.section === 'log';
    const padStop = () => { if (padPage) padPage.stop(); };
    const go = (key) => { padStop(); state.tab = key; if (logShown()) logPage.open(); };

    return {
        helpers: p, log: logPage, tabs, go,
        /* the screen opens: the log is read again */
        open() { if (logShown()) logPage.open(); },
        /* the screen is closed: no question is left open */
        close() { padStop(); if (armed) { clearTimeout(armed); armed = null; } },
        draw(cv) {
            const th = ctx.theme(), list = tabs();
            if (list.indexOf(state.tab) < 0) state.tab = 'settings';
            const tab = state.tab;
            taps = [];
            cv.clear(th.bg);
            // (required here, by its name: loaded when the page is opened first)
            if (tab === 'modes') require('./pagemodes').draw(cv, p);
            else if (tab === 'buttons') require('./pagebuttons').draw(cv, p);
            else if (tab === 'pad') (padPage = padPage || require('./pagepad').createPadPage({ pad: o.pad, d, log, later, state })).draw(cv, p);
            else require('./pagesettings').draw(cv, p);
            // only an app that is switched off says so beside the tabs (owner)
            const on = settings.get('enabled') !== false;
            G.frame(cv, th, list.map((k) => TABS[k]()), list.indexOf(tab), on ? [] : [{ text: tr('OFF', 'ВЫКЛЮЧЕНО'), color: D.C.dim }]);
        },
        tap(x, y) { const q = taps.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h); if (q) q.run(); },
        scroll: (dy) => logShown() && logPage.scroll(dy),
        /* a setting changed: the buttons or the touchpad switched off, their tab goes and comes back by the switch in Settings */
        setting(key) {
            if (key === 'pad' && item('pad')) {
                padStop();
                if (settings.get('pad') === true) return;
                if (state.tab === 'pad') { state.tab = 'settings'; state.section = 'pad'; if (d.focusKey) d.focusKey = 'tgt:pad'; }
                return;
            }
            if (key !== SW || !item('navCarplay') || keysOn()) return;
            if (state.tab === 'buttons') { state.tab = 'settings'; if (d.focusKey) d.focusKey = 'tgt:' + SW; }
            state.section = 'keys';
        },
    };
}

module.exports = { createPages, TABS };
