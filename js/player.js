// Phone screen for one player.
import * as N from './net.js';
import * as E from './engine.js';
import * as S from './stories.js';
import { mount, esc, timer, holdToReveal, on, PHASE_TITLE } from './ui.js';

let code, pid, room = null, lastKey = '', leave;
const stage = {}; // night stage per phase id: 'main' | 'sus' | 'done'

export function startPlayer(c, p, onLeave) {
  code = c; pid = p; leave = onLeave;
  N.watchPresence(code, pid);
  N.subscribe(code, (v) => { room = v; render(); });
  N.startTicker(code, () => room);
}

const nameOf = (g, p) => esc(g.names[p] ? g.names[p].name : '؟');

function header(me, g) {
  const t = g && g.phase && g.phase !== 'end' && g.endsAt ? timer(g.endsAt) : '';
  return `<header class="bar"><span class="me">${esc(me.name)}</span><span class="ph">${g && g.phase ? PHASE_TITLE[g.phase] : 'غرفة ' + code}</span>${t}</header>`;
}

function viewKey(g, me) {
  if (!g || !g.phase) {
    const ps = N.listPlayers(room);
    return JSON.stringify(['lobby', me.name, Object.values(ps).map((p) => [p.name, p.on])]);
  }
  if (!g.roles[pid]) return JSON.stringify(['wait', g.phase]);
  const base = [g.phase, g.ph, g.alive[pid]];
  if (g.phase === 'reveal') return JSON.stringify([...base, !!E.curReady(g)[pid]]);
  if (g.phase === 'night') {
    const mafia = g.roles[pid] === 'mafia';
    return JSON.stringify([...base, E.curActs(g)[pid], stage[g.ph], mafia ? E.mafiaPicks(g) : 0]);
  }
  if (g.phase === 'discuss') return JSON.stringify([...base, E.curReady(g)[pid], Object.keys(E.curReady(g)).length]);
  if (g.phase === 'vote') return JSON.stringify([...base, E.curVotes(g)[pid]]);
  return JSON.stringify(base);
}

function render() {
  if (!room || !room.meta) {
    mount(`<section class="screen center"><h2>الغرفة مش موجودة</h2><button class="btn" id="out">رجوع</button></section>`);
    on('#out', 'click', () => leave());
    return;
  }
  const me = N.listPlayers(room)[pid];
  if (!me) {
    lastKey = '';
    mount(`<section class="screen center"><h2>طلعت من الغرفة</h2><p class="muted">المضيف شالك من القائمة.</p><button class="btn" id="out">ادخل من جديد</button></section>`);
    on('#out', 'click', () => leave());
    return;
  }
  const g = room.game;
  const key = viewKey(g, me);
  if (key === lastKey) return;
  lastKey = key;
  const v = S.vx(me.g);

  if (!g || !g.phase) return lobby(me, v);
  if (!g.roles[pid]) {
    return mount(`${header(me, g)}<section class="screen center"><div class="big-icon">⏳</div><h2>اللعبة شغّالة</h2><p class="muted">${v('استنى', 'استني')} الجولة الجاية، رح تدخل معهم.</p></section>`);
  }
  ({ reveal, night, morning, discuss, vote, result, end })[g.phase](me, g, v);
}

function lobby(me, v) {
  const ps = Object.values(N.listPlayers(room));
  mount(`${header(me, null)}
  <section class="screen">
    <h1 class="title">مافيا</h1>
    <p class="lead">أهلاً ${esc(me.name)}! ${v('استنى', 'استني')} المضيف يبلّش اللعبة.</p>
    <h3>اللي دخلوا (${ps.length})</h3>
    <ul class="chips">${ps.map((p) => `<li class="${p.on ? '' : 'off'}">${esc(p.name)}</li>`).join('')}</ul>
  </section>`);
}

function reveal(me, g, v) {
  const role = g.roles[pid];
  const ready = !!E.curReady(g)[pid];
  const mates = role === 'mafia'
    ? E.allPids(g).filter((p) => p !== pid && g.roles[p] === 'mafia').map((p) => nameOf(g, p)) : [];
  mount(`${header(me, g)}
  <section class="screen center">
    <p class="lead">${v('اضغط مطوّل', 'اضغطي مطوّل')} على الكرت ${v('لتشوف', 'لتشوفي')} دورك. ${v('خبّي', 'خبّي')} الشاشة!</p>
    <div class="card" id="card">
      <div class="back"><div class="seal">؟</div><span>اضغط مطوّل</span></div>
      <div class="front">
        <div class="big-icon">${S.roleIcon[role]}</div>
        <h2 class="role ${role}">${S.roleName(role, me.g)}</h2>
        <p>${S.roleBlurb(role, me.g)}</p>
        ${mates.length ? `<p class="mates">جماعتك: <b>${mates.join('، ')}</b></p>` : ''}
        ${role === 'mafia' && !mates.length ? `<p class="mates">${v('إنتَ المافيا الوحيد', 'إنتِ المافيا الوحيدة')}.</p>` : ''}
      </div>
    </div>
    ${ready ? `<p class="muted">تمام ✔ ${v('استنى', 'استني')} الباقي…</p>`
      : `<button class="btn" id="ok" disabled>${v('شفت دوري', 'شفت دوري')} ✔</button>`}
  </section>`);
  const ok = document.getElementById('ok');
  holdToReveal(document.getElementById('card'), () => { if (ok) ok.disabled = false; });
  on('#ok', 'click', () => N.sendReady(code, g, pid));
}

function nameList(g, targets, selected, opts = {}) {
  const { tags = {}, disabled = [], locked = false } = opts;
  const all = E.alivePids(g).filter((p) => p !== pid || targets.includes(p));
  return `<div class="picks">${all.map((p) => {
    const ok = targets.includes(p) && !disabled.includes(p) && !locked;
    const tg = tags[p] ? `<span class="tags">${tags[p].map(esc).join(' ')}</span>` : '';
    return `<button class="pick ${p === selected ? 'sel' : ''}" data-t="${p}" ${ok ? '' : 'disabled'}>${nameOf(g, p)}${tg}</button>`;
  }).join('')}</div>`;
}

function night(me, g, v) {
  const role = g.roles[pid];
  if (!g.alive[pid]) {
    return mount(`${header(me, g)}<section class="screen night center"><div class="moon"></div><h2>الليل</h2><p class="muted">${v('إنتَ ميت', 'إنتِ ميتة')} 👻 ${v('خلّيك', 'خلّيكي')} ساكت لحد الصبح.</p></section>`);
  }
  const act = E.curActs(g)[pid] || {};
  let st = stage[g.ph] || (role === 'citizen' ? 'sus' : 'main');
  if (role === 'citizen' && st === 'main') st = 'sus';
  let body = '';
  if (st === 'main') {
    const q = { mafia: 'مين بدكم تقتلوا الليلة؟', doctor: `مين ${v('بدك', 'بدك')} تحمي الليلة؟`, detective: 'مين بدك تكشف الليلة؟' }[role];
    const targets = E.legalTargets(g, pid);
    let extra = '', tags = {}, locked = false;
    if (role === 'mafia') {
      const picks = E.mafiaPicks(g);
      for (const [m, t] of Object.entries(picks)) (tags[t] = tags[t] || []).push(m === pid ? 'إنت' : g.names[m].name);
      const mates = E.alivePids(g).filter((p) => g.roles[p] === 'mafia');
      const set = new Set(mates.map((m) => picks[m]));
      const agreed = set.size === 1 && !set.has(undefined);
      extra = mates.length > 1
        ? `<p class="status ${agreed ? 'good' : ''}">${agreed ? `✔ اتفقتوا على ${nameOf(g, picks[pid])}` : 'لسا ما اتفقتوا. انقلوا على نفس الاسم.'}</p>` : '';
    }
    if (role === 'detective' && act.t) {
      locked = true;
      const isM = g.roles[act.t] === 'mafia';
      extra = `<p class="status ${isM ? 'bad' : 'good'}">${nameOf(g, act.t)}: ${isM ? 'مافيا 🔪' : 'مش مافيا ✔'}</p>`;
    }
    if (role === 'doctor' && g.docLast && obj(g.alive)[g.docLast]) extra = `<p class="muted small">${nameOf(g, g.docLast)} ${v('حميته', 'حميتيه')} مبارح، ما بتقدر مرتين ورا بعض.</p>`;
    body = `<h2 class="q">${q}</h2>${extra}${nameList(g, targets, act.t, { tags, locked })}
      <button class="btn" id="next" ${act.t ? '' : 'disabled'}>التالي ←</button>`;
  } else if (st === 'sus') {
    body = `<h2 class="q">مين ${v('بتشك', 'بتشكّي')} فيه؟</h2>${nameList(g, E.legalTargets(g, pid, 'suspect'), act.s)}
      ${role !== 'citizen' ? '<button class="btn ghost" id="back">→ رجوع</button>' : ''}`;
  } else {
    let extra = '';
    if (role === 'mafia') {
      const picks = E.mafiaPicks(g);
      extra = `<p class="muted">اختيارات جماعتك: ${Object.entries(picks).map(([m, t]) => `${m === pid ? 'إنت' : nameOf(g, m)} ← ${nameOf(g, t)}`).join('، ') || '—'}</p>`;
    }
    body = `<div class="big-icon">🌙</div><h2>تمام ✔</h2><p class="muted">${v('استنى', 'استني')} لحد ما يطلع الصبح.</p>${extra}
      <button class="btn ghost" id="back">→ رجوع</button>`;
  }
  mount(`${header(me, g)}<section class="screen night">${body}</section>`);
  on('.pick', 'click', (el) => {
    const t = el.dataset.t;
    if (st === 'main') N.sendAct(code, g, pid, { t });
    else { stage[g.ph] = 'done'; N.sendAct(code, g, pid, { s: t }); }
  });
  on('#next', 'click', () => { stage[g.ph] = 'sus'; lastKey = ''; render(); });
  on('#back', 'click', () => { stage[g.ph] = role === 'citizen' ? 'sus' : 'main'; lastKey = ''; render(); });
}

const obj = (x) => x || {};

export function morningHtml(g) {
  const L = g.last || {};
  let head;
  if (L.victim && !L.saved) {
    const vv = S.vx(g.names[L.victim].g);
    head = `<h2 class="headline">${nameOf(g, L.victim)} ${vv('انقتل', 'انقتلت')} 💀</h2><p class="reveal-role">${S.wasRole(L.role, g.names[L.victim].g)}</p>`;
  } else if (L.saved) head = '<h2 class="headline good">في حدا نجا الليلة! 💉</h2>';
  else head = '<h2 class="headline">ما حدا انقتل الليلة</h2>';
  const sus = L.sus ? `<p class="sus">أكثر حدا انشكّ فيه الليلة: <b>${L.sus.map((p) => nameOf(g, p)).join(' و ')}</b></p>` : '';
  return `${head}<blockquote class="story">${esc(S.morningStory(L, g.names))}</blockquote>${sus}`;
}

function morning(me, g, v) {
  const dead = g.last && g.last.victim === pid && !g.last.saved;
  mount(`${header(me, g)}<section class="screen morning center"><div class="sun"></div>${morningHtml(g)}
    ${dead ? `<p class="status bad">${v('إنتَ انقتلت', 'إنتِ انقتلتي')}… من هلأ ${v('بتتفرج', 'بتتفرجي')} بس 👻</p>` : ''}</section>`);
}

function aliveChips(g) {
  return `<ul class="chips">${E.allPids(g).map((p) => `<li class="${g.alive[p] ? '' : 'dead'}">${nameOf(g, p)}</li>`).join('')}</ul>`;
}

function discuss(me, g, v) {
  const alive = E.alivePids(g);
  const readyN = alive.filter((p) => E.curReady(g)[p]).length;
  const mine = !!E.curReady(g)[pid];
  mount(`${header(me, g)}<section class="screen center">
    <h2>وقت النقاش 🗣️</h2>
    <p class="muted">مين المافيا؟ احكوا، اتهموا، دافعوا عن حالكم.</p>
    ${aliveChips(g)}
    ${g.alive[pid] ? `<button class="btn ${mine ? 'ghost' : ''}" id="ready" ${mine ? 'disabled' : ''}>${mine ? 'جاهز ✔' : 'جاهز للتصويت'}</button>` : `<p class="muted">${v('إنتَ ميت', 'إنتِ ميتة')}، ${v('بتتفرج', 'بتتفرجي')} بس 👻</p>`}
    <p class="muted small">جاهزين: ${readyN} من ${alive.length} (لما يجهز أكثر من النص بيبلش التصويت)</p>
  </section>`);
  on('#ready', 'click', () => N.sendReady(code, g, pid));
}

function vote(me, g, v) {
  if (!g.alive[pid]) {
    return mount(`${header(me, g)}<section class="screen center"><h2>التصويت شغّال 🗳️</h2><p class="muted">${v('إنتَ ميت', 'إنتِ ميتة')}، ${v('بتتفرج', 'بتتفرجي')} بس 👻</p></section>`);
  }
  const my = E.curVotes(g)[pid];
  const targets = E.legalTargets(g, pid);
  const q = g.cand ? 'إعادة تصويت بين المتعادلين:' : `مين ${v('بدك', 'بدك')} يطلع؟`;
  mount(`${header(me, g)}<section class="screen">
    <h2 class="q">${q}</h2>
    <div class="picks">${targets.map((p) => `<button class="pick ${my && my.t === p ? 'sel' : ''}" data-t="${p}">${nameOf(g, p)}</button>`).join('')}
      <button class="pick none ${my && my.t === 'none' ? 'sel' : ''}" data-t="none">ولا حدا</button></div>
    <p class="muted small">${my ? `${v('صوّتت', 'صوّتتي')} ✔ ${v('بتقدر', 'بتقدري')} ${v('تغيّر', 'تغيّري')} لحد ما يخلص الوقت.` : 'التصويت سرّي لحد ما يسكّر.'}</p>
  </section>`);
  on('.pick', 'click', (el) => N.sendVote(code, g, pid, el.dataset.t));
}

export function resultHtml(g) {
  const L = g.last || {};
  const line = S.voteLine(L, g.names, g.ph);
  const role = L.out ? `<p class="reveal-role">${S.wasRole(L.role, g.names[L.out].g)}</p>` : '';
  const rev = L.revote ? '<p class="status">تعادل! رح نعيد التصويت بين المتعادلين.</p>' : '';
  const votes = Object.entries(L.votes || {}).map(([a, t]) =>
    `<li><b>${nameOf(g, a)}</b> ← ${t === 'none' ? 'ولا حدا' : nameOf(g, t)}</li>`).join('');
  return `<h2 class="headline">${esc(line)}</h2>${role}${rev}<h3>مين صوّت لمين</h3><ul class="votes">${votes || '<li>ما حدا صوّت</li>'}</ul>`;
}

function result(me, g) {
  mount(`${header(me, g)}<section class="screen center">${resultHtml(g)}</section>`);
}

export function endHtml(g) {
  const win = g.winner === 'mafia' ? 'المافيا فازوا 🔪' : 'أهل البلد فازوا 🏠';
  const order = E.allPids(g).sort((a, b) => (g.roles[a] === 'mafia' ? -1 : 0) - (g.roles[b] === 'mafia' ? -1 : 0));
  return `<h1 class="title ${g.winner}">${win}</h1><ul class="roles">${order.map((p) =>
    `<li class="${g.alive[p] ? '' : 'dead'} ${g.roles[p]}"><span>${nameOf(g, p)}</span><span>${S.roleIcon[g.roles[p]]} ${S.roleName(g.roles[p], g.names[p].g)}</span></li>`).join('')}</ul>`;
}

function end(me, g, v) {
  const mine = g.roles[pid] === 'mafia' ? 'mafia' : 'town';
  mount(`${header(me, g)}<section class="screen center">
    <p class="status ${mine === g.winner ? 'good' : 'bad'}">${mine === g.winner ? v('فزت! 🎉', 'فزتي! 🎉') : v('خسرت 😅', 'خسرتي 😅')}</p>
    ${endHtml(g)}<p class="muted">${v('استنى', 'استني')} المضيف يبلّش جولة جديدة.</p></section>`);
}
