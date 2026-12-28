'use strict';
/*
 * pages.js - the drawn screen: the tabs "Modes", "Buttons", "Settings" and "Log" in the look of BMW M (the kit's theme M Tricolour),
 * worked by touch and by the iDrive controller. Every value is a setting of app.json: the same one on every page and in the
 * car's own menu (the MENU screen, which is what opens without the GPU renderer).
 *
 * What it costs: this file and the pages are loaded when the screen is opened first. The connection to the GPU renderer
 * (idrive7-renderd) is there only while the screen is open and 3 s longer (switchRenderer): in the background nothing is drawn, sent
 * or waited for. While it is open a frame is drawn when something on it changed, and once a second (the renderer hides
 * an app that is silent for 3 s). An error here is logged and never reaches the app's other work.
 */
const G = require('./kit/gauges');
const { t } = require('./kit/i18n');
const D = require('./draw');
const { tr } = require('./view');

const W = 1600, H = 520, CLOSE_MS = 3000, READY_MS = 700, SPEED_MS = 200, SOFT_MS = 1500, ARM_MS = 5000, TICK_MS = 1000;
const TABS = { modes: () => tr('Modes', 'Режимы'), buttons: () => tr('Buttons', 'Кнопки'), settings: () => tr('Settings', 'Настройки'), log: () => tr('Log', 'Лог') };

/**
 * o: { ctx, status() (the controller's, logic.js), reset() (every button setting back), logFile, tabs (default all four),
 *      screen ('MAIN'), graphic ('MAIN_GFX') }
 */
function createPages(o) {
    const ctx = o.ctx, ui = ctx.ui, settings = ctx.settings, d = ctx.display, log = ctx.log;
    const SCREEN = o.screen || 'MAIN', GFX = o.graphic || SCREEN + '_GFX', all = o.tabs || ['modes', 'buttons', 'settings', 'log'];
    const safe = (name, fn) => function () { try { return fn.apply(null, arguments); } catch (e) { log.warn('pages ' + name + ': ' + (e && e.stack || e)); return undefined; } };
    let tab = all[0], section = null, visible = false, due = null, painted = 0, closing = null, ticking = null, armed = null, taps = [], dirty = true;
    const logPage = require('./pagelog').createLogPage({ file: o.logFile, name: ctx.spec.id + ' ' + ctx.spec.version });
    const keysOn = () => settings.get('keys') === true;
    const tabs = () => all.filter((k) => k !== 'buttons' || keysOn());

    /* ---------- the settings, as the pages show them ---------- */
    const item = (key) => (ctx.spec.settings || []).find((s) => s.key === key);
    const values = (key) => { const s = item(key); return s.type === 'choice' ? s.options : (s.steps || []).map((v) => [v, String(v)]); };
    const optionOf = (key) => values(key).find((v) => v[0] === settings.get(key)) || [settings.get(key), String(settings.get(key))];
    const NUMERIC = { menuHold: 1, knobHold: 1 };                    // choices that are numbers
    const p = {
        version: ctx.spec.version,
        status: () => o.status(),
        get: (key) => settings.get(key),
        set: (key, v) => settings.set(key, v),
        item, values,
        numeric: (key) => item(key).type === 'number' || !!NUMERIC[key],
        /* a number as text, in the car's language (0.5 / 0,5) */
        number: (key) => String(settings.get(key)).replace('.', tr('.', ',')),
        unit: (key) => (NUMERIC[key] ? tr('ms', 'мс') : key === 'delay' ? tr('s', 'с') : tr('km/h', 'км/ч')),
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
        flip: (key) => settings.set(key, !settings.get(key)),
        step(key, by) {
            const v = values(key), i = v.findIndex((q) => q[0] === settings.get(key));
            const n = v[Math.max(0, Math.min(v.length - 1, i + by))];
            if (n && n[0] !== settings.get(key)) settings.set(key, n[0]);
        },
        choose(key) { p.sheet(D.choiceSheet(p.label(key), values(key), settings.get(key), (v) => settings.set(key, v))); },
        sheet(sh) { if (!d.openSheet(sh)) log.warn('pages: no list here (the renderer is away)'); },
        section: () => section,
        /* key: the field pressed; opened with the controller, it goes on to the section's first row */
        open(id, key) {
            const by = d.focusKey === 'tgt:' + key;
            section = id;
            paint();
            const row = by ? require('./pagesettings').firstRow(p, id) : null;
            if (row) { d.focusKey = 'tgt:' + row; paint(); }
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
        paint: () => paint(),
    };
    const own = () => typeof d.own === 'function' && d.own();
    const gpuOn = () => typeof d.active === 'function' && d.active(SCREEN);

    /* ---------- drawing ---------- */
    function page(cv) {
        const th = ctx.theme(), list = tabs();
        if (list.indexOf(tab) < 0) tab = 'settings';
        taps = [];
        cv.clear(th.bg);
        // (required here, by its name: loaded when the page is opened first)
        if (tab === 'log') logPage.draw(cv, p);
        else if (tab === 'modes') require('./pagemodes').draw(cv, p);
        else if (tab === 'buttons') require('./pagebuttons').draw(cv, p);
        else require('./pagesettings').draw(cv, p);
        const on = settings.get('enabled') !== false;
        G.frame(cv, th, list.map((k) => TABS[k]()), list.indexOf(tab), [{ text: on ? tr('ON', 'ВКЛЮЧЕНО') : tr('OFF', 'ВЫКЛЮЧЕНО'), color: on ? D.C.ok : D.C.dim }]);
    }
    const paint = safe('draw', () => {
        if (due) { clearTimeout(due); due = null; }
        if (!visible) return;
        dirty = false; painted = Date.now();
        const cv = ctx.canvas(W, H);
        page(cv);
        Promise.resolve(ui.image(GFX, cv)).catch((e) => log.warn('pages image: ' + (e && e.message || e)));
    });
    /* draw soon: several changes make one frame. Without the renderer a frame is a picture made here, so they come seldom */
    function later(ms) {
        dirty = true;
        if (!visible || due) return;
        const wait = gpuOn() ? ms || 0 : Math.max(0, SOFT_MS - (Date.now() - painted));
        due = setTimeout(paint, wait);
    }

    /* ---------- the renderer: there while the screen is open ---------- */
    const switchRenderer = safe('renderer', (on) => {
        process.env.MGU_RENDERER = on ? 'auto' : 'software';
        d._mode();
    });
    const tick = () => {
        // the renderer wants a sign of life each second; a frame drawn before it was ready, or while a message of the car covered
        // the screen, is put right by it too
        if (visible && gpuOn() && !d.sheet && Date.now() - painted >= TICK_MS - 50) paint();
        else if (visible && dirty) later();
    };
    const api = {
        show: safe('show', () => {
            if (closing) { clearTimeout(closing); closing = null; }
            if (visible) return;
            visible = true;
            if (tab === 'log') logPage.open();
            if (!d.gpu) switchRenderer(true);
            // the first frame when the renderer answered (onLayout), or without it a little later
            if (gpuOn()) paint(); else if (!due) due = setTimeout(paint, READY_MS);
            if (!ticking) ticking = setInterval(tick, TICK_MS);
        }),
        hide: safe('hide', () => {
            visible = false;
            if (due) { clearTimeout(due); due = null; }
            if (ticking) { clearInterval(ticking); ticking = null; }
            if (armed) { clearTimeout(armed); armed = null; }
            if (closing) clearTimeout(closing);
            closing = setTimeout(() => {
                closing = null;
                if (visible) return;
                switchRenderer(false);
                if (d.keepTimer) { clearInterval(d.keepTimer); d.keepTimer = null; }       // the kit's, made again with the next frame
                if (typeof global.gc === 'function') safe('gc', global.gc)();
            }, CLOSE_MS);
            if (closing.unref) closing.unref();
        }),
        /* the car's speed or mode changed */
        status: safe('status', () => { if (visible && tab === 'modes') later(SPEED_MS); }),
        go: safe('tab', (key) => {
            tab = key;
            if (tab === 'log') logPage.open();
            paint();
        }),
        tab: () => tab, visible: () => visible, helpers: p, page, log: logPage,
    };

    /* ---------- the kit's events ---------- */
    ctx.onTab((i) => { const k = tabs()[i]; if (k) api.go(k); });
    ctx.onScroll(safe('scroll', (dy) => { const moved = tab === 'log' && logPage.scroll(dy); if (moved) later(); return moved; }));
    ctx.onTap(safe('tap', (x, y) => { const q = taps.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h); if (q) q.run(); }));
    ctx.onLayout(() => { if (visible) { if (gpuOn()) paint(); else later(); } });
    settings.onChange(safe('setting', (key) => {
        if (key === 'keys' && !keysOn()) {
            if (tab === 'buttons') { tab = 'settings'; if (d.focusKey) d.focusKey = 'tgt:keys'; }
            section = 'keys';
        }
        later();
    }));
    // the kit moves the controller's place and draws the ring; the field under it is drawn filled
    if (typeof d._focus === 'function') {
        const focus = d._focus;
        d._focus = function (q) { focus.call(d, q); if (visible && !d.sheet) later(); };
    }
    if (typeof ctx.hideButton === 'function') { ctx.hideButton('BTN_MENU'); ctx.hideButton('BTN_PAGE'); }
    ui.onClick('BTN_PAGE', () => { const l = tabs(); api.go(l[(l.indexOf(tab) + 1) % l.length]); });
    return api;
}

module.exports = { createPages, TABS, CLOSE_MS };
