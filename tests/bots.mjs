// Simulated players against the real Firebase DB.
//   node tests/bots.mjs              -> creates a room, plays 2 full fast games, exits
//   node tests/bots.mjs ABCD 5       -> 5 bots join room ABCD and play whatever the host starts
import * as N from '../js/net.js';
import * as E from '../js/engine.js';

const [codeArg, countArg] = process.argv.slice(2);
const COUNT = Number(countArg || 6);
const NAMES = ['سامي', 'ليلى', 'رامي', 'هبة', 'خالد', 'دانا', 'يزن', 'رنا', 'عمر', 'سلمى'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

await N.connect('bots');
const own = !codeArg;
const code = codeArg || await N.createRoom();
if (own) await N.setSettings(code, { nightMin: 3, nightMax: 12, discuss: 4, vote: 10 });
log('room', code);

const bots = [];
for (let i = 0; i < COUNT; i++) {
  const res = await N.joinRoom(code, `${NAMES[i]}🤖`, i % 2 ? 'f' : 'm');
  if (res.error) throw new Error(res.error);
  bots.push(res.pid);
  N.watchPresence(code, res.pid);
}
log('joined', bots.length);

let room = null, lastKey = '', games = 0, mafiaPlan = null;
N.subscribe(code, (v) => { room = v; });
N.startTicker(code, () => room);
await new Promise((r) => setTimeout(r, 1500));
if (own) log('start', await N.startGame(code));

const nm = (g, p) => (p && g.names[p] ? g.names[p].name : p || '-');
const deadline = Date.now() + 15 * 60 * 1000;

while (Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 600));
  const g = room && room.game;
  if (!g || !g.phase) continue;
  const key = `${g.ph}`;
  if (key !== lastKey) {
    lastKey = key;
    let extra = '';
    if (g.phase === 'reveal') extra = JSON.stringify(Object.fromEntries(Object.entries(g.roles).map(([p, r]) => [nm(g, p), r])));
    if (g.phase === 'morning') extra = `victim=${nm(g, g.last.victim)} saved=${g.last.saved} role=${g.last.role} sus=${(g.last.sus || []).map((p) => nm(g, p))}`;
    if (g.phase === 'result') extra = `out=${nm(g, g.last.out)} role=${g.last.role} tie=${g.last.tie} revote=${g.last.revote} tally=${JSON.stringify(g.last.tally)}`;
    if (g.phase === 'end') extra = `WINNER=${g.winner}`;
    log(`#${g.ph} ${g.phase} round=${g.round} alive=${E.alivePids(g).length}`, extra);
    mafiaPlan = null;
    if (g.phase === 'end') {
      games++;
      if (!own) continue;
      if (games >= 2) { log('done: 2 games finished'); process.exit(0); }
      await N.backToLobby(code);
      await new Promise((r) => setTimeout(r, 1000));
      log('start again', await N.startGame(code));
      continue;
    }
  }
  for (const p of bots) {
    if (!g.roles || !g.roles[p] || Math.random() < 0.5) continue;
    const alive = g.alive && g.alive[p];
    if (g.phase === 'reveal' && !E.curReady(g)[p]) await N.sendReady(code, g, p);
    if (!alive) continue;
    if (g.phase === 'night' && !E.isDone(g, p)) {
      const role = g.roles[p];
      const patch = { s: pick(E.legalTargets(g, p, 'suspect')) };
      if (role === 'mafia') {
        // Mafia first disagree, then converge on the first teammate's pick.
        const picks = E.mafiaPicks(g);
        const other = Object.entries(picks).find(([m]) => m !== p);
        patch.t = other ? other[1] : pick(E.legalTargets(g, p));
      } else if (role !== 'citizen') patch.t = pick(E.legalTargets(g, p));
      await N.sendAct(code, g, p, patch);
    }
    if (g.phase === 'night' && g.roles[p] === 'mafia') {
      const picks = E.mafiaPicks(g);
      const first = Object.values(picks)[0];
      if (first && picks[p] !== first) await N.sendAct(code, g, p, { t: first });
    }
    if (g.phase === 'discuss' && !E.curReady(g)[p]) await N.sendReady(code, g, p);
    if (g.phase === 'vote' && !E.curVotes(g)[p]) {
      await N.sendVote(code, g, p, Math.random() < 0.1 ? 'none' : pick(E.legalTargets(g, p)));
    }
  }
}
log('timeout'); process.exit(own ? 1 : 0);
