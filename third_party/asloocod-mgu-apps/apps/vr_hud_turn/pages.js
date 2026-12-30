'use strict';
/*
 * pages.js - what is on the drawn screen: the tabs "Arrows", "Between the arrows", "Fuel", "Blind spot", "Tachometer", "Extra" and "Settings" (the log is a section of it) in the look of
 * BMW M. Every value is a setting of app.json: the same one on every page and in the car's own menu (the MENU screen).
 * screen.js loads this when the screen opens and throws it away when it is closed: nothing here may outlive that.
 */
const G = require('./kit/gauges');
const { t } = require('./kit/i18n');
const D = require('./draw');
const hud = require('./hudview');
const tabsOf = require('./pagetabs');
const color = require('./pagecolor');
const pageSettings = require('./pagesettings');
const tacho = require('./tacho');
const { tr } = require('./request');

const TABS = [['arrows', () => tr('Arrows', 'Стрелки')], ['middle', () => tr('Between the arrows', 'Между стрелками')], ['fuel', () => tr('Fuel', 'Топливо')],
    ['blind', () => tr('Blind spot', 'Слепая зона')], ['tacho', () => tr('Tachometer', 'Тахометр')], ['extra', () => tr('Extra', 'Дополнительно')], ['settings', () => tr('Settings', 'Настройки')]];
/* the numbers whose 0 is "Auto" */
const AUTO = ['scale', 'tacho_max', 'tacho_red', 'tacho_shift_at'];
/* choices with less room on their page than in a list */
const SHORT = {
    text_level: { above: () => tr('Just above top', 'Чуть выше верхней'), time: () => tr('Top row', 'Верхней строки'), below: () => tr('Just below top', 'Чуть ниже верхней'),
        both: () => tr('Middle of both', 'Середины строк'), bottom: () => tr('Bottom row', 'Нижней строки'), under: () => tr('Just below bottom', 'Чуть ниже нижней') },
    middle_when: { turn: () => tr('While flashing', 'При мигании') },
    extra_when: { turn: () => tr('While flashing', 'При мигании') },
    tyres_show: { low: () => tr('When low', 'Когда спускает') },
    layout: { two: () => tr('One under other', 'Одна под другой') },
};

/* o: { ctx, menu (menu.js), state { tab, section, tacho (the section of "Tachometer") } (kept from one opening to the next), later() (draw again) } */
function createPages(o) {
    const ctx = o.ctx, settings = ctx.settings, d = ctx.display, menu = o.menu, state = o.state;
    if (!TABS.some((k) => k[0] === state.tab)) state.tab = TABS[0][0];
    let taps = [];

    const item = (key) => (ctx.spec.settings || []).find((s) => s.key === key);
    /* the same English word, another gender in Russian */
    const LIKE = { text_color: { gray: () => tr('Gray', 'Серый') }, extra_color: { gray: () => tr('Gray', 'Серый') }, ghost: { white: () => tr('White', 'Белая') }, temps_marks: { words: () => tr('Words', 'Надписи'), none: () => tr('None', 'Нет') } };
    const values = (key) => { const s = item(key); return s.type === 'choice' ? s.options.map((q) => (LIKE[key] && LIKE[key][q[0]] ? [q[0], LIKE[key][q[0]]()] : q)) : s.steps.map((v) => [v, s.labels && s.labels[v] !== undefined ? s.labels[v] : String(v)]); };
    const isAuto = (key, v) => (key === 'gap' && v < 0) || (v === 0 && AUTO.indexOf(key) >= 0);
    const appOf = () => { const a = {}; ctx.spec.settings.forEach((s) => { a[s.key] = settings.get(s.key); }); a.lang = tr('en', 'ru'); return a; };
    const own = () => typeof d.own === 'function' && d.own();
    const p = {
        version: ctx.spec.version, menu, state, item, values,
        app: appOf,
        get: (key) => settings.get(key),
        set: (key, v) => { if (settings.get(key) !== v) settings.set(key, v); },
        shown: (key) => settings.shown(item(key)) && !(/^temps_(?!oil|coolant)/.test(key) && !settings.get('temps_oil') && !settings.get('temps_coolant')),
        auto: (key) => key === 'gap' || AUTO.indexOf(key) >= 0,
        /* a number as the page shows it: { value, unit } */
        number(key) {
            const v = settings.get(key), s = item(key);
            if (isAuto(key, v)) return { value: tr('Auto', 'Авто'), unit: '' };
            return { value: (s.labels && s.labels[v] !== undefined ? s.labels[v] : String(v)).replace('−', '–'), unit: / %$/.test(s.label) ? '%' : / px$/.test(s.label) ? 'px' : / l$/.test(s.label) ? tr('l', 'л') : '' };
        },
        label: (key) => t(item(key).label).replace(/, [^, ]*$/, ''),
        name(key) {
            if (color.READY[key] && color.isOwn(key, settings.get(key))) return color.label();
            const v = settings.get(key), q = values(key).find((x) => x[0] === v);
            return t(q ? q[1] : String(v));
        },
        short: (key) => { const f = SHORT[key] && SHORT[key][settings.get(key)]; return f ? f() : p.name(key); },
        /* is the controller on this field? (the kit moves it, display.js) */
        on: (key) => own() && !d.sheet && d.focusKey === 'tgt:' + key,
        flip: (key) => settings.set(key, !settings.get(key)),
        /* the next larger or smaller value; from "Auto" on from the size it has now */
        step(key, by) {
            const v = settings.get(key), list = item(key).steps.filter((x) => !isAuto(key, x)).sort((a, b) => a - b);
            let now = v;
            if (isAuto(key, v) && /^tacho/.test(key)) { const l = tacho.limits(appOf(), null, null); now = { tacho_max: l.max, tacho_red: l.redline, tacho_shift_at: l.shift }[key]; } else if (isAuto(key, v)) { const q = hud.scene(appOf()).p, len = Math.round(q.size * 0.55) + Math.round(q.size * 0.5); now = key === 'gap' ? 2 * (q.cx - q.margin - len) : q.size * 100 / 40; }
            const n = by > 0 ? list.find((x) => x > now) : list.reverse().find((x) => x < now);
            if (n !== undefined) p.set(key, n);
        },
        /* the colours: the ready ones, then one's own */
        choose(key) {
            if (color.READY[key]) {
                const all = values(key), by = p.on(key), v = settings.get(key), mine = color.isOwn(key, v);
                p.sheet(D.choiceSheet(p.label(key), color.READY[key].map((n) => all.find((q) => q[0] === n)).concat([['own', color.label()]]), mine ? null : v, (n) => (n === 'own' ? p.own(key, null, by) : color.choose(p, key, n)), mine ? 'own' : null));
                return;
            }
            p.sheet(D.choiceSheet(p.label(key), values(key), settings.get(key), (v) => settings.set(key, v)));
        },
        own(key, k, by) { p.sheet(color.sheet(p, key, { by: by || (k && p.on(k)), touchX: () => (d.downAt ? d.downAt.x : 0) }, (v) => color.choose(p, key, v))); },
        sheet(sh) { if (!d.openSheet(sh)) ctx.log.warn('pages: no list here (the renderer is away)'); },
        /* a section of the "Settings" page; opened with the controller, it goes on to the section's first row */
        open(id, key) {
            const by = d.focusKey === 'tgt:' + key;
            state.section = id;
            if (id === 'log') menu.look();
            if (by) { const row = pageSettings.firstRow(p, id); if (row) d.focusKey = 'tgt:' + row; }
            o.later();
        },
        /* a section of the page "Tachometer" */
        part(i) { state.tacho = i; o.later(); },
        /* a place that only touch reaches */
        tap: (x, y, w, h, run) => taps.push({ x, y, w, h, run }),
    };

    return {
        helpers: p, tabs: TABS.map((k) => k[0]),
        draw(cv) {
            const th = ctx.theme(), i = TABS.findIndex((k) => k[0] === state.tab);
            taps = [];
            cv.clear(th.bg);
            if (state.tab === 'settings') pageSettings.draw(cv, p); else tabsOf[state.tab](cv, p);
            G.frame(cv, th, TABS.map((k) => k[1]()), i, []);
        },
        tap(x, y) { const q = taps.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h); if (q) q.run(); },
    };
}

module.exports = { createPages, TABS };
