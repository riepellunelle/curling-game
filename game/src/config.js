// Sheet geometry and tuning for Hammer & House, a top-down curling game.
// The sheet is drawn left to right: hack, hog lines, house (the target rings).
// Distances are canvas pixels; the house radius stands for the real 12-foot ring.

export const VIEW = { width: 1280, height: 720 };

export const SHEET = {
  left: 26,
  right: 1254,
  top: 92,
  bottom: 648,
  centreY: 370,
  hackX: 168,
  nearHogX: 372,
  farHogX: 796,
  teeX: 1016,
  backLineX: 1162,
  houseRadius: 146,
  ringRadii: [146, 98, 50, 17],
};

export const STONE_RADIUS = 17;

// Ice physics, tuned so a draw-weight stone travels hack to tee in about
// seven seconds and curls roughly a stone-width and a half on the way.
export const ICE = {
  friction: 53, // px/s^2 of sliding deceleration on untouched ice
  curlAccel: 5.2, // lateral px/s^2 at full rotation, scaled by spin decay
  spinDecay: 0.055, // fraction of rotation lost per second
  // Stone-on-stone bounciness. Doubao's design review suggested 0.65
  // (from 0.92): struck stones carry noticeably less far, while a peel
  // still clears the house and a draw-weight tap still nudges.
  restitution: 0.65,
  tangentialRetention: 0.95, // sideways slide kept through a glancing hit
  stopSpeed: 4, // below this a stone is at rest
  // Sweeping cuts friction to this share: a draw swept for three seconds
  // carries about five feet farther, but no longer sails out the back.
  sweepFrictionScale: 0.82,
  sweepCurlScale: 0.52, // and straightens the line by this share
  sweepSteerAccel: 3.4, // lateral px/s^2 when brushes work one side: a gentle steer
  // Past the back line or a side line a stone no longer counts, as in
  // real curling. The edge of the sheet grabs it hard so it slows and
  // rests right there at the edge, in its normal colours, until the end
  // is cleared — it never slides off screen and never vanishes.
  boardsFriction: 820, // px/s^2 of deceleration once a stone is out of play
};

// Free delivery: the player picks any line within this fan and any weight
// between WEIGHTS.min and WEIGHTS.max, continuously.
export const AIM = {
  maxAngle: 0.244, // radians either side of the centre line, about 14 degrees
  chargeSeconds: 1.5, // hold-to-charge sweeps min to max weight in this long
};

// Delivery weights: release speed in px/s for the named shots. The scale
// is calibrated so full power is a back-of-the-house stone, not an automatic
// out: max weight stops just inside the back line, and only max weight plus
// sweeping the whole way carries through. Guard and draw keep their classic
// stops (front guard, tee); hit and peel are firm take-out weights whose
// shooter stays in the house after contact.
export const WEIGHTS = {
  guard: 260, // stops just past the far hog line, a front guard
  draw: 300, // stops on the tee
  raise: 308, // firm enough to raise a guard into the house
  hit: 314, // take-out weight: counter driven to the back, shooter stays
  peel: 320, // heaviest named shot: clears guards, still stops in bounds
  min: 232, // lightest delivery, short of the house
  max: 324, // full power: back of the house, inside the back line
};

// Weight as a 0..1 fraction of the scale, measured by stopping distance
// (which grows with speed squared), so the meter percentage tracks where
// the stone will actually finish rather than raw release speed.
export function weightFrac(speed) {
  const lo = WEIGHTS.min * WEIGHTS.min;
  const hi = WEIGHTS.max * WEIGHTS.max;
  return Math.max(0, Math.min(1, (speed * speed - lo) / (hi - lo)));
}

export function speedForWeightFrac(frac) {
  const lo = WEIGHTS.min * WEIGHTS.min;
  const hi = WEIGHTS.max * WEIGHTS.max;
  return Math.sqrt(lo + Math.max(0, Math.min(1, frac)) * (hi - lo));
}

export const MATCH = {
  ends: 6,
  stonesPerEnd: 8,
  freeGuardStones: 5, // opening stones protected by the free guard zone rule
};

export const TEAMS = [
  { id: 0, name: 'You', short: 'YOU', colour: '#d92632', dark: '#8f1420', light: '#ff7a72' },
  { id: 1, name: 'Rival', short: 'RIV', colour: '#1d5fd1', dark: '#123c86', light: '#7db1ff' },
];

export const DIFFICULTIES = {
  club: { label: 'Club', angleError: 0.011, weightError: 0.045, sweepSkill: 0.35 },
  pro: { label: 'Pro', angleError: 0.006, weightError: 0.026, sweepSkill: 0.65 },
  champion: { label: 'Champion', angleError: 0.0032, weightError: 0.015, sweepSkill: 0.9 },
};

// Title-screen mode buttons, in logical 1280x720 canvas coordinates so the
// renderer and the pointer hit-test share one geometry. Big enough to tap
// on a phone (64px tall) as well as click with a mouse.
export const TITLE_BUTTONS = [
  { id: 'club', label: 'Club rival', sub: 'a relaxed game', key: '1', x: 340, y: 420, w: 292, h: 64 },
  { id: 'pro', label: 'Pro rival', sub: 'a proper match', key: '2', x: 648, y: 420, w: 292, h: 64 },
  { id: 'champion', label: 'Champion rival', sub: 'no mercy', key: '3', x: 340, y: 496, w: 292, h: 64 },
  { id: '2p', label: 'Two players', sub: 'same screen, take turns', key: '4', x: 648, y: 496, w: 292, h: 64 },
];
