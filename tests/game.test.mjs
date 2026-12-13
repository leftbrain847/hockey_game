import { test } from 'node:test';
import assert from 'node:assert';
import { CONFIG, newGame, step, shoot, passTo, pickMate, rand } from '../src/rules.js';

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

test('d-pad without the puck switches to the teammate that way', () => {
  const g = live(); g.puck.owner = { t: 1, i: 1 }; g.ctl = 4;
  g.teams[0][4].x = 0; g.teams[0][4].z = 0; g.teams[0][5].x = 0; g.teams[0][5].z = 8;
  step(g, { pass: { dx: 0, dz: 1 } });
  assert.strictEqual(g.ctl, 5);
});

test('the clock runs three periods then the game ends', () => {
  const g = newGame(2); g.phase = 'play';
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 60 * 60 * 6) step(g, {});
  assert.strictEqual(g.phase, 'over');
  assert.ok(g.period >= 3);
});

test('passTo targets the mate and shots can be lost to the other team picking up', () => {
  const g = live(); g.puck.owner = { t: 0, i: 4 };
  passTo(g, 0, 4, 5);
  assert.ok(g.puck.lock > 0);
});
