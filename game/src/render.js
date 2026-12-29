// All drawing: pebbled ice, house rings, granite stones with coloured
// handles, sweepers and their brush trail, the traditional scoreboard,
// aiming line and the title / end / match overlays.

import { AIM, MATCH, SHEET, STONE_RADIUS, TEAMS, TITLE_BUTTONS, VIEW, WEIGHTS, weightFrac } from './config.js';
import { distanceToTee, inHouse } from './physics.js';
import { scoreEnd, stonesLeftFor } from './rules.js';

let iceCanvas = null;

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// The ice is painted once: pale blue-white with pebble speckle, skate
// scratches and a soft sheen down the middle of the sheet.
function buildIce() {
  iceCanvas = document.createElement('canvas');
  iceCanvas.width = VIEW.width;
  iceCanvas.height = VIEW.height;
  const g = iceCanvas.getContext('2d');
  const rand = seededRandom(20261229);
  g.fillStyle = '#10233c';
  g.fillRect(0, 0, VIEW.width, VIEW.height);
  const boards = g.createLinearGradient(0, SHEET.top - 16, 0, SHEET.bottom + 16);
  boards.addColorStop(0, '#274a73');
  boards.addColorStop(0.5, '#1b3a5f');
  boards.addColorStop(1, '#122a47');
  g.fillStyle = boards;
  roundRect(g, SHEET.left - 14, SHEET.top - 14, SHEET.right - SHEET.left + 28, SHEET.bottom - SHEET.top + 28, 18);
  g.fill();
  const ice = g.createLinearGradient(0, SHEET.top, 0, SHEET.bottom);
  ice.addColorStop(0, '#dceefb');
  ice.addColorStop(0.5, '#f4fbff');
  ice.addColorStop(1, '#d7e9f7');
  g.fillStyle = ice;
  roundRect(g, SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 10);
  g.fill();
  g.save();
  roundRect(g, SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 10);
  g.clip();
  for (let i = 0; i < 5200; i++) {
    const x = SHEET.left + rand() * (SHEET.right - SHEET.left);
    const y = SHEET.top + rand() * (SHEET.bottom - SHEET.top);
    g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(150,190,225,0.35)';
    g.beginPath();
    g.arc(x, y, 0.8 + rand() * 1.5, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = 'rgba(140,180,215,0.16)';
  for (let i = 0; i < 90; i++) {
    const x = SHEET.left + rand() * (SHEET.right - SHEET.left);
    const y = SHEET.top + rand() * (SHEET.bottom - SHEET.top);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 30 + rand() * 130, y + (rand() - 0.5) * 14);
    g.stroke();
  }
  drawSheetMarkings(g);
  // Painted rink logo under the ice, the way clubs brand a sheet.
  g.save();
  g.translate(492, SHEET.centreY + 128);
  g.fillStyle = 'rgba(29,95,209,0.13)';
  g.font = '900 37px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('HAMMER & HOUSE CURLING CLUB', 0, 0);
  g.font = '700 19px system-ui, sans-serif';
  g.fillStyle = 'rgba(217,38,50,0.16)';
  g.fillText('EST. 2026 · SHEET 1 · GOOD CURLING', 0, 32);
  g.restore();
  g.restore();
}

function drawSheetMarkings(g) {
  const mid = SHEET.centreY;
  // Centre line and side lines.
  g.strokeStyle = 'rgba(30,80,150,0.55)';
  g.lineWidth = 2;
  line(g, SHEET.left + 8, mid, SHEET.right - 8, mid);
  g.strokeStyle = 'rgba(30,80,150,0.8)';
  g.lineWidth = 3;
  line(g, SHEET.left + 6, SHEET.top + 4, SHEET.right - 6, SHEET.top + 4);
  line(g, SHEET.left + 6, SHEET.bottom - 4, SHEET.right - 6, SHEET.bottom - 4);
  // Hog lines, back line, tee line.
  g.strokeStyle = '#c22633';
  g.lineWidth = 5;
  line(g, SHEET.nearHogX, SHEET.top + 4, SHEET.nearHogX, SHEET.bottom - 4);
  line(g, SHEET.farHogX, SHEET.top + 4, SHEET.farHogX, SHEET.bottom - 4);
  g.strokeStyle = 'rgba(30,80,150,0.75)';
  g.lineWidth = 3;
  line(g, SHEET.backLineX, SHEET.top + 4, SHEET.backLineX, SHEET.bottom - 4);
  line(g, SHEET.teeX, SHEET.top + 4, SHEET.teeX, SHEET.bottom - 4);
  // The house: blue 12-foot, white, red 4-foot, white button.
  const rings = ['#1d5fd1', '#ffffff', '#d92632', '#ffffff'];
  SHEET.ringRadii.forEach((radius, i) => {
    g.fillStyle = rings[i];
    g.beginPath();
    g.arc(SHEET.teeX, mid, radius, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(20,50,90,0.35)';
    g.lineWidth = 1.5;
    g.stroke();
  });
  g.fillStyle = '#10233c';
  g.beginPath();
  g.arc(SHEET.teeX, mid, 3.5, 0, Math.PI * 2);
  g.fill();
  // Hacks: the footholds the delivery starts from.
  g.fillStyle = '#33475e';
  roundRect(g, SHEET.hackX - 26, mid - 34, 12, 24, 4);
  g.fill();
  roundRect(g, SHEET.hackX - 26, mid + 10, 12, 24, 4);
  g.fill();
  // Labels a curler reads at a glance.
  g.fillStyle = 'rgba(20,55,100,0.75)';
  g.font = '700 13px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('HOG LINE', SHEET.farHogX, SHEET.top + 22);
  g.fillText('BACK LINE', SHEET.backLineX, SHEET.top + 22);
  g.fillText('FREE GUARD ZONE', (SHEET.farHogX + SHEET.teeX) / 2, SHEET.bottom - 12);
}

function line(g, x1, y1, x2, y2) {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function drawScene(g, state) {
  if (!iceCanvas) buildIce();
  g.drawImage(iceCanvas, 0, 0);
  drawTrails(g, state);
  drawBrushMarks(g, state);
  if (state.phase === 'aim') drawAim(g, state);
  const counting = new Set(scoreEnd(state.stones).counting.map((s) => s.id));
  for (const stone of state.stones) drawStone(g, stone, counting.has(stone.id));
  for (const chip of state.particles || []) {
    g.fillStyle = `rgba(255,255,255,${Math.min(0.95, chip.life).toFixed(2)})`;
    g.beginPath();
    g.arc(chip.x, chip.y, 2.2, 0, Math.PI * 2);
    g.fill();
  }
  if (state.delivered && state.delivered.moving) drawSweepers(g, state);
  drawSkip(g, state);
  drawScoreboard(g, state);
  drawBottomBar(g, state);
  if (state.phase === 'title') drawTitle(g, state);
  if (state.phase === 'endSummary') drawEndSummary(g, state);
  if (state.phase === 'matchOver') drawMatchOver(g, state);
}

// The sliding path: a pale polished track behind each moving stone,
// clearest at the stone and feathering out along its tail. Once the
// stone rests, trailAlpha fades the whole track away (see main.js), so
// no tail is left hanging on the ice.
function drawTrails(g, state) {
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const stone of state.stones) {
    const points = stone.trail;
    if (!points || points.length < 2 || stone.trailAlpha <= 0) continue;
    for (let i = 1; i < points.length; i++) {
      const t = i / (points.length - 1); // 0 at the tail, 1 at the stone
      const alpha = stone.trailAlpha * (0.03 + 0.3 * t * t);
      g.strokeStyle = `rgba(140,185,220,${alpha.toFixed(3)})`;
      g.lineWidth = STONE_RADIUS * 0.78;
      g.beginPath();
      g.moveTo(points[i - 1].x, points[i - 1].y);
      g.lineTo(points[i].x, points[i].y);
      g.stroke();
      g.strokeStyle = `rgba(255,255,255,${(alpha * 0.85).toFixed(3)})`;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(points[i - 1].x, points[i - 1].y);
      g.lineTo(points[i].x, points[i].y);
      g.stroke();
    }
  }
  g.restore();
}

function drawBrushMarks(g, state) {
  for (const mark of state.brushMarks) {
    const life = Math.max(0, Math.min(1, mark.life));
    // Brush work always leaves a clear warm-yellow trail, whichever team
    // is sweeping and whether the brushes favour a side. The colour never
    // changes with the steering side: sweepSide flips between 0 and ±1 as
    // the mouse moves during one sweep, and recolouring on that made the
    // trail jump between yellow and deep orange. Steering direction reads
    // from the marks sitting offset toward that side instead. Marks are
    // laid fresh every frame while sweeping and fade over about 1.8
    // seconds once the brushes stop.
    g.strokeStyle = `rgba(255,190,40,${(life * 0.8).toFixed(3)})`;
    g.lineWidth = 11;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(mark.x - 15, mark.y + mark.sway);
    g.lineTo(mark.x + 15, mark.y - mark.sway);
    g.stroke();
    g.strokeStyle = `rgba(255,244,200,${(life * 0.55).toFixed(3)})`;
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(mark.x - 15, mark.y + mark.sway - 3);
    g.lineTo(mark.x + 15, mark.y - mark.sway - 3);
    g.stroke();
  }
}

export function drawStone(g, stone, counting) {
  const team = TEAMS[stone.team];
  g.save();
  // Stones that ran past a line simply rest at the edge of the sheet in
  // their normal colours, like stones left in the boards: no grey-out,
  // no label, never removed mid-end.
  g.translate(stone.x, stone.y);
  g.fillStyle = 'rgba(15,40,70,0.28)';
  g.beginPath();
  g.ellipse(3, 5, STONE_RADIUS, STONE_RADIUS * 0.92, 0, 0, Math.PI * 2);
  g.fill();
  const granite = g.createRadialGradient(-6, -7, 3, 0, 0, STONE_RADIUS);
  granite.addColorStop(0, '#9aa7b4');
  granite.addColorStop(0.55, '#5d6a76');
  granite.addColorStop(1, '#39434d');
  g.fillStyle = granite;
  g.beginPath();
  g.arc(0, 0, STONE_RADIUS, 0, Math.PI * 2);
  g.fill();
  const rand = seededRandom(stone.id * 7919);
  g.fillStyle = 'rgba(230,238,245,0.5)';
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * (STONE_RADIUS - 4);
    g.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1.6, 1.6);
  }
  g.strokeStyle = 'rgba(20,30,42,0.65)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(0, 0, STONE_RADIUS - 0.8, 0, Math.PI * 2);
  g.stroke();
  // Coloured handle band and the handle itself, turning with the stone.
  g.fillStyle = team.colour;
  g.beginPath();
  g.arc(0, 0, STONE_RADIUS * 0.62, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = team.dark;
  g.beginPath();
  g.arc(0, 0, STONE_RADIUS * 0.62, Math.PI * 0.15, Math.PI * 0.85);
  g.fill();
  g.rotate(stone.angle);
  g.strokeStyle = team.light;
  g.lineWidth = 4.5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-STONE_RADIUS * 0.42, 0);
  g.lineTo(STONE_RADIUS * 0.42, 0);
  g.stroke();
  g.fillStyle = '#f2f6fa';
  g.beginPath();
  g.arc(0, 0, 3.4, 0, Math.PI * 2);
  g.fill();
  g.restore();
  if (counting) {
    g.strokeStyle = 'rgba(255,196,0,0.95)';
    g.lineWidth = 2.6;
    g.setLineDash([5, 4]);
    g.beginPath();
    g.arc(stone.x, stone.y, STONE_RADIUS + 5, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }
}

// Two sweepers working the ice ahead of the moving stone, brooms scrubbing.
function drawSweepers(g, state) {
  const stone = state.delivered;
  const speed = Math.hypot(stone.vx, stone.vy) || 1;
  const ux = stone.vx / speed;
  const uy = stone.vy / speed;
  const active = state.sweeping;
  for (const side of [-1, 1]) {
    const px = stone.x + ux * 34 - uy * side * 30;
    const py = stone.y + uy * 34 + ux * side * 30;
    drawFigure(g, px, py, TEAMS[stone.team], state.time * (active ? 13 : 3) + side, active);
    // Broom from hands to the ice in front of the stone.
    const scrub = active ? Math.sin(state.time * 26 + side * 2) * 12 : 0;
    const bx = stone.x + ux * 26 - uy * scrub;
    const by = stone.y + uy * 26 + ux * scrub;
    g.strokeStyle = '#7a5a34';
    g.lineWidth = 3.4;
    line(g, px, py, bx, by);
    g.fillStyle = active ? '#ffd23e' : '#c9a227';
    g.save();
    g.translate(bx, by);
    g.rotate(Math.atan2(uy, ux));
    roundRect(g, -4, -15, 8, 30, 3);
    g.fill();
    g.restore();
  }
}

function drawFigure(g, x, y, team, phase, active) {
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(15,40,70,0.25)';
  g.beginPath();
  g.ellipse(2, 12, 13, 6, 0, 0, Math.PI * 2);
  g.fill();
  const bob = Math.sin(phase) * (active ? 2.4 : 0.8);
  g.fillStyle = '#22344a';
  roundRect(g, -7, 2 + bob * 0.3, 6, 13, 3);
  g.fill();
  roundRect(g, 2, 2 - bob * 0.3, 6, 13, 3);
  g.fill();
  g.fillStyle = team.colour;
  roundRect(g, -10, -14 + bob, 20, 19, 7);
  g.fill();
  g.fillStyle = team.dark;
  roundRect(g, -10, -2 + bob, 20, 5, 2);
  g.fill();
  g.fillStyle = '#f0c8a0';
  g.beginPath();
  g.arc(0, -20 + bob, 7.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = team.dark;
  g.beginPath();
  g.arc(0, -22 + bob, 7.5, Math.PI, Math.PI * 2);
  g.fill();
  g.restore();
}

// The skip stands behind the house holding the broom as the target.
function drawSkip(g, state) {
  if (state.phase !== 'aim' && state.phase !== 'aiThink') return;
  const team = TEAMS[state.turn];
  drawFigure(g, SHEET.teeX + 196, SHEET.centreY - 128, team, state.time * 2, false);
  g.strokeStyle = '#7a5a34';
  g.lineWidth = 3.4;
  line(g, SHEET.teeX + 192, SHEET.centreY - 112, SHEET.teeX + 178, SHEET.centreY - 66);
  g.fillStyle = '#ffd23e';
  roundRect(g, SHEET.teeX + 166, SHEET.centreY - 72, 24, 9, 3);
  g.fill();
}

function drawAim(g, state) {
  // The free-direction fan: faint bounds showing every line on offer.
  g.save();
  g.strokeStyle = 'rgba(16,60,120,0.18)';
  g.lineWidth = 2;
  g.setLineDash([3, 9]);
  for (const bound of [-AIM.maxAngle, AIM.maxAngle]) {
    g.beginPath();
    g.moveTo(SHEET.hackX, SHEET.centreY);
    g.lineTo(SHEET.hackX + Math.cos(bound) * 360, SHEET.centreY + Math.sin(bound) * 360);
    g.stroke();
  }
  g.setLineDash([]);
  g.restore();
  // The deliverer crouched in the hack, stone in hand, ready to slide out.
  drawStone(g, { id: 999, team: state.turn, x: SHEET.hackX, y: SHEET.centreY, angle: state.aimSpin * 0.7 }, false);
  drawFigure(g, SHEET.hackX - 44, SHEET.centreY + 26, TEAMS[state.turn], state.time * 2, false);
  // Direction arrow: the exact line chosen, with its angle in degrees.
  // Fixed length on purpose — it shows direction only and never stretches
  // or shrinks with the chosen weight (that reads on the weight meter).
  const ax = SHEET.hackX + Math.cos(state.aimAngle) * 128;
  const ay = SHEET.centreY + Math.sin(state.aimAngle) * 128;
  g.save();
  g.strokeStyle = TEAMS[state.turn].colour;
  g.fillStyle = TEAMS[state.turn].colour;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(SHEET.hackX + Math.cos(state.aimAngle) * 26, SHEET.centreY + Math.sin(state.aimAngle) * 26);
  g.lineTo(ax, ay);
  g.stroke();
  g.translate(ax, ay);
  g.rotate(state.aimAngle);
  g.beginPath();
  g.moveTo(16, 0);
  g.lineTo(-6, -9);
  g.lineTo(-6, 9);
  g.closePath();
  g.fill();
  g.restore();
  const degrees = (state.aimAngle * 180) / Math.PI;
  g.save();
  g.font = '800 15px system-ui, sans-serif';
  g.textAlign = 'center';
  const angleLabel = `${degrees >= 0 ? '+' : ''}${degrees.toFixed(1)}°`;
  const labelW = g.measureText(angleLabel).width + 18;
  const lx = SHEET.hackX + 66;
  const ly = SHEET.centreY - 52;
  g.fillStyle = 'rgba(10,26,46,0.88)';
  roundRect(g, lx - labelW / 2, ly - 18, labelW, 26, 8);
  g.fill();
  g.fillStyle = '#ffd23e';
  g.fillText(angleLabel, lx, ly);
  g.restore();
  // Broom target where the mouse points.
  const mx = state.mouse.x;
  const my = state.mouse.y;
  g.strokeStyle = '#7a5a34';
  g.lineWidth = 3;
  line(g, mx, my - 26, mx, my + 4);
  g.fillStyle = '#ffd23e';
  roundRect(g, mx - 15, my + 2, 30, 9, 3);
  g.fill();
}

function drawScoreboard(g, state) {
  g.fillStyle = 'rgba(10,26,46,0.92)';
  roundRect(g, 14, 10, VIEW.width - 28, 68, 12);
  g.fill();
  g.strokeStyle = 'rgba(120,180,230,0.35)';
  g.lineWidth = 1.5;
  g.stroke();
  g.textAlign = 'left';
  g.fillStyle = '#ffd23e';
  g.font = '800 25px system-ui, sans-serif';
  g.fillText('HAMMER & HOUSE', 30, 42);
  g.fillStyle = '#bcd8f2';
  g.font = '600 14px system-ui, sans-serif';
  const endLabel = state.end > MATCH.ends ? `EXTRA END` : `END ${state.end} OF ${MATCH.ends}`;
  g.fillText(`${endLabel}   ·   ${state.mode === '2p' ? 'Two players' : `${state.difficultyLabel} rival`}`, 30, 64);
  // End-by-end grid, the way a rink scoreboard hangs.
  const gridX = 512;
  const colW = 50;
  g.textAlign = 'center';
  g.font = '700 12px system-ui, sans-serif';
  g.fillStyle = '#8fb6da';
  for (let e = 1; e <= MATCH.ends; e++) g.fillText(String(e), gridX + e * colW, 28);
  g.fillText('TOTAL', gridX + (MATCH.ends + 1) * colW + 8, 28);
  TEAMS.forEach((team, t) => {
    const y = 50 + t * 22;
    g.textAlign = 'left';
    g.fillStyle = team.light;
    g.font = '800 15px system-ui, sans-serif';
    g.fillText(state.mode === '2p' ? (t === 0 ? 'RED' : 'BLUE') : team.short, gridX - 58, y);
    if (state.hammer === t) drawHammerIcon(g, gridX - 14, y - 5);
    g.textAlign = 'center';
    g.font = '700 16px system-ui, sans-serif';
    for (let e = 1; e <= MATCH.ends; e++) {
      const value = state.endScores[e - 1]?.[t];
      g.fillStyle = e === state.end ? '#ffd23e' : '#e8f2fb';
      g.fillText(value === undefined ? '·' : String(value), gridX + e * colW, y);
    }
    g.fillStyle = '#ffffff';
    g.font = '800 19px system-ui, sans-serif';
    g.fillText(String(state.totals[t]), gridX + (MATCH.ends + 1) * colW + 8, y);
    // Stones still to come this end, as little handles.
    const left = stonesLeftFor(t, state.hammer, state.thrown);
    for (let i = 0; i < MATCH.stonesPerEnd; i++) {
      g.fillStyle = i < left ? team.colour : 'rgba(140,170,200,0.25)';
      g.beginPath();
      g.arc(1026 + i * 24, y - 5, 8, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.fillRect(1026 + i * 24 - 5, y - 6.5, 10, 3);
    }
  });
  const standing = scoreEnd(state.stones);
  g.textAlign = 'right';
  g.font = '700 14px system-ui, sans-serif';
  g.fillStyle = standing.points ? TEAMS[standing.team].light : '#8fb6da';
  const sitting = standing.points
    ? `${state.mode === '2p' ? (standing.team === 0 ? 'RED' : 'BLUE') : TEAMS[standing.team].short} SITTING ${standing.points}`
    : 'HOUSE EMPTY';
  g.fillText(sitting, VIEW.width - 30, 28);
}

function drawHammerIcon(g, x, y) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.6);
  g.fillStyle = '#ffd23e';
  roundRect(g, -2, -3, 15, 6, 2);
  g.fill();
  g.fillStyle = '#b07f3c';
  roundRect(g, 3, 2, 4, 11, 2);
  g.fill();
  g.restore();
}

// Bottom bar layout: message and hint stacked in a left column, the weight
// meter in its own right-hand block. Every text sits in a fixed slot —
// shot name and percentage top-left of the meter, turn/charging top-right
// (one slot, never both), tick labels under the bar — so nothing overlaps.
function drawBottomBar(g, state) {
  const top = VIEW.height - 58;
  g.fillStyle = 'rgba(10,26,46,0.92)';
  roundRect(g, 14, top, VIEW.width - 28, 50, 12);
  g.fill();
  g.strokeStyle = 'rgba(120,180,230,0.35)';
  g.stroke();
  g.textAlign = 'left';
  g.fillStyle = '#e8f2fb';
  g.font = '600 15px system-ui, sans-serif';
  g.fillText(state.message, 30, top + 20, 548);
  g.fillStyle = '#8fb6da';
  g.font = '600 12.5px system-ui, sans-serif';
  g.fillText(state.hint, 30, top + 40, 548);
  if (state.phase === 'aim') drawWeightMeter(g, state, top);
}

function drawWeightMeter(g, state, top) {
  const x = 604;
  const w = VIEW.width - 30 - x; // 646 wide, right edge aligned with the bar
  const barY = top + 24;
  const frac = weightFrac(state.aimSpeed);
  // Top row: shot name + percentage on the left, turn (or charging) right.
  g.textAlign = 'left';
  g.font = '800 15px system-ui, sans-serif';
  g.fillStyle = '#ffffff';
  g.fillText(`${state.aimLabel} · ${Math.round(frac * 100)}%`, x, top + 17);
  g.textAlign = 'right';
  if (state.charging) {
    g.fillStyle = '#ff9d3c';
    g.font = '800 13px system-ui, sans-serif';
    g.fillText('CHARGING — release to deliver', x + w, top + 17);
  } else {
    g.fillStyle = '#ffd23e';
    g.font = '700 13px system-ui, sans-serif';
    g.fillText(state.aimSpin < 0 ? '⟲ in-turn' : '⟳ out-turn', x + w, top + 17);
  }
  // The bar itself, filled to the chosen weight.
  g.fillStyle = 'rgba(140,180,220,0.25)';
  roundRect(g, x, barY, w, 11, 5.5);
  g.fill();
  const grad = g.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#57b6ff');
  grad.addColorStop(0.7, '#ffd23e');
  grad.addColorStop(1, '#ff5a3c');
  g.fillStyle = grad;
  roundRect(g, x, barY, Math.max(11, w * frac), 11, 5.5);
  g.fill();
  // Named-weight ticks with labels under the bar, spaced by stopping
  // distance so guard/draw/hit/peel read where the stone would finish.
  g.fillStyle = '#dceefb';
  g.font = '700 10.5px system-ui, sans-serif';
  g.textAlign = 'center';
  for (const [label, speed] of [['GUARD', WEIGHTS.guard], ['DRAW', WEIGHTS.draw], ['HIT', WEIGHTS.hit], ['PEEL', WEIGHTS.peel]]) {
    const tx = x + weightFrac(speed) * w;
    g.fillRect(tx - 1, barY - 3, 2, 4);
    g.fillText(label, tx, barY + 23);
  }
}

function overlayPanel(g, w, h) {
  g.fillStyle = 'rgba(6,18,34,0.62)';
  g.fillRect(0, 0, VIEW.width, VIEW.height);
  g.fillStyle = 'rgba(12,32,56,0.96)';
  roundRect(g, (VIEW.width - w) / 2, (VIEW.height - h) / 2, w, h, 20);
  g.fill();
  g.strokeStyle = 'rgba(255,210,62,0.6)';
  g.lineWidth = 2;
  g.stroke();
}

function drawTitle(g, state) {
  overlayPanel(g, 680, 500);
  g.textAlign = 'center';
  g.fillStyle = '#ffd23e';
  g.font = '900 54px system-ui, sans-serif';
  g.fillText('HAMMER & HOUSE', VIEW.width / 2, 192);
  g.fillStyle = '#dceefb';
  g.font = '600 19px system-ui, sans-serif';
  g.fillText('Six ends. Eight stones a side. Last stone wins ends —', VIEW.width / 2, 228);
  g.fillText('guard it, draw to it, or take it out.', VIEW.width / 2, 254);
  g.font = '600 16px system-ui, sans-serif';
  g.fillStyle = '#9fc4e8';
  const lines = [
    'Mouse or touch picks any direction · hold to charge the weight',
    'A/D chooses the turn · release (or Space) to deliver',
    'Hold to sweep: the stone carries farther, and brushing',
    'above or below it steers the line that way',
    'Free guard zone: opening guards cannot be removed',
  ];
  lines.forEach((text, i) => g.fillText(text, VIEW.width / 2, 292 + i * 25));
  // Mode buttons: click or tap to start. The selected mode (chosen with
  // the 1-4 keys) is outlined in gold; hover brightens, press sinks in.
  const selected = state.mode === '2p' ? '2p' : state.difficultyLabel.toLowerCase();
  for (const button of TITLE_BUTTONS) {
    const hover = state.hoverButton === button.id;
    const pressed = state.pressedButton === button.id;
    const lift = pressed ? 2 : 0;
    g.fillStyle = pressed ? '#1d4a7a' : hover ? '#26598f' : '#1a4066';
    roundRect(g, button.x, button.y + lift, button.w, button.h, 14);
    g.fill();
    g.strokeStyle = selected === button.id ? '#ffd23e' : hover ? '#bfe0ff' : 'rgba(159,196,232,0.55)';
    g.lineWidth = selected === button.id ? 3 : 2;
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = '800 22px system-ui, sans-serif';
    g.fillText(button.label, button.x + button.w / 2, button.y + lift + 30);
    g.fillStyle = '#9fc4e8';
    g.font = '600 14px system-ui, sans-serif';
    g.fillText(button.sub, button.x + button.w / 2, button.y + lift + 51);
  }
  g.font = '600 14px system-ui, sans-serif';
  g.fillStyle = '#9fc4e8';
  g.fillText('Tap or click a mode to play · keys 1-4 select, Enter starts', VIEW.width / 2, 592);
}

function drawEndSummary(g, state) {
  overlayPanel(g, 560, 300);
  g.textAlign = 'center';
  const result = state.lastEnd;
  g.fillStyle = '#ffd23e';
  g.font = '900 40px system-ui, sans-serif';
  g.fillText(state.end > MATCH.ends ? 'EXTRA END' : `END ${state.end} DONE`, VIEW.width / 2, 292);
  g.fillStyle = '#ffffff';
  g.font = '700 24px system-ui, sans-serif';
  const who = state.mode === '2p' ? (result.team === 0 ? 'Red' : 'Blue') : result.team === 0 ? 'You' : 'The rival';
  g.fillText(
    result.points === 0 ? 'Blank end — hammer stays put.' : `${who} score${result.team === 0 && state.mode !== '2p' ? '' : 's'} ${result.points}.`,
    VIEW.width / 2,
    340,
  );
  g.font = '800 30px system-ui, sans-serif';
  g.fillStyle = TEAMS[0].light;
  g.fillText(String(state.totals[0]), VIEW.width / 2 - 70, 398);
  g.fillStyle = '#9fc4e8';
  g.fillText('—', VIEW.width / 2, 398);
  g.fillStyle = TEAMS[1].light;
  g.fillText(String(state.totals[1]), VIEW.width / 2 + 70, 398);
  g.fillStyle = '#dceefb';
  g.font = '600 16px system-ui, sans-serif';
  g.fillText(`Hammer: ${state.mode === '2p' ? (state.hammer === 0 ? 'Red' : 'Blue') : state.hammer === 0 ? 'You' : 'Rival'}  ·  click for the next end`, VIEW.width / 2, 442);
}

function drawMatchOver(g, state) {
  overlayPanel(g, 620, 340);
  g.textAlign = 'center';
  g.fillStyle = '#ffd23e';
  g.font = '900 46px system-ui, sans-serif';
  const winner = state.totals[0] > state.totals[1] ? 0 : 1;
  const title = state.mode === '2p' ? (winner === 0 ? 'RED WINS' : 'BLUE WINS') : winner === 0 ? 'YOU WIN THE MATCH' : 'RIVAL TAKES IT';
  g.fillText(title, VIEW.width / 2, 300);
  g.font = '800 40px system-ui, sans-serif';
  g.fillStyle = TEAMS[0].light;
  g.fillText(String(state.totals[0]), VIEW.width / 2 - 80, 366);
  g.fillStyle = '#9fc4e8';
  g.fillText('—', VIEW.width / 2, 366);
  g.fillStyle = TEAMS[1].light;
  g.fillText(String(state.totals[1]), VIEW.width / 2 + 80, 366);
  g.fillStyle = '#dceefb';
  g.font = '600 17px system-ui, sans-serif';
  g.fillText('Click to play another match', VIEW.width / 2, 428);
}

export function houseDistanceLabel(stone) {
  if (!inHouse(stone)) return 'out of the house';
  const feet = (distanceToTee(stone) / SHEET.houseRadius) * 6;
  return `${feet.toFixed(1)} ft from the tee`;
}
