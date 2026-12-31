// Lantern Ice pure rules: scoring, hammer, collisions, curl/sweep
// physics and full-throw simulation the CPU uses to pick its calls.
// No DOM, no randomness; pure functions the planner and game share.

// Score one end. stones: [{team:'amber'|'cyan', x, y, r}] in sheet pixels,
// house: {x, y, r} where r is the outer ring radius. A stone counts only
// if any part of it touches the house. The team whose stone is closest to
// the button scores one point per stone closer than the opponent's best.
export function scoreEnd(stones, house) {
  const live = stones
    .map((s) => ({ team: s.team, d: Math.hypot(s.x - house.x, s.y - house.y), r: s.r }))
    .filter((s) => s.d <= house.r + s.r)
    .sort((a, b) => a.d - b.d);
  if (!live.length) return { scorer: null, points: 0, counting: 0 };
  // Exactly equal closest stones: nobody scores (blank end, hammer stays).
  const oppClosest = live.find((s) => s.team !== live[0].team);
  if (oppClosest && Math.abs(oppClosest.d - live[0].d) < 1e-9)
    return { scorer: null, points: 0, counting: 0 };
  const winner = live[0].team;
  const oppBest = live.find((s) => s.team !== winner);
  const limit = oppBest ? oppBest.d : Infinity;
  const points = live.filter((s) => s.team === winner && s.d < limit).length;
  return { scorer: winner, points, counting: points };
}

// Hammer (last stone) goes to the loser of the previous end; a blank end
// (nobody scores) keeps the hammer where it was.
export function nextHammer(prevHammer, scorer) {
  if (!scorer) return prevHammer;
  return scorer === 'amber' ? 'cyan' : 'amber';
}

// Who throws stone number `thrown` (0-based count already thrown this end)
// when `hammer` holds last stone: teams alternate, hammer throws second,
// so with 8 stones a side the hammer team throws stones 1,3,...,15.
export function throwerFor(thrown, hammer) {
  const other = hammer === 'amber' ? 'cyan' : 'amber';
  return thrown % 2 === 0 ? other : hammer;
}

// Elastic collision between two equal-mass stones with restitution.
// Mutates velocities; separates overlap. Returns true if they touched.
export function collide(a, b, restitution = 0.92) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy), min = a.r + b.r;
  if (dist >= min) return false;
  if (dist === 0) { a.x -= min / 2; b.x += min / 2; return true; }
  const nx = dx / dist, ny = dy / dist;
  const push = (min - dist) / 2;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel >= 0) return true; // already separating
  const impulse = (-(1 + restitution) / 2) * rel;
  a.vx -= impulse * nx; a.vy -= impulse * ny;
  b.vx += impulse * nx; b.vy += impulse * ny;
  return true;
}

// Advance one stone by dt seconds. Friction decelerates along velocity;
// curl bends the path sideways (sign = rotation direction, magnitude
// grows as the stone slows, as on real ice). Sweeping (0..1) lowers
// friction and straightens the curl. Returns speed after the step.
export function stepStone(s, dt, opts = {}) {
  const friction = opts.friction ?? 26;          // px/s^2
  const sweep = Math.min(1, Math.max(0, opts.sweep ?? 0));
  const speed = Math.hypot(s.vx, s.vy);
  if (speed < 0.001) { s.vx = 0; s.vy = 0; return 0; }
  const ux = s.vx / speed, uy = s.vy / speed;
  // Curl: lateral acceleration, stronger at low speed, damped by sweeping.
  const curlAcc = (s.curl ?? 0) * 32 * Math.max(0.05, 1 - 0.75 * sweep) *
    Math.min(1, 90 / Math.max(speed, 30));
  s.vx += -uy * curlAcc * dt;
  s.vy += ux * curlAcc * dt;
  const decel = friction * (1 - 0.08 * sweep);
  const next = Math.max(0, speed - decel * dt);
  const scale = next / speed;
  s.vx *= scale; s.vy *= scale;
  s.x += s.vx * dt; s.y += s.vy * dt;
  s.spin = (s.spin ?? 0) + (s.curl ?? 0) * dt * 2.2;
  return next;
}

// Distance a stone thrown at `speed` travels before friction stops it
// (no curl, no sweeping) — used by the CPU skip and the aim preview.
export function stoppingDistance(speed, friction = 26) {
  return (speed * speed) / (2 * friction);
}
export function speedForDistance(dist, friction = 26) {
  return Math.sqrt(2 * friction * Math.max(0, dist));
}

// Simulate a full throw on cloned stones (collisions, sheet removal,
// hog-line removal) without touching the live game. The CPU skip uses
// this to choose between candidate calls on the real physics; tests use
// it to pin freeze/takeout behaviour. shot: {team,x,y,angle,power,curl}
// with the game's power scale (speed = 20 + power*1.7). Sweep ramps
// toward opts.sweepTarget as in the live update loop.
export function simulateThrow(stones, shot, opts = {}) {
  const friction = opts.friction ?? 26;
  const sweepTarget = opts.sweepTarget ?? 0;
  const bounds = opts.bounds ?? { x: 352, w: 576, back: 88, bottom: 772 };
  const live = stones.map((s) => ({ ...s, vx: 0, vy: 0, curl: 0 }));
  const striker = { team: shot.team, x: shot.x, y: shot.y, r: opts.r ?? 18,
    curl: shot.curl ?? 0, spin: 0, touched: false,
    vx: Math.cos(shot.angle) * (20 + shot.power * 1.7),
    vy: Math.sin(shot.angle) * (20 + shot.power * 1.7) };
  live.push(striker);
  let sweep = 0;
  const h = 1 / 240;
  for (let i = 0; i < 240 * 14; i++) {
    sweep += (sweepTarget - sweep) * Math.min(1, h * 3.2);
    for (const s of live)
      if (Math.hypot(s.vx, s.vy) > 0)
        stepStone(s, h, { friction, sweep: s === striker ? sweep : 0 });
    for (let a = 0; a < live.length; a++)
      for (let b = a + 1; b < live.length; b++)
        if (collide(live[a], live[b], .92) &&
            (live[a] === striker || live[b] === striker))
          striker.touched = true;
    for (let a = live.length - 1; a >= 0; a--) {
      const s = live[a];
      if (s.x + s.r <= bounds.x || s.x - s.r >= bounds.x + bounds.w ||
          s.y + s.r <= bounds.back || s.y - s.r >= bounds.bottom)
        live.splice(a, 1);
    }
    if (!live.some((s) => Math.hypot(s.vx, s.vy) > 2.5)) break;
  }
  const kept = live.filter((s) =>
    !(s === striker && opts.farHog !== undefined &&
      s.y + s.r > opts.farHog && !striker.touched));
  for (const s of kept) { s.vx = 0; s.vy = 0; s.curl = 0; }
  return kept;
}

// LAST LIGHT hook: eight lanterns ring the sheet and one dies every
// two stones thrown, so an end literally darkens as it is decided.
// The aim preview dies with the light: full line early, fading reach
// over the last four stones, and on the hammer stone (thrown = 15)
// only the first stretch of ice is lit - the called target ring and
// the house spotlight are all the thrower gets. Sweeping paints the
// light back along the stone's path (rendering only; physics above
// is unchanged, so the game stays a complete, fair curling match).
export const LANTERNS = 8;
export function lanternsLit(thrown) {
  const t = Math.min(15, Math.max(0, thrown));
  return Math.max(1, LANTERNS - Math.floor(t / 2));
}
export function isLastLight(thrown) { return thrown >= 14; }
// A made called shot relights one dead lantern: light is earnable,
// not only lost. relit is capped so the sheet never exceeds 8 lit.
export function litWithRelight(thrown, relit = 0) {
  return Math.min(LANTERNS, lanternsLit(thrown) + Math.max(0, relit));
}
export function reachWithRelight(thrown, relit = 0) {
  return previewReach(Math.max(0, thrown - Math.max(0, relit) * 2));
}
// How dark the sheet is, 0 (end 1, first stones) to ~0.62 (hammer
// stone of end 4). Later ends start darker; extra ends stay dark.
export function darkness(end, thrown) {
  const e = Math.min(5, Math.max(1, end));
  const t = Math.min(16, Math.max(0, thrown));
  return Math.min(0.62, (e - 1) * 0.10 + t * 0.022);
}
// Fraction of the aim-preview line still lit. 1 until stone 11, then
// the far ice goes dark in steps; the hammer stone keeps 18%.
export function previewReach(thrown) {
  if (thrown < 10) return 1;
  if (thrown < 12) return 0.72;
  if (thrown < 14) return 0.48;
  if (thrown < 15) return 0.32;
  return 0.18;
}
// Called-shot check (the skip still calls every shot; in the dark the
// call is the thrower's map). A takeout is made when an opponent
// stone leaves; draw/guard/freeze when the stone rests near target.
export function callSucceeded(type, target, stone, removedOpp = 0) {
  if (type === 'takeout') return removedOpp > 0;
  if (!target || !stone) return false;
  const d = Math.hypot(stone.x - target.x, stone.y - target.y);
  return d <= (type === 'freeze' ? 52 : 82);
}
