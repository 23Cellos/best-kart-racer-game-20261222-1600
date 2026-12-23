// All painting: a pre-rendered haunted-manor circuit, animated karts,
// particles and skid marks, HUD with minimap, and the menu/pause/results
// panels. The renderer also owns the follow camera and the on-screen button
// rectangles that input.js/main.js hit-test for mouse and touch clicks.
import { WORLD, TRACK, FONT, PALETTE, ITEM } from './config.js';
import { projectShortcut } from './track.js';
import { formatRaceTime, ordinal, PHASE_MENU, PHASE_COUNTDOWN, PHASE_RACE, PHASE_FINISHED } from './race.js';
import { createRandom } from './random.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const renderer = {
    cssW: 1280,
    cssH: 720,
    dpr: 1,
    buttons: [],
    cam: { x: 760, y: 1340, scale: 1, snapped: false },
    bg: null,
    bgTrack: null,
    mapBounds: null,
    gradient: null,
  };

  function resize() {
    renderer.dpr = Math.min(2, window.devicePixelRatio || 1);
    renderer.cssW = window.innerWidth;
    renderer.cssH = window.innerHeight;
    canvas.width = Math.round(renderer.cssW * renderer.dpr);
    canvas.height = Math.round(renderer.cssH * renderer.dpr);
    canvas.style.width = `${renderer.cssW}px`;
    canvas.style.height = `${renderer.cssH}px`;
    renderer.gradient = null;
    renderer.vignette = null;
    renderer.cam.snapped = false;
    renderer.touchMode = window.matchMedia?.('(pointer: coarse)').matches || false;
  }

  const fontCache = new Map();
  function fontFor(size, weight) {
    const key = `${weight || 700}/${size}`;
    if (!fontCache.has(key)) fontCache.set(key, `${weight || 700} ${size}px ${FONT}`);
    return fontCache.get(key);
  }
  function text(str, x, y, size, color, align, weight) {
    ctx.font = fontFor(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }
  function outlinedText(str, x, y, size, color, align, weight) {
    ctx.font = fontFor(size, weight || 800);
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = Math.max(3, size / 9);
    ctx.strokeStyle = 'rgba(18,12,28,0.85)';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }
  function rrCtx(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function rr(x, y, w, h, r) {
    rrCtx(ctx, x, y, w, h, r);
  }
  function panelBox(x, y, w, h, r) {
    rr(x, y, w, h, r || 14);
    ctx.fillStyle = PALETTE.panel;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,179,92,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  function addButton(id, x, y, w, h, label, primary, fontSize) {
    renderer.buttons.push({ id, x, y, w, h });
    rr(x, y, w, h, 12);
    if (primary) {
      ctx.fillStyle = '#ff8c1a';
      ctx.fill();
      ctx.strokeStyle = '#ffe1b0';
    } else {
      ctx.fillStyle = 'rgba(30,26,52,0.92)';
      ctx.fill();
      ctx.strokeStyle = '#ffb35c';
    }
    ctx.lineWidth = 2;
    ctx.stroke();
    text(label, x + w / 2, y + h / 2 + (fontSize || 21) * 0.36, fontSize || 21, primary ? '#2a1503' : PALETTE.cream, 'center', 800);
  }

  // ---------- pre-rendered background ----------
  function buildBackground(track) {
    const bg = document.createElement('canvas');
    bg.width = WORLD.w;
    bg.height = WORLD.h;
    const g = bg.getContext('2d');
    const rand = createRandom(20261222);

    // Lawn with mow patches.
    g.fillStyle = PALETTE.grass;
    g.fillRect(0, 0, WORLD.w, WORLD.h);
    for (let i = 0; i < 620; i += 1) {
      const x = rand() * WORLD.w;
      const y = rand() * WORLD.h;
      const r = 24 + rand() * 90;
      g.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.07)';
      g.beginPath();
      g.ellipse(x, y, r, r * (0.4 + rand() * 0.5), rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // Dirt patches in the infield and outside.
    for (const [x, y, r] of [[1000, 950, 360], [620, 820, 230], [1450, 700, 260], [500, 300, 220], [1700, 1500, 300], [300, 1450, 240]]) {
      g.fillStyle = 'rgba(138,106,72,0.20)';
      g.beginPath();
      g.ellipse(x, y, r, r * 0.62, 0.4, 0, Math.PI * 2);
      g.fill();
    }

    const trace = (offset) => {
      g.beginPath();
      for (let i = 0; i <= track.samples.length; i += 1) {
        const s = track.samples[i % track.samples.length];
        const x = s.x + s.nx * (offset || 0);
        const y = s.y + s.ny * (offset || 0);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
    };
    g.lineJoin = 'round';
    g.lineCap = 'round';
    trace(0); g.strokeStyle = '#77694f'; g.lineWidth = TRACK.shoulderHalf * 2 + 14; g.stroke();
    trace(0); g.strokeStyle = PALETTE.shoulder; g.lineWidth = TRACK.shoulderHalf * 2; g.stroke();
    trace(0); g.strokeStyle = '#2b3040'; g.lineWidth = TRACK.asphaltHalf * 2 + 8; g.stroke();
    trace(0); g.strokeStyle = PALETTE.asphalt; g.lineWidth = TRACK.asphaltHalf * 2; g.stroke();

    // Shortcut dirt lane.
    const sc = track.shortcut;
    g.beginPath();
    sc.points.forEach((p, i) => { if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y); });
    g.strokeStyle = '#5f4630'; g.lineWidth = 168; g.stroke();
    g.strokeStyle = '#9c743f'; g.lineWidth = 146; g.stroke();
    g.strokeStyle = 'rgba(60,42,24,0.5)'; g.lineWidth = 140; g.setLineDash([10, 26]); g.stroke();
    g.setLineDash([]);

    // Cream edge lines.
    for (const off of [-TRACK.asphaltHalf + 8, TRACK.asphaltHalf - 8]) {
      trace(off);
      g.strokeStyle = 'rgba(245,234,210,0.85)';
      g.lineWidth = 5;
      g.stroke();
    }
    // Dashed centre line.
    trace(0);
    g.strokeStyle = 'rgba(245,234,210,0.30)';
    g.lineWidth = 5;
    g.setLineDash([26, 34]);
    g.stroke();
    g.setLineDash([]);

    // Red/white kerbs on the bends.
    const samples = track.samples;
    for (let i = 0; i < samples.length; i += 2) {
      const s = samples[i];
      if (Math.abs(s.curvature) < 0.055) continue;
      for (const side of [-1, 1]) {
        const seg = Math.floor(s.dist / 22) % 2 === 0;
        g.save();
        g.translate(s.x + s.nx * side * (TRACK.asphaltHalf + 2), s.y + s.ny * side * (TRACK.asphaltHalf + 2));
        g.rotate(Math.atan2(s.dy, s.dx));
        g.fillStyle = seg ? '#e63946' : '#f5ead2';
        g.fillRect(-11, -7, 22, 14);
        g.restore();
      }
    }

    // Start/finish checker band at sample 0.
    const s0 = samples[0];
    g.save();
    g.translate(s0.x, s0.y);
    g.rotate(Math.atan2(s0.dy, s0.dx));
    const cell = 20;
    for (let row = -1; row <= 1; row += 1) {
      for (let col = -5; col < 5; col += 1) {
        g.fillStyle = (row + col) % 2 === 0 ? '#17141f' : '#f5ead2';
        g.fillRect(row * 22, col * cell, 22, cell);
      }
    }
    g.restore();
    // Gantry posts with pennant strings (banner would hide karts, flags will not).
    for (const side of [-1, 1]) {
      const px = s0.x + s0.nx * side * (TRACK.asphaltHalf + 26);
      const py = s0.y + s0.ny * side * (TRACK.asphaltHalf + 26);
      g.save();
      g.translate(px, py);
      g.fillStyle = '#54382a';
      g.fillRect(-6, -6, 12, 12);
      g.fillStyle = '#ff8c1a';
      for (let k = 0; k < 4; k += 1) {
        g.beginPath();
        g.moveTo(0, -k * 9);
        g.lineTo(-side * 26, 8 - k * 9);
        g.lineTo(0, 12 - k * 9);
        g.closePath();
        g.fill();
      }
      g.restore();
    }

    // Direction chevrons painted on the road at a few corners.
    for (const frac of [0.16, 0.34, 0.52, 0.7, 0.86]) {
      const s = samples[Math.floor(frac * samples.length)];
      g.save();
      g.translate(s.x, s.y);
      g.rotate(Math.atan2(s.dy, s.dx));
      g.fillStyle = 'rgba(245,234,210,0.5)';
      for (const ox of [-16, 4]) {
        g.beginPath();
        g.moveTo(ox, -26);
        g.lineTo(ox + 20, 0);
        g.lineTo(ox, 26);
        g.lineTo(ox + 7, 0);
        g.closePath();
        g.fill();
      }
      g.restore();
    }

    // Boost pad plates.
    for (const pad of track.boostPads) {
      const from = samples[pad.from % samples.length];
      const mid = samples[(pad.from + Math.floor((pad.to - pad.from) / 2)) % samples.length];
      g.save();
      g.translate(from.x + from.nx * pad.lane, from.y + from.ny * pad.lane);
      g.rotate(Math.atan2(from.dy, from.dx));
      g.fillStyle = '#241f3d';
      g.strokeStyle = '#f2c94c';
      g.lineWidth = 3;
      rrCtx(g, -(pad.to - pad.from) * track.spacing * 0.0 - 0, -52, (pad.to - pad.from) * track.spacing, 104, 12);
      g.fill();
      g.stroke();
      void mid;
      g.fillStyle = '#f2c94c';
      for (let ox = 8; ox < (pad.to - pad.from) * track.spacing - 16; ox += 34) {
        g.beginPath();
        g.moveTo(ox, -24);
        g.lineTo(ox + 18, 0);
        g.lineTo(ox, 24);
        g.lineTo(ox + 6, 0);
        g.closePath();
        g.fill();
      }
      g.restore();
    }

    // Ectoplasm puddles.
    for (const p of track.puddles) {
      g.save();
      g.translate(p.x, p.y);
      g.fillStyle = 'rgba(58,214,122,0.85)';
      g.beginPath();
      for (let i = 0; i <= 10; i += 1) {
        const a = (i / 10) * Math.PI * 2;
        const r = p.r * (0.78 + rand() * 0.4);
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * 0.72;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(180,255,205,0.55)';
      g.beginPath();
      g.ellipse(-p.r * 0.25, -p.r * 0.2, p.r * 0.34, p.r * 0.16, 0.4, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    drawManor(g, track.manor);
    drawGraveyard(g, track);

    // Pumpkin piles and loose pumpkins.
    for (const pile of track.pumpkins) {
      for (let i = 0; i < pile.n; i += 1) {
        const a = pile.seed + i * 2.2;
        const r = pile.n === 1 ? 0 : 14 + (i % 3) * 9;
        drawPumpkin(g, pile.x + Math.cos(a) * r, pile.y + Math.sin(a) * r * 0.7, pile.n === 1 ? 13 : 16);
      }
    }

    // Trees.
    for (const t of track.trees) {
      g.fillStyle = '#4a3626';
      g.beginPath(); g.arc(t.x, t.y, t.trunk, 0, Math.PI * 2); g.fill();
      const tones = ['#1f3d2b', '#2e5a3e', '#3d704c'];
      for (let k = 0; k < 3; k += 1) {
        const a = t.tone * 6 + k * 2.1;
        g.fillStyle = tones[k];
        g.beginPath();
        g.arc(t.x + Math.cos(a) * t.r * 0.3, t.y + Math.sin(a) * t.r * 0.3, t.r * (0.78 - k * 0.12), 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(8,18,12,0.4)';
        g.lineWidth = 2.5;
        g.stroke();
      }
      g.fillStyle = 'rgba(255,240,200,0.10)';
      g.beginPath(); g.arc(t.x - t.r * 0.3, t.y - t.r * 0.35, t.r * 0.4, 0, Math.PI * 2); g.fill();
    }

    // Lantern posts along the road.
    for (const l of track.lanterns) {
      g.fillStyle = 'rgba(255,190,90,0.16)';
      g.beginPath(); g.arc(l.x, l.y, 30, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#54382a';
      g.fillRect(l.x - 3, l.y - 3, 6, 6);
      g.fillStyle = '#ffd28a';
      g.beginPath(); g.arc(l.x, l.y, 4.5, 0, Math.PI * 2); g.fill();
    }

    // Flower and pebble scatter.
    for (let i = 0; i < 260; i += 1) {
      const x = rand() * WORLD.w;
      const y = rand() * WORLD.h;
      g.fillStyle = rand() > 0.6 ? 'rgba(255,200,120,0.7)' : 'rgba(220,220,255,0.55)';
      g.beginPath(); g.arc(x, y, rand() > 0.8 ? 3.2 : 2, 0, Math.PI * 2); g.fill();
    }

    // Perimeter hedge fence.
    g.strokeStyle = '#1d4028';
    g.lineWidth = 18;
    g.strokeRect(26, 26, WORLD.w - 52, WORLD.h - 52);
    g.strokeStyle = 'rgba(245,234,210,0.25)';
    g.lineWidth = 3;
    g.setLineDash([14, 18]);
    g.strokeRect(26, 26, WORLD.w - 52, WORLD.h - 52);
    g.setLineDash([]);
    return bg;
  }

  function drawPumpkin(g, x, y, r) {
    g.save();
    g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.ellipse(2, r * 0.55, r, r * 0.4, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f27b13';
    g.beginPath(); g.ellipse(0, 0, r, r * 0.82, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(150,70,5,0.55)';
    g.lineWidth = 2;
    for (const f of [-0.55, 0, 0.55]) {
      g.beginPath();
      g.ellipse(f * r, 0, r * 0.42, r * 0.82, 0, -1.2, 1.2);
      g.stroke();
    }
    g.fillStyle = '#7a4a12';
    g.fillRect(-2.5, -r * 0.95, 5, 8);
    g.fillStyle = '#4e9a51';
    g.beginPath(); g.ellipse(4, -r * 0.92, 6, 3, 0.6, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  function drawManor(g, m) {
    g.save();
    // Gravel yard and fence.
    g.fillStyle = 'rgba(150,135,105,0.5)';
    g.beginPath(); g.ellipse(m.x + m.w / 2, m.y + m.h / 2, m.w * 0.72, m.h * 0.95, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2b2135';
    g.lineWidth = 4;
    g.setLineDash([10, 8]);
    g.strokeRect(m.x - 34, m.y - 30, m.w + 68, m.h + 60);
    g.setLineDash([]);
    // Shadow and walls (top-down roof plan).
    g.fillStyle = 'rgba(0,0,0,0.35)';
    rrCtx(g, m.x + 14, m.y + 16, m.w, m.h, 18); g.fill();
    g.fillStyle = '#4a3b5e';
    rrCtx(g, m.x, m.y, m.w, m.h, 18); g.fill();
    // Roof.
    g.fillStyle = '#2f2a44';
    rrCtx(g, m.x + 18, m.y + 16, m.w - 36, m.h - 32, 14); g.fill();
    g.strokeStyle = '#17142b';
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(m.x + 26, m.y + m.h / 2); g.lineTo(m.x + m.w - 26, m.y + m.h / 2); g.stroke();
    // Chimney with a smoke curl painted in.
    g.fillStyle = '#6b4a3a';
    g.fillRect(m.x + m.w - 90, m.y + 26, 26, 26);
    g.strokeStyle = 'rgba(230,225,215,0.55)';
    g.lineWidth = 6;
    g.beginPath(); g.arc(m.x + m.w - 70, m.y - 6, 14, 0.4, 4.4); g.stroke();
    // Lit windows around the eaves.
    g.fillStyle = '#ffd28a';
    for (let i = 0; i < 5; i += 1) {
      const x = m.x + 44 + i * ((m.w - 88) / 4);
      g.fillRect(x - 9, m.y + 8, 18, 12);
      g.fillRect(x - 9, m.y + m.h - 20, 18, 12);
    }
    // Porch on the south face.
    g.fillStyle = '#54382a';
    g.fillRect(m.x + m.w / 2 - 46, m.y + m.h - 4, 92, 26);
    g.fillStyle = '#17142b';
    g.fillRect(m.x + m.w / 2 - 16, m.y + m.h - 2, 32, 12);
    g.restore();
  }

  function drawGraveyard(g, track) {
    g.save();
    g.fillStyle = 'rgba(105,88,64,0.55)';
    rrCtx(g, 505, 475, 355, 215, 26); g.fill();
    g.strokeStyle = '#241d33';
    g.lineWidth = 4;
    g.setLineDash([9, 7]);
    rrCtx(g, 505, 475, 355, 215, 26); g.stroke();
    g.setLineDash([]);
    for (const t of track.tombstones) {
      g.save();
      g.translate(t.x, t.y);
      g.rotate(t.rot);
      g.scale(t.s, t.s);
      g.fillStyle = '#9aa0a8';
      g.beginPath();
      g.moveTo(-11, 14);
      g.lineTo(-11, -4);
      g.arc(0, -4, 11, Math.PI, 0);
      g.lineTo(11, 14);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(40,36,48,0.7)';
      g.fillRect(-1.5, -8, 3, 12);
      g.fillRect(-6, -3, 12, 3);
      g.restore();
    }
    // One dead tree.
    g.strokeStyle = '#2b2135';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(830, 640);
    g.quadraticCurveTo(842, 600, 838, 560);
    g.stroke();
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(840, 590); g.lineTo(812, 566); g.stroke();
    g.beginPath(); g.moveTo(840, 578); g.lineTo(868, 552); g.stroke();
    g.restore();
  }

  // ---------- dynamic world ----------
  function drawItemBox(box, time) {
    if (!box.active) return;
    const bob = Math.sin(time * 3 + box.phase) * 5;
    const pulse = 0.5 + Math.sin(time * 4 + box.phase) * 0.5;
    ctx.fillStyle = `rgba(179,136,255,${0.20 + pulse * 0.14})`;
    ctx.beginPath(); ctx.arc(box.x, box.y + bob, 30 + pulse * 5, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.rotate(Math.sin(time * 2 + box.phase) * 0.35);
    rr(-17, -17, 34, 34, 8);
    ctx.fillStyle = '#4a2f7a';
    ctx.fill();
    ctx.strokeStyle = '#d9c2ff';
    ctx.lineWidth = 3;
    ctx.stroke();
    text('?', 0, 12, 26, '#ffe9a8', 'center', 900);
    ctx.restore();
  }

  function drawBomb(bomb, time) {
    const flash = bomb.arm <= 0 && Math.sin(time * 18) > 0.3;
    ctx.save();
    ctx.translate(bomb.x, bomb.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(3, 10, 17, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(bomb.rot);
    ctx.fillStyle = flash ? '#ff5a4e' : '#f27b13';
    ctx.beginPath(); ctx.ellipse(0, 0, 17, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(120,45,0,0.6)';
    ctx.lineWidth = 2;
    for (const f of [-8, 0, 8]) {
      ctx.beginPath(); ctx.ellipse(f, 0, 6, 15, 0, -1.2, 1.2); ctx.stroke();
    }
    ctx.rotate(-bomb.rot);
    ctx.fillStyle = '#2b2135';
    ctx.fillRect(-3, -22, 6, 8);
    ctx.strokeStyle = '#ffd28a';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, -22); ctx.quadraticCurveTo(7, -28, 11, -24); ctx.stroke();
    ctx.restore();
  }

  function drawKart(kart, time) {
    // Invulnerability flicker after a spin.
    let alpha = 1;
    if (kart.invulnTimer > 0 && kart.spinTimer <= 0 && Math.floor(time * 12) % 2 === 0) alpha = 0.55;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(kart.x, kart.y);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath(); ctx.ellipse(3, 6, 27, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(kart.angle);
    // Wheels (front pair follows steering).
    ctx.fillStyle = '#14121c';
    for (const [wx, wy, front] of [[15, -16, 1], [15, 16, 1], [-16, -16, 0], [-16, 16, 0]]) {
      ctx.save();
      ctx.translate(wx, wy);
      if (front) ctx.rotate(kart.steerVis * 0.45);
      rr(-7, -4, 14, 8, 3);
      ctx.fill();
      ctx.restore();
    }
    // Body.
    rr(-24, -14, 48, 28, 10);
    ctx.fillStyle = kart.color;
    ctx.fill();
    ctx.strokeStyle = kart.dark;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Nose.
    ctx.fillStyle = kart.dark;
    ctx.beginPath();
    ctx.moveTo(14, -10); ctx.lineTo(27, -5); ctx.lineTo(27, 5); ctx.lineTo(14, 10);
    ctx.closePath(); ctx.fill();
    // Number plate.
    ctx.fillStyle = 'rgba(245,234,210,0.92)';
    rr(-12, -8, 16, 16, 4); ctx.fill();
    ctx.fillStyle = '#241d33';
    text(String(kart.defIndex + 1), -4, 6, 13, '#241d33', 'center', 900);
    // Seat and driver helmet.
    ctx.fillStyle = '#241d33';
    ctx.beginPath(); ctx.arc(-6, 0, 11, 0, Math.PI * 2); ctx.fill();
    drawDriverHead(kart);
    ctx.restore();

    // Shield bubble.
    if (kart.shieldTimer > 0) {
      ctx.save();
      ctx.globalAlpha = 0.5 + Math.sin(time * 5) * 0.15;
      ctx.strokeStyle = '#aef3ff';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(kart.x, kart.y, 32, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(174,243,255,0.13)';
      ctx.fill();
      ctx.restore();
    }
    // Player marker chevron.
    if (kart.isPlayer) {
      const bob = Math.sin(time * 5) * 4;
      ctx.save();
      ctx.translate(kart.x, kart.y - 46 + bob);
      ctx.fillStyle = '#f2c94c';
      ctx.beginPath();
      ctx.moveTo(-11, -6); ctx.lineTo(11, -6); ctx.lineTo(0, 8);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#7a4a12';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawDriverHead(kart) {
    const x = -6;
    const y = 0;
    ctx.save();
    ctx.translate(x, y);
    // Helmet dome in the accent colour.
    ctx.fillStyle = kart.accent;
    ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = kart.dark;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Visor toward the nose (+x).
    ctx.fillStyle = 'rgba(20,18,28,0.85)';
    ctx.beginPath(); ctx.ellipse(5.5, 0, 4.5, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    switch (kart.hat) {
      case 'pumpkin':
        ctx.strokeStyle = 'rgba(150,70,5,0.8)';
        ctx.lineWidth = 1.6;
        for (const dx of [-4, 0, 4]) {
          ctx.beginPath(); ctx.moveTo(dx, -9); ctx.lineTo(dx, 9); ctx.stroke();
        }
        ctx.fillStyle = '#7a4a12';
        ctx.fillRect(-2, -13, 4, 5);
        ctx.fillStyle = '#4e9a51';
        ctx.beginPath(); ctx.ellipse(4, -13, 5, 2.6, 0.6, 0, Math.PI * 2); ctx.fill();
        break;
      case 'witch':
        ctx.fillStyle = '#241d33';
        ctx.beginPath();
        ctx.moveTo(-11, 4); ctx.lineTo(2, -16); ctx.lineTo(9, 6);
        ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.ellipse(-1, 5, 13, 3.4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#9b59d0';
        ctx.fillRect(-4, -7, 9, 3.4);
        break;
      case 'skull':
        ctx.fillStyle = '#241d33';
        ctx.beginPath(); ctx.arc(6, -3, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(6, 3, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(7.5, -1.2, 3, 2.4);
        break;
      case 'ghost':
        ctx.fillStyle = '#aef3ff';
        ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#241d33';
        ctx.beginPath(); ctx.arc(5, -3, 2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(5, 3, 2, 0, Math.PI * 2); ctx.fill();
        break;
      case 'captain':
        ctx.fillStyle = '#f5ead2';
        ctx.fillRect(-10, -10, 15, 8);
        ctx.fillStyle = '#241d33';
        ctx.fillRect(3, -6, 8, 12);
        break;
      case 'moth':
        ctx.strokeStyle = '#2e7d52';
        ctx.lineWidth = 2;
        for (const s of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(4, s * 5); ctx.quadraticCurveTo(12, s * 11, 16, s * 12); ctx.stroke();
          ctx.fillStyle = '#f2c94c';
          ctx.beginPath(); ctx.arc(16, s * 12, 2.6, 0, Math.PI * 2); ctx.fill();
        }
        break;
      case 'hood':
        ctx.fillStyle = kart.dark;
        ctx.beginPath(); ctx.arc(-1, 0, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#17141f';
        ctx.beginPath(); ctx.ellipse(3, 0, 7, 8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#cfe8d4';
        ctx.beginPath(); ctx.arc(5, -3, 1.7, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(5, 3, 1.7, 0, Math.PI * 2); ctx.fill();
        break;
      case 'crown':
        ctx.fillStyle = '#f2c94c';
        ctx.beginPath();
        ctx.moveTo(-10, 2);
        ctx.lineTo(-8, -9); ctx.lineTo(-3, -3); ctx.lineTo(1, -11); ctx.lineTo(5, -3); ctx.lineTo(9, -9); ctx.lineTo(10, 2);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#9a7410';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        break;
      default:
        break;
    }
    ctx.restore();
  }

  function drawParticles(fx) {
    for (const p of fx.particles) {
      const t = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'ring') {
        ctx.globalAlpha = t * 0.8;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.stroke();
      } else if (p.kind === 'smoke') {
        ctx.globalAlpha = t * 0.45;
        ctx.fillStyle = p.color + `${(t * 0.5).toFixed(2)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.6), 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.save();
        ctx.globalAlpha = Math.min(1, t * 1.6);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else {
        ctx.globalAlpha = Math.min(1, t * 1.4);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.kind === 'flame' ? t : 1), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------- HUD ----------
  function drawItemIcon(kind, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    if (kind === ITEM.BOOST) {
      ctx.fillStyle = '#b388ff';
      for (const [ox, oy, r] of [[-s * 0.28, s * 0.18, s * 0.34], [s * 0.3, s * 0.2, s * 0.34], [0, -s * 0.22, s * 0.38]]) {
        ctx.beginPath(); ctx.arc(ox, oy, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (const [ox, oy] of [[-s * 0.36, s * 0.05], [s * 0.22, s * 0.08], [-s * 0.08, -s * 0.34]]) {
        ctx.beginPath(); ctx.arc(ox, oy, s * 0.1, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = '#4e9a51';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -s * 0.5); ctx.quadraticCurveTo(s * 0.3, -s * 0.75, s * 0.55, -s * 0.7); ctx.stroke();
    } else if (kind === ITEM.BOMB) {
      ctx.fillStyle = '#f27b13';
      ctx.beginPath(); ctx.ellipse(0, s * 0.08, s * 0.52, s * 0.44, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(120,45,0,0.65)';
      ctx.lineWidth = 2.5;
      for (const f of [-0.26, 0, 0.26]) {
        ctx.beginPath(); ctx.ellipse(f * s, s * 0.08, s * 0.3, s * 0.44, 0, -1.2, 1.2); ctx.stroke();
      }
      ctx.fillStyle = '#2b2135';
      ctx.fillRect(-s * 0.08, -s * 0.52, s * 0.16, s * 0.24);
      ctx.strokeStyle = '#ffd28a';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -s * 0.52); ctx.quadraticCurveTo(s * 0.35, -s * 0.8, s * 0.55, -s * 0.66); ctx.stroke();
    } else if (kind === ITEM.SHIELD) {
      ctx.fillStyle = '#aef3ff';
      ctx.beginPath();
      ctx.arc(0, -s * 0.08, s * 0.46, Math.PI, 0);
      ctx.lineTo(s * 0.46, s * 0.42);
      for (let i = 0; i < 3; i += 1) {
        ctx.arc(s * 0.46 - (i + 0.5) * (s * 0.92 / 3), s * 0.42, s * 0.15, 0, Math.PI, true);
      }
      ctx.lineTo(-s * 0.46, -s * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#241d33';
      ctx.beginPath(); ctx.arc(-s * 0.17, -s * 0.05, s * 0.09, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.17, -s * 0.05, s * 0.09, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(0, s * 0.14, s * 0.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function ensureMapBounds(track) {
    if (renderer.mapBounds) return renderer.mapBounds;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of track.samples) {
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
      minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    }
    renderer.mapBounds = { minX: minX - 60, minY: minY - 60, w: maxX - minX + 120, h: maxY - minY + 120 };
    return renderer.mapBounds;
  }

  function drawMinimap(race, x, y, w, h) {
    const track = race.track;
    const b = ensureMapBounds(track);
    const pad = 12;
    const sx = (w - pad * 2) / b.w;
    const sy = (h - pad * 2 - 14) / b.h;
    const k = Math.min(sx, sy);
    const ox = x + pad + (w - pad * 2 - b.w * k) / 2;
    const oy = y + pad + 14 + (h - pad * 2 - 14 - b.h * k) / 2;
    panelBox(x, y, w, h, 14);
    text('MINIMAP', x + w / 2, y + 17, 11, PALETTE.muted, 'center', 800);
    const mapX = (wx) => ox + (wx - b.minX) * k;
    const mapY = (wy) => oy + (wy - b.minY) * k;
    ctx.beginPath();
    track.samples.forEach((s, i) => {
      if (i === 0) ctx.moveTo(mapX(s.x), mapY(s.y)); else ctx.lineTo(mapX(s.x), mapY(s.y));
    });
    ctx.closePath();
    // Casing + asphalt + centreline: three passes keep the loop readable
    // at thumbnail size against the dark panel.
    ctx.strokeStyle = 'rgba(8,6,18,0.8)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = '#5b647c';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.cream;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.85;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Shortcut in orange dashes.
    ctx.beginPath();
    track.shortcut.points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(mapX(p.x), mapY(p.y)); else ctx.lineTo(mapX(p.x), mapY(p.y));
    });
    ctx.strokeStyle = '#ff8c1a';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Start tick.
    const s0 = track.samples[0];
    ctx.fillStyle = '#f2c94c';
    ctx.fillRect(mapX(s0.x) - 4, mapY(s0.y) - 1.5, 8, 3);
    for (const kart of race.karts) {
      const mx = mapX(kart.x);
      const my = mapY(kart.y);
      ctx.fillStyle = kart.color;
      ctx.beginPath(); ctx.arc(mx, my, kart.isPlayer ? 5 : 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(10,8,20,0.85)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      if (kart.isPlayer) {
        // Pulsing ring + heading tick so "you" is findable at a glance.
        const pulseNowMs = renderer.fixedTime != null ? renderer.fixedTime * 1000 : performance.now();
        const pulse = 8 + Math.sin(pulseNowMs / 180) * 1.6;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(mx, my, pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(kart.angle) * 10, my + Math.sin(kart.angle) * 10);
        ctx.stroke();
      }
    }
  }

  function drawHud(race, time) {
    const player = race.karts[0];
    const W = renderer.cssW;
    const displayLap = Math.min(race.lapsTotal, player.lap + 1);
    // On touch devices the DOM pedals own the bottom corners: lift the
    // canvas HUD clear of them so nothing is ever hidden under a thumb.
    const hudLift = renderer.touchMode || document.body.classList.contains('touch') ? 96 : 0;
    // Top-left: lap, clock, best lap, then the big position.
    panelBox(14, 14, 252, 104, 14);
    text(`LAP ${displayLap}/${race.lapsTotal}`, 30, 42, 23, PALETTE.cream, 'left', 800);
    text(formatRaceTime(race.raceTime), 250, 42, 20, PALETTE.muted, 'right', 700);
    text(player.bestLap > 0 ? `Best lap ${formatRaceTime(player.bestLap)}` : 'Best lap --:--.-', 250, 64, 14, PALETTE.muted, 'right', 600);
    text(`${ordinal(player.place)} of 8`, 30, 100, 33, '#ffb35c', 'left', 900);

    // Minimap top-right (skipped on very narrow screens to keep the race readable).
    if (W > 620) drawMinimap(race, W - 214, 14, 200, 148);

    // Pause button (mouse/touch friendly).
    if (race.phase === PHASE_COUNTDOWN || race.phase === PHASE_RACE) {
      addButton('pause', W / 2 - 42, 14, 84, 36, '❚❚ Pause', false, 15);
    }

    // Bottom-left: speed, surface, speed bar, drift charge — one row each.
    const speedKmh = Math.round(player.speed * 0.22);
    const px0 = 14;
    const py0 = renderer.cssH - 122 - hudLift;
    panelBox(px0, py0, 252, 108, 14);
    ctx.font = fontFor(34, 900);
    const speedW = ctx.measureText(`${speedKmh}`).width;
    text(`${speedKmh}`, px0 + 18, py0 + 40, 34, PALETTE.cream, 'left', 900);
    text('km/h', px0 + 18 + speedW + 10, py0 + 40, 15, PALETTE.muted, 'left', 700);
    const surfaceLabel = { asphalt: 'ROAD', shoulder: 'SHOULDER', grass: 'OFF TRACK', dirt: 'DIRT LANE', puddle: 'ECTOPLASM!' }[player.surface] || 'ROAD';
    text(surfaceLabel, px0 + 236, py0 + 40, 14, player.surface === 'asphalt' ? PALETTE.muted : '#ffb35c', 'right', 800);
    const barW = 216;
    const frac = Math.min(1, player.speed / 640);
    rr(px0 + 18, py0 + 54, barW, 9, 4);
    ctx.fillStyle = 'rgba(245,234,210,0.18)';
    ctx.fill();
    if (frac > 0.01) {
      rr(px0 + 18, py0 + 54, barW * frac, 9, 4);
      ctx.fillStyle = player.boostTimer > 0 || player.driftBoostTimer > 0 ? '#b388ff' : '#ff8c1a';
      ctx.fill();
    }
    // Drift charge track is always faintly visible; the label turns gold when armed.
    rr(px0 + 18, py0 + 84, barW, 9, 4);
    ctx.fillStyle = 'rgba(245,234,210,0.15)';
    ctx.fill();
    const charge = player.driftCharge;
    if (charge > 0.02) {
      rr(px0 + 18, py0 + 84, barW * charge, 9, 4);
      ctx.fillStyle = charge >= 0.72 ? '#ff9a3c' : charge >= 0.3 ? '#6fd3ff' : '#dfe9ff';
      ctx.fill();
    }
    text(charge >= 0.3 ? 'RELEASE SPACE FOR BOOST!' : 'DRIFT', px0 + 18, py0 + 76, 11, charge >= 0.3 ? '#ffd28a' : PALETTE.muted, 'left', 800);

    // Bottom-right: item slot.
    const slot = 96;
    const sx2 = W - slot - 16;
    const sy2 = renderer.cssH - slot - 16 - hudLift;
    panelBox(sx2, sy2, slot, slot, 16);
    let shownItem = player.item;
    if (player.pendingItem) {
      const kinds = [ITEM.BOOST, ITEM.BOMB, ITEM.SHIELD];
      shownItem = kinds[Math.floor(time * 9) % 3];
    }
    if (shownItem) {
      drawItemIcon(shownItem, sx2 + slot / 2, sy2 + slot / 2 - 6, 52);
      const names = { boost: 'BOOST', bomb: 'BOMB', shield: 'SHIELD' };
      text(names[shownItem] || '', sx2 + slot / 2, sy2 + slot - 8, 15, PALETTE.cream, 'center', 800);
      // Key hint.
      rr(sx2 + slot - 30, sy2 + 8, 22, 22, 6);
      ctx.fillStyle = '#ff8c1a';
      ctx.fill();
      text('E', sx2 + slot - 19, sy2 + 24, 15, '#2a1503', 'center', 900);
    } else {
      ctx.strokeStyle = 'rgba(245,234,210,0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      rr(sx2 + 12, sy2 + 12, slot - 24, slot - 24, 10);
      ctx.stroke();
      ctx.setLineDash([]);
      text('?', sx2 + slot / 2, sy2 + slot / 2 + 6, 30, 'rgba(245,234,210,0.4)', 'center', 900);
    }
    if (!player.item && !player.pendingItem && race.raceTime < 20 && race.phase === PHASE_RACE) {
      text('Drive through a glowing Moon Crate!', sx2 + slot, sy2 - 10, 14, PALETTE.cream, 'right', 700);
    }

    // Player message pill, bottom centre.
    if (race.playerMessage) {
      ctx.font = fontFor(17, 700);
      const mw = ctx.measureText(race.playerMessage).width + 36;
      rr(W / 2 - mw / 2, renderer.cssH - 86 - hudLift, mw, 34, 17);
      ctx.fillStyle = 'rgba(16,14,32,0.82)';
      ctx.fill();
      text(race.playerMessage, W / 2, renderer.cssH - 63 - hudLift, 17, '#ffe9a8', 'center', 700);
    }

    // Wrong-way warning.
    if (player.wrongWayTimer > 0.5 && race.phase === PHASE_RACE && Math.floor(time * 3) % 2 === 0) {
      outlinedText('WRONG WAY!', W / 2, renderer.cssH * 0.34, 44, '#ff5a4e');
    }

    // Centre banner.
    if (race.banner) {
      const b = race.banner;
      const a = Math.min(1, b.timer / 0.35, (b.max - b.timer) / 0.08 + 0.2);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      outlinedText(b.text, W / 2, renderer.cssH * 0.3, 62, b.color);
      ctx.restore();
    }

    // Countdown lights + number.
    if (race.phase === PHASE_COUNTDOWN) {
      const left = Math.max(0, race.countdown);
      const n = Math.ceil(left);
      for (let i = 0; i < 3; i += 1) {
        const lit = i < n;
        ctx.fillStyle = lit ? '#ff5a4e' : 'rgba(245,234,210,0.18)';
        ctx.beginPath(); ctx.arc(W / 2 - 52 + i * 52, 96, 19, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(245,234,210,0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (n >= 1) {
        // Pop bigger the moment each number lands, then settle.
        const frac = left - Math.floor(left);
        outlinedText(String(n), W / 2, renderer.cssH * 0.32, Math.round(80 + frac * 24), '#ffb35c');
      }
      text('Get ready…', W / 2, renderer.cssH * 0.32 + 52, 22, PALETTE.cream, 'center', 700);
    }
  }

  function dim(alpha) {
    ctx.fillStyle = `rgba(10,8,22,${alpha})`;
    ctx.fillRect(0, 0, renderer.cssW, renderer.cssH);
  }

  function drawMenu(race) {
    const W = renderer.cssW;
    const H = renderer.cssH;
    const cx = W / 2;
    // Top title block; the grid stays visible below it.
    let grad = renderer.gradient;
    if (!grad) {
      grad = ctx.createLinearGradient(0, 0, 0, H * 0.55);
      grad.addColorStop(0, 'rgba(10,8,22,0.78)');
      grad.addColorStop(1, 'rgba(10,8,22,0)');
      renderer.gradient = grad;
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H * 0.55);
    outlinedText('PUMPKIN HOLLOW', cx, 74, Math.min(58, W * 0.075), '#ffb35c');
    outlinedText('Moonlit Manor Grand Prix', cx, 108, 24, '#fff6e8');

    const btnW = Math.min(300, W - 48);
    addButton('start', cx - btnW / 2, 132, btnW, 54, '▶  START RACE', true, 24);
    addButton('laps', cx - btnW / 2, 198, btnW, 42, `Laps: ${race.lapsTotal}  (click to change)`, false, 17);

    const lines = [
      'WASD / Arrow keys — drive & steer',
      'Hold SPACE to drift · release for a boost · E — use item',
      'P pause · R restart · Grab Moon Crates, drop Pumpkin Bombs!',
    ];
    const panelW = Math.min(660, W - 36);
    panelBox(cx - panelW / 2, 256, panelW, 96, 16);
    lines.forEach((line, i) => {
      text(line, cx, 288 + i * 26, 17, PALETTE.cream, 'center', 700);
    });
    if (race.storedBestLap > 0) {
      outlinedText(`Your best lap: ${formatRaceTime(race.storedBestLap / 1000)} — beat it!`, cx, 382, 17, '#ffd28a');
    }
    text('Race 7 haunted rivals around the manor — 3 laps to glory!', cx, H - 26, 16, '#ffd28a', 'center', 700);
  }

  function drawPause(race) {
    dim(0.55);
    const W = renderer.cssW;
    const H = renderer.cssH;
    const pw = Math.min(420, W - 40);
    const ph = 300;
    const x = (W - pw) / 2;
    const y = (H - ph) / 2;
    panelBox(x, y, pw, ph, 20);
    outlinedText('PAUSED', W / 2, y + 62, 42, '#ffb35c');
    text('The moon waits for no kart… well, this once.', W / 2, y + 92, 16, PALETTE.muted, 'center', 600);
    const bw = pw - 90;
    addButton('resume', x + 45, y + 118, bw, 48, 'Resume', true, 20);
    addButton('restart', x + 45, y + 178, bw, 44, 'Restart race', false, 18);
    addButton('menu', x + 45, y + 234, bw, 44, 'Back to menu', false, 18);
    void race;
  }

  function drawResults(race) {
    dim(0.45);
    const W = renderer.cssW;
    const H = renderer.cssH;
    const pw = Math.min(540, W - 36);
    const ph = Math.min(500, H - 60);
    const x = (W - pw) / 2;
    const y = (H - ph) / 2;
    panelBox(x, y, pw, ph, 22);
    // Checkered band across the panel top.
    ctx.save();
    rr(x + 8, y + 6, pw - 16, 14, 7);
    ctx.clip();
    const cell = 16;
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < Math.ceil(pw / cell); col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#f5ead2' : '#17141f';
        ctx.fillRect(x + col * cell, y + 6 + row * 7, cell, 7);
      }
    }
    ctx.restore();
    const results = race.results;
    const place = results && results.playerPlace ? results.playerPlace : race.karts[0].place;
    const player = race.karts[0];
    const headline = place === 1 ? 'YOU WIN!' : `YOU FINISHED ${ordinal(place).toUpperCase()}`;
    outlinedText(headline, W / 2, y + 60, 40, place === 1 ? '#f2c94c' : '#ffb35c');
    text(`Time ${formatRaceTime(player.finishTime || race.raceTime)}   ·   Best lap ${formatRaceTime(player.bestLap)}`, W / 2, y + 84, 17, PALETTE.muted, 'center', 700);

    const rowY0 = y + 112;
    const rowH = 34;
    if (results) {
      results.forEach((r, i) => {
        const ry = rowY0 + i * rowH;
        if (r.isPlayer) {
          rr(x + 18, ry - 23, pw - 36, 30, 8);
          ctx.fillStyle = 'rgba(255,140,26,0.20)';
          ctx.fill();
        }
        ctx.fillStyle = r.kart.color;
        rr(x + 28, ry - 15, 18, 18, 5);
        ctx.fill();
        const ptext = `${ordinal(i + 1)}`;
        text(ptext, x + 64, ry, 18, r.isPlayer ? '#ffb35c' : PALETTE.cream, 'left', 800);
        text(r.kart.name, x + 118, ry, 16, r.isPlayer ? '#ffe9a8' : PALETTE.cream, 'left', 800);
        const ttext = r.kart.finished ? formatRaceTime(r.kart.finishTime) : 'racing…';
        text(ttext, x + pw - 28, ry, 17, PALETTE.muted, 'right', 700);
        text(`best ${formatRaceTime(r.kart.bestLap)}`, x + pw - 130, ry, 13, 'rgba(203,185,160,0.75)', 'right', 600);
      });
    }
    const bw = (pw - 70) / 2;
    addButton('restart', x + 28, y + ph - 62, bw, 46, '↻ Race again', true, 19);
    addButton('menu', x + 42 + bw, y + ph - 62, bw, 46, 'Menu', false, 19);
  }

  // ---------- main draw ----------
  function draw(race, dt, paused) {
    const time = race.raceTime + (race.phase === PHASE_COUNTDOWN ? (3.2 - race.countdown) : 0);
    // Shot mode pins animation time (renderer.fixedTime) so a seeded
    // ?shot= frame is byte-for-byte reproducible; free play uses wall time.
    const animTime = renderer.fixedTime != null ? renderer.fixedTime : performance.now() / 1000;
    if (!renderer.bg || renderer.bgTrack !== race.track) {
      renderer.bg = buildBackground(race.track);
      renderer.bgTrack = race.track;
    }
    renderer.buttons.length = 0;

    const player = race.karts[0];
    const cam = renderer.cam;
    // Camera target and zoom by phase.
    let tx = player.x;
    let ty = player.y;
    let viewW = 1040;
    if (race.phase === PHASE_MENU) {
      tx = 820; ty = 1320; viewW = 1180;
    } else if (race.phase === PHASE_FINISHED) {
      tx = player.x; ty = player.y; viewW = 1240;
    }
    const lookX = Math.max(-150, Math.min(150, player.vx * 0.32));
    const lookY = Math.max(-150, Math.min(150, player.vy * 0.32));
    if (race.phase !== PHASE_MENU) { tx += lookX; ty += lookY; }
    const aspect = renderer.cssW / Math.max(1, renderer.cssH);
    if (aspect < 1.15) viewW *= 0.72;
    let scale = renderer.cssW / viewW;
    scale = Math.min(scale, renderer.cssH / 520);
    if (player.boostTimer > 0 || player.driftBoostTimer > 0) scale *= 0.97;
    if (!cam.snapped || Math.hypot(tx - cam.x, ty - cam.y) > 900) {
      cam.x = tx; cam.y = ty; cam.scale = scale; cam.snapped = true;
    } else {
      const k = 1 - Math.exp(-4.2 * Math.max(0, dt || 0.016));
      cam.x += (tx - cam.x) * k;
      cam.y += (ty - cam.y) * k;
      cam.scale += (scale - cam.scale) * Math.min(1, k * 0.7);
    }
    // Keep the view mostly inside the world: at the perimeter corners the
    // camera stops short instead of showing a void of night sky.
    {
      const halfW = renderer.cssW / (2 * cam.scale);
      const halfH = renderer.cssH / (2 * cam.scale);
      const minX = halfW - 70;
      const maxX = WORLD.w - halfW + 70;
      const minY = halfH - 60;
      const maxY = WORLD.h - halfH + 60;
      if (minX < maxX) cam.x = Math.max(minX, Math.min(maxX, cam.x));
      if (minY < maxY) cam.y = Math.max(minY, Math.min(maxY, cam.y));
    }
    const shakeX = race.fx.shakeX || 0;
    const shakeY = race.fx.shakeY || 0;

    // World space.
    ctx.setTransform(renderer.dpr, 0, 0, renderer.dpr, 0, 0);
    ctx.fillStyle = PALETTE.nightSky;
    ctx.fillRect(0, 0, renderer.cssW, renderer.cssH);
    ctx.setTransform(
      renderer.dpr * cam.scale, 0, 0, renderer.dpr * cam.scale,
      renderer.dpr * (renderer.cssW / 2 - cam.x * cam.scale + shakeX),
      renderer.dpr * (renderer.cssH / 2 - cam.y * cam.scale + shakeY),
    );
    ctx.drawImage(renderer.bg, 0, 0);

    // Boost pad glow pulses.
    for (const pad of race.track.boostPads) {
      const midIdx = Math.floor((pad.from + pad.to) / 2) % race.track.count;
      const s = race.track.samples[midIdx];
      const px = s.x + s.nx * pad.lane;
      const py = s.y + s.ny * pad.lane;
      ctx.fillStyle = `rgba(242,201,76,${0.10 + Math.sin(animTime * 6) * 0.05})`;
      ctx.beginPath(); ctx.arc(px, py, 62, 0, Math.PI * 2); ctx.fill();
    }
    // Skid marks (under everything rolling).
    ctx.lineCap = 'round';
    for (const sk of race.fx.skids) {
      ctx.strokeStyle = sk.dark ? `rgba(20,16,26,${sk.alpha})` : `rgba(70,58,40,${sk.alpha})`;
      ctx.lineWidth = sk.dark ? 5 : 4;
      ctx.beginPath();
      ctx.moveTo(sk.x1, sk.y1);
      ctx.lineTo(sk.x2, sk.y2);
      ctx.stroke();
    }
    // Crates, bombs, karts (sorted so lower karts overlap upper ones naturally).
    for (const box of race.itemBoxes) drawItemBox(box, animTime);
    for (const bomb of race.bombs) drawBomb(bomb, animTime);
    const sorted = [...race.karts].sort((a, b) => a.y - b.y);
    for (const kart of sorted) drawKart(kart, animTime);
    drawParticles(race.fx);
    // Floating world texts.
    for (const p of race.fx.popups) {
      ctx.globalAlpha = Math.min(1, p.life / p.maxLife * 1.6);
      outlinedText(p.text, p.x, p.y, 21, p.color);
    }
    ctx.globalAlpha = 1;

    // Screen space.
    ctx.setTransform(renderer.dpr, 0, 0, renderer.dpr, 0, 0);
    // Soft vignette.
    if (!renderer.vignette) {
      const vg = ctx.createRadialGradient(renderer.cssW / 2, renderer.cssH / 2, Math.min(renderer.cssW, renderer.cssH) * 0.45, renderer.cssW / 2, renderer.cssH / 2, Math.max(renderer.cssW, renderer.cssH) * 0.78);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(8,6,18,0.38)');
      renderer.vignette = vg;
    }
    ctx.fillStyle = renderer.vignette;
    ctx.fillRect(0, 0, renderer.cssW, renderer.cssH);

    // Speed lines once properly moving: sense of pace, no new assets.
    if ((race.phase === PHASE_RACE || race.phase === PHASE_COUNTDOWN) && player.speed > 350) {
      const strength = Math.min(0.38, (player.speed - 350) / 750);
      ctx.save();
      ctx.globalAlpha = strength;
      ctx.strokeStyle = '#fff6e8';
      ctx.lineWidth = 2;
      const cx = renderer.cssW / 2;
      const cy = renderer.cssH / 2;
      const outer = Math.max(renderer.cssW, renderer.cssH) * 0.62;
      for (let i = 0; i < 14; i += 1) {
        const a = (i / 14) * Math.PI * 2 + animTime * 0.9;
        const len = 50 + ((i * 53 + Math.floor(animTime * 6) * 29) % 80);
        const r1 = outer - ((animTime * 340 + i * 67) % 170);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * (r1 + len), cy + Math.sin(a) * (r1 + len));
        ctx.stroke();
      }
      ctx.restore();
    }

    if (race.phase === PHASE_MENU && !paused) drawMenu(race);
    else {
      drawHud(race, animTime);
      if (race.phase === PHASE_FINISHED && !paused) drawResults(race);
    }
    if (paused) drawPause(race);
    void time;
    void projectShortcut;
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize, renderer };
}

export { ITEM };
