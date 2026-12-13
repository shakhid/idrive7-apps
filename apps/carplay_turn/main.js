'use strict';
/*
 * carplay_turn - "CarPlay Turn Widget" (Навигатор CarPlay): the next turn of the route the phone guides (CarPlay or
 * Android Auto: Apple Maps, Google Maps) or BMW's own navigation, on a home-screen widget and on the app's page:
 * the arrow, the distance, the street, the turn after it and the lanes.
 *
 * Where the turns come from: BMW's guidance service, which CarPlay hands its turns to (GuidanceEventList, asked once
 * a second while a route runs) - read only, nothing is written to the car. The reading and decoding are Redline's
 * (navlog.js, nav.js, hud-nav.js: cauliflowermossgrape/idrive7-apps, MIT), copied as they are; Redline's log file is
 * never written here (onGlass is always false). Waze sends CarPlay no turns: then the widget says so.
 *
 * The widget is the kit's start widget (app.json startWidget, as Live Data's): the big one a picture, the small one
 * text lines. The event list is asked only while the widget or the page is on screen.
 */
const mgu = require('./kit/mgu');
const { ScaledCanvas } = require('./kit/canvas');
const { t } = require('./kit/i18n');
const { setImage } = require('./kit/record');
const V = require('./turnview');

const PAGE_W = 1600, PAGE_H = 520, PAGE_IMAGE = 0x43505457;   // the page's picture: a pixel image id ('CPTW')

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const opts = () => ({ lanes: settings.get('lanes') !== false, then: settings.get('then') !== false });
        // the page is on screen while its loop runs (2 a second): seen within the last 2 s
        let pageAt = -Infinity;
        const pageShown = () => Date.now() - pageAt < 2000;
        const widgetShown = () => !!(ctx.widget && ctx.widget.active());

        // the turns: Redline's probe (passive subscriptions; the event list only while something shows) and tracker
        let nav = null;
        try {
            const Nav = require('./nav');
            let tracker = null;
            const quiet = { error() {}, warn() {}, info() {}, debug() {} };
            const probe = require('./navlog').start(ctx, quiet, (s, f, v, at) => { if (tracker) tracker.tap(s, f, v, at); },
                { wanted: () => pageShown() || widgetShown(), routing: () => !!tracker && tracker.routing(), onGlass: () => false });
            tracker = Nav.start(ctx, quiet, probe);
            nav = tracker;
        } catch (e) { log.warn('nav: not started: ' + e); }
        const state = () => {
            if (!nav) return { m: null, routing: false };
            const v = nav.view('route');
            return { m: v.show, routing: nav.routing() };
        };

        /* ---------- the page ---------- */
        // drawn as a picture (the arrows need a software canvas), handed over as a pixel image in a kit recording:
        // so the page shows with the GPU renderer (renderd) as without it (a plain canvas stays under its surface)
        let pageKey = '';
        const PIC_H = PAGE_H - 90, page = new ScaledCanvas(PAGE_W / 2, PIC_H / 2, 2);
        ctx.loop('MAIN', 2, async () => {
            if (!pageShown()) pageKey = '';      // opened again: drawn again
            pageAt = Date.now();
            const st = state(), key = V.keyOf(st, opts());
            if (key !== pageKey) {
                pageKey = key;
                page.clear([0, 0, 0, 0]);
                V.draw(page, { x: 60, y: 20, w: PAGE_W / 2 - 120, h: PIC_H / 2 - 40 }, st, opts(), t);
                setImage(PAGE_IMAGE, page.canvas.w, page.canvas.h, page.canvas.d);
            }
            const rec = ctx.canvas(PAGE_W, PAGE_H).clear([0, 0, 0, 255]);
            rec.image(PAGE_IMAGE, 0, 10, PAGE_W, PIC_H);
            rec.text(t('To see the turns on the home screen: home screen, edit widgets, CarPlay Turn Widget'), PAGE_W / 2, PAGE_H - 40, 30, '#9aa0a8', { align: 'center' });
            await ui.image('MAIN_GFX', rec);
        });

        /* ---------- the home-screen widget ---------- */
        const wtext = {}, wkey = {};
        const sw = ctx.spec.startWidget || {}, [W, H] = sw.size || [384, 256], safe = sw.safe || [0.09, 0.1];
        const box = { x: Math.round(W * (safe[0] + 0.05)), y: Math.round(H * (safe[1] + 0.08)), w: 0, h: 0 };
        box.w = W - 2 * box.x; box.h = H - box.y - Math.round(H * (safe[1] + 0.03));
        const wcan = new ScaledCanvas(W, H, sw.scale || 2);
        function cells(inst, st) {
            const on = !inst.big, L = on ? V.textLines(st, opts(), t) : ['', '', '', '', ''];
            const c = { Title: [L[0], 'Text'], TextRecordings: [L[1], 'Text'], TextCam: [L[2], 'Text'], TimeElapsed: [L[3], 'Text'],
                TimeRemaining: [L[4], 'Text'], ProgressbarVisible: [false, 'Bool'] };
            const prev = wtext[inst.spawnId] || (wtext[inst.spawnId] = {});
            Object.keys(c).forEach((k) => {
                const v = JSON.stringify(c[k][0]);
                if (prev[k] === v) return;
                prev[k] = v;
                ctx.widget.set(inst.spawnId, k, c[k][0], c[k][1]);
            });
        }
        function renderWidget(inst) {
            const st = state();
            cells(inst, st);
            if (!inst.big) return null;
            const key = V.keyOf(st, opts());
            // the same picture: not drawn or sent again (the kit re-sends the last one itself when needed)
            if (wkey[inst.spawnId] === key && inst.visible) return null;
            wkey[inst.spawnId] = key;
            wcan.clear([0, 0, 0, 0]);
            V.draw(wcan, box, st, opts(), t);
            return wcan.canvas;
        }
        if (ctx.widget) {
            ctx.widget.loop(() => settings.get('widgetFps') || 2, renderWidget);
            ctx.widget.onChange((why) => { if (why === 'resized' || why === 'placed') { Object.keys(wtext).forEach((k) => delete wtext[k]); Object.keys(wkey).forEach((k) => delete wkey[k]); } });
        }
        settings.onChange(() => { pageKey = ''; Object.keys(wkey).forEach((k) => delete wkey[k]); });
        log.info('carplay turn ' + ctx.spec.version + ' started');
    },
});
