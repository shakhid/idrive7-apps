# iDrive Buttons Service (nav-buttongate)

A tool for Auto Drive Mode: NAV, MAP, COM and MEDIA open CarPlay or a screen of the car without BMW's map or menu flashing first. **0.2.0 hides a short press of NAV or MAP from the HMI, 0.2.1 also COM and MEDIA,** while Auto Drive Mode asks for it. `nav-buttongate.so` is
loaded into the HMI (HmiMain3D) with LD_PRELOAD and sees the buttons' event (FrontCCU `0xb508`, event `0x8001`: one byte
per button, NAV byte 5, MAP byte 6, COM byte 3, MEDIA byte 4; 00 up, 01 down, 02 held 2 s). While `/run/nav-buttongate/gate` is fresh (younger
than 0.6 s; Auto Drive Mode's `gate.js` touches it every 200 ms) and names the key (`nav`, `map`, `com`, `media`), a press that starts
then is hidden from the HMI (01 becomes 00). Held 2 s, the HMI gets the press after all (BMW's map). `nav+` / `map+`:
hidden also when held (the app has its own action for the hold). The app's own copy of the event is never changed.
The file old, missing or empty: everything as without the tool. 0.1.0 only wrote down (the log below is still kept).

Modelled on `mgu-inputgate` (cauliflowermossgrape/idrive7-apps, `kit/renderd/inputgate`):

- the same hook, `CommonAPI::SomeIP::Connection::handleProxyReceive`; the next definition is called with
  `dlsym(RTLD_NEXT)`, so both libraries work together;
- the same guard (`guard.sh`): two starts in a row without the HMI coming up healthy with the library and it is
  left out (`/var/opt/nav-buttongate/strikes`); remove and install the tool again to retry;
- the drop-in `zz-nav-buttongate.conf` is read after `zz-mgu-inputgate.conf`, and the guard starts after
  mgu-inputgate's, so the LD_PRELOAD the HMI gets holds both libraries;
- nothing is restarted on install: it loads at the next start of the car.

The log (`/var/opt/nav-buttongate/log/hmi.log`): at most 5000 lines per HMI start, 64 KB per file (128 KB in all) (then
`hmi.log.1`). A line is the wall clock in ms, then `start ...`, `nav hidden`, `map held: to BMW`, or `new`/`ccu`/`key`,
service.method, message type, instance, length and the payload bytes in hex (as the car sent them). `new` is the first
time each service/method pair passes the hook (bytes for FrontCCU only); `ccu` is a change of FrontCCU's buttons (not the
repeats) or another FrontCCU message but the knob's (`0x8002`); `key` is a change where NAV or MAP was hidden.
`wheel` (0.2.3, read only) is a change of one of the steering wheel's keys (SteeringWheelPushButton `0xb505`), but the menu
key, the roller's steps and its press: to see what the HMI gets for the voice key.

Build: `./build.sh` (g++ 7 and glibc 2.27 from Ubuntu 18.04, the head unit's glibc; downloads the packages into
`/tmp/bionic` the first time). Test: `node test/nav_buttongate_test.js` (builds the library for this machine with a
stand-in HMI from `test/`).
