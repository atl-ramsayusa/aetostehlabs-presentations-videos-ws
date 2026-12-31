const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoom, Twin, SEC, MIN, HOUR } = require('../src/engine.js');

const room = config => { const r = createRoom({ config }); r.advance(10 * SEC); return r; };
const open = r => r.twin.open().map(a => a.rule);
const first = r => r.twin.open()[0];
const until = (r, fn, max) => { for (let t = 0; t < max; t += SEC) { if (fn()) return t; r.advance(SEC); } assert.fail('did not happen in time'); };

test('a quiet hour raises nothing', () => {
  const r = room(); r.advance(HOUR);
  assert.deepEqual(r.twin.alerts, []);
});

for (const [act, title] of [['fall', 'Fall in the room'], ['fallwash', 'Fall in the washroom']])
  test(`${title}: alert, accept, help, confirm`, () => {
    const r = room(); r.sim.act(act);
    until(r, () => open(r).includes('fall'), 2 * MIN);
    const a = first(r);
    assert.equal(a.title, title);
    assert.equal(r.twin.confirm(a.id).ok, false, 'cannot confirm before accepting');
    r.twin.accept(a.id); r.sim.act('nurse');
    assert.equal(r.twin.confirm(a.id).ok, false, 'cannot confirm while still on the floor');
    until(r, () => r.sim.resident.posture === 'lying', 3 * MIN);
    r.advance(2 * SEC);
    assert.deepEqual(open(r), ['fall'], 'stays open until a person confirms');
    assert.equal(r.twin.confirm(a.id).ok, true);
    r.advance(5 * MIN);
    assert.deepEqual(open(r), []);
    assert.equal(r.sim.nurse.present, false);
  });

test('a false alert stays quiet until the condition ends, then works again', () => {
  const r = room(); r.sim.act('fall'); until(r, () => open(r).length, MIN);
  r.twin.accept(first(r).id); r.twin.confirm(first(r).id, { falseAlert: true });
  r.advance(MIN); assert.deepEqual(open(r), []);
  r.sim.act('nurse'); until(r, () => r.sim.resident.posture === 'lying' && !r.sim.nurse.present, 3 * MIN);
  r.sim.act('fall'); until(r, () => open(r).includes('fall'), MIN);
});

test('nurse call: confirming resets the bedside screen', () => {
  const r = room(); r.sim.act('call'); r.advance(SEC);
  assert.deepEqual(open(r), ['call']);
  r.twin.accept(first(r).id); assert.equal(r.twin.confirm(first(r).id).ok, true);
  r.advance(MIN);
  assert.deepEqual(open(r), []);
  assert.equal(r.twin.state.call.pressed, false);
  assert.equal(r.sim.act('call'), true); r.advance(SEC);
  assert.deepEqual(open(r), ['call']);
});

test('only an unaccepted alert is passed on, and only once', () => {
  const a = room(); a.sim.act('call'); a.advance(5 * MIN);
  assert.equal(a.twin.log.filter(l => /supervisor/.test(l.text)).length, 1);
  const b = room(); b.sim.act('call'); b.advance(SEC); b.twin.accept(first(b).id); b.advance(5 * MIN);
  assert.equal(first(b).escalatedAt, null);
});

test('washroom light follows movement and goes off after the delay', () => {
  const r = room(); r.sim.act('washroom');
  until(r, () => r.sim.light, 2 * MIN);
  until(r, () => r.sim.resident.x < 7, 3 * MIN);
  r.advance(30 * SEC); assert.equal(r.sim.light, true);
  r.advance(40 * SEC); assert.equal(r.sim.light, false);
  assert.deepEqual(r.twin.alerts, []);
});

test('fan starts when the room is warm, stops when it has cooled, and staff can override', () => {
  const r = room(); r.sim.act('heat');
  until(r, () => r.sim.fan, 10 * MIN);
  until(r, () => !r.sim.fan, 30 * MIN);
  r.advance(20 * MIN); assert.equal(r.sim.fan, false);
  r.twin.setMode('fan', 'on'); r.advance(MIN); assert.equal(r.sim.fan, true);
  r.twin.setMode('fan', 'auto'); r.advance(MIN); assert.equal(r.sim.fan, false);
});

test('a silent sensor shows no value and does not close a fall', () => {
  const r = room(); r.sim.act('fall'); until(r, () => open(r).includes('fall'), MIN);
  r.sim.unplug('radar'); r.advance(10 * SEC);
  assert.equal(r.twin.view().s.radar, null);
  assert.deepEqual(open(r), ['fall', 'silent-radar']);
  assert.equal(first(r).endedAt, null);
  r.sim.plugIn('radar'); r.advance(SEC);
  assert.deepEqual(open(r), ['fall']);
});

test('vital signs are shown and never raise an alert', () => {
  const r = room(); r.sim.v = { hr: 170, resp: 38 }; r.advance(20 * SEC);
  assert.ok(r.twin.state.vitals.hr > 90);
  assert.deepEqual(r.twin.alerts, []);
});

test('messages not marked simulated, unknown, malformed or out of order are refused', () => {
  const t = new Twin(), m = { topic: 'climate', ts: 1000, simulated: true, data: { temp: 25 } };
  assert.equal(t.ingest(m), true);
  for (const bad of [{ ...m, simulated: false }, { ...m, simulated: undefined }, { ...m, topic: 'toString' }, { ...m, data: null }, { ...m, ts: 500 }, null]) assert.ok(!t.ingest(bad));
  assert.equal(t.rejected, 6);
});

test('same seed, same run', () => {
  const run = () => { const r = room(); r.sim.act('fall'); r.advance(5 * MIN); return JSON.stringify(r.twin.frames); };
  assert.equal(run(), run());
});
