# NAV button gate (nav-buttongate)

A tool for NAV Probe: the first step towards opening CarPlay with NAV and MAP without BMW's map flashing first.

**0.1.0 only writes down, it changes nothing.** `nav-buttongate.so` is loaded into the HMI (HmiMain3D) with
LD_PRELOAD and looks at every message of the iDrive controller's buttons (FrontCCU, service `0xb508`) that reaches
the HMI. It writes them to `/var/opt/nav-buttongate/log/hmi.log`; NAV Probe 0.5.1 adds the newest lines to its QR
events. Step 2 (hiding a short NAV or MAP press from the HMI) comes only after the owner has seen these lines.

Modelled on `mgu-inputgate` (cauliflowermossgrape/idrive7-apps, `kit/renderd/inputgate`):

- the same hook, `CommonAPI::SomeIP::Connection::handleProxyReceive`; the next definition is called with
  `dlsym(RTLD_NEXT)`, so both libraries work together;
- the same guard (`guard.sh`): two starts in a row without the HMI coming up healthy with the library and it is
  left out (`/var/opt/nav-buttongate/strikes`); remove and install the tool again to retry;
- the drop-in `zz-nav-buttongate.conf` is read after `zz-mgu-inputgate.conf`, and the guard starts after
  mgu-inputgate's, so the LD_PRELOAD the HMI gets holds both libraries;
- nothing is restarted on install: it loads at the next start of the car.

The log: at most 5000 lines per HMI start, 256 KB per file (then `hmi.log.1`). A line is the wall clock in ms, then
`start ...`, or `new`/`ccu`, service.method, message type, instance, length and the payload bytes in hex. `new` is
the first time each service/method pair passes the hook (bytes for FrontCCU only); `ccu` is every FrontCCU message
but the knob's (`0x8002`).

Build: `./build.sh` (g++ 7 and glibc 2.27 from Ubuntu 18.04, the head unit's glibc; downloads the packages into
`/tmp/bionic` the first time). Test: `node test/nav_buttongate_test.js` (builds the library for this machine with a
stand-in HMI from `test/`).
