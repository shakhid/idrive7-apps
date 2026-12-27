'use strict';
/*
 * vr_hud_turn - the iDrive screen of the HUD arrows: where they stand (higher / lower, the pair left / right,
 * the gap between the arrows, size) as kit settings, saved in this app's data/settings.json, where the vr-hud-turn service reads them.
 * Every change and "Show on HUD" ask the service to light both arrows (standing only) until a turn signal, a second
 * press or driving off, so the new place is seen at once (menu.js). "Start / Stop log recording" and "Send log to phone":
 * a recording of everything the service sees, taken to a phone on the car's hotspot (a page the service opens for 10 minutes).
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const mgu = require('./kit/mgu');
const { request } = require('./request');
const { wireMenu } = require('./menu');
const { moveOldSettings } = require('./oldsettings');

const TIMEOUT_MS = 5000;

// before mgu.run() reads it; this file is in oap_<uid>/source/javascript, the settings in oap_<uid>/data (kit/mgu.js)
moveOldSettings(path.resolve(__dirname, '..', '..', 'data', 'settings.json'), fs);

mgu.run({
    async start(ctx) {
        wireMenu({ ui: ctx.ui, settings: ctx.settings, log: ctx.log, setTimeout, clearTimeout,
            request: (line) => request(line, (p) => net.createConnection(p), TIMEOUT_MS) });
    },
});
