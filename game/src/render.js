// Canvas renderer: sky, layered valley terrain, aircraft, cockpit, HUD, screens.
import { W, H, COLORS, RING_RADIUS, clamp, lerp, wrapAngle, fmt } from './config.js';
import { riverX } from './world.js';

export const START_BTN = { x: W / 2 - 170, y: 512, w: 340, h: 64 };
const F = 780; // focal length in pixels

function camera(st) {
  const p = st.plane;
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  if (st.view === 'cockpit') {
    return { x: p.x + fx * 6, y: p.y + 4, z: p.z + fz * 6, pitch: p.pitch * 0.8 };
  }
  return { x: p.x - fx * 52, y: p.y + 15, z: p.z - fz * 52, pitch: p.pitch * 0.55 - 0.055 };
}

export function projector(st) {
  const cam = camera(st);
  const h = st.plane.heading;
  const fx = Math.sin(h), fz = Math.cos(h);
  const rx = Math.cos(h), rz = -Math.sin(h);
  const tanP = Math.tan(cam.pitch);
  return (x, y, z) => {
    const dx = x - cam.x, dz = z - cam.z;
    const fwd = dx * fx + dz * fz;
    const right = dx * rx + dz * rz;
    if (fwd < 8) return null;
    const up = (y - cam.y) - fwd * tanP;
    return { x: W / 2 + (right / fwd) * F, y: H / 2 - (up / fwd) * F, fwd, scale: F / fwd };
  };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
function quad(ctx, proj, corners, fill) {
  const pts = corners.map((c) => proj(c[0], c[1], c[2]));
  if (pts.some((p) => !p)) return false;
  poly(ctx, pts, fill);
  return true;
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function text(ctx, s, x, y, size, color = '#fff', align = 'center', weight = 800) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}
function outlined(ctx, s, x, y, size, color, align = 'center') {
  ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(4, size / 9);
  ctx.strokeStyle = 'rgba(3,32,64,0.85)';
  ctx.strokeText(s, x, y);
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

function drawSky(ctx, st) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  g.addColorStop(0, COLORS.skyTop);
  g.addColorStop(0.55, COLORS.skyMid);
  g.addColorStop(1, COLORS.skyLow);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Sun with halo, drifting slowly against heading.
  const sunX = W * 0.78 - Math.sin(st.plane.heading) * 130;
  const sunY = 104 - st.plane.pitch * 160;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
  halo.addColorStop(0, 'rgba(255,246,180,0.95)');
  halo.addColorStop(0.25, 'rgba(255,230,140,0.45)');
  halo.addColorStop(1, 'rgba(255,230,140,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
  ctx.beginPath(); ctx.arc(sunX, sunY, 42, 0, 7); ctx.fillStyle = COLORS.sun; ctx.fill();
  ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, 7); ctx.fillStyle = '#fffbe0'; ctx.fill();
  // Far silhouette ranges (parallax layers) above the horizon.
  const horizon = H / 2 + Math.tan(camera(st).pitch) * F;
  const layers = [
    { base: horizon + 6, amp: 118, c: '#5b8fc4', off: st.plane.heading * 240, seed: 3 },
    { base: horizon + 16, amp: 82, c: '#3d74a8', off: st.plane.heading * 420, seed: 11 },
  ];
  for (const L of layers) {
    ctx.beginPath();
    ctx.moveTo(-20, L.base);
    for (let x = -20; x <= W + 40; x += 40) {
      const n = Math.abs(Math.sin((x + L.off) / 173 + L.seed)) * 0.65
        + Math.abs(Math.sin((x + L.off) / 71 + L.seed * 2)) * 0.35;
      ctx.lineTo(x, L.base - n * L.amp);
    }
    ctx.lineTo(W + 20, L.base);
    ctx.closePath();
    ctx.fillStyle = L.c;
    ctx.fill();
  }
  return horizon;
}

function drawGround(ctx, st, proj, horizon) {
  const g = ctx.createLinearGradient(0, Math.max(0, horizon), 0, H);
  g.addColorStop(0, '#8fd45e');
  g.addColorStop(0.4, COLORS.groundFar);
  g.addColorStop(1, COLORS.groundNear);
  ctx.fillStyle = g;
  ctx.fillRect(0, Math.max(0, horizon), W, H);
  // Patchwork fields.
  for (const f of st.world.fields) {
    const c = proj(f.x + 200, 0, f.z + 200);
    if (!c || c.fwd > 4600) continue;
    quad(ctx, proj, [
      [f.x, 0, f.z], [f.x + f.s, 0, f.z],
      [f.x + f.s, 0, f.z + f.s], [f.x, 0, f.z + f.s],
    ], f.c);
  }
  // Winding river with shimmering banks.
  const zStart = Math.floor((st.plane.z - 400) / 200) * 200;
  for (let z = zStart; z < st.plane.z + 4600; z += 200) {
    const wHalf = 58;
    quad(ctx, proj, [
      [riverX(z) - wHalf, 1, z], [riverX(z) + wHalf, 1, z],
      [riverX(z + 200) + wHalf, 1, z + 200], [riverX(z + 200) - wHalf, 1, z + 200],
    ], COLORS.river);
    const mid = proj(riverX(z + 100), 2, z + 100);
    if (mid && mid.fwd < 2600) {
      ctx.fillStyle = `rgba(255,255,255,${0.16 + 0.13 * Math.sin(st.t * 3 + z / 90)})`;
      ctx.beginPath();
      ctx.ellipse(mid.x, mid.y, 26 * mid.scale, 4.5 * mid.scale, 0, 0, 7);
      ctx.fill();
    }
  }
  drawRunway(ctx, st, proj);
}

function drawRunway(ctx, st, proj) {
  const r = st.world.runway;
  // Apron + asphalt strip.
  quad(ctx, proj, [[r.x - 95, 1, r.z0 - 90], [r.x + 95, 1, r.z0 - 90],
    [r.x + 95, 1, r.z1 + 90], [r.x - 95, 1, r.z1 + 90]], '#9aa5a1');
  quad(ctx, proj, [[r.x - r.halfWidth, 2, r.z0], [r.x + r.halfWidth, 2, r.z0],
    [r.x + r.halfWidth, 2, r.z1], [r.x - r.halfWidth, 2, r.z1]], '#39424e');
  // Threshold piano keys + centreline dashes + edge lights.
  for (let i = -3; i <= 3; i++) {
    if (!i) continue;
    quad(ctx, proj, [[r.x + i * 11 - 3.4, 3, r.z0 + 14], [r.x + i * 11 + 3.4, 3, r.z0 + 14],
      [r.x + i * 11 + 3.4, 3, r.z0 + 78], [r.x + i * 11 - 3.4, 3, r.z0 + 78]], '#ffffff');
  }
  for (let z = r.z0 + 120; z < r.z1 - 60; z += 110) {
    quad(ctx, proj, [[r.x - 2.6, 3, z], [r.x + 2.6, 3, z],
      [r.x + 2.6, 3, z + 55], [r.x - 2.6, 3, z + 55]], '#ffe45e');
  }
  for (let z = r.z0; z <= r.z1; z += 100) {
    for (const side of [-1, 1]) {
      const p = proj(r.x + side * (r.halfWidth + 7), 4, z);
      if (!p || p.fwd > 3800) continue;
      const rad = clamp(3.2 * p.scale, 1.2, 7);
      ctx.beginPath(); ctx.arc(p.x, p.y, rad * 2.1, 0, 7);
      ctx.fillStyle = 'rgba(255,220,90,0.35)'; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, 7);
      ctx.fillStyle = '#ffe98a'; ctx.fill();
    }
  }
  // Tower + hangars beside the strip.
  const tower = proj(r.x + 150, 0, r.z0 + 260);
  if (tower && tower.fwd < 3600) {
    const s = tower.scale;
    ctx.fillStyle = '#e8eef2';
    ctx.fillRect(tower.x - 7 * s, tower.y - 88 * s, 14 * s, 88 * s);
    ctx.fillStyle = '#173a5e';
    ctx.fillRect(tower.x - 15 * s, tower.y - 112 * s, 30 * s, 26 * s);
    ctx.fillStyle = '#8fe3ff';
    ctx.fillRect(tower.x - 12 * s, tower.y - 108 * s, 24 * s, 15 * s);
    ctx.fillStyle = '#d8433a';
    ctx.fillRect(tower.x - 16 * s, tower.y - 118 * s, 32 * s, 7 * s);
  }
}

function drawObjects(ctx, st, proj) {
  const items = [];
  for (const m of st.world.mountains) {
    const p = proj(m.x, 0, m.z);
    if (p && p.fwd < 5200) items.push({ kind: 'm', o: m, fwd: p.fwd });
  }
  for (const b of st.world.buildings) {
    const p = proj(b.x, 0, b.z);
    if (p && p.fwd < 4200) items.push({ kind: 'b', o: b, fwd: p.fwd });
  }
  for (const t of st.world.trees) {
    const p = proj(t.x, 0, t.z);
    if (p && p.fwd < 2600) items.push({ kind: 't', o: t, fwd: p.fwd });
  }
  items.sort((a, b) => b.fwd - a.fwd);
  for (const it of items) {
    if (it.kind === 'm') drawMountain(ctx, proj, it.o);
    else if (it.kind === 'b') drawBuilding(ctx, proj, it.o);
    else drawTree(ctx, proj, it.o);
  }
}

function drawMountain(ctx, proj, m) {
  const apex = proj(m.x, m.h, m.z);
  const bl = proj(m.x - m.r, 0, m.z);
  const br = proj(m.x + m.r, 0, m.z);
  const bc = proj(m.x, 0, m.z);
  if (!apex || !bl || !br || !bc) return;
  const base = ['#4a6b8a', '#557a72', '#5d7396'][Math.floor(m.tone * 3) % 3];
  poly(ctx, [bl, apex, bc], base);
  poly(ctx, [bc, apex, br], shade(base, -26));
  // Rocky ribs.
  ctx.strokeStyle = 'rgba(20,40,60,0.25)';
  ctx.lineWidth = Math.max(1, apex.scale * 2);
  for (const t of [0.3, 0.55, 0.78]) {
    ctx.beginPath();
    ctx.moveTo(lerp(bl.x, apex.x, t), lerp(bl.y, apex.y, t));
    ctx.lineTo(lerp(bc.x, apex.x, t * 0.8), lerp(bc.y, apex.y, t * 0.8));
    ctx.stroke();
  }
  // Snow cap.
  const capL = { x: lerp(apex.x, bl.x, 0.34), y: lerp(apex.y, bl.y, 0.34) };
  const capR = { x: lerp(apex.x, br.x, 0.34), y: lerp(apex.y, br.y, 0.34) };
  const capM = { x: lerp(apex.x, bc.x, 0.42), y: lerp(apex.y, bc.y, 0.42) };
  poly(ctx, [capL, apex, capM], '#ffffff');
  poly(ctx, [capM, apex, capR], '#d9ecfa');
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255);
  const g = clamp(((n >> 8) & 255) + amt, 0, 255);
  const b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}

function drawBuilding(ctx, proj, b) {
  const fl = proj(b.x - b.w / 2, 0, b.z);
  const fr = proj(b.x + b.w / 2, 0, b.z);
  const tl = proj(b.x - b.w / 2, b.h, b.z);
  const tr = proj(b.x + b.w / 2, b.h, b.z);
  const topBack = proj(b.x + b.w / 2, b.h, b.z + b.d);
  if (!fl || !fr || !tl || !tr) return;
  const wall = ['#c96f4a', '#8fa3b8', '#d8c49a', '#7d8fa3', '#b8574d'][Math.floor(b.tone * 5) % 5];
  if (topBack) poly(ctx, [tl, tr, topBack], shade(wall, 26));
  poly(ctx, [fl, fr, tr, tl], wall);
  // Lit windows, deterministic per building.
  const cols = 4, rows = Math.max(3, Math.floor(b.h / 26));
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const lit = ((i * 31 + j * 17 + Math.floor(b.tone * 997)) % 10) / 10 < b.lit;
      const wx = lerp(fl.x, fr.x, (i + 0.5) / cols);
      const wy = lerp(fl.y, tl.y, (j + 0.5) / rows);
      const ws = Math.max(1, fl.scale * 4.4);
      ctx.fillStyle = lit ? '#ffe98a' : 'rgba(18,42,66,0.75)';
      ctx.fillRect(wx - ws / 2, wy - ws / 2, ws, ws * 1.25);
    }
  }
}

function drawTree(ctx, proj, t) {
  const base = proj(t.x, 0, t.z);
  const top = proj(t.x, t.s * 1.9, t.z);
  if (!base || !top) return;
  const wHalf = t.s * 0.62 * base.scale;
  ctx.fillStyle = '#6b4a2b';
  ctx.fillRect(base.x - Math.max(1, base.scale * 1.6), base.y - t.s * 0.4 * base.scale,
    Math.max(2, base.scale * 3.2), t.s * 0.4 * base.scale);
  const greens = ['#1d6b34', '#278544', '#155c2c'];
  ctx.fillStyle = greens[Math.floor(t.tone * 3) % 3];
  for (let i = 0; i < 3; i++) {
    const yy = lerp(base.y, top.y, i / 3);
    const ww = wHalf * (1 - i * 0.26);
    poly(ctx, [{ x: base.x - ww, y: yy }, { x: base.x + ww, y: yy },
      { x: base.x, y: lerp(yy, top.y, 0.55) }], ctx.fillStyle);
  }
}

function drawClouds(ctx, st, proj) {
  const list = st.world.clouds
    .map((c) => ({ c, p: proj(c.x, c.y, c.z) }))
    .filter((e) => e.p && e.p.fwd > 300 && e.p.fwd < 5200)
    .sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { c, p } of list) {
    const s = c.s * p.scale;
    if (s < 6) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    const puffs = [[0, 0, 1], [-0.75, 0.14, 0.68], [0.78, 0.12, 0.72], [-0.34, -0.3, 0.62], [0.4, -0.26, 0.58]];
    for (const [ox, oy, os] of puffs) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.5, s * os, s * os * 0.42, 0, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(180,205,230,0.55)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + s * 0.2, s * 0.92, s * 0.2, 0, 0, 7);
    ctx.fill();
  }
}

function drawRings(ctx, st, proj) {
  const next = st.world.rings.findIndex((r) => !r.got);
  const sorted = st.world.rings
    .map((r, i) => ({ r, i, p: proj(r.x, r.y, r.z) }))
    .filter((e) => e.p && e.p.fwd < 5200)
    .sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { r, i, p } of sorted) {
    const rad = Math.max(4, RING_RADIUS * p.scale);
    const isNext = i === next;
    if (isNext) {
      // Beacon pillar to the ground so the target reads at any distance.
      const gnd = proj(r.x, 0, r.z);
      if (gnd) {
        const grad = ctx.createLinearGradient(0, p.y, 0, gnd.y);
        grad.addColorStop(0, 'rgba(255,190,0,0.4)');
        grad.addColorStop(1, 'rgba(255,190,0,0.02)');
        ctx.fillStyle = grad;
        ctx.fillRect(p.x - rad * 0.16, p.y, rad * 0.32, gnd.y - p.y);
      }
    }
    const pulse = isNext ? 1 + Math.sin(st.t * 5) * 0.045 : 1;
    const R = rad * pulse;
    const col = r.got ? COLORS.good : isNext ? COLORS.ring : 'rgba(110,220,255,0.85)';
    ctx.save();
    ctx.shadowColor = r.got ? COLORS.good : COLORS.ringGlow;
    ctx.shadowBlur = isNext ? 34 : 12;
    ctx.lineWidth = clamp(R * 0.13, 2.5, 17);
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 7); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = clamp(R * 0.045, 1, 6);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 7); ctx.stroke();
    // Chevrons pointing through the ring.
    if (R > 26 && !r.got) {
      ctx.strokeStyle = col;
      ctx.lineWidth = clamp(R * 0.07, 2, 9);
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(p.x + sgn * R * 0.62, p.y - R * 0.3);
        ctx.lineTo(p.x + sgn * R * 0.3, p.y);
        ctx.lineTo(p.x + sgn * R * 0.62, p.y + R * 0.3);
        ctx.stroke();
      }
    }
    ctx.restore();
    if (isNext && rad > 16) {
      outlined(ctx, `${i + 1}`, p.x, p.y - R - 20, clamp(R * 0.42, 18, 44), '#ffd21f');
    }
  }
  return next;
}

export function drawPlane(ctx, st) {
  const p = st.plane;
  const cx = W / 2;
  const cy = H * 0.66 - p.pitch * 130;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-p.roll * 0.92);
  const boost = st.boosting ? 1 : 0;
  // Contrail streaks from wingtips.
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sgn * 218, 26);
    ctx.quadraticCurveTo(sgn * 258, 92, sgn * 240, 190);
    ctx.stroke();
  }
  // Main wings (swept, red tips, roundels).
  for (const sgn of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, 0, sgn * 232, 0);
    grad.addColorStop(0, '#f4f7fa');
    grad.addColorStop(0.72, '#cfdce8');
    grad.addColorStop(1, '#e63946');
    poly(ctx, [
      { x: sgn * 26, y: -16 }, { x: sgn * 232, y: 34 },
      { x: sgn * 238, y: 58 }, { x: sgn * 30, y: 46 },
    ], grad);
    ctx.strokeStyle = 'rgba(20,50,80,0.45)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath(); ctx.arc(sgn * 158, 30, 17, 0, 7);
    ctx.fillStyle = '#1d6fd1'; ctx.fill();
    ctx.beginPath(); ctx.arc(sgn * 158, 30, 9, 0, 7);
    ctx.fillStyle = '#ffd21f'; ctx.fill();
    // Underwing engine pods.
    ctx.fillStyle = '#33475e';
    rr(ctx, sgn * 104 - 15, 38, 30, 34, 10); ctx.fill();
    ctx.fillStyle = '#101c2a';
    ctx.beginPath(); ctx.ellipse(sgn * 104, 72, 12, 6, 0, 0, 7); ctx.fill();
    if (boost || p.throttle > 0.72) {
      const fl = 34 + boost * 44 + Math.sin(st.t * 42 + sgn) * 7;
      const fg = ctx.createLinearGradient(0, 72, 0, 72 + fl);
      fg.addColorStop(0, 'rgba(160,225,255,0.95)');
      fg.addColorStop(0.5, 'rgba(255,170,40,0.8)');
      fg.addColorStop(1, 'rgba(255,90,0,0)');
      poly(ctx, [{ x: sgn * 104 - 10, y: 72 }, { x: sgn * 104 + 10, y: 72 },
        { x: sgn * 104, y: 72 + fl }], fg);
    }
    // Nav lights.
    const blink = Math.sin(st.t * 6) > 0 ? 1 : 0.25;
    ctx.beginPath(); ctx.arc(sgn * 234, 46, 6.5, 0, 7);
    ctx.fillStyle = sgn < 0 ? `rgba(255,60,50,${blink})` : `rgba(60,255,130,${blink})`;
    ctx.fill();
  }
  // Tailplane + vertical fin with stripe.
  for (const sgn of [-1, 1]) {
    poly(ctx, [{ x: sgn * 12, y: 66 }, { x: sgn * 104, y: 96 },
      { x: sgn * 104, y: 112 }, { x: sgn * 14, y: 92 }], '#dbe7f1');
  }
  poly(ctx, [{ x: -9, y: 52 }, { x: 0, y: -34 }, { x: 13, y: 52 }, { x: 6, y: 84 }, { x: -6, y: 84 }], '#e63946');
  poly(ctx, [{ x: -4, y: 30 }, { x: 1, y: -16 }, { x: 7, y: 30 }], '#ffd21f');
  // Fuselage.
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, '#b9cddd');
  body.addColorStop(0.38, '#ffffff');
  body.addColorStop(0.62, '#eef5fb');
  body.addColorStop(1, '#9fb8cc');
  ctx.beginPath();
  ctx.ellipse(0, 6, 47, 96, 0, 0, 7);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,50,80,0.5)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Cheatline + windows.
  ctx.fillStyle = '#1d6fd1';
  ctx.fillRect(-45, 18, 90, 9);
  ctx.fillStyle = '#0e2c4a';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath(); ctx.ellipse(-30 + i * 15, 8, 4.6, 6, 0, 0, 7); ctx.fill();
  }
  // Canopy.
  const canopy = ctx.createLinearGradient(0, -88, 0, -34);
  canopy.addColorStop(0, '#bdefff');
  canopy.addColorStop(0.55, '#2e7fc4');
  canopy.addColorStop(1, '#123f6e');
  ctx.beginPath();
  ctx.ellipse(0, -58, 27, 34, 0, 0, 7);
  ctx.fillStyle = canopy;
  ctx.fill();
  ctx.strokeStyle = '#0e2c4a';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-10, -72, 8, 15, -0.4, 0, 7); ctx.fill();
  // Nose + spinner.
  ctx.beginPath(); ctx.ellipse(0, -92, 15, 12, 0, 0, 7);
  ctx.fillStyle = '#e63946'; ctx.fill();
  ctx.restore();
}

function gauge(ctx, x, y, r, label, frac, value, color = '#7fd4ff') {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = '#0a1626'; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = '#5b7d99'; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r - 7, 0, 7);
  ctx.strokeStyle = 'rgba(127,212,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i >= 9 ? COLORS.bad : '#cfe9ff';
    ctx.lineWidth = i % 5 === 0 ? 3.5 : 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 13), y + Math.sin(a) * (r - 13));
    ctx.lineTo(x + Math.cos(a) * (r - 22), y + Math.sin(a) * (r - 22));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(a) * 10, y - Math.sin(a) * 10);
  ctx.lineTo(x + Math.cos(a) * (r - 18), y + Math.sin(a) * (r - 18));
  ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fillStyle = '#e8f4ff'; ctx.fill();
  text(ctx, label, x, y + r * 0.66, 12.5, '#9fd0f5');
  text(ctx, value, x, y - r * 0.44, 18, '#ffffff');
}

function drawCockpit(ctx, st) {
  const p = st.plane;
  // Windshield pillars + header.
  ctx.fillStyle = '#16283e';
  poly(ctx, [{ x: 0, y: 0 }, { x: 150, y: 0 }, { x: 300, y: H }, { x: 0, y: H }], '#16283e');
  poly(ctx, [{ x: W, y: 0 }, { x: W - 150, y: 0 }, { x: W - 300, y: H }, { x: W, y: H }], '#16283e');
  ctx.fillRect(0, 0, W, 46);
  ctx.fillStyle = '#223d5c';
  ctx.fillRect(0, 40, W, 8);
  // Rivets on pillars.
  ctx.fillStyle = '#7d99b5';
  for (let i = 0; i < 7; i++) {
    ctx.beginPath(); ctx.arc(58 + i * 26, 90 + i * 84, 4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(W - 58 - i * 26, 90 + i * 84, 4, 0, 7); ctx.fill();
  }
  // Gunsight / flight-path marker.
  const gx = W / 2, gy = H * 0.42 - p.pitch * 90;
  ctx.strokeStyle = 'rgba(80,255,170,0.95)';
  ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.arc(gx, gy, 26, 0, 7); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(gx - 52, gy); ctx.lineTo(gx - 30, gy);
  ctx.moveTo(gx + 30, gy); ctx.lineTo(gx + 52, gy);
  ctx.moveTo(gx, gy - 6); ctx.lineTo(gx, gy + 8);
  ctx.stroke();
  // Dashboard.
  const dashY = H - 218;
  const dg = ctx.createLinearGradient(0, dashY, 0, H);
  dg.addColorStop(0, '#2a425f');
  dg.addColorStop(0.12, '#1a2e47');
  dg.addColorStop(1, '#0c1a2c');
  ctx.fillStyle = dg;
  ctx.beginPath();
  ctx.moveTo(120, H);
  ctx.lineTo(230, dashY + 26);
  ctx.quadraticCurveTo(W / 2, dashY - 34, W - 230, dashY + 26);
  ctx.lineTo(W - 120, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#54748f';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Attitude indicator (centre).
  const ax = W / 2, ay = dashY + 98, ar = 66;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, 7); ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-p.roll);
  const pitchPx = p.pitch * 130;
  ctx.fillStyle = '#3d9be9';
  ctx.fillRect(-ar - 20, -ar - 20 + pitchPx, (ar + 20) * 2, ar + 20);
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(-ar - 20, pitchPx, (ar + 20) * 2, ar + 20);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-ar - 20, pitchPx - 2, (ar + 20) * 2, 4);
  for (const off of [-44, -22, 22, 44]) {
    ctx.fillRect(-26, pitchPx + off - 1.5, 52, 3);
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, 7);
  ctx.lineWidth = 5; ctx.strokeStyle = '#5b7d99'; ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd21f';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax - 46, ay); ctx.lineTo(ax - 14, ay); ctx.lineTo(ax - 14, ay + 10);
  ctx.moveTo(ax + 46, ay); ctx.lineTo(ax + 14, ay); ctx.lineTo(ax + 14, ay + 10);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(ax, ay, 5, 0, 7); ctx.fillStyle = '#ffd21f'; ctx.fill();
  text(ctx, 'ATTITUDE', ax, ay + ar + 18, 14, '#9fd0f5');
  // Gauges.
  gauge(ctx, ax - 196, ay, 66, 'AIRSPEED KT', p.speed / 340, fmt(p.speed), '#37e08b');
  gauge(ctx, ax + 196, ay, 66, 'ALTITUDE FT', p.y / 900, fmt(p.y * 3.28), '#7fd4ff');
  gauge(ctx, ax - 332, ay + 8, 50, 'THROTTLE', p.throttle, `${Math.round(p.throttle * 100)}%`, '#ffb400');
  gauge(ctx, ax + 332, ay + 8, 50, 'FUEL', st.timeLeft / 240, `${Math.ceil(st.timeLeft)}s`,
    st.timeLeft < 45 ? COLORS.bad : '#37e08b');
  // Warning lamps.
  const lamps = [
    ['STALL', p.speed < 105, COLORS.bad],
    ['TERRAIN', st.terrainWarn, COLORS.bad],
    ['BOOST', !!st.boosting, '#ffb400'],
    ['GEAR', st.ringsGot >= st.world.rings.length, COLORS.good],
  ];
  lamps.forEach(([label, on, col], i) => {
    const lx = ax - 150 + i * 100, ly = dashY + 8;
    rr(ctx, lx - 42, ly - 14, 84, 28, 7);
    ctx.fillStyle = on ? col : 'rgba(30,50,72,0.9)';
    ctx.fill();
    text(ctx, label, lx, ly + 1, 14, on ? '#10233a' : '#6f8dab');
  });
  // Yoke.
  ctx.save();
  ctx.translate(W / 2, H - 26);
  ctx.rotate(-p.roll * 0.8);
  ctx.strokeStyle = '#0a1420';
  ctx.lineWidth = 17;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-118, -34); ctx.quadraticCurveTo(-70, 14, 0, 8);
  ctx.quadraticCurveTo(70, 14, 118, -34);
  ctx.stroke();
  ctx.strokeStyle = '#33506e';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(-118, -34); ctx.quadraticCurveTo(-70, 14, 0, 8);
  ctx.quadraticCurveTo(70, 14, 118, -34);
  ctx.stroke();
  ctx.restore();
}

function hudBox(ctx, x, y, w, h) {
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = COLORS.hudBg;
  ctx.fill();
  ctx.strokeStyle = COLORS.hudEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawHud(ctx, st, nextIdx, proj) {
  const p = st.plane;
  const headingDeg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
  // Compass strip.
  hudBox(ctx, W / 2 - 230, 14, 460, 52);
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(headingDeg / 15) * 15 + d) % 360 + 360) % 360;
    const x = W / 2 + (deg - headingDeg + (Math.abs(deg - headingDeg) > 180 ? (deg > headingDeg ? -360 : 360) : 0)) * 3.4;
    if (x < W / 2 - 218 || x > W / 2 + 218) continue;
    ctx.strokeStyle = '#cfe9ff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, 52); ctx.lineTo(x, deg % 45 === 0 ? 38 : 45); ctx.stroke();
    if (names[deg]) text(ctx, names[deg], x, 28, 17, deg === 0 ? '#ffd21f' : '#ffffff');
  }
  poly(ctx, [{ x: W / 2 - 9, y: 58 }, { x: W / 2 + 9, y: 58 }, { x: W / 2, y: 70 }], '#ffd21f');
  text(ctx, `${fmt(headingDeg, 3)}°`, W / 2 + 268, 40, 24, '#ffffff', 'left');
  // Score + rings (top-left).
  hudBox(ctx, 16, 14, 252, 96);
  text(ctx, 'SCORE', 34, 36, 16, '#9fd0f5', 'left');
  text(ctx, fmt(st.score), 34, 68, 38, '#ffd21f', 'left');
  const total = st.world.rings.length;
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    ctx.arc(188 + (i % 4) * 20, 40 + Math.floor(i / 4) * 26, 8, 0, 7);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = st.world.rings[i].got ? COLORS.good : i === nextIdx ? '#ffd21f' : '#5b7d99';
    ctx.stroke();
  }
  text(ctx, `RINGS ${st.ringsGot}/${total}`, 180, 96, 15, '#cfe9ff', 'left');
  // Fuel / time (top-right).
  hudBox(ctx, W - 268, 14, 252, 96);
  text(ctx, 'FUEL', W - 250, 36, 16, '#9fd0f5', 'left');
  text(ctx, `${Math.floor(st.timeLeft / 60)}:${fmt(st.timeLeft % 60, 2)}`, W - 250, 68, 38,
    st.timeLeft < 45 ? COLORS.bad : '#ffffff', 'left');
  rr(ctx, W - 138, 50, 106, 18, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
  rr(ctx, W - 138, 50, 106 * clamp(st.timeLeft / 240, 0, 1), 18, 8);
  ctx.fillStyle = st.timeLeft < 45 ? COLORS.bad : COLORS.good; ctx.fill();
  text(ctx, st.view === 'cockpit' ? 'COCKPIT VIEW' : 'CHASE VIEW', W - 250, 96, 15, '#cfe9ff', 'left');
  // Big speed / altitude (bottom-left) in chase view.
  if (st.view !== 'cockpit') {
    hudBox(ctx, 16, H - 118, 300, 102);
    text(ctx, 'SPEED', 36, H - 94, 16, '#9fd0f5', 'left');
    text(ctx, `${fmt(p.speed)}`, 36, H - 56, 46, '#ffffff', 'left');
    text(ctx, 'KT', 150, H - 48, 18, '#9fd0f5', 'left');
    text(ctx, 'ALT', 196, H - 94, 16, '#9fd0f5', 'left');
    text(ctx, `${fmt(p.y * 3.28)}`, 196, H - 56, 34, '#ffffff', 'left');
    text(ctx, 'FT', 286, H - 48, 15, '#9fd0f5', 'left');
  }
  // Target guide (bottom-right + edge arrow).
  const target = nextIdx >= 0 ? st.world.rings[nextIdx]
    : { x: 0, y: 30, z: st.world.runway.z0 + 320 };
  const dx = target.x - p.x, dz = target.z - p.z, dy = target.y - p.y;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, dz);
  const rel = wrapAngle(bearing - p.heading);
  const tBoxY = st.view === 'cockpit' ? 126 : H - 118;
  hudBox(ctx, W - 316, tBoxY, 300, 102);
  text(ctx, nextIdx >= 0 ? `NEXT RING ${nextIdx + 1}` : 'LAND ON RUNWAY', W - 296, tBoxY + 24, 17, '#ffd21f', 'left');
  text(ctx, `${fmt(dist)} m`, W - 296, tBoxY + 60, 40, '#ffffff', 'left');
  text(ctx, dy > 18 ? `CLIMB ${fmt(dy)} m` : dy < -18 ? `DESCEND ${fmt(-dy)} m` : 'LEVEL ✓',
    W - 296, tBoxY + 90, 17, '#9fd0f5', 'left');
  // Direction arrow in a dial.
  const dialX = W - 76, dialY = tBoxY + 52;
  ctx.beginPath(); ctx.arc(dialX, dialY, 38, 0, 7);
  ctx.fillStyle = 'rgba(10,30,54,0.9)'; ctx.fill();
  ctx.strokeStyle = COLORS.hudEdge; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.save();
  ctx.translate(dialX, dialY);
  ctx.rotate(rel);
  poly(ctx, [{ x: 0, y: -30 }, { x: 13, y: 8 }, { x: 0, y: 0 }, { x: -13, y: 8 }], '#ffd21f');
  ctx.restore();
  text(ctx, 'N', dialX, dialY - 46, 13, '#9fd0f5');
  // On-screen target marker / off-screen edge arrow.
  const tp = proj(target.x, target.y, target.z);
  if (tp && tp.x > 40 && tp.x < W - 40 && tp.y > 90 && tp.y < H - 60) {
    ctx.strokeStyle = 'rgba(255,210,31,0.9)';
    ctx.lineWidth = 3;
    const s = 17 + Math.sin(st.t * 6) * 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(tp.x + sx * s, tp.y + sy * s - sy * 11);
      ctx.lineTo(tp.x + sx * s, tp.y + sy * s);
      ctx.lineTo(tp.x + sx * s - sx * 11, tp.y + sy * s);
      ctx.stroke();
    }
  } else if (st.screen === 'play') {
    const ang = Math.atan2(-Math.cos(rel), Math.sin(rel));
    const ex = clamp(W / 2 + Math.sin(rel) * 520, 70, W - 70);
    const ey = clamp(H / 2 - Math.cos(rel) * 260, 120, H - 170);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(ang + Math.PI / 2);
    poly(ctx, [{ x: 0, y: -30 }, { x: 20, y: 18 }, { x: 0, y: 6 }, { x: -20, y: 18 }], '#ffd21f');
    ctx.restore();
    outlined(ctx, `${fmt(dist)}m`, ex, ey + 46, 22, '#ffd21f');
  }
  // Centre message + warnings.
  if (st.message && st.t < st.messageUntil) {
    outlined(ctx, st.message, W / 2, 128, 42, st.messageColor || '#ffd21f');
  }
  if (st.screen === 'play' && p.speed < 105 && Math.sin(st.t * 9) > -0.2) {
    outlined(ctx, '⚠ STALL — NOSE DOWN / ADD POWER', W / 2, 176, 30, COLORS.bad);
  } else if (st.screen === 'play' && st.terrainWarn && Math.sin(st.t * 9) > -0.2) {
    outlined(ctx, '⚠ TERRAIN — PULL UP', W / 2, 176, 32, COLORS.bad);
  }
  // Minimap (bottom centre-left, above speed box in chase).
  drawMinimap(ctx, st, nextIdx);
}

function drawMinimap(ctx, st, nextIdx) {
  const mx = 16, my = 126, mw = 150, mh = 196;
  hudBox(ctx, mx, my, mw, mh);
  const toMap = (x, z) => [mx + mw / 2 + (x / 2400) * (mw / 2 - 8),
    my + mh - 12 - ((z + 900) / 8100) * (mh - 24)];
  // River + runway + city.
  ctx.strokeStyle = COLORS.river;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let z = -800; z <= 7000; z += 300) {
    const [x, y] = toMap(riverX(z), z);
    z === -800 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  const [cx0, cy0] = toMap(-760, 2800);
  const [cx1, cy1] = toMap(-60, 1250);
  ctx.fillStyle = 'rgba(255,190,90,0.75)';
  ctx.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
  const [r0x, r0y] = toMap(0, st.world.runway.z1);
  const [r1x, r1y] = toMap(0, st.world.runway.z0);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(r0x, r0y); ctx.lineTo(r1x, r1y); ctx.stroke();
  st.world.rings.forEach((r, i) => {
    const [x, y] = toMap(r.x, r.z);
    ctx.beginPath(); ctx.arc(x, y, i === nextIdx ? 6 : 4, 0, 7);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = r.got ? COLORS.good : i === nextIdx ? '#ffd21f' : '#7fd4ff';
    ctx.stroke();
  });
  const [px, py] = toMap(st.plane.x, st.plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(st.plane.heading);
  poly(ctx, [{ x: 0, y: -10 }, { x: 7, y: 8 }, { x: 0, y: 4 }, { x: -7, y: 8 }], '#ffffff');
  ctx.restore();
  text(ctx, 'MAP', mx + mw / 2, my + 14, 13, '#9fd0f5');
}

function panel(ctx, x, y, w, h) {
  rr(ctx, x, y, w, h, 22);
  ctx.fillStyle = 'rgba(5,28,54,0.86)';
  ctx.fill();
  ctx.strokeStyle = '#ffd21f';
  ctx.lineWidth = 3.5;
  ctx.stroke();
}

function drawTitle(ctx, st) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(4,24,52,0.42)');
  grad.addColorStop(0.55, 'rgba(4,24,52,0.05)');
  grad.addColorStop(1, 'rgba(4,24,52,0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  outlined(ctx, 'AURORA RUNWAY', W / 2, 118, 96, '#ffffff');
  outlined(ctx, 'Thread 8 golden rings up the valley — then stick the landing!', W / 2, 184, 30, '#ffe98a');
  panel(ctx, W / 2 - 430, 224, 860, 262);
  const rows = [
    ['← →  or  A / D', 'bank & turn        (mouse steers too)'],
    ['↑ ↓', 'climb / descend'],
    ['W / S', 'throttle up / down'],
    ['SHIFT', 'boost            C = cockpit view'],
    ['P', 'pause            ENTER = start / restart'],
  ];
  rows.forEach(([key, what], i) => {
    const y = 268 + i * 44;
    rr(ctx, W / 2 - 392, y - 18, 238, 37, 9);
    ctx.fillStyle = '#ffd21f';
    ctx.fill();
    text(ctx, key, W / 2 - 273, y + 1, 21, '#10233a');
    text(ctx, what, W / 2 - 128, y + 1, 24, '#eaf6ff', 'left', 700);
  });
  // Start button.
  const b = START_BTN;
  const pulse = 1 + Math.sin(st.t * 4) * 0.012;
  ctx.save();
  ctx.translate(W / 2, b.y + b.h / 2);
  ctx.scale(pulse, pulse);
  rr(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 16);
  const bg = ctx.createLinearGradient(0, -b.h / 2, 0, b.h / 2);
  bg.addColorStop(0, '#ffb400');
  bg.addColorStop(1, '#ff7a00');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, '▶  TAKE OFF', 0, 2, 34, '#231300');
  ctx.restore();
  outlined(ctx, 'Centre hits, speed and a gentle touchdown earn bonus points.', W / 2, 622, 23, '#cfe9ff');
}

function drawEnd(ctx, st) {
  ctx.fillStyle = st.screen === 'win' ? 'rgba(4,40,30,0.38)' : 'rgba(52,8,8,0.45)';
  ctx.fillRect(0, 0, W, H);
  const win = st.screen === 'win';
  outlined(ctx, win ? '🏆 PERFECT LANDING!' : '💥 CRASHED', W / 2, 118, 78,
    win ? '#37e08b' : '#ff5147');
  outlined(ctx, win ? 'All rings threaded and the Aurora is home safe.'
    : (st.reason || 'The valley wins this time.'), W / 2, 182, 29, '#ffffff');
  panel(ctx, W / 2 - 330, 222, 660, 292);
  const rows = st.breakdown || [];
  rows.forEach(([label, pts], i) => {
    const y = 268 + i * 44;
    text(ctx, label, W / 2 - 286, y, 25, '#cfe9ff', 'left', 700);
    text(ctx, `${pts}`, W / 2 + 286, y, 27, '#ffd21f', 'right');
  });
  ctx.strokeStyle = 'rgba(127,212,255,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 286, 268 + rows.length * 44 - 24);
  ctx.lineTo(W / 2 + 286, 268 + rows.length * 44 - 24);
  ctx.stroke();
  text(ctx, 'TOTAL SCORE', W / 2 - 286, 268 + rows.length * 44 + 8, 28, '#ffffff', 'left');
  text(ctx, fmt(st.score), W / 2 + 286, 268 + rows.length * 44 + 8, 36, '#ffd21f', 'right');
  const b = START_BTN;
  rr(ctx, b.x, 548, b.w, b.h, 16);
  ctx.fillStyle = '#ffb400';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, win ? '↻  FLY AGAIN' : '↻  TRY AGAIN', W / 2, 582, 32, '#231300');
  outlined(ctx, 'Press ENTER or click to restart', W / 2, 648, 22, '#cfe9ff');
}

function drawParticles(ctx, st) {
  for (const pt of st.particles) {
    const a = clamp(pt.life / pt.max, 0, 1);
    ctx.globalAlpha = a * (pt.alpha ?? 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size * (pt.grow ? 1 + (1 - a) * 2.2 : 1), 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function draw(ctx, st) {
  ctx.save();
  if (st.shake > 0) {
    ctx.translate((Math.random() - 0.5) * st.shake, (Math.random() - 0.5) * st.shake);
  }
  const proj = projector(st);
  const horizon = drawSky(ctx, st);
  drawGround(ctx, st, proj, horizon);
  drawObjects(ctx, st, proj);
  const nextIdx = drawRings(ctx, st, proj);
  drawClouds(ctx, st, proj);
  drawParticles(ctx, st);
  if (st.view === 'cockpit' && st.screen !== 'title') drawCockpit(ctx, st);
  else drawPlane(ctx, st);
  if (st.screen === 'play' || st.screen === 'pause') drawHud(ctx, st, nextIdx, proj);
  if (st.screen === 'title') drawTitle(ctx, st);
  if (st.screen === 'win' || st.screen === 'crash') drawEnd(ctx, st);
  if (st.screen === 'pause') {
    ctx.fillStyle = 'rgba(4,24,52,0.55)';
    ctx.fillRect(0, 0, W, H);
    outlined(ctx, '⏸ PAUSED', W / 2, H / 2 - 40, 72, '#ffffff');
    outlined(ctx, 'Press P or ENTER to keep flying', W / 2, H / 2 + 34, 28, '#ffe98a');
  }
  // Vignette for depth.
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.52, W / 2, H / 2, H * 0.98);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(2,16,34,0.34)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
