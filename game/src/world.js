// Deterministic valley: snow mountains, a winding river, a lit city,
// patchwork fields, pine forest, clouds, target rings and the home runway.
import { WORLD, RING_COUNT, rng } from './config.js';

export function riverX(z) { return 430 + Math.sin(z / 620) * 230 + Math.sin(z / 210) * 45; }

export function buildWorld(seed = 7) {
  const rand = rng(seed * 7919 + 13);
  const mountains = [];
  for (let z = -700; z < 7400; z += 330) {
    for (const side of [-1, 1]) {
      const depth = rand();
      mountains.push({
        x: side * (980 + depth * 850 + rand() * 220),
        z: z + rand() * 240,
        h: 330 + rand() * 420,
        r: 420 + rand() * 380,
        tone: rand(),
      });
      if (rand() > 0.45) mountains.push({
        x: side * (1650 + rand() * 700), z: z + 160 + rand() * 200,
        h: 520 + rand() * 480, r: 620 + rand() * 420, tone: rand(),
      });
    }
  }
  const buildings = [];
  for (let i = 0; i < 150; i++) {
    const gx = -760 + (i % 15) * 46 + rand() * 18;
    const gz = 1250 + Math.floor(i / 15) * 150 + rand() * 70;
    buildings.push({
      x: gx, z: gz, w: 26 + rand() * 22, d: 26 + rand() * 22,
      h: 45 + rand() * 150, tone: rand(), lit: 0.35 + rand() * 0.6,
    });
  }
  const trees = [];
  for (let i = 0; i < 420; i++) {
    const x = -1500 + rand() * 3000;
    const z = -500 + rand() * 7200;
    if (Math.abs(x) < 120 && z > 4800) continue;              // keep runway clear
    if (x > -820 && x < -60 && z > 1150 && z < 2900) continue; // city block
    if (Math.abs(x - riverX(z)) < 70) continue;                // river banks
    trees.push({ x, z, s: 16 + rand() * 22, tone: rand() });
  }
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: -1900 + rand() * 3800, y: 540 + rand() * 320,
      z: -400 + rand() * 7400, s: 55 + rand() * 105, tone: rand(),
    });
  }
  const fields = [];
  const palette = ['#69b83e', '#8fd14f', '#d9b84a', '#4da653', '#a8d94e', '#c98f3d', '#5fbf6a'];
  for (let gz = -800; gz < 7200; gz += 400) {
    for (let gx = -1600; gx < 1600; gx += 400) {
      fields.push({ x: gx, z: gz, s: 400, c: palette[Math.floor(rand() * palette.length)] });
    }
  }
  // Ring course: a slalom up the valley, alternating offsets and heights.
  const rings = [];
  const offsets = [0, -260, 240, -140, 320, -330, 120, 0];
  const heights = [250, 300, 215, 360, 240, 330, 270, 210];
  for (let i = 0; i < RING_COUNT; i++) {
    rings.push({ x: offsets[i], y: heights[i], z: 750 + i * 540, got: false, accuracy: 0 });
  }
  return { mountains, buildings, trees, clouds, fields, rings, runway: WORLD.runway };
}

// Highest terrain at a point (mountain cones only; valley floor is 0).
export function terrainHeight(world, x, z) {
  let h = 0;
  for (const m of world.mountains) {
    const dx = x - m.x, dz = z - m.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < m.r * m.r) {
      const t = 1 - Math.sqrt(d2) / m.r;
      if (m.h * t > h) h = m.h * t;
    }
  }
  return h;
}
