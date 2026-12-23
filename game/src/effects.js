// Visual juice only: particle bursts, fading skid marks, floating world
// texts, screen shake and confetti. No rules live here; race.js and items.js
// call these when things happen and render.js draws what is left.

export function createEffects(randomFn) {
  // The RNG is the race's seeded stream (or Math.random in free play with
  // no seed): juice never affects physics, but seeded runs — including the
  // ?shot= screenshot scenes — come out byte-for-byte repeatable.
  return { particles: [], skids: [], popups: [], shake: 0, shakeX: 0, shakeY: 0, randomFn: randomFn || Math.random };
}

const MAX_PARTICLES = 520;
const MAX_SKIDS = 720;

function pushParticle(fx, p) {
  if (fx.particles.length >= MAX_PARTICLES) fx.particles.shift();
  fx.particles.push(p);
}

export function burst(fx, x, y, color, count, speed, life, size, drag = 2.2) {
  for (let i = 0; i < count; i += 1) {
    const a = fx.randomFn() * Math.PI * 2;
    const v = speed * (0.3 + fx.randomFn() * 0.7);
    pushParticle(fx, {
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: life * (0.5 + fx.randomFn() * 0.5), maxLife: life,
      size: size * (0.6 + fx.randomFn() * 0.8), color, drag, kind: 'spark',
    });
  }
}

export function smokePuff(fx, x, y, backAngle, gray) {
  const a = backAngle + (fx.randomFn() - 0.5) * 0.9;
  pushParticle(fx, {
    x, y, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30,
    life: 0.55 + fx.randomFn() * 0.3, maxLife: 0.85,
    size: 7 + fx.randomFn() * 7, color: gray ? 'rgba(190,185,175,' : 'rgba(230,225,215,', drag: 1.5, kind: 'smoke',
  });
}

export function flameJet(fx, x, y, backAngle, color) {
  const a = backAngle + (fx.randomFn() - 0.5) * 0.5;
  const v = 130 + fx.randomFn() * 120;
  pushParticle(fx, {
    x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
    life: 0.22 + fx.randomFn() * 0.18, maxLife: 0.4,
    size: 9 + fx.randomFn() * 8, color, drag: 3.2, kind: 'flame',
  });
}

export function sparkTrail(fx, x, y, color) {
  pushParticle(fx, {
    x, y, vx: (fx.randomFn() - 0.5) * 60, vy: (fx.randomFn() - 0.5) * 60,
    life: 0.3, maxLife: 0.3, size: 3.5 + fx.randomFn() * 2.5, color, drag: 1, kind: 'spark',
  });
}

export function explosion(fx, x, y) {
  burst(fx, x, y, '#ffb35c', 26, 340, 0.7, 8, 2.4);
  burst(fx, x, y, '#ff7a3c', 18, 230, 0.9, 10, 2);
  smokePuff(fx, x, y, 0, true);
  smokePuff(fx, x, y, 2, true);
  addRing(fx, x, y, '#ffd28a');
  fx.shake = Math.max(fx.shake, 9);
}

export function addRing(fx, x, y, color) {
  pushParticle(fx, {
    x, y, vx: 0, vy: 0, life: 0.35, maxLife: 0.35,
    size: 10, color, drag: 0, kind: 'ring',
  });
}

export function pickupBurst(fx, x, y) {
  burst(fx, x, y, '#ffe9a8', 16, 200, 0.55, 6, 2.6);
  burst(fx, x, y, '#b388ff', 10, 150, 0.7, 5, 2.2);
  addRing(fx, x, y, '#fff3cf');
}

export function confetti(fx, x, y) {
  const colors = ['#ff8c1a', '#5fd4e6', '#f2c94c', '#9b59d0', '#7fe0a8', '#fff6e8'];
  for (let i = 0; i < 70; i += 1) {
    pushParticle(fx, {
      x: x + (fx.randomFn() - 0.5) * 120, y: y - fx.randomFn() * 40,
      vx: (fx.randomFn() - 0.5) * 260, vy: -140 - fx.randomFn() * 220,
      life: 1.4 + fx.randomFn() * 1.2, maxLife: 2.6,
      size: 4 + fx.randomFn() * 4, color: colors[i % colors.length],
      drag: 0.9, kind: 'confetti', rot: fx.randomFn() * 6.28, vr: (fx.randomFn() - 0.5) * 9,
    });
  }
}

export function addSkid(fx, x1, y1, x2, y2, dark) {
  if (fx.skids.length >= MAX_SKIDS) fx.skids.shift();
  fx.skids.push({ x1, y1, x2, y2, alpha: dark ? 0.55 : 0.38, dark });
}

export function addPopup(fx, x, y, text, color) {
  fx.popups.push({ x, y, text, color: color || '#fff6e8', life: 1.5, maxLife: 1.5 });
  if (fx.popups.length > 14) fx.popups.shift();
}

export function addShake(fx, amount) {
  fx.shake = Math.max(fx.shake, amount);
}

export function updateEffects(fx, dt) {
  const ps = fx.particles;
  for (let i = ps.length - 1; i >= 0; i -= 1) {
    const p = ps[i];
    p.life -= dt;
    if (p.life <= 0) {
      ps.splice(i, 1);
      continue;
    }
    if (p.kind === 'confetti') {
      p.vy += 260 * dt;
      p.rot += p.vr * dt;
    } else if (p.kind === 'ring') {
      p.size += 260 * dt;
    }
    const drag = Math.exp(-(p.drag || 0) * dt);
    p.vx *= drag;
    p.vy *= drag;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  for (let i = fx.skids.length - 1; i >= 0; i -= 1) {
    fx.skids[i].alpha -= dt * 0.012;
    if (fx.skids[i].alpha <= 0.03) fx.skids.splice(i, 1);
  }
  for (let i = fx.popups.length - 1; i >= 0; i -= 1) {
    const p = fx.popups[i];
    p.life -= dt;
    p.y -= 34 * dt;
    if (p.life <= 0) fx.popups.splice(i, 1);
  }
  fx.shake *= Math.exp(-6 * dt);
  if (fx.shake < 0.05) fx.shake = 0;
  fx.shakeX = (fx.randomFn() - 0.5) * 2 * fx.shake;
  fx.shakeY = (fx.randomFn() - 0.5) * 2 * fx.shake;
}
