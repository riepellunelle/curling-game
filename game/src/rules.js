// Match rules: who throws, how an end is scored, hammer and blank ends.

import { MATCH } from './config.js';
import { distanceToTee, inHouse } from './physics.js';

// Stones counting right now: the team owning the closest stone scores one
// for each of its stones nearer the tee than the opponent's best.
export function scoreEnd(stones) {
  const inPlay = stones
    .filter((stone) => !stone.out && inHouse(stone))
    .map((stone) => ({ stone, dist: distanceToTee(stone) }))
    .sort((a, b) => a.dist - b.dist);
  if (inPlay.length === 0) return { team: -1, points: 0, counting: [] };
  const leader = inPlay[0].stone.team;
  const counting = [];
  for (const entry of inPlay) {
    if (entry.stone.team !== leader) break;
    counting.push(entry.stone);
  }
  return { team: leader, points: counting.length, counting };
}

// The team without the hammer throws first in an end; throws then alternate,
// so the hammer team delivers the last stone.
export function teamToThrow(hammer, stonesThrown) {
  const first = 1 - hammer;
  return stonesThrown % 2 === 0 ? first : hammer;
}

export function stonesLeftFor(team, hammer, stonesThrown) {
  let left = MATCH.stonesPerEnd;
  for (let i = 0; i < stonesThrown; i++) {
    if (teamToThrow(hammer, i) === team) left--;
  }
  return left;
}

// After an end: the scoring team gives up the hammer; a blank end (nobody
// scored) keeps it, which is why teams sometimes blank on purpose.
export function nextHammer(hammer, endResult) {
  if (endResult.points === 0) return hammer;
  return 1 - endResult.team;
}

export function matchWinner(totals, endsPlayed) {
  if (endsPlayed < MATCH.ends) return -1;
  if (totals[0] === totals[1]) return -2; // tied: an extra end decides it
  return totals[0] > totals[1] ? 0 : 1;
}

// Named bands on the recalibrated scale, where the top weights sit close
// together: each label covers the speeds nearer its stop than the next.
export function describeShot(speed, weights) {
  if (speed < (weights.guard + weights.draw) / 2) return 'Guard weight';
  if (speed < (weights.draw + weights.raise) / 2) return 'Draw weight';
  if (speed < (weights.raise + weights.hit) / 2) return 'Raise weight';
  if (speed < (weights.hit + weights.peel) / 2) return 'Hit weight';
  return 'Peel weight';
}
