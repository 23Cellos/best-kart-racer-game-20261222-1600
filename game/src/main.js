// Pumpkin Hollow GP boot and loop. Owns the screens around the race
// (menu / countdown / racing / paused / finished), reads input each frame,
// steps the race in fixed 1/60s steps with a clamped frame time, and asks
// the renderer to paint. ?shot=start|play|shortcut|end&seed=N stages a
// deterministic screenshot scene instead of the loop (window.__shotReady).
import { STEP, MAX_FRAME, BEST_LAP_KEY } from './config.js';
import { createRandom } from './random.js';
import { createRace, stepRace, formatRaceTime, ordinal, PHASE_MENU, PHASE_COUNTDOWN, PHASE_RACE, PHASE_FINISHED } from './race.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_ITEM } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace(createRandom(seed));
const renderer = createRenderer(canvas);
const input = createInput(canvas);

let paused = false;
let lastPlace = 0;
let lastPhase = '';

function announce(message) {
  status.textContent = message;
}

function startRace() {
  paused = false;
  race.startCountdown();
  announce('Countdown. Get ready…');
}

function toMenu() {
  paused = false;
  race.toMenu();
  announce('Pumpkin Hollow GP. Press Enter or click Start Race.');
}

function togglePause() {
  if (race.phase !== PHASE_RACE && race.phase !== PHASE_COUNTDOWN) return;
  paused = !paused;
  input.clearHeld();
  announce(paused ? 'Paused.' : 'Racing.');
}

// Mouse/touch clicks on the drawn panels.
input.onButton = (x, y) => {
  const rendererState = renderer.renderer;
  for (let i = rendererState.buttons.length - 1; i >= 0; i -= 1) {
    const b = rendererState.buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      handleButton(b.id);
      return;
    }
  }
  // Clicking the world on menu/results confirms, like Enter.
  if (race.phase === PHASE_MENU && !paused) startRace();
  else if (race.phase === PHASE_FINISHED && !paused) startRace();
};

function handleButton(id) {
  if (id === 'start') startRace();
  else if (id === 'restart') { paused = false; startRace(); }
  else if (id === 'resume') { paused = false; announce('Racing.'); }
  else if (id === 'menu') toMenu();
  else if (id === 'pause') togglePause();
  else if (id === 'laps') {
    race.lapsTotal = race.lapsTotal >= 5 ? 2 : race.lapsTotal + 1;
    announce(`Race length set to ${race.lapsTotal} laps.`);
  }
}

function handleActions() {
  const actions = input.takeActions();
  if (actions & ACTION_PAUSE) {
    if (paused) { paused = false; announce('Racing.'); }
    else if (race.phase === PHASE_FINISHED) toMenu();
    else togglePause();
    return;
  }
  if (actions & ACTION_RESTART) {
    if (race.phase === PHASE_RACE || race.phase === PHASE_COUNTDOWN || race.phase === PHASE_FINISHED) startRace();
    return;
  }
  if (paused) {
    if (actions & ACTION_CONFIRM) { paused = false; announce('Racing.'); }
    return;
  }
  if (actions & ACTION_CONFIRM) {
    if (race.phase === PHASE_MENU) startRace();
    else if (race.phase === PHASE_FINISHED) startRace();
    // During the race Space is the held drift key, not a confirm.
  }
  if ((actions & ACTION_ITEM) && race.phase === PHASE_RACE) {
    race.karts[0].pendingItemUse = true;
  }
}

function frameControl() {
  const ctrl = input.control();
  const player = race.karts[0];
  if (player.pendingItemUse) {
    ctrl.useItem = true;
    player.pendingItemUse = false;
  }
  return ctrl;
}

function runShot(name) {
  renderer.renderer.fixedTime = 3.7; // pinned animation clock: reproducible frames
  const phase = stageShot(name, race);
  void phase;
  let painted = 0;
  function paint() {
    renderer.draw(race, STEP, false);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function readStoredBestLapMs() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_LAP_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveStoredBestLapMs(ms) {
  try {
    window.localStorage.setItem(BEST_LAP_KEY, String(ms));
  } catch {
    // Storage can be off (private windows): the record then lasts this visit only.
  }
}

function runGame() {
  race.storedBestLap = readStoredBestLapMs();
  let accumulator = 0;
  let last = performance.now();
  toMenu();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !paused && (race.phase === PHASE_RACE || race.phase === PHASE_COUNTDOWN)) {
      paused = true;
      announce('Paused.');
    }
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();

    if (!paused) {
      accumulator += dt;
      let guard = 0;
      while (accumulator >= STEP && guard < 6) {
        if (race.phase === PHASE_MENU) {
          stepRace(race, null, STEP);
        } else {
          stepRace(race, frameControl(), STEP);
        }
        accumulator -= STEP;
        guard += 1;
      }
      if (guard >= 6) accumulator = 0;
    } else {
      accumulator = 0;
    }

    // Screen-reader announcements on meaningful changes.
    if (race.phase !== lastPhase) {
      lastPhase = race.phase;
      if (race.phase === PHASE_RACE && race.raceTime < 0.1) announce('Go! Race started. Drive with WASD or arrow keys.');
      if (race.phase === PHASE_FINISHED) {
        const place = race.results?.playerPlace ?? race.karts[0].place;
        announce(`Finished ${ordinal(place)}. Time ${formatRaceTime(race.karts[0].finishTime)}. Press R to race again.`);
        const bestMs = Math.round((race.karts[0].bestLap || 0) * 1000);
        if (bestMs > 0 && (!race.storedBestLap || bestMs < race.storedBestLap)) {
          race.storedBestLap = bestMs;
          saveStoredBestLapMs(bestMs);
        }
      }
    }
    if (race.karts[0].place !== lastPlace && lastPlace !== 0 && race.phase === PHASE_RACE) {
      announce(`Position ${ordinal(race.karts[0].place)}.`);
    }
    lastPlace = race.karts[0].place;

    renderer.draw(race, dt, paused);
  }
  requestAnimationFrame(frame);
}

// Exposed for local debugging and automated play tests.
window.__game = { race, input, renderer, startRace, toMenu };

if (shot) runShot(shot);
else runGame();
