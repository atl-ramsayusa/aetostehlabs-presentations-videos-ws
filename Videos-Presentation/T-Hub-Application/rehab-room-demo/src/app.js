{
const { createRoom, SENSORS, DEFAULTS, clock, SEC, MIN, HOUR } = RoomTwin;
const $ = id => document.getElementById(id);
const hm = t => clock(t).slice(0, 5);
const put = (el, html) => { if (el.__h !== html) { el.innerHTML = html; el.__h = html; } };

/* ---- state ---- */
let room, speed = 1, paused = false, replayAt = null, tour = null, why = {}, shown;
function start() {
  room = createRoom({ start: 21.25 * HOUR });
  room.advance(HOUR);                         // an hour of history, so the trends are not empty
  replayAt = null; why = {}; shown = {};
  say('');
}
let saying;
const say = text => { clearTimeout(saying); $('msg').textContent = text; saying = setTimeout(() => { $('msg').textContent = ''; }, 8000); };
const view = () => replayAt === null ? room.twin.view() : room.twin.frames[replayAt];

/* ---- the room, drawn in isometric projection ---- */
const S = 50, P = (x, y, z = 0) => [(x - y) * 0.866 * S, (x + y) * 0.5 * S - z * S];
const pts = list => list.map(p => P(...p).map(n => n.toFixed(1)).join()).join(' ');
const poly = (list, fill, extra = '') => `<polygon points="${pts(list)}" fill="${fill}" ${extra}/>`;
const box = (x, y, z, w, d, h, [top, left, right], extra = '') =>
  poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], left, extra) +
  poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], right, extra) +
  poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], top, extra);
const text = (x, y, z, cls, s, anchor = 'middle', id = '') => { const [a, b] = P(x, y, z); return `<text x="${a}" y="${b}" class="${cls}" text-anchor="${anchor}" ${id && `id="${id}"`}>${s}</text>`; };
const wood = ['#d9a873', '#b98451', '#a37142'], white = ['#fff', '#dfe4f1', '#c8d0e4'];

function drawRoom() {
  let tiles = '';
  for (let i = 1; i < 10; i++) tiles += `<polyline points="${pts([[i, 0], [i, 8]])}" fill="none" stroke="#c3cbe0"/>`;
  for (let i = 1; i < 8; i++) tiles += `<polyline points="${pts([[0, i], [10, i]])}" fill="none" stroke="#c3cbe0"/>`;
  const [fx, fy] = P(4.7, 3.4, 3.5), [rx, ry] = P(0, 0, 3.1);
  $('room').innerHTML =
    box(-0.15, -0.15, -0.25, 10.3, 8.3, 0.25, ['#d8deed', '#17245a', '#121c48']) + tiles +
    poly([[0, 0, 0], [0, 8, 0], [0, 8, 3.4], [0, 0, 3.4]], '#e9edf7') + poly([[0, 0, 0], [10, 0, 0], [10, 0, 3.4], [0, 0, 3.4]], '#f7f9fe') +
    poly([[0, 6.5, 0], [0, 7.7, 0], [0, 7.7, 2.4], [0, 6.5, 2.4]], '#b98451') + poly([[0, 7.4, 1.05], [0, 7.55, 1.05], [0, 7.55, 1.2], [0, 7.4, 1.2]], '#f4d9b4') +
    poly([[2.4, 0, 1.2], [5.6, 0, 1.2], [5.6, 0, 2.9], [2.4, 0, 2.9]], '#1b2a66') + poly([[3.95, 0, 1.2], [4.05, 0, 1.2], [4.05, 0, 2.9], [3.95, 0, 2.9]], '#fff') +
    `<circle cx="${P(4.9, 0, 2.45)[0]}" cy="${P(4.9, 0, 2.45)[1]}" r="11" fill="#f3efcf"/>` +
    // washroom
    poly([[7, 0], [10, 0], [10, 3], [7, 3]], '#b9c6e2', 'id="washfloor"') +
    box(8.2, 0.1, 0, 0.9, 0.35, 1.1, white) + box(8.3, 0.4, 0, 0.7, 0.75, 0.5, white) +
    `<polygon id="glow" points="${pts([[7, 0, 3.4], [10, 0, 3.4], [10, 3], [7, 3], [7, 0]])}" fill="#ffe9a3" opacity="0"/>` +
    // bed side of the room
    box(0.25, 2.1, 0, 0.8, 0.75, 0.8, wood) + box(0.45, 2.3, 0.8, 0.1, 0.4, 0.5, ['#141b3a', '#141b3a', '#4bb7d8']) +
    box(0.1, 3, 0, 0.18, 2.2, 1.5, ['#5f7fd0', '#3f5cb0', '#4a68bd']) +
    box(0.3, 3.05, 0.15, 4.1, 2.1, 0.4, ['#aab4cf', '#8793b5', '#75819f']) + box(0.3, 3.05, 0.55, 4.1, 2.1, 0.25, white) +
    box(0.45, 3.5, 0.8, 0.8, 1.2, 0.14, ['#fff', '#e6eaf5', '#d6ddee']) +
    `<g id="lying"></g><g id="back"></g>` +
    // washroom glass in front of anyone behind it
    `<g opacity=".34">${poly([[7, 0, 0], [7, 1.1, 0], [7, 1.1, 2.3], [7, 0, 2.3]], '#7fb6dd')}${poly([[7, 2.3, 0], [7, 3, 0], [7, 3, 2.3], [7, 2.3, 2.3]], '#7fb6dd')}${poly([[7, 3, 0], [10, 3, 0], [10, 3, 2.3], [7, 3, 2.3]], '#7fb6dd')}</g>` +
    `<polyline points="${pts([[7, 1.1, 0], [7, 1.1, 2.3], [7, 0, 2.3]])}" fill="none" stroke="#fff" stroke-width="2"/><polyline points="${pts([[7, 2.3, 0], [7, 2.3, 2.3], [7, 3, 2.3], [10, 3, 2.3], [10, 3, 0]])}" fill="none" stroke="#fff" stroke-width="2"/><polyline points="${pts([[7, 3, 0], [7, 3, 2.3]])}" stroke="#fff" stroke-width="2"/>` +
    `<g id="front"></g>` +
    // parallel bars for gait training
    [5.9, 6.9].map(y => `<g stroke="#52608c" stroke-width="5" stroke-linecap="round" fill="none">${[6.2, 9.2].map(x => `<polyline points="${pts([[x, y, 0], [x, y, 1]])}"/>`).join('')}<polyline points="${pts([[6, y, 1], [9.4, y, 1]])}" stroke="#d9a873" stroke-width="7"/></g>`).join('') +
    // ceiling fan, and the room sensor in the corner
    `<g transform="translate(${fx} ${fy})"><line y1="-34" y2="-4" stroke="#fff" stroke-width="3"/><g transform="scale(1 .42)"><g id="fan">${[0, 120, 240].map(a => `<rect x="-9" y="-78" width="18" height="70" rx="8" fill="#c9d3ee" transform="rotate(${a})"/>`).join('')}<circle r="80" fill="none"/></g></g><circle r="8" fill="#fff"/></g>` +
    `<circle cx="${rx}" cy="${ry}" r="12" fill="#fff" stroke="#8793b5" stroke-width="2"/><circle id="eye" cx="${rx}" cy="${ry}" r="5" fill="#1a8f5a"/>` +
    text(0, 0, 3.85, 'lab', 'Room sensor, no camera') +
    text(8.2, -0.2, 3.6, 'lab', 'Washroom', 'start') + text(8.2, -0.2, 3.25, 'lab2', '', 'start', 'lwash') +
    text(4.7, 3.4, 4.35, 'lab2', '', 'middle', 'lfan') +
    text(10.2, 6.6, -0.35, 'lab2', 'Parallel bars', 'start') + text(2.2, 8.3, -0.55, 'lab', 'Resident', 'end') + text(2.2, 8.3, -0.95, 'lab2', '', 'end', 'lbed');
}

const people = { resident: { skin: '#e0a47c', top: '#e8711c' }, nurse: { skin: '#c98d66', top: '#2aa3a0' } };
function figure(key, posture) {
  const { skin, top } = people[key];
  if (posture === 'floor') return `<g><circle class="ring" r="52" fill="none" stroke="#ff5a6b" stroke-width="7"/><ellipse rx="40" ry="17" fill="#00000030" cy="5"/><rect x="-26" y="-13" width="60" height="22" rx="11" fill="${top}" transform="rotate(14)"/><circle cx="-34" cy="-14" r="12" fill="${skin}"/></g>`;
  const h = posture === 'sitting' ? 34 : 58;
  return `<g><ellipse rx="19" ry="8" fill="#00000035"/>${h > 40 ? '<path d="M-6 -2V-28M6 -2V-28" stroke="#33406f" stroke-width="9" stroke-linecap="round"/>' : ''}<rect x="-14" y="${-h - 4}" width="28" height="40" rx="12" fill="${top}"/><circle cy="${-h - 15}" r="12" fill="${skin}"/>${key === 'nurse' ? `<rect x="-3" y="${-h + 5}" width="6" height="14" fill="#fff"/><rect x="-7" y="${-h + 9}" width="14" height="6" fill="#fff"/>` : ''}</g>`;
}
const pos = {};
function place(key, data, posture, snap) {
  let g = pos[key]?.g;
  if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); pos[key] = { g, x: data?.x, y: data?.y }; }
  const p = pos[key];
  if (!data || posture === 'lying') { g.remove(); p.x = undefined; return; }
  const k = snap || p.x === undefined ? 1 : 0.14 * Math.min(speed, 6);
  p.x = (p.x ?? data.x) + (data.x - (p.x ?? data.x)) * Math.min(1, k);
  p.y = (p.y ?? data.y) + (data.y - (p.y ?? data.y)) * Math.min(1, k);
  const layer = $(p.y < 3 ? 'back' : 'front');
  if (g.parentNode !== layer) layer.append(g);
  put(g, figure(key, posture));
  const [x, y] = P(p.x, p.y, posture === 'sitting' ? 0.45 : 0);
  g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
}
function scene(v, snap) {
  const { s } = v, r = s.radar;
  place('resident', r, r?.posture, snap);
  place('nurse', s.badge?.present ? s.badge : null, 'standing', snap);
  const [hx, hy] = P(0.95, 4.1, 1.12);
  put($('lying'), r?.posture === 'lying'
    ? box(1.35, 3.25, 0.8, 2.9, 1.75, 0.3, ['#e8711c', '#c95c10', '#b5520d']) + `<circle cx="${hx}" cy="${hy}" r="14" fill="#e0a47c"/>`
    : box(2.9, 3.25, 0.8, 1.35, 1.75, 0.16, ['#e8711c', '#c95c10', '#b5520d']));
  $('glow').setAttribute('opacity', s.light?.on ? 0.42 : 0);
  $('washfloor').setAttribute('fill', s.light?.on ? '#fff3c4' : '#8fa0c8');
  $('fan').setAttribute('class', s.fan?.on && !paused && replayAt === null ? 'spin' : '');
  $('eye').setAttribute('fill', r ? '#1a8f5a' : '#c2182b');
  $('lwash').textContent = s.light ? `Light ${s.light.on ? 'on' : 'off'}` : 'Light: no signal';
  $('lfan').textContent = s.fan ? `Fan ${s.fan.on ? 'on' : 'off'}` : 'Fan: no signal';
  $('lbed').textContent = where(s);
}
const where = s => {
  const r = s.radar;
  if (!r) return 'Position unknown';
  const wash = r.x > 7 && r.y < 3;
  return { lying: 'In bed', sitting: 'Sitting on the bed', floor: wash ? 'On the washroom floor' : 'On the floor' }[r.posture] || (wash ? 'In the washroom' : 'Up and walking');
};

/* ---- alerts ---- */
const stage = a => a.closedAt !== null ? 'Closed' : a.level === 'check' ? 'Check the sensor'
  : a.acceptedAt === null ? (a.escalatedAt ? 'Not answered, passed to the supervisor' : 'Waiting for a nurse to accept')
  : a.rule === 'fall' && a.endedAt === null ? 'Accepted, nurse on the way' : 'Accepted, waiting for the nurse to confirm';
function alertCards(v) {
  const list = [...v.alerts].sort((a, b) => (a.level === 'check') - (b.level === 'check') || b.id - a.id), live = replayAt === null;
  put($('alerts'), list.map(a => `<div class="alert ${a.level} ${a.level === 'urgent' && a.acceptedAt === null ? 'new' : ''}"><h3>${a.title}</h3><p>${a.detail}</p><p><b>${stage(a)}</b>. Raised at ${hm(a.raisedAt)}.</p>${why[a.id] && live ? `<p class="why">${why[a.id]}</p>` : ''}${live && a.level === 'urgent' ? `<div class="row">${a.acceptedAt === null ? `<button class="main" data-accept="${a.id}">Accept and send nurse</button>` : `<button class="main" data-confirm="${a.id}">Confirm resident helped</button><button data-false="${a.id}">Mark as false alert</button>`}</div>` : ''}</div>`).join('')
    || `<div class="calm"><h3>No open alerts</h3><p style="color:var(--soft)">${live ? 'Use the buttons under the room to start an event.' : 'Nothing was open at this moment.'}</p></div>`);
}
function accept(id) {
  if (room.twin.accept(id)) { room.sim.act('nurse'); say('The simulated nurse is on the way.'); }
}
function confirmAlert(id, falseAlert) {
  const res = room.twin.confirm(id, { falseAlert });
  why[id] = res.ok ? '' : res.why;
}

/* ---- panels ---- */
const ACTS = [['fall', 'Resident falls', 'The resident gets up and falls in the room.'], ['fallwash', 'Falls in washroom', 'The resident walks to the washroom and falls there.'], ['call', 'Presses nurse call', 'Nurse called from the bedside screen.'], ['washroom', 'Goes to washroom', 'The resident walks to the washroom and back.'], ['heat', 'Room gets warm', 'The room is warming up. Try a faster speed to see the fan start.']];
$('acts').insertAdjacentHTML('beforeend', ACTS.map(([k, n]) => `<button data-act="${k}">${n}</button>`).join(''));
function act(k) {
  back();
  if (room.sim.act(k)) return say(ACTS.find(a => a[0] === k)[2]);
  say({ call: 'The nurse has already been called.', heat: 'The room is already warm.' }[k] || 'The resident has to be back in bed first.');
}

const TRENDS = [['hr', 'Heart rate', 'beats per minute', 50, 120], ['resp', 'Breathing', 'breaths per minute', 8, 30], ['temp', 'Room temperature', '°C', 22, 30]];
$('trends').innerHTML = TRENDS.map(([k, n, u]) => `<div><header><h3>${n}</h3><span><b class="num" id="v-${k}"></b> ${u}</span></header><svg id="c-${k}" role="img" aria-label="${n} over the last hour"></svg><p id="h-${k}" style="color:var(--soft);font-size:15px;min-height:1.5em"></p></div>`).join('');
const hover = {};
function trends(v) {
  const rows = room.twin.history.filter(h => h.t <= v.t);
  for (const [k, , u, lo0, hi0] of TRENDS) {
    const svg = $('c-' + k), W = svg.clientWidth, H = 150, L = 30, B = 22, vals = rows.map(r => r[k]).filter(x => x !== null);
    if (!W) continue;
    const lo = Math.min(lo0, ...vals), hi = Math.max(hi0, ...vals), t1 = v.t, t0 = t1 - HOUR;
    const X = t => L + (t - t0) / HOUR * (W - L - 8), Y = n => 8 + (hi - n) / (hi - lo) * (H - B - 12);
    let d = '', pen = false;
    for (const r of rows) { if (r.t < t0 || r[k] === null) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(r.t).toFixed(1)} ${Y(r[k]).toFixed(1)}`; pen = true; }
    const near = hover[k] === undefined ? null : rows.filter(r => r.t >= t0).reduce((a, r) => !a || Math.abs(X(r.t) - hover[k]) < Math.abs(X(a.t) - hover[k]) ? r : a, null);
    put(svg, [lo, (lo + hi) / 2, hi].map(n => `<line x1="${L}" x2="${W - 8}" y1="${Y(n)}" y2="${Y(n)}" stroke="var(--rule)"/><text x="${L - 6}" y="${Y(n) + 5}" text-anchor="end" font-size="13" fill="var(--soft)">${Math.round(n)}</text>`).join('') +
      `<text x="${L}" y="${H - 4}" font-size="13" fill="var(--soft)">${hm(t0)}</text><text x="${W - 8}" y="${H - 4}" text-anchor="end" font-size="13" fill="var(--soft)">${hm(t1)}</text><path d="${d}" fill="none" stroke="var(--line)" stroke-width="2" stroke-linejoin="round"/>` +
      (near ? `<line x1="${X(near.t)}" x2="${X(near.t)}" y1="8" y2="${H - B}" stroke="var(--soft)"/>${near[k] === null ? '' : `<circle cx="${X(near.t)}" cy="${Y(near[k])}" r="5" fill="var(--line)" stroke="var(--bg)" stroke-width="2"/>`}` : ''));
    $('h-' + k).textContent = near ? `${hm(near.t)}: ${near[k] ?? 'no signal'}${near[k] === null ? '' : ' ' + u}` : '';
    $('v-' + k).textContent = (k === 'temp' ? v.s.climate?.temp.toFixed(1) : v.s.vitals?.[k]) ?? '–';
  }
  put($('ttable'), '<thead><tr><th>Time</th><th>Heart rate</th><th>Breathing</th><th>Room °C</th></tr></thead><tbody>' + rows.filter((r, i) => (rows.length - 1 - i) % 20 === 0).map(r => `<tr><td>${hm(r.t)}</td><td>${r.hr ?? 'no signal'}</td><td>${r.resp ?? 'no signal'}</td><td>${r.temp?.toFixed(1) ?? 'no signal'}</td></tr>`).reverse().join('') + '</tbody>');
}
for (const [k] of TRENDS) {
  const svg = $('c-' + k);
  svg.addEventListener('pointermove', e => { hover[k] = e.clientX - svg.getBoundingClientRect().left; });
  svg.addEventListener('pointerleave', () => { delete hover[k]; });
}

const secs = ms => { const s = Math.round(ms / SEC); return s < 90 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
function panels(v) {
  const { s } = v, tw = room.twin, live = replayAt === null, call = v.alerts.find(a => a.rule === 'call');
  $('clock').textContent = clock(v.t);
  $('mode').textContent = live ? (paused ? 'Room 1, simulated, paused' : 'Room 1, simulated') : 'Room 1, simulated, replay';
  alertCards(v);
  put($('now'), [['Resident', where(s)], ['Heart rate', s.vitals ? `${s.vitals.hr} bpm` : 'No signal'], ['Breathing', s.vitals ? `${s.vitals.resp} per min` : 'No signal'], ['Room', s.climate ? `${s.climate.temp.toFixed(1)} °C` : 'No signal'], ['Washroom light', s.light ? (s.light.on ? 'On' : 'Off') : 'No signal'], ['Room fan', s.fan ? (s.fan.on ? 'On' : 'Off') : 'No signal'], ['Nurse', s.badge ? (s.badge.present ? 'In the room' : 'Not in the room') : 'No signal']].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join(''));

  $('bedclock').textContent = $('phoneclock').textContent = hm(v.t);
  const pressed = !!s.call?.pressed;
  $('callbtn').disabled = pressed || !live || !s.call;
  $('callbtn').textContent = pressed ? 'Nurse called' : 'Call nurse';
  $('calltext').textContent = !s.call ? 'This screen is not connected.' : call?.acceptedAt ? 'A nurse has accepted and is coming to you.' : pressed ? 'Your call has reached the nurse station.' : 'Tap once if you need help.';
  put($('push'), v.alerts.filter(a => a.level === 'urgent').map(a => `<div class="push"><b>${a.title}</b><span>Room 1, ${hm(a.raisedAt)}. ${stage(a)}.</span>${live && a.acceptedAt === null ? `<button data-accept="${a.id}">Accept</button>` : ''}</div>`).join('') || '<p style="text-align:center;font-size:15px">No new alerts</p>');

  put($('auto'), [['light', 'Washroom light', `On when someone moves, off ${DEFAULTS.lightOffSec} seconds after the last movement.`], ['fan', 'Room fan', `On at ${DEFAULTS.fanOn} °C, off again at ${DEFAULTS.fanOff} °C.`]].map(([k, n, t]) => `<div><h3>${n}: ${s[k] ? (s[k].on ? 'on' : 'off') : 'no signal'}</h3><p>${t}</p><div class="seg" role="group" aria-label="${n}">${['auto', 'on', 'off'].map(m => `<button data-mode="${k}:${m}" aria-pressed="${tw.mode[k] === m}">${{ auto: 'Automatic', on: 'On', off: 'Off' }[m]}</button>`).join('')}</div></div>`).join(''));

  put($('hist'), tw.alerts.length ? '<thead><tr><th>Raised</th><th>Alert</th><th>Accepted after</th><th>Outcome</th></tr></thead><tbody>' + tw.alerts.slice(-6).reverse().map(a => `<tr><td>${clock(a.raisedAt)}</td><td>${a.title}</td><td>${a.level === 'check' ? 'Not needed' : a.acceptedAt === null ? 'Not yet' : secs(a.acceptedAt - a.raisedAt)}</td><td>${a.outcome ?? 'Open'}${a.escalatedAt ? ', supervisor told' : ''}</td></tr>`).join('') + '</tbody>' : '<tbody><tr><td>No alerts in this run yet.</td></tr></tbody>');
  put($('sensors'), '<tbody>' + Object.entries(SENSORS).map(([k, x]) => { const off = room.sim.unplugged.has(k); return `<tr><td>${x.name}</td><td>${tw.fresh(k) ? 'Reporting' : '<b>No signal</b>'}</td><td><button data-plug="${k}" aria-label="${off ? 'Reconnect' : 'Disconnect'} ${x.name}">${off ? 'Reconnect' : 'Disconnect'}</button></td></tr>`; }).join('') + '</tbody>');
  $('rej').textContent = tw.rejected;
  if ($('fd').open) $('feed').textContent = tw.feed.slice(-24).reverse().map(m => JSON.stringify(m)).join('\n');
  const rp = $('replay'); rp.max = tw.frames.length - 1; if (live) rp.value = rp.max;
  rp.setAttribute('aria-valuetext', clock(v.t));
  $('live').disabled = live;
  $('pause').textContent = paused ? 'Resume' : 'Pause';
  $('speed').value = speed;
  $('tour').textContent = tour ? 'Stop the walk-through' : 'Play the walk-through';
  trends(v);
}

/* ---- walk-through: the same buttons, pressed on a schedule ---- */
const openRule = r => room.twin.open().find(a => a.rule === r);
const inBed = () => room.sim.resident.posture === 'lying' && !room.sim.resident.queue.length;
const nurseGone = () => !room.sim.nurse.present;
const TOUR = [
  { say: 'Night at a rehab centre. Everything here is simulated: the resident, the nurse and the sensors.', hold: 6 },
  { say: 'The resident gets up and walks to the washroom.', do: () => room.sim.act('fallwash'), speed: 2, until: () => room.sim.light, hold: 1 },
  { say: 'The washroom light comes on by itself.', speed: 1, until: () => openRule('fall'), hold: 0 },
  { say: 'A fall. The twin alerts the nurse station and the staff phone, and says where.', speed: 1, hold: 6 },
  { say: 'The nurse accepts the alert and goes to the room.', do: () => accept(openRule('fall').id), speed: 3, until: inBed, hold: 2 },
  { say: 'The resident is back in bed. The alert stays open until a person confirms the response.', speed: 1, hold: 5 },
  { do: () => confirmAlert(openRule('fall').id), say: 'Confirmed and closed. The history keeps what happened, when, and how fast staff answered.', speed: 5, until: nurseGone, hold: 3 },
  { say: 'One tap on the bedside screen calls the nurse.', do: () => room.sim.act('call'), speed: 1, hold: 5 },
  { say: 'The nurse accepts, visits and confirms.', do: () => accept(openRule('call').id), speed: 4, until: nurseGone, hold: 0 },
  { do: () => { confirmAlert(openRule('call').id); room.sim.act('heat'); }, say: 'The room warms up. At 27 °C the fan starts by itself.', speed: 30, until: () => room.sim.fan, hold: 3 },
  { say: 'The room sensor loses its signal. The twin says so and does not guess where the resident is.', do: () => room.sim.unplug('radar'), speed: 1, until: () => openRule('silent-radar'), hold: 6 },
  { say: 'The signal is back. This is a software prototype on simulated data, not yet used with patients.', do: () => room.sim.plugIn('radar'), speed: 1, hold: 8 },
];
function tourStep(i) {
  const step = TOUR[i];
  if (!step) return stopTour();
  tour = { i, left: step.hold, waited: 0 };
  if (step.speed) speed = step.speed;
  step.do?.();
  $('cap').hidden = false; $('cap').textContent = step.say; say('');
}
function stopTour() { tour = null; speed = 1; $('cap').hidden = true; }
function tourTick(dt) {
  const step = TOUR[tour.i];
  if (step.until && !step.until()) { tour.waited += dt; if (tour.waited > 90) stopTour(); return; }
  tour.left -= dt;
  if (tour.left <= 0) tourStep(tour.i + 1);
}

/* ---- controls ---- */
const back = () => { replayAt = null; };
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  const byHand = d.act || d.accept || d.confirm || d.false || d.plug || d.mode || ['callbtn', 'pause', 'reset'].includes(b.id);
  if (byHand && tour) stopTour();
  if (d.act) act(d.act);
  else if (d.accept) accept(+d.accept);
  else if (d.confirm) confirmAlert(+d.confirm, false);
  else if (d.false) confirmAlert(+d.false, true);
  else if (d.plug) room.sim.unplugged.has(d.plug) ? room.sim.plugIn(d.plug) : room.sim.unplug(d.plug);
  else if (d.mode) { back(); room.twin.setMode(...d.mode.split(':')); }
  else if (b.id === 'callbtn') act('call');
  else if (b.id === 'pause') paused = !paused;
  else if (b.id === 'live') back();
  else if (b.id === 'reset') { start(); paused = false; speed = 1; }
  else if (b.id === 'tour') { if (tour) stopTour(); else { start(); paused = false; tourStep(0); $('cap').scrollIntoView({ block: 'nearest' }); } }
  panels(view());
});
$('speed').addEventListener('change', e => { if (tour) stopTour(); speed = +e.target.value; });
$('replay').addEventListener('input', e => { if (tour) stopTour(); const n = +e.target.value; replayAt = n >= +e.target.max ? null : n; panels(view()); });

/* ---- loop ---- */
let last = 0, owed = 0, painted = 0;
function advance(real) {                      // real seconds
  if (paused || replayAt !== null) return;
  owed += real * SEC * speed;
  const whole = Math.floor(owed / 250) * 250;
  if (whole) { room.advance(whole); owed -= whole; }
  if (tour) tourTick(real);
}
function frame(now) {
  const real = Math.min(0.25, (now - last) / 1000); last = now;
  advance(real);
  const v = view();
  scene(v, replayAt !== null);
  if (now - painted > 200) { painted = now; panels(v); }
  requestAnimationFrame(frame);
}
start(); drawRoom(); panels(view());
window.demo = { get room() { return room; }, get tour() { return tour; }, get speed() { return speed; }, advance, paint() { scene(view(), true); panels(view()); } };
requestAnimationFrame(frame);
}
