// The rival skip: reads the house, picks a shot (draw, guard, take-out,
// peel, freeze or raise), then delivers it with human-sized errors.

import { AIM, SHEET, STONE_RADIUS, WEIGHTS } from './config.js';
import { distance, distanceToTee, inFreeGuardZone, inHouse, predictPath, speedToArriveAt, speedToStopAt } from './physics.js';
import { scoreEnd } from './rules.js';

function gauss() {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Find the release angle whose predicted resting place lands on the target,
// by nudging the aim against the curl a few times.
function solveDraw(targetX, targetY, spin) {
  let angle = Math.atan2(targetY - SHEET.centreY, targetX - SHEET.hackX);
  const speed = speedToStopAt(targetX) * (1 + Math.abs(targetY - SHEET.centreY) / 2600);
  for (let i = 0; i < 4; i++) {
    const rest = predictPath(angle, speed, spin);
    angle += Math.atan2(targetY - rest.restY, Math.max(120, targetX - SHEET.hackX)) * 0.9;
  }
  return { angle, speed, spin };
}

// Aim at a stone with enough pace to remove it. `aimOffsetY` shifts the
// contact point sideways: on the recalibrated weight scale a peel cannot
// drive a centre guard straight out the back, so the rival clips it on the
// outside and sends it off the line instead of promoting it into the house.
function solveHit(target, arrivalSpeed, spin, aimOffsetY = 0) {
  const angle = Math.atan2(target.y + aimOffsetY - SHEET.centreY, target.x - SHEET.hackX);
  return { angle, speed: speedToArriveAt(target.x, arrivalSpeed), spin };
}

export function chooseShot(state, difficulty) {
  const team = state.turn;
  const mine = state.stones.filter((s) => !s.out && s.team === team);
  const theirs = state.stones.filter((s) => !s.out && s.team !== team);
  const standing = scoreEnd(state.stones);
  const iCount = standing.team === team;
  const theyCount = standing.team === 1 - team;
  const myBest = mine.filter(inHouse).sort((a, b) => distanceToTee(a) - distanceToTee(b))[0];
  const theirBest = theirs.filter(inHouse).sort((a, b) => distanceToTee(a) - distanceToTee(b))[0];
  const theirGuard = theirs.filter(inFreeGuardZone).sort((a, b) => a.x - b.x)[0];
  const myGuard = mine.filter(inFreeGuardZone).sort((a, b) => a.x - b.x)[0];
  const lastStone = state.thrown === 15;
  const spin = Math.random() < 0.5 ? -1 : 1;
  let plan = null;

  if (lastStone && theyCount && theirBest) {
    // Last stone of the end, chasing: hit their counter out.
    plan = { kind: 'takeout', ...solveHit(theirBest, 104, spin * 0.4), label: 'Take-out for the end' };
  } else if (lastStone && iCount && myBest) {
    plan = { kind: 'draw', ...solveDraw(SHEET.teeX - 6, SHEET.centreY + (myBest.y > SHEET.centreY ? -34 : 34), spin), label: 'Draw for another' };
  } else if (theyCount && standing.points >= 2 && theirBest) {
    plan = { kind: 'takeout', ...solveHit(theirBest, 112, spin * 0.4), label: 'Clearing the counter' };
  } else if (iCount && myBest && !myGuard && state.thrown < 12) {
    // Counting: protect it with a guard on the centre line.
    const guardX = Math.min(myBest.x - 150, SHEET.teeX - 190);
    plan = { kind: 'guard', ...solveDraw(guardX, SHEET.centreY + (myBest.y - SHEET.centreY) * 0.55, spin), label: 'Guard on the counter' };
  } else if (theyCount && theirBest && theirGuard && state.thrown >= 5) {
    const clip = theirGuard.y >= SHEET.centreY ? 20 : -20;
    plan = { kind: 'peel', ...solveHit(theirGuard, 178, spin * 0.3, clip), label: 'Peeling the guard' };
  } else if (theyCount && theirBest && distanceToTee(theirBest) < 46) {
    // Their stone sits on the button: freeze onto it.
    plan = { kind: 'freeze', ...solveDraw(theirBest.x - STONE_RADIUS * 2 - 3, theirBest.y, spin), label: 'Freezing to the shot stone' };
  } else if (myGuard && theyCount && state.thrown >= 8) {
    // Raise our own guard into the house.
    plan = { kind: 'raise', ...solveHit(myGuard, 74, spin * 0.5), label: 'Raising the guard' };
  } else if (state.thrown < 4 && !iCount && !theyCount) {
    plan = { kind: 'guard', ...solveDraw(SHEET.teeX - 215, SHEET.centreY + spin * 26, spin), label: 'Centre guard' };
  } else {
    // Default: draw to the tee, tucked behind any guard of ours.
    const tuckY = myGuard ? SHEET.centreY + (myGuard.y - SHEET.centreY) * 0.8 : SHEET.centreY + spin * 18;
    plan = { kind: 'draw', ...solveDraw(SHEET.teeX + 4, tuckY, spin), label: 'Draw to the tee' };
  }

  plan.angle += gauss() * difficulty.angleError;
  plan.angle = Math.max(-AIM.maxAngle, Math.min(AIM.maxAngle, plan.angle));
  plan.speed *= 1 + gauss() * difficulty.weightError;
  plan.speed = Math.max(WEIGHTS.min, Math.min(WEIGHTS.max, plan.speed));
  plan.sweepSkill = difficulty.sweepSkill;
  return plan;
}

// Should the rival's sweepers work this stone? Sweep a draw that is dying
// short of the house; leave a take-out alone so it stays on line.
export function rivalShouldSweep(plan, stone) {
  if (!plan || !stone.moving) return false;
  if (plan.kind !== 'draw' && plan.kind !== 'guard' && plan.kind !== 'freeze') return false;
  const speed = Math.hypot(stone.vx, stone.vy);
  return stone.x > SHEET.nearHogX && speed < 120 && Math.random() < plan.sweepSkill;
}

export function nearestStone(stones, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const stone of stones) {
    const d = distance(stone, { x, y });
    if (d < bestDist) {
      bestDist = d;
      best = stone;
    }
  }
  return best;
}
