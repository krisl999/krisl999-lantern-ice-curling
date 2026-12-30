// Lantern Ice: a 4-end curling match (8 stones a side) on a lake under the
// aurora - your amber lanterns vs Sanna, the skip who talks back. Before each
// of your throws, your skip simulates guard, draw, freeze, takeout and peel
// candidates on real physics, the same planner Sanna uses, then locks curl-
// compensated aim and suggests power. Switch the four called shots (1-4), free
// the aim (Shift+mouse), set curl (A/D), charge and release, then sweep a
// ribbon of light that carries the stone farther and straighter. The preview
// labels RESTS HERE, FREEZE HERE, IMPACT, HOGGED or OUT OF PLAY (no sweep
// assumed) before you commit, and shows HER LINE before Sanna throws. Hammer,
// blank and extra ends, line removals, momentum collisions, numbered counting
// stones, scoreboard and rematch are in; three difficulties change only
// Sanna's execution error. Canvas/WebAudio only: no libraries, assets or
// network.
import { scoreEnd, nextHammer, throwerFor, collide, stepStone,
         speedForDistance, simulateThrow } from './logic.js';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 800;
const SHEET = { x: 352, y: 84, w: 576, h: 688 };
const HOUSE = { x: 640, y: 216, r: 128 };
const HACK = { x: 640, y: 716 };
const FAR_HOG = 412, NEAR_HOG = 622, STONE_R = 18, FRICTION = 26, BACK_LINE = 88;
const AMBER = '#ffb347', AMBER_D = '#7a3d08', CYAN = '#5fe3ff', CYAN_D = '#1273a8';
const INK = '#eaf4ff', MUT = '#9db8d8', PANEL = 'rgba(8,18,44,.93)';
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const STARS = Array.from({ length: 170 }, () => ({ x: rnd() * W, y: rnd() * 300, r: rnd() * 1.6 + .4, p: rnd() * 6.28 }));
const SCRATCH = Array.from({ length: 90 }, () => ({ x: SHEET.x + 14 + rnd() * (SHEET.w - 28), y: SHEET.y + rnd() * SHEET.h, l: 18 + rnd() * 70, a: rnd() * .5 - .25 }));
const PINES = [];
for (let i = 0; i < 26; i++) PINES.push({ x: 6 + rnd() * 380, y: 120 + rnd() * 660, s: .7 + rnd() * 1.1 });
for (let i = 0; i < 26; i++) PINES.push({ x: 892 + rnd() * 380, y: 120 + rnd() * 660, s: .7 + rnd() * 1.1 });

const SANNA = {
  greet: ['Sanna: "The lake is listening. Throw true."', 'Sanna: "Lanterns up. First end, no mercy."'],
  draw: ['Sanna: "Soft hands. Let the ice carry it home."', 'Sanna: "Draw weight. Watch the curl, eh?"'],
  takeout: ['Sanna: "That lantern is in my light. Remove it."', 'Sanna: "Peel it. The aurora approves."'],
  guard: ['Sanna: "A guard, like a pine before the door."', 'Sanna: "Hide behind this one, little light."'],
  freeze: ['Sanna: "Freeze. Kiss it, do not shove it."', 'Sanna: "Touching yours, counting mine."'],
  good: ['Sanna: "Ha! The lake likes me tonight."', 'Sanna: "There. That is how a skip throws."'],
  bad: ['Sanna: "The ice blinked. It happens."', 'Sanna: "Hmm. The aurora distracted me."'],
  playerGood: ['Sanna: "Oh, nicely thrown. Annoying, but nice."', 'Sanna: "You curl like you were born on this lake."'],
  win: ['Sanna: "My lanterns burn brighter. Rematch?"'],
  lose: ['Sanna: "You win the lake tonight. Well thrown."'],
};
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const G = {
  state: 'title', t: 0, end: 1, hammer: 'cyan', thrown: 0,
  score: { amber: 0, cyan: 0 }, ends: [], stones: [], trail: [], rings: [],
  aimAngle: -Math.PI / 2, power: 0, charging: false, chargeDir: 1,
  curl: 0.5, shotType: 'draw', called: 'Draw to the button',
  moving: null, sweep: 0, sweepHeld: false, cpuTimer: 0, cpuPlan: null,
  banner: '', bannerSub: '', bannerT: 0, sanna: SANNA.greet[0],
  history: [], difficulty: 'club', sound: true, lastResult: '',
  mouse: { x: 640, y: 300 }, buttons: [], hitFlash: 0, shake: 0,
  endResult: null, finalResult: null, thrownBy: null, preThrow: null,
};
const DIFF = { casual: { err: .065, perr: 6, label: 'Casual' },
               club:   { err: .035, perr: 3.5, label: 'Club' },
               skip:   { err: .012, perr: 1.5, label: 'Skip' } };

function stone(team, x, y) {
  return { team, x, y, vx: 0, vy: 0, r: STONE_R, curl: 0, spin: Math.random() * 6.28, id: Math.random() };
}
function stonesLeft(team) {
  let used = 0;
  for (let i = 0; i < G.thrown; i++) if (throwerFor(i, G.hammer) === team) used++;
  if (G.state === 'moving' && G.thrownBy === team) used++;
  return Math.max(0, 8 - used);
}
function currentThrower() { return throwerFor(Math.min(G.thrown, 15), G.hammer); }

// ---------- audio: tiny WebAudio ticks, no files ----------
let AC = null;
function beep(freq, dur = .09, type = 'sine', gain = .05) {
  if (!G.sound || SHOT) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(.0001, AC.currentTime + dur);
    o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
  } catch (e) { /* sound is optional */ }
}

// ---------- match flow ----------
let matchNo = 0;
function clearInput() {
  G.charging = false; G.chargeSource = null;
  G.sweepPointer = false; G.sweepSpace = false; G.sweep = 0;
}
function newMatch() {
  matchNo++;
  // First hammer alternates between matches (Sanna first, then you).
  G.end = 1; G.hammer = matchNo % 2 ? 'cyan' : 'amber';
  G.score = { amber: 0, cyan: 0 }; clearInput(); G.cpuPlan = null;
  G.ends = []; G.history = []; G.finalResult = null;
  G.sanna = pick(SANNA.greet);
  startEnd();
}
function startEnd() {
  clearInput(); G.cpuPlan = null;
  G.stones = []; G.trail = []; G.rings = []; G.thrown = 0; G.moving = null;
  G.endResult = null; G.power = 0; G.curl = 0.5; G.shotType = 'draw';
  setBanner(G.end > 4 ? 'EXTRA END ' + (G.end - 4) : 'END ' + G.end + ' OF 4',
    (G.hammer === 'amber' ? 'You hold' : 'Sanna holds') + ' the hammer (last stone)');
  beginTurn();
}
function setBanner(main, sub = '') { G.banner = main; G.bannerSub = sub; G.bannerT = 2.6; }


// Simulate one stone's path (no collisions) with a sweep ramp, for aiming.
function simulatePath(angle, power, curl, sweepTarget = 0) {
  const sim = { x: HACK.x, y: HACK.y, r: STONE_R, curl, spin: 0,
    vx: Math.cos(angle) * (90 + power * 2.2),
    vy: Math.sin(angle) * (90 + power * 2.2) };
  const pts = [{ x: sim.x, y: sim.y }];
  let sweep = 0;
  for (let i = 0; i < 2880; i++) {
    sweep += (sweepTarget - sweep) * Math.min(1, (1 / 240) * 3.2);
    stepStone(sim, 1 / 240, { friction: FRICTION, sweep });
    if (i % 16 === 0) pts.push({ x: sim.x, y: sim.y });
    if (Math.hypot(sim.vx, sim.vy) < 2) break;
  }
  pts.push({ x: sim.x, y: sim.y });
  return pts;
}
// Solve the launch angle so the curling path actually passes through the
// target point (iterative correction on the simulated path), instead of a
// fixed compensation coefficient that drifted 6-7px off target.
function aimAngleFor(target, curl, power, sweepTarget = 0) {
  let angle = Math.atan2(target.y - HACK.y, target.x - HACK.x);
  const dist = Math.hypot(target.x - HACK.x, target.y - HACK.y);
  for (let k = 0; k < 5; k++) {
    const pts = simulatePath(angle, power, curl, sweepTarget);
    let best = pts[pts.length - 1], bd = 1e18;
    for (const p of pts) {
      const d = Math.abs(p.y - target.y);
      if (d < bd) { bd = d; best = p; }
    }
    const errX = best.x - target.x;
    if (Math.abs(errX) < .4) break;
    angle -= Math.atan2(errX, dist);
  }
  return angle;
}
function powerFor(target, extra, sweepTarget = 0) {
  const dist = Math.hypot(target.x - HACK.x, target.y - HACK.y);
  const fric = FRICTION * (1 - 0.08 * sweepTarget * 0.85);
  const speed = speedForDistance(dist + extra, fric);
  return Math.min(100, Math.max(4, (speed - 90) / 2.2));
}
// Freeze target: stop touching the opponent stone, on the hack side of it.
function freezeTarget(opp) {
  const dx = HACK.x - opp.x, dy = HACK.y - opp.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: opp.x + dx / d * (STONE_R * 2 + 2), y: opp.y + dy / d * (STONE_R * 2 + 2) };
}
function bestStone(team) {
  let best = null, bd = 1e9;
  for (const s of G.stones) if (s.team === team) {
    const d = Math.hypot(s.x - HOUSE.x, s.y - HOUSE.y);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
// Closest stone of a team that is actually in the house (takeout/freeze
// targets must be counting stones, not a guard up the sheet).
function bestInHouse(team) {
  const b = bestStone(team);
  return b && Math.hypot(b.x - HOUSE.x, b.y - HOUSE.y) <= HOUSE.r + STONE_R
    ? b : null;
}
// Candidate calls for a team, scored by simulating each on the real
// physics. Sanna picks hers this way; your skip's suggestion is the
// same planner run for amber, so a suggestion is checked by simulation
// against raising the opponent into the house.
function planFor(team, curl, sweepTarget) {
  const opp = team === 'amber' ? 'cyan' : 'amber';
  const sc = scoreEnd(G.stones, HOUSE);
  const lastStone = G.thrown === 15; // stone 16; thrown counts completed throws
  const finalEnd = G.end >= 4;
  const behind = G.score[team] < G.score[opp];
  const oppBest = bestInHouse(opp);
  const ownBest = bestInHouse(team);
  const cands = [];
  const add = (type, target, extra, prior, text) =>
    cands.push({ type, target, extra, prior, text });
  const who = '';
  add('draw', { x: HOUSE.x, y: HOUSE.y }, 0, 6,
    who + 'Draw to the button');
  add('draw', { x: HOUSE.x - 34, y: HOUSE.y + 18 }, 0, 2,
    who + (team === 'cyan' ? 'Draw, left side' : 'Draw in on the left side'));
  add('draw', { x: HOUSE.x + 34, y: HOUSE.y + 18 }, 0, 2,
    who + (team === 'cyan' ? 'Draw, right side' : 'Draw in on the right side'));
  // Draw in behind your own guard, if one is standing on the centre line.
  const ownGuard = G.stones.find((st) => st.team === team &&
    st.y > HOUSE.y + HOUSE.r && st.y < FAR_HOG + 40 &&
    Math.abs(st.x - HOUSE.x) < 80);
  if (ownGuard)
    add('draw', { x: ownGuard.x, y: HOUSE.y + 12 }, 0, 20,
      who + (team === 'cyan' ? 'Draw behind the guard' : 'Draw behind your guard'));
  const guardX = Math.max(470, Math.min(810, ownBest ? ownBest.x : 640));
  // Priors are scaled to the scoring utility (~115/point) so they can
  // actually win: opening centre guard, and protecting a count late.
  const guardBlocked = G.stones.some((st) =>
    Math.hypot(st.x - guardX, st.y - 372) < 46);
  const needPoints = finalEnd && behind;
  add('guard', { x: guardX, y: 372 }, 0,
    guardBlocked || needPoints ? -80
    : G.thrown === 0 ? 135
    : (sc.scorer === team && G.thrown >= 10 && !lastStone ? 40
    : sc.scorer === team && !lastStone ? 18 : -6),
    who + (team === 'cyan' ? 'Guard, centre line'
      : G.thrown === 0 ? 'Opening guard, centre line'
      : 'Guard the house — protect your shot stone'));
  if (oppBest) {
    const earlyTax = G.thrown < 6 && sc.points < 2 ? -92 : 0;
    add('takeout', { x: oppBest.x, y: oppBest.y },
      240 + Math.max(0, oppBest.y - HOUSE.y) * 1.6, earlyTax + 14,
      who + (team === 'cyan' ? 'Takeout on your shot stone'
        : 'Takeout — remove their shot stone'));
    add('freeze', freezeTarget(oppBest), 0, needPoints ? -36 : 4,
        who + (team === 'cyan' ? 'Freeze on your shot stone'
          : 'Freeze onto their shot stone — steal the count'));
    const guard = G.stones.find((st) => st.team === opp &&
      st.y > HOUSE.y + HOUSE.r && Math.abs(st.x - oppBest.x) < 52);
    if (guard && !lastStone) {
      // Peel sideways: strike the guard off-centre so it leaves sideways
      // instead of being raised into the house.
      const side = guard.x <= oppBest.x ? -1 : 1;
      add('takeout', { x: guard.x + side * 19, y: guard.y },
        260 + Math.max(0, guard.y - HOUSE.y) * 1.6, 10,
        who + (team === 'cyan' ? 'Peel your guard away'
          : 'Peel their guard off the centre line'));
    }
  }
  if (!oppBest) {
    const og = G.stones.find((st) => st.team === opp &&
      st.y > HOUSE.y + HOUSE.r && st.y < FAR_HOG + 40 && Math.abs(st.x - HOUSE.x) < 70);
    if (og) add('takeout', { x: og.x + (og.x <= HOUSE.x ? -19 : 19), y: og.y },
      260 + Math.max(0, og.y - HOUSE.y) * 1.6, 8,
      who + (team === 'cyan' ? 'Peel your guard away' : 'Peel their guard off the centre line'));
  }
  let best = null;
  for (const c of cands) {
    const power = powerFor(c.target, c.extra, sweepTarget);
    const angle = aimAngleFor(c.target, curl, power, sweepTarget);
    const out = simulateThrow(G.stones,
      { team, x: HACK.x, y: HACK.y, angle, power, curl },
      { friction: FRICTION, sweepTarget, farHog: FAR_HOG,
        bounds: { x: SHEET.x, w: SHEET.w, back: BACK_LINE, bottom: SHEET.y + SHEET.h } });
    const r = scoreEnd(out, HOUSE);
    let util = c.prior;
    if (r.scorer === team) util += 60 + r.points * 55;
    if (r.scorer === opp) util -= 60 + r.points * 55;
    const myBest = out.filter((st) => st.team === team)
      .reduce((m, st) => Math.min(m, Math.hypot(st.x - HOUSE.x, st.y - HOUSE.y)), 400);
    util -= Math.min(12, myBest * 0.05);
    // A draw that only works by nudging their shot stone is fragile
    // under execution error; prefer the robust takeout instead.
    if (c.type === 'draw' && oppBest && sc.scorer === opp &&
        Math.hypot(c.target.x - oppBest.x, c.target.y - oppBest.y) < 44) util -= 20;
    // Final stone: winning the match outranks merely scoring.
    if (finalEnd && lastStone) {
      const margin = (G.score[team] + (r.scorer === team ? r.points : 0)) -
                     (G.score[opp] + (r.scorer === opp ? r.points : 0));
      util += margin > 0 ? 120 : margin === 0 ? 40 : -120;
    }
    if (!best || util > best.util) best = { ...c, power, angle, util };
  }
  return best;
}
function suggestShot() {
  const plan = planFor('amber', G.curl, 0);
  return { type: plan.type, target: plan.target, text: plan.text, power: plan.power, angle: plan.angle };
}
function applyShotType(type, targetOverride = null, plan = null) {
  const opp = bestInHouse('cyan');
  const own = bestInHouse('amber');
  // Called shots always aim at a real target in the house.
  if ((type === 'freeze' || type === 'takeout') && !opp && !targetOverride)
    type = 'draw';
  G.shotType = type;
  const target = targetOverride || (type === 'guard'
    ? { x: Math.max(470, Math.min(810, own ? own.x : 640)), y: 372 }
    : type === 'takeout' ? (opp || HOUSE)
    : type === 'freeze' && opp ? freezeTarget(opp)
    : HOUSE);
  const extra = type === 'takeout' ? 240 + Math.max(0, target.y - HOUSE.y) * 1.6 : 0;
  G.suggestedPower = plan ? Math.round(plan.power) : Math.round(powerFor(target, extra, 0));
  G.aimAngle = plan ? plan.angle : aimAngleFor(target, G.curl, G.suggestedPower, 0);
  G.aimLocked = true; G.lockMouse = { ...G.mouse };
  G.calledTarget = target;
  G.called = { guard: 'Guard — park it on the centre line',
               draw: 'Draw to the button',
               freeze: 'Freeze — stop touching their shot stone',
               takeout: 'Takeout — remove their shot stone' }[type];
}
function beginTurn() {
  if (G.thrown >= 16) return finishEnd();
  const who = currentThrower();
  G.power = 0; G.charging = false; G.sweep = 0;
  if (who === 'amber') {
    G.state = 'aim';
    G.curl = G.playerCurl ?? 0.5;
    const sug = suggestShot();
    applyShotType(sug.type, sug.target || null, sug);
    G.called = sug.text;
  } else {
    G.state = 'cpu';
    G.cpuTimer = 1.15;
    G.cpuPlan = planCpu();
    G.called = G.cpuPlan.text;
    G.sanna = pick(SANNA[G.cpuPlan.type] || SANNA.draw);
  }
}
function planCpu() {
  // Sanna simulates every call in her planner on the real physics and
  // difficulty then adds execution error to the chosen shot only.
  const d = DIFF[G.difficulty];
  const curl = Math.random() < .5 ? -0.5 : 0.5;
  const best = planFor('cyan', curl, 0.35);
  const angle = best.angle + (Math.random() * 2 - 1) * d.err;
  const power = Math.min(100, Math.max(4,
    best.power + (Math.random() * 2 - 1) * d.perr));
  return { type: best.type, angle, power, curl, target: best.target,
    intendedAngle: best.angle, intendedPower: best.power, text: best.text };
}
function throwStone(team, angle, power, curl) {
  const s = stone(team, HACK.x, HACK.y);
  const speed = 90 + power * 2.2;
  s.vx = Math.cos(angle) * speed; s.vy = Math.sin(angle) * speed;
  s.curl = curl;
  for (const o of G.stones) o.curl = 0; // resting stones carry no rotation
  G.stones.push(s); G.moving = s; G.thrownBy = team;
  G.preThrow = G.stones.filter((o) => o !== s)
    .map((o) => ({ id: o.id, team: o.team, x: o.x, y: o.y }));
  G.state = 'moving'; G.sweep = 0; G.trail = [];
  beep(team === 'amber' ? 520 : 392, .12, 'triangle', .04);
}
function settleStone() {
  const s = G.moving; G.moving = null;
  // Hog-line rule (stated in help): a stone that stops short of the far
  // hog line without touching another stone is removed.
  const touched = !!(s && s.touched);
  let note = '';
  if (s && G.stones.includes(s) && s.y + s.r > FAR_HOG && !touched) {
    G.stones = G.stones.filter((o) => o !== s);
    note = 'Hogged — short of the far hog line, removed';
  }
  const removedOpp = G.preThrow ? G.preThrow.filter((p) =>
    p.team !== G.thrownBy && !G.stones.some((o) => o.id === p.id)).length : 0;
  const sc = scoreEnd(G.stones, HOUSE);
  const who = G.thrownBy === 'amber' ? 'You' : 'Sanna';
  if (removedOpp > 0) {
    note = 'TAKEOUT! ' + who + ' removed ' + removedOpp + ' lantern' + (removedOpp > 1 ? 's' : '');
    setBanner('TAKEOUT!', (who === 'You' ? 'You knock ' : who + ' knocks ')  + (G.thrownBy === 'amber' ? 'cyan' : 'amber') + ' out of play');
    beep(880, .16, 'triangle', .06);
  } else if (!note) {
    note = sc.scorer
      ? (sc.scorer === 'amber' ? 'Amber counting ' + sc.points : 'Cyan counting ' + sc.points)
      : 'House is empty — nobody counting';
  }
  G.lastResult = note;
  G.history.unshift('End ' + G.end + ' · ' + who + ': ' + note);
  G.history = G.history.slice(0, 6);
  if (G.thrownBy === 'amber' && sc.scorer === 'amber' && sc.points >= 2) G.sanna = pick(SANNA.playerGood);
  if (G.thrownBy === 'cyan') G.sanna = pick(sc.scorer === 'cyan' ? SANNA.good : SANNA.bad);
  G.thrown++;
  if (G.thrown >= 16) finishEnd(); else beginTurn();
}
function finishEnd() {
  const sc = scoreEnd(G.stones, HOUSE);
  G.ends.push({ amber: sc.scorer === 'amber' ? sc.points : 0,
                cyan: sc.scorer === 'cyan' ? sc.points : 0 });
  if (sc.scorer) G.score[sc.scorer] += sc.points;
  G.endResult = sc;
  const nextH = nextHammer(G.hammer, sc.scorer);
  if (G.end >= 4 && G.score.amber !== G.score.cyan) {
    G.state = 'matchEnd';
    const win = G.score.amber > G.score.cyan ? 'amber'
      : G.score.cyan > G.score.amber ? 'cyan' : null;
    G.finalResult = { win };
    G.sanna = win === 'amber' ? SANNA.lose[0] : win === 'cyan' ? SANNA.win[0]
      : 'Sanna: "A tie on the lake. The aurora keeps the trophy."';
    setBanner(win === 'amber' ? 'YOU WIN THE LAKE' : win === 'cyan' ? 'SANNA WINS THE LAKE' : 'TIED ON THE ICE',
      'Final: Amber ' + G.score.amber + ' — ' + G.score.cyan + ' Cyan');
    beep(win === 'amber' ? 784 : 330, .3, 'triangle', .06);
  } else {
    G.state = 'endScore';
    setBanner(sc.scorer
      ? (sc.scorer === 'amber' ? 'AMBER SCORES ' + sc.points : 'CYAN SCORES ' + sc.points)
      : 'BLANK END',
      G.end >= 4 ? 'Tied — extra end decides the lake'
      : sc.scorer ? 'Hammer passes to ' + (nextH === 'amber' ? 'you' : 'Sanna') + ' for end ' + (G.end + 1)
      : (nextH === 'amber' ? 'You keep' : 'Sanna keeps') + ' the hammer for end ' + (G.end + 1));
    G.pendingHammer = nextH;
  }
}
function nextEnd() {
  G.end++; G.hammer = G.pendingHammer ?? G.hammer;
  startEnd();
}

// ---------- physics ----------
function physics(dt) {
  const sub = 4, h = dt / sub;
  for (let k = 0; k < sub; k++) {
    for (const s of G.stones) {
      const sp = Math.hypot(s.vx, s.vy);
      if (sp > 0) stepStone(s, h, { friction: FRICTION,
        sweep: s === G.moving ? G.sweep : 0 });
    }
    for (let i = 0; i < G.stones.length; i++)
      for (let j = i + 1; j < G.stones.length; j++) {
        const a = G.stones[i], b = G.stones[j];
        const before = Math.hypot(a.vx, a.vy) + Math.hypot(b.vx, b.vy);
        const hit = collide(a, b, .92);
        if (hit && G.moving && (a === G.moving || b === G.moving)) G.moving.touched = true;
        if (hit && before > 40) {
          G.rings.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: 8, life: 1,
            team: (Math.hypot(a.vx, a.vy) > Math.hypot(b.vx, b.vy) ? b : a).team });
          G.hitFlash = 1; G.shake = Math.min(4, before / 90);
          beep(190 + before, .07, 'square', .025);
        }
      }
    // Stones leaving the sheet are removed.
    G.stones = G.stones.filter((s) =>
      s.x + s.r > SHEET.x && s.x - s.r < SHEET.x + SHEET.w &&
      s.y + s.r > BACK_LINE && s.y - s.r < SHEET.y + SHEET.h);
  }
  if (G.moving) {
    const m = G.moving;
    if (G.stones.includes(m)) {
      // Brush trail: sweeping paints light onto the ice ahead of the stone.
      if (G.sweep > .12) G.trail.push({ x: m.x, y: m.y - 20, team: m.team,
        w: 16 + G.sweep * 30, life: 1 });
      else if (Math.hypot(m.vx, m.vy) > 60)
        G.trail.push({ x: m.x, y: m.y, team: m.team, w: 7, life: .55 });
      if (G.trail.length > 420) G.trail.splice(0, G.trail.length - 420);
    }
    const anyMoving = G.stones.some((s) => Math.hypot(s.vx, s.vy) > 2.5);
    if (!anyMoving) {
      for (const s of G.stones) { s.vx = 0; s.vy = 0; s.curl = 0; }
      settleStone();
    }
  }
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color = INK, align = 'left', weight = 'bold', font = 'Georgia') {
  ctx.font = weight + ' ' + size + 'px ' + font + ',serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, size, color, lh = 19) {
  ctx.font = size + 'px Georgia,serif'; ctx.textAlign = 'left';
  const words = str.split(' '); let line = '', yy = y;
  for (const wd of words) {
    if (ctx.measureText(line + wd).width > maxW && line) {
      ctx.fillStyle = color; ctx.fillText(line, x, yy); yy += lh; line = '';
    }
    line += wd + ' ';
  }
  if (line) { ctx.fillStyle = color; ctx.fillText(line, x, yy); yy += lh; }
  return yy;
}
function pine(x, y, s, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x - 2 * s, y - 8 * s, 4 * s, 10 * s);
  for (let i = 0; i < 3; i++) {
    const wdt = (26 - i * 6) * s, top = y - (34 + i * 20) * s;
    ctx.beginPath();
    ctx.moveTo(x - wdt / 2, top + 26 * s); ctx.lineTo(x, top);
    ctx.lineTo(x + wdt / 2, top + 26 * s); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(220,240,255,.5)';
  ctx.beginPath(); ctx.arc(x, y - 72 * s, 2.4 * s, 0, 6.29); ctx.fill();
}
function auroraBand(yBase, amp, hue, alpha, phase) {
  const g = ctx.createLinearGradient(0, yBase - 60, 0, yBase + 90);
  g.addColorStop(0, 'hsla(' + hue + ',95%,65%,0)');
  g.addColorStop(.45, 'hsla(' + hue + ',95%,68%,' + alpha + ')');
  g.addColorStop(1, 'hsla(' + (hue + 60) + ',95%,60%,0)');
  ctx.fillStyle = g; ctx.beginPath();
  for (let x = 0; x <= W; x += 32) {
    const y = yBase + Math.sin(x / 190 + phase + G.t * .25) * amp +
      Math.sin(x / 67 + phase * 2) * amp * .35;
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  for (let x = W; x >= 0; x -= 32) {
    const y = yBase + 74 + Math.sin(x / 210 + phase + G.t * .25) * amp;
    ctx.lineTo(x, y);
  }
  ctx.closePath(); ctx.fill();
}
function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0a1a42'); g.addColorStop(.45, '#0d2450');
  g.addColorStop(1, '#081228');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (const st of STARS) {
    ctx.globalAlpha = .45 + .55 * Math.abs(Math.sin(G.t * 1.3 + st.p));
    ctx.fillStyle = '#dff2ff';
    ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  auroraBand(84, 30, 145, .52, 0);
  auroraBand(122, 38, 175, .42, 2.1);
  auroraBand(52, 20, 265, .34, 4.2);
  // Moon, top right, with halo.
  const mg = ctx.createRadialGradient(1188, 46, 4, 1188, 46, 66);
  mg.addColorStop(0, 'rgba(240,248,255,.9)'); mg.addColorStop(.35, 'rgba(200,225,255,.28)');
  mg.addColorStop(1, 'rgba(200,225,255,0)');
  ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(1188, 46, 66, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#f2f8ff'; ctx.beginPath(); ctx.arc(1188, 46, 21, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(170,200,230,.55)';
  ctx.beginPath(); ctx.arc(1180, 40, 4, 0, 6.29); ctx.arc(1196, 54, 3, 0, 6.29); ctx.fill();
  // Distant ridge + pines behind the panels.
  ctx.fillStyle = '#0b1e3e';
  ctx.beginPath(); ctx.moveTo(0, 210);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 168 + Math.sin(x / 130) * 34);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  for (const p of PINES) pine(p.x, p.y, p.s, 'rgba(5,22,34,.92)');
}
function drawSheet() {
  ctx.save();
  ctx.shadowColor = 'rgba(90,200,255,.45)'; ctx.shadowBlur = 34;
  const g = ctx.createLinearGradient(SHEET.x, SHEET.y, SHEET.x + SHEET.w, SHEET.y + SHEET.h);
  g.addColorStop(0, '#86bce2'); g.addColorStop(.4, '#5288ba');
  g.addColorStop(.75, '#4578ab'); g.addColorStop(1, '#3d6d9e');
  ctx.fillStyle = g; rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.fill();
  ctx.restore();
  ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.clip();
  // Aurora itself, reflected in the top of the sheet: green/purple
  // curtains above the house so the theme reads in every screenshot.
  for (const [hue, y0, alpha] of [[145, 0, .65], [265, 26, .45], [175, 52, .35]]) {
    const ag = ctx.createLinearGradient(0, SHEET.y + y0, 0, SHEET.y + y0 + 110);
    ag.addColorStop(0, 'hsla(' + hue + ',95%,68%,' + alpha + ')');
    ag.addColorStop(1, 'hsla(' + hue + ',95%,65%,0)');
    ctx.fillStyle = ag; ctx.beginPath();
    ctx.moveTo(SHEET.x, SHEET.y + y0);
    for (let x = SHEET.x; x <= SHEET.x + SHEET.w; x += 36)
      ctx.lineTo(x, SHEET.y + y0 + 34 + Math.sin(x / 95 + hue + G.t * .35) * 15);
    ctx.lineTo(SHEET.x + SHEET.w, SHEET.y + y0); ctx.closePath(); ctx.fill();
  }
  // Aurora reflections streaking down the ice.
  for (let i = 0; i < 5; i++) {
    const x0 = SHEET.x + 44 + i * 112 + Math.sin(G.t * .4 + i * 1.7) * 9;
    const rg = ctx.createLinearGradient(x0, SHEET.y, x0 + 54, SHEET.y + SHEET.h);
    const hue = i % 2 ? 165 : 265;
    rg.addColorStop(0, 'hsla(' + hue + ',95%,72%,.26)');
    rg.addColorStop(.6, 'hsla(' + hue + ',95%,65%,.10)');
    rg.addColorStop(1, 'hsla(' + hue + ',95%,65%,0)');
    ctx.fillStyle = rg; ctx.beginPath();
    ctx.moveTo(x0, SHEET.y);
    for (let y = SHEET.y; y <= SHEET.y + SHEET.h; y += 46)
      ctx.lineTo(x0 + Math.sin(y / 90 + i * 2 + G.t * .5) * 13, y);
    for (let y = SHEET.y + SHEET.h; y >= SHEET.y; y -= 46)
      ctx.lineTo(x0 + 54 + Math.sin(y / 90 + i * 2 + G.t * .5) * 13, y);
    ctx.closePath(); ctx.fill();
  }
  // Skate scratches + faint cracks.
  ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1;
  for (const s of SCRATCH) {
    ctx.beginPath(); ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x + Math.sin(s.a) * s.l, s.y + Math.cos(s.a) * s.l); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(30,80,130,.25)';
  for (const [x, y] of [[470, 520], [800, 470], [520, 130]]) {
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + 34, y + 22); ctx.lineTo(x + 62, y + 14); ctx.lineTo(x + 96, y + 38);
    ctx.stroke();
  }
  // Centre line + hog lines + back line.
  ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 2;
  ctx.setLineDash([10, 9]);
  ctx.beginPath(); ctx.moveTo(640, SHEET.y + 8); ctx.lineTo(640, SHEET.y + SHEET.h - 8); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(HOUSE.x - HOUSE.r, HOUSE.y); ctx.lineTo(HOUSE.x + HOUSE.r, HOUSE.y); ctx.stroke(); // tee line
  for (const [y, col, lab] of [[FAR_HOG, '#e2483d', 'FAR HOG LINE'], [NEAR_HOG, '#e2483d', 'NEAR HOG LINE']]) {
    ctx.fillStyle = col; ctx.globalAlpha = .55;
    ctx.fillRect(SHEET.x + 10, y - 2, SHEET.w - 20, 4); ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(7,24,46,.78)'; rr(SHEET.x + 14, y - 25, 118, 20, 5); ctx.fill();
    text(lab, SHEET.x + 22, y - 15, 12.5, '#ffd9d4', 'left', 'bold', 'Arial');
  }
  ctx.fillStyle = 'rgba(30,90,160,.9)';
  ctx.fillRect(SHEET.x + 10, BACK_LINE, SHEET.w - 20, 3);
  ctx.fillStyle = 'rgba(7,24,46,.78)'; rr(SHEET.x + 14, BACK_LINE + 5, 88, 20, 5); ctx.fill();
  text('BACK LINE', SHEET.x + 22, BACK_LINE + 15, 12.5, '#cfe8ff', 'left', 'bold', 'Arial');
  // House: glowing moon-rings.
  const rings = [[HOUSE.r, '#145da6'], [HOUSE.r * .74, '#eef7ff'],
                 [HOUSE.r * .47, '#d63c2a'], [HOUSE.r * .22, '#f4fbff']];
  for (const [r, col] of rings) {
    ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 16;
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, r, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, HOUSE.r, 0, 6.29); ctx.stroke();
  ctx.save(); ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 7, 0, 6.29); ctx.fill(); ctx.restore();
  ctx.strokeStyle = '#8a5a30'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 7, 0, 6.29); ctx.stroke();
  // Hack.
  ctx.fillStyle = '#22364f'; rr(HACK.x - 34, HACK.y + 12, 68, 12, 5); ctx.fill();
  ctx.fillStyle = '#3d5a7d'; rr(HACK.x - 34, HACK.y + 12, 68, 4, 2); ctx.fill();
  text('HACK', HACK.x, HACK.y + 40, 11, '#cfe8ff', 'center', 'bold', 'Arial');
  ctx.restore();
  ctx.strokeStyle = 'rgba(190,235,255,.75)'; ctx.lineWidth = 2;
  rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.stroke();
}
function drawTrail() {
  ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.clip();
  // Continuous ribbon of swept light, then a soft glow over it.
  if (G.trail.length > 2) {
    // Segmented by life: faint narrow tail, bright wide head, plus two
    // scrub rails — reads as brushed ice, not a laser beam.
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const team = G.trail[G.trail.length - 1].team;
    const col = team === 'amber' ? '255,170,60' : '90,220,255';
    for (let i = 1; i < G.trail.length; i++) {
      const a = G.trail[i - 1], b = G.trail[i], life = b.life;
      for (const [wdt, alpha] of [[4 + 26 * life, .04 + .10 * life],
                                  [2 + 12 * life, .08 + .22 * life]]) {
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = 'rgba(' + col + ',' + alpha + ')';
        ctx.lineWidth = wdt; ctx.stroke();
      }
      const dx = b.x - a.x, dy = b.y - a.y, dl = Math.hypot(dx, dy) || 1;
      for (const off of [-13, 13]) {
        ctx.beginPath();
        ctx.moveTo(a.x - dy / dl * off, a.y + dx / dl * off);
        ctx.lineTo(b.x - dy / dl * off, b.y + dx / dl * off);
        ctx.strokeStyle = 'rgba(255,255,255,' + (.05 + .16 * life) + ')';
        ctx.lineWidth = 2.4; ctx.stroke();
      }
    }
  }
  ctx.globalCompositeOperation = 'lighter';
  for (const p of G.trail) {
    const col = p.team === 'amber' ? '255,170,60' : '90,220,255';
    const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.w);
    g.addColorStop(0, 'rgba(' + col + ',' + (.16 * p.life) + ')');
    g.addColorStop(1, 'rgba(' + col + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.w, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}
function drawStone(s, ghost = false, glowScale = 1) {
  const main = s.team === 'amber' ? AMBER : CYAN;
  const dark = s.team === 'amber' ? AMBER_D : CYAN_D;
  ctx.save();
  if (ghost) ctx.globalAlpha = .55;
  ctx.fillStyle = 'rgba(10,40,80,.35)';
  ctx.beginPath(); ctx.ellipse(s.x + 3, s.y + 6, s.r, s.r * .55, 0, 0, 6.29); ctx.fill();
  const glow = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, s.r * 1.65 * glowScale);
  glow.addColorStop(0, s.team === 'amber' ? 'rgba(255,175,70,.52)' : 'rgba(95,227,255,.48)');
  glow.addColorStop(.55, s.team === 'amber' ? 'rgba(255,175,70,.20)' : 'rgba(95,227,255,.18)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 1.65 * glowScale, 0, 6.29); ctx.fill();
  // Granite body first (reads as a curling stone at thumbnail size);
  // the team colour lives in the handle band + lantern glow ring.
  const body = ctx.createRadialGradient(s.x - 6, s.y - 7, 2, s.x, s.y, s.r + 2);
  body.addColorStop(0, '#d7dee8'); body.addColorStop(.45, '#8d99a8');
  body.addColorStop(.8, '#4c5866'); body.addColorStop(1, '#2c3540');
  ctx.fillStyle = body; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(8,28,54,.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r + .5, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = main; ctx.lineWidth = 5.5;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r - 1.2, 0, 6.29); ctx.stroke();
  // Lantern ribs.
  ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1.4;
  for (const off of [-.45, 0, .45]) {
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, Math.max(2, s.r * Math.abs(off) + 2), s.r * .86, 0, 0, 6.29);
    if (off !== 0) ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(20,40,80,.35)';
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r * .62, 0, 6.29); ctx.stroke();
  // Lantern handle arching over the top, rotated by spin (curl shows).
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.spin || 0);
  // Solid team-colour top disc + handle bar: reads amber vs cyan at
  // thumbnail size, like a real curling stone's coloured handle.
  ctx.fillStyle = main;
  ctx.beginPath(); ctx.arc(0, 0, s.r * .52, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, s.r * .52, 0, 6.29); ctx.stroke();
  ctx.fillStyle = dark; rr(-s.r * .42, -3.2, s.r * .84, 6.4, 3.2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.beginPath(); ctx.arc(s.r * .78, 0, 2.2, 0, 6.29); ctx.fill();
  ctx.restore();
  // Flame core: the lantern light itself.
  const fl = ctx.createRadialGradient(s.x, s.y + 3, 1, s.x, s.y + 2, s.r * .45);
  fl.addColorStop(0, '#ffffff');
  fl.addColorStop(.45, s.team === 'amber' ? '#ffe9a8' : '#c8f4ff');
  fl.addColorStop(1, s.team === 'amber' ? 'rgba(255,190,90,0)' : 'rgba(120,225,255,0)');
  ctx.fillStyle = fl;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y - s.r * .30);
  ctx.quadraticCurveTo(s.x + s.r * .24, s.y + s.r * .14, s.x, s.y + s.r * .38);
  ctx.quadraticCurveTo(s.x - s.r * .24, s.y + s.r * .14, s.x, s.y - s.r * .30);
  ctx.fill();
  ctx.restore();
}
function drawBrooms(m) {
  // Two brush pads scrubbing in a V ahead of the stone, long handles
  // angled back-out to sleeved hands where the sweepers run.
  const sp = Math.hypot(m.vx, m.vy) || 1;
  const ux = m.vx / sp, uy = m.vy / sp, px = -uy, py = ux;
  const teamCol = m.team === 'amber' ? '#c46a12' : '#1273a8';
  for (const side of [-1, 1]) {
    const scrub = Math.sin(G.t * 26 + side * 2) * 5;
    const ahead = m.y < 340 ? -8 : 28; // inside the house, sweep beside the stone
    const bx = m.x + ux * ahead + px * (side * 34 + scrub);
    const by = m.y + uy * ahead + py * (side * 34 + scrub);
    const hx = bx + px * side * 13 - ux * 30;
    const hy = by + py * side * 13 - uy * 30;
    // Sleeve from off-frame toward the hand, then the handle shaft.
    ctx.strokeStyle = teamCol; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx + px * side * 8 - ux * 12, hy + py * side * 8 - uy * 12);
    ctx.lineTo(hx, hy); ctx.stroke();
    ctx.strokeStyle = '#8a5a30'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(hx, hy); ctx.stroke();
    // Solid brush pad with two grooves (no comb teeth).
    ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.atan2(py, px) + side * .55);
    ctx.fillStyle = teamCol; rr(-18, -7, 36, 14, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)'; rr(-18, 3, 36, 4, 2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,30,50,.45)'; ctx.lineWidth = 1.6;
    for (const gx of [-6, 6]) {
      ctx.beginPath(); ctx.moveTo(gx, -3); ctx.lineTo(gx, 2); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = teamCol;
    ctx.beginPath(); ctx.arc(hx, hy, 5.5, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(hx, hy, 5.5, 0, 6.29); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 3; i++) {
      const a = G.t * 30 + i * 1.7 + side;
      ctx.beginPath();
      ctx.arc(bx + Math.cos(a) * 14, by + Math.sin(a) * 8, 1.7, 0, 6.29); ctx.fill();
    }
  }
}
function drawRings() {
  for (const r of G.rings) {
    ctx.strokeStyle = r.team === 'amber' ? 'rgba(255,179,71,' + r.life + ')'
      : 'rgba(95,227,255,' + r.life + ')';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 6.29); ctx.stroke();
  }
}

// ---------- HUD + panels ----------
function button(id, x, y, w, h, label, active = false, color = null, size = 15) {
  G.buttons.push({ id, x, y, w, h });
  ctx.fillStyle = active ? (color || '#ffb347') : 'rgba(30,55,100,.92)';
  rr(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = active ? '#fff2d8' : 'rgba(150,200,245,.55)'; ctx.lineWidth = 1.4;
  rr(x, y, w, h, 8); ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, size, active ? '#2a1a05' : INK, 'center', 'bold', 'Arial');
}
function meter(x, y, w, h, frac, color, label, value, endColor = '#ffffff') {
  text(label, x, y - 11, 13, MUT, 'left', 'bold', 'Arial');
  text(value, x + w, y - 11, 13, INK, 'right', 'bold', 'Arial');
  ctx.fillStyle = 'rgba(16,34,70,.95)'; rr(x, y, w, h, h / 2); ctx.fill();
  if (frac > 0) {
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, color); g.addColorStop(1, endColor);
    ctx.fillStyle = g; rr(x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(150,200,245,.5)'; rr(x, y, w, h, h / 2); ctx.stroke();
}
function hammerIcon(x, y, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-.6);
  ctx.fillStyle = color; rr(-13, -6, 26, 11, 3); ctx.fill();
  ctx.fillStyle = '#8a5a30'; ctx.fillRect(-2.5, 4, 5, 15);
  ctx.restore();
}
function miniStones(x, y, team, left) {
  for (let i = 0; i < 8; i++) {
    ctx.globalAlpha = i < left ? 1 : .18;
    ctx.fillStyle = team === 'amber' ? AMBER : CYAN;
    ctx.beginPath(); ctx.arc(x + i * 18, y, 7.5, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x + i * 18, y, 7.5, 0, 6.29); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function drawTopBar() {
  ctx.fillStyle = 'rgba(5,13,34,.94)'; ctx.fillRect(0, 0, W, 72);
  // Aurora wave across the top bar: the theme survives thumbnail size.
  for (const [hue, yb, al] of [[145, 10, .38], [265, 26, .28]]) {
    ctx.fillStyle = 'hsla(' + hue + ',95%,68%,' + al + ')';
    ctx.beginPath(); ctx.moveTo(0, yb);
    for (let x = 0; x <= W; x += 40)
      ctx.lineTo(x, yb + 12 + Math.sin(x / 150 + hue + G.t * .4) * 7);
    for (let x = W; x >= 0; x -= 40)
      ctx.lineTo(x, yb + 30 + Math.sin(x / 150 + hue + G.t * .4) * 7);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(120,210,255,.5)'; ctx.fillRect(0, 72, W, 2);
  text('LANTERN ICE', 22, 27, 28, '#ffe2ae', 'left');
  text('AURORA CURLING', 22, 53, 13, CYAN, 'left', 'bold', 'Arial');
  // End + score + hammer, big enough to read at thumbnail size.
  ctx.fillStyle = 'rgba(18,40,84,.95)'; rr(300, 8, 716, 56, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(150,200,245,.6)'; rr(300, 8, 716, 56, 12); ctx.stroke();
  text(G.end > 4 ? 'EXTRA END' : 'END ' + G.end + ' / 4', 352, 37, 27, INK, 'left');
  ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(520, 37, 11, 0, 6.29); ctx.fill();
  text('AMBER ' + G.score.amber, 540, 37, 27, AMBER, 'left');
  text('—', 688, 37, 24, MUT, 'center');
  text(G.score.cyan + ' CYAN', 716, 37, 27, CYAN, 'left');
  if (G.state !== 'matchEnd') {
    ctx.fillStyle = G.hammer === 'amber' ? 'rgba(255,179,71,.22)' : 'rgba(95,227,255,.20)';
    rr(818, 14, 198, 46, 10); ctx.fill();
    ctx.strokeStyle = G.hammer === 'amber' ? AMBER : CYAN; ctx.lineWidth = 2;
    rr(818, 14, 198, 46, 10); ctx.stroke();
    hammerIcon(840, 34, G.hammer === 'amber' ? AMBER : CYAN);
  }
  text(G.state === 'matchEnd' ? 'FINAL' :
    'HAMMER ' + (G.hammer === 'amber' ? 'YOU' : 'SANNA'), 858, 38, 18,
    G.hammer === 'amber' ? AMBER : CYAN, 'left', 'bold', 'Arial');
  const turn = G.state === 'title' ? 'MATCH READY'
    : G.state === 'aim' ? 'YOUR THROW'
    : G.state === 'cpu' ? 'SANNA TO THROW'
    : G.state === 'moving' ? (G.thrownBy === 'amber' ? (G.sweep > .15 ? 'SWEEPING!' : 'SWEEP IF SHORT') : 'SANNA THREW')
    : G.state === 'matchEnd' ? 'MATCH OVER' : 'END SCORED';
  text(turn, 1258, 27, 19, '#ffe2ae', 'right');
  text('Stone ' + Math.min(G.thrown + 1, 16) + ' of 16', 1258, 53, 13, MUT, 'right', 'normal', 'Arial');
}
function panel(x, y, w, h, title) {
  ctx.fillStyle = PANEL; rr(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(130,195,245,.45)'; ctx.lineWidth = 1.4;
  rr(x, y, w, h, 14); ctx.stroke();
  if (title) text(title, x + 18, y + 24, 15, CYAN, 'left', 'bold', 'Arial');
}
function drawLeftPanel() {
  panel(16, 84, 320, 688, 'SCOREBOARD');
  // End-by-end table (X = extra end if tied).
  const tx = 32, ty = 118, cw = 41, rh = 36;
  const heads = ['END', '1', '2', '3', '4', 'X', 'TOT'];
  heads.forEach((hd, i) => text(hd, tx + i * cw + cw / 2, ty + 14, 13, MUT, 'center', 'bold', 'Arial'));
  const rows = [['AMB', 'amber', AMBER], ['CYN', 'cyan', CYAN]];
  rows.forEach(([lab, team, col], r) => {
    const y = ty + 30 + r * rh;
    ctx.fillStyle = r ? 'rgba(95,227,255,.10)' : 'rgba(255,179,71,.12)';
    rr(tx - 4, y, cw * 7 + 8, rh - 4, 7); ctx.fill();
    text(lab, tx + cw / 2, y + rh / 2 - 2, 14, col, 'center', 'bold', 'Arial');
    for (let e = 0; e < 5; e++) {
      const v = e === 4 && G.ends.length > 4
        ? String(G.ends.slice(4).reduce((a, en) => a + en[team], 0))
        : G.ends[e] ? String(G.ends[e][team]) : (e === G.end - 1 ? '·' : '–');
      text(v, tx + (e + 1) * cw + cw / 2, y + rh / 2 - 2, 19, INK, 'center');
    }
    text(String(G.score[team]), tx + 6 * cw + cw / 2, y + rh / 2 - 2, 22, col, 'center');
  });
  let y = ty + 30 + 2 * rh + 28;
  text('STONES IN RESERVE', 32, y, 13, MUT, 'left', 'bold', 'Arial'); y += 26;
  text('YOU', 32, y, 14, AMBER, 'left', 'bold', 'Arial');
  miniStones(96, y, 'amber', stonesLeft('amber'));
  if (G.hammer === 'amber' && G.state !== 'matchEnd') hammerIcon(262, y - 3, AMBER);
  y += 32;
  text('SANNA', 32, y, 14, CYAN, 'left', 'bold', 'Arial');
  miniStones(96, y, 'cyan', stonesLeft('cyan'));
  if (G.hammer === 'cyan' && G.state !== 'matchEnd') hammerIcon(262, y - 3, CYAN);
  y += 44;
  const sc = scoreEnd(G.stones, HOUSE);
  ctx.fillStyle = sc.scorer === 'amber' ? 'rgba(255,179,71,.18)'
    : sc.scorer === 'cyan' ? 'rgba(95,227,255,.15)' : 'rgba(30,55,100,.6)';
  rr(32, y - 20, 288, 44, 9); ctx.fill();
  text(G.state === 'title' ? 'MATCH READY — 4 ENDS' : G.state === 'matchEnd' ? 'FINAL — AMBER ' + G.score.amber + '–' + G.score.cyan
       : sc.scorer ? (sc.scorer === 'amber' ? 'AMBER COUNTING ' : 'CYAN COUNTING ') + sc.points
       : 'NOBODY COUNTING YET', 176, y + 2, 18,
       sc.scorer === 'amber' ? AMBER : sc.scorer === 'cyan' ? CYAN : MUT, 'center', 'bold', 'Arial');
  y += 58;
  // Sanna, the CPU skip: portrait + her line.
  text('YOUR OPPONENT', 32, y, 13, CYAN, 'left', 'bold', 'Arial'); y += 12;
  ctx.fillStyle = 'rgba(20,44,92,.85)'; rr(32, y, 288, 124, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(95,227,255,.5)'; rr(32, y, 288, 124, 12); ctx.stroke();
  const px = 88, py = y + 62;
  const pg = ctx.createRadialGradient(px, py, 4, px, py, 50);
  pg.addColorStop(0, 'rgba(95,227,255,.5)'); pg.addColorStop(1, 'rgba(95,227,255,0)');
  ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, 50, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#f2c9a4'; ctx.beginPath(); ctx.arc(px, py - 6, 25, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#7a4a28';
  ctx.beginPath(); ctx.arc(px, py - 12, 26, Math.PI * .95, Math.PI * 2.05); ctx.fill();
  ctx.fillRect(px - 26, py - 14, 9, 36); ctx.fillRect(px + 17, py - 14, 9, 36);
  ctx.fillStyle = '#1273a8';
  ctx.beginPath(); ctx.arc(px, py - 16, 26, Math.PI, 0); ctx.fill();
  ctx.fillRect(px - 27, py - 19, 54, 8);
  ctx.fillStyle = '#5fe3ff'; ctx.fillRect(px - 27, py - 19, 54, 3);
  ctx.fillStyle = '#eaf7ff'; ctx.beginPath(); ctx.arc(px, py - 45, 7, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(240,140,120,.55)';
  ctx.beginPath(); ctx.arc(px - 14, py + 4, 5, 0, 6.29); ctx.arc(px + 14, py + 4, 5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#26374d';
  ctx.beginPath(); ctx.arc(px - 8, py - 4, 2.5, 0, 6.29); ctx.arc(px + 8, py - 4, 2.5, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#a85f3d'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  if (G.banner === 'TAKEOUT!' && G.bannerT > 0 && G.thrownBy === 'amber') {
    ctx.beginPath(); ctx.arc(px, py + 8, 4.5, 0, 6.29); ctx.stroke(); // surprised O
  } else {
    ctx.beginPath(); ctx.arc(px, py + 3, 9, .25, Math.PI - .25); ctx.stroke();
  }
  ctx.fillStyle = '#1d4e6e';
  ctx.beginPath(); ctx.moveTo(px - 34, py + 58); ctx.lineTo(px - 20, py + 24);
  ctx.lineTo(px + 20, py + 24); ctx.lineTo(px + 34, py + 58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d94f3d'; rr(px - 25, py + 21, 50, 13, 6); ctx.fill();
  ctx.fillStyle = '#b83a2c'; rr(px + 8, py + 31, 13, 26, 4); ctx.fill();
  text('SANNA', 132, y + 28, 22, CYAN, 'left');
  text('skip of the cyan lanterns', 132, y + 51, 12.5, MUT, 'left', 'normal', 'Arial');
  wrap(G.sanna.replace(/^Sanna: /, ''), 132, y + 76, 176, 15, '#ffe9c4', 20);
  y += 140;
  text('DIFFICULTY', 32, y, 13, MUT, 'left', 'bold', 'Arial'); y += 12;
  ['casual', 'club', 'skip'].forEach((d, i) =>
    button('diff:' + d, 32 + i * 98, y, 92, 38, DIFF[d].label, G.difficulty === d, '#ffb347'));
  y += 56;
  text('LAST SHOTS', 32, y, 13, MUT, 'left', 'bold', 'Arial'); y += 24;
  if (!G.history.length) text('No stones thrown yet this match.', 32, y, 14, MUT, 'left', 'normal', 'Arial');
  for (const line of G.history.slice(0, 2)) { wrap(line, 32, y, 288, 14.5, INK, 19); y += 34; }
  // Legend, pinned to the panel foot.
  ctx.fillStyle = 'rgba(20,44,92,.7)'; rr(32, 706, 288, 54, 10); ctx.fill();
  ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(54, 724, 8, 0, 6.29); ctx.fill();
  text('AMBER = you', 70, 724, 14, INK, 'left', 'bold', 'Arial');
  ctx.fillStyle = CYAN; ctx.beginPath(); ctx.arc(188, 724, 8, 0, 6.29); ctx.fill();
  text('CYAN = Sanna', 204, 724, 14, INK, 'left', 'bold', 'Arial');
  hammerIcon(54, 745, '#ffe2ae');
  text('Hammer = last stone of the end', 74, 747, 13, MUT, 'left', 'normal', 'Arial');
}
function drawRightPanel() {
  panel(944, 84, 320, 688, G.state === 'matchEnd' ? 'MATCH RESULT' : 'THE CALL');
  let y = 134;
  if (G.state === 'matchEnd') {
    const win = G.finalResult && G.finalResult.win;
    ctx.fillStyle = 'rgba(255,179,71,.14)'; rr(962, y - 16, 288, 86, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,179,71,.55)'; rr(962, y - 16, 288, 86, 10); ctx.stroke();
    text(win === 'amber' ? 'AMBER WINS ' + G.score.amber + '–' + G.score.cyan
       : win === 'cyan' ? 'CYAN WINS ' + G.score.cyan + '–' + G.score.amber : 'TIED',
      1106, y + 14, 21, '#ffe9c4', 'center');
    text('Four ends on the night lake', 1106, y + 44, 14, MUT, 'center', 'normal', 'Arial');
    y += 96;
    button('restart', 962, y, 140, 42, 'TITLE');
    button('sound', 1110, y, 140, 42, G.sound ? 'SOUND: ON' : 'SOUND: OFF', !G.sound, '#ffb347');
    y += 70;
    text('HOW IT WAS WON', 962, y, 13, CYAN, 'left', 'bold', 'Arial'); y += 28;
    G.ends.forEach((en, i) => {
      const lab = i < 4 ? 'End ' + (i + 1) : 'Extra end' + (i > 4 ? ' ' + (i - 3) : '');
      const line = en.amber > en.cyan ? 'Amber takes ' + en.amber
        : en.cyan > en.amber ? 'Cyan takes ' + en.cyan : 'Blank end';
      text(lab, 962, y, 16, MUT, 'left', 'bold', 'Arial');
      text(line, 1250, y, 16, en.amber > en.cyan ? AMBER : en.cyan > en.amber ? CYAN : INK,
        'right', 'bold', 'Arial');
      y += 36;
    });
    // Lantern arc + closing line fills the panel foot.
    y += 26;
    ctx.strokeStyle = 'rgba(150,200,245,.4)';
    ctx.beginPath(); ctx.moveTo(962, y - 14); ctx.lineTo(1250, y - 14); ctx.stroke();
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.08 + i * 0.105);
      drawStone({ team: i % 2 ? 'cyan' : 'amber',
        x: 1106 + Math.cos(a) * 118, y: y + 66 - Math.sin(a) * 52,
        r: 15, spin: (i % 3 - 1) * .25 }, false, .45);
    }
    text(win === 'amber' ? 'Your lanterns burn brightest tonight.'
       : win === 'cyan' ? 'Sanna keeps the lake — rematch?'
       : 'The aurora keeps the trophy.',
      1106, y + 96, 15, '#ffe9c4', 'center', 'normal', 'Georgia');
    return;
  }
  ctx.fillStyle = 'rgba(255,179,71,.14)'; rr(962, y - 16, 288, 72, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,179,71,.55)'; rr(962, y - 16, 288, 72, 10); ctx.stroke();
  text(G.state === 'cpu' ? 'SANNA CALLS:' : 'YOUR SKIP CALLS:', 980, y + 2, 13, AMBER, 'left', 'bold', 'Arial');
  wrap(G.called, 980, y + 26, 256, 18, '#ffe9c4', 22);
  y += 74;
  text(G.aimLocked && G.state === 'aim' ? 'CALLED SHOT  (locked — Shift+mouse frees aim)' : 'CALLED SHOT  (line shown — power is yours)', 962, y, 12.5, MUT, 'left', 'bold', 'Arial'); y += 12;
  [['guard', 'GUARD'], ['draw', 'DRAW'], ['freeze', 'FREEZE'], ['takeout', 'TAKEOUT']]
    .forEach(([id, lab], i) =>
      button('shot:' + id, 962 + i * 73, y, 68, 42, lab,
        G.shotType === id && (G.state === 'aim' || G.state === 'moving'), null, 12.5));
  y += 70;
  const powerShown = G.state === 'cpu' && G.cpuPlan ? G.cpuPlan.intendedPower : G.power;
  meter(962, y + 14, 288, 28, powerShown / 100, '#ff8a3d', 'POWER',
    Math.round(powerShown) + '%' + (G.suggestedPower && G.state === 'aim'
      ? '  (suggested ' + G.suggestedPower + '%)' : ''), '#ffd9a8');
  if (G.suggestedPower && G.state === 'aim') {
    const txp = 962 + 288 * G.suggestedPower / 100;
    ctx.fillStyle = '#2a1a05'; ctx.fillRect(txp - 2, y + 8, 4, 40);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(txp - .75, y + 8, 1.5, 40);
  }
  y += 76;
  text('CURL  (A / D)', 962, y, 13, MUT, 'left', 'bold', 'Arial');
  text((G.state==='cpu'&&G.cpuPlan?G.cpuPlan.curl:G.curl) < -.05 ? 'curls left ' + Math.round(-(G.state==='cpu'&&G.cpuPlan?G.cpuPlan.curl:G.curl) * 100) + '%'
    : (G.state==='cpu'&&G.cpuPlan?G.cpuPlan.curl:G.curl) > .05 ? 'curls right ' + Math.round((G.state==='cpu'&&G.cpuPlan?G.cpuPlan.curl:G.curl) * 100) + '%' : 'straight',
    1250, y, 13, INK, 'right', 'bold', 'Arial');
  y += 14;
  ctx.fillStyle = 'rgba(16,34,70,.95)'; rr(962, y, 288, 20, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(150,200,245,.5)'; rr(962, y, 288, 20, 10); ctx.stroke();
  ctx.fillStyle = MUT; ctx.fillRect(1104, y + 3, 3, 14);
  const cxp = 1106 + (G.state==='cpu'&&G.cpuPlan?G.cpuPlan.curl:G.curl) * 128;
  ctx.fillStyle = 'rgba(95,227,255,.55)';
  ctx.fillRect(Math.min(1106, cxp), y + 6, Math.abs(cxp - 1106), 8);
  ctx.fillStyle = CYAN; ctx.beginPath(); ctx.arc(cxp, y + 10, 11, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cxp, y + 10, 11, 0, 6.29); ctx.stroke();
  text('LEFT', 966, y + 34, 11, MUT, 'left', 'bold', 'Arial');
  text('RIGHT', 1246, y + 34, 11, MUT, 'right', 'bold', 'Arial');
  y += 64;
  const sweeping = G.state === 'moving' && G.thrownBy === 'amber';
  meter(962, y + 14, 288, 28, G.sweep, '#5fe3ff',
    sweeping ? 'SWEEPING — HOLD SPACE' : 'SWEEP (after release)',
    Math.round(G.sweep * 100) + '%', '#bffcff');
  y += 72;
  // Compact controls, then the state of this end in big type.
  text('CONTROLS', 962, y, 13, CYAN, 'left', 'bold', 'Arial'); y += 23;
  for (const line of ['Mouse aim · hold + release to throw',
                      'A / D curl · 1–4 called shots',
                      'Hold SPACE sliding — sweep the light',
                      'Closest to the button scores']) {
    text(line, 962, y, 14.5, INK, 'left', 'normal', 'Arial'); y += 20;
  }
  y += 10;
  ctx.strokeStyle = 'rgba(150,200,245,.35)';
  ctx.beginPath(); ctx.moveTo(962, y - 12); ctx.lineTo(1250, y - 12); ctx.stroke();
  text('THIS END', 962, y, 13, CYAN, 'left', 'bold', 'Arial'); y += 24;
  const scNow = scoreEnd(G.stones, HOUSE);
  const rows = [
    ['Hammer (last stone)', G.hammer === 'amber' ? 'YOU' : 'SANNA',
     G.hammer === 'amber' ? AMBER : CYAN],
    ['Counting now', scNow.scorer
      ? (scNow.scorer === 'amber' ? 'AMBER ' : 'CYAN ') + scNow.points : 'NOBODY',
     scNow.scorer === 'cyan' ? CYAN : AMBER],
    ['Stones left', 'You ' + stonesLeft('amber') + ' · Sanna ' + stonesLeft('cyan'), INK],
  ];
  for (const [a, b, col] of rows) {
    text(a, 962, y, 14.5, MUT, 'left', 'normal', 'Arial');
    text(b, 1250, y, 15.5, col, 'right', 'bold', 'Arial'); y += 23;
  }
  button('restart', 962, 714, 140, 42, 'RESTART');
  button('sound', 1110, 714, 140, 42, G.sound ? 'SOUND: ON' : 'SOUND: OFF', !G.sound, '#ffb347');
}
function drawAimPreview() {
  if (G.state !== 'aim' && G.state !== 'cpu') return;
  const plan = G.state === 'cpu' ? G.cpuPlan : null;
  // CPU preview shows her intended line (pre-error), simulated with her
  // sweep ramp, so the line shown is the line she planned.
  const angle = plan ? plan.intendedAngle : G.aimAngle;
  const power = plan ? plan.intendedPower
    : (G.power > 0 ? G.power : (G.suggestedPower || 34));
  const curl = plan ? plan.curl : G.curl;
  const sweepTarget = plan ? 0.35 : 0; // player preview: no sweep; sweep to stretch
  const sim = { x: HACK.x, y: HACK.y, r: STONE_R, curl, spin: 0,
    vx: Math.cos(angle) * (90 + power * 2.2), vy: Math.sin(angle) * (90 + power * 2.2) };
  ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.clip();
  let hit = null, hitSpeed = 0, sweep = 0;
  for (let i = 0; i < 2880; i++) {
    sweep += (sweepTarget - sweep) * Math.min(1, (1 / 240) * 3.2);
    stepStone(sim, 1 / 240, { friction: FRICTION, sweep });
    if (i % 24 === 0) {
      ctx.globalAlpha = .95 - i / 1700;
      ctx.fillStyle = G.state === 'cpu' ? CYAN : '#fff3d6';
      ctx.beginPath(); ctx.arc(sim.x, sim.y, 5.5, 0, 6.29); ctx.fill();
    }
    for (const st of G.stones)
      if (Math.hypot(st.x - sim.x, st.y - sim.y) < STONE_R * 2) { hit = st; hitSpeed = Math.hypot(sim.vx, sim.vy); break; }
    if (hit || Math.hypot(sim.vx, sim.vy) < 3) break;
  }
  ctx.globalAlpha = 1;
  const touching = hit && hitSpeed < 40; // freeze kiss, not an impact
  const rx = hit && !touching ? hit.x : sim.x, ry = hit && !touching ? hit.y : sim.y;
  const hogged = !hit && ry + STONE_R > FAR_HOG;
  const out = !hit && (ry + STONE_R < BACK_LINE ||
    rx + STONE_R < SHEET.x || rx - STONE_R > SHEET.x + SHEET.w);
  const bad = (hit && !touching) || hogged || out;
  ctx.strokeStyle = bad ? '#ff5a4d' : (G.state === 'cpu' ? CYAN : AMBER);
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(rx, ry, STONE_R + 5 + Math.sin(G.t * 5) * 2, 0, 6.29); ctx.stroke();
  if (!hit || touching) { // hollow dashed ghost: never mistaken for a real stone
    ctx.save(); ctx.setLineDash([6, 5]); ctx.lineWidth = 3;
    ctx.strokeStyle = G.state === 'cpu' ? CYAN : AMBER;
    ctx.fillStyle = G.state === 'cpu' ? 'rgba(95,227,255,.14)' : 'rgba(255,179,71,.14)';
    ctx.beginPath(); ctx.arc(rx, ry, STONE_R, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]); ctx.beginPath(); ctx.arc(rx, ry, 4, 0, 6.29); ctx.fill(); ctx.restore();
  }
  const label = hit && !touching ? 'IMPACT' : hogged ? 'HOGGED — REMOVED'
    : out ? 'OUT OF PLAY' : plan ? 'HER LINE' : touching || G.shotType === 'freeze' ? 'FREEZE HERE' : 'RESTS HERE';
  const lw = label.length * 8.8 + 20;
  // Near the house, park the label left of the ghost so counting stones
  // cannot cover it; drawn after the stones in draw().
  const freezeLab = label === 'FREEZE HERE';
  const lx = freezeLab ? Math.min(SHEET.x + SHEET.w - lw - 8, rx + STONE_R + 14)
    : Math.max(SHEET.x + 8, Math.min(SHEET.x + SHEET.w - lw - 8, rx - lw / 2));
  const ly = freezeLab ? Math.max(SHEET.y + 8, ry - 10)
    : Math.max(SHEET.y + 8, ry - STONE_R - 32);
  G.aimGhost = (!hit || touching) ? { x: rx, y: ry, team: G.state === 'cpu' ? 'cyan' : 'amber' } : null;
  G.aimLabel = { label, lx, ly, lw,
    col: bad ? '#ff8a7d' : '#ffe9c4' };
  ctx.restore();
  drawStone({ team: G.state === 'cpu' ? 'cyan' : 'amber', x: HACK.x, y: HACK.y,
              r: STONE_R, spin: G.t * .8 });
}

function drawBanner() {
  if (G.bannerT <= 0 || !G.banner) return;
  const a = Math.min(1, G.bannerT / .5);
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(5,14,36,.90)'; rr(490, 620, 300, G.bannerSub ? 64 : 50, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,.85)'; ctx.lineWidth = 2;
  rr(490, 620, 300, G.bannerSub ? 64 : 50, 16); ctx.stroke();
  text(G.banner, 640, G.bannerSub ? 643 : 645, 30, '#ffe2ae', 'center');
  if (G.bannerSub) text(G.bannerSub, 640, 668, 14.5, INK, 'center', 'normal', 'Arial');
  ctx.restore();
}
function drawTitle() {
  if (G.state !== 'title') return;
  ctx.fillStyle = 'rgba(4,10,28,.30)'; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
  ctx.fillStyle = 'rgba(5,14,36,.82)'; rr(432, 104, 416, 104, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,.75)'; rr(432, 104, 416, 104, 16); ctx.stroke();
  text('LANTERN ICE', 640, 142, 50, '#ffe2ae', 'center');
  text('A U R O R A   C U R L I N G', 640, 182, 17, '#aef1ff', 'center', 'bold', 'Arial');
  ctx.fillStyle = 'rgba(5,14,36,.90)'; rr(452, 452, 376, 118, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,.7)'; rr(452, 452, 376, 118, 14); ctx.stroke();
  wrap('Four ends on a frozen mountain lake. Your amber lanterns against ' +
    'Sanna\'s cyan — aim, set the curl, throw, then sweep a trail of light ' +
    'across the ice. Closest to the button scores.',
    474, 480, 334, 16, INK, 22);
  button('play', 530, 596, 220, 56, 'PLAY THE MATCH', true);
  text('Free to play · mouse + space · sound optional', 640, 684, 13, '#d7e9ff', 'center', 'normal', 'Arial');
}
function drawEndOverlay() {
  if (G.state !== 'endScore' && G.state !== 'matchEnd') return;
  ctx.fillStyle = 'rgba(4,10,28,.30)'; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
  const cx = 640;
  const oy = G.state === 'matchEnd' ? 486 : 88;
  ctx.fillStyle = 'rgba(5,14,36,.85)'; rr(452, oy, 376, 78, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,.75)'; rr(452, oy, 376, 78, 16); ctx.stroke();
  if (G.state === 'matchEnd') {
    const win = G.finalResult && G.finalResult.win;
    text(win === 'amber' ? 'YOU WIN' : win === 'cyan' ? 'SANNA WINS' : 'A TIE',
      cx, oy + 32, 42, win === 'cyan' ? CYAN : '#ffe2ae', 'center');
    text(win === 'cyan' ? 'THE LAKE IS HERS TONIGHT' : 'THE LAKE IS YOURS TONIGHT',
      cx, oy + 62, 14, CYAN, 'center', 'bold', 'Arial');
  } else {
    const sc = G.endResult;
    text(sc && sc.scorer ? (sc.scorer === 'amber' ? 'AMBER +' : 'CYAN +') + sc.points : 'BLANK END',
      cx, 120, 42, sc && sc.scorer === 'cyan' ? CYAN : '#ffe2ae', 'center');
    text(G.end >= 4 ? 'EXTRA END NEXT — TIED' : 'END ' + G.end + ' SCORED',
      cx, 150, 14, CYAN, 'center', 'bold', 'Arial');
  }
  if (G.state === 'matchEnd') {
    // Rising amber sparks over the house.
    for (let i = 0; i < 70; i++) {
      const px2 = SHEET.x + 30 + ((i * 173) % (SHEET.w - 60));
      const py2 = SHEET.y + 40 + ((i * 271) % 560);
      ctx.globalAlpha = .25 + ((i * 37) % 60) / 100;
      ctx.fillStyle = i % 3 ? '#ffb347' : '#5fe3ff';
      ctx.beginPath(); ctx.arc(px2, py2, 2 + (i % 3), 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (G.state === 'matchEnd') {
    // No central table (it repeats the panels and covers the house):
    // house stays visible, rematch button low on the sheet.
    button('again', cx - 130, 612, 260, 54, 'PLAY A REMATCH', true);
    return;
  }
  // Score table, large (X = extra end).
  const tx = cx - 196, ty = 428, cw = 56, rh = 42;
  ctx.fillStyle = 'rgba(6,16,40,.95)'; rr(tx - 14, ty - 14, cw * 7 + 28, rh * 3 + 30, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(150,200,245,.6)'; rr(tx - 14, ty - 14, cw * 7 + 28, rh * 3 + 30, 14); ctx.stroke();
  ['END', '1', '2', '3', '4', 'X', 'TOT'].forEach((hd, i) =>
    text(hd, tx + i * cw + cw / 2, ty + 14, 15, MUT, 'center', 'bold', 'Arial'));
  [['AMBER', 'amber', AMBER], ['CYAN', 'cyan', CYAN]].forEach(([lab, team, col], r) => {
    const y = ty + 34 + r * rh;
    text(lab, tx + cw / 2, y + rh / 2, 15, col, 'center', 'bold', 'Arial');
    for (let e = 0; e < 5; e++)
      text(e === 4 && G.ends.length > 4
        ? String(G.ends.slice(4).reduce((a, en) => a + en[team], 0))
        : G.ends[e] ? String(G.ends[e][team]) : '–',
        tx + (e + 1) * cw + cw / 2, y + rh / 2, 22, INK, 'center');
    text(String(G.score[team]), tx + 6 * cw + cw / 2, y + rh / 2, 26, col, 'center');
  });
  const by = ty + 34 + 2 * rh + 36;
  button('next', cx - 130, by, 260, 54, G.end >= 4 ? 'EXTRA END  →' : 'NEXT END  →', true);
}
function draw() {
  G.buttons = [];
  ctx.save();
  if (G.shake > .1) ctx.translate((Math.random() - .5) * G.shake, (Math.random() - .5) * G.shake);
  G.aimLabel = null; G.aimGhost = null;
  drawBackground();
  drawSheet();
  drawTrail();
  drawAimPreview();
  for (const s of G.stones) drawStone(s);
  if (G.aimGhost) { const g = G.aimGhost; ctx.save(); ctx.setLineDash([6, 5]); ctx.lineWidth = 3;
    ctx.strokeStyle = g.team === 'cyan' ? CYAN : AMBER;
    ctx.fillStyle = g.team === 'cyan' ? 'rgba(95,227,255,.14)' : 'rgba(255,179,71,.14)';
    ctx.beginPath(); ctx.arc(g.x, g.y, STONE_R, 0, 6.29); ctx.fill(); ctx.stroke(); ctx.restore(); }
  // Mark the counting stones so the score can be verified at a glance.
  {
    const sc = scoreEnd(G.stones, HOUSE);
    if (sc.scorer) {
      const ranked = G.stones
        .map((st) => ({ st, d: Math.hypot(st.x - HOUSE.x, st.y - HOUSE.y) }))
        .filter((o) => o.d <= HOUSE.r + STONE_R).sort((a, b) => a.d - b.d);
      ranked.slice(0, sc.points).forEach((o, i) => {
        ctx.strokeStyle = 'rgba(10,30,60,.85)';
        ctx.lineWidth = (i === 0 ? 3.4 : 2.2) + 2.4;
        ctx.beginPath(); ctx.arc(o.st.x, o.st.y, STONE_R + 4, 0, 6.29); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.95)';
        ctx.lineWidth = i === 0 ? 3.4 : 2.2;
        ctx.beginPath(); ctx.arc(o.st.x, o.st.y, STONE_R + 4, 0, 6.29); ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(o.st.x + STONE_R * .72, o.st.y - STONE_R * .72, 8, 0, 6.29); ctx.fill();
        text(String(i + 1), o.st.x + STONE_R * .72, o.st.y - STONE_R * .72 + .5, 11,
          '#14304f', 'center', 'bold', 'Arial');
      });
    }
  }
  if (G.aimLabel) {
    const a = G.aimLabel;
    ctx.fillStyle = 'rgba(7,24,46,.92)';
    rr(a.lx, a.ly, a.lw, 26, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(255,233,196,.6)'; ctx.lineWidth = 1;
    rr(a.lx, a.ly, a.lw, 26, 6); ctx.stroke();
    text(a.label, a.lx + a.lw / 2, a.ly + 13, 14, a.col, 'center', 'bold', 'Arial');
  }
  if (G.state === 'moving' && G.moving && G.stones.includes(G.moving) &&
      Math.hypot(G.moving.vx, G.moving.vy) > 25 && G.sweep > .25) drawBrooms(G.moving);
  drawRings();
  drawLeftPanel();
  drawRightPanel();
  drawTopBar();
  drawTitle();
  drawEndOverlay();
  if (G.state !== 'title' && G.state !== 'matchEnd' && G.state !== 'endScore') drawBanner();
  ctx.restore();
}

// ---------- update ----------
let lastTs = 0;
function frame(ts) {
  const dt = Math.min(.05, lastTs ? (ts - lastTs) / 1000 : .016);
  lastTs = ts;
  if (!SHOT) update(dt);
  draw();
  requestAnimationFrame(frame);
}
function update(dt) {
  G.t += dt;
  if (G.bannerT > 0) G.bannerT -= dt;
  G.shake *= Math.pow(.001, dt);
  for (const p of G.trail) p.life -= dt * .16;
  G.trail = G.trail.filter((p) => p.life > 0);
  for (const r of G.rings) { r.r += dt * 130; r.life -= dt * 1.6; }
  G.rings = G.rings.filter((r) => r.life > 0);
  if (G.state === 'aim' && G.charging) {
    // 20%/s with ping-pong at the top: a human release window, and
    // holding too long walks back instead of guaranteeing a fly-out.
    G.power += dt * 20 * (G.chargeDir || 1);
    if (G.power >= 100) { G.power = 100; G.chargeDir = -1; }
    if (G.power <= 0) { G.power = 0; G.chargeDir = 1; }
  }
  if (G.state === 'cpu') {
    G.cpuTimer -= dt;
    if (G.cpuTimer <= 0 && G.cpuPlan) {
      const p = G.cpuPlan; G.cpuPlan = null;
      G.shotType = p.type; G.curl = p.curl; G.power = p.power;
      throwStone('cyan', p.angle, p.power, p.curl);
    }
  }
  if (G.state === 'moving') {
    const human = G.thrownBy === 'amber';
    const held = G.sweepPointer || G.sweepSpace;
    const target = human ? (held ? 1 : 0) : .35;
    G.sweep += (target - G.sweep) * Math.min(1, dt * (human && held ? 9 : 3.2));
    physics(dt);
  }
}

// ---------- input ----------
function toGame(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
function pressButton(id) {
  if (G.charging && id !== 'restart') return;
  if (id === 'play' || id === 'again') { newMatch(); beep(660, .12, 'triangle', .05); }
  else if (id === 'next') nextEnd();
  else if (id === 'restart') { clearInput(); G.state = 'title'; titleScene(false); }
  else if (id === 'sound') { G.sound = !G.sound; if (G.sound) beep(660, .1); }
  else if (id.startsWith('diff:')) {
    if (G.state === 'title' || G.state === 'aim') { G.difficulty = id.slice(5); beep(520, .06); }
  }
  else if (id.startsWith('shot:') && G.state === 'aim') { applyShotType(id.slice(5)); beep(520, .06); }
}
cv.addEventListener('pointermove', (e) => {
  G.mouse = toGame(e);
  if (G.state === 'aim' && !G.charging && G.mouse.y < 560 &&
      G.mouse.x > SHEET.x && G.mouse.x < SHEET.x + SHEET.w &&
      (!G.aimLocked || e.shiftKey)) {
    G.aimLocked = false; // Shift+mouse truly frees the aim
    const a = Math.atan2(G.mouse.y - HACK.y, G.mouse.x - HACK.x);
    if (a < -Math.PI * .72) G.aimAngle = -Math.PI * .72;
    else if (a > -Math.PI * .28) G.aimAngle = -Math.PI * .28;
    else G.aimAngle = a;
  }
});
cv.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0) return;
  const p = toGame(e);
  for (const b of G.buttons)
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      pressButton(b.id); return;
    }
  if (G.state === 'aim' && !G.charging && p.x > SHEET.x && p.x < SHEET.x + SHEET.w && p.y > SHEET.y && p.y < SHEET.y + SHEET.h) {
    // Pressing only charges: it never re-aims, so holding the mouse
    // anywhere cannot destroy a locked called shot.
    G.charging = true; G.chargeSource = 'pointer'; G.power = 0; G.chargeDir = 1;
  }
  if (G.state === 'moving' && p.x > SHEET.x && p.x < SHEET.x + SHEET.w && p.y > SHEET.y && p.y < SHEET.y + SHEET.h) G.sweepPointer = true;
});
window.addEventListener('pointerup', () => {
  if (G.state === 'aim' && G.charging && G.chargeSource === 'pointer') {
    G.charging = false;
    if (G.power >= 5) throwStone('amber', G.aimAngle, G.power, G.curl);
    else G.power = 0;
  }
  G.sweepPointer = false;
});
window.addEventListener('pointercancel', () => {
  G.charging = false; G.sweepPointer = false;
  if (G.state === 'aim') G.power = 0;
});
window.addEventListener('blur', () => {
  G.charging = false; G.sweepPointer = false; G.sweepSpace = false;
  if (G.state === 'aim') G.power = 0;
});
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (e.key === 'Escape' && G.charging) { G.charging = false; G.power = 0; return; }
  if (!G.charging && (G.state === 'aim' || G.state === 'title') && (k === 'a' || e.key === 'ArrowLeft')) { G.curl = Math.max(-1, G.curl - .25); G.playerCurl = G.curl; if (G.state === 'aim' && G.aimLocked) { const c = G.called; applyShotType(G.shotType, G.calledTarget); G.called = c; } }
  if (!G.charging && (G.state === 'aim' || G.state === 'title') && (k === 'd' || e.key === 'ArrowRight')) { G.curl = Math.min(1, G.curl + .25); G.playerCurl = G.curl; if (G.state === 'aim' && G.aimLocked) { const c = G.called; applyShotType(G.shotType, G.calledTarget); G.called = c; } }
  if (e.key === ' ') {
    e.preventDefault();
    if (G.state === 'title') pressButton('play');
    else if (G.state === 'aim' && !G.charging) { G.charging = true; G.chargeSource = 'space'; G.power = 0; G.chargeDir = 1; }
    else if (G.state === 'moving') G.sweepSpace = true;
    else if (G.state === 'endScore') nextEnd();
    else if (G.state === 'matchEnd') pressButton('again');
  }
  if (k === '1' && G.state === 'aim' && !G.charging) applyShotType('guard');
  if (k === '2' && G.state === 'aim' && !G.charging) applyShotType('draw');
  if (k === '3' && G.state === 'aim' && !G.charging) applyShotType('freeze');
  if (k === '4' && G.state === 'aim' && !G.charging) applyShotType('takeout');
});
window.addEventListener('keyup', (e) => {
  if (e.key === ' ') {
    if (G.state === 'aim' && G.charging && G.chargeSource === 'space') {
      G.charging = false;
      if (G.power >= 5) throwStone('amber', G.aimAngle, G.power, G.curl);
      else G.power = 0;
    }
    G.sweepSpace = false;
  }
});

// ---------- deterministic demo scenes (?shot=1..4) ----------
// Each scene is a real game state showing the sheet from above, both
// teams' lanterns, a brush trail, and the end / hammer / score — plus
// aiming, a takeout, and the match result.
function trailRibbon(team, pts, w0 = 24) {
  G.trail = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const n = Math.max(4, Math.round(Math.hypot(x2 - x1, y2 - y1) / 9));
    for (let k = 0; k < n; k++)
      G.trail.push({ x: x1 + (x2 - x1) * k / n, y: y1 + (y2 - y1) * k / n,
        team, w: w0 * (0.55 + 0.45 * (i + k / n) / (pts.length - 1)),
        life: 0.02 + 0.98 * (i + k / n) / (pts.length - 1) });
  }
}
function sceneStones(list) {
  G.stones = list.map(([team, x, y, spin]) => {
    const s = stone(team, x, y); s.spin = (spin ?? 0) * 4.2; return s;
  });
}
function titleScene(title = true) {
  // Title screen: clean scoreboard, lanterns already glowing in the house.
  G.state = 'title';
  G.end = 1; G.hammer = 'cyan'; G.thrown = 0;
  G.score = { amber: 0, cyan: 0 }; G.ends = [];
  G.called = 'Draw to the button';
  G.power = 0; G.moving = null; G.suggestedPower = 0; G.sweep = 0;
  G.sanna = SANNA.greet[0]; G.lastResult = '';
  G.history = [];
  sceneStones([
    ['amber', 618, 202, .2], ['cyan', 672, 240, -.3], ['amber', 592, 256, .1],
    ['cyan', 706, 182, .3], ['amber', 640, 372, -.2], ['cyan', 566, 340, .25],
  ]);
  trailRibbon('amber', [[640, 700], [628, 580], [646, 470], [632, 390], [620, 310], [618, 228]]);
}
function demoScene(n) {
  G.t = 2.3; G.bannerT = 0;
  if (n === 1) {
    // Hero: mid-match, your throw, house full of lanterns, trail lit.
    G.state = 'aim'; G.end = 2; G.hammer = 'cyan'; G.thrown = 8;
    G.score = { amber: 3, cyan: 0 }; G.ends = [{ amber: 3, cyan: 0 }];
    G.sanna = 'Sanna: "Amber counting one — for now."';
    G.history = ['End 2 · Sanna: Amber counting 1', 'End 2 · You: Amber counting 2'];
    G.lastResult = 'Amber counting 1 — your throw';
    sceneStones([
      ['amber', 618, 202, .2], ['cyan', 672, 240, -.3], ['amber', 500, 168, .1],
      ['cyan', 706, 182, .3], ['amber', 702, 358, -.2], ['cyan', 478, 330, .25],
      ['amber', 782, 300, -.1], ['cyan', 540, 262, .15],
    ]);
    G.curl = 0.5; G.playerCurl = 0.5;
    applyShotType('draw');
    G.called = 'Draw beside it — count two';
    G.power = 30;
    // Hero is the throw itself at draw weight, short enough to sweep.
    G.state = 'moving'; G.thrownBy = 'amber'; G.sweep = .55;
    const hero = stone('amber', 612, 398); hero.spin = 1.1; hero.curl = .5;
    hero.vx = 6; hero.vy = -92;
    G.stones.push(hero); G.moving = hero;
    trailRibbon('amber', [[640, 700], [631, 590], [625, 500], [619, 440], [613, 416]], 26);
  } else if (n === 2) {
    G.state = 'aim'; G.end = 3; G.hammer = 'amber'; G.thrown = 11;
    G.score = { amber: 3, cyan: 1 };
    G.ends = [{ amber: 3, cyan: 0 }, { amber: 0, cyan: 1 }];
    G.sanna = 'Sanna: "Counting two. Your move."';
    G.history = ['End 3 · Sanna: Cyan counting 2', 'End 3 · You: Amber counting 1'];
    G.lastResult = 'Cyan counting 2 — your throw';
    sceneStones([
      ['cyan', 676, 192, -.2], ['amber', 532, 240, .3], ['cyan', 714, 266, .1],
      ['amber', 556, 372, -.25], ['cyan', 540, 300, .2], ['amber', 734, 192, -.15],
      ['cyan', 748, 352, .25], ['amber', 500, 384, -.3],
    ]);
    G.curl = 1; G.playerCurl = 1;
    applyShotType('freeze');
    G.called = 'Freeze onto their shot stone';
    G.power = G.suggestedPower; G.charging = true; G.trail = [];
  } else if (n === 3) {
    // Takeout on its way in: the amber striker, swept, closing on the
    // cyan stone that is counting shot.
    G.state = 'moving'; G.end = 4; G.hammer = 'amber'; G.thrown = 13;
    G.thrownBy = 'amber'; G.sweep = .30; G.power = 52; G.curl = 0.5;
    G.score = { amber: 3, cyan: 3 };
    G.ends = [{ amber: 3, cyan: 0 }, { amber: 0, cyan: 1 }, { amber: 0, cyan: 2 }];
    G.called = 'Takeout — remove their shot stone';
    G.shotType = 'takeout';
    G.sanna = 'Sanna: "That one is mine. Careful."';
    G.history = ['End 4 · Sanna: Cyan counting 1', 'End 4 · You: Amber counting 2'];
    G.lastResult = 'Cyan counting 1 — takeout on its way';
    sceneStones([
      ['amber', 652, 332, .2], ['cyan', 650, 202, -.25], ['amber', 596, 238, .1],
      ['cyan', 720, 282, .3], ['amber', 706, 372, -.2], ['cyan', 556, 200, .15],
      ['amber', 548, 384, -.3], ['cyan', 742, 382, .25],
    ]);
    G.moving = G.stones[0];
    G.moving.vx = 8; G.moving.vy = -165; G.moving.curl = .5;
    G.rings = [];
    G.bannerT = 0; // contact instant; banner only after settle confirms removal
    trailRibbon('amber', [[640, 700], [633, 560], [635, 455], [645, 385], [651, 350]], 26);
  } else if (n === 4) {
    G.state = 'matchEnd'; G.end = 4; G.hammer = 'amber'; G.thrown = 16;
    G.score = { amber: 5, cyan: 3 };
    G.ends = [{ amber: 3, cyan: 0 }, { amber: 0, cyan: 1 },
              { amber: 0, cyan: 2 }, { amber: 2, cyan: 0 }];
    G.finalResult = { win: 'amber' };
    G.called = 'Draw to the button';
    G.sanna = SANNA.lose[0];
    G.history = ['End 4 · You: Amber counting 2', 'End 4 · Sanna: Amber counting 1',
                 'End 3 · Sanna: Cyan counting 2', 'End 3 · You: Amber counting 1'];
    G.lastResult = 'Amber counting 2 — final stone thrown';
    sceneStones([
      ['amber', 622, 206, .2], ['amber', 668, 242, -.3], ['cyan', 708, 192, .1],
      ['cyan', 582, 266, .25], ['amber', 640, 372, -.2], ['cyan', 740, 300, .3],
      ['cyan', 560, 360, -.15], ['amber', 724, 356, .2], ['cyan', 756, 238, -.25],
    ]);
    G.trail = []; G.rings = [];
  }
}
if (SHOT) demoScene(Number(SHOT));
else titleScene(true);
requestAnimationFrame(frame);
