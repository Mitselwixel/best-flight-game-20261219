// Aurora Runway — shared constants. Original code, no external assets.
export const W = 1280;
export const H = 720;
export const WORLD = {
  minX: -2400, maxX: 2400, minZ: -900, maxZ: 7200,
  runway: { x: 0, z0: 5050, z1: 5850, halfWidth: 42 },
};
export const RING_COUNT = 8;
export const RING_RADIUS = 58;
export const COURSE_TIME = 240; // seconds of fuel
export const COLORS = {
  skyTop: '#1d6fd1', skyMid: '#5db7f5', skyLow: '#cdeffd',
  sun: '#fff3a6', groundFar: '#7ec850', groundNear: '#2e8b3a',
  river: '#1e9be0', ring: '#ffd21f', ringGlow: '#ff8a00',
  hudBg: 'rgba(4,26,48,0.72)', hudEdge: '#7fd4ff', ink: '#ffffff',
  accent: '#ffb400', good: '#37e08b', bad: '#ff5147',
};
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
// Deterministic PRNG so shot modes and terrain are stable.
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
export function fmt(n, pad = 0) {
  const s = String(Math.round(n));
  return pad ? s.padStart(pad, '0') : s;
}
