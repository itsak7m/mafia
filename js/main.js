import * as N from './net.js';
import { mount, esc, on, startClock, keepAwake } from './ui.js';
import { startPlayer } from './player.js';
import { startHost } from './host.js';

const params = new URLSearchParams(location.search);
const AS = params.get('as') || ''; // test hook: separate identity per tab
const storeKey = (code) => `mafia:${code}:${AS}`;
const load = (code) => { try { return JSON.parse(localStorage.getItem(storeKey(code)) || 'null'); } catch { return null; } };
const save = (code, v) => { try { localStorage.setItem(storeKey(code), JSON.stringify(v)); } catch { /* private mode */ } };
const forget = (code) => { try { localStorage.removeItem(storeKey(code)); } catch { /* ignore */ } };

function setUrl(q) { history.replaceState(null, '', `${location.pathname}?${q}`); }

async function boot() {
  mount('<section class="screen center"><h1 class="title">مافيا</h1><p class="muted">جاري الاتصال…</p></section>');
  try { await N.connect(); } catch (e) {
    mount(`<section class="screen center"><h2>في مشكلة بالاتصال</h2><p class="muted">${esc(e.message)}</p><button class="btn" onclick="location.reload()">جرّب كمان مرة</button></section>`);
    return;
  }
  startClock(N.now);
  keepAwake();
  const code = N.normCode(params.get('room'));
  if (code && params.has('host')) return startHost(code);
  if (code) {
    const saved = load(code);
    if (saved && saved.pid) {
      const res = await N.joinRoom(code, saved.name, saved.g, saved.pid);
      if (res.pid) return startPlayer(code, res.pid, () => { forget(code); location.reload(); });
    }
  }
  home(code);
}

function home(code) {
  mount(`<section class="screen home">
    <h1 class="title huge">مافيا</h1>
    <p class="tag">الليل طويل… ومش كل الناس أوادم</p>
    <form id="join" class="form">
      <input id="code" maxlength="4" placeholder="كود الغرفة" value="${esc(code || '')}" autocomplete="off" autocapitalize="characters" dir="ltr">
      <input id="name" maxlength="20" placeholder="اسمك" autocomplete="off">
      <div class="gender">
        <label><input type="radio" name="g" value="m" checked><span>شب</span></label>
        <label><input type="radio" name="g" value="f"><span>صبية</span></label>
      </div>
      <button class="btn big" type="submit">ادخل</button>
      <p class="status bad" id="err" hidden></p>
    </form>
    <button class="link" id="host">إنشاء غرفة جديدة (للابتوب)</button>
  </section>`);
  const err = (m) => { const e = document.getElementById('err'); e.textContent = m; e.hidden = false; };
  on('#join', 'submit', async (_, ev) => {
    ev.preventDefault();
    const c = N.normCode(document.getElementById('code').value);
    const name = N.normName(document.getElementById('name').value);
    const g = document.querySelector('input[name=g]:checked').value;
    if (c.length !== 4) return err('الكود لازم يكون 4 حروف.');
    if (!name) return err('اكتب اسمك.');
    const btn = ev.target.querySelector('button'); btn.disabled = true;
    const res = await N.joinRoom(c, name, g, null);
    btn.disabled = false;
    if (res.error === 'noroom') return err('ما في غرفة بهالكود.');
    if (res.error === 'taken') return err('هالاسم مستخدم هلأ. اختار اسم ثاني.');
    save(c, { pid: res.pid, name, g });
    setUrl(`room=${c}${AS ? `&as=${AS}` : ''}`);
    startPlayer(c, res.pid, () => { forget(c); location.reload(); });
  });
  on('#host', 'click', async () => {
    const c = await N.createRoom();
    setUrl(`room=${c}&host=1`);
    startHost(c);
  });
}

boot();
