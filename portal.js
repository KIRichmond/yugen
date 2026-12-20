'use strict';
// Yugen client page. Your private key comes from the link and is kept on this phone only.
// Everything from the server is shown with textContent, never inserted as HTML.
const API = (window.YUGEN_API || '').replace(/\/+$/, '');
const $app = document.getElementById('app');
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MEALS = { morning: 'On waking', breakfast: 'Breakfast', 'mid-morning': 'Mid morning', lunch: 'Lunch', afternoon: 'Afternoon', dinner: 'Dinner', evening: 'Evening' };
let TOKEN = '', D = null, tab = 'plan';

function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const todayIdx = () => (new Date().getDay() + 6) % 7;
const sameDay = iso => new Date(iso).toDateString() === new Date().toDateString();
const message = t => $app.replaceChildren(h('div', { class: 'msgbox' }, h('div', { class: 'brand' }, 'Yūgen'), h('p', {}, t)));

async function call(path, method, body) {
  const r = await fetch(API + path, { method: method || 'GET', headers: Object.assign({ 'X-Portal-Token': TOKEN }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) { const e = new Error('invalid'); e.invalid = true; throw e; }
  if (!r.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
const load = async () => { D = await call('/api/portal'); };

async function boot() {
  const fromUrl = location.hash.slice(1);
  if (fromUrl) { localStorage.setItem('yp', fromUrl); history.replaceState(null, '', location.pathname + location.search); }
  TOKEN = localStorage.getItem('yp') || '';
  if (!TOKEN) return message('Open the private link your practitioner sent you.');
  try { await load(); render(); notifyOnce(reminderItems(D)); } catch (e) {
    if (e.invalid) { localStorage.removeItem('yp'); message('This link is no longer valid. Please ask Yūgen for a new one.'); }
    else message('Cannot reach the server right now. Please try again in a moment.');
  }
}

function render() {
  const tabs = [['plan', 'My plan'], ['workout', 'Workout'], ['food', 'Food'], ['checkin', 'Check in']];
  const body = h('div', { class: 'body' });
  $app.replaceChildren(h('header', {}, h('div', { class: 'brand' }, 'Yūgen'), h('div', { class: 'who' }, D.name + ' · week ' + D.week)),
    h('nav', { class: 'tabs' }, ...tabs.map(([k, l]) => h('button', { class: 'tab' + (k === tab ? ' on' : ''), onclick: () => { tab = k; render(); } }, l))), body,
    h('footer', {}, 'Your information is kept on Yūgen\'s own server and shared with no one. You can ask for it to be deleted at any time. This is not medical advice. If you feel unwell, stop and speak to your doctor.'));
  reminderBanner(body);
  ({ plan: viewPlan, workout: viewWorkout, food: viewFood, checkin: viewCheckin })[tab](body);
}

function viewPlan(b) {
  const p = D.plan || {};
  const sec = (title, text, cls) => text ? h('section', { class: 'card ' + (cls || '') }, h('h3', {}, title), h('p', { class: 'pre' }, text)) : null;
  const parts = [sec('This week\'s focus', p.weekly, 'focus'), sec('Morning routine', p.morning), sec('Nutrition', p.nutrition), sec('Mind work', p.mind)].filter(Boolean);
  b.append(...(parts.length ? parts : [h('p', { class: 'soft' }, 'Your plan is being prepared. Please check back soon.')]));
}

function viewWorkout(b) {
  const w = D.workout || {}, days = w.days || [], unlocked = !!w.unlocked, t = todayIdx();
  const done = new Set(D.logs.filter(l => l.kind === 'exercise' && l.week === D.week).map(l => l.day + ':' + l.ex_index));
  const items = [];
  for (let d = 0; d < 7; d++) (days[d] || []).forEach((ex, i) => items.push({ d, i, ex, done: done.has(d + ':' + i) }));
  if (!items.length) return b.append(h('p', { class: 'soft' }, 'No exercises have been set yet.'));
  const open = items.find(x => !x.done && x.d <= t);
  b.append(h('p', { class: 'soft progress' }, items.filter(x => x.done).length + ' of ' + items.length + ' done this week'));
  for (let d = 0; d < 7; d++) {
    const list = items.filter(x => x.d === d); if (!list.length) continue;
    b.append(h('section', { class: 'card' + (d === t ? ' today' : '') }, h('h3', {}, DAYS[d] + (d === t ? ' · today' : '')), ...list.map(x => {
      let state;
      if (x.done) state = h('span', { class: 'ok' }, 'Done');
      else if (!unlocked && x.d > t) state = h('span', { class: 'soft locked' }, 'Opens ' + DAYS[x.d]);
      else if (!unlocked && x !== open) state = h('span', { class: 'soft locked' }, 'Finish the one before first');
      else state = h('button', { class: 'startex', onclick: () => openTimer(x) }, 'Start');
      return h('div', { class: 'ex' }, h('div', {}, h('strong', {}, x.ex.name), h('div', { class: 'soft' }, x.ex.duration + ' min' + (x.ex.sets ? ' · ' + x.ex.sets + ' sets' : '') + (x.ex.notes ? ' · ' + x.ex.notes : ''))), state);
    })));
  }
}

function openTimer(x) {
  const total = Math.max(1, Number(x.ex.duration) || 1) * 60000;
  let remaining = total, endAt = 0, iv = 0, finished = false;
  const time = h('div', { class: 'clock' }, '');
  const barIn = h('div', { class: 'barin' });
  const msg = h('p', { class: 'soft' }, x.ex.notes || '');
  const startBtn = h('button', { class: 'tstart' }, 'Start');
  const doneBtn = h('button', { class: 'go tdone', disabled: true }, 'Mark complete');
  const overlay = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('h3', {}, x.ex.name), msg, time, h('div', { class: 'barout' }, barIn), startBtn, doneBtn, h('p', {}, h('button', { class: 'ghost tclose', onclick: () => close() }, 'Close'))));
  const close = () => { clearInterval(iv); overlay.remove(); };
  const draw = () => { const s = Math.ceil(remaining / 1000); time.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); barIn.style.width = (100 - remaining / total * 100) + '%'; };
  const tick = () => { remaining = Math.max(0, endAt - Date.now()); draw(); if (remaining <= 0) { clearInterval(iv); iv = 0; finished = true; startBtn.textContent = 'Finished'; startBtn.disabled = true; doneBtn.disabled = false; } };
  startBtn.addEventListener('click', () => {
    if (finished) return;
    if (iv) { remaining = Math.max(0, endAt - Date.now()); clearInterval(iv); iv = 0; startBtn.textContent = 'Resume'; return; }
    endAt = Date.now() + remaining; iv = setInterval(tick, 250); startBtn.textContent = 'Pause';
  });
  doneBtn.addEventListener('click', async () => {
    doneBtn.disabled = true;
    try {
      await call('/api/portal/log', 'POST', { kind: 'exercise', data: { name: x.ex.name, day: x.d, ex_index: x.i, duration: x.ex.duration, sets: x.ex.sets || 0, time_taken_s: Math.round((total - remaining) / 1000) } });
      close(); await load(); render();
    } catch (e) { doneBtn.disabled = false; msg.textContent = e.message; }
  });
  draw(); document.body.append(overlay);
}

function viewFood(b) {
  const n = D.nutrition || {}, target = n.calorieTarget || 0;
  const todays = D.logs.filter(l => l.kind === 'meal' && sameDay(l.created_at));
  const total = todays.reduce((s, l) => s + (l.cals || 0), 0), over = target && total > target;
  const name = h('input', { placeholder: 'What did you eat?', class: 'mname' });
  const cals = h('input', { type: 'number', min: 0, placeholder: 'Calories', class: 'mcals' });
  const msg = h('p', { class: 'soft' });
  const bar = h('div', { class: 'bar2' + (over ? ' over' : '') }, h('div', {})); bar.firstChild.style.width = Math.min(100, target ? total / target * 100 : 0) + '%';
  const guide = (n.meals || []).length ? h('section', { class: 'card' }, h('h3', {}, 'Your guidance'), ...(n.meals || []).map(m => h('p', { class: 'pre' }, (MEALS[m.time] || m.time) + ': ' + m.content + (m.cals ? ' (about ' + m.cals + ' kcal)' : '')))) : null;
  b.append(...[guide,
    h('section', { class: 'card' }, h('h3', {}, 'Today'), h('p', { class: 'totals' }, total + (target ? ' of ' + target : '') + ' calories'), target ? bar : null,
      over ? h('p', { class: 'err overmsg' }, 'You are over today\'s target by ' + (total - target) + ' calories.') : null,
      ...todays.map(l => h('p', { class: 'soft' }, l.name + (l.cals ? ' · ' + l.cals + ' kcal' : ''))),
      h('div', { class: 'row2' }, name, cals), h('button', { class: 'logmeal', onclick: async () => { if (!name.value.trim()) { msg.textContent = 'Say what you ate.'; return; } try { await call('/api/portal/log', 'POST', { kind: 'meal', data: { name: name.value, cals: Number(cals.value) || 0 } }); await load(); render(); } catch (e) { msg.textContent = e.message; } } }, 'Log it'), msg)].filter(Boolean));
}

function viewCheckin(b) {
  const last = D.logs.find(l => l.kind === 'checkin');
  const next = last ? new Date(new Date(last.created_at).getTime() + 6 * 864e5) : null;
  if (next && next > new Date()) return b.append(h('section', { class: 'card' }, h('h3', {}, 'Checked in'), h('p', {}, 'Thank you. Your next check in opens on ' + next.toLocaleDateString() + '.')));
  const vals = { movement: 0, energy: 0, clarity: 0, diet: 0 };
  const rows = [['movement', 'Movement this week'], ['energy', 'Energy'], ['clarity', 'Mental clarity'], ['diet', 'How well you kept to your food plan']];
  const notes = h('textarea', { rows: 4, placeholder: 'How did the week feel? What worked, what did not?', class: 'cnotes' });
  const msg = h('p', { class: 'err' });
  b.append(h('section', { class: 'card' }, h('h3', {}, 'Weekly check in'),
    ...rows.map(([k, l]) => { const btns = [1, 2, 3, 4, 5].map(n => h('button', { class: 'rate r-' + k, onclick: () => { vals[k] = n; btns.forEach((x, i) => x.classList.toggle('on', i + 1 === n)); } }, String(n))); return h('div', { class: 'rrow' }, h('div', {}, l), h('div', { class: 'rbtns' }, ...btns)); }),
    notes, h('p', {}, h('button', { class: 'sendcheck', onclick: async () => {
      if (Object.values(vals).some(v => !v)) { msg.textContent = 'Please rate all four.'; return; }
      try { await call('/api/portal/log', 'POST', { kind: 'checkin', data: Object.assign({ notes: notes.value }, vals) }); await load(); tab = 'plan'; render(); } catch (e) { msg.textContent = e.message; }
    } }, 'Send check in')), msg));
}

// Reminders: work out what is outstanding from the client's own data (no outside service).
function reminderItems(data, now) {
  now = now || new Date();
  const out = [], t = (now.getDay() + 6) % 7;
  const today = (((data.workout || {}).days || [])[t]) || [];
  const logs = data.logs || [];
  const doneToday = logs.filter(l => l.kind === 'exercise' && l.day === t && new Date(l.created_at).toDateString() === now.toDateString()).length;
  if (today.length && doneToday < today.length) out.push({ kind: 'workout', text: "Today's workout is waiting: " + (today.length - doneToday) + ' of ' + today.length + ' still to do.' });
  const last = logs.find(l => l.kind === 'checkin');
  const since = new Date(last ? last.created_at : data.created_at);
  if (now - since >= 6 * 864e5) out.push({ kind: 'checkin', text: 'Your weekly check in is due. It takes a minute.' });
  return out;
}
window.reminderItems = reminderItems;
function reminderBanner(body) {
  const items = reminderItems(D);
  const canAsk = ('Notification' in window) && Notification.permission === 'default';
  if (!items.length && !canAsk) return;
  const box = h('section', { class: 'card focus remind' });
  items.forEach(it => box.append(h('p', {}, it.text, ' ', h('button', { class: 'open', onclick: () => { tab = it.kind === 'workout' ? 'workout' : 'checkin'; render(); } }, 'Open'))));
  if (canAsk) box.append(h('button', { class: 'ghost allow', onclick: () => Notification.requestPermission().then(() => render()) }, 'Turn on phone reminders'));
  body.append(box);
}
function notifyOnce(items) {
  if (!items.length || !('Notification' in window) || Notification.permission !== 'granted') return;
  const day = new Date().toDateString();
  if (localStorage.getItem('ynotif') === day) return;
  localStorage.setItem('ynotif', day);
  new Notification('Yūgen', { body: items[0].text });
}

boot();
