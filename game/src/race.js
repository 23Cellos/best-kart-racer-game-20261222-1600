// The race itself: grid placement, countdown, stepping every kart through
// physics, progress/laps/positions, surface effects, collisions, pickups,
// items, hazards and the finish. render.js only paints race state;
// main.js owns screens (menu/pause) around race.phase.
import { KART, RACE, WORLD, SURFACES, TRACK } from './config.js';
import { buildTrack, nearestOnTrack, projectShortcut, surfaceAt, onBoostPad, pointAt, wrapAngle, forwardSamples } from './track.js';
import { createKart, stepKartPhysics, computeAiControl, rubberBandFactor } from './karts.js';
import { createItemBoxes, tryPickups, updateItemBoxes, useItem, updateBombs } from './items.js';
import { createEffects, updateEffects, addSkid, addPopup, addShake, burst, confetti } from './effects.js';

export const PHASE_MENU = 'menu';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISHED = 'finished';

export function formatRaceTime(seconds) {
  if (!seconds || !Number.isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

export function ordinal(n) {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (suffixes[(v - 20) % 10] || suffixes[v] || suffixes[0]);
}

export function createRace(random) {
  const track = buildTrack(random);
  const race = {
    random,
    track,
    fx: createEffects(random),
    karts: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => createKart(i)),
    itemBoxes: createItemBoxes(track, random),
    bombs: [],
    phase: PHASE_MENU,
    raceTime: 0,
    countdown: 0,
    lapsTotal: RACE.lapsDefault,
    banner: null,        // {text, color, timer, max}
    playerMessage: '',   // transient HUD message
    playerMessageTimer: 0,
    results: null,
    finishCounter: 0,
    playerFinished: false,
    cameraHint: 0,
    onPlayerMessage(msg) {
      this.playerMessage = msg;
      this.playerMessageTimer = 2.6;
    },
    resetToGrid() { resetToGrid(this); },
    startCountdown() {
      resetToGrid(this);
      this.phase = PHASE_COUNTDOWN;
      this.countdown = RACE.countdownTime;
      this.raceTime = 0;
      this.results = null;
      this.playerFinished = false;
      this.finishCounter = 0;
      this.bombs.length = 0;
      this.fx = createEffects(this.random);
      this.itemBoxes = createItemBoxes(this.track, this.random);
      this.banner = null;
    },
    startRaceNow() {
      // Screenshot staging: skip the countdown lights.
      resetToGrid(this);
      this.phase = PHASE_RACE;
      this.raceTime = 0;
      this.results = null;
      this.playerFinished = false;
      this.finishCounter = 0;
    },
    toMenu() {
      resetToGrid(this);
      this.phase = PHASE_MENU;
      this.results = null;
      this.playerFinished = false;
      this.banner = null;
      this.playerMessage = '';
    },
  };
  resetToGrid(race);
  return race;
}

/** Place the 8 karts on the 2x4 starting grid behind the finish line. */
export function resetToGrid(race) {
  const track = race.track;
  const gridOrder = [2, 1, 3, 6, 0, 4, 7, 5]; // player (0) starts in row 3, left
  for (let slot = 0; slot < 8; slot += 1) {
    const kartIdx = gridOrder[slot];
    const kart = race.karts[kartIdx];
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    const behindPx = 70 + row * 72;
    const backIdx = track.count - behindPx / track.spacing;
    const lane = col === 0 ? -42 : 42;
    const p = pointAt(track, backIdx, lane);
    kart.x = p.x;
    kart.y = p.y;
    kart.angle = p.angle;
    kart.vx = 0; kart.vy = 0;
    kart.speed = 0; kart.fwdSpeed = 0; kart.latSpeed = 0;
    kart.rawIndex = (Math.round(backIdx) % track.count + track.count) % track.count;
    kart.lateralPx = lane;
    kart.progress = kart.rawIndex - track.count; // unwrapped: just before the line
    kart.lap = 0;
    kart.lapStart = 0; kart.lastLap = 0; kart.bestLap = 0;
    kart.finished = false; kart.finishTime = 0; kart.finishOrder = 0;
    kart.item = null; kart.pendingItem = null; kart.itemSpin = 0;
    kart.itemReadyTimer = 0; kart.bombCooldown = 0; kart.stuckTime = 0; kart.hintCooldown = 0;
    kart.driftCharge = 0; kart.drifting = false; kart.wasDrifting = false;
    kart.boostTimer = 0; kart.driftBoostTimer = 0;
    kart.shieldTimer = 0; kart.spinTimer = 0; kart.invulnTimer = 0;
    kart.slipperyTimer = 0; kart.offroadTimer = 0; kart.wrongWayTimer = 0;
    kart.stuckTimer = 0; kart.recoveryTimer = 0;
    kart.aiItemCooldown = 1.2 + slot * 0.35;
    kart.topMul = 1;
    kart.hasSkid = false;
    kart.surface = 'asphalt';
    kart.place = slot + 1;
  }
  race.raceTime = 0;
  race.bombs.length = 0;
  race.finishCounter = 0;
  updatePositions(race);
}

/**
 * Teleport a kart to a continuous progress position (in samples, unwrapped).
 * Used by screenshot staging to set up a final-lap finish. Progress between
 * shortcut A and B on the shortcut mapping places it on the dirt lane.
 */
export function placeKartAtProgress(race, kart, progressSamples, lateral) {
  const track = race.track;
  const sc = track.shortcut;
  const n = track.count;
  const rawFloat = ((progressSamples % n) + n) % n;
  const lapBase = Math.floor(progressSamples / n);
  // Is this progress inside the shortcut's mapped window for this lap?
  const aProgress = lapBase * n + sc.aIndex;
  const bProgress = aProgress + sc.delta;
  let placed = false;
  if (progressSamples > aProgress && progressSamples < bProgress) {
    const t = (progressSamples - aProgress) / sc.delta;
    const sp = shortcutPointForT(track, t);
    kart.x = sp.x - sp.dy * (lateral || 0);
    kart.y = sp.y + sp.dx * (lateral || 0);
    kart.angle = Math.atan2(sp.dy, sp.dx);
    placed = true;
  }
  if (!placed) {
    const p = pointAt(track, rawFloat, lateral || 0);
    kart.x = p.x;
    kart.y = p.y;
    kart.angle = p.angle;
  }
  kart.vx = Math.cos(kart.angle) * 60;
  kart.vy = Math.sin(kart.angle) * 60;
  kart.rawIndex = Math.round(rawFloat) % n;
  kart.progress = progressSamples;
  kart.lap = Math.max(0, Math.floor(progressSamples / n));
  kart.lateralPx = lateral || 0;
  kart.lapStart = race.raceTime;
  kart.finished = false;
}

function shortcutPointForT(track, t) {
  // t along shortcut polyline by arc length fraction.
  const sc = track.shortcut;
  const target = t * sc.length;
  let i = 0;
  while (i < sc.cum.length - 2 && sc.cum[i + 1] < target) i += 1;
  const a = sc.points[i];
  const b = sc.points[i + 1];
  const segLen = sc.cum[i + 1] - sc.cum[i] || 1;
  const f = (target - sc.cum[i]) / segLen;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: a.x + dx * f, y: a.y + dy * f, dx: dx / len, dy: dy / len };
}

/** One fixed step of the whole race. playerCtrl from input (or autopilot in shots). */
export function stepRace(race, playerCtrl, dt) {
  const track = race.track;
  const fx = race.fx;

  if (race.playerMessageTimer > 0) {
    race.playerMessageTimer -= dt;
    if (race.playerMessageTimer <= 0) race.playerMessage = '';
  }
  if (race.banner) {
    race.banner.timer -= dt;
    if (race.banner.timer <= 0) race.banner = null;
  }

  if (race.phase === PHASE_COUNTDOWN) {
    race.countdown -= dt;
    // Revving on the grid: tiny smoke puffs from exhausts.
    if (race.random() < 0.3) {
      const kart = race.karts[Math.floor(race.random() * race.karts.length)];
      burst(fx, kart.x - Math.cos(kart.angle) * 20, kart.y - Math.sin(kart.angle) * 20, '#cfc8bb', 1, 40, 0.4, 5, 2);
    }
    if (race.countdown <= 0) {
      race.phase = PHASE_RACE;
      race.banner = { text: 'GO!', color: '#7fe0a8', timer: 1.1, max: 1.1 };
      for (const kart of race.karts) {
        kart.lapStart = 0; // progress is already unwrapped just behind the line
      }
    }
    updateEffects(fx, dt);
    return;
  }

  if (race.phase === PHASE_MENU) {
    updateEffects(fx, dt);
    return;
  }

  const racing = race.phase === PHASE_RACE || race.phase === PHASE_FINISHED;
  if (racing) race.raceTime += dt; // late finishers keep real times behind the panel

  // Controls per kart.
  const controls = new Map();
  for (const kart of race.karts) {
    if (kart.isPlayer) {
      controls.set(kart, playerCtrl && !race.playerFinished ? playerCtrl : computeAiControl(kart, race, dt));
    } else {
      controls.set(kart, computeAiControl(kart, race, dt));
    }
  }

  // Physics, surface, progress.
  for (const kart of race.karts) {
    const ctrl = controls.get(kart);
    kart.topMul = rubberBandFactor(kart, race);

    // Surface from geometry (before the move, so pads/puddles feel instant).
    const near = nearestOnTrack(track, kart.x, kart.y);
    const proj = projectShortcut(track, kart.x, kart.y);
    let surf = surfaceAt(track, kart.x, kart.y, near, proj);
    if (kart.slipperyTimer > 0 && surf.name === 'asphalt') surf = { name: 'puddle', ...SURFACES.puddle };
    kart.surface = surf.name;
    kart.surfaceInfo = surf;
    kart.lateralPx = near.lateral;
    kart.nearIndex = near.index;
    kart.shortcutProj = proj;

    const prevX = kart.x;
    const prevY = kart.y;
    const prevProgress = kart.progress;
    stepKartPhysics(kart, ctrl, dt, surf, fx);

    // Use item (edge from input; AI sets useItem in its control).
    if (ctrl.useItem) useItem(kart, race);

    // First-time-player rescue hint: wedged against a wall or hedge while
    // holding the throttle for over a second gets a quiet nudge, not a freeze.
    if (kart.hintCooldown > 0) kart.hintCooldown -= dt;
    if (kart.isPlayer && racing) {
      if (kart.speed < 15 && ctrl.throttle > 0.5 && kart.spinTimer <= 0) kart.stuckTime += dt;
      else kart.stuckTime = 0;
      if (kart.stuckTime > 1.2 && kart.hintCooldown <= 0) {
        race.onPlayerMessage(kart.surface === 'grass' ? 'Off track! Steer back to the road' : 'Wedged? Reverse with S, then steer for the road');
        kart.hintCooldown = 6;
        kart.stuckTime = 0;
      }
    }

    // Walls: beyond the hedge the world pushes back, unless on the shortcut.
    applyWallsAndObstacles(race, kart, near, proj);

    // Boost pads.
    const nearAfter = nearestOnTrack(track, kart.x, kart.y);
    if (onBoostPad(track, nearAfter.index, nearAfter.lateral) && kart.fwdSpeed > 30 && kart.spinTimer <= 0) {
      if (kart.boostTimer <= 0) {
        kart.boostTimer = Math.max(kart.boostTimer, 0.8);
        if (kart.isPlayer) race.onPlayerMessage('Boost pad!');
        burst(fx, kart.x, kart.y, '#ffe9a8', 6, 140, 0.35, 5, 2);
      }
    }

    // Ectoplasm: slippery slide, no spin.
    if (surf.name === 'puddle') {
      kart.slipperyTimer = Math.max(kart.slipperyTimer, 0.65);
      if (race.random() < 0.35) burst(fx, kart.x, kart.y, '#57e389', 2, 90, 0.3, 4, 2);
    }

    // Skid marks while drifting hard or sliding sideways.
    emitSkids(race, kart, prevX, prevY);

    // Progress along the loop (shortcut-aware), lap and wrong-way.
    updateKartProgress(race, kart, dt, prevProgress);
    void prevX; void prevY;
  }

  // Kart-to-kart bumps.
  collideKarts(race);

  if (racing) {
    updateItemBoxes(race, dt);
    tryPickups(race, dt);
    updateBombs(race, dt);
    updateFinishedKarts(race);
    if (race.phase === PHASE_FINISHED) buildResults(race);
  }

  updatePositions(race);
  if (race.phase === PHASE_FINISHED && race.results) buildResults(race);
  updateEffects(fx, dt);
}

function emitSkids(race, kart, prevX, prevY) {
  const sliding = kart.drifting || Math.abs(kart.latSpeed) > 130;
  const dusty = kart.surface === 'grass' || kart.surface === 'dirt';
  if (!sliding && !dusty) {
    kart.hasSkid = false;
    return;
  }
  if (kart.hasSkid && Math.hypot(kart.x - kart.skidX, kart.y - kart.skidY) > 9) {
    addSkid(race.fx, kart.skidX, kart.skidY, kart.x, kart.y, sliding);
    kart.skidX = kart.x;
    kart.skidY = kart.y;
  } else if (!kart.hasSkid) {
    kart.skidX = kart.x;
    kart.skidY = kart.y;
    kart.hasSkid = true;
  }
}

function applyWallsAndObstacles(race, kart, nearBefore, projBefore) {
  const track = race.track;
  const near = nearestOnTrack(track, kart.x, kart.y);
  const proj = projectShortcut(track, kart.x, kart.y);
  const onShortcut = proj.dist < 135;
  const dist = onShortcut ? Math.min(near.dist, proj.dist + 120) : near.dist;
  if (dist > TRACK.wallHalf) {
    // Push back toward the centreline along its normal.
    const s = near.sample;
    const target = s.x + s.nx * near.lateral * (TRACK.wallHalf / Math.max(1, near.dist));
    const targetY = s.y + s.ny * near.lateral * (TRACK.wallHalf / Math.max(1, near.dist));
    const push = 0.42;
    kart.x += (target - kart.x) * push;
    kart.y += (targetY - kart.y) * push;
    // Bleed velocity into the wall, with a spark and a thud of shake for the player.
    const into = kart.vx * s.nx * Math.sign(near.lateral) + kart.vy * s.ny * Math.sign(near.lateral);
    if (into > 0) {
      kart.vx -= s.nx * Math.sign(near.lateral) * into * 0.85;
      kart.vy -= s.ny * Math.sign(near.lateral) * into * 0.85;
      if (kart.isPlayer && into > 120) {
        addShake(race.fx, 4);
        burst(race.fx, kart.x, kart.y, '#ffe9a8', 8, 180, 0.3, 5, 2);
      }
    }
  }
  // World bounds.
  kart.x = Math.max(50, Math.min(WORLD.w - 50, kart.x));
  kart.y = Math.max(50, Math.min(WORLD.h - 50, kart.y));

  // Obstacle circles (manor, trunks, pumpkin piles): push out and bounce.
  for (const ob of track.obstacles) {
    const dx = kart.x - ob.x;
    const dy = kart.y - ob.y;
    const minD = ob.r + KART.radius;
    const d2 = dx * dx + dy * dy;
    if (d2 < minD * minD && d2 > 0.01) {
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      kart.x = ob.x + nx * minD;
      kart.y = ob.y + ny * minD;
      const vn = kart.vx * nx + kart.vy * ny;
      if (vn < 0) {
        kart.vx -= 1.7 * vn * nx;
        kart.vy -= 1.7 * vn * ny;
        kart.vx *= 0.55;
        kart.vy *= 0.55;
        if (kart.isPlayer && vn < -110) addShake(race.fx, 5);
        burst(race.fx, kart.x, kart.y, '#e8dcc0', 5, 130, 0.3, 5, 2);
      }
    }
  }
  void nearBefore; void projBefore;
}

function updateKartProgress(race, kart, dt, prevProgress) {
  const track = race.track;
  const near = nearestOnTrack(track, kart.x, kart.y);
  const proj = projectShortcut(track, kart.x, kart.y);

  // Raw sample: shortcut projection wins inside its corridor.
  let rawFloat = near.index;
  if (proj.dist < 125) {
    const sc = track.shortcut;
    rawFloat = (sc.aIndex + proj.t * sc.delta) % track.count;
  }
  kart.rawIndex = Math.round(rawFloat) % track.count;
  kart.lateralPx = near.lateral;

  // Unwrap against the previous raw index so progress is continuous.
  let delta = rawFloat - ((kart.progress % track.count) + track.count) % track.count;
  delta = ((delta % track.count) + track.count * 1.5) % track.count - track.count / 2;
  // Clamp wild jumps (e.g. a bump across the infield) to something physical.
  const maxDelta = Math.max(3, (kart.speed * dt) / track.spacing + 3);
  if (delta > maxDelta && kart.speed > 1) delta = maxDelta;
  if (delta < -maxDelta) delta = -maxDelta;
  kart.progress += delta;

  // Wrong way: sustained backwards progress at speed.
  if (delta < -0.2 && kart.speed > 120 && !kart.finished) kart.wrongWayTimer += dt;
  else kart.wrongWayTimer = Math.max(0, kart.wrongWayTimer - dt * 2);
  void prevProgress;

  if (kart.finished) return; // laps still count in PHASE_FINISHED for late rivals
  const n = track.count;
  if (kart.progress >= (kart.lap + 1) * n && kart.progress < (kart.lap + 2) * n) {
    const lapTime = race.raceTime - kart.lapStart;
    kart.lastLap = lapTime;
    if (kart.bestLap === 0 || lapTime < kart.bestLap) kart.bestLap = lapTime;
    kart.lap += 1;
    kart.lapStart = race.raceTime;
    if (kart.isPlayer) {
      if (kart.lap >= race.lapsTotal) {
        finishKart(race, kart);
      } else if (kart.lap === race.lapsTotal - 1) {
        race.banner = { text: 'FINAL LAP!', color: '#ffb35c', timer: 1.8, max: 1.8 };
      } else {
        race.banner = { text: `LAP ${kart.lap + 1}`, color: '#fff6e8', timer: 1.4, max: 1.4 };
      }
    } else if (kart.lap >= race.lapsTotal) {
      finishKart(race, kart);
    }
  }
}

function finishKart(race, kart) {
  kart.finished = true;
  kart.finishTime = race.raceTime;
  race.finishCounter += 1;
  kart.finishOrder = race.finishCounter;
  if (kart.isPlayer) {
    race.playerFinished = true;
    race.phase = PHASE_FINISHED;
    confetti(race.fx, kart.x, kart.y);
    addShake(race.fx, 3);
    buildResults(race);
  } else {
    // Small popup when a rival finishes ahead of the player.
    if (!race.playerFinished) {
      addPopup(race.fx, kart.x, kart.y - 40, `${kart.short} finished`, '#ffd28a');
    }
  }
}

export function buildResults(race) {
  const ordered = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  race.results = ordered.map((k) => ({
    kart: k,
    place: ordered.indexOf(k) + 1,
    time: k.finished ? k.finishTime : 0,
    bestLap: k.bestLap,
    isPlayer: k.isPlayer,
  }));
  const playerPlace = ordered.indexOf(race.karts[0]) + 1;
  race.results.playerPlace = playerPlace;
  return race.results;
}

export function updatePositions(race) {
  const ordered = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  ordered.forEach((k, i) => { k.place = i + 1; });
  race.standings = ordered;
  // Player position change popup.
  const player = race.karts[0];
  if (race.phase === PHASE_RACE && player.lastPlace !== undefined && player.lastPlace !== player.place) {
    const gained = player.place < player.lastPlace;
    addPopup(race.fx, player.x, player.y - 44, gained ? `P${player.place} ▲` : `P${player.place} ▼`, gained ? '#7fe0a8' : '#ffb35c');
  }
  if (player) player.lastPlace = player.place;
}

function updateFinishedKarts(race) {
  // When everyone has finished (or 20s after the player), the results are final anyway;
  // unfinished AI keep lapping behind the panel in PHASE_FINISHED via stepRace cruise.
  void race;
}

function collideKarts(race) {
  const karts = race.karts;
  for (let i = 0; i < karts.length; i += 1) {
    for (let j = i + 1; j < karts.length; j += 1) {
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minD = KART.radius * 2;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD || d2 < 0.01) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const overlap = (minD - d) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      // Exchange a little normal velocity: a friendly bump, not a crash.
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const vn = rvx * nx + rvy * ny;
      if (vn < 0) {
        const impulse = -vn * 0.55;
        a.vx -= nx * impulse;
        a.vy -= ny * impulse;
        b.vx += nx * impulse;
        b.vy += ny * impulse;
        if ((a.isPlayer || b.isPlayer) && vn < -160) {
          addShake(race.fx, 3);
          burst(race.fx, (a.x + b.x) / 2, (a.y + b.y) / 2, '#ffe9a8', 5, 140, 0.25, 4, 2);
        }
      }
    }
  }
}

/** Angle helper re-exported for render/shots convenience. */
export function angleDifference(a, b) {
  return wrapAngle(b - a);
}
export { forwardSamples };
