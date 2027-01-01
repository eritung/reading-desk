// Sound and movement. Every sound is made here on the spot, so there are no audio files to load.
const calm = matchMedia('(prefers-reduced-motion:reduce)');
export const feel = { sound: true, motion: true };
const moves = () => feel.motion && !calm.matches;

let ctx, out, hiss;
// A phone only lets a page make sound after a touch, and silences it again after a call or a switch of app.
function wake() {
  if (!feel.sound) return;
  try {
    if (!ctx) {
      if (navigator.audioSession) navigator.audioSession.type = 'ambient'; // keeps the user's music playing, obeys the silent switch
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
      hiss = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
      const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { ctx = null; }
}
for (const t of ['touchend', 'click', 'keydown']) document.addEventListener(t, wake, { capture: true, passive: true });

function noise(at, len, freq, q, vol, to) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = hiss; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(freq, at); if (to) f.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0008, at + len);
  s.connect(f).connect(g).connect(out); s.start(at, Math.random() * 0.2, len + 0.02);
}
function tone(at, len, freq, vol, to) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(freq, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0008, at + len);
  o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
}
const SOUNDS = {
  type: (t) => { const k = 0.85 + Math.random() * 0.3; noise(t, 0.035, 2600 * k, 1.1, 0.9); tone(t, 0.05, 190 * k, 0.35, 80); noise(t + 0.028, 0.03, 1300 * k, 1.5, 0.35); },
  press: (t) => { noise(t, 0.03, 1100, 1, 0.55); tone(t, 0.06, 130, 0.4, 60); },
  tick: (t) => noise(t, 0.018, 3200, 2, 0.35),
  bell: (t) => { tone(t, 0.9, 2093, 0.22); tone(t, 0.5, 4870, 0.07); noise(t, 0.02, 4000, 1, 0.3); },
  back: (t) => { for (let i = 0; i < 9; i++) noise(t + 0.03 + i * 0.024, 0.014, 2300, 3, 0.28); tone(t + 0.27, 0.07, 110, 0.5, 55); noise(t + 0.27, 0.03, 900, 1, 0.5); },
  feed: (t) => { for (let i = 0; i < 7; i++) noise(t + i * 0.034, 0.02, 1900 + i * 60, 3, 0.4); },
  pull: (t) => { noise(t, 0.28, 900, 0.8, 0.5, 4200); for (let i = 0; i < 6; i++) noise(t + i * 0.03, 0.015, 2600, 3, 0.3); },
  stamp: (t) => { tone(t, 0.11, 120, 0.9, 45); noise(t, 0.06, 500, 0.8, 0.8); },
};
let last = 0;
export function play(name) {
  if (!feel.sound || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime; if (name === 'type' && t - last < 0.03) return;
  last = t; SOUNDS[name](t + 0.002);
}
export function move(el, frames, opts) {
  if (!el || !moves()) return Promise.resolve();
  return el.animate(frames, { easing: 'cubic-bezier(.2,.8,.2,1)', ...opts }).finished.catch(() => {});
}

// Keys go down under the finger and stay down long enough to be seen on a quick tap.
const KEYS = '.key,.nkey,.mk,.btn,.vol,.opt,.ck,.tabs button,[data-act=rate],[data-act=status],.link';
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest?.(KEYS); if (!el || el.disabled || !e.isPrimary) return;
  el.classList.add('down');
  const from = performance.now();
  const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTimeout(() => el.classList.remove('down'), Math.max(0, 130 - (performance.now() - from))); };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
}, { passive: true });
document.addEventListener('click', (e) => {
  const el = e.target.closest?.(KEYS); if (!el || el.disabled) return;
  play(el.matches('.key,.nkey,.mk') ? 'press' : 'tick');
}, true);

/* Typing. The new letters land dark and heavy and then dry. On the typewriter the carriage steps to the left with
   every letter and runs back for a new line, a typebar comes up to hit the paper, and the paper grows out of the
   roller line by line. `desk` is the page holding the typewriter; while the phone keyboard is away the sheet only shakes.
   Letters are drawn and measured in see-through copies of the text laid exactly over the textarea. */
const TRAVEL = 16; // how far the carriage runs to each side, in 1/390 of the screen width
export function typewriter(text, sheet, desk) {
  const copy = (cls) => { const d = document.createElement('div'); d.className = cls; d.setAttribute('aria-hidden', 'true'); text.parentNode.insertBefore(d, text.nextSibling); return d; };
  const ghost = copy('ghost'), rule = copy('ghost measure'), mark = document.createElement('span'); mark.textContent = '\u200b';
  const part = (c) => desk?.querySelector(c);
  const hammer = part('.hammer'), knobs = desk ? [...desk.querySelectorAll('.knob')] : [];
  let was = text.value, composing = false, timer, line = 0, tall = 0, swing = 0;
  const live = () => desk?.classList.contains('typing');
  // Where the next letter goes, and how much paper the text needs.
  const place = () => {
    rule.style.left = text.offsetLeft + 'px'; rule.style.width = text.clientWidth + 'px';
    const at = text.selectionEnd ?? text.value.length;
    rule.replaceChildren(text.value.slice(0, at), mark, (text.value || text.placeholder).slice(at) + '\u200b');
    return { x: Math.min(1, mark.offsetLeft / (text.clientWidth || 1)), line: mark.offsetTop, tall: rule.scrollHeight };
  };
  const travel = (x) => desk.style.setProperty('--at', moves() ? (TRAVEL * (1 - 2 * x)).toFixed(1) : 0);
  const size = (p) => { if (p.tall !== tall || !text.style.height) { const top = text.scrollTop; text.style.height = p.tall + 'px'; text.scrollTop = top; } tall = p.tall; };
  // Keeps the line being typed in sight, right above the roller when it is the last one.
  const show = (p) => {
    const h = text.clientHeight, one = mark.offsetHeight || 30;
    if (text.selectionEnd === text.value.length) text.scrollTop = text.scrollHeight;
    else if (p.line < text.scrollTop || p.line + one > text.scrollTop + h) text.scrollTop = p.line + one * 1.5 - h;
  };
  const carriage = (hit) => {
    const p = place(), down = p.line - line, grown = p.tall - tall;
    size(p); line = p.line;
    show(p);
    desk.classList.toggle('back', !!down); travel(p.x);
    if (down) {
      const feed = Math.min(Math.abs(grown || down), 90) * Math.sign(down);
      move(sheet, [{ transform: `translateY(${feed}px)` }, { transform: 'none' }], { duration: 240, easing: 'steps(4,end)' });
      for (const k of knobs) move(k, [{ opacity: 1, backgroundPositionY: '0px' }, { opacity: 1, backgroundPositionY: `${-25 * Math.sign(down)}px`, offset: 0.8 }, { opacity: 0, backgroundPositionY: `${-30 * Math.sign(down)}px` }], { duration: 320, easing: 'linear' });
    }
    if (hit) {
      // The bar leans out of the basket in the middle towards the letter; neighbours come from slightly different places.
      const w = desk.clientWidth, x = sheet.offsetLeft + text.offsetLeft + mark.offsetLeft - w / 2, lean = x * 0.09 + ((swing = (swing + 3) % 7) - 3) * 1.6;
      const pose = (y) => `translate(${x.toFixed(1)}px,${y}) rotate(${lean.toFixed(1)}deg)`;
      hammer.getAnimations().forEach((a) => a.cancel());
      move(hammer, [{ opacity: 1, transform: pose('82%') }, { opacity: 1, transform: pose('0%'), offset: 0.38 }, { opacity: 1, transform: pose('4%'), offset: 0.5 }, { opacity: 1, transform: pose('82%') }], { duration: 130, easing: 'linear' });
    }
    return down;
  };
  const strike = () => {
    const now = text.value; if (now === was) return;
    let a = 0; const most = Math.min(was.length, now.length);
    while (a < most && was[a] === now[a]) a++;
    let z = 0; while (z < most - a && was[was.length - 1 - z] === now[now.length - 1 - z]) z++;
    const fresh = now.slice(a, now.length - z), enter = fresh.includes('\n'); was = now;
    if (live()) { const down = carriage(!!fresh.trim()); play(enter ? 'bell' : 'type'); if (down > 0) play('back'); }
    else {
      play(enter ? 'bell' : 'type');
      move(sheet, [{ transform: enter ? 'translateX(16px)' : fresh ? 'translate(-1.5px,1.5px)' : 'translateX(1.5px)' }, { transform: 'none' }], { duration: enter ? 260 : 90 });
    }
    if (!moves() || !fresh.trim() || enter || fresh.length > 30) return ghost.replaceChildren();
    const ink = document.createElement('span'); ink.className = 'ink'; ink.textContent = fresh;
    ghost.style.cssText = `left:${text.offsetLeft}px;top:${text.offsetTop}px;width:${text.clientWidth}px;height:${text.clientHeight}px`;
    ghost.replaceChildren(now.slice(0, a), ink, now.slice(a + fresh.length)); ghost.scrollTop = text.scrollTop;
    clearTimeout(timer); timer = setTimeout(() => ghost.replaceChildren(), 420);
  };
  text.addEventListener('compositionstart', () => { composing = true; });
  text.addEventListener('compositionend', () => { composing = false; setTimeout(strike); });
  text.addEventListener('input', () => { if (!composing) return strike(); play('type'); if (live()) carriage(true); });
  text.addEventListener('scroll', () => { ghost.scrollTop = text.scrollTop; }, { passive: true });
  // The phone keyboard came or went: set the carriage where the text stands, or put everything back.
  desk?.addEventListener('fit', () => {
    if (!live()) { text.style.height = ''; tall = 0; desk.style.removeProperty('--at'); return; }
    if (tall) return;
    const p = place(); size(p); line = p.line; desk.classList.add('back'); travel(p.x); show(p);
  });
}
