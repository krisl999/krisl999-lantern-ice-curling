// Node tests for the pure curling rules in game/src/logic.js.
// Run: node tests/logic.test.mjs   (exits non-zero on any failure)
import assert from 'node:assert/strict';
import { scoreEnd, nextHammer, throwerFor, collide, stepStone,
         stoppingDistance, speedForDistance, simulateThrow,
         callSucceeded, LANTERNS, lanternsLit,
         isLastLight, darkness, previewReach, litWithRelight, reachWithRelight } from '../game/src/logic.js';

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
check('curl drift at draw weight bends visibly, under a house radius', () => {
  const s = { ...S('amber', 640, 716), vy: -speedForDistance(500), curl: 0.5 };
  for (let i = 0; i < 60 * 30 && Math.hypot(s.vx, s.vy) > 0; i++)
    stepStone(s, 1 / 60, { friction: 26 });
  assert.ok(s.x > 690 && s.x < 760, 'drifted to x=' + s.x.toFixed(0));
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
  return Math.min(100, Math.max(4, (speed - 20) / 1.7));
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
    angle: -Math.PI / 2, power: 40, curl: 0 }, { friction: 26, farHog: 412 });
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
    { team: 'amber', x: 640, y: 716, angle: -Math.PI / 2, power: 84, curl: 0 },
    { friction: 26, farHog: 412, sweepTarget })[0].y;
  const extra = rest(0) - rest(1);
  assert.ok(extra > 15 && extra < 55, 'sweep extra ' + extra.toFixed(1) + 'px');
});

check('called draw/guard/freeze made only near the called target', () => {
  const t = { x: 640, y: 248 };
  assert.ok(callSucceeded('draw', t, S('amber', 680, 280)));
  assert.ok(!callSucceeded('draw', t, S('amber', 760, 380)));
  assert.ok(callSucceeded('freeze', t, S('amber', 650, 286)));
  assert.ok(!callSucceeded('freeze', t, S('amber', 640, 340)));
});
check('called takeout made only when an opponent stone leaves', () => {
  assert.ok(callSucceeded('takeout', null, null, 1));
  assert.ok(!callSucceeded('takeout', null, null, 0));
});
check('last light: lanterns die one every two stones, one survives', () => {
  assert.equal(LANTERNS, 8);
  assert.equal(lanternsLit(0), 8);
  assert.equal(lanternsLit(1), 8);
  assert.equal(lanternsLit(2), 7);
  assert.equal(lanternsLit(10), 3);
  assert.equal(lanternsLit(14), 1);
  assert.equal(lanternsLit(15), 1);
  assert.ok(isLastLight(14) && isLastLight(15) && !isLastLight(13));
});
check('last light: ends darken and the hammer stone is darkest', () => {
  assert.equal(darkness(1, 0), 0);
  assert.ok(darkness(2, 8) > darkness(1, 8));
  assert.ok(darkness(4, 15) > darkness(4, 0));
  assert.ok(darkness(4, 15) <= 0.62 && darkness(9, 99) <= 0.62);
});
check('last light: preview reach fades over the last stones', () => {
  assert.equal(previewReach(0), 1);
  assert.equal(previewReach(9), 1);
  assert.ok(previewReach(11) < 1 && previewReach(13) < previewReach(11));
  assert.ok(previewReach(15) < previewReach(14));
  assert.ok(previewReach(15) > 0, 'hammer stone keeps a lit stretch');
});

check('call it in the dark: a made call relights one lantern', () => {
  assert.equal(litWithRelight(14, 0), 1);
  assert.equal(litWithRelight(14, 1), 2);
  assert.equal(litWithRelight(0, 5), 8);
  assert.ok(reachWithRelight(15, 1) > reachWithRelight(15, 0));
});

check('preview reach is monotonic and relight never exceeds eight', () => {
  let prev = 2;
  for (let thrown = 0; thrown <= 15; thrown++) {
    assert.ok(previewReach(thrown) <= prev); prev = previewReach(thrown);
    assert.ok(litWithRelight(thrown, 9) <= 8);
    assert.ok(lanternsLit(thrown) >= 1 && lanternsLit(thrown) <= 8);
  }
});
check('darkness is bounded and monotonic in stones thrown', () => {
  for (let end = 1; end <= 6; end++) {
    let prev = -1;
    for (let thrown = 0; thrown <= 16; thrown++) {
      const d = darkness(end, thrown);
      assert.ok(d >= prev && d >= 0 && d <= 0.62); prev = d;
    }
  }
});
check('call boundaries: freeze tighter than draw, missing stone fails', () => {
  const t = { x: 640, y: 248 };
  assert.ok(callSucceeded('freeze', t, S('amber', 640, 300)));   // 52px
  assert.ok(!callSucceeded('freeze', t, S('amber', 640, 301)));
  assert.ok(callSucceeded('draw', t, S('amber', 640, 330)));     // 82px
  assert.ok(!callSucceeded('draw', t, null));
  assert.ok(!callSucceeded('guard', null, S('amber', 640, 248)));
});
check('only stones nearer than opponent best count, even three deep', () => {
  const stones = [S('cyan', 640, 226), S('cyan', 652, 240),
                  S('cyan', 620, 244), S('amber', 640, 290)];
  const r = scoreEnd(stones, HOUSE);
  assert.equal(r.scorer, 'cyan'); assert.equal(r.points, 3);
});
console.log(n + ' tests passed');
