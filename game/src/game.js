// CALL IT IN THE DARK: tied 3-3, hammer stone, one lantern left.
// Every two stones a lantern dies and your aim preview dies with it —
// call GUARD / DRAW / FREEZE / TAKEOUT from a fading line, sweep to
// paint the light back, and a made call relights a lantern. Full
// 4-end duel vs Skip Sanna (same-physics planner), one lake sheet
// under dying light, broadcast scorebug + house-cam inset, counting stones
// measured to the button, predicted rest on every call, hammer /
// blank / extra ends, hog- and back-line removals, 3 difficulties.
// Win, and all eight lanterns relight.
import { scoreEnd, nextHammer, throwerFor, collide, stepStone,
         speedForDistance, simulateThrow, callSucceeded,
         lanternsLit, isLastLight, darkness, previewReach, litWithRelight, reachWithRelight } from './logic.js';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 800;
const SHEET = { x: 24, y: 74, w: 1232, h: 616 };
const HOUSE = { x: 640, y: 270, r: 170 };
const HACK = { x: 640, y: 648 };
const FAR_HOG = 512, NEAR_HOG = 586, STONE_R = 31, FRICTION = 26, BACK_LINE = 80;
const AMBER = '#ffab2e', AMBER_D = '#8a4306', CYAN = '#37d5f5', CYAN_D = '#0b6e9e';
const INK = '#eaf4ff', MUT = '#9db8d8', PANEL = 'rgba(8,18,44,.93)';
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const STARS = Array.from({ length: 170 }, () => ({ x: rnd() * W, y: rnd() * 300, r: rnd() * 1.6 + .4, p: rnd() * 6.28 }));
const SCRATCH = Array.from({ length: 90 }, () => ({ x: SHEET.x + 14 + rnd() * (SHEET.w - 28), y: SHEET.y + rnd() * SHEET.h, l: 18 + rnd() * 70, a: rnd() * .5 - .25 }));
const PEBBLES = Array.from({ length: 420 }, () => ({ x: SHEET.x + rnd() * SHEET.w, y: SHEET.y + rnd() * SHEET.h, r: .7 + rnd() * 1.5, a: .04 + rnd() * .10 }));
const PINES = [];
for (let i = 0; i < 26; i++) PINES.push({ x: 2 + rnd() * 200, y: 110 + rnd() * 580, s: .7 + rnd() * 1.1 });
for (let i = 0; i < 26; i++) PINES.push({ x: 1078 + rnd() * 200, y: 110 + rnd() * 580, s: .7 + rnd() * 1.1 });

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
  callSnap: null, callMade: null, relit: 0, callsMade: 0, callsTried: 0,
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
function litNow() { return G.state === 'matchEnd' || G.state === 'title' ? 8 : litWithRelight(G.thrown, G.relit); }
function lastLightNow() { return litNow() <= 1 && G.state !== 'title' && G.state !== 'matchEnd'; }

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
  G.ends = []; G.history = []; G.finalResult = null; G.lastResult = ''; G.relit = 0;
  G.callsMade = 0; G.callsTried = 0;
  G.callMade = null;
  G.sanna = pick(SANNA.greet);
  startEnd();
}
function startEnd() {
  clearInput(); G.cpuPlan = null;
  G.stones = []; G.trail = []; G.rings = []; G.thrown = 0; G.moving = null;
  G.endResult = null; G.relit = 0; G.power = 0; G.curl = 0.5; G.shotType = 'draw';
  setBanner(G.end > 4 ? 'EXTRA END ' + (G.end - 4) : 'END ' + G.end + ' OF 4',
    (G.hammer === 'amber' ? 'You hold' : 'Sanna holds') + ' the hammer (last stone)');
  beginTurn();
}
function setBanner(main, sub = '') { G.banner = main; G.bannerSub = sub; G.bannerT = 2.6; }


// Simulate one stone's path (no collisions) with a sweep ramp, for aiming.
function simulatePath(angle, power, curl, sweepTarget = 0) {
  const sim = { x: HACK.x, y: HACK.y, r: STONE_R, curl, spin: 0,
    vx: Math.cos(angle) * (20 + power * 1.7),
    vy: Math.sin(angle) * (20 + power * 1.7) };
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
function powerFor(target, extra, sweepTarget = 0, curl = 0) {
  const dist = Math.hypot(target.x - HACK.x, target.y - HACK.y);
  const fric = FRICTION * (1 - 0.08 * sweepTarget * 0.85);
  // Curl bends the path into an arc: the stone travels farther
  // than the straight-line distance, so suggested power must pay
  // for the arc or every high-curl call stops short of its ring.
  const arc = dist * (1 + 0.11 * Math.abs(curl));
  const speed = speedForDistance(arc + extra, fric);
  return Math.min(100, Math.max(4, (speed - 20) / 1.7));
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
  add('draw', { x: HOUSE.x - 46, y: HOUSE.y + 26 }, 0, 2,
    who + (team === 'cyan' ? 'Draw, left side' : 'Draw in on the left side'));
  add('draw', { x: HOUSE.x + 46, y: HOUSE.y + 26 }, 0, 2,
    who + (team === 'cyan' ? 'Draw, right side' : 'Draw in on the right side'));
  // Draw in behind your own guard, if one is standing on the centre line.
  const ownGuard = G.stones.find((st) => st.team === team &&
    st.y > HOUSE.y + HOUSE.r + STONE_R && st.y < FAR_HOG + 40 &&
    Math.abs(st.x - HOUSE.x) < 80);
  if (ownGuard)
    add('draw', { x: ownGuard.x, y: HOUSE.y + 12 }, 0, 20,
      who + (team === 'cyan' ? 'Draw behind the guard' : 'Draw behind your guard'));
  const guardX = Math.max(440, Math.min(840, ownBest ? ownBest.x : 640));
  // Priors are scaled to the scoring utility (~115/point) so they can
  // actually win: opening centre guard, and protecting a count late.
  const guardBlocked = G.stones.some((st) =>
    Math.hypot(st.x - guardX, st.y - 458) < 46);
  const needPoints = finalEnd && behind;
  add('guard', { x: guardX, y: 458 }, 0,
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
      st.y > HOUSE.y + HOUSE.r + STONE_R && Math.abs(st.x - oppBest.x) < 52);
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
      st.y > HOUSE.y + HOUSE.r + STONE_R && st.y < FAR_HOG + 40 && Math.abs(st.x - HOUSE.x) < 70);
    if (og) add('takeout', { x: og.x + (og.x <= HOUSE.x ? -25 : 25), y: og.y },
      260 + Math.max(0, og.y - HOUSE.y) * 1.6, 8,
      who + (team === 'cyan' ? 'Peel your guard away' : 'Peel their guard off the centre line'));
  }
  let best = null;
  for (const c of cands) {
    const power = powerFor(c.target, c.extra, sweepTarget, curl);
    const angle = aimAngleFor(c.target, curl, power, sweepTarget);
    const out = simulateThrow(G.stones,
      { team, x: HACK.x, y: HACK.y, angle, power, curl },
      { friction: FRICTION, sweepTarget, farHog: FAR_HOG, r: STONE_R,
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
    ? { x: Math.max(440, Math.min(840, own ? own.x : 640)), y: HOUSE.y + 210 }
    : type === 'takeout' ? (opp || HOUSE)
    : type === 'freeze' && opp ? freezeTarget(opp)
    : HOUSE);
  const extra = type === 'takeout' ? 240 + Math.max(0, target.y - HOUSE.y) * 1.6 : 0;
  G.suggestedPower = plan ? Math.round(plan.power) : Math.round(powerFor(target, extra, 0, G.curl));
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
  if (G.bannerT > 0) { /* keep takeout / call-made verdict */ }
  else if (G.thrown === 14 && litNow() <= 1)
    setBanner('LAST LIGHT', 'One lantern left — the last stones go in near-dark');
  else if (G.thrown > 0 && G.thrown % 2 === 0 && G.thrown < 14)
    setBanner('A LANTERN DIES', litNow() + ' of 8 still burning');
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
  const speed = 20 + power * 1.7;
  s.vx = Math.cos(angle) * speed; s.vy = Math.sin(angle) * speed;
  s.curl = curl;
  for (const o of G.stones) o.curl = 0; // resting stones carry no rotation
  G.stones.push(s); G.moving = s; G.thrownBy = team;
  G.preThrow = G.stones.filter((o) => o !== s)
    .map((o) => ({ id: o.id, team: o.team, x: o.x, y: o.y }));
  G.state = 'moving'; G.sweep = 0; G.trail = [];
  G.callSnap = team === 'amber'
    ? { type: G.shotType, target: G.calledTarget ? { ...G.calledTarget } : null }
    : null;
  G.callMade = null;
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
    note = 'TAKEOUT! ' + who + ' removed ' + removedOpp + ' stone' + (removedOpp > 1 ? 's' : '');
    setBanner('TAKEOUT!', (who === 'You' ? 'You knock ' : who + ' knocks ')  + (G.thrownBy === 'amber' ? 'cyan' : 'amber') + ' out of play');
    beep(880, .16, 'triangle', .06);
  } else if (!note) {
    note = sc.scorer
      ? (sc.scorer === 'amber' ? 'Amber counting ' + sc.points : 'Cyan counting ' + sc.points)
      : 'House is empty — nobody counting';
  }
  if (G.thrownBy === 'amber' && G.callSnap) {
    const made = callSucceeded(G.callSnap.type, G.callSnap.target,
      s && G.stones.includes(s) ? s : null, removedOpp);
    G.callMade = made; G.callsTried++; if (made) G.callsMade++;
    if (made && lanternsLit(G.thrown) < 8 && G.relit < 2) {
      G.relit++;
      note = 'CALL MADE ✓ — A LANTERN RELIGHTS · ' + note;
      setBanner('A LANTERN RELIGHTS', removedOpp > 0 ? 'Counting two — hammer still to come' : 'You called it in the dark — light earned back');
    } else note = (made ? 'CALL MADE ✓ · ' : 'Call missed · ') + note;
    if (made && removedOpp === 0 && isLastLight(G.thrown))
      setBanner('CALL MADE IN THE DARK', 'One lantern left — the house decides it');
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
function text(str, x, y, size, color = INK, align = 'left', weight = 'bold', font = 'Arial') {
  ctx.font = weight + ' ' + size + 'px ' + font + ',serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, size, color, lh = 19) {
  ctx.font = 'bold ' + size + 'px Arial,sans-serif'; ctx.textAlign = 'left';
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
  // Pale luminous lake ice: dark granite and the house rings pop at
  // thumbnail size; aurora + lantern light reflect in the surface.
  ctx.save();
  ctx.shadowColor = 'rgba(70,180,255,.5)'; ctx.shadowBlur = 36;
  const g = ctx.createLinearGradient(SHEET.x, SHEET.y, SHEET.x + 300, SHEET.y + SHEET.h);
  g.addColorStop(0, '#5d8cb2'); g.addColorStop(.38, '#40709a');
  g.addColorStop(.72, '#2d5a84'); g.addColorStop(1, '#1d4670');
  ctx.fillStyle = g; rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.fill();
  ctx.restore();
  ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.clip();
  // Deep-water edges so the sheet reads as a frozen lake, not a rink card.
  for (const [x0, x1] of [[SHEET.x, SHEET.x + 190], [SHEET.x + SHEET.w, SHEET.x + SHEET.w - 190]]) {
    const eg = ctx.createLinearGradient(x0, 0, x1, 0);
    eg.addColorStop(0, 'rgba(16,58,104,.55)'); eg.addColorStop(1, 'rgba(24,74,128,0)');
    ctx.fillStyle = eg; ctx.fillRect(Math.min(x0, x1), SHEET.y, 190, SHEET.h);
  }
  const bg = ctx.createLinearGradient(0, SHEET.y + SHEET.h - 170, 0, SHEET.y + SHEET.h);
  bg.addColorStop(0, 'rgba(24,74,128,0)'); bg.addColorStop(1, 'rgba(13,52,104,.42)');
  ctx.fillStyle = bg; ctx.fillRect(SHEET.x, SHEET.y + SHEET.h - 170, SHEET.w, 170);
  // Aurora curtains reflected across the top ice, behind the house.
  for (const [hue, y0, alpha] of [[152, -6, .11], [186, 26, .08], [272, 54, .04]]) {
    const ag = ctx.createLinearGradient(0, SHEET.y + y0, 0, SHEET.y + y0 + 130);
    ag.addColorStop(0, 'hsla(' + hue + ',92%,58%,' + alpha + ')');
    ag.addColorStop(1, 'hsla(' + hue + ',92%,58%,0)');
    ctx.fillStyle = ag; ctx.beginPath();
    ctx.moveTo(SHEET.x, SHEET.y + y0);
    for (let x = SHEET.x; x <= SHEET.x + SHEET.w; x += 36)
      ctx.lineTo(x, SHEET.y + y0 + 40 + Math.sin(x / 92 + hue + G.t * .35) * 16);
    ctx.lineTo(SHEET.x + SHEET.w, SHEET.y + y0); ctx.closePath(); ctx.fill();
  }
  // Aurora light streaking down both sides of the lane.
  for (let i = 0; i < 4; i++) {
    const x0 = SHEET.x + 70 + i * 196 + Math.sin(G.t * .4 + i * 1.7) * 8;
    if (x0 > 360 && x0 < 830) continue; // keep the playing lane clean
    const rg = ctx.createLinearGradient(x0, SHEET.y, x0 + 60, SHEET.y + SHEET.h);
    const hue = i % 2 ? 168 : 196;
    rg.addColorStop(0, 'hsla(' + hue + ',92%,60%,.07)');
    rg.addColorStop(.55, 'hsla(' + hue + ',92%,60%,.08)');
    rg.addColorStop(1, 'hsla(' + hue + ',92%,60%,0)');
    ctx.fillStyle = rg; ctx.beginPath();
    ctx.moveTo(x0, SHEET.y);
    for (let y = SHEET.y; y <= SHEET.y + SHEET.h; y += 46)
      ctx.lineTo(x0 + Math.sin(y / 88 + i * 2 + G.t * .5) * 14, y);
    for (let y = SHEET.y + SHEET.h; y >= SHEET.y; y -= 46)
      ctx.lineTo(x0 + 60 + Math.sin(y / 88 + i * 2 + G.t * .5) * 14, y);
    ctx.closePath(); ctx.fill();
  }
  // Broad aurora reflections washing the side ice (theme at thumbnail).
  for (const [hue, y0, al] of [[152, 150, .05], [196, 300, .04], [272, 430, .025]]) {
    const rg3 = ctx.createLinearGradient(0, y0, W, y0 + 190);
    rg3.addColorStop(0, 'hsla(' + hue + ',92%,55%,0)');
    rg3.addColorStop(.5, 'hsla(' + hue + ',92%,55%,' + al + ')');
    rg3.addColorStop(1, 'hsla(' + hue + ',92%,55%,0)');
    ctx.fillStyle = rg3; ctx.beginPath();
    ctx.moveTo(SHEET.x, y0 + 70);
    for (let x = SHEET.x; x <= SHEET.x + SHEET.w; x += 48)
      ctx.lineTo(x, y0 + 70 + Math.sin(x / 170 + hue + G.t * .3) * 26);
    for (let x = SHEET.x + SHEET.w; x >= SHEET.x; x -= 48)
      ctx.lineTo(x, y0 + 150 + Math.sin(x / 190 + hue + G.t * .3) * 26);
    ctx.closePath(); ctx.fill();
  }
  // The playing lane: one bright column of prepared ice down the
  // middle of the dark lake, so the eye lands on house + stones
  // first and the shores (lanterns, pines) frame it.
  // Feathered lane edges via one horizontal alpha profile, so the
  // prepared ice melts into the lake instead of a ruled column.
  const laneG = ctx.createLinearGradient(130, 0, 1150, 0);
  laneG.addColorStop(0, 'rgba(235,250,255,0)');
  laneG.addColorStop(.24, 'rgba(235,250,255,.23)');
  laneG.addColorStop(.5, 'rgba(228,247,255,.33)');
  laneG.addColorStop(.76, 'rgba(235,250,255,.23)');
  laneG.addColorStop(1, 'rgba(235,250,255,0)');
  ctx.fillStyle = laneG; ctx.fillRect(130, SHEET.y, 1020, SHEET.h);
  for (const [ex, dir] of [[240, 1], [1040, -1]]) {
    const eg2 = ctx.createLinearGradient(ex, 0, ex + dir * 200, 0);
    eg2.addColorStop(0, 'rgba(38,74,116,.10)'); eg2.addColorStop(1, 'rgba(38,74,116,0)');
    ctx.fillStyle = eg2; ctx.fillRect(Math.min(ex, ex + dir * 200), SHEET.y, 200, SHEET.h);
  }
  const lane = ctx.createLinearGradient(252, 0, 1028, 0);
  lane.addColorStop(0, 'rgba(255,255,255,0)');
  lane.addColorStop(.16, 'rgba(255,255,255,.09)');
  lane.addColorStop(.5, 'rgba(255,255,255,.03)');
  lane.addColorStop(.84, 'rgba(255,255,255,.10)');
  lane.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = lane; ctx.fillRect(252, SHEET.y, 776, SHEET.h);
  // Scratches, cracks, pebble sparkle.
  ctx.strokeStyle = 'rgba(170,215,250,.07)'; ctx.lineWidth = 1;
  for (const s of SCRATCH) {
    ctx.beginPath(); ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x + Math.sin(s.a) * s.l, s.y + Math.cos(s.a) * s.l); ctx.stroke();
  }
  for (const pb of PEBBLES) {
    ctx.fillStyle = pb.r > 1.6 ? 'rgba(255,255,255,' + (pb.a + .25) + ')'
      : 'rgba(74,130,175,' + pb.a + ')';
    ctx.beginPath(); ctx.arc(pb.x, pb.y, pb.r, 0, 6.29); ctx.fill();
  }
  // Snowy shores with pine silhouettes fill the side ice (theme, not clutter).
  for (const side of [0, 1]) {
    const bx = side ? SHEET.x + SHEET.w : SHEET.x;
    ctx.fillStyle = 'rgba(200,230,250,.15)';
    ctx.beginPath(); ctx.ellipse(bx, 560, 150, 190, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(200,230,250,.07)';
    ctx.beginPath(); ctx.ellipse(bx, 300, 120, 150, 0, 0, 6.29); ctx.fill();
    for (let i = 0; i < 6; i++) {
      const px2 = side ? 1252 - (i % 2) * 34 : 28 + (i % 2) * 34;
      const py2 = 430 + Math.floor(i / 2) * 62 + (i % 2) * 18;
      pine(px2, py2, .62 + (i % 3) * .16, 'rgba(4,18,36,.55)');
    }
    // Mid-shore pine clusters so the freed side ice reads as lake
    // shore, not empty rink; kept faint and clear of the lane.
    for (const [ox, oy, os] of [[168, 238, .8], [212, 286, .62], [150, 560, .72],
                                [196, 612, .58], [178, 420, .5]]) {
      const px3 = side ? W - ox : ox;
      pine(px3, oy, os, 'rgba(6,26,44,.44)');
    }
    ctx.fillStyle = 'rgba(225,242,252,.06)';
    for (const sy2 of [226, 376, 526, 662]) {
      ctx.beginPath();
      ctx.ellipse(side ? 1188 : 92, sy2, 74, 13, 0, 0, 6.29); ctx.fill();
    }
  }
  for (let i = 0; i < 20; i++) {
    const bx3 = (i % 2 ? 1010 : 90) + ((i * 67) % 180), by3 = 120 + ((i * 113) % 520);
    ctx.strokeStyle = 'rgba(210,240,255,.10)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(bx3, by3, 2 + (i % 4) * 1.4, 0, 6.29); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    ctx.beginPath(); ctx.arc(bx3 - 2, by3 - 2, 1.3, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = 'rgba(235,248,255,.10)';
  for (const [dx3, dy3, dw3] of [[210, 640, 150], [1070, 640, 150], [200, 150, 120], [1080, 150, 120]]) {
    ctx.beginPath(); ctx.ellipse(dx3, dy3, dw3, 20, 0, 0, 6.29); ctx.fill();
  }
  // Faint delivery chevrons up the centre lane, pointing at the house.
  ctx.strokeStyle = 'rgba(170,220,255,.10)'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  for (let cy = 640; cy > 470; cy -= 42) {
    ctx.beginPath();
    ctx.moveTo(612, cy); ctx.lineTo(640, cy - 16); ctx.lineTo(668, cy);
    ctx.stroke();
  }
  // Foreground skate arcs + aurora sheen on the near ice, so the
  // hack end of the sheet is not a dead dark third in screenshots.
  ctx.lineCap = 'round';
  for (const [ax, ay, ar, a0, a1, al] of [
    [470, 700, 190, -2.5, -1.1, .16], [810, 712, 210, -2.0, -.6, .14],
    [640, 760, 300, -2.4, -.75, .12], [380, 640, 120, -2.2, -1.0, .12],
    [905, 648, 130, -2.1, -.9, .12]]) {
    ctx.strokeStyle = 'rgba(190,228,255,' + al + ')'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ax, ay, ar, a0, a1); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,240,205,' + (al * .55) + ')'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(ax, ay, ar - 9, a0 + .15, a1 - .15); ctx.stroke();
  }
  // Lantern light smeared on the near ice: the hack end reflects
  // the shore lights instead of sitting as a dead dark third.
  for (const [lx2, warm2] of [[250, 1], [1030, 1], [420, 0], [860, 0]]) {
    const lrg = ctx.createLinearGradient(lx2, 470, lx2, 688);
    lrg.addColorStop(0, warm2 ? 'rgba(255,186,84,.10)' : 'rgba(120,220,255,.07)');
    lrg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lrg; ctx.beginPath();
    ctx.ellipse(lx2, 590, 34, 105, 0, 0, 6.29); ctx.fill();
  }
  const laneSheen = ctx.createLinearGradient(0, 470, 0, 688);
  laneSheen.addColorStop(0, 'rgba(200,232,252,0)');
  laneSheen.addColorStop(1, 'rgba(200,232,252,.10)');
  ctx.fillStyle = laneSheen; ctx.fillRect(430, 470, 420, 218);
  // Shore shade outside the lane so the sheet reads as one lane on a lake.
  for (const [sx, sw] of [[SHEET.x, 252], [1028, 228]]) {
    const shg = ctx.createLinearGradient(sx, 0, sx + sw, 0);
    const inward = sx < 640;
    shg.addColorStop(inward ? 0 : 1, 'rgba(4,16,44,.80)');
    shg.addColorStop(inward ? .82 : .18, 'rgba(6,22,54,.52)');
    shg.addColorStop(inward ? 1 : 0, 'rgba(10,38,78,.18)');
    ctx.fillStyle = shg; ctx.fillRect(sx, SHEET.y, sw, SHEET.h);
  }
  // Lane edges feather into the dark shore (no hard rink-card border):
  // a soft snow bank line instead of a ruled edge.
  for (const [ex, dir] of [[240, 1], [1040, -1]]) {
    const fg = ctx.createLinearGradient(ex - dir * 46, 0, ex + dir * 60, 0);
    fg.addColorStop(0, 'rgba(6,24,56,0)');
    fg.addColorStop(.45, 'rgba(210,238,252,.045)');
    fg.addColorStop(1, 'rgba(210,238,252,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(Math.min(ex - dir * 46, ex + dir * 60), SHEET.y, 106, SHEET.h);
  }
  // Prepared sheet: one defined lane of pale worked ice between snow
  // banks, so the playing surface reads at thumbnail size and the
  // hog lines land on ice instead of floating over dark shore.
  {
    const pg = ctx.createLinearGradient(0, SHEET.y, 0, SHEET.y + SHEET.h);
    pg.addColorStop(0, 'rgba(205,235,252,.30)');
    pg.addColorStop(.5, 'rgba(185,224,248,.22)');
    pg.addColorStop(1, 'rgba(165,210,244,.15)');
    ctx.fillStyle = pg; ctx.fillRect(240, SHEET.y, 800, SHEET.h);
    // Long polished streaks down the lane: worked ice with a grain,
    // not a flat grey-blue card. Deterministic pseudo-random rows.
    ctx.save(); ctx.beginPath(); ctx.rect(240, SHEET.y, 800, SHEET.h); ctx.clip();
    for (let i = 0; i < 46; i++) {
      const sx = 258 + ((i * 173) % 764), sy = SHEET.y + ((i * 211) % 520);
      const sl = 90 + ((i * 67) % 190), lean = ((i * 29) % 17) - 8;
      ctx.strokeStyle = i % 3 ? 'rgba(240,250,255,.055)' : 'rgba(70,130,180,.07)';
      ctx.lineWidth = 2 + (i % 4);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + lean, sy + sl); ctx.stroke();
    }
    // Two broad diagonal sheen bands, like lantern light raking ice.
    for (const [bx, al] of [[330, .05], [820, .04]]) {
      const sh = ctx.createLinearGradient(bx, SHEET.y, bx + 260, SHEET.y + SHEET.h);
      sh.addColorStop(0, 'rgba(255,240,210,0)');
      sh.addColorStop(.5, 'rgba(255,240,210,' + al + ')');
      sh.addColorStop(1, 'rgba(255,240,210,0)');
      ctx.fillStyle = sh; ctx.fillRect(240, SHEET.y, 800, SHEET.h);
    }
    ctx.restore();
    // Snow banks along both lane edges: one continuous soft band
    // with a wavy inner lip (scalloped ellipses read as bubble wrap).
    for (const ex of [240, 1040]) {
      const dir = ex < 640 ? -1 : 1;
      const bg2 = ctx.createLinearGradient(ex, 0, ex + dir * 44, 0);
      bg2.addColorStop(0, 'rgba(232,246,253,.42)');
      bg2.addColorStop(.45, 'rgba(214,236,250,.20)');
      bg2.addColorStop(1, 'rgba(214,236,250,0)');
      ctx.fillStyle = bg2; ctx.beginPath();
      ctx.moveTo(ex, SHEET.y);
      for (let y = SHEET.y; y <= SHEET.y + SHEET.h; y += 22)
        ctx.lineTo(ex + dir * (16 + Math.sin(y * .045 + ex) * 5), y);
      ctx.lineTo(ex + dir * 44, SHEET.y + SHEET.h);
      ctx.lineTo(ex + dir * 44, SHEET.y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(242,250,255,.26)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ex, SHEET.y + 10);
      ctx.lineTo(ex, SHEET.y + SHEET.h - 10); ctx.stroke();
      ctx.strokeStyle = 'rgba(30,80,130,.35)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(ex - dir * 3, SHEET.y + 10);
      ctx.lineTo(ex - dir * 3, SHEET.y + SHEET.h - 10); ctx.stroke();
    }
  }
  // Lines: centre dashed, tee, hog lines bold with labels clear of panels.
  ctx.strokeStyle = 'rgba(215,240,255,.30)'; ctx.lineWidth = 2.5; ctx.setLineDash([14, 11]);
  ctx.beginPath(); ctx.moveTo(640, SHEET.y + 8); ctx.lineTo(640, SHEET.y + SHEET.h - 8); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(HOUSE.x - HOUSE.r - 26, HOUSE.y); ctx.lineTo(HOUSE.x + HOUSE.r + 26, HOUSE.y); ctx.stroke();
  for (const y of [FAR_HOG, NEAR_HOG]) {
    ctx.fillStyle = 'rgba(201,58,48,.20)';
    ctx.fillRect(240, y - 1.5, 800, 3);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(240, y - 2.5, 800, 5);
    ctx.fillStyle = 'rgba(201,58,48,.85)'; ctx.fillRect(240, y - 1.5, 800, 3);
  }
  ctx.strokeStyle = 'rgba(235,248,255,.07)'; ctx.lineWidth = 2;
  for (const lx3 of [240, 1040]) { ctx.beginPath(); ctx.moveTo(lx3, SHEET.y + 16); ctx.lineTo(lx3, SHEET.y + SHEET.h - 16); ctx.stroke(); }
  ctx.fillStyle = 'rgba(22,99,168,.25)'; ctx.fillRect(240, BACK_LINE, 800, 3);
  ctx.fillStyle = '#1663a8'; ctx.fillRect(240, BACK_LINE - 1, 800, 5);
  // House rings: shaded, separated, glowing button.
  ctx.fillStyle = 'rgba(20,70,120,.30)';
  ctx.beginPath(); ctx.ellipse(HOUSE.x + 6, HOUSE.y + 12, HOUSE.r + 4, HOUSE.r * .96, 0, 0, 6.29); ctx.fill();
  const rings = [[HOUSE.r, '#063a7d', '#146fc6'], [HOUSE.r * .67, '#dcebf2', '#ffffff'],
                 [HOUSE.r * .36, '#a81e0e', '#e8401f'], [HOUSE.r * .18, '#eef5f8', '#ffffff']];
  for (const [r, c0, c1] of rings) {
    const rg = ctx.createRadialGradient(HOUSE.x - r * .35, HOUSE.y - r * .4, r * .1, HOUSE.x, HOUSE.y, r);
    rg.addColorStop(0, c1); rg.addColorStop(1, c0);
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, r, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, r, 0, 6.29); ctx.stroke();
  }
  // Pebbled ice texture over the painted rings, so the house is
  // ice with paint under it, not a flat target poster.
  ctx.save(); ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, HOUSE.r, 0, 6.29); ctx.clip();
  for (let i = 0; i < 150; i++) {
    const a = i * 2.39996, d = HOUSE.r * Math.sqrt(((i * 53) % 97) / 97);
    ctx.fillStyle = i % 3 ? 'rgba(255,255,255,.10)' : 'rgba(10,40,80,.10)';
    ctx.beginPath();
    ctx.arc(HOUSE.x + Math.cos(a) * d, HOUSE.y + Math.sin(a) * d, 1 + (i % 3) * .8, 0, 6.29);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(205,232,250,.04)'; ctx.fillRect(HOUSE.x - HOUSE.r, HOUSE.y - HOUSE.r, HOUSE.r * 2, HOUSE.r * 2);
  ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 5.5;
  ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, HOUSE.r * .88, -2.4, -1.2); ctx.stroke();
  ctx.restore();
  // Tee line + centre line painted through the rings, as on a real
  // sheet: they anchor the button and the draw line at a glance.
  ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(HOUSE.x - HOUSE.r, HOUSE.y); ctx.lineTo(HOUSE.x + HOUSE.r, HOUSE.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.30)'; ctx.setLineDash([13, 10]);
  ctx.beginPath(); ctx.moveTo(HOUSE.x, HOUSE.y - HOUSE.r); ctx.lineTo(HOUSE.x, HOUSE.y + HOUSE.r); ctx.stroke();
  ctx.setLineDash([]);
  ctx.save(); ctx.shadowColor = '#fff'; ctx.shadowBlur = 16;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 7.5, 0, 6.29); ctx.fill(); ctx.restore();
  ctx.strokeStyle = '#8a5a30'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 7.5, 0, 6.29); ctx.stroke();
  // Hack: twin foot pads (hidden at match end, where the rematch
  // panel would leave them reading as stray buttons).
  if (G.state !== 'matchEnd' && G.state !== 'title') {
  ctx.fillStyle = 'rgba(20,70,120,.35)';
  ctx.beginPath(); ctx.ellipse(HACK.x, HACK.y + 22, 52, 10, 0, 0, 6.29); ctx.fill();
  for (const dx of [-26, 26]) {
    ctx.fillStyle = 'rgba(38,66,98,.85)'; rr(HACK.x + dx - 17, HACK.y + 14, 34, 10, 4); ctx.fill();
    ctx.fillStyle = 'rgba(140,185,225,.8)'; rr(HACK.x + dx - 17, HACK.y + 14, 34, 3.5, 2); ctx.fill();
  } }

  ctx.restore();
  // Soft vignette so the house sits in a pool of light.
  ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.clip();
  const vg = ctx.createRadialGradient(640, 330, 320, 640, 400, 860);
  vg.addColorStop(0, 'rgba(6,20,48,0)'); vg.addColorStop(1, 'rgba(6,20,48,.34)');
  ctx.fillStyle = vg; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
  ctx.restore();
  if (G.state === 'matchEnd' || G.state === 'title') {
    ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.clip();
    for (const lx of [150, 1130]) for (const ly of [150, 300, 450, 590]) {
      const wg = ctx.createRadialGradient(lx, ly, 6, lx, ly, 300);
      wg.addColorStop(0, 'rgba(255,190,95,.13)');
      wg.addColorStop(1, 'rgba(255,190,95,0)');
      ctx.fillStyle = wg; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
    }
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(215,242,255,.9)'; ctx.lineWidth = 2.5;
  rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.stroke();
}

function drawShoreCabins() {
  // Distant shore: layered pine silhouette + one small lit cabin per
  // side, kept low-contrast so the house stays the subject.
  for (const [cx, flip] of [[138, 1], [1142, -1]]) {
    ctx.save(); ctx.translate(cx, 322); ctx.scale(flip * .68, .68); ctx.globalAlpha = .34;
    // Snow bank the shore sits on.
    const bank = ctx.createRadialGradient(0, 30, 10, 0, 30, 150);
    bank.addColorStop(0, 'rgba(225,242,252,.34)');
    bank.addColorStop(1, 'rgba(225,242,252,0)');
    ctx.fillStyle = bank;
    ctx.beginPath(); ctx.ellipse(0, 34, 148, 42, 0, 0, 6.29); ctx.fill();
    // Back pine row (pale, atmospheric).
    for (let i = 0; i < 6; i++) {
      const px = -118 + i * 29 + (i % 3) * 5, ph = 52 + (i % 4) * 13;
      ctx.fillStyle = 'rgba(38,74,104,.36)';
      ctx.beginPath(); ctx.moveTo(px, 34 - ph); ctx.lineTo(px - 15, 34); ctx.lineTo(px + 15, 34);
      ctx.closePath(); ctx.fill();
    }
    // Small cabin, mostly silhouette, two warm windows.
    ctx.fillStyle = 'rgba(16,34,58,.78)'; rr(-40, -8, 80, 42, 3); ctx.fill();
    ctx.fillStyle = 'rgba(10,24,44,.96)';
    ctx.beginPath(); ctx.moveTo(-50, -6); ctx.lineTo(0, -38); ctx.lineTo(50, -6); ctx.closePath(); ctx.fill();
    // Front pines framing the cabin.
    for (const [px, ph] of [[-86, 92], [-64, 68], [66, 78], [90, 104]]) {
      ctx.fillStyle = 'rgba(12,34,56,.76)';
      for (let t = 0; t < 3; t++) {
        const wdt = 24 - t * 6, top = 36 - ph + t * ph * .3;
        ctx.beginPath(); ctx.moveTo(px, top);
        ctx.lineTo(px - wdt, top + ph * .42); ctx.lineTo(px + wdt, top + ph * .42);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(240,250,255,.5)';
      ctx.beginPath(); ctx.moveTo(px, 36 - ph); ctx.lineTo(px - 7, 36 - ph + 16);
      ctx.lineTo(px + 7, 36 - ph + 16); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  // Frozen reeds along both shores.
  ctx.strokeStyle = 'rgba(16,44,70,.26)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  for (let i = 0; i < 20; i++) {
    const side = i % 2, rx = side ? 1218 - (i * 37) % 60 : 62 + (i * 37) % 60;
    const ry = 120 + (i * 53) % 540, rh = 16 + (i % 4) * 5;
    ctx.beginPath(); ctx.moveTo(rx, ry);
    ctx.quadraticCurveTo(rx + (side ? -4 : 4), ry - rh * .6, rx + (side ? -8 : 8), ry - rh); ctx.stroke();
    ctx.fillStyle = 'rgba(90,60,30,.8)';
    ctx.beginPath(); ctx.ellipse(rx + (side ? -8 : 8), ry - rh, 2.4, 5, side ? -.4 : .4, 0, 6.29); ctx.fill();
  }
}
function drawLanternPosts() {
  // Eight lantern posts ring the sheet - the LAST LIGHT mechanism
  // made visible. One dies every two stones (lanternsLit); dead
  // posts stay as dark silhouettes, lit ones pool light on the ice.
  // At match end the lake relights: all eight burn again.
  const litCount = G.state === 'matchEnd' || G.state === 'title'
    ? 8 : litNow();
  const posts = [[170, 150, 1, 1], [170, 268, 0, 1], [170, 386, 1, 1], [170, 504, 0, 1],
                 [1110, 150, 0, -1], [1110, 268, 1, -1], [1110, 386, 0, -1], [1110, 504, 1, -1]];
  // Lanterns die from the hack end toward the house, alternating
  // shores, so the last light always burns beside the house.
  const deathOrder = [3, 7, 2, 6, 1, 5, 0, 4];
  const litSet = new Set(deathOrder.slice(8 - litCount));
  posts.forEach(([lx, ly, warm0, dir], idx) => { const warm = 1;
    const lit = litSet.has(idx);
    if (lit) {
      const lg = ctx.createRadialGradient(lx + dir * 20, ly - 22, 2, lx + dir * 20, ly - 22, 120);
      lg.addColorStop(0, warm ? 'rgba(255,186,84,.56)' : 'rgba(105,224,255,.15)');
      lg.addColorStop(.45, warm ? 'rgba(255,170,70,.13)' : 'rgba(105,224,255,.06)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(lx + dir * 20, ly - 22, 120, 0, 6.29); ctx.fill();
      const refl = ctx.createLinearGradient(lx, ly, lx + dir * 150, ly + 60);
      refl.addColorStop(0, warm ? 'rgba(255,186,84,.09)' : 'rgba(105,224,255,.16)');
      refl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = refl; ctx.beginPath();
      ctx.ellipse(lx + dir * 62, ly + 26, 58, 10, dir * .18, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(255,186,84,.05)'; ctx.beginPath();
      ctx.ellipse(lx + dir * 108, ly + 42, 52, 13, dir * .30, 0, 6.29); ctx.fill();
    }
    ctx.strokeStyle = lit ? 'rgba(10,26,48,.94)' : 'rgba(52,76,104,.92)'; ctx.lineCap = 'round';
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(lx, ly + 26); ctx.lineTo(lx, ly - 52); ctx.stroke();
    ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(lx, ly - 52);
    ctx.quadraticCurveTo(lx + dir * 14, ly - 58, lx + dir * 20, ly - 48); ctx.stroke();
    ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(lx + dir * 20, ly - 48); ctx.lineTo(lx + dir * 20, ly - 51); ctx.stroke();
    const cx2 = lx + dir * 20, cy2 = ly - 22;
    const lw2 = lit ? 22 : 19, lh2 = lit ? 24 : 27;
    const bodyG = ctx.createRadialGradient(cx2 - 6, cy2 - 8, 2, cx2, cy2, lh2 + 6);
    if (lit) { bodyG.addColorStop(0, '#fff8e2'); bodyG.addColorStop(.55, '#ffd98a'); bodyG.addColorStop(1, '#e88f2a'); }
    else { bodyG.addColorStop(0, '#546e88'); bodyG.addColorStop(.55, '#314a64'); bodyG.addColorStop(1, '#182c44'); }
    // Paper-lantern silhouette: flattened top/bottom under the caps,
    // bulging sides. A plain ellipse reads as an egg at thumbnail size.
    const lanternPath = () => {
      ctx.beginPath();
      ctx.moveTo(cx2 - lw2 * .60, cy2 - lh2 * .84);
      ctx.quadraticCurveTo(cx2, cy2 - lh2 * 1.02, cx2 + lw2 * .60, cy2 - lh2 * .84);
      ctx.bezierCurveTo(cx2 + lw2 * 1.06, cy2 - lh2 * .42, cx2 + lw2 * 1.06, cy2 + lh2 * .42, cx2 + lw2 * .60, cy2 + lh2 * .84);
      ctx.quadraticCurveTo(cx2, cy2 + lh2 * 1.02, cx2 - lw2 * .60, cy2 + lh2 * .84);
      ctx.bezierCurveTo(cx2 - lw2 * 1.06, cy2 + lh2 * .42, cx2 - lw2 * 1.06, cy2 - lh2 * .42, cx2 - lw2 * .60, cy2 - lh2 * .84);
      ctx.closePath();
    };
    ctx.fillStyle = bodyG;
    lanternPath(); ctx.fill();
    if (lit) { // teardrop flame, not a dot
      ctx.fillStyle = '#fffdf4';
      ctx.beginPath(); ctx.moveTo(cx2, cy2 - 7);
      ctx.quadraticCurveTo(cx2 + 4, cy2 + 1, cx2, cy2 + 6);
      ctx.quadraticCurveTo(cx2 - 4, cy2 + 1, cx2, cy2 - 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,160,60,.55)';
      ctx.beginPath(); ctx.ellipse(cx2, cy2 + 4, 4.2, 5.6, 0, 0, 6.29); ctx.fill();
    }
    // Vertical paper ribs only: horizontal rings read as a
    // beehive / wire egg at thumbnail size, verticals as a lantern.
    ctx.save(); lanternPath(); ctx.clip();
    ctx.strokeStyle = lit ? 'rgba(160,84,18,.22)' : 'rgba(190,215,240,.13)'; ctx.lineWidth = 1.2;
    for (const fx of [-.62, -.32, 0, .32, .62]) {
      ctx.beginPath();
      ctx.ellipse(cx2 + fx * lw2, cy2, lw2 * .30, lh2 * .96, 0, 0, 6.29); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = lit ? 'rgba(14,30,54,.9)' : 'rgba(165,200,235,.42)'; ctx.lineWidth = 2.2;
    lanternPath(); ctx.stroke();
    // Tassel under the lantern.
    ctx.strokeStyle = lit ? 'rgba(120,52,20,.85)' : 'rgba(150,185,225,.45)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx2, cy2 + lh2 + 3); ctx.lineTo(cx2, cy2 + lh2 + 9); ctx.stroke();
    ctx.fillStyle = lit ? '#8a4306' : 'rgba(150,185,225,.45)';
    ctx.beginPath(); ctx.arc(cx2, cy2 + lh2 + 11, 2.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#12263f'; rr(cx2 - lw2 * .58, cy2 - lh2 - 6, lw2 * 1.16, 8, 2); ctx.fill();
    rr(cx2 - lw2 * .58, cy2 + lh2 - 2, lw2 * 1.16, 8, 2); ctx.fill();
    if (!lit) { ctx.fillStyle = 'rgba(235,248,255,.17)';
      ctx.beginPath(); ctx.ellipse(cx2, cy2 - lh2 - 5, lw2 * .55, 3.5, 0, 0, 6.29); ctx.fill(); }
    ctx.fillStyle = 'rgba(10,26,48,.5)';
    ctx.beginPath(); ctx.ellipse(lx, ly + 28, 14, 4, 0, 0, 6.29); ctx.fill();
    // The lantern a made call just relit flares, so the payoff is
    // visible on the sheet, not only in the banner text.
    if (lit && G.relit > 0 && G.banner === 'A LANTERN RELIGHTS' &&
        idx === deathOrder[8 - litCount]) {
      const fx = lx + dir * 20, fy = ly - 22;
      const fg = ctx.createRadialGradient(fx, fy, 2, fx, fy, 82);
      fg.addColorStop(0, 'rgba(255,232,175,.62)');
      fg.addColorStop(.35, 'rgba(255,196,96,.28)');
      fg.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(fx, fy, 82, 0, 6.29); ctx.fill();
      ctx.strokeStyle = 'rgba(255,220,150,.52)'; ctx.lineCap = 'round';
      for (let ri = 0; ri < 8; ri++) {
        const ra = ri * Math.PI / 4 + .39, r0 = 30, r1 = ri % 2 ? 40 : 49;
        ctx.lineWidth = ri % 2 ? 2 : 2.8;
        ctx.beginPath();
        ctx.moveTo(fx + Math.cos(ra) * r0, fy + Math.sin(ra) * r0);
        ctx.lineTo(fx + Math.cos(ra) * r1, fy + Math.sin(ra) * r1);
        ctx.stroke();
      }
      const poolG = ctx.createRadialGradient(fx + dir * 58, fy + 40, 4, fx + dir * 58, fy + 40, 88);
      poolG.addColorStop(0, 'rgba(255,200,110,.20)');
      poolG.addColorStop(1, 'rgba(255,200,110,0)');
      ctx.fillStyle = poolG;
      ctx.beginPath(); ctx.ellipse(fx + dir * 58, fy + 40, 88, 34, dir * .22, 0, 6.29); ctx.fill();
    }
  });
}
function drawTrail(scale = 1, glow = false) {
  // Swept ice, not a light column: ONE filled tapered ribbon per
  // layer (segment strokes stacked alpha into a white waterfall).
  // Wide polished-ice sheen, team-colour core, twin scrubbed brush
  // tracks; everything tapers and fades toward the hack.
  ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.clip();
  if (glow) { ctx.beginPath(); ctx.rect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
    for (const st of G.stones) { ctx.moveTo(st.x + STONE_R + 3, st.y); ctx.arc(st.x, st.y, STONE_R + 3, 0, 6.29); }
    ctx.clip('evenodd'); }
  if (G.trail.length > 2) {
    const team = G.trail[G.trail.length - 1].team;
    const col = team === 'amber' ? '255,138,18' : '30,200,250';
    const n = G.trail.length;
    const tw = G.trail[G.trail.length - 1].w || 24;
    const tFade = (G.state === 'matchEnd' ? 1.0 : G.state === 'aim' ? .88 : G.state === 'title' ? .4 : 1) * scale;
    const head = G.trail[n - 1], tail = G.trail[0];
    const perp = (i) => {
      const a = G.trail[Math.max(0, i - 1)], b = G.trail[Math.min(n - 1, i + 1)];
      const dx = b.x - a.x, dy = b.y - a.y, dl = Math.hypot(dx, dy) || 1;
      return [-dy / dl, dx / dl];
    };
    const ribbon = (wf, rgb, aHead, aTail) => {
      const g = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
      g.addColorStop(0, 'rgba(' + rgb + ',' + (aTail * tFade).toFixed(3) + ')');
      g.addColorStop(.55, 'rgba(' + rgb + ',' + ((aTail + (aHead - aTail) * .45) * tFade).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',' + (aHead * tFade).toFixed(3) + ')');
      ctx.fillStyle = g; ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1), [px2, py2] = perp(i);
        const hw = tw * wf * (0.42 + 0.58 * f) / 2;
        const x = G.trail[i].x + px2 * hw, y = G.trail[i].y + py2 * hw;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      for (let i = n - 1; i >= 0; i--) {
        const f = i / (n - 1), [px2, py2] = perp(i);
        const hw = tw * wf * (0.42 + 0.58 * f) / 2;
        ctx.lineTo(G.trail[i].x - px2 * hw, G.trail[i].y - py2 * hw);
      }
      ctx.closePath(); ctx.fill();
    };
    ribbon(2.05, '195,230,250', .032, .006); // feathered polished-ice sheen
    ribbon(1.65, '205,236,252', .05, .009);
    ribbon(1.35, '255,240,214', .045, .008); // swept-bright warm ice
    ribbon(1.00, '255,238,210', .08, .01);
    ribbon(1.18, '18,58,108', .055, .008); // dark ice edge so the trail survives pale lane
    ribbon(.26, col, G.state === 'matchEnd' ? .32 : .20, .025); // team core: light painted back, not a road
    // Twin scrubbed brush tracks: BROKEN scrub segments, not
    // continuous rails -- a broom scrubs back and forth, so the
    // tracks stutter and wander slightly as they fade to the hack.
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const sgn of [-1, 1]) {
      for (let seg = 0; seg < n - 2; seg += 7) {
        const f = seg / (n - 1);
        const fade = (.04 + .25 * f) * tFade;
        for (const [wd, style] of [[Math.max(4.6, tw * .15), 'rgba(14,44,82,' + (fade * .45).toFixed(3) + ')'],
                                   [Math.max(3.4, tw * .12), 'rgba(255,255,255,' + fade.toFixed(3) + ')']]) {
          ctx.strokeStyle = style; ctx.lineWidth = wd;
          ctx.beginPath();
          for (let i = seg; i <= Math.min(n - 1, seg + 5); i++) {
            const fi = i / (n - 1), [px2, py2] = perp(i);
            const off = sgn * tw * .34 * (0.88 + 0.12 * fi) + Math.sin(i * 1.7 + sgn) * 1.0;
            const x = G.trail[i].x + px2 * off, y = G.trail[i].y + py2 * off;
            i === seg ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
    }
    for (let i = 2; i < n; i += 3) {
      const f = i / (n - 1), [px3, py3] = perp(i);
      const off = Math.sin(i * 12.9898) * tw * .38;
      ctx.fillStyle = 'rgba(255,255,255,' + ((.10 + f * .30) * tFade).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(G.trail[i].x + px3 * off, G.trail[i].y + py3 * off, 1 + (i % 3) * .6, 0, 6.29);
      ctx.fill();
    }
    // Cross scrub ticks: brush strokes, not ski tracks.
    ctx.lineCap = 'round';
    for (let i = 3; i < n - 2; i += 7) {
      const f = i / (n - 1), [px4, py4] = perp(i), hw2 = tw * .40 * (0.42 + 0.58 * f);
      ctx.strokeStyle = 'rgba(255,255,255,' + ((.03 + f * .09) * tFade).toFixed(3) + ')';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(G.trail[i].x - px4 * hw2, G.trail[i].y - py4 * hw2);
      ctx.lineTo(G.trail[i].x + px4 * hw2, G.trail[i].y + py4 * hw2);
      ctx.stroke();
    }
    // Ice crystals kicked up at the brush heads only.
    const hp = G.trail.slice(-14);
    hp.forEach((pt, i) => {
      if (i % 3) return;
      const jx = Math.sin(i * 12.9898) * 15, jy = Math.cos(i * 7.233) * 7;
      ctx.fillStyle = 'rgba(255,255,255,' + (.08 + i / hp.length * .22) + ')';
      ctx.beginPath(); ctx.arc(pt.x + jx, pt.y + jy, 1 + (i % 3) * .5, 0, 6.29); ctx.fill();
    });
  }
  ctx.restore();
}
function drawStone(s, ghost = false, glowScale = 1) {
  const main = s.team === 'amber' ? AMBER : CYAN;
  const dark = s.team === 'amber' ? AMBER_D : CYAN_D;
  // A struck stone leaving at speed trails streaks, so a takeout
  // screenshot shows the victim flying out, not parked.
  const spd = Math.hypot(s.vx || 0, s.vy || 0);
  if (spd > 120 && !ghost) {
    for (const [back, ga] of [[34, .11], [66, .06], [98, .03]]) {
      ctx.fillStyle = 'rgba(150,190,225,' + ga + ')';
      ctx.beginPath();
      ctx.arc(s.x - s.vx / spd * back, s.y - s.vy / spd * back, s.r * .5, 0, 6.29);
      ctx.fill();
      ctx.strokeStyle = (s.team === 'amber' ? 'rgba(255,171,46,' : 'rgba(55,213,245,') + (ga * .8) + ')';
      ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(s.x - s.vx / spd * back, s.y - s.vy / spd * back, s.r * .55, 0, 6.29);
      ctx.stroke();
    }
    const ux = s.vx / spd, uy = s.vy / spd, px = -uy, py = ux;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * 13, len = 38 + (i % 2) * 14;
      ctx.strokeStyle = 'rgba(16,52,96,' + (.52 - Math.abs(i - 1) * .10) + ')';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(s.x + px * off - ux * (s.r + 4), s.y + py * off - uy * (s.r + 4));
      ctx.lineTo(s.x + px * off - ux * (s.r + 4 + len), s.y + py * off - uy * (s.r + 4 + len));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (.48 - Math.abs(i - 1) * .10) + ')';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(s.x + px * off - ux * (s.r + 4), s.y + py * off - uy * (s.r + 4));
      ctx.lineTo(s.x + px * off - ux * (s.r + 4 + len), s.y + py * off - uy * (s.r + 4 + len));
      ctx.stroke();
    }
  }
  ctx.save();
  if (ghost) ctx.globalAlpha = .55;
  // Contact shadow + faint team glow (light, not a coin face).
  ctx.fillStyle = 'rgba(8,32,66,.45)';
  ctx.beginPath(); ctx.ellipse(s.x + 4, s.y + 10, s.r * 1.02, s.r * .55, 0, 0, 6.29); ctx.fill();
  const glow = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, s.r * 1.75 * glowScale);
  glow.addColorStop(0, s.team === 'amber' ? 'rgba(255,170,60,.15)' : 'rgba(70,215,250,.14)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 1.75 * glowScale, 0, 6.29); ctx.fill();
  // Polished granite body: pale grey-blue like real Ailsa Craig
  // granite seen from above, speckled, with a darker running band.
  const body = ctx.createRadialGradient(s.x - s.r * .34, s.y - s.r * .42, 2, s.x, s.y + s.r * .12, s.r * 1.08);
  body.addColorStop(0, '#c6cfd4'); body.addColorStop(.45, '#96a5ae');
  body.addColorStop(.78, '#667885'); body.addColorStop(1, '#374956');
  // Side wall: darker disc dropped 6px gives the stone real thickness.
  ctx.fillStyle = '#24384e'; ctx.beginPath(); ctx.arc(s.x, s.y + s.r * .12, s.r, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(120,160,195,.35)'; ctx.beginPath(); ctx.arc(s.x, s.y + s.r * .12, s.r, .25, 2.9); ctx.lineTo(s.x, s.y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = body; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.clip();
  for (let i = 0; i < 44; i++) {
    const a = (i * 2.39996 + (s.spin || 0) * 2) % 6.29;
    const d = s.r * (0.18 + ((i * 53) % 78) / 100);
    ctx.fillStyle = i % 3 ? 'rgba(255,255,255,.16)' : 'rgba(20,32,44,.30)';
    ctx.beginPath(); ctx.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, i % 5 ? .9 : 1.5, 0, 6.29); ctx.fill();
  }
  // Running band highlight low on the body, sheen high-left.
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r - 3.5, -2.65, -1.35); ctx.stroke();
  ctx.strokeStyle = 'rgba(5,16,32,.42)'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r - 5, .35, 2.35); ctx.stroke();
  ctx.strokeStyle = 'rgba(190,220,248,.16)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r - 9, .65, 2.1); ctx.stroke();
  // Domed top: soft sheen high-left, so the body reads as a thick
  // granite disc with a running band, not a flat saucer.
  const dome = ctx.createRadialGradient(s.x - s.r * .3, s.y - s.r * .38, 2,
    s.x - s.r * .3, s.y - s.r * .38, s.r * .95);
  dome.addColorStop(0, 'rgba(255,255,255,.30)');
  dome.addColorStop(.55, 'rgba(255,255,255,.05)');
  dome.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = dome; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(8,22,42,.55)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r - 2.5, .15, 2.9); ctx.stroke();
  ctx.restore();
  // Real stone from above: pale granite disc, team colour carried
  // by the handle itself (a thick coloured grip on two steel
  // posts), no coloured plate disc or rim ring -- those read as
  // an eye / donut at thumbnail size.
  // Broadcast team band: a thick coloured running band just inside
  // the granite edge, so amber vs cyan reads at thumbnail size
  // without a coloured plate disc (eye/donut) on top.
  // Inset top plate: a faint inner disc edge gives the granite
  // structure (real stones are not flat coins).
  ctx.strokeStyle = 'rgba(20,38,58,.28)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r * .66, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r * .66, -2.8, -1.4); ctx.stroke();
  ctx.strokeStyle = dark; ctx.lineWidth = s.r * .105;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r * .915, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = main; ctx.lineWidth = s.r * .082;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r * .915, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r * .90, -2.7, -1.5); ctx.stroke();
  ctx.strokeStyle = 'rgba(6,18,38,.95)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.stroke();
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.spin || 0);
  // Real handle from above: centre bolt, steel gooseneck rising to
  // an offset team-colour grip bar. The asymmetry is what makes it
  // read as a curling stone instead of a coin / poker chip.
  // Gooseneck: grip offset from the centre bolt, two steel struts
  // converging on the bolt. The visible triangle of hardware is
  // what separates a curling handle from a painted pill stripe.
  // Handle from above, broadcast-simple: a dark steel hub disc in
  // the centre and one thick team-colour grip bar across it on two
  // short posts. (An offset grip on converging struts read as a
  // telescope on a tripod at thumbnail size.)
  // Offset grip + visible gooseneck: the grip sits above the centre
  // bolt, two steel struts converge down to it. Shorter/narrower
  // than the stone so it reads as hardware, not a pill stripe.
  const gw = s.r * .66, gh = s.r * .26, gr = s.r * .055, gy = -s.r * .17;
  ctx.fillStyle = 'rgba(6,16,34,.26)';
  ctx.beginPath(); ctx.ellipse(3, s.r * .02, gw * .42, s.r * .20, 0, 0, 6.29); ctx.fill();
  // One curved steel gooseneck from the small centre bolt up to the
  // grip underside. (A hub disc + two converging struts formed an
  // "eye" under the grip in close-up.)
  ctx.lineCap = 'round';
  for (const [wd, col] of [[s.r * .27, 'rgba(8,20,38,.92)'], [s.r * .165, '#b9d4e8']]) {
    ctx.strokeStyle = col; ctx.lineWidth = wd;
    ctx.beginPath(); ctx.moveTo(0, s.r * .11);
    ctx.quadraticCurveTo(s.r * .10, -s.r * .02, 0, gy + gh * .32); ctx.stroke();
  }
  ctx.fillStyle = '#334f6a'; ctx.beginPath(); ctx.arc(0, s.r * .11, s.r * .145, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#c7dcee'; ctx.beginPath(); ctx.arc(-s.r * .02, s.r * .085, s.r * .028, 0, 6.29); ctx.fill();
  const gripPath = (dy) => {
    ctx.beginPath();
    ctx.moveTo(-gw / 2 + gr, gy - gh / 2 + dy);
    ctx.lineTo(gw / 2 - gr, gy - gh / 2 + dy);
    ctx.arc(gw / 2 - gr, gy + dy, gr, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(-gw / 2 + gr, gy + gh / 2 + dy);
    ctx.arc(-gw / 2 + gr, gy + dy, gr, Math.PI / 2, Math.PI * 1.5);
    ctx.closePath();
  };
  ctx.fillStyle = dark; gripPath(s.r * .07); ctx.fill();
  const hg = ctx.createLinearGradient(0, gy - gh / 2, 0, gy + gh / 2);
  hg.addColorStop(0, main); hg.addColorStop(.42, main); hg.addColorStop(.68, dark); hg.addColorStop(1, '#101e30');
  ctx.fillStyle = hg; gripPath(0); ctx.fill();
  ctx.strokeStyle = 'rgba(6,18,38,.92)'; ctx.lineWidth = 1.8; gripPath(0); ctx.stroke();
  ctx.save(); gripPath(0); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,.26)';
  rr(-gw / 2 + s.r * .10, gy - gh * .38, gw - s.r * .20, gh * .15, gh * .07); ctx.fill();
  ctx.fillStyle = 'rgba(6,18,38,.18)';
  rr(-gw / 2 + s.r * .10, gy + gh * .25, gw - s.r * .20, gh * .20, gh * .09); ctx.fill();
  // Dark end caps: hardware ends, not a rounded candy pill.
  ctx.fillStyle = '#16283e';
  ctx.fillRect(-gw / 2, gy - gh / 2, s.r * .09, gh);
  ctx.fillRect(gw / 2 - s.r * .09, gy - gh / 2, s.r * .09, gh);
  ctx.restore();
  ctx.restore();
  ctx.restore();
  ctx.restore();
}
// Profile head with an unmistakable facing: forehead-nose-chin
// silhouette, cap brim pointing where the face looks, one eye on
// the facing side, hair mass at the back. dir=+1 faces screen
// right, dir=-1 faces screen left. (A plain circle + beanie arc
// read as neither front nor back.)
function drawProfileHead(hx, hy, r, dir, teamCol) {
  ctx.save(); ctx.translate(hx, hy); ctx.scale(dir, 1);
  // Face base + jaw pushed toward the facing side.
  ctx.fillStyle = '#e8b183';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(r * .42, r * .48, r * .52, 0, 6.29); ctx.fill();
  // Nose: the single strongest facing cue, proud of the outline.
  ctx.beginPath();
  ctx.moveTo(r * .68, -r * .18);
  ctx.lineTo(r * 1.38, r * .18);
  ctx.lineTo(r * .72, r * .34);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120,66,32,.55)'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(r * .68, -r * .18); ctx.lineTo(r * 1.38, r * .18);
  ctx.lineTo(r * .72, r * .34); ctx.stroke();
  // Hair mass at the back of the head, below the cap.
  ctx.fillStyle = '#3a2a1e';
  ctx.beginPath();
  ctx.arc(-r * .18, -r * .05, r * .92, Math.PI * .52, Math.PI * 1.28);
  ctx.quadraticCurveTo(-r * .30, r * .55, -r * .62, r * .92);
  ctx.quadraticCurveTo(-r * 1.02, r * .45, -r * 1.02, -r * .05);
  ctx.closePath(); ctx.fill();
  // Ear between hair and eye.
  ctx.fillStyle = '#d99a68';
  ctx.beginPath(); ctx.ellipse(-r * .08, r * .14, r * .20, r * .27, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(120,66,32,.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(-r * .08, r * .14, r * .20, r * .27, 0, 0, 6.29); ctx.stroke();
  // Cap: dome + long brim jutting over the face.
  ctx.fillStyle = '#1d324e';
  ctx.beginPath();
  ctx.arc(-r * .05, -r * .28, r * .98, Math.PI * .98, Math.PI * 2.02);
  ctx.quadraticCurveTo(r * .4, -r * .52, -r * 1.0, -r * .28);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = teamCol;
  ctx.beginPath(); // brim, team-coloured: points where face looks
  ctx.moveTo(r * .26, -r * .54);
  ctx.quadraticCurveTo(r * 1.10, -r * .62, r * 1.52, -r * .40);
  ctx.quadraticCurveTo(r * 1.58, -r * .24, r * 1.34, -r * .20);
  ctx.lineTo(r * .30, -r * .28);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(8,20,40,.8)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#1d324e';
  ctx.strokeStyle = teamCol; ctx.lineWidth = Math.max(1.8, r * .16); ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * .92, -r * .34);
  ctx.quadraticCurveTo(0, -r * .52, r * .78, -r * .44);
  ctx.stroke();
  // Eye + brow on the facing side, mouth under the nose.
  ctx.fillStyle = '#14263f';
  ctx.beginPath(); ctx.arc(r * .52, -r * .02, Math.max(1.7, r * .13), 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#3a2a1e'; ctx.lineWidth = Math.max(1.6, r * .14);
  ctx.beginPath();
  ctx.moveTo(r * .34, -r * .24); ctx.lineTo(r * .70, -r * .20); ctx.stroke();
  ctx.strokeStyle = 'rgba(120,66,32,.75)'; ctx.lineWidth = Math.max(1.3, r * .10);
  ctx.beginPath();
  ctx.moveTo(r * .58, r * .58); ctx.quadraticCurveTo(r * .78, r * .62, r * .92, r * .54);
  ctx.stroke();
  // Chin/jaw outline so the profile closes.
  ctx.strokeStyle = 'rgba(120,66,32,.45)'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(r * .10, r * .18, r * .88, Math.PI * .08, Math.PI * .52);
  ctx.stroke();
  ctx.restore();
}
function drawBrooms(m) {
  // After a takeout impact the sweepers step clear of the house;
  // the shooter rolling out alone sells the hit (figures parked
  // in the rings read as mopping the counting stones).
  if (G.shotType === 'takeout' && G.rings && G.rings.length > 0) return;
  const sp = Math.hypot(m.vx, m.vy) || 1;
  const ux = m.vx / sp, uy = m.vy / sp, px = -uy, py = ux;
  // Speed streaks trailing the sliding stone.
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const off = (i - 1.5) * 14, len = 18 + (i % 3) * 10;
    ctx.strokeStyle = 'rgba(255,255,255,' + (.20 - Math.abs(i - 1.5) * .04) + ')';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(m.x + px * off - ux * (STONE_R + 6), m.y + py * off - uy * (STONE_R + 6));
    ctx.lineTo(m.x + px * off - ux * (STONE_R + 6 + len), m.y + py * off - uy * (STONE_R + 6 + len));
    ctx.stroke();
  }
  const teamCol = m.team === 'amber' ? AMBER : CYAN;
  // Swept-light pool on the ice ahead of the stone.
  const pool = ctx.createRadialGradient(m.x + ux * 34, m.y + uy * 34, 4, m.x + ux * 34, m.y + uy * 34, 96);
  pool.addColorStop(0, m.team === 'amber' ? 'rgba(255,205,130,.17)' : 'rgba(150,230,252,.15)');
  pool.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = pool; ctx.beginPath();
  ctx.ellipse(m.x + ux * 34, m.y + uy * 34, 96, 62, Math.atan2(uy, ux), 0, 6.29); ctx.fill();
  for (const side of [-1, 1]) {
    // Sweeper in the stone's own frame: pad scrubbing just ahead of
    // the stone, body beside-and-behind it leaning into the travel
    // direction, long shaft from waist-high hands down-forward to
    // the pad. (A side-profile figure put the pad at head height
    // and read as holding a comb overhead.)
    const eased = G.shotType === 'takeout' && G.rings && G.rings.length > 0;
    const scrub = Math.sin(G.t * 30 + side * 2) * (eased ? 1.5 : 4);
    const stagger = side > 0 ? 4 : -2; // no mirror pose
    // P(lat, back): lat = signed offset across travel, back = px
    // behind the stone centre along travel (negative = ahead).
    const P = (lat, back) => [m.x + px * lat - ux * back, m.y + py * lat - uy * back];
    // Pads scrub the ice directly AHEAD of the stone, flanking the
    // centreline -- pads parked beside the stone with near-horizontal
    // shafts read as two rifles aimed at it. Bodies stay outboard and
    // behind, so each shaft runs long and diagonal in-forward.
    // Body well BEHIND the stone, head below pad height on screen:
    // head level with the pad + hands near the pad read as two
    // figures holding T-bars overhead. Feet ~135px behind, hips
    // sat back, shoulders/head driven forward over the shaft.
    const padLat = side * (eased ? 158 : 42) + scrub * side;
    const padBack = eased ? 302 : -50 + stagger * .4;
    const [padX, padY] = P(padLat, padBack);
    // True sweeping stance, read in screen space (travel is up-ice):
    // pad flat on the ice AHEAD of the stone, head/shoulders behind
    // the pad but driven forward of the hips (torso leaning ~40deg
    // into travel), feet trailing in a stride. Head level with or
    // ahead of the pad made the brush read as a sign held up beside
    // the stone; the whole figure now trails the pad like a real
    // sweeper chasing it up the sheet.
    const headLat = side * (eased ? 172 : 68), headBack = (eased ? 214 : -24) + stagger;
    const shLat = side * (eased ? 174 : 64), shBack = (eased ? 232 : -4) + stagger;
    const hipLat = side * (eased ? 180 : 92), hipBack = (eased ? 270 : 46) + stagger;
    const stride = Math.sin(G.t * 30 + side * 2) * (eased ? 2 : 4);
    const foot1 = P(side * (eased ? 170 : 82), (eased ? 306 : 82) + stride + stagger);
    const foot2 = P(side * (eased ? 192 : 100), (eased ? 298 : 100) - stride + stagger);
    const [shX, shY] = P(shLat, shBack);
    const [hipX, hipY] = P(hipLat, hipBack);
    const [hx, hy] = P(headLat, headBack);
    // Ground shadow under the figure.
    ctx.fillStyle = 'rgba(18,64,112,.34)';
    ctx.beginPath();
    ctx.ellipse((foot1[0] + foot2[0]) / 2 + 3, (foot1[1] + foot2[1]) / 2 + 4, 32, 8, 0, 0, 6.29);
    ctx.fill();
    // Hands ON the shaft, shaft long enough to read.
    const gripPt = P(side * (eased ? 166 : 68), (eased ? 246 : 30) + stagger);
    const onShaft = (t) => [padX + (gripPt[0] - padX) * t, padY + (gripPt[1] - padY) * t];
    // Both hands waist-to-chest height, spaced along the shaft:
    // lead hand low near the pad, rear hand up by the hip.
    const [hand2X, hand2Y] = onShaft(eased ? .72 : .40);
    const [handX, handY] = onShaft(eased ? .94 : .70);
    const [shaftTopX, shaftTopY] = onShaft(eased ? 1 : .94);
    // Legs striding behind the lean.
    ctx.strokeStyle = '#22364e'; ctx.lineWidth = 13;
    ctx.beginPath(); ctx.moveTo(hipX, hipY); ctx.lineTo(foot1[0], foot1[1]); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hipX, hipY); ctx.lineTo(foot2[0], foot2[1]); ctx.stroke();
    ctx.fillStyle = '#0e1a2e';
    ctx.beginPath(); ctx.ellipse(foot1[0], foot1[1] + 2, 9, 4.5, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(foot2[0], foot2[1] + 2, 9, 4.5, 0, 0, 6.29); ctx.fill();
    // Torso leaning into travel: shoulders ahead of hips.
    const tPt = (lat, back) => P(lat, back);
    const jg = ctx.createLinearGradient(shX, shY, hipX, hipY);
    if (m.team === 'amber') { jg.addColorStop(0, '#ffb347'); jg.addColorStop(1, '#c46a10'); }
    else { jg.addColorStop(0, '#4fd2f2'); jg.addColorStop(1, '#14708f'); }
    ctx.fillStyle = jg; ctx.beginPath();
    ctx.moveTo(...tPt(hipLat - side * 11, hipBack + 3));
    ctx.lineTo(...tPt(shLat - side * 22, shBack + 2));
    ctx.quadraticCurveTo(...tPt(shLat, shBack - 14), ...tPt(shLat + side * 22, shBack + 2));
    ctx.lineTo(...tPt(hipLat + side * 11, hipBack + 3));
    ctx.quadraticCurveTo(...tPt(hipLat, hipBack + 13), ...tPt(hipLat - side * 15, hipBack + 3));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(10,24,48,.7)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.save(); ctx.clip();
    ctx.fillStyle = 'rgba(10,26,48,.85)';
    const bandPt = (latOff, t) => P(hipLat + latOff + (shLat - hipLat) * t,
                                    hipBack + 3 + (shBack - hipBack) * t);
    ctx.beginPath();
    ctx.moveTo(...bandPt(-16, .55)); ctx.lineTo(...bandPt(16, .55));
    ctx.lineTo(...bandPt(17, .76)); ctx.lineTo(...bandPt(-17, .76));
    ctx.closePath(); ctx.fill();
    // Front/back shading: the chest faces inboard toward the stone
    // (lighter, zipper side), the back faces outboard (darker).
    // A uniformly lit torso read as neither front nor back.
    ctx.fillStyle = 'rgba(6,18,38,.42)';
    ctx.beginPath();
    ctx.moveTo(...bandPt(side * 2, -.08)); ctx.lineTo(...bandPt(side * 26, -.08));
    ctx.lineTo(...bandPt(side * 26, 1.08)); ctx.lineTo(...bandPt(side * 2, 1.08));
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,246,230,.30)';
    ctx.beginPath();
    ctx.moveTo(...bandPt(-side * 26, -.08)); ctx.lineTo(...bandPt(-side * 5, -.08));
    ctx.lineTo(...bandPt(-side * 5, 1.08)); ctx.lineTo(...bandPt(-side * 26, 1.08));
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // Pants legs over the jacket hem: two striding legs with bent
    // knees driving off the ice, not straight sticks or a robe.
    ctx.lineCap = 'round';
    for (const [ft, col2, kneeOut] of [[foot1, '#2e4c6e', 7], [foot2, '#3a5c82', 11]]) {
      const kneeX = (hipX + ft[0]) / 2 + px * side * kneeOut;
      const kneeY = (hipY + ft[1]) / 2 + py * side * kneeOut - 3;
      ctx.strokeStyle = 'rgba(8,20,38,.9)'; ctx.lineWidth = 15;
      ctx.beginPath(); ctx.moveTo(hipX, hipY + 4); ctx.lineTo(kneeX, kneeY); ctx.lineTo(ft[0], ft[1]); ctx.stroke();
      ctx.strokeStyle = col2; ctx.lineWidth = 11;
      ctx.beginPath(); ctx.moveTo(hipX, hipY + 4); ctx.lineTo(kneeX, kneeY); ctx.lineTo(ft[0], ft[1]); ctx.stroke();
    }
    ctx.fillStyle = '#0e1a2e';
    ctx.beginPath(); ctx.ellipse(foot1[0], foot1[1] + 2, 10, 4.5, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(foot2[0], foot2[1] + 2, 10, 4.5, 0, 0, 6.29); ctx.fill();
    // Jacket hem + zipper so the torso reads as clothing.
    ctx.strokeStyle = 'rgba(10,26,48,.85)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(...tPt(hipLat - side * 13, hipBack + 1));
    ctx.lineTo(...tPt(hipLat + side * 13, hipBack + 1)); ctx.stroke();
    // Zipper down the chest (inboard edge) + chest badge: front.
    ctx.strokeStyle = 'rgba(8,20,40,.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(...tPt(shLat - side * 12, shBack - 4));
    ctx.lineTo(...tPt(hipLat - side * 6, hipBack + 1)); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,248,255,.75)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(...tPt(shLat - side * 12, shBack - 4));
    ctx.lineTo(...tPt(hipLat - side * 6, hipBack + 1)); ctx.stroke();
    const [badgeX, badgeY] = tPt(shLat - side * 15, shBack + 17);
    ctx.fillStyle = '#f4f8fc';
    ctx.beginPath(); ctx.arc(badgeX, badgeY, 5.2, 0, 6.29); ctx.fill();
    ctx.fillStyle = teamCol;
    ctx.beginPath(); ctx.arc(badgeX, badgeY, 2.6, 0, 6.29); ctx.fill();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(10,24,44,.95)'; ctx.lineWidth = 5.4;
    ctx.beginPath(); ctx.moveTo(...P(padLat, padBack + 2)); ctx.lineTo(shaftTopX, shaftTopY); ctx.stroke();
    ctx.strokeStyle = 'rgba(105,138,168,.92)'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(...P(padLat, padBack + 2)); ctx.lineTo(shaftTopX, shaftTopY); ctx.stroke();
    // Brush head FLAT on the ice ahead of the stone: a foreshortened
    // rectangle in the travel frame (long axis along travel), far
    // edge narrower, dark side thickness at the near edge, bristles
    // scrubbing the sheet, contact shadow underneath. A rotated
    // upright rectangle read as a sign held beside the stone.
    const padPt = (latOff, backOff) => P(padLat + latOff, padBack + backOff);
    // Scrubbed-bright ice patch + contact shadow: it is ON the sheet.
    ctx.fillStyle = 'rgba(6,24,52,.50)';
    ctx.beginPath(); ctx.ellipse(padX + 3, padY + 11, 24, 6, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(245,252,255,.30)';
    ctx.beginPath(); ctx.ellipse(padX, padY + 7, 27, 7, 0, 0, 6.29); ctx.fill();
    // Side thickness (near edge dropped toward the ice).
    ctx.fillStyle = '#0d1c30'; ctx.beginPath();
    ctx.moveTo(...padPt(-19, 6)); ctx.lineTo(...padPt(19, 6));
    ctx.lineTo(...padPt(19, 11)); ctx.lineTo(...padPt(-19, 11));
    ctx.closePath(); ctx.fill();
    // Top face with perspective: far edge (ahead, backOff<0) narrower.
    const padG = ctx.createLinearGradient(padX, padY - 20, padX, padY + 18);
    padG.addColorStop(0, '#46688c'); padG.addColorStop(.55, '#2a425e');
    padG.addColorStop(1, '#182c44');
    ctx.fillStyle = padG; ctx.beginPath();
    ctx.moveTo(...padPt(-16, -8)); ctx.lineTo(...padPt(16, -8));
    ctx.lineTo(...padPt(19, 6)); ctx.lineTo(...padPt(-19, 6));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(6,18,38,.92)'; ctx.lineWidth = 1.8; ctx.stroke();
    // Team stripe along the long axis + scrubbed highlight.
    ctx.strokeStyle = teamCol; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(...padPt(-14, -3)); ctx.lineTo(...padPt(14, -3)); ctx.stroke();
    ctx.strokeStyle = 'rgba(235,248,255,.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(...padPt(-13, -6)); ctx.lineTo(...padPt(13, -6)); ctx.stroke();
    // Bristles at the near edge, splayed on the ice.
    ctx.strokeStyle = 'rgba(225,242,255,.85)'; ctx.lineWidth = 1.7;
    for (let bx = -16; bx <= 16; bx += 3.7) {
      ctx.beginPath(); ctx.moveTo(...padPt(bx, 9)); ctx.lineTo(...padPt(bx * 1.05, 14)); ctx.stroke();
    }
    // Shaft socket on the near half of the head.
    const [sockX, sockY] = padPt(0, 2);
    ctx.fillStyle = '#d7e9f7'; ctx.beginPath(); ctx.arc(sockX, sockY, 4.2, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#5d84a8'; ctx.beginPath(); ctx.arc(sockX, sockY, 2, 0, 6.29); ctx.fill();
    // Arms down the shaft to the grips.
    const [armShX, armShY] = P(shLat - side * 15, shBack + 6);
    for (const [wd, col, bow] of [[13, 'rgba(8,24,44,.92)', 5], [9.5, m.team === 'amber' ? '#e8942a' : '#2396b8', 9]]) {
      ctx.strokeStyle = col; ctx.lineWidth = wd;
      ctx.beginPath(); ctx.moveTo(armShX, armShY);
      ctx.quadraticCurveTo((armShX + hand2X) / 2 + px * side * bow, (armShY + hand2Y) / 2 + py * side * bow + 3, hand2X, hand2Y); ctx.stroke();
    }
    for (const [wd, col, bow] of [[12, 'rgba(8,24,44,.85)', 8], [8.5, m.team === 'amber' ? '#d9821e' : '#1d86a8', 13]]) {
      ctx.strokeStyle = col; ctx.lineWidth = wd;
      ctx.beginPath(); ctx.moveTo(armShX, armShY + 8);
      ctx.quadraticCurveTo((armShX + handX) / 2 + px * side * bow, (armShY + handY) / 2 + py * side * bow + 4, handX, handY); ctx.stroke();
    }
    ctx.fillStyle = '#14263f';
    ctx.beginPath(); ctx.arc(handX, handY, 5.6, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(hand2X, hand2Y, 5.6, 0, 6.29); ctx.fill();
    // Head ahead of the shoulders, profile facing the house.
    // Collar + neck: head grows out of the jacket, no broken neck.
    ctx.fillStyle = m.team === 'amber' ? '#a55e10' : '#155e7c';
    ctx.beginPath();
    ctx.moveTo(shX - 15, shY + 4); ctx.lineTo(hx - 8, hy + 9);
    ctx.lineTo(hx + 9, hy + 9); ctx.lineTo(shX + 15, shY + 4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#d99a68'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(shX, shY); ctx.lineTo(hx, hy + 8); ctx.stroke();
    // Profile head turned inboard toward the stone/house: nose,
    // cap brim and eye on the inboard side, hair at the back.
    drawProfileHead(hx, hy, 14.5, -side, teamCol);
    // Shaft over the body: pad-to-hands must read as one broom,
    // never a floating bar above the head.
    ctx.strokeStyle = 'rgba(8,24,44,.95)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(...P(padLat, padBack + 2)); ctx.lineTo(shaftTopX, shaftTopY); ctx.stroke();
    ctx.strokeStyle = '#6d8fab'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(...P(padLat, padBack + 2)); ctx.lineTo(shaftTopX, shaftTopY); ctx.stroke();
    ctx.fillStyle = '#14263f';
    ctx.beginPath(); ctx.arc(handX, handY, 6, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(hand2X, hand2Y, 6, 0, 6.29); ctx.fill();
    // Ice spray fan off the pad, forward.
    if (!eased) {
      ctx.fillStyle = 'rgba(255,255,255,.6)';
      for (let i = 0; i < 5; i++) {
        const a = G.t * 34 + i * 1.35 + side;
        ctx.beginPath();
        ctx.arc(padX + ux * (6 + (i % 3) * 4) + Math.cos(a) * (7 + (i % 3) * 4),
                padY + uy * (8 + (i % 4) * 5) + Math.sin(a) * (6 + (i % 3) * 3), 1.8, 0, 6.29);
        ctx.fill();
      }
    }
  }
}

function drawSkip() {
  // Both skips stand at the house end, as in a real match: yours on
  // the right calling the shot, Sanna on the left watching it. The
  // opponent is a person on the ice, not a line of small print.
  if (G.state === 'title') return;
  drawSkipFigure('cyan', 318);
  drawSkipFigure('amber', 962);
}
function drawSkipFigure(team, x) {
  const col = team === 'amber' ? AMBER : CYAN;
  const feet = 302;
  const flip = team === 'cyan' ? -1 : 1; // both skips face the house
  ctx.save(); ctx.translate(x, feet); ctx.scale(flip * 1.12, 1.12); ctx.translate(-x, -feet);
  // Cleared ice patch so the skip stands on the sheet, not the shore.
  const patch = ctx.createRadialGradient(x, feet - 40, 8, x, feet - 40, 92);
  patch.addColorStop(0, 'rgba(228,244,253,.07)');
  patch.addColorStop(1, 'rgba(228,244,253,0)');
  ctx.fillStyle = patch;
  ctx.beginPath(); ctx.ellipse(x + 6, feet - 34, 74, 86, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(18,64,112,.32)';
  ctx.beginPath(); ctx.ellipse(x + 2, feet + 5, 30, 8, 0, 0, 6.29); ctx.fill();
  // Broom planted on the ice to her left, pad down as the target.
  ctx.strokeStyle = 'rgba(190,225,252,.95)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 48, feet - 3); ctx.lineTo(x - 18, feet - 76); ctx.stroke();
  ctx.save(); ctx.translate(x - 49, feet - 2); ctx.rotate(.18);
  ctx.fillStyle = '#16263e'; rr(-14, -5.5, 28, 8.5, 4); ctx.fill();
  ctx.fillStyle = col; rr(-14, -2, 28, 2.4, 1.2); ctx.fill();
  ctx.fillStyle = 'rgba(235,248,255,.65)'; rr(-15, 3.4, 30, 2, 1); ctx.fill();
  ctx.restore();
  // Legs in a slight stance, dark pants + boots.
  ctx.strokeStyle = '#2a4266'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(x - 5, feet - 46); ctx.lineTo(x - 13, feet - 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 6, feet - 52); ctx.lineTo(x + 14, feet - 4); ctx.stroke();
  ctx.fillStyle = '#0e1a2e';
  ctx.beginPath(); ctx.ellipse(x - 14, feet - 2, 9, 4.5, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x + 15, feet - 2, 9, 4.5, 0, 0, 6.29); ctx.fill();
  // Jacket: tapered torso, team chest band, centre zip.
  const jg = ctx.createLinearGradient(x, feet - 98, x, feet - 44);
  if (team === 'amber') { jg.addColorStop(0, '#e89a34'); jg.addColorStop(1, '#9c5a12'); }
  else { jg.addColorStop(0, '#3d8fc4'); jg.addColorStop(1, '#1d4f78'); }
  ctx.fillStyle = jg; ctx.beginPath();
  ctx.moveTo(x - 18, feet - 42); ctx.lineTo(x - 15, feet - 86);
  ctx.quadraticCurveTo(x, feet - 96, x + 15, feet - 86);
  ctx.lineTo(x + 18, feet - 42); ctx.quadraticCurveTo(x, feet - 37, x - 18, feet - 42);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(10,24,48,.7)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Chest faces the house (local -x, lighter + zipper); back is
  // the darker local +x half with no zipper.
  ctx.save(); ctx.beginPath();
  ctx.moveTo(x - 18, feet - 42); ctx.lineTo(x - 15, feet - 86);
  ctx.quadraticCurveTo(x, feet - 96, x + 15, feet - 86);
  ctx.lineTo(x + 18, feet - 42); ctx.quadraticCurveTo(x, feet - 37, x - 18, feet - 42);
  ctx.closePath(); ctx.clip();
  ctx.fillStyle = 'rgba(6,18,38,.32)'; ctx.fillRect(x + 1, feet - 98, 20, 62);
  ctx.fillStyle = 'rgba(255,246,230,.30)'; ctx.fillRect(x - 19, feet - 98, 13, 62);
  ctx.restore();
  ctx.fillStyle = col; ctx.fillRect(x - 16, feet - 79, 32, 10);
  ctx.strokeStyle = 'rgba(8,20,40,.9)'; ctx.lineWidth = 2.8;
  ctx.beginPath(); ctx.moveTo(x - 8, feet - 88); ctx.lineTo(x - 9, feet - 42); ctx.stroke();
  ctx.strokeStyle = 'rgba(240,248,255,.7)'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(x - 8, feet - 88); ctx.lineTo(x - 9, feet - 42); ctx.stroke();
  ctx.fillStyle = '#f4f8fc';
  ctx.beginPath(); ctx.arc(x - 12, feet - 62, 4.6, 0, 6.29); ctx.fill();
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(x - 12, feet - 62, 2.3, 0, 6.29); ctx.fill();
  // Arms: left hand on the broom grip, right pointing at the house.
  ctx.strokeStyle = team === 'amber' ? '#c47a20' : '#2f76a8'; ctx.lineWidth = 11;
  // House-side hand holds the broom target; far arm raised high
  // calling the sweep -- the classic skip silhouette.
  ctx.beginPath(); ctx.moveTo(x - 12, feet - 82); ctx.quadraticCurveTo(x - 20, feet - 78, x - 20, feet - 72); ctx.stroke();
  if (team === 'amber') {
    // Your skip: far arm extended toward the house, calling the line.
    ctx.beginPath(); ctx.moveTo(x + 12, feet - 84);
    ctx.quadraticCurveTo(x + 30, feet - 104, x + 38, feet - 122); ctx.stroke();
    ctx.fillStyle = '#14263f';
    ctx.beginPath(); ctx.arc(x - 20, feet - 72, 4.6, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 39, feet - 123, 4.6, 0, 6.29); ctx.fill();
  } else {
    // Sanna watches: far hand rests on the broom shaft too.
    ctx.beginPath(); ctx.moveTo(x + 12, feet - 84);
    ctx.quadraticCurveTo(x - 4, feet - 84, x - 29, feet - 52); ctx.stroke();
    ctx.fillStyle = '#14263f';
    ctx.beginPath(); ctx.arc(x - 20, feet - 72, 4.6, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(x - 29, feet - 52, 4.6, 0, 6.29); ctx.fill();
  }
  // Head in profile facing the house.
  const hy = feet - 104;
  ctx.fillStyle = team === 'amber' ? '#8a5210' : '#17486e';
  ctx.beginPath();
  ctx.moveTo(x - 13, feet - 84); ctx.lineTo(x - 7, hy + 8);
  ctx.lineTo(x + 7, hy + 8); ctx.lineTo(x + 13, feet - 84);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#d99a68'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(x, feet - 86); ctx.lineTo(x, hy + 7); ctx.stroke();
  // Profile facing the house (local -x): nose/brim/eye that way.
  drawProfileHead(x, hy, 11.5, -1, col);
  ctx.fillStyle = 'rgba(6,20,44,.82)';
  const pillW = team === 'amber' ? 92 : 68;
  rr(x - pillW / 2, hy - 38, pillW, 21, 10); ctx.fill();
  ctx.save(); ctx.translate(x, 0); ctx.scale(flip, 1); ctx.translate(-x, 0);
  text(team === 'amber' ? 'YOUR SKIP' : 'SANNA', x, hy - 27, 13.5,
    team === 'amber' ? '#ffd98a' : '#aee9ff', 'center', 'bold', 'Arial');
  ctx.restore();
  ctx.restore();
}


function drawHouseCam() {
  // Broadcast house-cam inset: zoomed button view proving who is
  // counting, instead of repeating the lantern readout. Stones are
  // plotted at true relative positions; counting stones get the
  // same white ring + number as on the sheet.
  if (G.state === 'title' || G.state === 'matchEnd') return;
  const x = 34, y = 538, w = 204, h = 148;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18;
  ctx.fillStyle = 'rgba(6,18,42,.90)'; rr(x, y, w, h, 14); ctx.fill(); ctx.restore();
  ctx.strokeStyle = 'rgba(160,215,255,.7)'; ctx.lineWidth = 1.8; rr(x, y, w, h, 14); ctx.stroke();
  // Live dot + label, broadcast style.
  ctx.fillStyle = '#ff5147'; ctx.beginPath(); ctx.arc(x + 18, y + 17, 5, 0, 6.29); ctx.fill();
  text('HOUSE CAM', x + 28, y + 18, 13, '#eaf4ff', 'left', 'bold', 'Arial');
  const sc = scoreEnd(G.stones, HOUSE);
  const cap = sc.scorer ? (sc.scorer === 'amber' ? 'AMBER ' : 'CYAN ') + sc.points : 'NO COUNT';
  text(cap, x + w - 10, y + 18, 11.5,
    sc.scorer === 'cyan' ? CYAN : sc.scorer === 'amber' ? AMBER : MUT, 'right', 'bold', 'Arial');
  const cx = x + w / 2, cy = y + 90, R = 54, k = R / HOUSE.r;
  ctx.save(); rr(x + 6, y + 28, w - 12, h - 34, 10); ctx.clip();
  const ig = ctx.createLinearGradient(x, y, x, y + h);
  ig.addColorStop(0, '#2a4f78'); ig.addColorStop(1, '#142f4e');
  ctx.fillStyle = ig; ctx.fillRect(x + 6, y + 28, w - 12, h - 34);
  for (const [r, c] of [[R, '#2c5a86'], [R * .67, '#e8f1f4'], [R * .36, '#9c4433'], [R * .18, '#f4fafc']]) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.stroke();
  }
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, 3, 0, 6.29); ctx.fill();
  const ranked = G.stones
    .map((st) => ({ st, d: Math.hypot(st.x - HOUSE.x, st.y - HOUSE.y) }))
    .filter((o) => o.d <= HOUSE.r + STONE_R).sort((a, b) => a.d - b.d);
  const counting = new Set(ranked.slice(0, sc.points).map((o) => o.st));
  for (const st of G.stones) {
    // Guards just outside the house and the live slider belong in
    // the inset too (clipped at its edge), or it contradicts the sheet.
    if (Math.hypot(st.x - HOUSE.x, st.y - HOUSE.y) > HOUSE.r + 170) continue;
    const px = cx + (st.x - HOUSE.x) * k, py = cy + (st.y - HOUSE.y) * k;
    if (px < x + 16 || px > x + w - 16 || py < y + 42 || py > y + h - 14) continue;
    const mini = { team: st.team, x: px, y: py, r: STONE_R * k, spin: st.spin };
    // Same stone as the sheet, miniaturised: dark granite, team ring,
    // team grip — never a coloured pill that contradicts the sheet.
    ctx.fillStyle = '#829db6';
    ctx.beginPath(); ctx.arc(px, py, mini.r, 0, 6.29); ctx.fill();
    ctx.strokeStyle = st.team === 'amber' ? AMBER : CYAN; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(px, py, mini.r * .90, 0, 6.29); ctx.stroke();
    ctx.strokeStyle = 'rgba(6,18,38,.9)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(px, py, mini.r, 0, 6.29); ctx.stroke();
    ctx.save(); ctx.translate(px, py); ctx.rotate(st.spin || 0);
    ctx.strokeStyle = '#a9c6dc'; ctx.lineWidth = Math.max(1.2, mini.r * .20); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -mini.r * .24); ctx.lineTo(0, mini.r * .12); ctx.stroke();
    ctx.fillStyle = st.team === 'amber' ? AMBER : CYAN;
    rr(-mini.r * .51, -mini.r * .46, mini.r * 1.02, mini.r * .30, mini.r * .06); ctx.fill();
    ctx.fillStyle = '#22384e'; ctx.beginPath(); ctx.arc(0, mini.r * .12, mini.r * .16, 0, 6.29); ctx.fill();
    ctx.restore();
    if (counting.has(st)) {
      ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(px, py, mini.r + 2.5, 0, 6.29); ctx.stroke();
    }
    if (st === G.moving) { // live stone: dashed amber ring
      ctx.save(); ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(px, py, mini.r + 3.5, 0, 6.29); ctx.stroke(); ctx.restore();
    }
  }
  ctx.restore();
}
function drawRings() {
  for (const r of G.rings) {
    ctx.lineCap = 'round';
    // Broken shock arcs, not a closed bubble ring: gaps toward the
    // shooter's entry side sell a contact flash, not a magnifier.
    for (const [wd, col] of [[5, 'rgba(8,28,56,' + (r.life * .30) + ')'],
        [2.6, r.team === 'amber' ? 'rgba(255,220,150,' + (r.life * .9) + ')'
          : 'rgba(150,235,255,' + (r.life * .9) + ')']]) {
      ctx.strokeStyle = col; ctx.lineWidth = wd;
      for (const [a0, a1] of [[-2.4, -1.1], [.15, 1.15], [2.2, 3.3]]) {
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r, a0, a1); ctx.stroke();
      }
    }
    // Impact starburst while the ring is fresh.
    if (r.life > .72) {
      // Ice shards kicked off the contact point: irregular lengths
      // and angles, denser toward the struck stone's exit side.
      ctx.lineCap = 'round';
      ctx.fillStyle = 'rgba(255,214,140,' + (r.life * .55) + ')';
      ctx.beginPath(); ctx.arc(r.x, r.y, 15 * r.life, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,' + (r.life * .95) + ')';
      ctx.beginPath(); ctx.arc(r.x, r.y, 4 * r.life, 0, 6.29); ctx.fill();
      for (let i = 0; i < 5; i++) {
        const a = i * 1.88 + .5 + ((i * 37) % 10) * .06;
        const r0 = 15 + (i % 3) * 4, len = (19 + ((i * 53) % 9)) * r.life;
        ctx.strokeStyle = 'rgba(235,248,255,' + (r.life * .85) + ')';
        ctx.lineWidth = i % 3 ? 2.2 : 3.4;
        ctx.beginPath();
        ctx.moveTo(r.x + Math.cos(a) * r0, r.y + Math.sin(a) * r0);
        ctx.lineTo(r.x + Math.cos(a) * (r0 + len), r.y + Math.sin(a) * (r0 + len)); ctx.stroke();
        ctx.fillStyle = 'rgba(225,246,255,' + (r.life * .9) + ')';
        ctx.beginPath();
        ctx.arc(r.x + Math.cos(a + .22) * (r0 + len + 4), r.y + Math.sin(a + .22) * (r0 + len + 4), 1.2 + (i % 3) * .7, 0, 6.29);
        ctx.fill();
      }
    }
  }
}

// ---------- HUD + panels ----------
function button(id, x, y, w, h, label, active = false, color = null, size = 15) {
  G.buttons.push({ id, x, y, w, h });
  ctx.save();
  if (active) { ctx.shadowColor = color || '#ffb347'; ctx.shadowBlur = 16; }
  const g = ctx.createLinearGradient(x, y, x, y + h);
  if (active) { g.addColorStop(0, '#ffd98a'); g.addColorStop(.5, color || '#ffb347'); g.addColorStop(1, '#f08c1e'); }
  else { g.addColorStop(0, 'rgba(44,78,132,.95)'); g.addColorStop(1, 'rgba(20,44,84,.95)'); }
  ctx.fillStyle = g; rr(x, y, w, h, 9); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = active ? '#fff6e0' : 'rgba(160,210,250,.55)'; ctx.lineWidth = 1.4;
  rr(x, y, w, h, 9); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.28)'; rr(x + 3, y + 3, w - 6, h * .32, 6); ctx.fill();
  text(label, x + w / 2, y + h / 2 + 1, size, active ? '#2a1a05' : INK, 'center', 'bold', 'Arial');
}
function meter(x, y, w, h, frac, color, label, value, endColor = '#ffffff') {
  // (tick marks drawn after the track, below)
  text(label, x, y - 11, 13, MUT, 'left', 'bold', 'Arial');
  text(value, x + w, y - 11, 13, INK, 'right', 'bold', 'Arial');
  ctx.fillStyle = 'rgba(16,34,70,.95)'; rr(x, y, w, h, h / 2); ctx.fill();
  if (frac > 0) {
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, color); g.addColorStop(1, endColor);
    ctx.fillStyle = g; rr(x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(150,200,245,.5)'; rr(x, y, w, h, h / 2); ctx.stroke();
  if (h >= 24) for (let i = 1; i < 10; i++) {
    ctx.fillStyle = 'rgba(80,40,0,.38)';
    ctx.fillRect(x + w * i / 10 - 1, y + 4, 2, h - 8);
  }
}
function drawTopBar() {
  // Broadcast scorebug: one strip carries end, score, hammer, counting,
  // stones left and lanterns lit. No side dashboards.
  const g = ctx.createLinearGradient(0, 0, 0, 72);
  g.addColorStop(0, '#0a1c40'); g.addColorStop(1, '#06122c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 72);
  for (const [hue, al] of [[150, .8], [272, .55]]) {
    ctx.strokeStyle = 'hsla(' + hue + ',92%,66%,' + al + ')'; ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 40) {
      const y = 70 + Math.sin(x / 150 + hue + G.t * .4) * 2.4;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const lg = ctx.createRadialGradient(34, 34, 2, 34, 34, 28);
  lg.addColorStop(0, 'rgba(255,190,90,.95)'); lg.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(34, 34, 28, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffedbe'; ctx.beginPath(); ctx.ellipse(34, 34, 11, 12, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#12263f'; rr(27, 19, 14, 5, 2); ctx.fill(); rr(27, 44, 14, 5, 2); ctx.fill();
  ctx.strokeStyle = 'rgba(14,30,54,.9)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(34, 34, 11, 12, 0, 0, 6.29); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(34, 34, 4.4, 12, 0, 0, 6.29); ctx.stroke();
  text('CALL IT', 50, 26, 28, '#ffe2ae', 'left');
  text('IN THE DARK', 51, 53, 14.5, '#ffd98a', 'left', 'bold', 'Arial');
  // Scorebug body.
  const bx = 248, bw = 786;
  ctx.fillStyle = 'rgba(13,32,68,.97)'; rr(bx, 6, bw, 60, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(170,220,255,.75)'; ctx.lineWidth = 1.8; rr(bx, 6, bw, 60, 12); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.08)'; rr(bx + 4, 9, bw - 8, 26, 9); ctx.fill();
  const seg = (x) => { ctx.strokeStyle = 'rgba(160,210,250,.4)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, 13); ctx.lineTo(x, 59); ctx.stroke(); };
  text(G.end > 4 ? 'EXTRA' : 'END ' + G.end + '/4', bx + 18, 31, 28, INK, 'left');
  seg(bx + 128);
  ctx.fillStyle = '#829db6'; ctx.beginPath(); ctx.arc(bx + 152, 30, 12, 0, 6.29); ctx.fill();
  ctx.strokeStyle = AMBER; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(bx + 152, 30, 11, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = 'rgba(6,18,38,.9)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(bx + 152, 30, 12, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = '#a9c6dc'; ctx.lineWidth = 2.4; ctx.lineCap='round'; ctx.beginPath(); ctx.moveTo(bx + 152, 26); ctx.lineTo(bx + 152, 32); ctx.stroke();
  ctx.fillStyle = '#31465e'; ctx.beginPath(); ctx.arc(bx + 152, 33, 2.6, 0, 6.29); ctx.fill();
  ctx.fillStyle = AMBER; rr(bx + 145, 22.6, 14, 5, 2.4); ctx.fill();
  text('AMBER ' + G.score.amber, bx + 172, 31, 30, AMBER, 'left');
  text('—', bx + 332, 30, 22, MUT, 'center');
  text(G.score.cyan + ' CYAN', bx + 358, 31, 30, CYAN, 'left');
  ctx.fillStyle = '#829db6'; ctx.beginPath(); ctx.arc(bx + 508, 30, 12, 0, 6.29); ctx.fill();
  ctx.strokeStyle = CYAN; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(bx + 508, 30, 11, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = 'rgba(6,18,38,.9)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(bx + 508, 30, 12, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = '#a9c6dc'; ctx.lineWidth = 2.4; ctx.lineCap='round'; ctx.beginPath(); ctx.moveTo(bx + 508, 26); ctx.lineTo(bx + 508, 32); ctx.stroke();
  ctx.fillStyle = '#31465e'; ctx.beginPath(); ctx.arc(bx + 508, 33, 2.6, 0, 6.29); ctx.fill();
  ctx.fillStyle = CYAN; rr(bx + 501, 22.6, 14, 5, 2.4); ctx.fill();
  seg(bx + 532);
  // Lantern row: the LAST LIGHT hook, always on screen. Lit
  // lanterns burn amber, dead ones are cold outlines.
  const litNowV = litNow();
  text(lastLightNow()
    ? 'LAST LIGHT!' : G.relit > 0 ? 'LANTERNS +' + G.relit + ' RELIT' : 'LANTERNS', bx + 548, 21, 11,
    lastLightNow() ? '#ffd98a' : MUT, 'left', 'bold', 'Arial');
  for (let i = 0; i < 8; i++) {
    const px = bx + 552 + i * 22, py = 44, lit = i < litNowV;
    if (lit) {
      const og = ctx.createRadialGradient(px, py, 1, px, py, 15);
      og.addColorStop(0, 'rgba(255,196,96,.9)'); og.addColorStop(1, 'rgba(255,196,96,0)');
      ctx.fillStyle = og; ctx.beginPath(); ctx.arc(px, py, 15, 0, 6.29); ctx.fill();
    }
    const iw = lit ? 9.4 : 8.2, ih = lit ? 10.4 : 9.4;
    ctx.fillStyle = lit ? '#ffedbe' : 'rgba(74,100,136,.92)';
    ctx.beginPath(); ctx.ellipse(px, py, iw, ih, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = lit ? 'rgba(14,30,54,.9)' : 'rgba(190,220,248,.88)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(px, py, iw, ih, 0, 0, 6.29); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(px, py, iw * .4, ih, 0, 0, 6.29); ctx.stroke();
    ctx.fillStyle = lit ? '#12263f' : 'rgba(140,175,215,.85)';
    rr(px - iw * .58, py - ih - 2.6, iw * 1.16, 3.4, 1.4); ctx.fill();
    rr(px - iw * .58, py + ih - .8, iw * 1.16, 3.4, 1.4); ctx.fill();
  }
  text(litNowV + '/8 lit', bx + 724, 37, 16, litNowV <= 1 ? '#ffd98a' : MUT,
    'left', 'bold', 'Arial');
  // Sub-line: hammer / counting / stones left.
  const sc = scoreEnd(G.stones, HOUSE);
  const sub = G.state === 'matchEnd' ? 'FINAL · ALL 8 LANTERNS RELIT'
    : 'HAMMER ' + (G.hammer === 'amber' ? 'YOU' : 'SANNA') +
    '   ·   ' + (G.state === 'title' ? '4 ENDS · 8 STONES EACH' : sc.scorer ? 'COUNTING ' + (sc.scorer === 'amber' ? 'AMBER ' : 'CYAN ') + sc.points
                            : 'NOBODY COUNTING');
  text(sub, bx + 18, 54, 15, '#cfe6ff', 'left', 'bold', 'Arial');
  const turn = G.state === 'title' ? 'MATCH READY'
    : G.state === 'aim' ? 'YOUR CALL'
    : G.state === 'cpu' ? 'SANNA CALLS'
    : G.state === 'moving' ? (G.thrown >= 15 ? 'HAMMER STONE' : 'STONE LIVE')
    : G.state === 'matchEnd' ? 'MATCH OVER' : 'END SCORED';
  text(turn, 1258, 28, 23, '#ffe2ae', 'right');
  text('Stone ' + Math.min(G.thrown + 1, 16) + ' of 16 · Sanna: ' + DIFF[G.difficulty].label, 1258, 53, 13, MUT, 'right', 'normal', 'Arial');
}
function fitText(str, x, y, maxW, size, color, align = 'left') {
  let sz = size;
  ctx.font = 'bold ' + sz + 'px Arial,sans-serif';
  while (ctx.measureText(str).width > maxW && sz > 12) {
    sz -= 1; ctx.font = 'bold ' + sz + 'px Arial,sans-serif';
  }
  text(str, x, y, sz, color, align, 'bold', 'Arial');
}
function endTableStrip(x, y) {
  // Broadcast end-by-end strip for settlement stages.
  const cw = 62, rh = 30;
  ['END', '1', '2', '3', '4', 'EXT'].forEach((hd, i) =>
    text(hd, x + i * cw + cw / 2, y, 12, MUT, 'center', 'bold', 'Arial'));
  [['AMBER', 'amber', AMBER], ['CYAN', 'cyan', CYAN]].forEach(([lab, team, col], r) => {
    const yy = y + 22 + r * rh;
    ctx.fillStyle = r ? 'rgba(55,213,245,.14)' : 'rgba(255,171,46,.16)';
    rr(x - 4, yy - 13, cw * 6 + 8, rh - 4, 7); ctx.fill();
    text(lab, x + cw / 2, yy, 13, col, 'center', 'bold', 'Arial');
    for (let e = 0; e < 5; e++)
      text(e === 4 && G.ends.length > 4
        ? String(G.ends.slice(4).reduce((a, en) => a + en[team], 0))
        : G.ends[e] ? String(G.ends[e][team]) : '–',
        x + (e + 1) * cw + cw / 2, yy, 17, INK, 'center');
  });
}
function drawStageBar() {
  // Stage-specific bottom UI: each phase shows only its own controls.
  ctx.save(); ctx.shadowColor = 'rgba(6,24,56,.5)'; ctx.shadowBlur = 16;
  ctx.fillStyle = 'rgba(5,14,36,.97)'; rr(12, 698, 1256, 92, 14); ctx.fill(); ctx.restore();
  ctx.strokeStyle = 'rgba(150,215,255,.5)'; ctx.lineWidth = 1.5; rr(12, 698, 1256, 92, 14); ctx.stroke();
  if (G.state === 'aim' || G.state === 'cpu') {
    text(G.state === 'cpu' ? 'SANNA CALLS' : lastLightNow() ? 'LAST LIGHT — YOUR SKIP CALLS IN THE DARK' : 'YOUR SKIP CALLS — THE LANTERNS ARE DYING',
      28, 716, 12, MUT, 'left', 'bold', 'Arial');
    [['guard', 'GUARD', 'protect', 1], ['draw', 'DRAW', 'to the button', 2],
     ['freeze', 'FREEZE', 'touch theirs', 3], ['takeout', 'TAKEOUT', 'remove it', 4]]
      .forEach(([id, lab, sub, num], i) => {
        const bx = 28 + i * 122;
        const active = (G.state === 'cpu' && G.cpuPlan ? G.cpuPlan.type : G.shotType) === id;
        button('shot:' + id, bx, 728, 114, 46, '', active, null, 15);
        ctx.fillStyle = active ? 'rgba(42,26,5,.85)' : 'rgba(255,255,255,.16)';
        ctx.beginPath(); ctx.arc(bx + 16, 741, 9, 0, 6.29); ctx.fill();
        text(String(num), bx + 16, 742, 11, active ? '#ffd98a' : INK, 'center', 'bold', 'Arial');
        text(lab, bx + 64, 752, 18, active ? '#2a1a05' : INK, 'center', 'bold', 'Arial');
        text(sub, bx + 64, 768, 10.5, active ? 'rgba(42,26,5,.7)' : 'rgba(157,184,216,.75)', 'center', 'normal', 'Arial');
      });
    // Call headline + Sanna's line, centre stage.
    fitText('“' + G.called + '”', 532, 722, 400, 27, '#ffe9c4');
    fitText(G.sanna, 532, 739, 400, 13, MUT);
    const powerShown = G.state === 'cpu' && G.cpuPlan ? G.cpuPlan.intendedPower : G.power;
    meter(532, 768, 400, 15, powerShown / 100, '#ff8a3d', 'POWER · ' + (G.aimOutcome || 'release at the white mark'),
      Math.round(powerShown) + '%', '#ffd9a8');
    if (G.suggestedPower && G.state === 'aim') {
      const txp = 532 + 400 * G.suggestedPower / 100;
      ctx.fillStyle = '#ffffff'; ctx.beginPath();
      ctx.moveTo(txp, 762); ctx.lineTo(txp + 6, 768); ctx.lineTo(txp, 774); ctx.lineTo(txp - 6, 768); ctx.closePath(); ctx.fill();
      ctx.fillRect(txp - 1, 768, 2, 15);
    }
    const curlShown = G.state === 'cpu' && G.cpuPlan ? G.cpuPlan.curl : G.curl;
    text('CURL (A/D)', 960, 716, 12, MUT, 'left', 'bold', 'Arial');
    text(curlShown < -.05 ? '◀ left ' + Math.round(-curlShown * 100) + '%'
      : curlShown > .05 ? 'right ' + Math.round(curlShown * 100) + '% ▶' : 'straight',
      1252, 716, 12.5, INK, 'right', 'bold', 'Arial');
    ctx.fillStyle = 'rgba(16,34,70,.95)'; rr(960, 728, 292, 18, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(150,215,255,.55)'; ctx.lineWidth = 1.4; rr(960, 728, 292, 18, 9); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(1104, 731, 3, 12);
    const cxp = 1106 + curlShown * 132;
    ctx.fillStyle = 'rgba(55,213,245,.6)';
    ctx.fillRect(Math.min(1106, cxp), 733, Math.abs(cxp - 1106), 8);
    ctx.save(); ctx.shadowColor = CYAN; ctx.shadowBlur = 10;
    ctx.fillStyle = CYAN; ctx.beginPath(); ctx.arc(cxp, 737, 10, 0, 6.29); ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cxp, 737, 10, 0, 6.29); ctx.stroke();
    meter(960, 766, 292, 16, reachWithRelight(G.thrown, G.relit), '#ff8a3d',
      'LIGHT ON YOUR LINE', Math.round(reachWithRelight(G.thrown, G.relit) * 100) + '%', '#ffe9a8');
  } else if (G.state === 'moving') {
    const mine = G.thrownBy === 'amber';
    // Phase truth: once the takeout lands and a lantern relights,
    // the bar celebrates the made call instead of still shouting
    // SWEEP at sweepers who have eased off at the hog line.
    const relitMoment = mine && G.banner === 'A LANTERN RELIGHTS' && G.bannerT > 0;
    text(!mine ? 'SANNA THREW' : relitMoment ? 'CALL MADE!' : 'SWEEP!',
      28, 738, relitMoment ? 40 : 44, mine ? '#ffb347' : CYAN, 'left');
    text(!mine ? 'her sweepers are on it…'
              : relitMoment ? 'takeout made — a lantern relights'
              : 'hold SPACE — carry it farther, straighter',
      30, 772, 14, MUT, 'left', 'bold', 'Arial');
    meter(430, 732, 520, 32, relitMoment ? litNow() / 8 : G.sweep, '#ffb347',
      relitMoment ? 'LANTERN RELIT — LIGHT EARNED BACK'
        : lastLightNow() ? 'SWEEP — PAINT THE LIGHT BACK' : 'SWEEP',
      relitMoment ? litNow() + '/8 lit' : Math.round(G.sweep * 100) + '%', '#ffcf7a');
    text(relitMoment ? 'Stone live — Sanna throws next, hammer still yours'
         : G.callSnap && mine ? 'CALL: ' + G.callSnap.type.toUpperCase() + (lastLightNow() ? ' — in the dark' : '') +
           (litNow() < 8 ? '   ·   MAKE IT → RELIGHT 1 LANTERN' : '')
         : G.lastResult || '', 430, 778, 14, '#ffe9c4', 'left', 'bold', 'Arial');
    const bd = G.moving ? Math.hypot(G.moving.x - HOUSE.x, G.moving.y - HOUSE.y) / 89.6 : 0;
    const bs = G.moving ? Math.hypot(G.moving.vx, G.moving.vy) / 89.6 : 0;
    text('TO THE BUTTON', 986, 722, 11.5, MUT, 'left', 'bold', 'Arial');
    text(bd.toFixed(1) + ' m', 986, 748, 30, '#ffe9c4', 'left');
    text(bs.toFixed(1) + ' m/s', 1252, 748, 20, CYAN, 'right');
    fitText(lastLightNow() ? 'LAST STONE — win it in the dark'
         : litNow() + ' lanterns still burning',
      986, 776, 266, 15, lastLightNow() ? '#ffd98a' : MUT);
  } else if (G.state === 'title') {
    text('SANNA LEVEL', 28, 722, 12, MUT, 'left', 'bold', 'Arial');
    ['casual', 'club', 'skip'].forEach((d, i) =>
      button('diff:' + d, 28 + i * 108, 734, 100, 40, DIFF[d].label,
        G.difficulty === d, '#ffb347', 14));
    fitText('CALL IT IN THE DARK: a lantern dies every two stones — a made call relights one.',
      372, 730, 560, 16, '#ffe9c4');
    text('1–4 call · Q/E aim · A/D curl · hold charge · SPACE sweep · Shift free aim · Esc cancel',
      372, 758, 13.5, MUT, 'left', 'bold', 'Arial');
    button('sound', 1056, 722, 96, 38, G.sound ? 'SOUND ON' : 'SOUND OFF', !G.sound, '#ffb347', 12);
    button('restart', 1160, 722, 96, 38, 'RESTART', false, null, 12);
  } else { // endScore / matchEnd: settlement table, no aim controls
    endTableStrip(36, 716);
    const win = G.finalResult && G.finalResult.win;
    fitText(G.state === 'matchEnd'
      ? 'ALL 8 LANTERNS RELIT' + (G.callsTried ? ' · ' + G.callsMade + '/' + G.callsTried + ' CALLS MADE' : '')
      : 'END ' + G.end + ' SCORED', 520, 730, 420, 30, '#ffe9c4');
    text((G.state === 'matchEnd' ? 'the lake relights · ' : '') + G.sanna,
      520, 764, 14, MUT, 'left', 'bold', 'Arial');
    button('sound', 1056, 722, 96, 38, G.sound ? 'SOUND ON' : 'SOUND OFF', !G.sound, '#ffb347', 12);
    button('restart', 1160, 722, 96, 38, 'RESTART', false, null, 12);
  }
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
    vx: Math.cos(angle) * (20 + power * 1.7), vy: Math.sin(angle) * (20 + power * 1.7) };
  ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.clip();
  let hit = null, hitSpeed = 0, sweep = 0;
  // LAST LIGHT: the preview line dies with the lanterns. Reach is a
  // fraction of the simulated path; beyond it the ice is dark and
  // only the called-target ring (drawn below) stays lit.
  const reach = plan ? 1 : reachWithRelight(G.thrown, G.relit);
  const pathPts = [];
  for (let i = 0; i < 2880; i++) {
    sweep += (sweepTarget - sweep) * Math.min(1, (1 / 240) * 3.2);
    stepStone(sim, 1 / 240, { friction: FRICTION, sweep });
    if (i % 5 === 0) pathPts.push({ x: sim.x, y: sim.y });
    for (const st of G.stones)
      if (Math.hypot(st.x - sim.x, st.y - sim.y) < STONE_R * 2) { hit = st; hitSpeed = Math.hypot(sim.vx, sim.vy); break; }
    if (hit || Math.hypot(sim.vx, sim.vy) < 3) break;
  }
  ctx.globalAlpha = 1;
  // Reach is a fraction of travel distance, not of sample count:
  // samples bunch up as the stone slows, so counting them would
  // keep the line lit almost to the house and hide the mechanic.
  let totalDist = 0; const cumDist = pathPts.map((pt, i) => {
    if (i) totalDist += Math.hypot(pt.x - pathPts[i - 1].x, pt.y - pathPts[i - 1].y);
    return totalDist;
  });
  let litDots = pathPts.findIndex((pt, i) => cumDist[i] > totalDist * reach);
  if (litDots < 0) litDots = pathPts.length;
  litDots = Math.max(2, litDots);
  // Broadcast dotted preview: bright dots where lantern light
  // reaches, fading as it dies. Dots read as a curling line at
  // thumbnail size; a solid beam reads as a laser.
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const beamCol = G.state === 'cpu' ? '55,213,245' : '255,171,46';
  const litDist = totalDist * reach;
  const dotAt = (dist) => {
    let i = cumDist.findIndex((d) => d >= dist);
    if (i < 0) i = pathPts.length - 1;
    if (i === 0) return pathPts[0];
    const d0 = cumDist[i - 1], d1 = cumDist[i] || d0 + 1;
    const f = (dist - d0) / Math.max(1, d1 - d0);
    return { x: pathPts[i - 1].x + (pathPts[i].x - pathPts[i - 1].x) * f,
             y: pathPts[i - 1].y + (pathPts[i].y - pathPts[i - 1].y) * f };
  };
  // Soft glow ribbon under the lit dots only.
  if (litDots > 2) {
    ctx.strokeStyle = 'rgba(' + beamCol + ',.16)'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(pathPts[0].x, pathPts[0].y);
    for (let i = 1; i < litDots; i++) ctx.lineTo(pathPts[i].x, pathPts[i].y);
    ctx.stroke();
  }
  for (let dist = 48; dist < litDist; dist += 23) {
    const pt = dotAt(dist), f = dist / Math.max(1, litDist);
    const r = 6.9 - f * 2.1, a = reach >= 1 ? .97 - f * .20 : 1 - f * .44;
    ctx.fillStyle = 'rgba(8,26,52,' + (a * .85).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r + 1.6, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(' + beamCol + ',' + a.toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,248,230,' + (a * .85).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r * .22, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (reach < 1 && pathPts.length > litDots + 1) {
    // In the dark the line is only a guess: faint dotted continuation
    // to the called ring, so the freeze/takeout intent stays readable
    // while the solid beam still dies where the light ends.
    for (let dist = litDist + 18; dist < totalDist; dist += 20) {
      const pt = dotAt(dist);
      // Decay hard past the light edge: at thumbnail size the dark
      // stretch must read as a guess, not as more lit line. Alpha
      // and radius both fall with distance into the dark.
      const df = (dist - litDist) / Math.max(1, totalDist - litDist);
      const da = .84 - df * .34;
      ctx.strokeStyle = 'rgba(10,30,58,' + (da * .8).toFixed(3) + ')'; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 5.9 - df * 1.8, 0, 6.29); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,205,130,' + da.toFixed(3) + ')'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 5.9 - df * 1.8, 0, 6.29); ctx.stroke();
      ctx.fillStyle = 'rgba(255,205,130,' + (da * .85).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 1.6, 0, 6.29); ctx.fill();
    }
  }
  if (reach < 1 && pathPts.length > litDots) {
    const edge = pathPts[Math.min(litDots, pathPts.length - 1)];
    ctx.save(); ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(255,217,138,.85)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(edge.x, edge.y, 15, 0, 6.29); ctx.stroke();
    const flare = ctx.createRadialGradient(edge.x, edge.y, 1, edge.x, edge.y, 18);
    flare.addColorStop(0, 'rgba(255,230,170,.34)');
    flare.addColorStop(.4, 'rgba(255,190,90,.14)');
    flare.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = flare; ctx.beginPath(); ctx.arc(edge.x, edge.y, 18, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,205,.85)'; ctx.beginPath(); ctx.arc(edge.x, edge.y, 3.6, 0, 6.29); ctx.fill(); ctx.restore();
    G.lightEdge = { x: edge.x, y: edge.y };
  }
  const touching = hit && hitSpeed < 40; // freeze kiss, not an impact
  const rx = hit && !touching ? hit.x : sim.x, ry = hit && !touching ? hit.y : sim.y;
  const hogged = !hit && ry + STONE_R > FAR_HOG;
  const out = !hit && (ry + STONE_R < BACK_LINE ||
    rx + STONE_R < SHEET.x || rx - STONE_R > SHEET.x + SHEET.w);
  const bad = (hit && !touching) || hogged || out;
  if (!G.calledTarget || G.state !== 'aim') {
    ctx.strokeStyle = bad ? '#ff5a4d' : (G.state === 'cpu' ? CYAN : AMBER);
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(rx, ry, STONE_R + 5 + Math.sin(G.t * 5) * 2, 0, 6.29); ctx.stroke();
  }
  if (reach >= 0.9 && (!hit || touching)) { // ghost dies with the light
    ctx.save(); ctx.setLineDash([6, 5]); ctx.lineWidth = 3;
    ctx.strokeStyle = G.state === 'cpu' ? CYAN : AMBER;
    ctx.fillStyle = G.state === 'cpu' ? 'rgba(95,227,255,.07)' : 'rgba(255,179,71,.07)';
    ctx.beginPath(); ctx.arc(rx, ry, STONE_R, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]); ctx.beginPath(); ctx.arc(rx, ry, 4, 0, 6.29); ctx.fill(); ctx.restore();
  }
  if (G.state === 'aim' && G.calledTarget) {
    const tp = G.calledTarget, pr = STONE_R + 4 + Math.sin(G.t * 5) * 1.5;
    ctx.save(); ctx.setLineDash([11, 7]); ctx.strokeStyle = 'rgba(8,26,52,.85)'; ctx.lineWidth = 5.6;
    ctx.beginPath(); ctx.arc(tp.x, tp.y, pr, 0, 6.29); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,190,80,.78)'; ctx.lineWidth = 3.2;
    ctx.fillStyle = 'rgba(255,171,46,.05)';
    ctx.beginPath(); ctx.arc(tp.x, tp.y, pr, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = 'rgba(255,217,138,.9)';
    ctx.beginPath(); ctx.arc(tp.x, tp.y, 3.6, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  G.aimOutcome = hogged ? 'short — hogged, removed'
    : out ? 'through the house — out'
    : hit && !touching ? 'impact on their stone'
    : 'rests ' + (Math.hypot(rx - HOUSE.x, ry - HOUSE.y) / 89.6).toFixed(1) + ' m from the button';
  const label = reach < 0.72 && !plan ? (lastLightNow() ? 'LAST LIGHT — TRUST THE CALL' : 'PREVIEW FADING')
    : hit && !touching ? 'IMPACT' : hogged ? 'HOGGED — REMOVED'
    : out ? 'OUT OF PLAY' : plan ? 'HER LINE' : touching || G.shotType === 'freeze' ? 'FREEZE HERE' : 'RESTS HERE';
  const lw = label.length * 8.8 + 20;
  // Near the house, park the label left of the ghost so counting stones
  // cannot cover it; drawn after the stones in draw().
  const freezeLab = label === 'FREEZE HERE';
  const lx = freezeLab ? Math.max(SHEET.x + 8, rx - lw - 54)
    : Math.max(SHEET.x + 8, Math.min(SHEET.x + SHEET.w - lw - 8, rx - lw / 2));
  const ly = freezeLab ? Math.max(SHEET.y + 8, ry - 64)
    : Math.max(SHEET.y + 8, ry - STONE_R - 32);
  G.aimGhost = (reach >= 0.9 && (!hit || touching)) ? { x: rx, y: ry, team: G.state === 'cpu' ? 'cyan' : 'amber' } : null;
  // FREEZE HERE would sit on the counting stones; the call bar and
  // the green target ring already say it, so only warn-labels draw.
  G.aimLabel = (label === 'FREEZE HERE' || label === 'RESTS HERE') ? null
    : { label, lx, ly, lw, col: bad ? '#ff8a7d' : '#ffe9c4' };
  ctx.restore();
  drawThrower(G.state === 'cpu' ? 'cyan' : 'amber');
  drawStone({ team: G.state === 'cpu' ? 'cyan' : 'amber', x: HACK.x, y: HACK.y,
              r: STONE_R, spin: -(G.curl || 0) * .55 });
}

function drawThrower(team) {
  // Delivery lunge, three-quarter side view: hips high and back,
  // chest over the slider knee, trailing toe in the hack, throwing
  // arm long and low to the handle, balance broom planted behind.
  const col = team === 'amber' ? AMBER : CYAN;
  const x = HACK.x - 94, feet = HACK.y + 30;
  ctx.save(); ctx.translate(x + 44, feet); ctx.scale(.90, .90); ctx.translate(-(x + 44), -feet);
  ctx.fillStyle = 'rgba(18,64,112,.36)';
  ctx.beginPath(); ctx.ellipse(x + 34, feet + 5, 72, 9, 0, 0, 6.29); ctx.fill();
  ctx.lineCap = 'round';
  // Balance broom: pad behind-left, shaft to the rear hand.
  ctx.strokeStyle = 'rgba(190,225,252,.92)'; ctx.lineWidth = 4.5;
  ctx.beginPath(); ctx.moveTo(x - 38, feet - 4); ctx.lineTo(x - 2, feet - 94); ctx.stroke();
  ctx.save(); ctx.translate(x - 36, feet - 3); ctx.rotate(.06);
  ctx.fillStyle = '#16263e'; rr(-19, -6, 38, 11, 5); ctx.fill();
  ctx.fillStyle = col; rr(-19, -2.6, 38, 3.6, 1.8); ctx.fill();
  ctx.fillStyle = 'rgba(235,248,255,.7)'; rr(-17, 3.6, 34, 2.2, 1.1); ctx.fill();
  ctx.restore();
  // Low delivery lunge toward the stone: hips sat back, chest and
  // head driven forward over the slider leg, trailing leg long
  // behind. (An upright torso beside the stone read as standing
  // with a broom, not delivering.)
  ctx.strokeStyle = '#2c4a6e'; ctx.lineWidth = 14;
  // Trailing leg: hip back to toe far behind.
  ctx.beginPath(); ctx.moveTo(x + 22, feet - 84); ctx.lineTo(x + 2, feet - 46); ctx.lineTo(x - 18, feet - 6); ctx.stroke();
  ctx.strokeStyle = '#3d628c';
  // Slider leg: thigh forward, shin down to the sliding foot.
  ctx.beginPath(); ctx.moveTo(x + 30, feet - 84); ctx.lineTo(x + 78, feet - 52); ctx.lineTo(x + 86, feet - 7); ctx.stroke();
  ctx.fillStyle = '#0e1a2e';
  ctx.beginPath(); ctx.ellipse(x + 88, feet - 4, 13, 5, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x - 16, feet - 4, 12, 5, -.2, 0, 6.29); ctx.fill();
  // Torso on a strong diagonal: hips low-back, shoulders forward.
  const tjg = ctx.createLinearGradient(x, feet - 118, x, feet - 48);
  if (team === 'amber') { tjg.addColorStop(0, '#ffb347'); tjg.addColorStop(1, '#c46a10'); }
  else { tjg.addColorStop(0, '#4fd2f2'); tjg.addColorStop(1, '#14708f'); }
  ctx.fillStyle = tjg; ctx.beginPath();
  ctx.moveTo(x + 14, feet - 76);
  ctx.lineTo(x + 40, feet - 136);
  ctx.quadraticCurveTo(x + 56, feet - 144, x + 68, feet - 126);
  ctx.lineTo(x + 40, feet - 74);
  ctx.quadraticCurveTo(x + 24, feet - 66, x + 8, feet - 76);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(10,24,48,.7)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(10,26,48,.85)';
  ctx.beginPath();
  ctx.moveTo(x + 24, feet - 104); ctx.lineTo(x + 60, feet - 118);
  ctx.lineTo(x + 56, feet - 104); ctx.lineTo(x + 22, feet - 90);
  ctx.closePath(); ctx.fill();
  // Back (upper-left of the diagonal torso) darker, chest
  // (lower-right, facing the house) lighter.
  ctx.fillStyle = 'rgba(6,18,38,.42)';
  ctx.beginPath();
  ctx.moveTo(x + 8, feet - 150); ctx.lineTo(x + 44, feet - 150);
  ctx.lineTo(x + 30, feet - 60); ctx.lineTo(x + 4, feet - 60);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,246,230,.18)';
  ctx.beginPath();
  ctx.moveTo(x + 52, feet - 150); ctx.lineTo(x + 78, feet - 150);
  ctx.lineTo(x + 52, feet - 60); ctx.lineTo(x + 34, feet - 60);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // Zipper along the chest edge + badge.
  ctx.strokeStyle = 'rgba(8,20,40,.9)'; ctx.lineWidth = 2.8;
  ctx.beginPath(); ctx.moveTo(x + 60, feet - 128); ctx.lineTo(x + 38, feet - 78); ctx.stroke();
  ctx.strokeStyle = 'rgba(240,248,255,.7)'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(x + 60, feet - 128); ctx.lineTo(x + 38, feet - 78); ctx.stroke();
  ctx.fillStyle = '#f4f8fc';
  ctx.beginPath(); ctx.arc(x + 52, feet - 112, 4.8, 0, 6.29); ctx.fill();
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(x + 52, feet - 112, 2.4, 0, 6.29); ctx.fill();
  // Rear arm back to the balance broom; throwing arm long and low
  // down-forward to the handle.
  ctx.strokeStyle = team === 'amber' ? '#d9821e' : '#1d86a8'; ctx.lineWidth = 8.5;
  ctx.beginPath(); ctx.moveTo(x + 50, feet - 124);
  ctx.lineTo(x + 22, feet - 112); ctx.lineTo(x - 2, feet - 94); ctx.stroke();
  for (const [wd, col2] of [[11, 'rgba(8,24,44,.92)'],
                            [7.5, team === 'amber' ? '#ffb347' : '#4fd2f2']]) {
    ctx.strokeStyle = col2; ctx.lineWidth = wd;
    ctx.beginPath(); ctx.moveTo(x + 60, feet - 116);
    ctx.lineTo(x + 84, feet - 86); ctx.lineTo(HACK.x - 8, HACK.y - 12); ctx.stroke();
  }
  ctx.fillStyle = '#14263f';
  ctx.beginPath(); ctx.arc(x - 2, feet - 94, 5.5, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(HACK.x - 9, HACK.y - 12, 5.5, 0, 6.29); ctx.fill();
  // Head ahead of the shoulders, eyes toward the house.
  const hx = x + 60, hy = feet - 144;
  ctx.strokeStyle = '#d99a68'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(x + 54, feet - 132); ctx.lineTo(hx, hy + 10); ctx.stroke();
  // Profile facing the house (+x): nose/brim/eye that way.
  drawProfileHead(hx, hy, 13.5, 1, col);
  ctx.restore();
}

function drawDarkness(scale = 1) {
  // LAST LIGHT: the sheet darkens as lanterns die. The house sits in
  // a spotlight pool (transparent centre, night at the edges) and a
  // smaller pool rides the moving stone, so the decision area stays
  // readable at thumbnail size while the far ice falls into night.
  // Title and match-end relight fully.
  if (G.state === 'matchEnd') {
    // All eight relit: warm wash over the sheet so the result shot
    // visibly contrasts with the one-lantern hero darkness.
    ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.clip();
    const ng = ctx.createRadialGradient(HOUSE.x, HOUSE.y, 190, HOUSE.x, 400, 780);
    ng.addColorStop(0, 'rgba(5,16,46,' + (.20 * scale).toFixed(3) + ')');
    ng.addColorStop(.55, 'rgba(5,16,46,' + (.58 * scale).toFixed(3) + ')');
    ng.addColorStop(1, 'rgba(4,12,40,' + (.68 * scale).toFixed(3) + ')');
    ctx.fillStyle = ng; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
    const wg = ctx.createRadialGradient(HOUSE.x, HOUSE.y, 60, HOUSE.x, HOUSE.y, 560);
    wg.addColorStop(0, 'rgba(255,205,120,.06)');
    wg.addColorStop(.55, 'rgba(255,190,100,.10)');
    wg.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.fillStyle = wg; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
    ctx.restore(); return;
  }
  if (G.state === 'title') return;
  const d = darkness(G.end, Math.max(0, G.thrown - G.relit * 2)) * scale;
  if (d <= 0.01) return;
  ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 26); ctx.clip();
  const g = ctx.createRadialGradient(HOUSE.x, HOUSE.y, 168, HOUSE.x, HOUSE.y, 760);
  g.addColorStop(0, 'rgba(3,8,26,' + (d * .07).toFixed(3) + ')');
  g.addColorStop(.24, 'rgba(3,8,26,' + (d * .88).toFixed(3) + ')');
  g.addColorStop(.52, 'rgba(3,8,26,' + Math.min(.86, d * 1.34).toFixed(3) + ')');
  g.addColorStop(1, 'rgba(2,6,20,' + Math.min(.84, d + .24).toFixed(3) + ')');
  ctx.fillStyle = g; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
  // The hack end goes first: a night gradient up from the bottom.
  const bg2 = ctx.createLinearGradient(0, 430, 0, SHEET.y + SHEET.h);
  bg2.addColorStop(0, 'rgba(3,8,26,0)');
  bg2.addColorStop(1, 'rgba(3,8,26,' + Math.min(.42, d * .62).toFixed(3) + ')');
  ctx.fillStyle = bg2; ctx.fillRect(SHEET.x, 430, SHEET.w, SHEET.h);
  // Warm rim where the house spotlight meets the dark.
  const rim = ctx.createRadialGradient(HOUSE.x, HOUSE.y, 230, HOUSE.x, HOUSE.y, 345);
  rim.addColorStop(0, 'rgba(255,196,96,0)');
  rim.addColorStop(.82, 'rgba(255,196,96,' + (d * .16).toFixed(3) + ')');
  rim.addColorStop(1, 'rgba(255,196,96,0)');
  ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 345, 0, 6.29); ctx.fill();
  // Warm spotlight pool on the house itself: the one lit stage.
  const pool = ctx.createRadialGradient(HOUSE.x, HOUSE.y, 20, HOUSE.x, HOUSE.y, 235);
  pool.addColorStop(0, 'rgba(255,214,140,' + (d * .13).toFixed(3) + ')');
  pool.addColorStop(.7, 'rgba(255,196,96,' + (d * .09).toFixed(3) + ')');
  pool.addColorStop(1, 'rgba(255,196,96,0)');
  ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 235, 0, 6.29); ctx.fill();
  // No drawn beam cone: the pool + rim carry the last light.
  if (G.state === 'aim' || G.state === 'cpu') {
    const hg2 = ctx.createRadialGradient(HACK.x, HACK.y, 8, HACK.x, HACK.y, 150);
    hg2.addColorStop(0, 'rgba(255,214,140,' + (d * .5).toFixed(3) + ')');
    hg2.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = hg2; ctx.beginPath(); ctx.arc(HACK.x, HACK.y, 150, 0, 6.29); ctx.fill();
  }
  // Light pool riding the moving stone / swept trail head.
  if (G.moving) {
    const mg = ctx.createRadialGradient(G.moving.x, G.moving.y, 8, G.moving.x, G.moving.y, 165);
    mg.addColorStop(0, 'rgba(255,214,140,' + (d * .42).toFixed(3) + ')');
    mg.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(G.moving.x, G.moving.y, 165, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}

function drawBanner() {
  if (G.bannerT <= 0 || !G.banner) return;
  const a = Math.min(1, G.bannerT / .5);
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(5,14,36,.94)'; rr(862, 600, 348, G.bannerSub ? 66 : 52, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,.9)'; ctx.lineWidth = 2;
  rr(862, 600, 348, G.bannerSub ? 66 : 52, 16); ctx.stroke();
  ctx.fillStyle = '#ffb347'; rr(862, 600, 8, G.bannerSub ? 66 : 52, 4); ctx.fill();
  fitText(G.banner, 1036, G.bannerSub ? 624 : 627, 318, 34, '#ffe2ae', 'center');
  if (G.bannerSub) fitText(G.bannerSub, 1036, 650, 318, 15, INK, 'center');
  ctx.restore();
}
function drawTitle() {
  if (G.state !== 'title') return;
  ctx.fillStyle = 'rgba(4,12,32,.55)'; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
  // String of lanterns sagging across the top of the sheet.
  ctx.strokeStyle = 'rgba(10,28,54,.65)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 250; x <= 1030; x += 20) {
    const y = 92 + Math.sin((x - 250) / 780 * Math.PI) * 34;
    x === 250 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  for (let i = 0; i <= 12; i++) {
    const x = 250 + i * 65, y = 92 + Math.sin(i / 12 * Math.PI) * 34 + 12;
    const warm = true;
    const og = ctx.createRadialGradient(x, y, 1, x, y, 26);
    og.addColorStop(0, warm ? 'rgba(255,190,90,.95)' : 'rgba(105,224,255,.9)');
    og.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(x, y, 26, 0, 6.29); ctx.fill();
    ctx.fillStyle = warm ? '#ffedbe' : '#dcf8ff';
    ctx.beginPath(); ctx.ellipse(x, y, 7, 9.5, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(14,30,54,.85)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(x, y, 7, 9.5, 0, 0, 6.29); ctx.stroke();
  }
  ctx.save(); ctx.shadowColor = 'rgba(6,24,56,.55)'; ctx.shadowBlur = 24;
  ctx.fillStyle = 'rgba(5,16,40,.88)'; rr(352, 82, 576, 94, 18); ctx.fill(); ctx.restore();
  ctx.strokeStyle = 'rgba(255,210,140,.85)'; ctx.lineWidth = 2; rr(352, 82, 576, 94, 18); ctx.stroke();
  fitText('CALL IT IN THE DARK', 640, 122, 540, 44, '#ffe2ae', 'center');
  text('THE LIGHT DIES EVERY TWO STONES', 640, 160, 17, '#ffd98a', 'center', 'bold', 'Arial');
  ctx.save(); ctx.shadowColor = 'rgba(6,24,56,.55)'; ctx.shadowBlur = 24;
  ctx.fillStyle = 'rgba(5,16,40,.92)'; rr(412, 462, 456, 126, 16); ctx.fill(); ctx.restore();
  ctx.strokeStyle = 'rgba(150,215,255,.65)'; ctx.lineWidth = 1.6; rr(412, 462, 456, 126, 16); ctx.stroke();
  wrap('Eight lanterns ring the lake. One dies every two stones — ' +
    'by the hammer stone, only the house is lit. A made call relights one.',
    440, 486, 400, 16.5, INK, 22);
  const how = [['1–4', 'call'], ['A / D', 'curl'], ['HOLD', 'power'], ['SPACE', 'sweep']];
  how.forEach(([k, v], i) => {
    const bx = 440 + i * 102;
    ctx.fillStyle = 'rgba(55,213,245,.16)'; rr(bx, 544, 92, 34, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(150,215,255,.5)'; rr(bx, 544, 92, 34, 8); ctx.stroke();
    text(k, bx + 46, 556, 13, '#ffe2ae', 'center', 'bold', 'Arial');
    text(v, bx + 46, 571, 11, MUT, 'center', 'normal', 'Arial');
  });
  button('play', 530, 600, 220, 56, 'PLAY THE MATCH', true, null, 17);
  text('Free to play · mouse + space · sound optional', 640, 684, 12.5, '#eaf6ff', 'center', 'bold', 'Arial');
}
function drawEndOverlay() {
  if (G.state !== 'endScore' && G.state !== 'matchEnd') return;
  if (G.state === 'matchEnd') {
    const vg2 = ctx.createRadialGradient(HOUSE.x, HOUSE.y, 175, HOUSE.x, 400, 820);
    vg2.addColorStop(0, 'rgba(6,18,48,0)');
    vg2.addColorStop(1, 'rgba(6,18,48,.10)');
    ctx.fillStyle = 'rgba(4,12,34,.03)'; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
    ctx.fillStyle = vg2; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
  } else {
    ctx.fillStyle = 'rgba(4,10,28,.16)';
    ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
  }
  if (G.state === 'matchEnd') { // relit lake: warm pools, night kept
    const wg2 = ctx.createRadialGradient(HOUSE.x, HOUSE.y, 60, HOUSE.x, HOUSE.y, 620);
    wg2.addColorStop(0, 'rgba(255,205,120,.07)'); wg2.addColorStop(1, 'rgba(255,205,120,0)');
    ctx.fillStyle = wg2; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
  }
  const cx = 640;
  const oy = G.state === 'matchEnd' ? 514 : 88;
  ctx.fillStyle = 'rgba(5,14,36,.88)'; rr(482, oy, 316, 72, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,.75)'; rr(482, oy, 316, 72, 16); ctx.stroke();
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
    for (let i = 0; i < 14; i++) {
      const px2 = SHEET.x + 40 + ((i * 173) % (SHEET.w - 80));
      const py2 = SHEET.y + 36 + ((i * 271) % 540);
      const warm = true;
      const og = ctx.createRadialGradient(px2, py2, 1, px2, py2, 11);
      og.addColorStop(0, warm ? 'rgba(255,190,90,.95)' : 'rgba(105,224,255,.9)');
      og.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = .16 + ((i * 37) % 26) / 100;
      ctx.fillStyle = og; ctx.beginPath(); ctx.arc(px2, py2, 11, 0, 6.29); ctx.fill();
      ctx.fillStyle = warm ? '#ffedbe' : '#dcf8ff';
      ctx.beginPath(); ctx.ellipse(px2, py2, 3.6, 5, 0, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (G.state === 'matchEnd') {
    // No central table (it repeats the panels and covers the house):
    // house stays visible, rematch button low on the sheet.
    button('again', cx - 110, 598, 220, 48, 'PLAY A REMATCH', true);
    return;
  }
  button('next', cx - 130, 584, 260, 54, G.end >= 4 ? 'EXTRA END  →' : 'NEXT END  →', true);
}
function draw() {
  G.buttons = [];
  ctx.save();
  if (G.shake > .1) ctx.translate((Math.random() - .5) * G.shake, (Math.random() - .5) * G.shake);
  G.aimLabel = null; G.aimGhost = null; G.lightEdge = null; G.aimOutcome = null;
  drawBackground();
  drawSheet();
  drawShoreCabins();
  drawDarkness();
  drawTrail();
  drawAimPreview();
  for (const s of G.stones) drawStone(s);
  drawRings(); // impact ring under counting badges, never over them
  if (G.moving && G.stones.includes(G.moving)) {
    ctx.save(); ctx.setLineDash([9, 7]); ctx.lineDashOffset = -G.t * 46;
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(G.moving.x, G.moving.y, STONE_R + 6, 0, 6.29); ctx.stroke();
    ctx.restore();
  }
  if (G.aimGhost) { const g = G.aimGhost; ctx.save(); ctx.setLineDash([6, 5]); ctx.lineWidth = 3;
    ctx.strokeStyle = g.team === 'cyan' ? CYAN : AMBER;
    ctx.fillStyle = g.team === 'cyan' ? 'rgba(95,227,255,.05)' : 'rgba(255,179,71,.05)';
    ctx.beginPath(); ctx.arc(g.x, g.y, STONE_R, 0, 6.29); ctx.fill(); ctx.stroke(); ctx.restore(); }
  // Mark the counting stones so the score can be verified at a glance.
  {
    const sc = scoreEnd(G.stones, HOUSE);
    if (sc.scorer && G.state !== 'title') {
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
        ctx.beginPath(); ctx.arc(o.st.x + STONE_R * .72, o.st.y - STONE_R * .72, 12, 0, 6.29); ctx.fill();
        ctx.strokeStyle = 'rgba(10,30,60,.9)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(o.st.x + STONE_R * .72, o.st.y - STONE_R * .72, 12, 0, 6.29); ctx.stroke();
        text(String(i + 1), o.st.x + STONE_R * .72, o.st.y - STONE_R * .72 + .5, 15,
          '#14304f', 'center', 'bold', 'Arial');
        // Broadcast measure under the shot stone only; numbering the
        // rest is enough and keeps the house uncluttered.
        if (i > 0) return;
        ctx.save(); ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(HOUSE.x, HOUSE.y);
        ctx.lineTo(o.st.x, o.st.y); ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 4.5, 0, 6.29); ctx.fill();
        const dm = (o.d / 89.6).toFixed(1) + ' m';
        ctx.fillStyle = 'rgba(6,20,44,.88)';
        // Plaque goes to the first quadrant with no stone under it,
        // so the measure never sits on a different stone.
        const cands = [[92, -62], [-92, -62], [92, 62], [-92, 62], [0, -86], [0, 86]];
        let mx = o.st.x + 92, my = o.st.y - 62;
        for (const [dx, dy] of cands) {
          const cx2 = o.st.x + dx, cy2 = o.st.y + dy;
          if (cx2 < 70 || cx2 > W - 70 || cy2 < 104 || cy2 > 660) continue;
          if (G.stones.some((st) => st !== o.st &&
              Math.abs(st.x - cx2) < 58 && Math.abs(st.y - cy2) < 34)) continue;
          if ((G.rings || []).some((rg) =>
              Math.abs(rg.x - cx2) < 72 && Math.abs(rg.y - cy2) < 44)) continue;
          mx = cx2; my = cy2; break;
        }
        ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(o.st.x, o.st.y - STONE_R + 2);
        ctx.lineTo(mx, my + 8); ctx.stroke();
        rr(mx - 27, my - 10, 54, 20, 9); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.2;
        rr(mx - 27, my - 10, 54, 20, 9); ctx.stroke();
        text(dm, mx, my + .5, 13, '#ffffff', 'center', 'bold', 'Arial');
      });
    }
  }
  // Speed streaks behind any stone still travelling fast (a struck
  // stone leaving the house reads as motion, not a placed stone).
  ctx.lineCap = 'round';
  for (const st of G.stones) {
    const spd = Math.hypot(st.vx || 0, st.vy || 0);
    if (spd < 70 || st === G.moving) continue;
    const ux2 = st.vx / spd, uy2 = st.vy / spd;
    for (let i = -1; i <= 1; i++) {
        ctx.strokeStyle = 'rgba(255,255,255,' + (.42 - Math.abs(i) * .10) + ')';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(st.x - ux2 * (STONE_R + 4) - uy2 * i * 13, st.y - uy2 * (STONE_R + 4) + ux2 * i * 13);
      ctx.lineTo(st.x - ux2 * (STONE_R + 4 + Math.min(66, spd * .24)) - uy2 * i * 13,
                 st.y - uy2 * (STONE_R + 4 + Math.min(66, spd * .24)) + ux2 * i * 13);
      ctx.stroke();
    }
  }
  drawHouseCam();
  drawSkip();
  if (G.lightEdge) {
    // Parked on empty ice left-below the fade point, leader line back
    // to the dashed ring; drawn after the stones so nothing covers it.
    const e = G.lightEdge;
    // Never park the label on a stone: try both sides, above/below.
    let lx = e.x + 54, ly = e.y - 15, bestScore = -1e9;
    for (const [cx3, cy3] of [[e.x + 46, e.y - 14], [e.x + 46, e.y + 26], [e.x - 198, e.y - 14],
                              [e.x + 62, e.y + 34], [e.x - 214, e.y + 34],
                              [e.x + 62, e.y - 64], [e.x - 214, e.y - 64],
                              [e.x + 62, e.y - 15], [e.x - 214, e.y - 15],
                              [e.x - 76, e.y + 96], [e.x - 76, e.y - 110],
                              [e.x + 140, e.y + 84], [e.x - 292, e.y + 84],
                              [e.x + 140, e.y + 150], [e.x - 292, e.y + 150],
                              [e.x + 34, e.y + 104], [e.x - 186, e.y + 104],
                              [e.x + 34, e.y - 118], [e.x - 186, e.y - 118]]) {
      const tx = Math.max(SHEET.x + 14, Math.min(SHEET.x + SHEET.w - 166, cx3));
      const ty = Math.max(SHEET.y + 10, Math.min(SHEET.y + SHEET.h - 48, cy3));
      // Score by clearance from every stone (expanded box) and by
      // distance from the fade point: empty ice wins, leader stays short.
      let clear = 1e9;
      for (const st of G.stones) {
        const dx = Math.max(tx - 16 - st.x, 0, st.x - (tx + 168));
        const dy = Math.max(ty - 16 - st.y, 0, st.y - (ty + 46));
        clear = Math.min(clear, Math.hypot(dx, dy));
      }
      let score = Math.min(clear, 70) * 1.6 - Math.hypot(tx + 76 - e.x, ty + 15 - e.y) * 4.6 - Math.max(0, 34 - clear) * 14;
      if (ty < HOUSE.y + HOUSE.r - 10 && Math.hypot(tx + 76 - HOUSE.x, ty + 15 - HOUSE.y) < HOUSE.r + 30) score -= 160; // never park on the house
      if (tx - 6 < e.x && e.x < tx + 158) score -= 120; // never cover the preview line
      if (ty > e.y) score += 8; // below the fade point reads as where light stops
      if (score > bestScore) { bestScore = score; lx = tx; ly = ty; }
    }
    ctx.beginPath(); ctx.moveTo(Math.max(lx + 8, Math.min(lx + 144, e.x)), ly + (e.y < ly ? 0 : 30)); ctx.lineTo(e.x, e.y + (e.y < ly ? 14 : -14)); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,217,138,.95)'; ctx.lineWidth = 1.8; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(Math.max(lx + 8, Math.min(lx + 144, e.x)), ly + (e.y < ly ? 0 : 30)); ctx.lineTo(e.x, e.y + (e.y < ly ? 14 : -14)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(7,24,46,.94)'; rr(lx, ly, 152, 30, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,.9)'; ctx.lineWidth = 1.4; rr(lx, ly, 152, 30, 7); ctx.stroke();
    text('LIGHT ENDS HERE', lx + 76, ly + 15, 15.5, '#ffd98a', 'center', 'bold', 'Arial');
  }
  if (G.aimLabel) {
    const a = G.aimLabel;
    ctx.fillStyle = 'rgba(7,24,46,.92)';
    rr(a.lx, a.ly, a.lw, 26, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(255,233,196,.6)'; ctx.lineWidth = 1;
    rr(a.lx, a.ly, a.lw, 26, 6); ctx.stroke();
    text(a.label, a.lx + a.lw / 2, a.ly + 13, 14, a.col, 'center', 'bold', 'Arial');
  }
  // Gentle snowfall over the lake (deterministic in G.t).
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < 80; i++) {
    const fx = (i * 173.3 + G.t * (14 + (i % 5) * 4)) % W;
    const fy = (i * 97.7 + G.t * (26 + (i % 7) * 5)) % 700;
    ctx.globalAlpha = .25 + (i % 4) * .16;
    ctx.beginPath(); ctx.arc(fx, fy, 1.1 + (i % 3) * .7, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (G.state === 'moving' && G.moving && G.stones.includes(G.moving) &&
      Math.hypot(G.moving.vx, G.moving.vy) > 25 && G.sweep > .25) drawBrooms(G.moving);
  // Second, lighter darkness pass OVER stones, sweepers and skips:
  // the first pass only dimmed the sheet, leaving every figure at
  // full daylight brightness in a one-lantern scene. The house pool
  // stays transparent, so counting stones remain readable.
  if (G.state !== 'matchEnd' && G.state !== 'title') { drawDarkness(.62); if (G.state === 'moving') drawTrail(.68, true); else if (G.state === 'aim') drawTrail(.55, true); } // swept light burns through the dark
  // Impact ring and struck-stone streaks burn through the dark:
  // redrawn undimmed so the takeout chain reads at thumbnail size.
  drawRings();
  ctx.lineCap = 'round';
  for (const st of G.stones) {
    const spd2 = Math.hypot(st.vx || 0, st.vy || 0);
    if (spd2 < 70 || st === G.moving) continue;
    const ux3 = st.vx / spd2, uy3 = st.vy / spd2;
    for (let i = -1; i <= 1; i++) {
      ctx.strokeStyle = 'rgba(255,255,255,' + (.40 - Math.abs(i) * .09) + ')';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(st.x - ux3 * (STONE_R + 4) - uy3 * i * 14, st.y - uy3 * (STONE_R + 4) + ux3 * i * 14);
      ctx.lineTo(st.x - ux3 * (STONE_R + 4 + Math.min(78, spd2 * .30)) - uy3 * i * 14,
                 st.y - uy3 * (STONE_R + 4 + Math.min(78, spd2 * .30)) + ux3 * i * 14);
      ctx.stroke();
    }
  }
  drawEndOverlay();
  drawLanternPosts(); // after overlays: relit lanterns burn undimmed
  drawHouseCam(); // inset stays broadcast-bright; skips stay in the dark
  drawStageBar();
  drawTopBar();
  drawTitle();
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
  if (!SHOT) requestAnimationFrame(frame); // demo scenes are one frozen frame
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
  if (G.state === 'aim' && !G.charging && G.mouse.y < 620 &&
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
  if ((k === 'q' || k === 'e') && G.state === 'aim' && !G.charging) { G.aimLocked = false; G.aimAngle += (k === 'q' ? -1 : 1) * 0.012; }
  if (k === 'r') pressButton('restart');
  if (k === 'm') pressButton('sound');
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
    const s = stone(team, x, y); s.spin = (spin ?? 0) * 2.7 + ((x * 7 + y * 3) % 17 - 8) * .06; return s;
  });
}
function titleScene(title = true) {
  G.state = 'title';
  G.end = 1; G.hammer = 'cyan'; G.thrown = 0;
  G.score = { amber: 0, cyan: 0 }; G.ends = [];
  G.called = 'Draw to the button';
  G.power = 0; G.moving = null; G.suggestedPower = 0; G.sweep = 0;
  G.sanna = SANNA.greet[0]; G.lastResult = '';
  G.callSnap = null;
  G.history = [];
  sceneStones([
    ['amber', 606, 246, .2], ['cyan', 690, 294, -.3], ['amber', 508, 220, .1],
    ['cyan', 742, 232, .3], ['amber', 566, 428, -.2], ['cyan', 500, 410, .25],
  ]);
  trailRibbon('amber', [[640, 636], [624, 540], [648, 452], [628, 366], [616, 288], [612, 240]], 36);
}
function demoScene(n) {
  G.t = 2.3; G.bannerT = 0;
  if (n === 1) {
    // Hero: LAST LIGHT. Hammer stone of end 4, tied 3-3, seven
    // lanterns dead, swept draw closing on the lit house.
    G.state = 'aim'; G.end = 4; G.hammer = 'amber'; G.thrown = 15;
    G.score = { amber: 3, cyan: 3 };
    G.ends = [{ amber: 3, cyan: 0 }, { amber: 0, cyan: 1 }, { amber: 0, cyan: 2 }];
    G.sanna = 'Sanna: "One lantern left. Throw true."';
    G.history = ['End 4 · Sanna: Cyan counting 1', 'End 4 · You: Amber counting 1'];
    G.lastResult = 'Cyan counting 1 — hammer stone for the win';
    sceneStones([
      ['amber', 612, 214, .2], ['cyan', 688, 262, -.3], ['amber', 516, 176, .1],
      ['cyan', 736, 196, .3], ['amber', 838, 398, -.2], ['cyan', 434, 370, .25],
      ['amber', 846, 336, -.1], ['cyan', 512, 300, .15],
      ['cyan', 386, 500, -.18], ['amber', 828, 514, .22],
    ]);
    G.curl = 0.5; G.playerCurl = 0.5;
    applyShotType('draw');
    G.called = 'Draw beside it — win it in the dark';
    G.power = 30;
    G.state = 'moving'; G.thrownBy = 'amber'; G.sweep = .85;
    G.callSnap = { type: 'draw', target: { x: 640, y: 264 } };
    const hero = stone('amber', 604, 424); hero.spin = -0.55; hero.curl = .5;
    hero.vx = 15; hero.vy = -92;
    G.stones.push(hero); G.moving = hero;
    trailRibbon('amber', [[516, 694], [544, 624], [568, 552], [588, 486], [604, 424]], 36);
    G.banner = 'ONE LANTERN LEFT'; G.bannerSub = 'Hammer stone · tied 3–3 · house decides it'; G.bannerT = 2;
  } else if (n === 2) {
    G.state = 'aim'; G.end = 3; G.hammer = 'amber'; G.thrown = 11;
    G.score = { amber: 3, cyan: 1 };
    G.ends = [{ amber: 3, cyan: 0 }, { amber: 0, cyan: 1 }];
    G.sanna = 'Sanna: "Counting two. Your move."';
    G.history = ['End 3 · Sanna: Cyan counting 2', 'End 3 · You: Amber counting 1'];
    G.lastResult = 'Cyan counting 2 — your throw';
    sceneStones([
      ['cyan', 736, 182, -.2], ['amber', 484, 252, .3], ['cyan', 772, 318, .1],
      ['amber', 508, 490, -.25], ['cyan', 462, 330, .2], ['amber', 830, 340, -.15],
      ['cyan', 828, 404, .25], ['amber', 528, 384, -.3],
    ]);
    G.curl = 0.85; G.playerCurl = 0.85;
    applyShotType('freeze');
    G.called = 'Freeze onto their shot stone';
    G.power = G.suggestedPower; G.charging = true;
    trailRibbon('cyan', [[604, 648], [552, 548], [508, 456], [478, 386], [464, 336]], 34);
  } else if (n === 3) {
    // Takeout closing on the cyan shot stone, swept, end 4 tied.
    G.state = 'moving'; G.end = 4; G.hammer = 'amber'; G.thrown = 13;
    G.callSnap = { type: 'takeout', target: { x: 690, y: 300 } };
    G.thrownBy = 'amber'; G.sweep = .68; G.power = 52; // sweepers ease off after impact G.curl = 0.5;
    G.score = { amber: 3, cyan: 3 };
    G.ends = [{ amber: 3, cyan: 0 }, { amber: 0, cyan: 1 }, { amber: 0, cyan: 2 }];
    G.called = 'Takeout — remove their shot stone';
    G.shotType = 'takeout';
    G.sanna = 'Sanna: "That one is mine. Careful."';
    G.history = ['End 4 · Sanna: Cyan counting 1', 'End 4 · You: Amber counting 2'];
    G.lastResult = 'Amber counting 2 — hammer still to come';
    sceneStones([
      ['amber', 684, 286, .2], ['cyan', 774, 204, -.25], ['amber', 424, 466, .1],
      ['cyan', 888, 384, .3], ['amber', 902, 448, -.2], ['cyan', 492, 188, .15],
      ['amber', 596, 232, -.15],
      ['amber', 430, 388, -.3], ['cyan', 948, 522, .25], ['amber', 352, 498, .18],
    ]);
    G.moving = G.stones[0];
    G.moving.vx = 18; G.moving.vy = -30; G.moving.curl = .5;
    G.stones[1].vx = 172; G.stones[1].vy = -152; // struck stone leaving along the impact line
    G.relit = 1;
    G.rings = [{ x: 732, y: 244, r: 24, life: .95, team: 'amber' }];
    G.callSnap = null;
    G.banner = 'A LANTERN RELIGHTS'; G.bannerSub = 'Counting two — hammer still to come'; G.bannerT = 2;
    trailRibbon('amber', [[654, 694], [640, 624], [628, 576], [630, 514], [644, 448], [664, 378], [682, 294]], 36);
  } else if (n === 4) {
    G.state = 'matchEnd'; G.end = 4; G.hammer = 'amber'; G.thrown = 16;
    G.score = { amber: 5, cyan: 3 };
    G.ends = [{ amber: 3, cyan: 0 }, { amber: 0, cyan: 1 },
              { amber: 0, cyan: 2 }, { amber: 2, cyan: 0 }];
    G.finalResult = { win: 'amber' }; G.callsMade = 5; G.callsTried = 8;
    G.called = 'Draw to the button';
    G.sanna = SANNA.lose[0];
    G.history = ['End 4 · You: Amber counting 2', 'End 4 · Sanna: Amber counting 1',
                 'End 3 · Sanna: Cyan counting 2', 'End 3 · You: Amber counting 1'];
    G.lastResult = 'Amber counting 2 — final stone thrown';
    sceneStones([
      ['amber', 614, 218, .2], ['amber', 692, 268, -.3], ['cyan', 740, 202, .1],
      ['cyan', 540, 300, .25], ['amber', 450, 472, -.2], ['cyan', 812, 318, .3],
      ['cyan', 494, 404, -.15], ['amber', 776, 414, .2], ['cyan', 848, 250, -.25],
      ['amber', 402, 520, .12], ['cyan', 860, 450, -.2],
    ]);
    trailRibbon('amber', [[505, 694], [518, 622], [538, 556], [572, 478], [618, 392], [656, 322], [686, 282]], 36);
    G.rings = [];
  }
}
if (SHOT) demoScene(Number(SHOT));
else titleScene(true);
requestAnimationFrame(frame);
