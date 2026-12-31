# iDrive Buttons Service (nav-buttongate)

A tool for Auto Drive Mode X and iDrive Buttons: NAV, MAP, COM and MEDIA open CarPlay or a screen of the car without BMW's map or menu flashing first. **0.2.0 hides a short press of NAV or MAP from the HMI, 0.2.1 also COM and MEDIA,** while Auto Drive Mode asks for it. `nav-buttongate.so` is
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
key, the roller's steps and its press.

**0.2.4: the voice key** (`0xb505`, event `0x8004`: 01 pressed, 00 let go; the HMI times the hold itself). While the gate
is fresh and has the word `voice` (the app writes it only with an iPhone on CarPlay), a press and a hold change places:

- let go within 0.5 s: the HMI gets a key held for 1.2 s, so Siri starts;
- held 0.5 s: the HMI gets a press of 0.15 s, so BMW's assistant starts (the driver may still hold the key).

What the HMI gets later than the car sent it goes in right before another message on the same connection, in the HMI's own
thread. If messages come too rarely there (a gap over 0.3 s lately), the press is left to BMW as it is. A press begun this way
is always finished, also when the gate goes old. 0.2.5: a press during those 1.2 s stops Siri: the hold ends (after 0.9 s at the
earliest) and the HMI gets a short press; with `speech` in place of `voice` (Siri is on) every press is the HMI's as it is. The log has a `voice ...` line for each step, with the longest gap.

**0.2.5: the joystick held** (`0xb508`, event `0x8002`, byte 4). BMW acts on a tilt when it is let go, also after the app's own
action for the hold. The words `tn700`, `te700`, `ts700`, `tw700` (north, east, south, west and the hold time) name the tilts the
app has an action for: such a tilt is kept from the HMI. Let go earlier, the HMI gets the car's own two messages, the tilt and
0.06 s later its end; held that long, it never hears of it. The other tilts, the turning and the press are never changed.

**0.2.6: the knob pressed for an app.** iDrive Touchpad writes `/run/nav-buttongate/press` when the pad on the knob is tapped with two
fingers in a list; each new time of that file (younger than 0.8 s) is one press: the HMI gets the knob's last message with "pressed",
0.1 s later with "let go". Not while the knob itself is pressed or tilted, nor when messages come too rarely (as for the voice key).
The knob's own message in between ends it. No app writes the file: nothing changes, so iDrive Buttons and Auto Drive Mode X work as with
0.2.5. The log has a `knob: ...` line for each.

**0.2.7: the knob turned for an app.** iDrive Touchpad writes `1` or `-1` (at most 3) into `/run/nav-buttongate/turn`: the HMI gets the knob's
last message with its position that much further, under the same conditions as a press. The steps so far are added to every later position of the
car's, so the knob does not jump back when it is turned by hand. No app writes the file: no position is changed. The log has one line for a row of turns.

Also in 0.2.7: **a button pressed for an app.** Auto Drive Mode X writes `menu`, `com`, `media`, `nav` or `map` into `/run/nav-buttongate/key` when a sign drawn on the
pad is set to that button: the HMI gets one short press of it (0.12 s) and does what the button does. Not while a button is held, nor when messages come too rarely.
The apps do not see this press. The log has a `button: ...` line for each.

Build: `./build.sh` (g++ 7 and glibc 2.27 from Ubuntu 18.04, the head unit's glibc; downloads the packages into
`/tmp/bionic` the first time). Test: `node test/nav_buttongate_test.js` (builds the library for this machine with a
stand-in HMI from `test/`).
