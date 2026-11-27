export const app = () => document.getElementById('app');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mount(html) { app().innerHTML = html; }

export function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Updates every [data-ends] element with the time left.
export function startClock(nowFn, onSecond) {
  let lastSec = -1;
  setInterval(() => {
    const t = nowFn();
    document.querySelectorAll('[data-ends]').forEach((el) => {
      const left = Number(el.dataset.ends) - t;
      el.textContent = fmt(left);
      el.classList.toggle('low', left < 10500 && left > 0);
    });
    const sec = Math.floor(t / 1000);
    if (sec !== lastSec) { lastSec = sec; onSecond && onSecond(); }
  }, 250);
}

export const timer = (ends) => `<div class="timer" data-ends="${ends}">--:--</div>`;

export function holdToReveal(el, onShown) {
  const show = (e) => { e.preventDefault(); el.classList.add('show'); onShown && onShown(); };
  const hide = () => el.classList.remove('show');
  el.addEventListener('pointerdown', show);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => el.addEventListener(ev, hide));
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

export function keepAwake() {
  let lock = null;
  const req = async () => {
    try { if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch { /* ignore */ }
  };
  document.addEventListener('visibilitychange', req);
  document.addEventListener('click', req, { once: true });
  req();
  return () => lock && lock.release();
}

export function on(sel, ev, fn) {
  document.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => fn(el, e)));
}

export const PHASE_TITLE = {
  reveal: 'كشف الأدوار', night: 'الليل', morning: 'الصبح', discuss: 'النقاش',
  vote: 'التصويت', result: 'النتيجة', end: 'نهاية اللعبة',
};
