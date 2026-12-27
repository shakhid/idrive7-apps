'use strict';
/*
 * menu.js - what the rows of the iDrive screen do: "Show on HUD" (its own name says what a press does now), the log's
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

function wireMenu(deps) {
    const { ui, settings } = deps;
    let busy = false, next = null, resetting = false;
    let shown = false, stateTimer = null, noteTimer = null, confirmTimer = null;

    const showLabel = () => ui.text('BTN_SHOW', LABELS[shown ? 'hide' : 'show']());

    /* a few words in place of the button's name, for a while */
    function note(text) {
        deps.clearTimeout(noteTimer);
        noteTimer = deps.setTimeout(() => { noteTimer = null; showLabel(); }, NOTE_MS);
        return ui.text('BTN_SHOW', text);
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
    ui.onClick('BTN_SHOW', () => ask('toggle'));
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
    settings.onChange((key) => { if (!resetting) ask(commandFor(key)); });
    // a recording going on is said when the app starts, and arrows still lit from before
    deps.request('rec status').then((reply) => { if (/^rec on /.test(reply)) status(statusText(reply), ''); });
    askState();
}

module.exports = { wireMenu };
