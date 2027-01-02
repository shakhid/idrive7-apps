'use strict';
/*
 * pages.js - what is on the drawn screen: the tabs "Arrows" (the arrows, the rows between them, the fuel), "Tachometer", "Warnings" (blind spot, lane, doors and belts), "Extra" and "Settings" (the log is a section of it) in the look of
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

/* the tabs and the pages in each; a tab opens the page it was left at. The buttons for its pages are over the picture of the HUD (pagetabs.js) */
const GROUPS = [
    { name: () => tr('Arrows', 'Стрелки'), pages: [['arrows', () => tr('Arrows', 'Стрелки')], ['middle', () => tr('Rows', 'Строки')], ['fuel', () => tr('Fuel', 'Топливо')]] },
    { name: () => tr('Tachometer', 'Тахометр'), pages: [['tacho']] },
    { name: () => tr('Warnings', 'Предупреждения'), pages: [['blind', () => tr('Blind spot', 'Слепая зона')], ['lane', () => tr('Lane', 'Полоса')], ['doors', () => tr('Doors, belts', 'Двери, ремни')]] },
    { name: () => tr('Extra', 'Дополнительно'), pages: [['extra']] },
    { name: () => tr('Settings', 'Настройки'), pages: [['settings']] },
];
const PAGES = [].concat.apply([], GROUPS.map((g) => g.pages.map((q) => q[0])));
const groupOf = (id) => GROUPS.findIndex((g) => g.pages.some((q) => q[0] === id));
/* the numbers whose 0 is "Auto" */
const AUTO = ['scale', 'tacho_max', 'tacho_red', 'tacho_shift_at'];
/* the places, in px: 1 px a press between the ends of app.json's steps, whose tens are the list behind the number */
const isPlace = (s) => s.type === 'number' && / px$/.test(s.label);
const signed = (s, v) => (v < 0 ? '–' + -v : (v > 0 && Math.min.apply(null, s.steps) < -1 ? '+' : '') + v);
/* choices with less room on their page than in a list */
const SHORT = {
    text_level: { above: () => tr('Just above top', 'Чуть выше верхней'), time: () => tr('Top row', 'Верхней строки'), below: () => tr('Just below top', 'Чуть ниже верхней'),
        both: () => tr('Middle of both', 'Середины строк'), bottom: () => tr('Bottom row', 'Нижней строки'), under: () => tr('Just below bottom', 'Чуть ниже нижней') },
    middle_when: { turn: () => tr('While flashing', 'При мигании') },
    extra_when: { turn: () => tr('While flashing', 'При мигании') },
    layout: { two: () => tr('One under other', 'Одна под другой') },
};

/* o: { ctx, menu (menu.js), state { tab, section, tacho (the section of "Tachometer") } (kept from one opening to the next), later() (draw again) } */
function createPages(o) {
    const ctx = o.ctx, settings = ctx.settings, d = ctx.display, menu = o.menu, state = o.state;
    if (PAGES.indexOf(state.tab) < 0) state.tab = PAGES[0];
    if (!state.last) state.last = {};
    let taps = [];

    const item = (key) => (ctx.spec.settings || []).find((s) => s.key === key);
    /* the same English word, another gender in Russian */
    const LIKE = { text_color: { gray: () => tr('Gray', 'Серый') }, extra_color: { gray: () => tr('Gray', 'Серый') }, ghost: { white: () => tr('White', 'Белая') }, tacho_power: { off: () => tr('Off', 'Выключена') }, temps_marks: { words: () => tr('Words', 'Надписи'), none: () => tr('None', 'Нет') } };
    const values = (key) => { const s = item(key); return s.type === 'choice' ? s.options.map((q) => (LIKE[key] && LIKE[key][q[0]] ? [q[0], LIKE[key][q[0]]()] : q)) : s.steps.map((v) => [v, s.labels && s.labels[v] !== undefined ? s.labels[v] : String(v)]); };
    /* the list behind a number: a place's tens and what it is at now */
    const listOf = (key) => {
        const s = item(key), v = settings.get(key);
        if (s.type === 'choice' || !isPlace(s) || s.steps.length < 25) return values(key);
        const list = s.steps.filter((x) => !isAuto(key, x)).concat(isAuto(key, v) || s.steps.indexOf(v) >= 0 ? [] : [v]).sort((a, b) => b - a).map((x) => [x, signed(s, x)]);
        return s.steps.some((x) => isAuto(key, x)) ? [[-1, tr('Auto', 'Авто')]].concat(list) : list;
    };
    const isAuto = (key, v) => (key === 'gap' && v < 0) || (v === 0 && AUTO.indexOf(key) >= 0);
    const appOf = () => { const a = {}; ctx.spec.settings.forEach((s) => { a[s.key] = settings.get(s.key); }); a.lang = tr('en', 'ru'); return a; };
    const own = () => typeof d.own === 'function' && d.own();
    const p = {
        version: ctx.spec.version, menu, state, item, values,
        app: appOf,
        get: (key) => settings.get(key),
        set: (key, v) => { if (settings.get(key) !== v) settings.set(key, v); },
        shown: (key) => settings.shown(item(key)) && !(/^temps_(?!oil|coolant)/.test(key) && !settings.get('temps_oil') && !settings.get('temps_coolant')),
        /* does the controller go to the number itself: "Auto" is only in its list, and a place far away is there sooner */
        listed: (key) => isPlace(item(key)) || AUTO.indexOf(key) >= 0,
        /* a number as the page shows it: { value, unit } */
        number(key) {
            const v = settings.get(key), s = item(key);
            if (isAuto(key, v)) return { value: tr('Auto', 'Авто'), unit: '' };
            if (isPlace(s)) return { value: signed(s, v), unit: 'px' };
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
        /* the next larger or smaller value, a place `px` further (1 without it); from "Auto" on from the size it has now */
        step(key, by, px) {
            const v = settings.get(key), list = item(key).steps.filter((x) => !isAuto(key, x)).sort((a, b) => a - b);
            let now = v;
            if (isAuto(key, v) && /^tacho/.test(key)) { const l = tacho.limits(appOf(), null, null); now = { tacho_max: l.max, tacho_red: l.redline, tacho_shift_at: l.shift }[key]; } else if (isAuto(key, v)) { const q = hud.scene(appOf()).p, len = Math.round(q.size * 0.55) + Math.round(q.size * 0.5); now = key === 'gap' ? 2 * (q.cx - q.margin - len) : q.size * 100 / 40; }
            const n = isPlace(item(key)) ? Math.max(list[0], Math.min(list[list.length - 1], Math.round(now) + by * (px || 1))) : by > 0 ? list.find((x) => x > now) : list.reverse().find((x) => x < now);
            if (n !== undefined) p.set(key, n);
        },
        /* the colours: the ready ones, then one's own */
        choose(key) {
            if (color.READY[key]) {
                const all = values(key), by = p.on(key), v = settings.get(key), mine = color.isOwn(key, v);
                p.sheet(D.choiceSheet(p.label(key), color.READY[key].map((n) => all.find((q) => q[0] === n)).concat([['own', color.label()]]), mine ? null : v, (n) => (n === 'own' ? p.own(key, null, by) : color.choose(p, key, n)), mine ? 'own' : null));
                return;
            }
            p.sheet(D.choiceSheet(p.label(key), listOf(key), settings.get(key), (v) => settings.set(key, v)));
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
        /* the pages of this tab, and one of them opened */
        siblings: () => GROUPS[groupOf(state.tab)].pages,
        page(id) { state.tab = id; o.later(); },
        /* the page of fuel looks */
        look(i) { state.looks = i; o.later(); },
        /* a section of the page "Tachometer" */
        part(i) { state.tacho = i; o.later(); },
        /* a place that only touch reaches */
        tap: (x, y, w, h, run) => taps.push({ x, y, w, h, run }),
    };

    return {
        helpers: p,
        /* for each tab the page it opens */
        get tabs() { return GROUPS.map((g, i) => (g.pages.some((q) => q[0] === state.last[i]) ? state.last[i] : g.pages[0][0])); },
        draw(cv) {
            const th = ctx.theme(), i = groupOf(state.tab);
            state.last[i] = state.tab;
            taps = [];
            cv.clear(th.bg);
            if (state.tab !== 'fuel') state.looks = null;          // the page of looks opens where the chosen one is
            if (state.tab === 'settings') pageSettings.draw(cv, p); else tabsOf[state.tab](cv, p);
            G.frame(cv, th, GROUPS.map((g) => g.name()), i, []);
        },
        /* the – or + with this name (a target's key) held down: run(n), n = 0, 1, 2.. -> did the value change; null for any other target */
        hold(name) {
            const q = /^(.+?)(-?1)$/.exec(name), s = q && item(q[1]);
            if (!s || s.type !== 'number') return null;
            const place = isPlace(s);
            return (n) => {
                if (!place && n % 2) return true;           // a size goes by 5 % each time: half as often
                const was = settings.get(s.key);
                p.step(s.key, Number(q[2]), n < 8 ? 1 : n < 16 ? 2 : 5);
                return settings.get(s.key) !== was;
            };
        },
        tap(x, y) { const q = taps.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h); if (q) q.run(); },
    };
}

module.exports = { createPages, GROUPS, PAGES };
