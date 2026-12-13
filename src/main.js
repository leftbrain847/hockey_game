import { newGame, step, CONFIG, LEVELS } from './rules.js';
import { createView } from './view.js';

const $ = (id) => document.getElementById(id);
const view = createView($('c'));
let level = 'easy';
try { const v = localStorage.getItem('hockey.level'); if (LEVELS.includes(v)) level = v; } catch { /* storage blocked: the choice holds for this session */ }
const seed = () => (Date.now() & 0xffff) + 1;
let g = newGame(seed(), level), paused = false;
const lvBtns = [...document.querySelectorAll('#lv button')];
const mark = () => lvBtns.forEach((b) => b.classList.toggle('on', b.dataset.lv === level));
for (const b of lvBtns) b.addEventListener('click', () => { level = b.dataset.lv; mark(); try { localStorage.setItem('hockey.level', level); } catch { /* ignore */ } });
mark();
const setPause = (p) => { paused = p && $('over').classList.contains('hide'); $('pause').classList.toggle('hide', !paused); inp.mx = inp.mz = 0; inp.pass = inp.shoot = null; };
$('pbtn').addEventListener('click', () => setPause(true));
$('resume').addEventListener('click', () => setPause(false));
$('again').addEventListener('click', () => { setPause(false); g = newGame(seed(), level); $('res').textContent = 'Pick a level, then play.'; $('go').textContent = 'Play'; $('over').classList.remove('hide'); });
addEventListener('blur', () => setPause(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });
const inp = { mx: 0, mz: 0, pass: null, shoot: null };
const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

function stick(el, move, end) {
  const knob = el.firstElementChild, R = 52; let id = null, px = 0, pz = 0, peak = [0, 0, 0];
  const upd = (e) => {
    const b = el.getBoundingClientRect(); let dx = e.clientX - (b.left + b.width / 2), dz = e.clientY - (b.top + b.height / 2);
    const l = Math.hypot(dx, dz), k = l > R ? R / l : 1; dx *= k; dz *= k; px = dx / R; pz = dz / R;
    knob.style.transform = `translate(${dx}px,${dz}px)`;
    const m = Math.hypot(px, pz); if (m >= peak[2]) peak = [px, pz, m];
    move(px, pz);
  };
  el.addEventListener('pointerdown', (e) => { id = e.pointerId; el.setPointerCapture(id); peak = [0, 0, 0]; upd(e); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) upd(e); });
  const up = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; end(peak); px = pz = 0; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
stick($('skate'), (x, z) => { inp.mx = -z; inp.mz = x; }, () => { inp.mx = inp.mz = 0; });
stick($('flick'), () => {}, ([x, z, m]) => { if (m > 0.35) inp.shoot = { dx: -z, dz: x, power: Math.min(1, (m - 0.35) / 0.65 * 0.7 + 0.3) }; });
for (const b of document.querySelectorAll('#dpad button')) b.addEventListener('pointerdown', () => { inp.pass = { dx: -b.dataset.z, dz: +b.dataset.x }; });
let kb = false; const keys = new Set(), K = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] };
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'p' || k === 'escape') { if (!e.repeat) setPause(!paused); return; }
  if (paused) return;
  keys.add(k);
  if (K[k]) inp.pass = { dx: -K[k][1], dz: K[k][0] };
  if (k === ' ') { const [x, z] = [(keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0), (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0)]; inp.shoot = { dx: -z || 1, dz: x, power: 1 }; }
});
addEventListener('blur', () => keys.clear());
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

let msgT = 0;
const say = (t, s = 1.5) => { $('msg').textContent = t; msgT = s; };
function show() {
  $('you').textContent = 'YOU ' + g.score[0]; $('cpu').textContent = g.score[1] + ' CPU';
  $('clk').textContent = (g.period > CONFIG.period.count ? 'OT ' : 'P' + g.period + ' ') + mmss(g.clock);
}
function start() { g = newGame(seed(), level); $('over').classList.add('hide'); $('msg').textContent = ''; show(); }
$('go').addEventListener('click', start);

let last = 0, acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  if (!$('over').classList.contains('hide')) { view.draw(g, dt); requestAnimationFrame(frame); return; }
  if (paused) { view.draw(g, 0); requestAnimationFrame(frame); return; }
  acc += dt;
  while (acc >= CONFIG.dt) {
    if (keys.size || kb) { kb = keys.size > 0; const x = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0), z = (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0); inp.mx = -z; inp.mz = x; }
    step(g, inp); inp.pass = inp.shoot = null; acc -= CONFIG.dt;
    for (const e of g.ev) {
      if (e.k === 'goal') say(e.t === 0 ? 'GOAL!' : 'They scored', 1.6);
      if (e.k === 'period') say('Period ' + g.period + (g.period > CONFIG.period.count ? ' (sudden death)' : ''), 1.6);
      if (e.k === 'over') {
        const [a, b] = g.score; $('res').textContent = (a > b ? 'You win ' : a < b ? 'You lose ' : 'Draw ') + a + '–' + b;
        $('go').textContent = 'Play again'; $('over').classList.remove('hide');
      }
    }
  }
  if (msgT > 0 && (msgT -= dt) <= 0) $('msg').textContent = '';
  show(); view.draw(g, dt); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
