/* Aetos Smart Patient Room, software prototype.
 *
 * Two parts that only talk through messages:
 *   Simulator  stands in for the room: resident, nurse, air, lights. Emits sensor messages.
 *   Twin       knows nothing but the messages it receives. Holds the room state, raises
 *              alerts, runs the automations and sends commands back.
 *
 * Every message carries simulated:true. The twin refuses any message that does not.
 * Times are simulated milliseconds counted from midnight of day 0.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RoomTwin = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN;

  // every: how often the sensor reports, in seconds
  const SENSORS = {
    radar:    { name: 'Room sensor (no camera)', every: 1 },
    call:     { name: 'Bedside screen',          every: 5 },
    vitals:   { name: 'Wrist band',              every: 5 },
    washroom: { name: 'Washroom motion',         every: 2 },
    light:    { name: 'Washroom light',          every: 5 },
    climate:  { name: 'Room temperature',        every: 15 },
    fan:      { name: 'Room fan',                every: 5 },
    badge:    { name: 'Nurse badge',             every: 1 },
  };
  const STALE_AFTER = 4;            // missed reports before a sensor counts as silent

  const DEFAULTS = {
    fallSec: 4,                     // seconds on the floor before the alert
    escalateSec: 120,               // unanswered alerts go to the supervisor
    lightOffSec: 60,                // washroom light stays on after the last movement
    fanOn: 27, fanOff: 25.5,        // room fan, °C
  };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;
  const clock = t => {
    const s = Math.floor(t / SEC) % 86400;
    return [s / 3600, (s % 3600) / 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':');
  };
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Simulator ---------- */

  const BED = [2.2, 4.1], EDGE = [2.9, 5.25], BEDSIDE = [3.1, 5.9], AISLE = [5.2, 5.4],
        WASH_OUT = [6.4, 3.6], WASH_DOOR = [6.4, 1.7], TOILET = [8.4, 1.6],
        DOOR = [0.6, 7.1], ENTRY = [2.4, 6.7];
  const inWashroom = p => p.x > 7 && p.y < 3;

  class Simulator {
    constructor({ seed = 7, start = 21 * HOUR, send }) {
      this.rand = rng(seed);
      this.t = start;
      this.send = send;
      this.seq = 0;
      this.last = {};
      this.unplugged = new Set();
      this.resident = { x: BED[0], y: BED[1], posture: 'lying', queue: [] };
      this.nurse = { x: DOOR[0], y: DOOR[1], present: false, queue: [] };
      this.call = false;
      this.light = false;
      this.fan = false;
      this.temp = 25;
      this.hot = false;
      this.v = { hr: 71, resp: 15 };
    }

    /* what the presenter can make happen; returns false when it makes no sense right now */
    act(name) {
      const r = this.resident, inBed = r.posture === 'lying' && !r.queue.length;
      const getUp = [{ pose: 'sitting', at: EDGE, for: 6 }, { pose: 'standing', at: BEDSIDE, for: 2 }];
      const toWashroom = [{ go: AISLE }, { go: WASH_OUT }, { go: WASH_DOOR }, { go: TOILET }];
      const down = { pose: 'floor', for: Infinity };
      switch (name) {
        case 'washroom':
          if (!inBed) return false;
          r.queue = [...getUp, ...toWashroom, { pose: 'standing', for: 90 }, ...this.wayBack(TOILET)];
          return true;
        case 'fall':
          if (r.posture === 'floor' || inWashroom(r)) return false;
          r.queue = ['lying', 'sitting'].includes(r.posture) ? [...getUp, { go: AISLE }, down] : [down];
          return true;
        case 'fallwash':
          if (r.posture === 'floor') return false;
          if (inWashroom(r)) r.queue = [down];
          else if (inBed) r.queue = [...getUp, ...toWashroom, { pose: 'standing', for: 5 }, down];
          else return false;
          return true;
        case 'call':
          if (this.call) return false;
          this.call = true; this.last.call = -Infinity;
          return true;
        case 'heat':
          if (this.hot) return false;
          this.hot = true;
          return true;
        case 'nurse': return this.sendNurse();
        default: throw new Error('Unknown action ' + name);
      }
    }

    unplug(key) { this.unplugged.add(key); }
    plugIn(key) { this.unplugged.delete(key); this.last[key] = -Infinity; }

    /* commands coming back from the twin */
    command(cmd) {
      if (cmd.topic === 'light/set') { this.light = cmd.data.on; this.last.light = -Infinity; }
      if (cmd.topic === 'fan/set') { this.fan = cmd.data.on; this.last.fan = -Infinity; if (!this.fan) this.hot = false; }
      if (cmd.topic === 'call/reset') { this.call = false; this.last.call = -Infinity; }
    }

    wayBack([x, y]) {
      const path = [];
      if (x > 7 && y < 3) path.push({ go: WASH_DOOR });
      if (y < 3.5) path.push({ go: WASH_OUT });
      if (x > 4.4) path.push({ go: AISLE });
      return [...path, { go: BEDSIDE }, { pose: 'sitting', at: EDGE, for: 5 }, { pose: 'lying', at: BED, for: 0 }];
    }

    sendNurse() {
      const c = this.nurse, r = this.resident;
      if (c.present) return false;
      const near = () => [r.x + 0.7, r.y + 0.5];
      const push = (...steps) => c.queue.splice(1, 0, ...steps);   // right after the running step
      Object.assign(c, { x: DOOR[0], y: DOOR[1], present: true });
      c.queue = [
        { wait: 2 }, { go: ENTRY },
        { run: () => {
          if (r.posture === 'lying') return;
          const route = inWashroom(r) ? [{ go: AISLE }, { go: WASH_OUT }, { go: WASH_DOOR }] : [];
          push(...route, { follow: near, until: () => Math.hypot(c.x - near()[0], c.y - near()[1]) < 0.1 },
            { wait: r.posture === 'floor' ? 12 : 3 },
            { run: () => {
              if (r.posture === 'lying') return;
              if (r.posture === 'floor') r.posture = 'standing';
              r.queue = this.wayBack([r.x, r.y]);
              push({ follow: near, until: () => r.posture === 'lying' });
            } });
        } },
        { go: [3.4, 6.0] }, { wait: 25 }, { go: ENTRY }, { go: DOOR }, { run: () => { c.present = false; } },
      ];
      return true;
    }

    move(who, speed, dt) {
      const step = who.queue[0];
      if (!step) return;
      const walk = ([tx, ty]) => {
        const dx = tx - who.x, dy = ty - who.y, d = Math.hypot(dx, dy), m = speed * dt;
        if (d <= m) { who.x = tx; who.y = ty; return true; }
        who.x += dx / d * m; who.y += dy / d * m;
        return false;
      };
      if (step.run) { step.run(); who.queue.shift(); return; }
      if (step.go) {
        if (who === this.resident) who.posture = 'walking';
        if (walk(step.go)) who.queue.shift();
        return;
      }
      if (step.follow) { walk(step.follow()); if (step.until()) who.queue.shift(); return; }
      if (step.left === undefined) {
        step.left = step.pose ? step.for : step.wait;
        if (step.pose) who.posture = step.pose;
        if (step.at) [who.x, who.y] = step.at;
      }
      step.left -= dt;
      if (step.left <= 0) who.queue.shift();
    }

    step(ms) {
      const dt = ms / SEC, n = () => (this.rand() - 0.5) * Math.sqrt(dt);
      const ease = (v, target, tau) => v + (target - v) * (1 - Math.exp(-dt / tau));
      this.t += ms;
      this.move(this.resident, 0.45, dt);
      this.move(this.nurse, 1.1, dt);
      this.temp = ease(this.temp, this.fan ? 24.8 : this.hot ? 31 : 25, 300) + n() * 0.02;
      const target = { lying: [70, 15], sitting: [78, 17], standing: [87, 18], walking: [95, 20], floor: [106, 22] }[this.resident.posture];
      this.v.hr = clamp(ease(this.v.hr, target[0], 25) + n() * 0.9, 40, 180);
      this.v.resp = clamp(ease(this.v.resp, target[1], 40) + n() * 0.2, 6, 40);

      for (const key in SENSORS) {
        if (this.unplugged.has(key)) continue;
        if (this.t - (this.last[key] ?? -Infinity) < SENSORS[key].every * SEC) continue;
        this.last[key] = this.t;
        this.send({ seq: ++this.seq, topic: key, ts: this.t, simulated: true, data: this.read(key) });
      }
    }

    read(key) {
      const r = this.resident, c = this.nurse;
      switch (key) {
        case 'radar':    return { posture: r.posture, x: round(r.x, 2), y: round(r.y, 2) };
        case 'call':     return { pressed: this.call };
        case 'vitals':   return { hr: round(this.v.hr), resp: round(this.v.resp) };
        case 'washroom': return { motion: inWashroom(r) || (c.present && inWashroom(c)) };
        case 'light':    return { on: this.light };
        case 'climate':  return { temp: round(this.temp, 1) };
        case 'fan':      return { on: this.fan };
        case 'badge':    return { present: c.present, x: round(c.x, 2), y: round(c.y, 2) };
      }
    }
  }

  /* ---------- Twin ---------- */

  /* test() returns true, false, or null when the sensor it needs is silent.
     null never opens an alert and never ends one: the twin does not guess. */
  const RULES = [
    { id: 'fall', level: 'urgent', hold: cfg => cfg.fallSec,
      test: w => w.val('radar', d => d.posture === 'floor'),
      title: w => inWashroom(w.state.radar) ? 'Fall in the washroom' : 'Fall in the room',
      detail: 'The room sensor sees a person on the floor.' },
    { id: 'call', level: 'urgent', hold: () => 0,
      test: w => w.val('call', d => d.pressed),
      title: () => 'Nurse call', detail: 'Called from the bedside screen.' },
  ];
  for (const key in SENSORS) RULES.push({
    id: 'silent-' + key, level: 'check', hold: () => 0,
    test: w => w.seen[key] !== undefined && !w.fresh(key),
    title: () => `${SENSORS[key].name}: no signal`,
    detail: 'No reading is arriving, so the twin shows no value and does not guess one.',
  });

  class Twin {
    constructor({ config = {}, onCommand = () => {} } = {}) {
      this.cfg = { ...DEFAULTS, ...config };
      this.onCommand = onCommand;
      this.now = 0;
      this.state = {};
      this.seen = {};
      this.alerts = [];
      this.pending = {};
      this.dismissed = new Set();   // false alerts: stay quiet until the condition ends
      this.mode = { light: 'auto', fan: 'auto' };
      this.lastMotion = null;
      this.log = [];
      this.feed = [];
      this.history = [];
      this.frames = [];
      this.accepted = 0;
      this.rejected = 0;
      this.nextId = 1;
    }

    ingest(msg) {
      const ok = msg && msg.simulated === true && Object.hasOwn(SENSORS, msg.topic) && msg.data
        && Number.isFinite(msg.ts) && !(msg.ts < this.seen[msg.topic]);
      if (!ok) { this.rejected++; return false; }
      this.accepted++;
      this.now = Math.max(this.now, msg.ts);
      this.state[msg.topic] = msg.data;
      this.seen[msg.topic] = msg.ts;
      if (msg.topic === 'washroom' && msg.data.motion) this.lastMotion = msg.ts;
      this.feed.push(msg);
      if (this.feed.length > 60) this.feed.shift();
      return true;
    }

    fresh(key) { return this.seen[key] !== undefined && this.now - this.seen[key] <= STALE_AFTER * SENSORS[key].every * SEC; }
    val(key, fn) { return this.fresh(key) ? fn(this.state[key]) : null; }
    open() { return this.alerts.filter(a => a.closedAt === null); }
    note(text) { this.log.push({ t: this.now, text }); if (this.log.length > 300) this.log.shift(); }

    tick(now) {
      this.now = Math.max(this.now, now);
      for (const rule of RULES) {
        const alert = this.open().find(a => a.rule === rule.id), hit = rule.test(this);
        if (hit === null) { delete this.pending[rule.id]; continue; }
        if (!hit) {
          delete this.pending[rule.id];
          this.dismissed.delete(rule.id);
          if (alert && alert.endedAt === null) {
            alert.endedAt = this.now;
            if (alert.level === 'check') this.close(alert, 'Signal is back');
          }
        } else if (alert) {
          alert.endedAt = null;                       // it happened again before anyone closed it
        } else if (!this.dismissed.has(rule.id)) {
          this.pending[rule.id] ??= this.now;
          if (this.now - this.pending[rule.id] >= rule.hold(this.cfg) * SEC) this.raise(rule);
        }
      }
      for (const a of this.open())
        if (a.level === 'urgent' && a.acceptedAt === null && a.escalatedAt === null && this.now - a.raisedAt >= this.cfg.escalateSec * SEC) {
          a.escalatedAt = this.now;
          this.note(`${a.title}: nobody accepted it, passed to the supervisor.`);
        }
      this.automate();
      this.record();
    }

    raise(rule) {
      delete this.pending[rule.id];
      const a = { id: this.nextId++, rule: rule.id, level: rule.level, title: rule.title(this), detail: rule.detail,
        raisedAt: this.now, acceptedAt: null, escalatedAt: null, endedAt: null, closedAt: null, outcome: null };
      this.alerts.push(a);
      if (this.alerts.length > 200) this.alerts.splice(this.alerts.findIndex(x => x.closedAt !== null), 1);
      this.note(`${a.title}: alert raised.`);
    }

    close(a, outcome) {
      a.closedAt = this.now;
      a.outcome = outcome;
      this.note(`${a.title}: closed. ${outcome}.`);
    }

    /* a member of staff takes the alert */
    accept(id) {
      const a = this.open().find(x => x.id === id);
      if (!a || a.acceptedAt !== null) return false;
      a.acceptedAt = this.now;
      this.note(`${a.title}: accepted by the nurse.`);
      return true;
    }

    /* a member of staff confirms the response; the twin never closes a fall or a call itself */
    confirm(id, { falseAlert = false } = {}) {
      const a = this.open().find(x => x.id === id);
      if (!a || a.acceptedAt === null) return { ok: false, why: 'Accept the alert first.' };
      if (a.rule === 'fall' && a.endedAt === null && !falseAlert) return { ok: false, why: 'The room sensor has not seen the resident get up yet.' };
      if (a.endedAt === null) this.dismissed.add(a.rule);
      if (a.rule === 'call') this.onCommand({ topic: 'call/reset', simulated: true, data: {} });
      this.close(a, falseAlert ? 'False alert' : 'Resident helped');
      return { ok: true };
    }

    /* washroom light and room fan; a silent sensor leaves the switch as it is */
    automate() {
      const want = {
        light: this.val('washroom', d => d.motion || (this.lastMotion !== null && this.now - this.lastMotion < this.cfg.lightOffSec * SEC)),
        fan: this.val('climate', d => d.temp >= this.cfg.fanOn ? true : d.temp <= this.cfg.fanOff ? false : null),
      };
      for (const key of ['light', 'fan']) {
        const mode = this.mode[key], target = mode === 'auto' ? want[key] : mode === 'on';
        const is = this.val(key, d => d.on);
        if (target === null || is === null || is === target) continue;
        this.onCommand({ topic: key + '/set', simulated: true, data: { on: target } });
        this.state[key] = { on: target };             // confirmed by the next report
        this.note(`${SENSORS[key].name} turned ${target ? 'on' : 'off'} ${mode === 'auto' ? 'automatically' : 'by staff'}.`);
      }
    }
    setMode(key, mode) { this.mode[key] = mode; }

    /* what a screen needs to draw the room at one moment */
    view() {
      const s = {};
      for (const k in SENSORS) s[k] = this.fresh(k) ? { ...this.state[k] } : null;
      return { t: this.now, s, alerts: this.open().map(a => ({ ...a })) };
    }

    record() {
      const f = this.frames[this.frames.length - 1];
      if (!f || this.now - f.t >= 2 * SEC) {
        this.frames.push(this.view());
        if (this.frames.length > 3600) this.frames.shift();       // two hours
      }
      const h = this.history[this.history.length - 1];
      if (!h || this.now - h.t >= 15 * SEC) {
        this.history.push({ t: this.now, hr: this.val('vitals', d => d.hr), resp: this.val('vitals', d => d.resp), temp: this.val('climate', d => d.temp) });
        if (this.history.length > 240) this.history.shift();      // one hour
      }
    }
  }

  /* a simulator and a twin wired together, as JSON messages both ways */
  function createRoom(options = {}) {
    const wire = m => JSON.parse(JSON.stringify(m));
    let sim;
    const twin = new Twin({ config: options.config, onCommand: c => sim.command(wire(c)) });
    sim = new Simulator({ seed: options.seed, start: options.start, send: m => twin.ingest(wire(m)) });
    return {
      sim, twin,
      advance(ms) {
        for (let left = ms; left > 0; left -= 500) { sim.step(Math.min(500, left)); twin.tick(sim.t); }
      },
    };
  }

  return { createRoom, Simulator, Twin, SENSORS, DEFAULTS, clock, SEC, MIN, HOUR };
});
