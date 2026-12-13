import { test } from 'node:test';
import assert from 'node:assert';
import { CONFIG, LEVELS, newGame, step, shoot, passTo, pickMate, rand } from '../src/rules.js';

const run = (g, n, inp = {}) => { for (let i = 0; i < n; i++) step(g, inp); };
const live = (seed = 1) => { const g = newGame(seed); run(g, 70); return g; };

test('same seed, same game', () => {
  const a = newGame(7), b = newGame(7);
  run(a, 3000, { mx: 1, mz: 0.2 }); run(b, 3000, { mx: 1, mz: 0.2 });
  assert.deepStrictEqual(a, b);
  const c = newGame(8); run(c, 3000, { mx: 1, mz: 0.2 });
  assert.notDeepStrictEqual(a.teams, c.teams);
});

test('rand is in [0,1) and seeded', () => {
  const g = { seed: 3 }, h = { seed: 3 };
  for (let i = 0; i < 100; i++) { const v = rand(g); assert.ok(v >= 0 && v < 1); assert.strictEqual(v, rand(h)); }
});

test('puck bounces off the side boards and loses a little speed', () => {
  const g = live(); const p = g.puck; p.owner = null; p.x = 0; p.z = 12.5; p.vx = 0; p.vz = 10; p.lock = 9; p.lockT = 0; p.lockI = 1;
  g.teams[0].forEach((s) => (s.x = -20)); g.teams[1].forEach((s) => (s.x = 20));
  run(g, 20);
  assert.ok(p.vz < 0 && Math.abs(p.vz) < 10);
});

test('a puck over the goal line inside the posts scores for the attacker, then faces off', () => {
  const g = live(); const p = g.puck; p.owner = null; p.x = 27.9; p.z = 0; p.vx = 20; p.vz = 0; p.lock = 9; p.lockT = 0; p.lockI = 1;
  g.teams[1][0].z = 9; // goalie out of the way
  run(g, 5);
  assert.deepStrictEqual(g.score, [1, 0]);
  assert.strictEqual(g.phase, 'pause');
  let n = 0; while (g.phase !== 'play' && n++ < 400) step(g, {});
  assert.strictEqual(g.phase, 'play');
  assert.strictEqual(g.puck.x, 0);
});

test('a puck wide of the posts is not a goal', () => {
  const g = live(); const p = g.puck; p.owner = null; p.x = 27.9; p.z = 4; p.vx = 20; p.vz = 0; p.lock = 9; p.lockT = 0; p.lockI = 1;
  run(g, 5);
  assert.deepStrictEqual(g.score, [0, 0]);
});

test('the goalie blocks a shot at the middle', () => {
  const g = live(); const p = g.puck; p.owner = null; p.x = 20; p.z = 0; p.vx = 25; p.vz = 0; p.lock = 9; p.lockT = 0; p.lockI = 1;
  g.teams[1][0].z = 0;
  run(g, 60);
  assert.deepStrictEqual(g.score, [0, 0]);
});

test('flick shoots the carried puck at the chosen speed and direction', () => {
  const g = live(); const me = g.teams[0][g.ctl];
  g.puck.owner = { t: 0, i: g.ctl }; g.puck.x = me.x; g.puck.z = me.z;
  shoot(g, 0, g.ctl, 0, 1, 1);
  assert.ok(Math.abs(g.puck.vz - CONFIG.puck.shotMax) < 1e-9 && Math.abs(g.puck.vx) < 1e-9);
  assert.strictEqual(g.puck.owner, null);
});

test('d-pad pass sends the puck to the teammate in that direction', () => {
  const g = live(); const i = 4;
  g.ctl = i; g.puck.owner = { t: 0, i };
  const s = g.teams[0][i]; s.x = 0; s.z = 0; g.teams[0][3].x = 0; g.teams[0][3].z = -8; g.teams[0][5].x = 0; g.teams[0][5].z = 8;
  g.teams[0][1].x = -10; g.teams[0][2].x = -10;
  assert.strictEqual(pickMate(g, 0, i, 0, 1), 5);
  assert.strictEqual(pickMate(g, 0, i, 0, -1), 3);
  step(g, { pass: { dx: 0, dz: 1 } });
  assert.strictEqual(g.puck.owner, null);
  assert.ok(g.puck.vz > 10);
});

test('d-pad on defense pokes: lunges at the carrier at top speed and can win the puck', () => {
  let wins = 0;
  for (let k = 1; k <= 20; k++) {
    const g = live(k); g.ctl = 4; const me = g.teams[0][4], c = g.teams[1][1];
    me.x = 0; me.z = 0; c.x = 1.5; c.z = 0; g.puck.owner = { t: 1, i: 1 }; g.manual = 9;
    step(g, { pass: { dx: 0, dz: 1 } });
    assert.ok(Math.hypot(me.vx, me.vz) <= CONFIG.skater.speed + 1e-6);
    if (g.puck.owner && g.puck.owner.t === 0) wins++;
  }
  assert.ok(wins > 5 && wins < 20);
});

test('a fresh pass cannot be picked off by the other team for a moment', () => {
  const g = live(); g.puck.owner = { t: 0, i: 4 };
  const s = g.teams[0][4]; s.x = 0; s.z = 0; g.teams[0][5].x = 8; g.teams[0][5].z = 0; g.teams[1][1].x = 1.5; g.teams[1][1].z = 0;
  passTo(g, 0, 4, 5);
  step(g, {});
  assert.ok(!g.puck.owner || g.puck.owner.t === 0);
});

test('the clock runs three periods then the game ends', () => {
  const g = newGame(2); g.phase = 'play';
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 60 * 60 * 6) step(g, {});
  assert.strictEqual(g.phase, 'over');
  assert.ok(g.period === 3 || (g.period === 4 && g.score[0] === g.score[1]));
  const snap = JSON.stringify(g); step(g, { mx: 1 }); assert.strictEqual(JSON.stringify(g), snap);
});

test('passTo locks the passer out of an instant re-pickup', () => {
  const g = live(); g.puck.owner = { t: 0, i: 4 };
  passTo(g, 0, 4, 5);
  assert.ok(g.puck.lock > 0);
});

test('a tie after period 3 goes to sudden death and the next goal ends the game', () => {
  const g = newGame(2); g.phase = 'play'; g.period = 3; g.clock = 0.01; g.score = [1, 1];
  step(g, {}); step(g, {});
  assert.strictEqual(g.period, 4);
  run(g, 200);
  const p = g.puck; p.owner = null; p.x = 27.9; p.z = 0; p.vx = 20; p.vz = 0; p.lock = 9; p.lockT = 0; p.lockI = 1; g.teams[1][0].z = 9;
  run(g, 5);
  assert.strictEqual(g.phase, 'over');
  assert.deepStrictEqual(g.score, [2, 1]);
});

test('no non-finite numbers after a long game with input', () => {
  const g = newGame(5); let n = 0;
  while (g.phase !== 'over' && n++ < 60 * 60 * 8) step(g, { mx: Math.sin(n / 50), mz: Math.cos(n / 70), pass: n % 90 === 0 ? { dx: 1, dz: 0 } : null, shoot: n % 150 === 0 ? { dx: 1, dz: 0.2, power: 1 } : null });
  const ok = (o) => Object.values(o).every((v) => (typeof v === 'number' ? Number.isFinite(v) : v && typeof v === 'object' ? ok(v) : true));
  assert.ok(ok(g.teams.flat().reduce((a, s, i) => ({ ...a, [i]: s }), {})) && ok(g.puck));
});

test('aim assist pulls a near-goal flick toward the goal mouth', () => {
  const g = live(); const me = g.teams[0][g.ctl]; me.x = 14; me.z = 0;
  g.puck.owner = { t: 0, i: g.ctl };
  step(g, { shoot: { dx: 1, dz: 0.3, power: 1 } });
  assert.ok(g.puck.vz / g.puck.vx < 0.3 / 1 * 0.5);
});

test('three levels, unknown falls back to easy', () => {
  assert.deepStrictEqual(LEVELS, ['easy', 'medium', 'hard']);
  assert.strictEqual(newGame(1).level, 'easy');
  assert.strictEqual(newGame(1, 'hard').level, 'hard');
  assert.strictEqual(newGame(1, 'nope').level, 'easy');
  });

test('each level is harder than the last: more CPU shots, smaller aim assist', () => {
  const L = CONFIG.levels, sh = (k) => L[k].ai.shootPerSec ?? CONFIG.ai.shootPerSec;
  assert.ok(sh('easy') < sh('medium') && sh('medium') < sh('hard'));
  assert.ok(L.easy.assist > L.medium.assist && L.medium.assist > L.hard.assist);
  assert.ok(L.easy.steal < L.medium.steal && L.medium.steal < L.hard.steal);
  const r = (k) => L[k].ai.shootRange; assert.ok(r('easy') < r('medium') && r('medium') < r('hard'));
  const n = (k) => L[k].ai.aimNoise; assert.ok(n('easy') > n('medium') && n('medium') > n('hard'));
});

test('every level is deterministic and finishes', () => {
  for (const lv of LEVELS) {
    const a = newGame(4, lv), b = newGame(4, lv); let n = 0;
    while (a.phase !== 'over' && n++ < 60 * 60 * 8) { step(a, { mx: 1 }); step(b, { mx: 1 }); }
    assert.strictEqual(a.phase, 'over'); assert.deepStrictEqual(a, b);
  }
});

test('hard CPU creates more chances than easy against an idle player', () => {
  const shots = (lv) => { let s = 0; for (let k = 1; k <= 4; k++) { const g = newGame(k, lv); let n = 0; while (g.phase !== 'over' && n++ < 60 * 60 * 8) { step(g, {}); s += g.ev.filter((e) => e.k === 'shot' && e.t === 1).length; } } return s; };
  assert.ok(shots('hard') > shots('easy'));
});

test('both teams have equal speed on every level: no level overrides speed', () => {
  for (const lv of LEVELS) {
    const L = CONFIG.levels[lv];
    assert.ok(!('speedMul' in L.ai) && !('speed' in L.goalie) && !('accel' in L.ai));
  }
  assert.strictEqual(CONFIG.ai.speedMul, 1);
  for (const lv of LEVELS) {
    const g = newGame(3, lv); let n = 0; const top = [0, 0];
    while (g.phase !== 'over' && n++ < 60 * 60 * 4) {
      step(g, { mx: 0, mz: 0 });
      for (let t = 0; t < 2; t++) for (let i = 0; i < 6; i++) top[t] = Math.max(top[t], Math.hypot(g.teams[t][i].vx, g.teams[t][i].vz));
    }
    assert.ok(top[0] <= CONFIG.skater.speed + 1e-6 && top[1] <= CONFIG.skater.speed + 1e-6, `${lv} ${top}`);
  }
});
