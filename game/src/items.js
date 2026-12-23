// Moon Crates, the three held items, and Pumpkin Bombs.
// items.js owns pickup boxes and bomb projectiles; race.js passes a small
// context (karts, track, effects, spin callback, message callback) so this
// module never imports race.js back.
import { ITEM, ITEM_NAMES, RACE } from './config.js';
import { pointAt } from './track.js';
import { burst, explosion, flameJet, pickupBurst, addPopup } from './effects.js';
import { trySpinKart } from './karts.js';

export { ITEM, ITEM_NAMES };

const BOX_SAMPLE_FRACTIONS = [0.07, 0.19, 0.31, 0.43, 0.55, 0.67, 0.79, 0.91];

/** Rows of three spinning Moon Crates around the loop. */
export function createItemBoxes(track, randomFn) {
  const boxes = [];
  for (const frac of BOX_SAMPLE_FRACTIONS) {
    const base = Math.floor(frac * track.count);
    for (const lane of [-52, 0, 52]) {
      const p = pointAt(track, base, lane);
      boxes.push({ x: p.x, y: p.y, lane, index: base, active: true, respawn: 0, phase: (randomFn ? randomFn() : Math.random()) * 6.28 });
    }
  }
  return boxes;
}

/** Position-weighted item: trailing racers draw boosts, leaders draw bombs. */
export function drawItemFor(kart, race, random) {
  const roll = random();
  const place = kart.place || 4;
  const behind = place >= 6;
  const leading = place <= 2;
  if (leading) {
    if (roll < 0.42) return ITEM.BOMB;
    if (roll < 0.72) return ITEM.SHIELD;
    return ITEM.BOOST;
  }
  if (behind) {
    if (roll < 0.5) return ITEM.BOOST;
    if (roll < 0.78) return ITEM.SHIELD;
    return ITEM.BOMB;
  }
  if (roll < 0.36) return ITEM.BOOST;
  if (roll < 0.66) return ITEM.BOMB;
  return ITEM.SHIELD;
}

export function updateItemBoxes(race, dt) {
  for (const box of race.itemBoxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) {
        box.active = true;
        pickupBurst(race.fx, box.x, box.y);
      }
    }
  }
}

/** Drive-through pickup: starts the roulette spin in the HUD slot. */
export function tryPickups(race, dt) {
  for (const kart of race.karts) {
    if (kart.finished && kart.isPlayer) continue;
    if (kart.item || kart.pendingItem) continue;
    for (const box of race.itemBoxes) {
      if (!box.active) continue;
      const dx = kart.x - box.x;
      const dy = kart.y - box.y;
      if (dx * dx + dy * dy < 38 * 38) {
        box.active = false;
        box.respawn = RACE.respawnBoxTime;
        kart.pendingItem = drawItemFor(kart, race, race.random);
        kart.itemSpin = 0.55;
        kart.itemTimer = 0;
        pickupBurst(race.fx, box.x, box.y);
        if (kart.isPlayer) race.onPlayerMessage('Moon Crate! Press E to use your item');
        else if (Math.hypot(kart.x - race.karts[0].x, kart.y - race.karts[0].y) < 520) {
          addPopup(race.fx, kart.x, kart.y - 34, `${kart.short} got a crate!`, '#d9c9ff');
        }
        break;
      }
    }
  }
}

/**
 * Use the held item. ctx = race. Bomb positions drop behind the kart.
 * Returns true if something happened.
 */
export function useItem(kart, race) {
  if (!kart.item || kart.spinTimer > 0 || kart.itemReadyTimer > 0) return false;
  const kind = kart.item;
  kart.item = null;
  if (kind === ITEM.BOOST) {
    kart.boostTimer = Math.max(kart.boostTimer, 1.5);
    const bx = kart.x - Math.cos(kart.angle) * 22;
    const by = kart.y - Math.sin(kart.angle) * 22;
    for (let i = 0; i < 6; i += 1) flameJet(race.fx, bx, by, kart.angle + Math.PI, '#b388ff');
    if (kart.isPlayer) race.onPlayerMessage('Moonberry Boost!');
    addPopup(race.fx, kart.x, kart.y - 38, 'BOOST!', '#d9c2ff');
    return true;
  }
  if (kind === ITEM.SHIELD) {
    kart.shieldTimer = RACE.shieldTime;
    burst(race.fx, kart.x, kart.y, '#aef3ff', 14, 160, 0.5, 6, 2.5);
    if (kart.isPlayer) race.onPlayerMessage('Ghost Shield up — one hit blocked');
    addPopup(race.fx, kart.x, kart.y - 38, 'SHIELD!', '#aef3ff');
    return true;
  }
  // Pumpkin Bomb: dropped behind, arms quickly, rolls with fading speed.
  // One bomb per kart every few seconds keeps the pack from chain-spinning.
  kart.bombCooldown = 5;
  race.bombs.push({
    x: kart.x - Math.cos(kart.angle) * 36,
    y: kart.y - Math.sin(kart.angle) * 36,
    vx: kart.vx * 0.25 - Math.cos(kart.angle) * 40,
    vy: kart.vy * 0.25 - Math.sin(kart.angle) * 40,
    owner: kart,
    arm: 0.65,
    life: 4.5,
    rot: 0,
  });
  burst(race.fx, kart.x - Math.cos(kart.angle) * 36, kart.y - Math.sin(kart.angle) * 36, '#ff9a3c', 8, 170, 0.4, 6, 2.5);
  if (race.bombs.length > 14) race.bombs.shift();
  if (kart.isPlayer) race.onPlayerMessage('Pumpkin Bomb dropped!');
  return true;
}

export function updateBombs(race, dt) {
  const bombs = race.bombs;
  for (let i = bombs.length - 1; i >= 0; i -= 1) {
    const b = bombs[i];
    b.life -= dt;
    b.arm -= dt;
    const damp = Math.exp(-1.6 * dt);
    b.vx *= damp;
    b.vy *= damp;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.rot += (Math.hypot(b.vx, b.vy) * dt) / 16;

    let exploded = b.life <= 0;
    if (!exploded && b.arm <= 0) {
      for (const kart of race.karts) {
        if (kart === b.owner && b.arm > -0.5) continue; // grace: cannot hit its dropper early
        const dx = kart.x - b.x;
        const dy = kart.y - b.y;
        if (dx * dx + dy * dy < 42 * 42) {
          exploded = true;
          break;
        }
      }
    }
    if (exploded) {
      explodeBomb(race, b);
      bombs.splice(i, 1);
    }
  }
}

export function explodeBomb(race, bomb) {
  explosion(race.fx, bomb.x, bomb.y);
  for (const kart of race.karts) {
    const dx = kart.x - bomb.x;
    const dy = kart.y - bomb.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > 80 * 80) continue;
    const dist = Math.sqrt(d2) || 1;
    const nx = dx / dist;
    const ny = dy / dist;
    const strength = 1 - dist / 80;
    kart.vx += nx * 150 * strength + bomb.vx * 0.3;
    kart.vy += ny * 150 * strength + bomb.vy * 0.3;
    if (kart.shieldTimer > 0) {
      kart.shieldTimer = 0;
      kart.invulnTimer = Math.max(kart.invulnTimer, 1.2);
      addPopup(race.fx, kart.x, kart.y - 40, 'Shield blocked it!', '#aef3ff');
      if (kart.isPlayer) race.onPlayerMessage('Ghost Shield blocked the bomb!');
      continue;
    }
    if (trySpinKart(kart, race.fx, Math.atan2(ny, nx))) {
      addPopup(race.fx, kart.x, kart.y - 42, 'SPUN!', '#ffb35c');
      if (kart.isPlayer) race.onPlayerMessage('You were spun by a bomb!');
      else if (kart === race.karts[0]) race.onPlayerMessage('Rival spun!');
    }
  }
}
