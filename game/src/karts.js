// Kart physics and AI driving. stepKartPhysics moves one kart with an arcade
// model: decompose velocity into forward/lateral, engine + brake + drag on
// the forward part, grip kills the lateral part (much less while drifting),
// steering rotates the heading. computeAiControl turns a kart toward a
// racing-line target ahead on the centreline (or down the shortcut).
import { KART, RACER_DEFS } from './config.js';
import { pointAt, projectShortcut, shortcutPointAt, forwardSamples, curvatureAhead, wrapAngle } from './track.js';
import { flameJet, smokePuff, sparkTrail } from './effects.js';

export function createKart(defIndex) {
  const def = RACER_DEFS[defIndex];
  return {
    defIndex,
    isPlayer: !!def.isPlayer,
    name: def.name,
    short: def.short,
    color: def.color,
    dark: def.dark,
    accent: def.accent,
    hat: def.hat,
    skill: def.skill,
    lane: def.lane,
    wantsShortcut: !!def.shortcut,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0,
    steerVis: 0, speed: 0, fwdSpeed: 0, latSpeed: 0,
    surface: 'asphalt',
    rawIndex: 0, progress: 0, lap: 0,
    lapStart: 0, lastLap: 0, bestLap: 0,
    finished: false, finishTime: 0, finishOrder: 0,
    item: null, pendingItem: null, itemSpin: 0, itemTimer: 0,
    itemReadyTimer: 0, bombCooldown: 0, stuckTime: 0, hintCooldown: 0,
    driftCharge: 0, drifting: false, wasDrifting: false,
    boostTimer: 0, driftBoostTimer: 0,
    shieldTimer: 0, spinTimer: 0, spinDir: 1,
    invulnTimer: 0, slipperyTimer: 0, offroadTimer: 0,
    wrongWayTimer: 0, stuckTimer: 0, recoveryTimer: 0,
    aiPhase: defIndex * 1.37,
    aiItemCooldown: 1 + defIndex * 0.4,
    topMul: 1,
    skidX: 0, skidY: 0, hasSkid: false,
    place: defIndex + 1,
  };
}

/**
 * Advance one kart. ctrl = {throttle -1..1, steer -1..1, drift bool}.
 * surf = surface record from track.surfaceAt (topFactor/grip/drag).
 * fx may be null (headless staging skips particles).
 */
export function stepKartPhysics(kart, ctrl, dt, surf, fx) {
  if (kart.spinTimer > 0) {
    kart.spinTimer -= dt;
    kart.angle += kart.spinDir * (7 + 10 * Math.max(0, kart.spinTimer)) * dt;
    const damp = Math.exp(-2.6 * dt);
    kart.vx *= damp;
    kart.vy *= damp;
    kart.drifting = false;
    kart.driftCharge = 0;
    finishKartMotion(kart, dt);
    return;
  }

  const fx0 = Math.cos(kart.angle);
  const fy0 = Math.sin(kart.angle);
  let fSpeed = kart.vx * fx0 + kart.vy * fy0;
  let latSpeed = -kart.vx * fy0 + kart.vy * fx0;

  const boosting = kart.boostTimer > 0 || kart.driftBoostTimer > 0;
  let topSpeed = KART.topSpeed * surf.topFactor * kart.topMul * kart.skill * (boosting ? 1.5 : 1);
  if (kart.isPlayer) topSpeed = KART.topSpeed * surf.topFactor * (boosting ? 1.5 : 1);
  const throttle = kart.spinTimer > 0 ? 0 : ctrl.throttle;

  if (throttle > 0) {
    const accel = KART.engine * (boosting ? 1.9 : 1) * (1 - Math.max(0, fSpeed) / Math.max(1, topSpeed) * 0.8);
    fSpeed += Math.max(0, accel) * throttle * dt;
  } else if (throttle < 0) {
    if (fSpeed > 12) fSpeed = Math.max(-20, fSpeed - KART.brake * dt);       // brake
    else fSpeed = Math.max(-KART.reverseTop * surf.topFactor, fSpeed - KART.engine * 0.7 * dt); // reverse
  }
  fSpeed *= Math.exp(-surf.drag * dt);
  if (throttle === 0) fSpeed *= Math.exp(-0.55 * dt);
  if (!boosting && fSpeed > topSpeed) fSpeed -= (fSpeed - topSpeed) * Math.min(1, 2.2 * dt);
  if (boosting && fSpeed > topSpeed) fSpeed = topSpeed + (fSpeed - topSpeed) * Math.exp(-1.2 * dt);

  // Steering: full lock matters less at very high speed.
  const speedAbs = Math.abs(fSpeed);
  const speedFac = Math.min(1, speedAbs / 130) * (1 - Math.min(1, speedAbs / Math.max(1, topSpeed)) * 0.28);
  const wantDrift = !!(ctrl.drift && ctrl.steer !== 0 && fSpeed > KART.driftMinSpeed);
  let turnRate = KART.turnRate * speedFac * (fSpeed < 0 ? -1 : 1);
  if (wantDrift) turnRate *= surf.name === 'puddle' ? 0.7 : 1.55;
  const steer = Math.max(-1, Math.min(1, ctrl.steer));
  kart.steerVis += (steer - kart.steerVis) * Math.min(1, 14 * dt);
  kart.angle += steer * turnRate * dt;

  // Grip: kill lateral velocity, far less while drifting or sliding on ectoplasm.
  let grip = surf.grip;
  if (kart.slipperyTimer > 0) grip = Math.min(grip, 1.3);
  if (wantDrift) grip = Math.min(grip, KART.gripDrift);
  latSpeed *= Math.exp(-grip * dt);

  // Drift charge and the release boost.
  kart.drifting = wantDrift;
  if (wantDrift) {
    kart.driftCharge = Math.min(1, kart.driftCharge + dt / KART.driftChargeTime);
  } else if (kart.wasDrifting) {
    if (kart.driftCharge >= KART.driftBoostMin && fSpeed > 60) {
      kart.driftBoostTimer = 0.55 + kart.driftCharge * 0.95;
    }
    kart.driftCharge = 0;
  } else if (kart.driftCharge > 0 && steer === 0) {
    kart.driftCharge = Math.max(0, kart.driftCharge - dt * 2.2);
  }
  kart.wasDrifting = wantDrift;

  // Recompose velocity in the new heading.
  const fx1 = Math.cos(kart.angle);
  const fy1 = Math.sin(kart.angle);
  kart.vx = fx1 * fSpeed - fy1 * latSpeed;
  kart.vy = fy1 * fSpeed + fx1 * latSpeed;
  kart.fwdSpeed = fSpeed;
  kart.latSpeed = latSpeed;

  if (kart.boostTimer > 0) kart.boostTimer -= dt;
  if (kart.driftBoostTimer > 0) kart.driftBoostTimer -= dt;
  if (kart.shieldTimer > 0) kart.shieldTimer -= dt;
  if (kart.invulnTimer > 0) kart.invulnTimer -= dt;
  if (kart.slipperyTimer > 0) kart.slipperyTimer -= dt;
  if (kart.bombCooldown > 0) kart.bombCooldown -= dt;
  if (kart.itemReadyTimer > 0) kart.itemReadyTimer -= dt;
  if (kart.itemSpin > 0) {
    kart.itemSpin -= dt;
    if (kart.itemSpin <= 0 && kart.pendingItem) {
      kart.item = kart.pendingItem;
      kart.pendingItem = null;
      kart.itemReadyTimer = 0.7; // beat before the settled item can be used
    }
  }

  finishKartMotion(kart, dt);

  // Juice: drift smoke and sparks, boost flames, offroad dust. Spawn
  // chances ride the effects RNG (seeded in seeded runs; visuals only).
  if (fx) {
    const rand = () => (fx.randomFn ? fx.randomFn() : Math.random());
    const rearX = kart.x - fx1 * 20;
    const rearY = kart.y - fy1 * 20;
    if (wantDrift) {
      if (rand() < 0.75) smokePuff(fx, rearX, rearY, kart.angle + Math.PI, false);
      const sparkColor = kart.driftCharge > 0.72 ? '#ff9a3c' : kart.driftCharge > 0.38 ? '#6fd3ff' : '#dfe9ff';
      sparkTrail(fx, rearX, rearY, sparkColor);
      if (rand() < 0.5) sparkTrail(fx, rearX, rearY, sparkColor);
    } else if (boosting && fSpeed > 120) {
      flameJet(fx, rearX, rearY, kart.angle + Math.PI, kart.driftBoostTimer > 0 ? '#ff9a3c' : '#b388ff');
      if (rand() < 0.6) flameJet(fx, rearX, rearY, kart.angle + Math.PI, '#ffd28a');
    } else if (surf.name === 'grass' || surf.name === 'dirt') {
      if (speedAbs > 90 && rand() < 0.4) smokePuff(fx, rearX, rearY, kart.angle + Math.PI, true);
    } else if (surf.name === 'puddle' && speedAbs > 80 && rand() < 0.7) {
      sparkTrail(fx, rearX, rearY, '#57e389');
    }
  }
}

function finishKartMotion(kart, dt) {
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = Math.hypot(kart.vx, kart.vy);
}

/** Spin a kart exactly once per hit; a shield eats the hit instead. Returns true if it spun. */
export function spinKart(kart, fx, sourceAngle) {
  if (!kartVulnerable(kart)) return false;
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = 0;
    kart.invulnTimer = Math.max(kart.invulnTimer, 1.2);
    return false;
  }
  kart.spinTimer = 0.9;
  kart.spinDir = kart.latSpeed >= 0 ? 1 : -1;
  kart.invulnTimer = 2.0; // covers the spin plus a short grace: one hit, one spin
  kart.boostTimer = 0;
  kart.driftBoostTimer = 0;
  kart.driftCharge = 0;
  // Knock away from the source.
  if (typeof sourceAngle === 'number') {
    kart.vx += Math.cos(sourceAngle) * 60;
    kart.vy += Math.sin(sourceAngle) * 60;
  }
  return true;
}

export function kartVulnerable(kart) {
  return kart.spinTimer <= 0 && kart.invulnTimer <= 0;
}

/** Spin gate used by items and hazards: only a vulnerable kart spins. */
export function trySpinKart(kart, fx, sourceAngle) {
  if (!kartVulnerable(kart)) return false;
  return spinKart(kart, fx, sourceAngle);
}

/** AI control for one kart. race supplies track, racers and raceTime. */
export function computeAiControl(kart, race, dt) {
  const track = race.track;
  kart.aiItemCooldown -= dt;
  const ctrl = { throttle: 1, steer: 0, drift: false, useItem: false };

  // Stuck recovery: reverse out with opposite lock for a moment.
  if (kart.recoveryTimer > 0) {
    kart.recoveryTimer -= dt;
    ctrl.throttle = -0.8;
    ctrl.steer = -kart.steerVis >= 0 ? 0.8 : -0.8;
    return ctrl;
  }
  if (kart.speed < 18 && kart.spinTimer <= 0 && race.phase === 'race') {
    kart.stuckTimer += dt;
    if (kart.stuckTimer > 1.1) {
      kart.recoveryTimer = 0.55;
      kart.stuckTimer = 0;
    }
  } else {
    kart.stuckTimer = 0;
  }

  const lookaheadPx = 115 + kart.speed * 0.5;
  let target = null;

  // Shortcut: head for the dirt lane when the entry is just ahead, then ride it.
  const sc = track.shortcut;
  const proj = projectShortcut(track, kart.x, kart.y);
  const distToA = forwardSamples(track, kart.rawIndex, sc.aIndex);
  // On the lane the raw index is the mapped A + t*delta position, so being
  // inside the A..B sample window (not near B) is the reliable test.
  const onShortcut = proj.dist < 135 && proj.t > 0.001 && proj.t < 0.995 &&
    forwardSamples(track, sc.aIndex, kart.rawIndex) < sc.delta + 5;
  const wantShortcut = kart.wantsShortcut && !kart.finished &&
    ((distToA > 0 && distToA < 65) || onShortcut);
  if (wantShortcut) {
    if (proj.dist >= 135 && distToA > 0) {
      // Still approaching along the main track: aim at the lane entry itself
      // so the hedge wall never fights a cross-country shortcut attempt.
      const entry = sc.points[0];
      target = { x: entry.x, y: entry.y };
    } else {
      const tAhead = Math.min(0.99, proj.t + lookaheadPx / sc.length);
      const laneJitter = Math.sin(race.raceTime * 0.4 + kart.aiPhase) * 22;
      const p = shortcutPointAt(track, Math.max(tAhead, 0.04));
      target = { x: p.x - p.dy * laneJitter * 0.4, y: p.y + p.dx * laneJitter * 0.4 };
    }
  } else {
    // Racing line: centreline ahead, shifted by this driver's lane and a
    // gentle sweep, nudged away from a kart directly ahead.
    const aheadIdx = kart.rawIndex + lookaheadPx / track.spacing;
    let lane = kart.lane + Math.sin(race.raceTime * 0.35 + kart.aiPhase) * 20;
    for (const other of race.karts) {
      if (other === kart) continue;
      const rel = forwardSamples(track, kart.rawIndex, other.rawIndex);
      if (rel > 0 && rel < 16 && Math.abs(other.lateralPx || 0) < 60) {
        lane += (other.lateralPx || 0) > kart.lateralPx ? -38 : 38;
      }
    }
    const p = pointAt(track, aheadIdx, lane);
    target = { x: p.x, y: p.y };
  }

  const toTarget = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diff = wrapAngle(toTarget - kart.angle);
  ctrl.steer = Math.max(-1, Math.min(1, diff * 2.4));

  const curve = curvatureAhead(track, Math.round(kart.rawIndex + lookaheadPx / track.spacing), 150);
  const bend = Math.abs(curve.sum) + curve.peak * 1.4;
  if (Math.abs(diff) > 1.25 && kart.speed > 260) ctrl.throttle = -0.25;
  else if (Math.abs(diff) > 0.85) ctrl.throttle = 0.62;
  else if (bend > 1.15 && kart.speed > 300) ctrl.throttle = 0.75;
  else ctrl.throttle = 1;

  // AI drifts only the real hairpins, for a boost burst, like a player would.
  ctrl.drift = Math.abs(diff) > 0.6 && kart.speed > 250 && bend > 0.85;

  // Item use: hold a beat after settling, then use it sensibly.
  if (kart.item && !kart.pendingItem && kart.itemReadyTimer <= 0 && kart.aiItemCooldown <= 0 && kart.spinTimer <= 0) {
    if (kart.item === 'boost') {
      if (bend < 0.7 || race.random() < 0.4) ctrl.useItem = true;
    } else if (kart.item === 'shield') {
      ctrl.useItem = true;
    } else if (kart.item === 'bomb') {
      // Drop it when someone is close behind or just ahead.
      let rivalNear = false;
      for (const other of race.karts) {
        if (other === kart) continue;
        const d = Math.hypot(other.x - kart.x, other.y - kart.y);
        if (d < 170) { rivalNear = true; break; }
      }
      if ((rivalNear || race.random() < 0.25) && kart.bombCooldown <= 0) ctrl.useItem = true;
    }
    if (ctrl.useItem) kart.aiItemCooldown = 2.5 + race.random() * 2;
  }
  return ctrl;
}

/** Rubber-band multiplier for AI karts relative to the player's progress. */
export function rubberBandFactor(kart, race) {
  if (kart.isPlayer) return 1;
  const player = race.karts[0];
  const gapPx = (player.progress - kart.progress) * race.track.spacing;
  // Behind the player: up to +7%. Ahead: down to -7%. Gentle, never teleporty:
  // a trailing first-timer can still catch the pack, a runaway leader eases off.
  const f = Math.max(-0.07, Math.min(0.07, gapPx * 0.00016));
  return race.raceTime < 12 ? 1 : 1 + f;
}
