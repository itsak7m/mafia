// Firebase sync. Same module runs in the browser (import map -> gstatic) and in Node bots (npm firebase).
import { initializeApp } from 'firebase/app';
import {
  getDatabase, ref, onValue, set, update, get, remove, push, runTransaction, onDisconnect,
} from 'firebase/database';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { firebaseConfig } from './config.js';
import * as E from './engine.js';

let db, offset = 0;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export async function connect(appName) {
  const app = initializeApp(firebaseConfig, appName);
  db = getDatabase(app);
  await signInAnonymously(getAuth(app));
  onValue(ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
}

export const now = () => Date.now() + offset;
const r = (path) => ref(db, path);

export function normCode(c) { return (c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); }
export const normName = (n) => (n || '').trim().replace(/\s+/g, ' ').slice(0, 20);

export async function createRoom() {
  for (let i = 0; i < 20; i++) {
    let code = '';
    for (let k = 0; k < 4; k++) code += LETTERS[Math.floor(Math.random() * LETTERS.length)];
    const snap = await get(r(`rooms/${code}/meta`));
    if (snap.exists()) continue;
    await set(r(`rooms/${code}/meta`), { created: now(), settings: E.DEFAULT_SETTINGS });
    return code;
  }
  throw new Error('no free code');
}

export async function roomExists(code) {
  return (await get(r(`rooms/${code}/meta`))).exists();
}

// Returns { pid } or { error: 'noroom' | 'taken' }
export async function joinRoom(code, name, g, storedPid) {
  if (!(await roomExists(code))) return { error: 'noroom' };
  const players = (await get(r(`rooms/${code}/players`))).val() || {};
  if (storedPid && players[storedPid]) {
    await update(r(`rooms/${code}/players/${storedPid}`), { on: true });
    return { pid: storedPid };
  }
  const key = normName(name).toLowerCase();
  const found = Object.entries(players).find(([, p]) => normName(p.name).toLowerCase() === key);
  if (found) {
    if (found[1].on) return { error: 'taken' };
    await update(r(`rooms/${code}/players/${found[0]}`), { on: true });
    return { pid: found[0] };
  }
  const pid = push(r(`rooms/${code}/players`)).key;
  await set(r(`rooms/${code}/players/${pid}`), { name: normName(name), g, on: true, at: now() });
  return { pid };
}

// Keep players/{pid}/on accurate across reconnects.
export function watchPresence(code, pid) {
  const onRef = r(`rooms/${code}/players/${pid}/on`);
  return onValue(r('.info/connected'), async (s) => {
    if (!s.val()) return;
    await onDisconnect(onRef).set(false);
    const exists = (await get(r(`rooms/${code}/players/${pid}/name`))).exists();
    if (exists) await set(onRef, true);
  });
}

export function subscribe(code, cb) {
  return onValue(r(`rooms/${code}`), (s) => cb(s.val()));
}

// Real players only (a removed player's phone can leave a nameless {on:false} stub).
export function listPlayers(room) {
  const out = {};
  for (const [p, v] of Object.entries((room && room.players) || {})) if (v && v.name) out[p] = v;
  return out;
}

export function onlineMap(room) {
  const out = {};
  for (const [p, v] of Object.entries((room && room.players) || {})) out[p] = !!v.on;
  return out;
}

// Every client ticks; the transaction makes sure only one advance per phase lands.
export function startTicker(code, getRoom) {
  let busy = false;
  const tick = async () => {
    const room = getRoom();
    const g = room && room.game;
    if (busy || !g || !E.shouldAdvance(g, onlineMap(room), now())) return;
    busy = true;
    const ph = g.ph;
    const online = onlineMap(room);
    try {
      await runTransaction(r(`rooms/${code}/game`), (cur) => {
        if (!cur || cur.ph !== ph || !E.shouldAdvance(cur, online, now())) return undefined;
        return E.advance(cur, now());
      }, { applyLocally: false });
    } catch (e) { console.warn('advance failed', e); }
    busy = false;
  };
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
}

export async function startGame(code) {
  const room = (await get(r(`rooms/${code}`))).val();
  const players = listPlayers(room);
  const n = Object.keys(players).length;
  const counts = room.meta.counts || E.suggestRoles(n);
  if (!E.validRoles(n, counts)) return { error: 'roles' };
  await runTransaction(r(`rooms/${code}/game`), (cur) => {
    if (cur && cur.phase && cur.phase !== 'end') return undefined;
    return E.newGame(players, counts, room.meta.settings, now());
  });
  return { ok: true };
}

export function sendAct(code, g, pid, patch) {
  const prev = (g.acts && g.acts[pid] && g.acts[pid].ph === g.ph) ? g.acts[pid] : {};
  return set(r(`rooms/${code}/game/acts/${pid}`), { ...prev, ...patch, ph: g.ph, at: now() });
}
export const sendVote = (code, g, pid, t) => set(r(`rooms/${code}/game/votes/${pid}`), { ph: g.ph, t, at: now() });
export const sendReady = (code, g, pid) => set(r(`rooms/${code}/game/ready/${pid}`), { ph: g.ph, at: now() });
export const skipPhase = (code, g) => set(r(`rooms/${code}/game/skip`), g.ph);
export const backToLobby = (code) => remove(r(`rooms/${code}/game`));
export const removePlayer = (code, pid) => remove(r(`rooms/${code}/players/${pid}`));
export const setSettings = (code, patch) => update(r(`rooms/${code}/meta/settings`), patch);
export const setCounts = (code, counts) => set(r(`rooms/${code}/meta/counts`), counts);
