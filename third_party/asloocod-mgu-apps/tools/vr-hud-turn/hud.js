'use strict';
/*
 * hud.js - the arrows' layer on the HUD through cluster-render (robertnisipeanu/idrive-apps,
 * native/cluster-render/PROTOCOL.md): one effect layer over the whole `hud` target, class overlay, drawn by
 * arrow.js's shader; u_left / u_right light a side. The layer is made hidden and shown only while an indicator is
 * on (setActive): the HUD slot shares its scene with cluster-render's `panel` target, and on the car the slot came
 * within 37 ms (2026-11-07), so holding it buys nothing. cluster-render keeps it 3 s after (hud_linger_ms).
 * What stands between the arrows (middle.js) is an image layer of its own beside it, shown and hidden by itself
 * (setMiddle): shown all the time it keeps the HUD slot all the time.
 * The extra items (extradraw.js) are one more image layer, as large as they need and made only once something is chosen
 * (setExtra), under the arrows and the middle.
 * The black round the arrows and the marks (no map of another app there) is in the arrows' layer, that round the rows in their
 * picture, which lies over the arrows' layer and leaves the arrows' own room free.
 * Only changes are sent. The client reconnects by itself and makes the layer again with its last settings.
 */

const NOT_REACHABLE_MS = 5000;

/* the canvas; image: the middle's picture, px */
const W = 800, H = 480;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* where the w x h picture centred on (cx, y) goes, kept on the canvas: { x, y, dx, dy } (dx, dy: how far its middle then
 * has to be drawn from its own) */
function middlePlace(cx, y, w, h) {
    const px = clamp(Math.round(cx - w / 2), 0, W - w), py = clamp(Math.round(y - h / 2), 0, H - h);
    return { x: px, y: py, dx: cx - w / 2 - px, dy: y - h / 2 - py };
}

/* opts.image: { w, h } of the middle's picture (none: no such layer); opts.setTimeout / clearTimeout: to say once that cluster-render was not reachable NOT_REACHABLE_MS after the start */
function createHud(client, fragmentShader, log, opts) {
    let ref = 0;
    let ready = false;
    let check = null;
    let visible = 0;
    const sent = { u_left: null, u_right: null, u_y: null, u_margin: null, u_cx: null, u_size: null, u_r: null, u_g: null, u_b: null, u_ghost: null, u_gr: null, u_gg: null, u_gb: null,
        u_ml: null, u_mr: null, u_mxl: null, u_mxr: null, u_my: null, u_mw: null, u_mh: null, u_mt: null, u_mk: null, u_cl: null, u_cr: null, u_cm: null };
    let refusedExtra = false;
    let geom = null, rgb = null, ghostRgb = null, marks = null;
    let mid = 0, midVisible = 0, midKey = null, midAt = '';
    let extra = null;       // { ref, w, h, key, at, visible }

    function sendValue(name, v) {
        if (!ref || sent[name] === v) return;
        sent[name] = v;
        client.uniform(ref, name, [v]);
    }
    const send = (name, on) => sendValue(name, on ? 1 : 0);
    function sendGeometry() {
        if (geom) {
            sendValue('u_y', geom.y);
            sendValue('u_margin', geom.margin);
            sendValue('u_cx', geom.cx);
            sendValue('u_size', geom.size);
        }
        if (rgb) {
            sendValue('u_r', rgb[0]);
            sendValue('u_g', rgb[1]);
            sendValue('u_b', rgb[2]);
        }
        if (ghostRgb) {
            sendValue('u_gr', ghostRgb[0]);
            sendValue('u_gg', ghostRgb[1]);
            sendValue('u_gb', ghostRgb[2]);
        }
        if (marks) Object.keys(marks).forEach((k) => sendValue(k, marks[k]));
    }

    return {
        start() {
            ref = client.effect({ target: 'hud', klass: 'overlay', fs: fragmentShader, visible: 0 });
            if (!ref) {
                log('hud: cluster-render client refused the layer');
                return false;
            }
            send('u_left', false);
            send('u_right', false);
            send('u_ghost', false);
            sendGeometry();
            if (opts && opts.image && client.image) {
                mid = client.image({ target: 'hud', klass: 'overlay', z: 1, visible: 0, x: 0, y: 0, w: opts.image.w, h: opts.image.h, iw: opts.image.w, ih: opts.image.h, fps: 5 });
                if (!mid) log('hud: cluster-render client refused the picture between the arrows');
            }
            client.on('ready', () => {
                ready = true;
                if (check !== null && opts.clearTimeout) opts.clearTimeout(check);
                check = null;
                log('hud: connected to cluster-render');
            });
            client.on('disconnected', () => { ready = false; log('hud: cluster-render disconnected, reconnecting'); });
            client.on('target', (name, state, holder, reason, guideDisabled, disabled) => {
                if (name !== 'hud') return;
                log('hud: target ' + state + (holder ? ' holder=' + holder : '') + (reason ? ' (' + reason + ')' : '') +
                    (disabled ? ' disabled by the mapping guard' : ''));
            });
            client.on('layer', (r, state, reason) => log('hud: layer ' + state + (reason ? ' (' + reason + ')' : '')));
            client.on('refused', (op, r, reason) => log('hud: refused ' + op + ': ' + reason));
            client.connect();
            if (opts && opts.setTimeout && !ready) {
                check = opts.setTimeout(() => {
                    check = null;
                    if (!ready) log('hud: cluster-render not reachable after ' + NOT_REACHABLE_MS / 1000 + ' s (installed? its socket up?)');
                }, NOT_REACHABLE_MS);
            }
            return true;
        },
        /* the layer shown (the HUD slot asked for) or hidden */
        setActive(active) {
            const v = active ? 1 : 0;
            if (!ref || visible === v) return;
            visible = v;
            client.set(ref, { visible: v });
        },
        /* where the arrows are: { y, margin, cx, size }, px of the 800 x 480 canvas; kept until the layer is there */
        setGeometry(g) {
            geom = { y: g.y, margin: g.margin, cx: g.cx, size: g.size };
            sendGeometry();
        },
        /* the arrows' colour, [r, g, b] 0-1 (the brightness in it); kept until the layer is there */
        setColor(c) {
            rgb = [c[0], c[1], c[2]];
            sendGeometry();
        },
        /* the colour of the arrows that are not lit, [r, g, b] 0-1, or null: none shown */
        setGhostColor(c) {
            ghostRgb = c ? [c[0], c[1], c[2]] : null;
            sendGeometry();
        },
        /* the blind spot marks: place (config.js marksPlace), left / right 0 none, 1 amber, 2 red, 3 dark (flashing), brightness 0-1, clear: no map round them */
        setMarks(place, left, right, brightness, clear) {
            marks = { u_mxl: place.xl, u_mxr: place.xr, u_my: place.y, u_mw: place.w, u_mh: place.h, u_mt: place.shape, u_mk: brightness, u_ml: left, u_mr: right, u_cm: clear ? 1 : 0 };
            sendGeometry();
        },
        /* the picture between the arrows: at (middlePlace), key (what is on it: drawn again only when it changes), draw() ->
         * its RGBA; null: hidden */
        setMiddle(m) {
            if (!mid) return;
            if (m) {
                const at = m.at.x + ',' + m.at.y;
                if (m.key !== midKey) {
                    midKey = m.key;
                    client.pixels(mid, null, m.draw());
                }
                if (at !== midAt) {
                    midAt = at;
                    client.set(mid, { x: m.at.x, y: m.at.y });
                }
            }
            const v = m ? 1 : 0;
            if (midVisible === v) return;
            midVisible = v;
            client.set(mid, { visible: v });
        },
        /* the extra items: cx, cy (their middle), w, h (a picture that holds them), key, draw(w, h, at) -> RGBA; null: hidden; off: the
         * layer is not needed any more */
        setExtra(m, off) {
            if (!m) {
                if (extra && off && client.drop) { client.drop(extra.ref); extra = null; } else if (extra && extra.visible) { extra.visible = 0; client.set(extra.ref, { visible: 0 }); }
                return;
            }
            if (!ref || !client.image) return;
            // a picture of another size is another layer: made again when it is too small, or more than twice as large as needed
            if (extra && client.drop && (m.w > extra.w || m.h > extra.h || extra.w * extra.h > 2.5 * m.w * m.h)) { client.drop(extra.ref); extra = null; }
            if (!extra) {
                // some room to grow (a value one digit longer)
                const w = Math.min(W, Math.ceil((m.w + 24) / 16) * 16), h = Math.min(H, Math.ceil(m.h / 8) * 8);
                const made = client.image({ target: 'hud', klass: 'overlay', z: -1, visible: 0, x: 0, y: 0, w, h, iw: w, ih: h, fps: 5 });
                if (!made) { if (!refusedExtra) { refusedExtra = true; log('hud: cluster-render client refused the picture of the extra items'); } return; }
                extra = { ref: made, w, h, key: null, at: '0,0', visible: 0 };
            }
            const place = middlePlace(m.cx, m.cy, extra.w, extra.h), at = place.x + ',' + place.y, key = m.key + ' ' + place.dx + ' ' + place.dy, set = {};
            if (key !== extra.key) { extra.key = key; client.pixels(extra.ref, null, m.draw(extra.w, extra.h, place)); }
            if (at !== extra.at) { extra.at = at; set.x = place.x; set.y = place.y; }
            if (!extra.visible) { extra.visible = 1; set.visible = 1; }
            if (Object.keys(set).length) client.set(extra.ref, set);
        },
        show(s) {
            send('u_left', s.left);
            send('u_right', s.right);
            send('u_ghost', s.ghost && ghostRgb !== null);
            send('u_cl', s.clearLeft);
            send('u_cr', s.clearRight);
        },
    };
}

module.exports = { createHud, middlePlace };
