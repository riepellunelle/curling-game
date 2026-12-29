// Hammer & House: a complete curling match against a rival skip (or a
// second player on the same keyboard). Six ends, eight stones a side,
// hammer, blank ends, the free guard zone and an extra end if tied.

import { AIM, DIFFICULTIES, MATCH, SHEET, TEAMS, TITLE_BUTTONS, VIEW, WEIGHTS, speedForWeightFrac, weightFrac } from './config.js';
import { anyMoving, inFreeGuardZone, makeStone, outOfPlay, releaseStone, stepStones } from './physics.js';
import { describeShot, matchWinner, nextHammer, scoreEnd, teamToThrow } from './rules.js';
import { chooseShot, rivalShouldSweep } from './ai.js';
import { drawScene } from './render.js';
import { isMuted, playClack, playRelease, playScoreChime, setMuted, setSlideLevel, unlockAudio } from './audio.js';

const canvas = document.getElementById('rink');
const g = canvas.getContext('2d');

const state = {
  phase: 'title', // title | aim | aiThink | sliding | endSummary | matchOver
  mode: 'ai',
  difficulty: DIFFICULTIES.pro,
  difficultyLabel: 'Pro',
  stones: [],
  delivered: null,
  snapshot: [],
  end: 1,
  hammer: 1,
  thrown: 0,
  turn: 0,
  totals: [0, 0],
  endScores: [],
  lastEnd: { team: -1, points: 0 },
  mouse: { x: SHEET.teeX, y: SHEET.centreY },
  aimAngle: 0,
  aimSpeed: WEIGHTS.draw,
  aimSpin: 1,
  aimLabel: 'Draw weight',
  sweeping: false,
  sweepHeld: false,
  sweepSide: 0, // -1 brush above the stone, +1 below: steers it that way
  charging: null, // { since, fromFrac } while the player holds to set weight
  aiPlan: null,
  aiTimer: 0,
  brushMarks: [],
  particles: [],
  message: 'Welcome to the rink.',
  hint: 'M sound · R restart',
  time: 0,
  frozen: false,
  hoverButton: null, // title-screen button under the pointer
  pressedButton: null, // title-screen button held down, fires on release
};

function teamName(team) {
  if (state.mode === '2p') return team === 0 ? 'Red' : 'Blue';
  return team === 0 ? 'You' : 'Rival';
}

function startMatch() {
  state.totals = [0, 0];
  state.endScores = [];
  state.end = 1;
  state.hammer = 1; // the rival holds last stone first; earn it back
  startEnd();
}

function startEnd() {
  state.stones = [];
  state.delivered = null;
  state.thrown = 0;
  state.brushMarks = [];
  beginTurn();
}

function beginTurn() {
  state.turn = teamToThrow(state.hammer, state.thrown);
  state.delivered = null;
  state.sweeping = false;
  state.sweepSide = 0;
  state.charging = null;
  const humanTurn = state.mode === '2p' || state.turn === 0;
  if (humanTurn) {
    state.phase = 'aim';
    state.aimSpeed = WEIGHTS.draw;
    updateAim();
    state.message = `${teamName(state.turn)} to deliver — stone ${Math.floor(state.thrown / 2) + 1} of 8${state.thrown === 15 ? ', the hammer' : ''}.`;
    state.hint = 'Mouse direction · hold-click weight · A/D turn';
  } else {
    state.phase = 'aiThink';
    state.aiTimer = 1.15;
    state.aiPlan = chooseShot(state, state.difficulty);
    state.message = `Rival skip calls: ${state.aiPlan.label.toLowerCase()}.`;
    state.hint = 'Watch the line…';
  }
}

// Direction is free: the mouse anywhere down the sheet sets the line, up to
// AIM.maxAngle (about 14 degrees) either side of centre. The aim marker
// shows that direction only — a fixed-length arrow that never grows or
// shrinks with weight. Weight is free too: any speed between WEIGHTS.min
// and WEIGHTS.max, set by wheel, W/S, or holding the mouse to charge and
// releasing at the weight wanted; it reads on the weight meter, not the line.
function updateAim() {
  const rawAngle = Math.atan2(state.mouse.y - SHEET.centreY, Math.max(60, state.mouse.x - SHEET.hackX));
  state.aimAngle = Math.max(-AIM.maxAngle, Math.min(AIM.maxAngle, rawAngle));
  state.aimSpeed = Math.max(WEIGHTS.min, Math.min(WEIGHTS.max, state.aimSpeed));
  state.aimLabel = describeShot(state.aimSpeed, WEIGHTS);
}

// While charging, weight sweeps up from where it started, bounces off full
// power and comes back down, so an overshoot can be caught on the way back.
function chargeWeight(now) {
  const elapsed = (now - state.charging.since) / 1000 / AIM.chargeSeconds;
  let frac = state.charging.fromFrac + elapsed;
  frac = frac % 2;
  if (frac > 1) frac = 2 - frac;
  state.aimSpeed = speedForWeightFrac(frac);
  updateAim();
}

function deliver(angle, speed, spin) {
  const stone = makeStone(state.turn, SHEET.hackX, SHEET.centreY);
  state.snapshot = state.stones.map((s) => ({ id: s.id, x: s.x, y: s.y, team: s.team, guard: !s.out && inFreeGuardZone(s), out: !!s.out }));
  state.stones.push(stone);
  state.delivered = stone;
  releaseStone(stone, angle, speed, spin);
  state.phase = 'sliding';
  state.message = `${teamName(state.turn)} delivers…`;
  state.hint = state.mode === '2p' || state.turn === 0
    ? 'Hold mouse/Space to sweep farther · brush above/below to steer'
    : 'Rival sweepers ready';
  playRelease();
}

function resolveDelivery() {
  const delivered = state.delivered;
  const notes = [];
  // Free guard zone: in the opening stones an opponent guard may not be
  // removed; if it was, the guard comes back. No stone ever vanishes
  // mid-end, though: the delivered stone stays where it stopped, dead
  // (out of the count, out of collisions), in its normal colours.
  let foul = false;
  if (state.thrown < MATCH.freeGuardStones) {
    for (const before of state.snapshot) {
      if (!before.guard || before.team === state.turn) continue;
      const now = state.stones.find((s) => s.id === before.id);
      if (!now || outOfPlay(now) || !inFreeGuardZone(now)) {
        foul = true;
        if (now) {
          now.x = before.x;
          now.y = before.y;
          now.vx = 0;
          now.vy = 0;
          now.moving = false;
          now.out = false;
        } else {
          const restored = makeStone(before.team, before.x, before.y);
          restored.delivered = true;
          state.stones.push(restored);
        }
      }
    }
  }
  if (foul && delivered) {
    delivered.out = true;
    delivered.vx = 0;
    delivered.vy = 0;
    delivered.moving = false;
    notes.push('Free guard zone foul — guard restored.');
  }
  // No hog-line removal: a light stone that stops short of the far hog
  // line simply stays where it stopped, in the middle of the sheet,
  // until the end is cleared. It counts for nothing out there, but it
  // is a real stone the later deliveries have to reckon with.
  if (!foul && delivered && delivered.x < SHEET.farHogX && !delivered.touchedStone) {
    notes.push('Short of the hog line — stone stays.');
  }
  // Stones past the back/side line no longer count, but they simply rest
  // where the edge of the sheet stopped them, in their normal colours,
  // until the end is cleared. They never vanish mid-end.
  for (const s of state.stones) {
    if (outOfPlay(s)) s.out = true;
  }
  state.thrown++;
  state.delivered = null;
  state.sweeping = false;
  if (state.thrown >= MATCH.stonesPerEnd * 2) {
    finishEnd(notes);
  } else {
    beginTurn();
    if (notes.length) state.message = notes.join(' ');
  }
}

function finishEnd(notes) {
  const result = scoreEnd(state.stones);
  state.lastEnd = result;
  const row = [0, 0];
  if (result.points > 0) {
    row[result.team] = result.points;
    state.totals[result.team] += result.points;
  }
  if (state.end <= MATCH.ends) state.endScores[state.end - 1] = row;
  state.hammer = nextHammer(state.hammer, result);
  if (result.points > 0) playScoreChime(result.points);
  const winner = matchWinner(state.totals, state.end);
  if (winner >= 0) {
    state.phase = 'matchOver';
    state.message = `${teamName(winner)} win ${state.totals[winner]}–${state.totals[1 - winner]}.`;
  } else {
    state.phase = 'endSummary';
    state.message = notes.join(' ') || 'End complete.';
  }
  state.hint = 'Click to continue';
}

function nextEnd() {
  state.end++;
  startEnd();
}

function update(dt) {
  state.time += dt;
  for (const mark of state.brushMarks) mark.life -= dt * 0.55;
  state.brushMarks = state.brushMarks.filter((mark) => mark.life > 0);
  for (const chip of state.particles) {
    chip.life -= dt;
    chip.x += chip.vx * dt;
    chip.y += chip.vy * dt;
    chip.vx *= 0.9;
    chip.vy *= 0.9;
  }
  state.particles = state.particles.filter((chip) => chip.life > 0);
  // Sliding trails: full strength while the stone slides, then a smooth
  // fade over about 1.5 seconds once it rests, leaving clean ice.
  for (const stone of state.stones) {
    if (stone.moving || stone.trail.length === 0) continue;
    stone.trailAlpha -= dt / 1.5;
    if (stone.trailAlpha <= 0) {
      stone.trailAlpha = 0;
      stone.trail = [];
    }
  }
  if (state.frozen) return;

  if (state.phase === 'aim' && state.charging) chargeWeight(performance.now());
  if (state.phase === 'aiThink') {
    state.aiTimer -= dt;
    if (state.aiTimer <= 0 && state.aiPlan) {
      const plan = state.aiPlan;
      deliver(plan.angle, plan.speed, plan.spin);
    }
    return;
  }
  if (state.phase !== 'sliding') {
    setSlideLevel(0, false);
    return;
  }
  const humanStone = state.mode === '2p' || state.turn === 0;
  state.sweeping = humanStone ? state.sweepHeld : rivalShouldSweep(state.aiPlan, state.delivered);
  // Which side the brushes work: mouse above the stone steers it up the
  // sheet, below steers it down; near the stone's line, straight carry.
  state.sweepSide = 0;
  if (state.sweeping && humanStone && state.delivered) {
    const dy = state.mouse.y - state.delivered.y;
    if (dy > 22) state.sweepSide = 1;
    else if (dy < -22) state.sweepSide = -1;
  }
  const steps = Math.max(1, Math.round(dt / (1 / 240)));
  const sub = dt / steps;
  for (let i = 0; i < steps; i++) {
    const events = stepStones(state.stones, sub, state.sweeping, state.delivered ? state.delivered.id : -1, state.sweepSide);
    for (const event of events) {
      playClack(event.strength);
      spawnIceChips(event.x, event.y, event.strength);
    }
  }
  if (state.sweeping && state.delivered && state.delivered.moving) {
    const stone = state.delivered;
    const speed = Math.hypot(stone.vx, stone.vy) || 1;
    state.brushMarks.push({
      x: stone.x + (stone.vx / speed) * 30 - (stone.vy / speed) * state.sweepSide * 14,
      y: stone.y + (stone.vy / speed) * 30 + (stone.vx / speed) * state.sweepSide * 14,
      sway: Math.sin(state.time * 26) * 10,
      side: state.sweepSide,
      life: 1,
    });
    if (state.brushMarks.length > 90) state.brushMarks.shift();
  }
  const fastest = Math.max(0, ...state.stones.map((s) => Math.hypot(s.vx, s.vy)));
  setSlideLevel(fastest, state.sweeping);
  if (!anyMoving(state.stones)) {
    setSlideLevel(0, false);
    resolveDelivery();
  }
}

// Granite meeting granite throws a spray of ice chips.
function spawnIceChips(x, y, strength) {
  const count = Math.min(16, 5 + Math.round(strength / 22));
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 26 + Math.random() * strength * 0.55;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.55 + Math.random() * 0.4,
    });
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - frame.last) / 1000 || 0.016);
  frame.last = now;
  update(dt);
  drawScene(g, state);
  requestAnimationFrame(frame);
}
frame.last = performance.now();

// ---- input ---------------------------------------------------------------

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
    y: ((event.clientY - rect.top) / rect.height) * VIEW.height,
  };
}

function titleButtonAt(point) {
  return TITLE_BUTTONS.find((b) => point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h) || null;
}

function activateTitleButton(id) {
  if (id === '2p') {
    state.mode = '2p';
    state.difficultyLabel = 'Two players';
  } else {
    setDifficulty(id);
  }
  state.hoverButton = null;
  state.pressedButton = null;
  canvas.style.cursor = 'crosshair';
  startMatch();
}

canvas.addEventListener('pointermove', (event) => {
  state.mouse = canvasPoint(event);
  if (state.phase === 'title') {
    const button = titleButtonAt(state.mouse);
    state.hoverButton = button ? button.id : null;
    canvas.style.cursor = button ? 'pointer' : 'crosshair';
  }
  if (state.phase === 'aim') updateAim();
});

canvas.addEventListener('pointerdown', (event) => {
  unlockAudio();
  state.mouse = canvasPoint(event);
  if (state.phase === 'title') {
    const button = titleButtonAt(state.mouse);
    state.pressedButton = button ? button.id : null;
  } else if (state.phase === 'aim') {
    // Press and hold to charge the weight, release to deliver. A quick
    // click releases at once, at the weight the wheel last set.
    updateAim();
    state.charging = {
      since: performance.now(),
      fromFrac: weightFrac(state.aimSpeed),
    };
  } else if (state.phase === 'sliding') {
    state.sweepHeld = true;
  } else if (state.phase === 'endSummary') {
    nextEnd();
  } else if (state.phase === 'matchOver') {
    state.phase = 'title';
  }
});

window.addEventListener('pointerup', (event) => {
  state.sweepHeld = false;
  if (state.phase === 'title' && state.pressedButton) {
    const button = titleButtonAt(canvasPoint(event));
    const pressed = state.pressedButton;
    state.pressedButton = null;
    if (button && button.id === pressed) activateTitleButton(pressed);
  }
  if (state.phase === 'aim' && state.charging) {
    chargeWeight(performance.now());
    state.charging = null;
    deliver(state.aimAngle, state.aimSpeed, state.aimSpin);
  }
});

canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  if (state.phase !== 'aim') return;
  const step = Math.max(0.008, Math.min(0.05, Math.abs(event.deltaY) / 1600));
  state.aimSpeed = speedForWeightFrac(weightFrac(state.aimSpeed) - Math.sign(event.deltaY) * step);
  updateAim();
}, { passive: false });

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  unlockAudio();
  if (key === 'm') {
    setMuted(!isMuted());
    state.hint = isMuted() ? 'Sound off · M to unmute' : 'Sound on · M to mute';
    return;
  }
  if (key === 'r') {
    state.phase = 'title';
    return;
  }
  if (state.phase === 'title') {
    if (key === '1') setDifficulty('club');
    if (key === '2') setDifficulty('pro');
    if (key === '3') setDifficulty('champion');
    if (key === '4') {
      state.mode = '2p';
      state.difficultyLabel = 'Two players';
    }
    if (key === ' ' || key === 'enter') startMatch();
    return;
  }
  if (state.phase === 'aim') {
    if (key === 'a' || key === 'q') state.aimSpin = -1;
    if (key === 'd' || key === 'e') state.aimSpin = 1;
    if (key === 'w' || key === 'arrowup') state.aimSpeed = speedForWeightFrac(weightFrac(state.aimSpeed) + 0.02);
    if (key === 's' || key === 'arrowdown') state.aimSpeed = speedForWeightFrac(weightFrac(state.aimSpeed) - 0.02);
    // Fine line adjustment without the mouse: nudge the broom target.
    if (key === 'arrowleft') state.mouse.y = Math.max(SHEET.top, state.mouse.y - 14);
    if (key === 'arrowright') state.mouse.y = Math.min(SHEET.bottom, state.mouse.y + 14);
    if (key === ' ') {
      event.preventDefault();
      deliver(state.aimAngle, state.aimSpeed, state.aimSpin);
      return;
    }
    updateAim();
  } else if (state.phase === 'sliding' && key === ' ') {
    event.preventDefault();
    state.sweepHeld = true;
  } else if ((state.phase === 'endSummary' || state.phase === 'matchOver') && (key === ' ' || key === 'enter')) {
    if (state.phase === 'endSummary') nextEnd();
    else state.phase = 'title';
  }
});

window.addEventListener('keyup', (event) => {
  if (event.key === ' ') state.sweepHeld = false;
});

function setDifficulty(name) {
  state.mode = 'ai';
  state.difficulty = DIFFICULTIES[name];
  state.difficultyLabel = DIFFICULTIES[name].label;
}

// ---- screenshot scenes ---------------------------------------------------
// ?shot=cover|aim|sweep|score stages a real mid-match position (the same
// renderer and physics state the game plays with) so the maker can capture
// honest screenshots of the game itself.

function placeStone(team, x, y) {
  const stone = makeStone(team, x, y);
  stone.delivered = true;
  state.stones.push(stone);
  return stone;
}

function stageShot(name) {
  state.mode = 'ai';
  state.difficultyLabel = 'Pro';
  state.end = 4;
  state.hammer = 0;
  state.totals = [3, 2];
  state.endScores = [[1, 0], [0, 2], [2, 0]];
  state.frozen = true;
  if (name === 'aim') {
    state.thrown = 9;
    placeStone(1, SHEET.teeX - 18, SHEET.centreY - 26);
    placeStone(0, SHEET.teeX + 44, SHEET.centreY + 38);
    placeStone(0, SHEET.teeX - 205, SHEET.centreY + 12);
    placeStone(1, SHEET.teeX - 150, SHEET.centreY - 84);
    state.turn = 0;
    state.phase = 'aim';
    state.mouse = { x: SHEET.teeX - 40, y: SHEET.centreY - 84 };
    state.aimSpeed = WEIGHTS.draw + 4;
    state.aimSpin = 1;
    updateAim();
    state.message = 'You to deliver — pick your line and weight, draw around the guard.';
    state.hint = 'Mouse direction · hold-click weight · A/D turn';
    return;
  }
  // A busy house late in the end, both colours in the rings, guards up.
  state.thrown = 11;
  placeStone(0, SHEET.teeX - 12, SHEET.centreY + 16);
  placeStone(1, SHEET.teeX + 30, SHEET.centreY - 34);
  placeStone(0, SHEET.teeX + 66, SHEET.centreY + 52);
  placeStone(1, SHEET.teeX - 58, SHEET.centreY - 66);
  placeStone(1, SHEET.teeX + 104, SHEET.centreY + 6);
  placeStone(0, SHEET.teeX - 198, SHEET.centreY - 8);
  placeStone(1, SHEET.teeX - 162, SHEET.centreY + 74);
  placeStone(0, SHEET.teeX - 118, SHEET.centreY - 118);
  const sliding = placeStone(0, SHEET.teeX - 330, SHEET.centreY + 44);
  sliding.moving = true;
  sliding.vx = 118;
  sliding.vy = -9;
  sliding.spin = -1;
  sliding.trail = [];
  for (let i = 0; i <= 26; i++) {
    sliding.trail.push({ x: SHEET.hackX + i * 19, y: SHEET.centreY + 6 + Math.sin(i / 5) * 7 + i * 1.35 });
  }
  sliding.trailAlpha = 1;
  state.delivered = sliding;
  state.turn = 0;
  state.phase = 'sliding';
  state.sweeping = true;
  // Real along-the-line sweeping, exactly as in play: brushes held on the
  // stone's line (sweepSide 0, mouse level with the stone) still lay the
  // warm-yellow brush trail. No staged steering side.
  state.sweepSide = 0;
  state.mouse = { x: sliding.x + 60, y: sliding.y };
  for (let i = 0; i < 26; i++) {
    state.brushMarks.push({
      x: sliding.x - 210 + i * 9,
      y: sliding.y - 24 + i * 0.95 + Math.sin(i * 1.7) * 9,
      sway: Math.sin(i * 2.3) * 10,
      side: 0,
      life: 0.55 + i / 32,
    });
  }
  state.message = name === 'sweep' ? 'Sweep! Carrying it farther onto the button…' : 'You deliver with hammer in hand — sweepers working.';
  state.hint = 'Hold mouse/Space to sweep farther · brush above/below to steer';
  if (name === 'score') {
    state.phase = 'endSummary';
    state.thrown = 16;
    state.totals = [5, 2];
    state.endScores = [[1, 0], [0, 2], [2, 0], [2, 0]];
    state.lastEnd = { team: 0, points: 2 };
    state.hammer = 1;
    state.delivered = null;
    state.sweeping = false;
    sliding.moving = false;
    sliding.trail = [];
    sliding.trailAlpha = 0;
    state.brushMarks = [];
  }
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);
requestAnimationFrame(frame);
