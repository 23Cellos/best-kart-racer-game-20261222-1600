// Track geometry: a Catmull-Rom centreline sampled every ~7px, the dirt
// shortcut polyline, surface lookup, and the static decoration layout
// (trees, tombstones, pumpkins, lanterns, puddles, boost pads, obstacles).
// Everything here is computed once at boot from config.js; the renderer
// pre-paints it and the race asks it where a kart is on the loop.
import { WORLD, TRACK_POINTS, SHORTCUT_POINTS, SHORTCUT_A, SHORTCUT_B, TRACK, SURFACES } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function distanceToSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((x - ax) * dx + (y - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const px = ax + dx * t;
  const py = ay + dy * t;
  return { dist: Math.hypot(x - px, y - py), t, x: px, y: py };
}

/** Build the sample loop, rotate it so sample 0 is the start/finish line. */
export function buildTrack(random) {
  const pts = TRACK_POINTS;
  const raw = [];
  for (let i = 0; i < pts.length; i += 1) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(8, Math.round(segLen / TRACK.sampleSpacing));
    for (let s = 0; s < steps; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  // Rotate so index 0 sits at the middle of the start straight (p0->p1 midpoint).
  const midX = (pts[0][0] + pts[1][0]) / 2;
  const midY = (pts[0][1] + pts[1][1]) / 2;
  let startAt = 0;
  let bestD = Infinity;
  for (let i = 0; i < raw.length; i += 1) {
    const d = Math.hypot(raw[i][0] - midX, raw[i][1] - midY);
    if (d < bestD) { bestD = d; startAt = i; }
  }
  const samples = [];
  for (let i = 0; i < raw.length; i += 1) {
    const [x, y] = raw[(startAt + i) % raw.length];
    const [px, py] = raw[(startAt + i - 1 + raw.length) % raw.length];
    const [nx, ny] = raw[(startAt + i + 1) % raw.length];
    let dx = nx - px;
    let dy = ny - py;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    samples.push({ x, y, dx, dy, nx: -dy, ny: dx, curvature: 0, dist: 0 });
  }
  let total = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    a.segLen = Math.hypot(b.x - a.x, b.y - a.y);
    total += a.segLen;
    a.dist = total - a.segLen;
  }
  // Curvature from heading change over a +-6 sample window.
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[(i - 6 + samples.length) % samples.length];
    const b = samples[(i + 6) % samples.length];
    const angA = Math.atan2(a.dy, a.dx);
    const angB = Math.atan2(b.dy, b.dx);
    let diff = angB - angA;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    samples[i].curvature = diff;
  }

  const track = {
    samples,
    count: samples.length,
    length: total,
    spacing: total / samples.length,
    shortcut: null,
    boostPads: [],       // {fromSample, toSample, lane}
    puddles: [],         // {x, y, r}
    obstacles: [],       // {x, y, r} circles: manor, trunks, pumpkin piles
    trees: [],
    tombstones: [],
    pumpkins: [],
    lanterns: [],
    manor: { x: 835, y: 705, w: 350, h: 190 },
  };

  const idxNear = (x, y) => {
    let bi = 0;
    let bd = Infinity;
    for (let i = 0; i < samples.length; i += 1) {
      const d = (samples[i].x - x) ** 2 + (samples[i].y - y) ** 2;
      if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  };
  track.indexNear = idxNear;

  // Shortcut: smooth Catmull-Rom through the lane points (open ends clamped
  // by repeating the terminal points), then cumulative lengths along it.
  const cp = SHORTCUT_POINTS;
  const sPts = [];
  for (let i = 0; i < cp.length - 1; i += 1) {
    const p0 = cp[Math.max(0, i - 1)];
    const p1 = cp[i];
    const p2 = cp[i + 1];
    const p3 = cp[Math.min(cp.length - 1, i + 2)];
    const steps = 14;
    for (let s = 0; s < steps; s += 1) {
      const [x, y] = catmullRom(p0, p1, p2, p3, s / steps);
      sPts.push({ x, y });
    }
  }
  sPts.push({ x: cp[cp.length - 1][0], y: cp[cp.length - 1][1] });
  const sCum = [0];
  for (let i = 1; i < sPts.length; i += 1) {
    sCum.push(sCum[i - 1] + Math.hypot(sPts[i].x - sPts[i - 1].x, sPts[i].y - sPts[i - 1].y));
  }
  const aIndex = idxNear(SHORTCUT_A[0], SHORTCUT_A[1]);
  const bIndex = idxNear(SHORTCUT_B[0], SHORTCUT_B[1]);
  track.shortcut = {
    points: sPts,
    cum: sCum,
    length: sCum[sCum.length - 1],
    aIndex,
    bIndex,
    // Forward sample delta from A to B along the main loop (wraps past 0).
    delta: (bIndex - aIndex + samples.length) % samples.length,
  };

  // Boost pads (glowing chevrons): start straight and top straight.
  const padAt = (sampleIdx, lenPx, lane) => {
    track.boostPads.push({ from: sampleIdx, to: sampleIdx + Math.round(lenPx / track.spacing), lane: lane || 0 });
  };
  padAt(idxNear(1075, 1432), 140, -30);
  padAt(idxNear(1000, 265), 160, 25);
  padAt(idxNear(2050, 800), 130, 0);

  // Ectoplasm puddles: one on the hairpin exit, one top S, one big on the shortcut.
  const puddleAtSample = (idx, lane, r) => {
    const s = samples[idx];
    track.puddles.push({ x: s.x + s.nx * lane, y: s.y + s.ny * lane, r });
  };
  puddleAtSample(idxNear(1980, 420), 30, 46);
  puddleAtSample(idxNear(1150, 310), -35, 40);
  puddleAtSample(idxNear(300, 1245), -28, 42);
  track.puddles.push({ x: 860, y: 1225, r: 52 });

  // Manor obstacle circles (the building is drawn in render.js).
  const m = track.manor;
  track.obstacles.push(
    { x: m.x + 60, y: m.y + m.h / 2, r: 95 },
    { x: m.x + m.w / 2, y: m.y + m.h / 2, r: 100 },
    { x: m.x + m.w - 60, y: m.y + m.h / 2, r: 95 },
  );

  // Trees: scattered where they clear the road and the shortcut.
  let guard = 0;
  while (track.trees.length < 34 && guard < 900) {
    guard += 1;
    const x = 90 + random() * (WORLD.w - 180);
    const y = 90 + random() * (WORLD.h - 180);
    if (nearestOnTrack(track, x, y).dist < 195) continue;
    if (projectShortcut(track, x, y).dist < 190) continue;
    if (x > m.x - 90 && x < m.x + m.w + 90 && y > m.y - 90 && y < m.y + m.h + 90) continue;
    track.trees.push({ x, y, r: 34 + random() * 22, tone: random(), trunk: 15 + random() * 6 });
  }
  for (const t of track.trees) track.obstacles.push({ x: t.x, y: t.y, r: t.trunk + 6 });

  // Graveyard: rows of tombstones in the north-west infield.
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      const x = 560 + col * 62 + (row % 2) * 26 + random() * 12;
      const y = 520 + row * 58 + random() * 10;
      if (nearestOnTrack(track, x, y).dist > 210) track.tombstones.push({ x, y, rot: (random() - 0.5) * 0.4, s: 0.85 + random() * 0.35 });
    }
  }

  // Pumpkin piles hugging a few corners (also bump obstacles).
  const pileSpots = [[1755, 1245], [360, 760], [1500, 470], [700, 1120], [1240, 1245], [2150, 560]];
  for (const [x, y] of pileSpots) {
    if (nearestOnTrack(track, x, y).dist < 150) continue;
    track.pumpkins.push({ x, y, n: 3 + Math.floor(random() * 3), seed: random() * 10 });
    track.obstacles.push({ x, y, r: 30 });
  }
  // Loose pumpkins along the shortcut's south edge.
  for (let i = 0; i < 7; i += 1) {
    const t = 0.08 + i * 0.14;
    const p = shortcutPointAt(track, t);
    track.pumpkins.push({ x: p.x + 55 + random() * 30, y: p.y + 62 + random() * 24, n: 1, seed: random() * 10 });
  }

  // Lanterns along the outer edge every ~190px.
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    const d = s.dist;
    if (Math.abs(d % 190) < track.spacing && i % 3 === 0) {
      const side = Math.sin(i * 1.7) > 0 ? 1 : -1;
      track.lanterns.push({ x: s.x + s.nx * side * (TRACK.asphaltHalf + 34), y: s.y + s.ny * side * (TRACK.asphaltHalf + 34), phase: random() * 6.28 });
    }
  }
  return track;
}

/** Nearest centreline sample (global search; 800-ish samples, cheap enough per kart-step). */
export function nearestOnTrack(track, x, y) {
  const samples = track.samples;
  let bi = 0;
  let bd = Infinity;
  for (let i = 0; i < samples.length; i += 1) {
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; bi = i; }
  }
  const s = samples[bi];
  const lx = x - s.x;
  const ly = y - s.y;
  const lateral = lx * s.nx + ly * s.ny;
  return { index: bi, dist: Math.sqrt(bd), lateral, sample: s };
}

/** Project onto the shortcut polyline: t in [0,1] A->B, distance, point, heading. */
export function projectShortcut(track, x, y) {
  const sc = track.shortcut;
  let best = { dist: Infinity, t: 0, x: sc.points[0].x, y: sc.points[0].y, dx: 1, dy: 0 };
  for (let i = 0; i < sc.points.length - 1; i += 1) {
    const a = sc.points[i];
    const b = sc.points[i + 1];
    const hit = distanceToSegment(x, y, a.x, a.y, b.x, b.y);
    if (hit.dist < best.dist) {
      const segLen = sc.cum[i + 1] - sc.cum[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      best = {
        dist: hit.dist,
        t: (sc.cum[i] + hit.t * segLen) / sc.length,
        x: hit.x, y: hit.y,
        dx: dx / len, dy: dy / len,
      };
    }
  }
  return best;
}

export function shortcutPointAt(track, t) {
  const sc = track.shortcut;
  const target = Math.max(0, Math.min(1, t)) * sc.length;
  let i = 0;
  while (i < sc.cum.length - 2 && sc.cum[i + 1] < target) i += 1;
  const a = sc.points[i];
  const b = sc.points[i + 1];
  const segLen = (sc.cum[i + 1] - sc.cum[i]) || 1;
  const f = (target - sc.cum[i]) / segLen;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: a.x + dx * f, y: a.y + dy * f, dx: dx / len, dy: dy / len };
}

/** Point `aheadPx` along the loop from sample index (float ok), offset laterally. */
export function pointAt(track, indexFloat, lateral) {
  const n = track.count;
  const idx = ((Math.floor(indexFloat) % n) + n) % n;
  const s = track.samples[idx];
  return {
    x: s.x + s.nx * (lateral || 0),
    y: s.y + s.ny * (lateral || 0),
    dx: s.dx,
    dy: s.dy,
    angle: Math.atan2(s.dy, s.dx),
    index: idx,
  };
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Forward sample distance a->b along the loop. */
export function forwardSamples(track, from, to) {
  return (to - from + track.count) % track.count;
}

/** Curvature summed over the next `px` pixels (for AI braking and kerbs). */
export function curvatureAhead(track, index, px) {
  const steps = Math.max(1, Math.round(px / track.spacing));
  let sum = 0;
  let peak = 0;
  for (let k = 0; k < steps; k += 1) {
    const s = track.samples[(index + k) % track.count];
    sum += s.curvature;
    peak = Math.max(peak, Math.abs(s.curvature));
  }
  return { sum, peak };
}

export function surfaceAt(track, x, y, near, shortcutProj) {
  for (const p of track.puddles) {
    const d = Math.hypot(x - p.x, y - p.y);
    if (d < p.r) return { name: 'puddle', ...SURFACES.puddle, puddle: p };
  }
  if (shortcutProj && shortcutProj.dist < 86) return { name: 'dirt', ...SURFACES.dirt };
  if (near.dist <= TRACK.asphaltHalf) return { name: 'asphalt', ...SURFACES.asphalt };
  if (shortcutProj && shortcutProj.dist < 135) return { name: 'dirt', ...SURFACES.dirt };
  if (near.dist <= TRACK.shoulderHalf) return { name: 'shoulder', ...SURFACES.shoulder };
  return { name: 'grass', ...SURFACES.grass };
}

/** Is the sample index inside any boost pad (with lateral check done by caller)? */
export function onBoostPad(track, index, lateral) {
  for (const pad of track.boostPads) {
    const span = pad.to - pad.from;
    const rel = (index - pad.from + track.count) % track.count;
    if (rel <= span && Math.abs(lateral - pad.lane) < 58) return true;
  }
  return false;
}
