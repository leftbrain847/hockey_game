// Pure, deterministic hockey rules: no clock, no Math.random, no I/O. Randomness comes from the seed in the state.
// Team 0 is the player (attacks +x), team 1 the computer (attacks -x). Each team: index 0 goalie, 1-5 skaters.
export const CONFIG = {
  dt: 1 / 60,
  rink: { hx: 30, hz: 13, goalX: 28, goalHalf: 1.7 },
  period: { count: 3, seconds: 60 },
  faceoffPause: 1, goalPause: 1.8,
  skater: { speed: 7.5, accel: 28, radius: 0.6, carryMul: 0.95, turn: 14 },
  puck: { drag: 0.25, bounce: 0.75, radius: 0.15, pickup: 1.15, pickupMax: 20, carry: 0.95, lock: 0.4, pass: 16, shotMin: 18, shotMax: 32 },
  steal: { dist: 1.05, perSec: 1.3, cooldown: 0.7, kick: 7, carrierLock: 0.45 },
  goalie: { x: 27, speed: 7, radius: 0.85, skill: 1, rest: 0.45 },
  ai: { shootRange: 13, shootPerSec: 1.8, passPerSec: 1.6, pressure: 3, aimNoise: 0.1, support: 5.5, chasers: 2, speedMul: 1 },
  // Difficulty: CPU-team overrides. Never speed (skating, goalie): both teams skate and guard at the same speed on every level.
  levels: {
    easy: { label: 'Easy', ai: { shootRange: 9, shootPerSec: 1, aimNoise: 0.2, chasers: 1 }, goalie: {}, steal: 0.15, assist: 0.7 },
    medium: { label: 'Medium', ai: { shootRange: 11, shootPerSec: 1.5, passPerSec: 1.4, aimNoise: 0.12, chasers: 2 }, goalie: {}, steal: 0.4, assist: 0.5 },
    hard: { label: 'Hard', ai: { shootRange: 13, shootPerSec: 2.2, passPerSec: 1.8, aimNoise: 0.07, chasers: 2 }, goalie: {}, steal: 0.8, assist: 0.3 },
  },
  // D-pad on defense: lunge at the carrier and try to take the puck. oppLock: a fresh pass can't be picked off at once.
  poke: { reach: 2.4, chance: 0.8, cooldown: 0.5 }, oppLock: 0.3,
  switchHold: 1, switchGain: 1.5, passCone: 0.35,
};
// depth (x from own goal side, toward attack) and lane (z) per skater index
export const ROLES = [null, { dep: -8, lane: -4.5 }, { dep: -8, lane: 4.5 }, { dep: 6, lane: -7 }, { dep: 0, lane: 0 }, { dep: 6, lane: 7 }];
export const dir = (t) => (t === 0 ? 1 : -1);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const unit = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };

export function rand(g) {
  g.seed = (g.seed + 0x6d2b79f5) | 0;
  let t = g.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const mk = (x, z, fx) => ({ x, z, vx: 0, vz: 0, fx, fz: 0, cd: 0 });

export function faceoff(g) {
  const C = CONFIG;
  g.teams = [0, 1].map((t) => {
    const d = dir(t);
    return ROLES.map((r, i) => (i === 0 ? mk(-d * C.goalie.x, 0, d) : mk(-d * (Math.abs(r.dep) * 0.5 + 2.5), r.lane, d)));
  });
  g.puck = { x: 0, z: 0, vx: 0, vz: 0, owner: null, lockT: -1, lockI: -1, lock: 0, oppT: -1, oppLock: 0 };
  g.ctl = 4;
}

export const LEVELS = ['easy', 'medium', 'hard'];
export function newGame(seed = 1, level = 'easy') {
  const g = { level: LEVELS.includes(level) ? level : 'easy', seed, period: 1, clock: CONFIG.period.seconds, score: [0, 0], phase: 'pause', pause: CONFIG.faceoffPause, reset: false, manual: 0, pokeCd: 0, ev: [], ticks: 0 };
  faceoff(g);
  return g;
}

function release(g, vx, vz, from, safe = false) {
  const p = g.puck, o = p.owner;
  p.lockT = o.t; p.lockI = o.i; p.lock = CONFIG.puck.lock;
  p.vx = vx; p.vz = vz; p.owner = null;
  if (safe) { p.oppT = 1 - p.lockT; p.oppLock = CONFIG.oppLock; }
  p.x = from.x; p.z = from.z;
}
export function shoot(g, t, i, dx, dz, power, noise = 0) {
  const P = CONFIG.puck, s = g.teams[t][i];
  let [ux, uz] = unit(dx, dz);
  const a = Math.atan2(uz, ux) + noise;
  ux = Math.cos(a); uz = Math.sin(a);
  const sp = P.shotMin + (P.shotMax - P.shotMin) * clamp(power, 0, 1);
  release(g, ux * sp, uz * sp, { x: s.x + ux * P.carry, z: s.z + uz * P.carry });
  s.fx = ux; s.fz = uz;
  g.ev.push({ k: 'shot', t });
}
export function passTo(g, t, i, j) {
  const P = CONFIG.puck, s = g.teams[t][i], m = g.teams[t][j];
  const [ux, uz] = unit(m.x + m.vx * 0.35 - s.x, m.z + m.vz * 0.35 - s.z);
  release(g, ux * P.pass, uz * P.pass, { x: s.x + ux * P.carry, z: s.z + uz * P.carry }, true);
  s.fx = ux; s.fz = uz;
  g.ev.push({ k: 'pass', t });
}
// best teammate in the direction (dx,dz): -1 if none inside the cone
export function pickMate(g, t, i, dx, dz) {
  const s = g.teams[t][i], [ux, uz] = unit(dx, dz);
  let best = -1, bs = CONFIG.passCone;
  for (let j = 1; j < 6; j++) {
    if (j === i) continue;
    const m = g.teams[t][j], dist = Math.hypot(m.x - s.x, m.z - s.z) || 1;
    const sc = ((m.x - s.x) * ux + (m.z - s.z) * uz) / dist - dist / 80;
    if (sc > bs) { bs = sc; best = j; }
  }
  return best;
}

// Aim assist: a flick within CONFIG.assist radians of the line to the goal mouth is pulled toward it.
function aimAssist(g, s) {
  const me = g.teams[0][g.ctl], A = CONFIG.levels[g.level].assist, gz = clamp(me.z, -CONFIG.rink.goalHalf * 0.6, CONFIG.rink.goalHalf * 0.6);
  const ga = Math.atan2(gz - me.z, CONFIG.rink.goalX - me.x), sa = Math.atan2(s.dz, s.dx);
  let d = ga - sa; d = Math.atan2(Math.sin(d), Math.cos(d));
  if (Math.abs(d) > A) return s;
  const a = sa + d * 0.7;
  return { dx: Math.cos(a), dz: Math.sin(a) };
}

// D-pad without the puck: lunge at the carrier (or the loose puck) at normal top speed and try to take it.
function poke(g, me) {
  const C = CONFIG, p = g.puck;
  if (g.pokeCd > 0 || (p.owner && p.owner.t === 0)) return;
  g.pokeCd = C.poke.cooldown;
  const tgt = p.owner ? g.teams[p.owner.t][p.owner.i] : p, [ux, uz] = unit(tgt.x - me.x, tgt.z - me.z);
  me.vx = ux * C.skater.speed; me.vz = uz * C.skater.speed;
  if (p.owner && Math.hypot(tgt.x - me.x, tgt.z - me.z) < C.poke.reach && rand(g) < C.poke.chance) {
    p.owner = { t: 0, i: g.ctl }; p.lock = 0; g.ev.push({ k: 'steal', t: 0 });
  }
}

function goalieStep(g, t, dt) {
  const C = CONFIG, G = { ...C.goalie, ...C.levels[g.level].goalie }, p = g.puck, s = g.teams[t][0], d = dir(t), gx = -d * G.x;
  let rest = p.z * G.rest, tz = rest;
  if (p.vx * d < -1) tz = rest + (p.z + p.vz * (Math.abs(gx - p.x) / Math.abs(p.vx)) - rest) * G.skill;
  tz = clamp(tz, -C.rink.goalHalf - 0.6, C.rink.goalHalf + 0.6);
  const dz = clamp(tz - s.z, -G.speed * dt, G.speed * dt);
  s.vz = dz / dt; s.vx = 0; s.z += dz; s.x = gx;
  s.fx = d; s.fz = 0;
  const px = p.x - s.x, pz = p.z - s.z, dist = Math.hypot(px, pz);
  if (!p.owner && dist < G.radius + C.puck.radius) {
    const [nx, nz] = unit(px, pz);
    const vn = p.vx * nx + p.vz * nz;
    if (vn < 0) { p.vx -= (1 + 0.5) * vn * nx; p.vz -= (1 + 0.5) * vn * nz; }
    p.vx += nx * 2; p.vz += nz * 2;
    p.x = s.x + nx * (G.radius + C.puck.radius); p.z = s.z + nz * (G.radius + C.puck.radius);
    g.ev.push({ k: 'save', t });
  }
}

function aiSkater(g, t, i, dt, want) {
  const C = CONFIG, A = t === 1 ? { ...C.ai, ...C.levels[g.level].ai } : C.ai, p = g.puck, s = g.teams[t][i], d = dir(t), opp = g.teams[1 - t], r = ROLES[i];
  const gxp = d * C.rink.goalX;
  const own = p.owner && p.owner.t === t;
  if (p.owner && p.owner.t === t && p.owner.i === i) {
    let ax = gxp - s.x, az = -s.z * 0.3, near = 1e9;
    for (let k = 1; k < 6; k++) {
      const o = opp[k], ox = s.x - o.x, oz = s.z - o.z, dd = Math.hypot(ox, oz) || 1;
      near = Math.min(near, dd);
      if (dd < 4 && ox * d < 1.5) { ax += (ox / (dd * dd)) * 18; az += (oz / (dd * dd)) * 18; }
    }
    const adx = Math.abs(gxp - s.x);
    if (adx < A.shootRange && Math.abs(s.z) < adx * 1.2 + 3 && rand(g) < A.shootPerSec * dt) {
      const gl = opp[0], aimZ = (gl.z > 0 ? -1 : 1) * C.rink.goalHalf * 0.75;
      shoot(g, t, i, gxp - s.x, aimZ - s.z, 0.6 + 0.4 * rand(g), (rand(g) - 0.5) * 2 * A.aimNoise);
      return;
    }
    if (near < A.pressure && rand(g) < A.passPerSec * dt) {
      let best = -1, bs = -1e9;
      for (let j = 1; j < 6; j++) {
        if (j === i) continue;
        const m = g.teams[t][j];
        let open = 9;
        for (let k = 1; k < 6; k++) open = Math.min(open, Math.hypot(opp[k].x - m.x, opp[k].z - m.z));
        const sc = (m.x - s.x) * d * 0.5 + open * 2;
        if (open > 2.5 && sc > bs) { bs = sc; best = j; }
      }
      if (best > 0) { passTo(g, t, i, best); return; }
    }
    want.x = ax; want.z = az; want.m = C.skater.carryMul; return;
  }
  let tx, tz, m = A.speedMul;
  const order = g.chase[t];
  if (!own && order.indexOf(i) >= 0 && order.indexOf(i) < A.chasers) { tx = p.x + p.vx * 0.2; tz = p.z + p.vz * 0.2; m = 1; }
  else if (own) {
    const o = g.teams[t][p.owner.i];
    tx = r.dep < 0 ? o.x - d * 6 : o.x + d * A.support; tz = r.lane;
    tx = clamp(tx, -26, 26);
  } else { tx = clamp(d * r.dep * 0.5 + p.x * 0.4 - d * 2, -26, 26); tz = r.lane * 0.7 + p.z * 0.25; }
  want.x = tx - s.x; want.z = tz - s.z; want.m = m * Math.min(1, Math.hypot(want.x, want.z) / 1.5);
}

export function step(g, inp = {}) {
  const C = CONFIG, dt = C.dt, R = C.rink, P = C.puck, p0 = g.puck;
  if (g.phase === 'over') return;
  g.ev = [];
  g.ticks++;
  if (g.phase === 'pause') {
    g.pause -= dt;
    if (g.pause <= 0) { if (g.reset) faceoff(g); g.reset = false; g.phase = 'play'; }
    return;
  }
  g.clock -= dt;
  if (g.clock <= 0) {
    if (g.period < C.period.count) { g.period++; g.clock = C.period.seconds; g.phase = 'pause'; g.pause = C.goalPause; g.reset = true; g.ev.push({ k: 'period' }); return; }
    if (g.score[0] === g.score[1] && g.period === C.period.count) { g.period++; g.clock = C.period.seconds; g.phase = 'pause'; g.pause = C.goalPause; g.reset = true; g.ev.push({ k: 'period' }); return; }
    g.phase = 'over'; g.clock = 0; g.ev.push({ k: 'over' }); return;
  }
  const p = g.puck, T = g.teams;
  // chase order per team (nearest first)
  g.chase = [0, 1].map((t) => [1, 2, 3, 4, 5].sort((a, b) => Math.hypot(T[t][a].x - p.x, T[t][a].z - p.z) - Math.hypot(T[t][b].x - p.x, T[t][b].z - p.z) || a - b));
  // player control
  if (g.manual > 0) g.manual -= dt;
  if (g.pokeCd > 0) g.pokeCd -= dt;
  if (p.owner && p.owner.t === 0) g.ctl = p.owner.i;
  else if (g.manual <= 0) {
    const n = g.chase[0][0];
    if (n !== g.ctl && Math.hypot(T[0][g.ctl].x - p.x, T[0][g.ctl].z - p.z) - Math.hypot(T[0][n].x - p.x, T[0][n].z - p.z) > C.switchGain) g.ctl = n;
  }
  const me = T[0][g.ctl], mine = p.owner && p.owner.t === 0 && p.owner.i === g.ctl;
  if (inp.pass) {
    const j = pickMate(g, 0, g.ctl, inp.pass.dx, inp.pass.dz);
    if (mine) { if (j > 0) passTo(g, 0, g.ctl, j); else { const [ux, uz] = unit(inp.pass.dx, inp.pass.dz); release(g, ux * P.pass, uz * P.pass, { x: me.x + ux * P.carry, z: me.z + uz * P.carry }, true); } }
    else poke(g, me);
  }
  if (inp.shoot && g.puck.owner && g.puck.owner.t === 0 && g.puck.owner.i === g.ctl) { const a = aimAssist(g, inp.shoot); shoot(g, 0, g.ctl, a.dx, a.dz, inp.shoot.power); }
  // skaters
  const want = { x: 0, z: 0, m: 0 };
  for (let t = 0; t < 2; t++) {
    goalieStep(g, t, dt);
    for (let i = 1; i < 6; i++) {
      const s = T[t][i];
      if (t === 0 && i === g.ctl) {
        const mag = Math.min(1, Math.hypot(inp.mx || 0, inp.mz || 0));
        const [ux, uz] = unit(inp.mx || 0, inp.mz || 0);
        want.x = ux; want.z = uz; want.m = mag;
      } else { want.x = want.z = want.m = 0; aiSkater(g, t, i, dt, want); const [ux, uz] = unit(want.x, want.z); want.x = ux; want.z = uz; }
      const carry = g.puck.owner && g.puck.owner.t === t && g.puck.owner.i === i;
      const sp = C.skater.speed * want.m * (carry ? C.skater.carryMul : 1);
      const dvx = want.x * sp - s.vx, dvz = want.z * sp - s.vz, dl = Math.hypot(dvx, dvz), mx = C.skater.accel * dt;
      const k = dl > mx ? mx / dl : 1;
      s.vx += dvx * k; s.vz += dvz * k;
      s.x += s.vx * dt; s.z += s.vz * dt;
      const v = Math.hypot(s.vx, s.vz);
      if (v > 1) { const f = Math.min(1, C.skater.turn * dt); s.fx += (s.vx / v - s.fx) * f; s.fz += (s.vz / v - s.fz) * f; const [a, b] = unit(s.fx, s.fz); s.fx = a; s.fz = b; }
      if (s.cd > 0) s.cd -= dt;
    }
  }
  // separation + bounds
  const all = [];
  for (let t = 0; t < 2; t++) for (let i = 1; i < 6; i++) all.push(T[t][i]);
  const rr = C.skater.radius * 2;
  for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) {
    const A = all[a], B = all[b], dx = B.x - A.x, dz = B.z - A.z, dd = Math.hypot(dx, dz);
    if (dd < rr && dd > 1e-6) { const h = (rr - dd) / 2 / dd; A.x -= dx * h; A.z -= dz * h; B.x += dx * h; B.z += dz * h; }
  }
  for (const s of all) {
    s.x = clamp(s.x, -R.hx + 1.2, R.hx - 1.2); s.z = clamp(s.z, -R.hz + 0.8, R.hz - 0.8);
    if (Math.abs(s.x) > R.goalX - 1 && Math.abs(s.z) < R.goalHalf + 0.6) s.x = Math.sign(s.x) * (R.goalX - 1);
  }
  // puck
  if (p.owner) {
    const o = T[p.owner.t][p.owner.i];
    p.x = o.x + o.fx * P.carry; p.z = o.z + o.fz * P.carry; p.vx = o.vx; p.vz = o.vz;
    // steal
    for (let k = 1; k < 6; k++) {
      const e = T[1 - p.owner.t][k];
      if (e.cd <= 0 && Math.hypot(e.x - o.x, e.z - o.z) < C.steal.dist && rand(g) < C.steal.perSec * (1 - p.owner.t === 1 ? C.levels[g.level].steal : 1) * dt) {
        const [ux, uz] = unit(o.x - e.x + (rand(g) - 0.5), o.z - e.z + (rand(g) - 0.5));
        e.cd = C.steal.cooldown;
        release(g, ux * C.steal.kick, uz * C.steal.kick, { x: o.x + ux * 0.6, z: o.z + uz * 0.6 });
        p.lock = C.steal.carrierLock;
        g.ev.push({ k: 'steal', t: 1 - p.lockT });
        break;
      }
    }
  } else {
    p.x += p.vx * dt; p.z += p.vz * dt;
    const f = Math.exp(-P.drag * dt); p.vx *= f; p.vz *= f;
    if (p.lock > 0) p.lock -= dt;
    if (p.oppLock > 0) p.oppLock -= dt;
    // goal?
    if (Math.abs(p.z) < R.goalHalf && Math.abs(p.x) > R.goalX) {
      const t = p.x > 0 ? 0 : 1;
      g.score[t]++; g.ev.push({ k: 'goal', t });
      g.phase = 'pause'; g.pause = C.goalPause; g.reset = true;
      if (g.period > C.period.count) { g.phase = 'over'; g.ev.push({ k: 'over' }); }
      return;
    }
    if (Math.abs(p.z) > R.hz - P.radius) { p.z = Math.sign(p.z) * (R.hz - P.radius); p.vz = -p.vz * P.bounce; }
    if (Math.abs(p.x) > R.hx - P.radius) { p.x = Math.sign(p.x) * (R.hx - P.radius); p.vx = -p.vx * P.bounce; }
    // pickup
    if (Math.hypot(p.vx, p.vz) < P.pickupMax) {
      let bt = -1, bi = -1, bd = P.pickup;
      for (let t = 0; t < 2; t++) for (let i = 1; i < 6; i++) {
        if (p.lock > 0 && p.lockT === t && p.lockI === i) continue;
        if (p.oppLock > 0 && p.oppT === t) continue;
        const s = T[t][i], dd = Math.hypot(s.x - p.x, s.z - p.z);
        if (dd < bd) { bd = dd; bt = t; bi = i; }
      }
      if (bt >= 0) { p.owner = { t: bt, i: bi }; g.ev.push({ k: 'pick', t: bt }); }
    }
  }
  void p0;
}
