// Pure game rules. No Firebase, no DOM: imported by browser and Node tests.

export const DUR = { reveal: 60000, morning: 14000, result: 14000 };
export const DEFAULT_SETTINGS = { nightMin: 25, nightMax: 60, discuss: 150, vote: 45, tie: 'revote' };
const GRACE_NIGHT = 3000;
const GRACE_VOTE = 2000;

export function suggestRoles(n) {
  const mafia = n <= 6 ? 1 : n <= 9 ? 2 : n <= 12 ? 3 : Math.round(n / 4);
  return { mafia, doctor: 1, detective: 1 };
}

export function validRoles(n, c) {
  return n >= 4 && c.mafia >= 1 && c.mafia * 2 < n &&
    [0, 1].includes(c.doctor) && [0, 1].includes(c.detective) &&
    c.mafia + c.doctor + c.detective <= n;
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const obj = (x) => x || {};

export function newGame(players, counts, settings, now, rng = Math.random) {
  const pids = shuffle(Object.keys(players), rng);
  const roles = {}, alive = {}, names = {};
  let i = 0;
  for (const p of pids) {
    let r = 'citizen';
    if (i < counts.mafia) r = 'mafia';
    else if (i < counts.mafia + counts.doctor) r = 'doctor';
    else if (i < counts.mafia + counts.doctor + counts.detective) r = 'detective';
    roles[p] = r; alive[p] = true;
    names[p] = { name: players[p].name, g: players[p].g || 'm' };
    i++;
  }
  return {
    phase: 'reveal', ph: 1, round: 0, startedAt: now, endsAt: now + DUR.reveal,
    names, roles, alive, settings: { ...DEFAULT_SETTINGS, ...obj(settings) },
    docLast: '', revoted: false,
  };
}

export const allPids = (g) => Object.keys(obj(g.roles));
export const alivePids = (g) => allPids(g).filter((p) => obj(g.alive)[p]);
const curMap = (g, key) => {
  const out = {};
  for (const [p, v] of Object.entries(obj(g[key]))) if (v && v.ph === g.ph) out[p] = v;
  return out;
};
export const curActs = (g) => curMap(g, 'acts');
export const curVotes = (g) => curMap(g, 'votes');
export const curReady = (g) => curMap(g, 'ready');

export function legalTargets(g, pid, kind = 'main') {
  const alive = alivePids(g);
  if (g.phase === 'vote') {
    const pool = g.cand ? Object.keys(g.cand).filter((p) => obj(g.alive)[p]) : alive;
    return pool.filter((p) => p !== pid);
  }
  if (kind === 'suspect') return alive.filter((p) => p !== pid);
  const role = g.roles[pid];
  if (role === 'mafia') return alive.filter((p) => g.roles[p] !== 'mafia');
  if (role === 'doctor') return alive.filter((p) => p !== g.docLast);
  return alive.filter((p) => p !== pid);
}

export function isDone(g, pid) {
  if (g.phase === 'reveal') return !!curReady(g)[pid];
  if (g.phase === 'vote') return !!curVotes(g)[pid];
  if (g.phase === 'night') {
    const a = curActs(g)[pid];
    if (!a) return false;
    return g.roles[pid] === 'citizen' ? !!a.s : !!(a.t && a.s);
  }
  return true;
}

function lastAt(map) {
  let m = 0;
  for (const v of Object.values(map)) if (v.at > m) m = v.at;
  return m;
}

export function mafiaPicks(g) {
  const acts = curActs(g);
  const picks = {};
  for (const m of alivePids(g)) {
    if (g.roles[m] !== 'mafia') continue;
    const t = acts[m] && acts[m].t;
    if (t && obj(g.alive)[t] && g.roles[t] !== 'mafia') picks[m] = t;
  }
  return picks;
}

export function shouldAdvance(g, online, now) {
  if (!g || !g.phase || g.phase === 'end') return false;
  if (g.skip === g.ph) return true;
  if (now >= g.endsAt) return true;
  const on = (p) => !online || online[p] !== false;
  if (g.phase === 'reveal') {
    const rel = allPids(g).filter(on);
    return rel.length > 0 && rel.every((p) => isDone(g, p));
  }
  if (g.phase === 'night') {
    if (now < g.startedAt + g.settings.nightMin * 1000) return false;
    const rel = alivePids(g).filter(on);
    if (!rel.every((p) => isDone(g, p))) return false;
    const mafiaOn = rel.filter((p) => g.roles[p] === 'mafia');
    const picks = mafiaPicks(g);
    const targets = new Set(mafiaOn.map((m) => picks[m]));
    if (mafiaOn.length && (targets.size !== 1 || targets.has(undefined))) return false;
    return now >= lastAt(curActs(g)) + GRACE_NIGHT;
  }
  if (g.phase === 'discuss') {
    const alive = alivePids(g);
    const ready = alive.filter((p) => curReady(g)[p]).length;
    return ready * 2 > alive.length;
  }
  if (g.phase === 'vote') {
    const rel = alivePids(g).filter(on);
    return rel.length > 0 && rel.every((p) => isDone(g, p)) && now >= lastAt(curVotes(g)) + GRACE_VOTE;
  }
  return false;
}

export function checkWinner(g) {
  const alive = alivePids(g);
  const m = alive.filter((p) => g.roles[p] === 'mafia').length;
  if (m === 0) return 'town';
  if (m >= alive.length - m) return 'mafia';
  return null;
}

function topOf(tally) {
  let max = 0, top = [];
  for (const [k, n] of Object.entries(tally)) {
    if (n > max) { max = n; top = [k]; } else if (n === max) top.push(k);
  }
  return { max, top };
}

function enter(g, phase, now, ms) {
  g.phase = phase; g.ph += 1; g.startedAt = now; g.endsAt = now + ms;
  delete g.skip;
  return g;
}

function startNight(g, now) {
  g.round += 1; g.cand = null; g.revoted = false; g.nextCand = null;
  return enter(g, 'night', now, g.settings.nightMax * 1000);
}

function startVote(g, now, cand) {
  g.cand = cand; g.revoted = !!cand;
  return enter(g, 'vote', now, g.settings.vote * 1000);
}

function resolveNight(g, rng) {
  const acts = curActs(g);
  const picks = mafiaPicks(g);
  const tally = {};
  for (const t of Object.values(picks)) tally[t] = (tally[t] || 0) + 1;
  const { top } = topOf(tally);
  const victim = top.length ? top[Math.floor(rng() * top.length)] : '';
  const doc = alivePids(g).find((p) => g.roles[p] === 'doctor');
  let save = doc && acts[doc] && acts[doc].t;
  if (!save || !obj(g.alive)[save] || save === g.docLast) save = '';
  const saved = !!victim && save === victim;
  if (victim && !saved) g.alive[victim] = false;
  g.docLast = save;
  const sus = {};
  for (const [p, a] of Object.entries(acts)) {
    if (a.s && a.s !== p && obj(g.alive)[p] !== undefined) sus[a.s] = (sus[a.s] || 0) + 1;
  }
  const s = topOf(sus);
  g.last = {
    kind: 'night', victim, saved, role: victim && !saved ? g.roles[victim] : '',
    story: Math.floor(rng() * 100000), sus: s.max ? s.top.slice(0, 3) : null, susN: s.max,
  };
  g.winner = checkWinner(g);
}

function resolveVote(g) {
  const votes = curVotes(g);
  const pool = new Set(g.cand ? Object.keys(g.cand) : alivePids(g));
  const tally = {}, shown = {};
  for (const [voter, v] of Object.entries(votes)) {
    if (!obj(g.alive)[voter]) continue;
    const t = v.t;
    if (t !== 'none' && (!pool.has(t) || !obj(g.alive)[t] || t === voter)) continue;
    tally[t] = (tally[t] || 0) + 1;
    shown[voter] = t;
  }
  const { max, top } = topOf(tally);
  let out = '', tie = false, nextCand = null;
  if (max > 0 && top.length === 1) {
    out = top[0] === 'none' ? '' : top[0];
  } else if (top.length > 1) {
    tie = true;
    const players = top.filter((t) => t !== 'none');
    if (g.settings.tie === 'revote' && !g.revoted && players.length >= 2 && !top.includes('none')) {
      nextCand = Object.fromEntries(players.map((p) => [p, true]));
    }
  }
  if (out) g.alive[out] = false;
  g.nextCand = nextCand;
  g.last = { kind: 'vote', votes: shown, tally, out, role: out ? g.roles[out] : '', tie, revote: !!nextCand };
  g.winner = checkWinner(g);
}

// Returns the next game state. Caller passes a copy it owns.
export function advance(gIn, now, rng = Math.random) {
  const g = JSON.parse(JSON.stringify(gIn));
  g.alive = obj(g.alive);
  switch (g.phase) {
    case 'reveal': return startNight(g, now);
    case 'night':
      resolveNight(g, rng);
      return enter(g, 'morning', now, DUR.morning);
    case 'morning':
      if (g.winner) return enter(g, 'end', now, 0);
      return enter(g, 'discuss', now, g.settings.discuss * 1000);
    case 'discuss': return startVote(g, now, null);
    case 'vote':
      resolveVote(g);
      return enter(g, 'result', now, DUR.result);
    case 'result':
      if (g.winner) return enter(g, 'end', now, 0);
      if (g.nextCand) return startVote(g, now, g.nextCand);
      return startNight(g, now);
    default: return g;
  }
}
