import test from 'node:test';
import assert from 'node:assert/strict';
import {
  suggestRoles, validRoles, newGame, advance, shouldAdvance, legalTargets,
  checkWinner, alivePids, isDone,
} from '../js/engine.js';

const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };
const players = (n) => Object.fromEntries(
  Array.from({ length: n }, (_, i) => [`p${i}`, { name: `P${i}`, g: i % 2 ? 'f' : 'm' }]));

// Build a game with fixed roles for deterministic tests.
function fixed(roles, settings = {}) {
  const ps = Object.fromEntries(Object.keys(roles).map((p) => [p, { name: p, g: 'm' }]));
  const g = newGame(ps, { mafia: 1, doctor: 0, detective: 0 }, settings, 0, seq([0]));
  g.roles = { ...roles };
  return g;
}
const R5 = { m1: 'mafia', d: 'doctor', det: 'detective', c1: 'citizen', c2: 'citizen' };
function toNight(g) { g = fixed(g.roles ?? g); return advance(g, 1000); }
function act(g, p, t, s = 'c1', at = 2000) { g.acts = g.acts || {}; g.acts[p] = { ph: g.ph, t, s, at }; }
function vote(g, p, t, at = 0) { g.votes = g.votes || {}; g.votes[p] = { ph: g.ph, t, at }; }

test('suggestRoles follows the table', () => {
  assert.deepEqual([4, 6, 7, 9, 10, 12, 13, 16, 20].map((n) => suggestRoles(n).mafia), [1, 1, 2, 2, 3, 3, 3, 4, 5]);
  assert.equal(suggestRoles(10).doctor, 1);
  assert.equal(suggestRoles(10).detective, 1);
});

test('validRoles rejects mafia half or more and too few players', () => {
  assert.ok(validRoles(10, { mafia: 3, doctor: 1, detective: 1 }));
  assert.ok(!validRoles(6, { mafia: 3, doctor: 1, detective: 1 }));
  assert.ok(!validRoles(3, { mafia: 1, doctor: 1, detective: 1 }));
  assert.ok(!validRoles(5, { mafia: 0, doctor: 1, detective: 1 }));
});

test('newGame assigns exact role counts', () => {
  const g = newGame(players(10), { mafia: 3, doctor: 1, detective: 1 }, {}, 0);
  const c = Object.values(g.roles).reduce((a, r) => ({ ...a, [r]: (a[r] || 0) + 1 }), {});
  assert.deepEqual(c, { mafia: 3, doctor: 1, detective: 1, citizen: 5 });
  assert.equal(g.phase, 'reveal');
});

test('mafia kill lands; doctor save prevents it', () => {
  let g = toNight(R5);
  act(g, 'm1', 'c2'); act(g, 'd', 'c1');
  let n = advance(g, 60000, seq([0]));
  assert.equal(n.phase, 'morning');
  assert.equal(n.alive.c2, false);
  assert.equal(n.last.victim, 'c2'); assert.equal(n.last.saved, false); assert.equal(n.last.role, 'citizen');

  g = toNight(R5);
  act(g, 'm1', 'c2'); act(g, 'd', 'c2');
  n = advance(g, 60000, seq([0]));
  assert.equal(n.alive.c2, true);
  assert.equal(n.last.saved, true);
});

test('doctor cannot save the same person two nights in a row', () => {
  let g = toNight(R5);
  act(g, 'm1', 'c2'); act(g, 'd', 'c1');
  g = advance(g, 60000); // morning
  assert.equal(g.docLast, 'c1');
  g.phase = 'result'; g.winner = null; g.nextCand = null;
  g = advance(g, 70000); // night 2
  assert.ok(!legalTargets(g, 'd').includes('c1'));
  act(g, 'm1', 'c1'); act(g, 'd', 'c1');
  g = advance(g, 140000);
  assert.equal(g.alive.c1, false, 'repeated save is ignored');
});

test('mafia disagreement: plurality, tie random, none = no kill', () => {
  const R7 = { m1: 'mafia', m2: 'mafia', m3: 'mafia', d: 'doctor', det: 'detective', c1: 'citizen', c2: 'citizen', c3: 'citizen' };
  let g = toNight(R7);
  act(g, 'm1', 'c1'); act(g, 'm2', 'c1'); act(g, 'm3', 'c2');
  assert.equal(advance(g, 60000).last.victim, 'c1');

  g = toNight(R7);
  act(g, 'm1', 'c1'); act(g, 'm2', 'c2');
  assert.equal(advance(g, 60000, seq([0.99])).last.victim, 'c2');
  assert.equal(advance(g, 60000, seq([0])).last.victim, 'c1');

  g = toNight(R7);
  const n = advance(g, 60000);
  assert.equal(n.last.victim, '');
  assert.equal(alivePids(n).length, 8);
});

test('night does not end early before min time, without agreement, or within grace', () => {
  const R6 = { m1: 'mafia', m2: 'mafia', d: 'doctor', det: 'detective', c1: 'citizen', c2: 'citizen', c3: 'citizen' };
  let g = toNight(R6); // startedAt 1000, min 25s
  for (const p of ['d', 'det']) act(g, p, 'c1', 'c1', 2000);
  for (const p of ['c1', 'c2', 'c3']) act(g, p, undefined, 'm1', 2000);
  act(g, 'm1', 'c1', 'c2', 2000); act(g, 'm2', 'c2', 'c1', 2000);
  assert.equal(shouldAdvance(g, null, 27000), false, 'no agreement');
  act(g, 'm2', 'c1', 'c1', 26000);
  assert.equal(shouldAdvance(g, null, 20000), false, 'before min');
  assert.equal(shouldAdvance(g, null, 27000), false, 'within grace');
  assert.equal(shouldAdvance(g, null, 29001), true);
  assert.equal(shouldAdvance(g, null, 61000 + 1000), true, 'max time');
});

test('offline players do not block the night', () => {
  let g = toNight(R5);
  for (const p of ['m1', 'd', 'det', 'c1']) act(g, p, 'c2', 'c2', 2000);
  g.acts.c1 = { ph: g.ph, s: 'm1', at: 2000 };
  assert.equal(shouldAdvance(g, { c2: true }, 30000), false);
  assert.equal(shouldAdvance(g, { c2: false }, 30000), true);
});

function toVote(roles, settings) {
  let g = fixed(roles, settings);
  g.phase = 'discuss';
  return advance(g, 0);
}

test('vote: plurality out with role; none wins = nobody out; no self vote', () => {
  let g = toVote(R5);
  assert.ok(!legalTargets(g, 'c1').includes('c1'));
  vote(g, 'c1', 'm1'); vote(g, 'c2', 'm1'); vote(g, 'd', 'c2');
  let n = advance(g, 1000);
  assert.equal(n.last.out, 'm1'); assert.equal(n.last.role, 'mafia');
  assert.equal(n.winner, 'town');
  assert.equal(advance(n, 2000).phase, 'end');

  g = toVote(R5);
  vote(g, 'c1', 'none'); vote(g, 'c2', 'none'); vote(g, 'd', 'm1');
  n = advance(g, 1000);
  assert.equal(n.last.out, '');
  assert.equal(advance(n, 2000).phase, 'night');

  g = toVote(R5);
  vote(g, 'c1', 'c1');
  assert.equal(advance(g, 1000).last.out, '', 'self vote ignored');
});

test('tie: one revote between tied, then nobody', () => {
  let g = toVote(R5);
  vote(g, 'c1', 'm1'); vote(g, 'c2', 'd');
  let n = advance(g, 1000);
  assert.equal(n.last.tie, true); assert.equal(n.last.revote, true);
  n = advance(n, 2000);
  assert.equal(n.phase, 'vote');
  assert.deepEqual(Object.keys(n.cand).sort(), ['d', 'm1']);
  assert.deepEqual(legalTargets(n, 'c1').sort(), ['d', 'm1']);
  vote(n, 'c1', 'm1'); vote(n, 'c2', 'd');
  n = advance(n, 3000);
  assert.equal(n.last.out, ''); assert.equal(n.last.revote, false);
  assert.equal(advance(n, 4000).phase, 'night');

  g = toVote(R5, { tie: 'none' });
  vote(g, 'c1', 'm1'); vote(g, 'c2', 'd');
  n = advance(g, 1000);
  assert.equal(n.last.revote, false);
  assert.equal(advance(n, 2000).phase, 'night');
});

test('discussion ends when more than half ready, or host skip', () => {
  let g = fixed(R5);
  g.phase = 'morning'; g.winner = null;
  g = advance(g, 0);
  assert.equal(g.phase, 'discuss');
  g.ready = { c1: { ph: g.ph }, c2: { ph: g.ph } };
  assert.equal(shouldAdvance(g, null, 1), false);
  g.ready.d = { ph: g.ph };
  assert.equal(shouldAdvance(g, null, 1), true);
  g.ready = {}; g.skip = g.ph;
  assert.equal(shouldAdvance(g, null, 1), true);
});

test('stale actions from an older phase are ignored', () => {
  let g = toNight(R5);
  g.acts = { m1: { ph: g.ph - 1, t: 'c1', s: 'c2', at: 0 } };
  assert.equal(isDone(g, 'm1'), false);
  assert.equal(advance(g, 99999).last.victim, '');
});

test('mafia win when mafia >= others', () => {
  const g = fixed({ m1: 'mafia', m2: 'mafia', c1: 'citizen', c2: 'citizen', c3: 'citizen' });
  g.alive.c3 = false;
  assert.equal(checkWinner(g), 'mafia');
});

test('2000 random full games always end with a correct winner', () => {
  for (let k = 0; k < 2000; k++) {
    const n = 4 + (k % 13);
    let g = newGame(players(n), suggestRoles(n), { tie: k % 2 ? 'revote' : 'none' }, 0);
    let now = 0, steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 500, 'game got stuck');
      const alive = alivePids(g);
      const pick = (arr) => arr.length ? arr[Math.floor(Math.random() * arr.length)] : undefined;
      if (g.phase === 'night') {
        g.acts = {};
        for (const p of alive) if (Math.random() < 0.9) {
          g.acts[p] = { ph: g.ph, t: pick(legalTargets(g, p)), s: pick(legalTargets(g, p, 'suspect')), at: now };
        }
      }
      if (g.phase === 'vote') {
        g.votes = {};
        for (const p of alive) if (Math.random() < 0.9) {
          g.votes[p] = { ph: g.ph, t: Math.random() < 0.1 ? 'none' : pick(legalTargets(g, p)), at: now };
        }
      }
      now = g.endsAt;
      g = advance(g, now);
    }
    const m = alivePids(g).filter((p) => g.roles[p] === 'mafia').length;
    const o = alivePids(g).length - m;
    if (g.winner === 'town') assert.equal(m, 0);
    else { assert.equal(g.winner, 'mafia'); assert.ok(m >= o); }
  }
});
