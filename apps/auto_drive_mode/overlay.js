'use strict';
/*
 * overlay.js - the small picture over the car's screen while a sign is drawn: the knob's round pad with the finger's line, and what
 * is opened. Its own connection to the renderer (kit/renderd.js), there only while the picture shows; without the renderer nothing
 * is shown and signs work all the same. Nothing here may stop the app: every error is logged once.
 */
const W = 400, H = 340, Y = 190, FRAME_MS = 50, KEEP_MS = 1000, SHOW_MS = 1500;
// where it stands (the setting signPlace): left is beside CarPlay's column of apps, right as before 0.6.1
const PLACES = { left: 170, middle: (1920 - W) / 2, right: 1920 - W - 40 };
const CX = W / 2, CY = 145, R = 108, PAD = 235;      // the pad's middle and half its width, in its own units

/** o: { client() -> a RenderClient, recorder(w, h) -> the kit's Recorder, setTimeout, clearTimeout, log(line), closed(), place() (optional) -> left, middle or right } */
function createOverlay(o) {
    let gpu = null, cv = null, pts = [], text = '', good = true, due = null, keep = null, over = null, failed = false;
    const safe = (fn) => { try { fn(); } catch (e) { if (!failed) { failed = true; o.log('overlay: ' + (e && e.message || e)); } } };
    const at = (p) => [CX + (p[0] - PAD) / PAD * (R - 12), CY - (p[1] - PAD) / PAD * (R - 12), p[2]];
    function draw() {
        cv.reset().clear([0, 0, 0, 0]);
        cv.roundRect(0, 0, W, H, 26, [8, 10, 14, 236]);
        cv.strokeRoundRect(1, 1, W - 2, H - 2, 26, 1.5, [255, 255, 255, 64]);
        cv.circle(CX, CY, R, '#14171d');
        cv.arc(CX, CY, R, R + 4, 0, 360, '#ff7350');
        const l = pts.map(at);
        l.forEach((p, i) => { if (i && !p[2]) cv.line(l[i - 1][0], l[i - 1][1], p[0], p[1], 7, '#81c4ff'); cv.circle(p[0], p[1], 3.5, '#81c4ff'); });
        cv.text(text, CX, 306, text.length > 24 ? 22 : 27, good ? '#f4f7fb' : '#ffb020', { font: 'bold', align: 'center', literal: true });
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
            hide(); text = s; good = true;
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
        end(s, ok) { if (!gpu) return; text = s; good = ok; frame(); if (over) o.clearTimeout(over); over = o.setTimeout(hide, SHOW_MS); },
        hide,
        shown: () => !!gpu,
    };
}

module.exports = { createOverlay };
