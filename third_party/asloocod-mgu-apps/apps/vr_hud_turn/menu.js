'use strict';
/*
 * menu.js - what the rows of the iDrive screens do: a button opens each page, "Show on HUD" (its own name says what a press does now), the log's
 * buttons with their answer under them (those two rows are there only while they say something), "Reset all" on a second
 * press. deps: { ui, settings, log, request(line) -> Promise<reply>, setTimeout, clearTimeout }
 */
const { statusText, urlText, showNote, commandFor, tr } = require('./request');

const STATE_MS = 1000, NOTE_MS = 5000, CONFIRM_MS = 5000;

const LABELS = {
    show: () => tr('Show on HUD (until a turn signal)', 'Показать на HUD (до поворотника)'),
    hide: () => tr('Remove from HUD', 'Убрать с HUD'),
    reset: () => tr('Reset all', 'Сбросить всё'),
    confirm: () => tr('Press again to reset', 'Нажмите ещё раз для сброса'),
};

/* the pages of the menu, opened by the button of the same name; every page but the log's has its own "Show on HUD" */
const PAGES = ['ARROWS', 'BLIND', 'MIDDLE', 'FUEL', 'LOG'];
const SHOW = ['BTN_SHOW'].concat(PAGES.filter((p) => p !== 'LOG').map((p) => 'BTN_SHOW_' + p));

function wireMenu(deps) {
    const { ui, settings } = deps;
    let busy = false, next = null, resetting = false;
    let shown = false, stateTimer = null, noteTimer = null, confirmTimer = null;

    const setShow = (text) => Promise.all(SHOW.map((b) => ui.text(b, text)));
    const showLabel = () => setShow(LABELS[shown ? 'hide' : 'show']());

    /* a few words in place of the button's name, for a while */
    function note(text) {
        deps.clearTimeout(noteTimer);
        noteTimer = deps.setTimeout(() => { noteTimer = null; showLabel(); }, NOTE_MS);
        return setShow(text);
    }

    /* on: asked every second whether the arrows are still lit (a turn signal or driving off ends it) */
    function setShown(on) {
        deps.clearTimeout(stateTimer);
        stateTimer = null;
        if (on) stateTimer = deps.setTimeout(askState, STATE_MS);
        if (on === shown && noteTimer === null) return null;
        shown = on;
        deps.clearTimeout(noteTimer);
        noteTimer = null;
        return showLabel();
    }
    function askState() {
        stateTimer = null;
        deps.request('state').then((reply) => {
            // a press or a change went to the service meanwhile: its own answer counts
            if (!busy && stateTimer === null) setShown(reply === 'shown');
        });
    }

    function status(text, url) {
        return Promise.all([['STATUS', text], ['URL', url]].map((r) => Promise.all([ui.text(r[0], r[1]), ui.visible(r[0], !!r[1])])));
    }

    function answer(line, reply) {
        if (line !== 'show' && line !== 'toggle') return status(statusText(reply), urlText(reply));
        if (reply === 'ok normal') return setShown(true);
        setShown(false);
        // a changed setting is saved, and the turn signal that is on shows it
        return reply === 'off' || (line === 'show' && reply === 'turn') ? null : note(showNote(reply));
    }

    /* one request at a time; asked again meanwhile: the last ask goes next */
    function ask(line) {
        if (busy) { next = line; return null; }
        busy = true;
        return deps.request(line).then((reply) => {
            busy = false;
            deps.log.info(line + ': ' + reply);
            const done = answer(line, reply);
            if (next !== null) { const n = next; next = null; ask(n); }
            return done;
        });
    }

    function endConfirm() {
        deps.clearTimeout(confirmTimer);
        confirmTimer = null;
        return ui.text('BTN_RESET', LABELS.reset());
    }

    status('', '');
    PAGES.forEach((p) => ui.onClick('BTN_' + p, () => ui.open(p)));
    SHOW.forEach((b) => ui.onClick(b, () => ask('toggle')));
    ui.onClick('BTN_REC_START', () => ask('rec start'));
    ui.onClick('BTN_REC_STOP', () => ask('rec stop'));
    ui.onClick('BTN_SHARE', () => ask('share'));
    ui.onClick('BTN_RESET', () => {
        if (confirmTimer === null) {
            confirmTimer = deps.setTimeout(endConfirm, CONFIRM_MS);
            return ui.text('BTN_RESET', LABELS.confirm());
        }
        endConfirm();
        resetting = true;
        settings.schema.forEach((s) => { if (settings.get(s.key) !== s.default) settings.set(s.key, s.default); });
        resetting = false;
        return ask('show');
    });
    settings.onChange((key) => { if (key === 'lang') deps.request('reload'); else if (!resetting) ask(commandFor(key)); });
    // the units on the HUD are in the car's language, which only the app knows: written for the service when it runs
    const lang = tr('en', 'ru');
    if (settings.get('lang') !== lang) settings.set('lang', lang);
    // a recording going on is said when the app starts, and arrows still lit from before
    deps.request('rec status').then((reply) => { if (/^rec on /.test(reply)) status(statusText(reply), ''); });
    askState();
}

module.exports = { wireMenu };
