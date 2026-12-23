// Keyboard, mouse and touch input in one place.
// Held keys become a driving control {throttle, steer, drift, useItem};
// one-shot presses (confirm / pause / restart / item) are queued as action
// bit flags and taken once per frame. Canvas clicks are delivered to the
// main loop as button ids (main hit-tests the renderer's button rects),
// and the DOM touch buttons in index.html set the same held flags.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_ITEM = 8;

const LEFT_KEYS = new Set(['ArrowLeft', 'KeyA']);
const RIGHT_KEYS = new Set(['ArrowRight', 'KeyD']);
const UP_KEYS = new Set(['ArrowUp', 'KeyW']);
const DOWN_KEYS = new Set(['ArrowDown', 'KeyS']);
const DRIFT_KEYS = new Set(['Space', 'ShiftLeft', 'ShiftRight']);
const ITEM_KEYS = new Set(['KeyE', 'KeyF']);
const CONFIRM_KEYS = new Set(['Enter']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const RESTART_KEYS = new Set(['KeyR']);
const GAME_KEYS = new Set([
  ...LEFT_KEYS, ...RIGHT_KEYS, ...UP_KEYS, ...DOWN_KEYS,
  ...DRIFT_KEYS, ...ITEM_KEYS, ...CONFIRM_KEYS, ...PAUSE_KEYS, ...RESTART_KEYS,
]);

export function createInput(canvas) {
  const held = new Set();
  const touch = { left: false, right: false, up: false, down: false, drift: false };
  let actions = 0;
  const api = {
    onButton: null, // set by main.js: (id) => void
    control() {
      const left = touch.left || held.has('ArrowLeft') || held.has('KeyA');
      const right = touch.right || held.has('ArrowRight') || held.has('KeyD');
      const up = touch.up || held.has('ArrowUp') || held.has('KeyW');
      const down = touch.down || held.has('ArrowDown') || held.has('KeyS');
      const drift = touch.drift || held.has('Space') || held.has('ShiftLeft') || held.has('ShiftRight');
      return {
        throttle: (up ? 1 : 0) - (down ? 1 : 0),
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        drift,
        useItem: false, // edge-triggered via takeActions/ACTION_ITEM
      };
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    clearHeld() {
      held.clear();
      touch.left = touch.right = touch.up = touch.down = touch.drift = false;
    },
  };

  window.addEventListener('keydown', (event) => {
    if (!GAME_KEYS.has(event.code)) return;
    event.preventDefault();
    held.add(event.code);
    if (event.repeat) return;
    if (CONFIRM_KEYS.has(event.code)) actions |= ACTION_CONFIRM;
    else if (PAUSE_KEYS.has(event.code)) actions |= ACTION_PAUSE;
    else if (RESTART_KEYS.has(event.code)) actions |= ACTION_RESTART;
    else if (ITEM_KEYS.has(event.code)) actions |= ACTION_ITEM;
    // Space is both drift (held) and confirm (edge) depending on screen;
    // main.js reads the held state from control() and the edge here.
    if (event.code === 'Space') actions |= ACTION_CONFIRM;
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  const releaseAll = () => api.clearHeld();
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (api.onButton) api.onButton(x, y);
  });

  // Touch buttons: <button data-touch="left|right|up|down|drift|item">.
  const bindTouch = (id, flag) => {
    const el = document.getElementById(id);
    if (!el) return;
    const on = (e) => {
      e.preventDefault();
      document.body.classList.add('touch');
      if (flag === 'item') actions |= ACTION_ITEM;
      else touch[flag] = true;
      el.classList.add('active');
    };
    const off = (e) => {
      e.preventDefault();
      if (flag !== 'item') touch[flag] = false;
      el.classList.remove('active');
    };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  bindTouch('touch-left', 'left');
  bindTouch('touch-right', 'right');
  bindTouch('touch-gas', 'up');
  bindTouch('touch-brake', 'down');
  bindTouch('touch-drift', 'drift');
  bindTouch('touch-item', 'item');

  // First real touch anywhere reveals the touch layer on hybrid devices.
  window.addEventListener('touchstart', () => document.body.classList.add('touch'), { passive: true });

  return api;
}
