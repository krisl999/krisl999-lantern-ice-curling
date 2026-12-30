// Node tests for the pure curling rules in game/src/logic.js.
// Run: node tests/logic.test.mjs   (exits non-zero on any failure)
import assert from 'node:assert/strict';
import { scoreEnd, nextHammer, throwerFor, collide, stepStone,
         stoppingDistance, speedForDistance, simulateThrow } from '../game/src/logic.js';

const HOUSE = { x: 640, y: 216, r: 120 };
const S = (team, x, y) => ({ team, x, y, r: 17, vx: 0, vy: 0, curl: 0 });
let n = 0;
const check = (name, fn) => { fn(); n++; console.log('ok -', name); };

check('empty house scores nobody', () => {
  assert.deepEqual(scoreEnd([], HOUSE), { scorer: null, points: 0, counting: 0 });
});
check('closest team scores stones nearer than opponent best', () => {
  const stones = [S('amber', 640, 202), S('amber', 660, 220),
                  S('cyan', 690, 202), S('amber', 720, 202)];
  const r = scoreEnd(stones, HOUSE);
  assert.equal(r.scorer, 'amber'); assert.equal(r.points, 2);
});
check('stones outside the house do not count', () => {
  const r = scoreEnd([S('cyan', 640, 420)], HOUSE);
  assert.equal(r.scorer, null);
});
check('stone just touching the ring counts', () => {
  const r = scoreEnd([S('amber', 640, 216 + 120 + 16)], HOUSE);
  assert.equal(r.scorer, 'amber'); assert.equal(r.points, 1);
});
check('hammer passes to the loser, blank end keeps it', () => {
  assert.equal(nextHammer('cyan', 'amber'), 'cyan');
  assert.equal(nextHammer('cyan', 'cyan'), 'amber');
  assert.equal(nextHammer('amber', null), 'amber');
});
check('throws alternate and hammer throws last (stone 16)', () => {
  const order = Array.from({ length: 16 }, (_, i) => throwerFor(i, 'cyan'));
  assert.equal(order[0], 'amber'); assert.equal(order[15], 'cyan');
  assert.equal(order.filter((t) => t === 'amber').length, 8);
  assert.equal(order.filter((t) => t === 'cyan').length, 8);
});
check('head-on collision transfers momentum', () => {
  const a = { ...S('amber', 0, 0), vx: 200, vy: 0 };
  const b = { ...S('cyan', 29, 0), vx: 0, vy: 0 };
  assert.equal(collide(a, b, 0.92), true);
  assert.ok(b.vx > 170, 'struck stone flies: ' + b.vx);
  assert.ok(a.vx < 30, 'striker nearly stops: ' + a.vx);
});
check('separating stones do not gain energy', () => {
  const a = { ...S('amber', 0, 0), vx: -50, vy: 0 };
  const b = { ...S('cyan', 29, 0), vx: 50, vy: 0 };
  collide(a, b); assert.equal(a.vx, -50); assert.equal(b.vx, 50);
});
check('friction stops a draw-weight stone near the house', () => {
  const s = { ...S('amber', 640, 716), vy: -speedForDistance(514) };
  for (let i = 0; i < 60 * 30 && Math.hypot(s.vx, s.vy) > 0; i++)
    stepStone(s, 1 / 60, { friction: 26 });
  assert.ok(Math.abs(s.y - 202) < 22, 'rested at y=' + s.y.toFixed(1));
});
check('sweeping makes the stone run farther and straighter', () => {
  const run = (sweep) => {
    const s = { ...S('amber', 640, 716), vy: -180, curl: 1 };
    for (let i = 0; i < 60 * 30 && Math.hypot(s.vx, s.vy) > 0; i++)
      stepStone(s, 1 / 60, { friction: 26, sweep });
    return s;
  };
  const plain = run(0), swept = run(1);
  assert.ok(swept.y < plain.y - 40, 'swept farther: ' + swept.y + ' vs ' + plain.y);
  assert.ok(Math.abs(swept.x - 640) < Math.abs(plain.x - 640), 'swept straighter');
});
check('curl bends the path sideways', () => {
  const s = { ...S('amber', 640, 716), vy: -180, curl: 1 };
  for (let i = 0; i < 60 * 30 && Math.hypot(s.vx, s.vy) > 0; i++)
    stepStone(s, 1 / 60, { friction: 26 });
  assert.ok(s.x > 655, 'curled right to x=' + s.x.toFixed(1));
});
check('stopping distance inverts speedForDistance', () => {
  assert.ok(Math.abs(stoppingDistance(speedForDistance(500)) - 500) < 1e-9);
});

check('sweeping helps but cannot launch a draw out of the house', () => {
  const s = { ...S('amber', 640, 716), vy: -speedForDistance(514), curl: 0.5 };
  for (let i = 0; i < 60 * 30 && Math.hypot(s.vx, s.vy) > 0; i++)
    stepStone(s, 1 / 60, { friction: 26, sweep: 1 });
  assert.ok(s.y > 88, 'fully swept draw stays on sheet, y=' + s.y.toFixed(0));
});
check('curl drift at draw weight is a nudge, not a house-width', () => {
  const s = { ...S('amber', 640, 716), vy: -speedForDistance(500), curl: 0.5 };
  for (let i = 0; i < 60 * 30 && Math.hypot(s.vx, s.vy) > 0; i++)
    stepStone(s, 1 / 60, { friction: 26 });
  assert.ok(s.x > 655 && s.x < 695, 'drifted to x=' + s.x.toFixed(0));
});
check('exactly equal closest stones score nobody (blank end)', () => {
  const r = scoreEnd([S('amber', 640, 240), S('cyan', 640, 192)], HOUSE);
  assert.deepEqual(r, { scorer: null, points: 0, counting: 0 });
  assert.equal(nextHammer('cyan', r.scorer), 'cyan');
});
check('coincident stones separate instead of passing through', () => {
  const a = S('amber', 640, 216), b = S('cyan', 640, 216);
  assert.equal(collide(a, b), true);
  assert.ok(Math.hypot(b.x - a.x, b.y - a.y) >= 33.9);
});
check('guard in front of house does not score', () => {
  const r = scoreEnd([S('amber', 640, 372)], HOUSE);
  assert.equal(r.scorer, null);
});


// --- shot simulation: the same physics the CPU uses to choose calls ---
const HACK = { x: 640, y: 716 };
const powerFor = (target, extra = 0, sweep = 0) => {
  const dist = Math.hypot(target.x - HACK.x, target.y - HACK.y);
  const speed = speedForDistance(dist + extra, 26 * (1 - 0.12 * sweep * 0.85));
  return Math.min(100, Math.max(4, (speed - 90) / 2.2));
};
const angleTo = (t) => Math.atan2(t.y - HACK.y, t.x - HACK.x);
check('simulated draw stops in the house and scores', () => {
  const out = simulateThrow([], { team: 'amber', x: HACK.x, y: HACK.y,
    angle: angleTo(HOUSE), power: powerFor(HOUSE), curl: 0 },
    { friction: 26, farHog: 412 });
  const r = scoreEnd(out, HOUSE);
  assert.equal(r.scorer, 'amber'); assert.equal(r.points, 1);
});
check('simulated freeze stops touching and steals the count', () => {
  const opp = S('cyan', 640, 182); // cyan counting, beyond the button
  const target = { x: opp.x, y: opp.y + 36 };
  const out = simulateThrow([opp], { team: 'amber', x: HACK.x, y: HACK.y,
    angle: angleTo(target), power: powerFor(target), curl: 0 },
    { friction: 26, farHog: 412 });
  const mine = out.find((s) => s.team === 'amber');
  const gap = Math.hypot(mine.x - opp.x, mine.y - opp.y) - 34;
  assert.ok(gap < 8, 'freeze gap ' + gap.toFixed(1) + 'px');
  assert.equal(scoreEnd(out, HOUSE).scorer, 'amber');
});
check('simulated takeout removes the counting stone', () => {
  const opp = S('cyan', 656, 206);
  const out = simulateThrow([opp], { team: 'amber', x: HACK.x, y: HACK.y,
    angle: angleTo(opp), power: powerFor(opp, 240), curl: 0 },
    { friction: 26, farHog: 412 });
  assert.ok(!out.some((s) => s.team === 'cyan'), 'cyan removed');
});
check('simulated hogged stone is removed', () => {
  const out = simulateThrow([], { team: 'amber', x: HACK.x, y: HACK.y,
    angle: -Math.PI / 2, power: 12, curl: 0 }, { friction: 26, farHog: 412 });
  assert.equal(out.length, 0);
});
check('resting stones carry no curl into the next throw', () => {
  const resting = { ...S('cyan', 640, 300), curl: 1 };
  const out = simulateThrow([resting], { team: 'amber', x: HACK.x, y: HACK.y,
    angle: -Math.PI / 2, power: powerFor({ x: 640, y: 372 }), curl: 0 },
    { friction: 26, farHog: 412 });
  assert.ok(out.every((s) => s.curl === 0));
});

check('full sweeping rescues a short draw but only by ~40px', () => {
  const rest = (sweepTarget) => simulateThrow([],
    { team: 'amber', x: 640, y: 716, angle: -Math.PI / 2, power: 33, curl: 0 },
    { friction: 26, farHog: 412, sweepTarget })[0].y;
  const extra = rest(0) - rest(1);
  assert.ok(extra > 15 && extra < 55, 'sweep extra ' + extra.toFixed(1) + 'px');
});

console.log('\n' + n + ' tests passed');
