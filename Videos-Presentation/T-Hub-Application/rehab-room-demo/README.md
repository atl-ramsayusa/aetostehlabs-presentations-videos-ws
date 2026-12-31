# Aetos Smart Patient Room, software prototype

A digital twin of one rehab centre room, driven by simulated sensors. Open
`Aetos-Smart-Patient-Room-demo.html` with a double click; it needs no install and works offline
(only the fonts come from the internet).

**Simulated data only.** No patient, sensor, wrist band, gateway or phone is connected. The twin
refuses any message that is not marked `simulated: true`. Not licensed for clinical use.

## What works
- Fall and nurse call alerts: raise, accept, confirm the response, mark as false alert
- An alert nobody accepts within 2 minutes is marked as passed to the supervisor
- Bedside screen and staff phone views on the same twin
- Automatic washroom light and room fan, with manual override
- A silent sensor is reported, and its value is shown as unknown
- Heart rate, breathing and temperature trends, alert history, replay

## What is not done
- Detecting a fall from a real room sensor: the simulated sensor reports the posture directly
- Any hardware, gateway, network, login, storage or messages to real phones

## Files
- `src/engine.js`: the simulator and the twin, which talk only through JSON messages
- `src/app.js`, `src/page.html`: the screens
- `test/engine.test.js`: run with `node --test`
- `build.js`: run `node build.js` after a change in `src/` to rebuild the single file
