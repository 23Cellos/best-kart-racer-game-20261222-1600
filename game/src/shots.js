// Screenshot staging behind ?shot=start|play|shortcut|end&seed=N.
// Each scene plays the real rules forward with the AI driver steering the
// player's kart (plus held-item use), so every frame is a genuine race
// moment and the same seed always gives the same frame.
import { STEP } from './config.js';
import { computeAiControl } from './karts.js';
import { placeKartAtProgress, stepRace, PHASE_RACE, PHASE_FINISHED, PHASE_MENU } from './race.js';
import { pointAt, wrapAngle, curvatureAhead } from './track.js';

/**
 * Pilot the player's kart with the regular AI driver, unchanged.
 */
function pilotControl(race) {
  // The AI driver, plus drift whenever the wheel is wound on at speed, so
  // the staged play frame reliably catches a charged drift.
  const kart = race.karts[0];
  const ctrl = computeAiControl(kart, race, STEP);
  if (Math.abs(ctrl.steer) > 0.6 && kart.speed > 210 && kart.spinTimer <= 0) ctrl.drift = true;
  return ctrl;
}

/**
 * Play-scene pilot: aims at the centreline ahead and drifts every real
 * bend, so the frame reliably catches a charged drift with sparks.
 */
function pilotPlayControl(race) {
  const kart = race.karts[0];
  const ahead = kart.rawIndex + 230 / race.track.spacing;
  const p = pointAt(race.track, ahead, 0);
  const diff = wrapAngle(Math.atan2(p.y - kart.y, p.x - kart.x) - kart.angle);
  const curve = curvatureAhead(race.track, kart.rawIndex, 200);
  const ctrl = {
    throttle: Math.abs(diff) > 1.1 ? 0.4 : 1,
    steer: Math.max(-1, Math.min(1, diff * 2.2)),
    // Drift on measured upcoming curvature, not heading error: engages
    // before the bend and holds through it long enough to charge.
    drift: curve.peak > 0.45 && kart.speed > 190,
    useItem: false,
  };
  if (kart.item && !kart.pendingItem && kart.itemReadyTimer <= 0 && race.random() < 0.02) ctrl.useItem = true;
  return ctrl;
}

function stepWithPilot(race, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepRace(race, pilotControl(race), STEP);
    if (race.phase === PHASE_FINISHED) break;
  }
}

/**
 * Set `race` to the named scene and return the phase the renderer should show.
 */
export function stageShot(name, race) {
  const track = race.track;
  const player = race.karts[0];

  if (name === 'play') {
    race.startRaceNow();
    // Stage the pilot on the approach to the left bend (graveyard behind,
    // no puddle on the line) with the field spread out, then drive until a
    // drift charges: a free-running start is too chaotic to frame reliably.
    const approach = track.indexNear(295, 650);
    const p0 = approach - 65;
    placeKartAtProgress(race, player, p0, -15);
    player.lap = 0;
    player.bestLap = 23.4;
    const rivals = [
      [p0 + 85, 30],
      [p0 - 55, -35],
      [p0 + 210, -20],
      [p0 - 160, 40],
      [p0 + 330, 15],
      [p0 - 280, -30],
      [p0 + 470, 25],
    ];
    rivals.forEach(([prog, lane], i) => {
      const kart = race.karts[i + 1];
      placeKartAtProgress(race, kart, prog, lane);
      kart.lap = 0;
    });
    race.raceTime = 14;
    for (const kart of race.karts) kart.lapStart = 0;
    const limit = 12 / STEP;
    for (let i = 0; i < limit; i += 1) {
      stepRace(race, pilotPlayControl(race), STEP);
      const t = race.raceTime;
      if (player.spinTimer > 0) continue;
      if (player.drifting && player.driftCharge > 0.55) break;
      if (t > 22 && player.drifting && player.driftCharge > 0.3) break;
      if (race.phase === PHASE_FINISHED) break;
    }
    return PHASE_RACE;
  }

  if (name === 'shortcut') {
    race.startRaceNow();
    // Put the field on lap 2, pilot enters the dirt shortcut, rivals spread
    // around the loop so the minimap and circuit read at a glance.
    const n = track.count;
    const sc = track.shortcut;
    const lap2 = n; // progress of lap-2 start (line crossed once)
    // Place the player already on the dirt lane, a third of the way across,
    // so the frame is guaranteed to show the shortcut and its puddle.
    placeKartAtProgress(race, player, lap2 + sc.aIndex + sc.delta * 0.3, -10);
    player.wantsShortcut = true;
    player.lap = 1;
    player.lapStart = race.raceTime;
    const rivals = [
      [lap2 + sc.aIndex - 140, 40],
      [lap2 + sc.aIndex - 95, -45],
      [lap2 + 120, 20],
      [lap2 + 260, -30],
      [lap2 + 430, 35],
      [lap2 + 560, -15],
      [lap2 + 700, 25],
    ];
    rivals.forEach(([prog, lane], i) => {
      const kart = race.karts[i + 1];
      placeKartAtProgress(race, kart, prog, lane);
      kart.lap = 1;
      kart.lapStart = race.raceTime;
    });
    race.raceTime = 34;
    for (const kart of race.karts) kart.lapStart = 18;
    player.lapStart = 18;
    stepWithPilot(race, 2.4);
    return PHASE_RACE;
  }

  if (name === 'end') {
    race.startRaceNow();
    const n = track.count;
    // Final lap, player just behind the leader and close to the line.
    const near = 3 * n - 150; // 150 samples before the finish of lap 3
    const spots = [
      [near + 55, -25],   // player
      [near + 95, 30],    // leader ahead
      [near - 30, 45],
      [near - 80, -40],
      [near - 140, 10],
      [near - 220, -20],
      [near - 300, 35],
      [near - 380, -45],
    ];
    spots.forEach(([prog, lane], i) => {
      const kart = race.karts[i];
      placeKartAtProgress(race, kart, prog, lane);
      kart.lap = 2;
      kart.lapStart = race.raceTime - 20;
      kart.bestLap = 21 + (i % 8) * 0.45;
    });
    race.raceTime = 96;
    for (const kart of race.karts) kart.lapStart = 78;
    // Race to the flag: the pilot must actually cross it (leader or not,
    // the results screen triggers when the player finishes).
    const limit = 20 / STEP;
    for (let i = 0; i < limit; i += 1) {
      stepRace(race, pilotControl(race), STEP);
      if (race.phase === PHASE_FINISHED) break;
    }
    // Let every rival finish too (results keep refreshing behind the panel,
    // with real late finish times), up to ~12 more seconds of racing.
    const settleLimit = 12 / STEP;
    for (let i = 0; i < settleLimit; i += 1) {
      stepRace(race, pilotControl(race), STEP);
      if (race.karts.every((k) => k.finished)) break;
    }
    return PHASE_FINISHED;
  }

  // start (default): the menu over the starting grid.
  race.toMenu();
  stepWithPilot(race, 0.01);
  return PHASE_MENU;
}
