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

/* Typing: the new letters land dark and heavy and then dry, the paper is knocked, and a new line rings the bell.
   The letters are drawn by a see-through copy of the text lying exactly over the textarea. */
export function typewriter(text, sheet, roll) {
  const ghost = document.createElement('div'); ghost.className = 'ghost'; ghost.setAttribute('aria-hidden', 'true');
  text.parentNode.insertBefore(ghost, text.nextSibling);
  let was = text.value, composing = false, timer;
  const strike = () => {
    const now = text.value; if (now === was) return;
    let a = 0; const most = Math.min(was.length, now.length);
    while (a < most && was[a] === now[a]) a++;
    let z = 0; while (z < most - a && was[was.length - 1 - z] === now[now.length - 1 - z]) z++;
    const fresh = now.slice(a, now.length - z); was = now;
    if (fresh.includes('\n')) {
      play('bell'); move(sheet, [{ transform: 'translateX(16px)' }, { transform: 'none' }], { duration: 260 }); return;
    }
    play('type');
    move(sheet, [{ transform: fresh ? 'translate(-1.5px,1.5px)' : 'translateX(1.5px)' }, { transform: 'none' }], { duration: 90 });
    move(roll, [{ transform: 'translateY(1.5px)' }, { transform: 'none' }], { duration: 90 });
    if (!moves() || !fresh.trim() || fresh.length > 30) return;
    const ink = document.createElement('span'); ink.className = 'ink'; ink.textContent = fresh;
    ghost.style.cssText = `left:${text.offsetLeft}px;top:${text.offsetTop}px;width:${text.clientWidth}px;height:${text.clientHeight}px`;
    ghost.replaceChildren(now.slice(0, a), ink, now.slice(a + fresh.length)); ghost.scrollTop = text.scrollTop;
    clearTimeout(timer); timer = setTimeout(() => ghost.replaceChildren(), 420);
  };
  text.addEventListener('compositionstart', () => { composing = true; });
  text.addEventListener('compositionend', () => { composing = false; setTimeout(strike); });
  text.addEventListener('input', () => { if (composing) play('type'); else strike(); });
  text.addEventListener('scroll', () => { ghost.scrollTop = text.scrollTop; }, { passive: true });
}
