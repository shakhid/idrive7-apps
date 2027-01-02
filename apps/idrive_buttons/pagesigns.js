'use strict';
/*
 * pagesigns.js - the page "Signs": the person's own signs with what each opens, and recording a new one: DRAWS drawings on the knob
 * that are like each other and unlike the other signs. What a drawing is worth is decided in signs.js; touch.js gives the finger's
 * places while a sign is recorded.
 */
const D = require('./draw');
const P = require('./pageparts');
const { ACTS, name } = require('./actions');
const { DRAWS } = require('./signs');
const { tr } = require('./view');

const C = D.C, SHOWN = 3, ARM_MS = 5000, PAINT_MS = 50, PAD = 235;
const values = () => ACTS.map((a) => [a[0], tr(a[1], a[2])]);

/* lines of [x, y] around 0,0, y growing upwards; [x, y, 1] begins a new one */
function trace(cv, pts, cx, cy, k, w) {
    const l = pts.map((p) => [cx + p[0] * k, cy - p[1] * k, p[2]]);
    l.forEach((p, i) => { if (i && !p[2]) cv.line(l[i - 1][0], l[i - 1][1], p[0], p[1], w, C.light); cv.circle(p[0], p[1], w / 2, C.light); });
    return l[l.length - 1];
}
function tile(cv, x, y, s, shape) {
    cv.roundRect(x, y, s, s, 8, '#0b0e13');
    cv.strokeRoundRect(x, y, s, s, 8, 1.2, C.edge);
    if (shape) trace(cv, shape, x + s / 2, y + s / 2, s * 0.66, Math.max(3, s * 0.06));
}
const EXAMPLE = [[-0.4, -0.42], [0, 0.46], [0.4, -0.42], [-0.24, -0.08, 1], [0.24, -0.08]];

/* o: { signs, touch, note(line for the log), d (the kit's display), log, later() } */
function createSignsPage(o) {
    const { signs, touch, d, later, note } = o;
    let from = 0, armed = null, timer = null;              // the first row shown; the sign asked to be deleted
    let rec = null, due = null;                            // a new sign: { draws, act, live, no }
    const soon = () => { if (!due) due = setTimeout(() => { due = null; later(); }, PAINT_MS); };
    const calm = () => { if (timer) clearTimeout(timer); timer = armed = null; };
    function stop() { calm(); if (due) { clearTimeout(due); due = null; } if (rec) { rec = null; touch.record(null); } }
    const list = (title, cur, done) => { if (!d.openSheet(D.choiceSheet(title, values(), cur, done))) o.log.warn('pages: no list here (the renderer is away)'); };
    /* the controller goes on to a field of the page that comes */
    const focus = (key, to) => { if (d.focusKey === 'tgt:' + key) d.focusKey = 'tgt:' + to; };

    function begin() {
        const used = signs.list().map((s) => s.act), free = ACTS.map((a) => a[0]).find((a) => used.indexOf(a) < 0);
        calm();
        rec = { draws: [], act: free || 'waze', live: [], no: null };
        focus('sign:add', 'rec:act');
        touch.record((pts, over) => {
            if (!rec || rec.draws.length >= DRAWS) return;
            if (!over) { rec.live = pts; soon(); return; }
            if (pts.length < 6) note('drawing broken off, ' + pts.length + ' places');
            else {                         // fewer: a tap, or the hand on its way to the knob
                const r = signs.check(pts, rec.draws);
                if (r.ok) { rec.draws.push(r.ok); rec.no = null; } else rec.no = r;
                note(r.ok ? 'drawing ' + rec.draws.length + ' taken' : 'drawing not taken: ' + r.no);
            }
            if (rec.draws.length < DRAWS) rec.live = [];
            soon();
        });
        note('recording, touchpad ' + (touch.on() ? 'on' : 'off'));
        later();
    }
    function save() {
        if (!rec || rec.draws.length < DRAWS) return;
        const act = rec.act;
        if (signs.add(rec.draws, act)) note(act + ' saved');
        stop();
        from = Math.max(0, signs.list().length - SHOWN);
        focus('rec:save', 'sign:add');
        later();
    }
    function again() {
        if (!rec.draws.length) { stop(); focus('rec:again', 'sign:add'); } else { rec.draws = []; rec.live = []; rec.no = null; }
        later();
    }
    function remove(i) {
        if (armed !== i) { calm(); armed = i; timer = setTimeout(() => { calm(); later(); }, ARM_MS); later(); return; }
        calm(); signs.remove(i);
        from = Math.max(0, Math.min(from, signs.list().length - SHOWN));
        focus('sign:del' + i, 'sign:add');
        later();
    }

    function left(cv, title, a, b, pts, k, plain) {
        const L = P.LEFT, cx = L.x + L.w / 2, cy = 270;
        P.left(cv, title, plain);
        P.knob(cv, cx, cy, 124);
        if (pts.length) { const e = trace(cv, pts, cx, cy, k, 7); P.finger(cv, e[0], e[1]); }
        P.caption(cv, cx, 450, a, b, L.w - 36);
    }
    function mine(cv, p) {
        const x = P.RIGHT.x, w = P.RIGHT.w, all = signs.list();
        left(cv, tr('How to draw', 'Как рисовать'), tr('Hold the finger still, then draw', 'Подержите палец на месте и рисуйте'), tr('one line or several, as when writing', 'одной линией или несколькими, как буквы'), EXAMPLE, 132);
        P.right(cv, tr('My signs', 'Мои знаки'));
        if (!all.length) {
            D.text(cv, tr('No signs yet', 'Пока ни одного знака'), x + w / 2, 196, 27, C.text, { a: 'center', bold: true });
            D.text(cv, tr('Add one: draw it three times and choose what it opens', 'Добавьте свой: нарисуйте его три раза и выберите, что он открывает'), x + w / 2, 232, 21, C.dim, { a: 'center', max: w - 36 });
        }
        from = Math.max(0, Math.min(from, all.length - 1));
        all.slice(from, from + SHOWN).forEach((s, k) => {
            const i = from + k, y = 100 + k * 74;
            if (k) cv.fillRect(x + 18, y - 7, w - 36, 1, C.line);
            tile(cv, x + 18, y, 60, s.draws[0]);
            D.text(cv, tr('opens', 'открывает'), x + 100, y + 38, 21, C.dim);
            D.field(cv, { x: x + 240, y: y + 7, w: 500, h: 46, value: name(s.act, tr), on: p.focus('sign:' + i) });
            cv.target(x + 240, y + 7, 500, 46, () => list(tr('What the sign opens', 'Что открывает знак'), s.act, (v) => { signs.setAct(i, v); later(); }), 'sign:' + i, 6);
            D.pill(cv, x + 762, y + 7, 196, 46, armed === i ? tr('Sure?', 'Точно?') : tr('Delete', 'Удалить'), armed === i || p.focus('sign:del' + i));
            cv.target(x + 762, y + 7, 196, 46, () => remove(i), 'sign:del' + i, 23);
        });
        cv.fillRect(x + 18, 320, w - 36, 1, C.line);
        const more = all.length > SHOWN, aw = more ? 620 : w - 36;
        if (signs.full()) D.text(cv, tr('No room for more signs: delete one', 'Больше знаков не поместится: удалите лишний'), x + 18, 364, 21, C.dim, { max: aw });
        else {
            D.pill(cv, x + 18, 332, aw, 50, '+  ' + tr('Add a sign', 'Добавить знак'), true);
            cv.target(x + 18, 332, aw, 50, begin, 'sign:add', 25);
        }
        if (more) {
            // one page back and one on, round and round
            const n = all.length, last = Math.floor((n - 1) / SHOWN) * SHOWN, page = Math.floor(from / SHOWN) * SHOWN, r = x + w - 18;
            const turn = (to) => () => { calm(); from = to; later(); };
            D.pill(cv, r - 302, 332, 76, 50, '<', p.focus('sign:back'));
            cv.target(r - 302, 332, 76, 50, turn(from > page ? page : page ? page - SHOWN : last), 'sign:back', 25);
            D.text(cv, (from + 1) + '-' + Math.min(n, from + SHOWN) + tr(' of ', ' из ') + n, r - 151, 364, 21, C.text, { a: 'center', max: 140 });
            D.pill(cv, r - 76, 332, 76, 50, '>', p.focus('sign:more'));
            cv.target(r - 76, 332, 76, 50, turn(from + SHOWN < n ? from + SHOWN : 0), 'sign:more', 25);
        }
        cv.fillRect(x + 18, 391.5, w - 36, 1, C.line);
        P.rows(cv, p, (P.own.right ? [{ key: 'signMs' }, { key: 'signPlace' }] : [{ key: 'signs' }, { key: 'signMs' }]), 398, 56);      // (in X the switch is at the top)
    }
    function fresh(cv, p) {
        const x = P.RIGHT.x, w = P.RIGHT.w, n = rec.draws.length, ready = n >= DRAWS, off = !touch.on(), no = rec.no;
        const live = rec.live.map((q) => [(q[0] - PAD) / PAD, (q[1] - PAD) / PAD, q[2]]);
        if (off) left(cv, tr('New sign', 'Новый знак'), tr('The touchpad is off now', 'Сенсор сейчас выключен'), p.get('enabled') === false ? tr('turn it on in Settings', 'включите его в настройках') : tr('it works while the car stands', 'он работает, пока машина стоит'), [], 1, true);
        else left(cv, tr('New sign', 'Новый знак'), ready ? tr('Three drawings are there', 'Три рисунка готовы') : tr('Draw your sign on the knob', 'Нарисуйте свой знак на шайбе'), ready ? tr('choose what it opens and save', 'выберите, что он открывает, и сохраните') : tr('the finger may be lifted; done after a second', 'палец можно отрывать; готово через секунду'), live, 112, true);
        P.right(cv, tr('Draw the sign three times, it may be uneven', 'Нарисуйте знак три раза, можно неровно'), true);
        for (let i = 0; i < DRAWS; i++) {
            const tx = x + 18 + i * 196;
            tile(cv, tx, 104, 176, rec.draws[i]);
            if (!rec.draws[i]) D.text(cv, [tr('1st time', '1-й раз'), tr('2nd time', '2-й раз'), tr('3rd time', '3-й раз')][i], tx + 88, 202, 27, i === n ? C.text : C.dim, { a: 'center', bold: i === n });
        }
        const say = (s, y, c) => D.text(cv, s, x + 626, y, 21, c, { max: w - 644 });
        D.text(cv, n + tr(' of ', ' из ') + DRAWS, x + 626, 180, 34, C.text, { bold: true });
        if (no) {
            const known = no.no === 'known' && signs.list()[no.n];
            say(no.no === 'small' ? tr('too small, draw larger', 'слишком мелко, рисуйте крупнее') : no.no === 'other' ? tr('quite another sign', 'это совсем другой знак') : tr('too much like your sign', 'слишком похож на ваш знак'), 214, C.warn);
            if (known) say(name(known.act, tr), 246, C.warn); else say(tr('draw it once more', 'нарисуйте ещё раз'), 246, C.warn);
        } else if (n) {
            if (n > 1) say(tr('like each other', 'похожи друг на друга'), 214, C.ok);
            say(tr('unlike your other signs', 'на другие знаки не похож'), n > 1 ? 246 : 214, C.ok);
        } else if (!off) {
            say(tr('move the finger at once,', 'ведите пальцем сразу,'), 214, C.dim);
            say(tr('no hold is needed here', 'задержка здесь не нужна'), 246, C.dim);
        }
        cv.fillRect(x + 18, 306, w - 36, 1, C.line);
        D.text(cv, tr('What it opens', 'Что открывает'), x + 18, 350, 23, C.text);
        D.field(cv, { x: x + w - 538, y: 320, w: 520, h: 46, value: name(rec.act, tr), on: p.focus('rec:act') });
        cv.target(x + w - 538, 320, 520, 46, () => list(tr('What the sign opens', 'Что открывает знак'), rec.act, (v) => { if (rec) rec.act = v; later(); }), 'rec:act', 6);
        D.pill(cv, x + 18, 436, 460, 50, n ? tr('Draw again', 'Нарисовать заново') : tr('Cancel', 'Отмена'), p.focus('rec:again'));
        cv.target(x + 18, 436, 460, 50, again, 'rec:again', 25);
        D.pill(cv, x + 498, 436, 460, 50, ready ? tr('Save', 'Сохранить') : tr('Save (after the third)', 'Сохранить (после третьего)'), ready);
        if (ready) cv.target(x + 498, 436, 460, 50, save, 'rec:save', 25);
    }
    return { stop, recording: () => !!rec, draw(cv, p) { if (rec) fresh(cv, p); else mine(cv, p); } };
}

module.exports = { createSignsPage };
