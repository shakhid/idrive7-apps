'use strict';
/*
 * nav_to_carplay - "NAV to CarPlay": the controller's NAV and MAP keys open CarPlay (the phone's map: Waze, Google
 * Maps, Apple Maps) instead of BMW's navigation, with or without a route. A long press still opens BMW's navigation.
 *
 * Works in the background, started with the car (app.json autostart). It reads the keys (FrontCCU) and CarPlay's
 * screen owner (onScreenChange), and asks CarPlay for the screen (CarPlayManager.requestProjectedScreen, url "" or the app link of the "open" setting), the
 * one request it sends, once per press. What it decides is in logic.js; found with NAV Probe (docs/MAINTAINING.md).
 */
const mgu = require('./kit/mgu');
const { createController } = require('./logic');
const { statusLines } = require('./view');

const CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';

function background(bg) {
    const { settings, signals, log } = bg;
    let cp = null, listener = null;
    const ctrl = createController({
        get: (k) => settings.get(k),
        now: () => Date.now(), setTimeout, clearTimeout,
        request: (url) => {
            if (!cp || !cp.proxy || typeof signals.call !== 'function') return Promise.reject(new Error('no CarPlay connection'));
            return signals.call(cp.proxy, 'requestProjectedScreen', { url: typeof url === 'string' ? url : '' }, 4000);
        },
        log: (l) => log.info(l),
        changed: () => { if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } } },
    });
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    log.info('nav to carplay ' + bg.spec.version + ' started');
    // one at a time: the binding takes its set-ups in turn (signals.js)
    Promise.resolve()
        .then(() => signals.watch(CP, 'CarPlayManagerInst1', {}, log))
        .then((s) => {
            cp = s;
            if (s && s.error) { log.warn('CarPlay: ' + s.error); return null; }
            return s && s.proxy && typeof signals.on === 'function' ? signals.on(s.proxy, 'onScreenChange', safe('screen', ctrl.onScreen), log) : null;
        })
        .then(() => signals.watch(CCU, '1', { statusPushButtonsState: safe('keys', ctrl.onButtons) }, log))
        .then((s) => { if (s && s.error) log.warn('keys: ' + s.error); })
        .catch((e) => log.warn('start: ' + (e && e.message || e)));
    return { ctrl, setListener: (fn) => { listener = fn; } };
}

mgu.run({
    background,
    async start(ctx) {
        const ui = ctx.ui, bgx = ctx.background;
        const show = () => {
            if (!bgx) return Promise.resolve();
            const lines = statusLines(bgx.ctrl.status());
            return Promise.all([ui.text('STATUS', lines[0]), ui.text('LAST', lines[1])]);
        };
        show();
        if (bgx) bgx.setListener(show);
        ctx.settings.onChange(() => show());
    },
});
