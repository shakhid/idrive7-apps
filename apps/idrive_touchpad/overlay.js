'use strict';
/*
 * overlay.js - the small picture over the car's screen while a sign is drawn: the knob's round pad with the finger's line, a white
 * dot where the finger is, and below it what is opened. Colours as BMW's own pop-ups have them (the owner's photo and video of
 * 2027-01-02); drawn here, no picture of BMW's. Its own connection to the renderer (kit/renderd.js), there only while the picture shows; without the renderer nothing
 * is shown and signs work all the same. Nothing here may stop the app: every error is logged once.
 */
const W = 400, H = 340, Y = 190, FRAME_MS = 50, KEEP_MS = 1000, SHOW_MS = 1500;
// where it stands (the setting signPlace): left is beside CarPlay's column of apps, right as before 0.6.1
const PLACES = { left: 170, middle: (1920 - W) / 2, right: 1920 - W - 40 };
const CX = W / 2, CY = 138, R = 108, PAD = 235;      // the pad's middle and half its width, in its own units
const LEFT = 24, ROOM = W - 2 * LEFT, SIZE = 27;
const FRAME = '#8f90a3', RING = '#a9a9bf', WORDS = '#f0f0f7', BACK = [[0, [38, 39, 51, 246]], [0.6, [19, 19, 24, 246]], [1, [13, 13, 16, 246]]];
// a line's colour and the glow around it: a solid one, as a see-through one would be darker where two pieces meet
const DRAWN = ['#6fb1e0', '#263849'], WRONG = ['#ffb020', '#463517'];

/** o: { client() -> a RenderClient, recorder(w, h) -> the kit's Recorder, setTimeout, clearTimeout, log(line), closed(), place() (optional) -> left, middle or right } */
function createOverlay(o) {
    let gpu = null, cv = null, pts = [], text = '', good = true, done = false, due = null, keep = null, over = null, failed = false;
    const safe = (fn) => { try { fn(); } catch (e) { if (!failed) { failed = true; o.log('overlay: ' + (e && e.message || e)); } } };
    const at = (p) => [CX + (p[0] - PAD) / PAD * (R - 12), CY - (p[1] - PAD) / PAD * (R - 12), p[2]];
    function draw() {
        const c = good ? DRAWN : WRONG, l = pts.map(at), last = l[l.length - 1];
        const trace = (width, col) => l.forEach((p, i) => { if (i && !p[2]) cv.line(l[i - 1][0], l[i - 1][1], p[0], p[1], width, col); cv.circle(p[0], p[1], width / 2, col); });
        cv.reset().clear([0, 0, 0, 0]);
        cv.gradientRect(0, 0, W, H, BACK);
        cv.strokeRoundRect(1, 1, W - 2, H - 2, 0, 2, FRAME);
        cv.card(CX - R, CY - R, 2 * R, 2 * R, R, [[0, '#1c1d27'], [1, '#0d0f15']]);
        cv.arc(CX, CY, R - 1, R + 1, 0, 360, RING);
        cv.arc(CX, CY, R - 10, R - 8.5, 0, 360, '#3b3b49');
        trace(15, c[1]); trace(7, c[0]);
        if (last && !done) cv.circle(last[0], last[1], 19, c[1]).circle(last[0], last[1], 10, '#ffffff');
        const o1 = { literal: true }, wide = cv.textWidth(text, SIZE, o1);
        cv.text(text, LEFT, 304, wide > ROOM ? SIZE * ROOM / wide : SIZE, good ? WORDS : c[0], o1);
        cv.fillRect(LEFT, 320, ROOM, 2, '#50505f');
        if (done) cv.quad([[LEFT, 317], [W - LEFT, 317], [W - LEFT - 6, 324], [LEFT, 324]], c[0]);
    }
    const frame = () => safe(() => { if (due) { o.clearTimeout(due); due = null; } if (!gpu) return; draw(); gpu.frame(cv); });
    const later = () => { if (!due) due = o.setTimeout(() => { due = null; frame(); }, FRAME_MS); };
    // the renderer hides an app that is silent for 3 s
    const alive = () => { keep = o.setTimeout(() => { frame(); alive(); }, KEEP_MS); };
    function hide() {
        [due, keep, over].forEach((t) => { if (t) o.clearTimeout(t); });
        due = keep = over = null; pts = [];
        const g = gpu; gpu = cv = null;
        if (g) safe(() => { g.show(false); g.close(); if (o.closed) o.closed(); });
    }
    return {
        begin(s) {
            hide(); text = s; good = true; done = false;
            safe(() => {
                cv = o.recorder(W, H); gpu = o.client();
                const g = gpu, x = PLACES[o.place ? o.place() : ''] || PLACES.right;
                g.on('ready', () => { if (gpu === g) { g.place({ x, y: Y, w: W, h: H, scale: 1, ox: 0, oy: 0 }); frame(); } });
                g.place({ x, y: Y, w: W, h: H, scale: 1, ox: 0, oy: 0 }); g.show(true); g.connect();
            });
            alive();
        },
        line(p) { if (gpu) { pts = p; later(); } },
        /** the last word, then the picture goes */
        end(s, ok) { if (!gpu) return; text = s; good = ok; done = true; frame(); if (over) o.clearTimeout(over); over = o.setTimeout(hide, SHOW_MS); },
        hide,
        shown: () => !!gpu,
    };
}

module.exports = { createOverlay };
