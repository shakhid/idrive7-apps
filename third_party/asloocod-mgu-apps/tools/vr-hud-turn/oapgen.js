'use strict';
/*
 * oapgen.js - the SOME/IP interface configs this tool's proxies need, made the way MainApp's installer makes an
 * app's someipInterfaces/: by BMW's own IFConfigGenerator, loaded from MainApp's AppManagement bundle on the unit,
 * against the unit's catalog /etc/oap/someip/someip-interfaces.json. Nothing of BMW's is shipped with the tool.
 *
 * The loader follows fromFirmware() in kit/tools/oapgen/gen.js of idrive7-apps (MIT, see LICENSE.idrive7-apps):
 * the bundle is evaluated with its entry list emptied, so only the module asked for runs.
 */
const path = require('path');

const MUST = 'de.bmw.body.Light';
const APPMGMT = '/usr/lib/oap-mainapp/src/AppManagement/AppManagement.js';

/* Light for the indicators (CDS2.statusIndicate, the other candidate, sent nothing on the car, 2026-11-07); FES for the
 * driving mode, Vehicle2 for the speed (as vr-start-sound); KombiIF, EnvironmentalInformation and
 * VehicleStabilizationManagement for the middle between the arrows (cardata.js); LateralCollisionAvoidance and
 * InternalTasu, the head unit's diagnostic transport, for the blind spot (blindspot.js, diagread.js); Climate2, Efficiencytainment2 and CDS
 * for the extra items (cardata.js EXTRA); the two AssistedDrivingView... for the lane sign (lanewatch.js); DoorsWindowsRoofMirrors for the open doors (doorwatch.js); CDS, VehicleInformation, MDrive and Vehicle2 for the rev scale (tachorun.js) */
const MANIFEST = {
    proxies: {
        'de.bmw.body.Light': { attributes: { StatusFunctionsIndicators: 's', StatusFunctionsIndicators2: 's' }, instances: '1' },
        'de.bmw.infotainment.drivingexcitement.FES': { attributes: { statusFESVehicleDynamicSwitchHMI: 'rs' }, instances: '1' },
        'de.bmw.infotainment.vehicle.Vehicle2': { attributes: { statusCarSpeed2: 'rs', statusVehiclePartType: 'rs' }, instances: '1' },
        'de.bmw.infotainment.KombiIF': { attributes: { statusShowTimeDate: 'rs', statusRangeTankStatus: 'rs', displayRangeElectricVehicle: 'rs', statusBordcomputerAverage: 'rs' }, instances: '1' },
        'de.bmw.infrastructure.EnvironmentalInformation': { attributes: { ExteriorTemperature: 's' }, instances: '1' },
        'de.bmw.chassis.VehicleStabilizationManagement': { attributes: { StandStillFunction: 's' }, instances: '1' },
        'de.bmw.infotainment.climate.Climate2': { attributes: { statusTemperatureInside: 'rs' }, instances: '1' },
        'de.bmw.infotainment.drivingexcitement.Efficiencytainment2': { attributes: { statusChargeOfBatteryHybrid: 'rs' }, instances: '1' },
        'de.bmw.infotainment.vehicle.CDS': { attributes: { statusBattery2: 'rs', statusEngineTemperature: 'rs', statusEngineSpeed2: 'rs' }, instances: '1' },
        'de.bmw.infrastructure.VehicleInformation': { attributes: { statusGearboxDrive: 's', DataPowerTrain2: 's' }, instances: '1' },
        'de.bmw.infotainment.misc.MDrive': { attributes: { dataDisplayGearbox: 's' }, instances: '1' },
        'de.bmw.dass.driverassistanceapplications.LateralCollisionAvoidance': { attributes: { lateralCollisionAvoidanceQualifiers: 's' },
            broadcasts: ['requestWarningSteeringWheelExteriorMirror'], instances: '1' },
        'de.bmw.dass.driverassistanceapplications.AssistedDrivingViewLateralCollisionAvoidance': { broadcasts: ['assistedDrivingViewLcaInput'], instances: '1' },
        'de.bmw.dass.pad.communication.AssistedDrivingViewLateralFunctionInput': { broadcasts: ['lateralFunctionInputAssistedDrivingView'], instances: '1' },
        'de.bmw.body.DoorsWindowsRoofMirrors': { attributes: { CentralLockingSystemAndPanelStatus: 's' }, instances: '1' },
        'com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu': { methods: ['sendTasuRequest'], broadcasts: ['sendTasuResponse'],
            instances: 'SystemFunctionsInternalTasuInst1' },
    },
};

/* IFConfigGenerator's exports ({ generate(db, manifest) }) out of the bundle at bundlePath */
function loadGenerator(bundlePath, readFileSync) {
    const text = readFileSync(bundlePath, 'utf8');
    const m = /"someip-interfaces-generator\/IFConfigGenerator(?:\.js)?":(\d+)/.exec(text);
    if (!m) throw new Error('IFConfigGenerator not found in ' + bundlePath);
    const tail = /,\{\},\[\d+\]\)\s*;?\s*$/;
    if (!tail.test(text)) throw new Error('unexpected AppManagement bundle format in ' + bundlePath);
    const bundleRequire = new Function('require', 'return ' + text.replace(tail, ',{},[])'))(require);
    return bundleRequire(m[1]);
}

/* the config of one interface; where this unit's catalog lacks one of its attributes, of those it has */
function generateOne(db, iface, deps) {
    const proxy = MANIFEST.proxies[iface], names = Object.keys(proxy.attributes || {});
    const make = (keep) => {
        const attributes = {}, proxies = {};
        keep.forEach((k) => { attributes[k] = proxy.attributes[k]; });
        proxies[iface] = Object.assign({}, proxy, { attributes });
        return deps.generator.generate(db, { proxies });
    };
    try { return names.length ? make(names) : deps.generator.generate(db, { proxies: { [iface]: proxy } }); } catch (e) {
        const has = names.filter((k) => { try { make([k]); return true; } catch (x) { return false; } });
        if (!has.length || has.length === names.length) throw e;
        if (deps.log) deps.log('oapgen: ' + iface + ' without ' + names.filter((k) => has.indexOf(k) < 0).join(', '));
        return make(has);
    }
}

/* the config of one more interface, found in the catalog later (doorwatch.js createBeltWatch) */
function prepare(db, outDir, iface, proxy, deps) {
    const ifs = deps.generator.generate(db, { proxies: { [iface]: proxy } });
    Object.keys(ifs).forEach((id) => deps.writeFileSync(path.join(outDir, id.replace(/\./g, '_') + '.json'), JSON.stringify(ifs[id])));
}

/* writes outDir/<interface>.json for every proxy of MANIFEST, one at a time: an interface this unit's catalog lacks
 * (deps.log says which) leaves the others working; only Light, the reason for the tool, is a must. Returns how many. */
function generate(catalogPath, outDir, deps) {
    const db = JSON.parse(deps.readFileSync(catalogPath, 'utf8'));
    if (!deps.existsSync(outDir)) deps.mkdirSync(outDir);
    let n = 0;
    Object.keys(MANIFEST.proxies).forEach((iface) => {
        let ifs;
        try {
            ifs = generateOne(db, iface, deps);
        } catch (e) {
            if (iface === MUST) throw e;
            if (deps.log) deps.log('oapgen: ' + iface + ' left out: ' + String(e && e.message ? e.message : e).split('\n')[0]);
            return;
        }
        Object.keys(ifs).forEach((id) => {
            deps.writeFileSync(path.join(outDir, id.replace(/\./g, '_') + '.json'), JSON.stringify(ifs[id]));
            n++;
        });
    });
    return n;
}

module.exports = { APPMGMT, MANIFEST, loadGenerator, generate, prepare };
