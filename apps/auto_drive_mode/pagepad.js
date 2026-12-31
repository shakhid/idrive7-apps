'use strict';
/*
 * pagepad.js - the tab "Touchpad": the touchpad on top of the iDrive knob (pad.js), as in the test app iDrive Touchpad: its pages "Scrolling", "Maps" and
 * "Signs" (the same files), chosen by three buttons over the drawn knobs, the switch of all of it at the top and beside it, at the title, the one of the page
 * that is open. Off, the page has only its switch; the settings stay.
 */
const D = require('./draw');
const P = require('./pageparts');
const { tr } = require('./view');

const C = D.C;
// [id, name, the setting that switches it, what is said while it is off]
const SECTIONS = [
    ['scroll', () => tr('Scrolling', 'Листание'), 'padScroll', () => tr('Scrolling is off', 'Листание выключено')],
    ['maps', () => tr('Maps', 'Карты'), 'padMaps', () => tr('Maps are off', 'Карты выключены')],
    ['signs', () => tr('Signs', 'Знаки'), 'signs', () => tr('Signs are off', 'Знаки выключены')],
];

/* o: { pad (pad.js), d (the kit's display), log, later(), state } */
function createPadPage(o) {
    let signs = null;
    const section = () => (SECTIONS.some((s) => s[0] === o.state.pad) ? o.state.pad : 'scroll');
    const stop = () => { if (signs) signs.stop(); };
    const choose = (id) => { stop(); o.state.pad = id; o.later(); };
    function buttons(cv, p) {
        SECTIONS.forEach((s, i) => {
            const x = P.LEFT.x + 12 + i * 181, y = P.Y + 10, on = s[0] === section(), key = 'pad:' + s[0];
            cv.roundRect(x, y, 174, 44, 8, on ? C.sel : [255, 255, 255, 16]);
            if (!on || p.focus(key)) cv.strokeRoundRect(x, y, 174, 44, 8, 1.5, p.focus(key) ? '#ffffff' : [255, 255, 255, 80]);
            D.text(cv, s[1](), x + 87, y + 30, 23, p.get(s[2]) === false && !on ? C.dim : C.text, { a: 'center', bold: on, max: 160 });
            cv.target(x, y, 174, 44, () => choose(s[0]), key, 8);
        });
    }
    /* the open page's own switch, right after its title */
    function part(cv, p) {
        const x = P.RIGHT.x + 176, key = SECTIONS.find((s) => s[0] === section())[2];
        D.toggle(cv, x + 10, P.Y + 14, p.get(key) !== false);
        cv.target(P.RIGHT.x + 8, P.Y + 8, 254, 44, () => { stop(); p.flip(key); o.later(); }, key, 6);
    }
    function toggle(cv, p) {
        const x = P.RIGHT.x, w = P.RIGHT.w, on = p.get('pad') === true;
        D.text(cv, tr('Touchpad', 'Сенсор'), x + w - 98, P.Y + 40, 23, on ? C.text : C.dim, { a: 'right' });
        D.toggle(cv, x + w - 82, P.Y + 14, on);
        cv.target(x + w - 250, P.Y + 8, 242, 44, () => { stop(); p.flip('pad'); o.later(); }, 'pad', 6);
    }
    function off(cv) {
        const L = P.LEFT, x = P.RIGHT.x + P.RIGHT.w / 2;
        P.left(cv, tr('Touchpad on the knob', 'Сенсор на шайбе'), true);
        P.knob(cv, L.x + L.w / 2, 285, 124);
        P.right(cv, tr('Switched off', 'Выключен'));
        D.text(cv, tr('Turn it on at the top', 'Включите его сверху'), x, 262, 27, C.text, { a: 'center', bold: true });
        D.text(cv, tr('scrolling, the maps and your own signs', 'листание, карты и свои знаки'), x, 298, 21, C.dim, { a: 'center' });
    }
    /* a page switched off */
    function rest(cv, s) {
        const L = P.LEFT, x = P.RIGHT.x + P.RIGHT.w / 2;
        P.left(cv, s[1]());
        P.knob(cv, L.x + L.w / 2, 285, 124);
        P.right(cv, s[1]());
        D.text(cv, s[3](), x, 262, 27, C.text, { a: 'center', bold: true });
        D.text(cv, tr('its settings are kept', 'настройки сохранены'), x, 298, 21, C.dim, { a: 'center' });
    }
    return {
        stop,
        draw(cv, p) {
            P.own.left = (c) => buttons(c, p); P.own.right = (c) => toggle(c, p);
            const core = p.get('pad') === true && o.pad ? o.pad.parts() : null;
            if (!core) { off(cv); return; }
            const id = section(), s = SECTIONS.find((q) => q[0] === id);
            P.own.right = (c) => { part(c, p); toggle(c, p); };
            if (p.get(s[2]) === false) { rest(cv, s); return; }
            if (id === 'scroll') require('./pagescroll').draw(cv, p);
            else if (id === 'maps') require('./pagemaps').draw(cv, p);
            else {
                if (!signs) signs = require('./pagesigns').createSignsPage({ signs: core.signs, touch: core.touch, note: core.note, d: o.d, log: o.log, later: o.later });
                signs.draw(cv, p);
            }
        },
    };
}

module.exports = { createPadPage, SECTIONS };
