// Laptop screen: the narrator everyone can see. Plays all sounds.
import * as N from './net.js';
import * as E from './engine.js';
import * as SND from './sound.js';
import { mount, esc, timer, on, PHASE_TITLE } from './ui.js';
import { morningHtml, resultHtml, endHtml } from './player.js';

let code, room = null, lastKey = '', lastPh = 0, soundOn = false, error = '';

export function startHost(c) {
  code = c;
  N.subscribe(code, (v) => { room = v; render(); });
  N.startTicker(code, () => room);
  document.addEventListener('pointerdown', () => { SND.unlock(); soundOn = true; document.querySelectorAll('.sound-hint').forEach((e) => e.remove()); });
}

export const joinUrl = () => `${location.origin}${location.pathname}?room=${code}`;

function qrSvg(text) {
  if (!window.qrcode) return '';
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}

function counts() {
  const n = Object.keys(N.listPlayers(room)).length;
  return room.meta.counts || E.suggestRoles(Math.max(n, 4));
}

function viewKey(g) {
  if (!g || !g.phase) return JSON.stringify(['lobby', room.players, room.meta, error]);
  const done = g.phase === 'night' || g.phase === 'vote' || g.phase === 'reveal'
    ? E.alivePids(g).filter((p) => E.isDone(g, p)).length : 0;
  const ready = g.phase === 'discuss' ? Object.keys(E.curReady(g)).length : 0;
  return JSON.stringify([g.phase, g.ph, done, ready, Object.values(room.players || {}).map((p) => p.on)]);
}

function phaseSound(g) {
  if (!g || !g.phase || g.ph === lastPh) return;
  const first = lastPh === 0;
  lastPh = g.ph;
  if (first) return;
  if (g.phase === 'reveal') SND.sting();
  if (g.phase === 'night') SND.nightFalls();
  if (g.phase === 'morning') {
    if (g.last && g.last.victim && !g.last.saved) { SND.gunshot(); setTimeout(SND.morning, 1600); } else SND.morning();
  }
  if (g.phase === 'result' && g.last && g.last.out) SND.gunshot();
  if (g.phase === 'end') SND.fanfare(g.winner === 'town');
}

function frame(g, inner) {
  const t = g && g.phase && g.phase !== 'end' && g.endsAt ? timer(g.endsAt) : '';
  const skip = g && g.phase && !['end'].includes(g.phase)
    ? `<button class="btn ghost small" id="skip">${g.phase === 'discuss' ? 'يلا نصوّت ←' : 'تخطّي ←'}</button>` : '';
  return `<div class="host">
    <header class="hbar"><span class="logo">مافيا</span><span class="ph">${g && g.phase ? PHASE_TITLE[g.phase] : 'غرفة الانتظار'}</span>${t}
      <span class="code">الكود: <b>${code}</b></span></header>
    ${soundOn ? '' : '<div class="sound-hint">🔊 اكبس أي مكان على الشاشة لتشغيل الصوت</div>'}
    <main class="hmain">${inner}</main>
    <footer class="hfoot">${skip}<span class="muted small">${esc(joinUrl())}</span></footer></div>`;
}

function render() {
  if (!room || !room.meta) return mount('<section class="screen center"><h2>جاري التحميل…</h2></section>');
  const g = room.game;
  phaseSound(g);
  const key = viewKey(g);
  if (key === lastKey) return;
  lastKey = key;
  if (!g || !g.phase) return lobby();
  const alive = E.alivePids(g);
  const doneN = alive.filter((p) => E.isDone(g, p)).length;
  let inner = '';
  switch (g.phase) {
    case 'reveal': {
      const all = E.allPids(g);
      inner = `<div class="center"><div class="big-icon">🃏</div><h1 class="title">كل واحد يشوف دوره</h1>
        <p class="lead">اضغطوا مطوّل على الكرت بالموبايل، وخبّوا الشاشة عن اللي جنبكم.</p>
        <p class="progress">${all.filter((p) => E.isDone(g, p)).length} / ${all.length} جاهزين</p></div>`;
      break;
    }
    case 'night':
      inner = `<div class="center night"><div class="moon"></div><h1 class="title">نزل الليل…</h1>
        <p class="lead">كل واحد على موبايله. ولا كلمة، ولا نظرة.</p><p class="progress">${doneN} / ${alive.length} خلّصوا</p></div>`;
      break;
    case 'morning':
      inner = `<div class="center morning"><div class="sun"></div>${morningHtml(g)}</div>`;
      break;
    case 'discuss': {
      const readyN = alive.filter((p) => E.curReady(g)[p]).length;
      inner = `<div class="center"><h1 class="title">مين المافيا؟ 🗣️</h1><p class="lead">احكوا واتهموا ودافعوا عن حالكم.</p>
        <div class="bigtimer" data-ends="${g.endsAt}">--:--</div>
        <ul class="chips big">${E.allPids(g).map((p) => `<li class="${g.alive[p] ? '' : 'dead'}">${esc(g.names[p].name)}</li>`).join('')}</ul>
        <p class="progress">جاهزين للتصويت: ${readyN} / ${alive.length}</p></div>`;
      break;
    }
    case 'vote':
      inner = `<div class="center"><h1 class="title">${g.cand ? 'إعادة تصويت 🗳️' : 'صوّتوا 🗳️'}</h1>
        ${g.cand ? `<p class="lead">بين: ${Object.keys(g.cand).map((p) => esc(g.names[p].name)).join(' و ')}</p>` : '<p class="lead">كل واحد يصوّت من موبايله. التصويت سرّي لحد ما يسكّر.</p>'}
        <div class="bigtimer" data-ends="${g.endsAt}">--:--</div><p class="progress">${doneN} / ${alive.length} صوّتوا</p></div>`;
      break;
    case 'result':
      inner = `<div class="center">${resultHtml(g)}</div>`;
      break;
    case 'end':
      inner = `<div class="center">${endHtml(g)}<button class="btn big" id="again">جولة جديدة ↺</button></div>`;
      break;
  }
  mount(frame(g, inner));
  on('#skip', 'click', () => N.skipPhase(code, g));
  on('#again', 'click', () => N.backToLobby(code));
}

function lobby() {
  const ps = Object.entries(N.listPlayers(room)).sort((a, b) => a[1].at - b[1].at);
  const n = ps.length;
  const c = counts();
  const s = { ...E.DEFAULT_SETTINGS, ...(room.meta.settings || {}) };
  const ok = E.validRoles(n, c);
  const citizens = n - c.mafia - c.doctor - c.detective;
  const stepper = (k, label, min, max) => `<div class="stepper"><span>${label}</span>
    <button class="sbtn" data-k="${k}" data-d="-1" ${c[k] <= min ? 'disabled' : ''}>−</button><b>${c[k]}</b>
    <button class="sbtn" data-k="${k}" data-d="1" ${c[k] >= max ? 'disabled' : ''}>+</button></div>`;
  const opt = (k, vals, fmtv) => `<select data-set="${k}">${vals.map((x) => `<option value="${x}" ${String(s[k]) === String(x) ? 'selected' : ''}>${fmtv(x)}</option>`).join('')}</select>`;
  mount(frame(null, `<div class="lobby">
    <div class="join">
      <div class="qr">${qrSvg(joinUrl())}</div>
      <p class="muted">امسحوا الكود أو افتحوا الرابط واكتبوا:</p>
      <div class="roomcode">${code}</div>
    </div>
    <div class="side">
      <h2>اللاعبين (${n})</h2>
      <ul class="plist">${ps.map(([p, v]) => `<li class="${v.on ? '' : 'off'}"><span class="dot"></span>${esc(v.name)}<button class="x" data-rm="${p}" title="شيل">×</button></li>`).join('') || '<li class="muted">لسا ما حدا دخل…</li>'}</ul>
      <h2>الأدوار ${room.meta.counts ? '<button class="link" id="auto">تلقائي</button>' : '<span class="muted small">(تلقائي)</span>'}</h2>
      ${stepper('mafia', '🔪 مافيا', 1, Math.max(1, Math.ceil(n / 2) - 1))}
      ${stepper('doctor', '💉 دكتور', 0, 1)}
      ${stepper('detective', '🕵️ محقق', 0, 1)}
      <div class="stepper"><span>🏠 مواطنين</span><b>${Math.max(0, citizens)}</b></div>
      <h2>الإعدادات</h2>
      <div class="settings">
        <label>النقاش ${opt('discuss', [60, 90, 120, 150, 180, 240, 300], (x) => `${x / 60} د`)}</label>
        <label>أطول ليل ${opt('nightMax', [45, 60, 90], (x) => `${x} ث`)}</label>
        <label>التصويت ${opt('vote', [30, 45, 60, 90], (x) => `${x} ث`)}</label>
        <label>التعادل <select data-set="tie"><option value="revote" ${s.tie === 'revote' ? 'selected' : ''}>إعادة تصويت مرة</option><option value="none" ${s.tie === 'none' ? 'selected' : ''}>ما حدا بيطلع</option></select></label>
      </div>
      ${error ? `<p class="status bad">${esc(error)}</p>` : ''}
      <button class="btn big" id="start" ${n >= 4 && ok ? '' : 'disabled'}>ابدأ اللعبة ▶</button>
      ${n < 4 ? '<p class="muted small">لازم 4 لاعبين على الأقل.</p>' : (!ok ? '<p class="status bad">عدد الأدوار مش زابط.</p>' : '')}
    </div></div>`));
  on('.sbtn', 'click', (el) => {
    const nc = { ...c, [el.dataset.k]: c[el.dataset.k] + Number(el.dataset.d) };
    N.setCounts(code, nc);
  });
  on('#auto', 'click', () => N.setCounts(code, null));
  on('[data-set]', 'change', (el) => {
    const k = el.dataset.set;
    N.setSettings(code, { [k]: k === 'tie' ? el.value : Number(el.value) });
  });
  on('[data-rm]', 'click', (el) => N.removePlayer(code, el.dataset.rm));
  on('#start', 'click', async () => {
    error = '';
    const res = await N.startGame(code);
    if (res.error) { error = 'عدد الأدوار مش زابط.'; lastKey = ''; render(); }
  });
}
