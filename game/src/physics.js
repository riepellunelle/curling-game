// Stone physics: sliding friction, rotation-driven curl, sweeping and
// elastic stone-on-stone collisions, stepped at a fixed rate.

import { ICE, SHEET, STONE_RADIUS, VIEW } from './config.js';

let nextStoneId = 1;

export function makeStone(team, x, y) {
  return {
    id: nextStoneId++,
    team,
    x,
    y,
    vx: 0,
    vy: 0,
    spin: 0, // -1..1, sign picks the curl direction, size the rotation rate
    angle: Math.random() * Math.PI * 2, // handle orientation, for drawing
    moving: false,
    delivered: false,
    out: false, // crossed the back/side line: no longer counts, the edge
    // of the sheet stops it and it rests there normally until cleared
    touchedStone: false, // met another stone this delivery (hog-line rule)
    trail: [], // recent positions, drawn as the sliding path on the ice
    trailAlpha: 0, // 1 while sliding; fades to 0 once the stone rests
  };
}

export function stoneSpeed(stone) {
  return Math.hypot(stone.vx, stone.vy);
}

export function releaseStone(stone, angle, speed, spin) {
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.spin = spin;
  stone.moving = true;
  stone.delivered = true;
  stone.touchedStone = false;
  stone.trail = [{ x: stone.x, y: stone.y }];
  stone.trailAlpha = 1;
}

// One physics step. `sweeping` is true while brushes work the ice directly
// ahead of the delivered stone: less friction (the stone carries farther)
// and a straighter line. `sweepSide` (-1, 0, 1) says which side of the
// stone the brushes favour: working one side harder nudges the stone that
// way, so sweeping can also steer the line a little.
export function stepStones(stones, dt, sweeping, deliveredId, sweepSide = 0) {
  const events = [];
  for (const stone of stones) {
    if (!stone.moving) continue;
    if (!stone.out && outOfPlay(stone)) stone.out = true;
    const speed = stoneSpeed(stone);
    if (speed <= ICE.stopSpeed) {
      stone.vx = 0;
      stone.vy = 0;
      stone.moving = false;
      continue;
    }
    const ux = stone.vx / speed;
    const uy = stone.vy / speed;
    const brushed = !stone.out && sweeping && stone.id === deliveredId;
    // Out of play: the boards grab the stone (heavy deceleration, no curl,
    // no sweeping help) so even a full-weight peel stops on screen.
    const friction = stone.out
      ? ICE.boardsFriction
      : ICE.friction * (brushed ? ICE.sweepFrictionScale : 1);
    // Curl grows as the stone slows: the same rotation bites harder late.
    const slowFactor = Math.min(2.2, 150 / Math.max(speed, 40));
    const curl = stone.out
      ? 0
      : ICE.curlAccel * stone.spin * slowFactor * (brushed ? ICE.sweepCurlScale : 1);
    // Sideways brush pressure: a gentle lateral push toward the swept side
    // (perpendicular to travel; +1 is toward the bottom of the sheet).
    const steer = brushed ? ICE.sweepSteerAccel * sweepSide : 0;
    stone.vx += (-ux * friction - uy * (curl + steer)) * dt;
    stone.vy += (-uy * friction + ux * (curl + steer)) * dt;
    stone.spin *= Math.max(0, 1 - ICE.spinDecay * dt);
    stone.x += stone.vx * dt;
    stone.y += stone.vy * dt;
    // Hard guarantee: a stone's centre never leaves the canvas, whatever
    // the weight, angle or collision that sent it.
    const inset = STONE_RADIUS + 2;
    if (stone.x < inset) { stone.x = inset; stone.vx = Math.max(0, stone.vx); }
    if (stone.x > VIEW.width - inset) { stone.x = VIEW.width - inset; stone.vx = Math.min(0, stone.vx); }
    if (stone.y < inset) { stone.y = inset; stone.vy = Math.max(0, stone.vy); }
    if (stone.y > VIEW.height - inset) { stone.y = VIEW.height - inset; stone.vy = Math.min(0, stone.vy); }
    stone.angle += stone.spin * dt * 1.6;
    // Record the sliding path (also for a stone set moving by a hit):
    // full strength while it slides; main.js fades it out once it rests.
    stone.trailAlpha = 1;
    if (stone.trail.length === 0 || distance(stone, stone.trail[stone.trail.length - 1]) > 9) {
      stone.trail.push({ x: stone.x, y: stone.y });
      if (stone.trail.length > 160) stone.trail.shift();
    }
  }
  collideStones(stones, events);
  separateOutStones(stones);
  return events;
}

// Out stones stay in the boards for the rest of the end, so nudge them
// apart where they come to rest: a tidy row of dead stones, not a pile
// hiding inside itself. Positional only — no bounce, no re-entry.
function separateOutStones(stones) {
  const inset = STONE_RADIUS + 2;
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i];
      const b = stones[j];
      if (!a.out || !b.out) continue;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dist = Math.hypot(dx, dy);
      const minDist = STONE_RADIUS * 2 + 2;
      if (dist >= minDist) continue;
      if (dist < 0.01) { dx = 0; dy = 1; dist = 1; }
      const push = (minDist - dist) / 2;
      const nx = dx / dist;
      const ny = dy / dist;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      for (const s of [a, b]) {
        s.x = Math.max(inset, Math.min(VIEW.width - inset, s.x));
        s.y = Math.max(inset, Math.min(VIEW.height - inset, s.y));
      }
    }
  }
}

function collideStones(stones, events) {
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i];
      const b = stones[j];
      if (!a.moving && !b.moving) continue;
      // Out-of-play stones are being lifted off: they neither hit nor
      // get hit, so nothing bounces back into the sheet from the boards.
      if (a.out || b.out) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = STONE_RADIUS * 2;
      if (dist === 0 || dist >= minDist) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      // Separate the overlap so stones never sit inside each other.
      const push = (minDist - dist) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      // Equal masses: swap the normal components, scaled by restitution.
      const aNormal = a.vx * nx + a.vy * ny;
      const bNormal = b.vx * nx + b.vy * ny;
      const closing = aNormal - bNormal;
      if (closing <= 0) continue;
      const impulse = (closing * (1 + ICE.restitution)) / 2;
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;
      // A glancing hit also scrubs a little of each stone's sideways
      // slide, so stones do not skate off across the sheet.
      for (const s of [a, b]) {
        const normal = s.vx * nx + s.vy * ny;
        const tx = s.vx - normal * nx;
        const ty = s.vy - normal * ny;
        s.vx = normal * nx + tx * ICE.tangentialRetention;
        s.vy = normal * ny + ty * ICE.tangentialRetention;
      }
      // A struck stone picks up a whisper of the striker's rotation.
      b.spin += a.spin * 0.18;
      a.spin *= 0.72;
      a.moving = stoneSpeed(a) > ICE.stopSpeed;
      b.moving = stoneSpeed(b) > ICE.stopSpeed;
      a.touchedStone = true;
      b.touchedStone = true;
      events.push({ type: 'hit', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, strength: closing });
    }
  }
}

export function anyMoving(stones) {
  return stones.some((stone) => stone.moving);
}

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function distanceToTee(stone) {
  return Math.hypot(stone.x - SHEET.teeX, stone.y - SHEET.centreY);
}

export function inHouse(stone) {
  return distanceToTee(stone) <= SHEET.houseRadius + STONE_RADIUS;
}

// In the free guard zone: between far hog line and tee line, outside the house.
export function inFreeGuardZone(stone) {
  return stone.x > SHEET.farHogX && stone.x < SHEET.teeX && !inHouse(stone);
}

export function outOfPlay(stone) {
  return (
    stone.y < SHEET.top + STONE_RADIUS * 0.4 ||
    stone.y > SHEET.bottom - STONE_RADIUS * 0.4 ||
    stone.x - STONE_RADIUS > SHEET.backLineX ||
    stone.x < SHEET.left
  );
}

// Simulate a delivery with no other stones: the AI's way of checking where
// a chosen weight finishes. (The player's aim marker shows direction only,
// so nothing of this is drawn for them.)
export function predictPath(angle, speed, spin) {
  const ghost = makeStone(0, SHEET.hackX, SHEET.centreY);
  releaseStone(ghost, angle, speed, spin);
  const points = [{ x: ghost.x, y: ghost.y }];
  const dt = 1 / 120;
  for (let step = 0; step < 120 * 14 && ghost.moving; step++) {
    stepStones([ghost], dt, false, -1);
    if (step % 14 === 0) points.push({ x: ghost.x, y: ghost.y });
    // The boards stop an over-weight ghost inside the picture.
  }
  points.push({ x: ghost.x, y: ghost.y });
  return { points, restX: ghost.x, restY: ghost.y, out: ghost.out };
}


// Release speed that stops a stone at a given x on the centre line.
export function speedToStopAt(x) {
  const travel = Math.max(40, x - SHEET.hackX);
  return Math.sqrt(2 * ICE.friction * travel);
}

// Release speed that still carries `arrivalSpeed` when it reaches x.
export function speedToArriveAt(x, arrivalSpeed) {
  const travel = Math.max(40, x - SHEET.hackX);
  return Math.sqrt(arrivalSpeed * arrivalSpeed + 2 * ICE.friction * travel);
}
