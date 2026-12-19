// Aurora Runway — game state, flight model, input, synthesized audio, shot modes.
// Fly 8 golden rings up a mountain valley, then land gently on the home runway.
import { W, H, COURSE_TIME, RING_RADIUS, clamp, wrapAngle, rng } from './config.js';
import { buildWorld, terrainHeight } from './world.js';
import { draw, START_BTN } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const shot = params.get('shot');

const st = {
  screen: 'title', // title | play | pause | win | crash
  view: 'chase',   // chase | cockpit
  world: buildWorld(seed),
  plane: null,
  score: 0, ringsGot: 0, timeLeft: COURSE_TIME,
  t: 0, message: '', messageUntil: 0, messageColor: '#ffd21f',
  particles: [], shake: 0, boosting: false, terrainWarn: false,
  breakdown: [], reason: '', ringPoints: 0, startTime: 0,
};
const keys = new Set();
const mouse = { x: W / 2, y: H / 2, active: false };
let audio = null;

function resetPlane() {
  st.plane = {
    x: 0, y: 250, z: -260, heading: 0, pitch: 0.02, roll: 0,
    speed: 168, throttle: 0.62, vy: 0,
  };
}
function newGame() {
  st.world = buildWorld(seed);
  resetPlane();
  st.score = 0; st.ringsGot = 0; st.ringPoints = 0;
  st.timeLeft = COURSE_TIME;
  st.particles = []; st.shake = 0; st.breakdown = []; st.reason = '';
  st.screen = 'play';
  say('FLY THROUGH RING 1!', '#ffd21f', 2.6);
}
function say(msg, color = '#ffd21f', secs = 2) {
  st.message = msg; st.messageColor = color; st.messageUntil = st.t + secs;
}

// ---- synthesized audio (starts on first user gesture) ----
function ensureAudio() {
  if (audio || shot) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    const engineOsc = ac.createOscillator();
    engineOsc.type = 'sawtooth';
    const engineFilter = ac.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
    const engineGain = ac.createGain(); engineGain.gain.value = 0.0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ac.destination);
    engineOsc.start();
    const windSrc = ac.createBufferSource();
    const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    windSrc.buffer = buf; windSrc.loop = true;
    const windFilter = ac.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 700;
    const windGain = ac.createGain(); windGain.gain.value = 0.0;
    windSrc.connect(windFilter).connect(windGain).connect(ac.destination);
    windSrc.start();
    audio = { ac, engineOsc, engineGain, windGain };
  } catch { audio = null; }
}
function beep(freq, dur = 0.18, type = 'sine', gain = 0.16, slideTo = null) {
  if (!audio) return;
  const { ac } = audio;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ac.currentTime);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
  g.gain.setValueAtTime(gain, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(); osc.stop(ac.currentTime + dur);
}
function noiseBurst(dur = 0.7, gain = 0.3) {
  if (!audio) return;
  const { ac } = audio;
  const src = ac.createBufferSource();
  const buf = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
  const g = ac.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(ac.destination);
  src.start();
}
function updateAudio() {
  if (!audio) return;
  const flying = st.screen === 'play';
  const p = st.plane;
  audio.engineOsc.frequency.value = 52 + p.throttle * 95 + (st.boosting ? 38 : 0);
  audio.engineGain.gain.value = flying ? 0.028 + p.throttle * 0.035 : 0.0;
  audio.windGain.gain.value = flying ? clamp((p.speed - 110) / 2600, 0, 0.075) : 0.0;
}

// ---- particles (screen space) ----
function burst(x, y, colors, n = 42, speed = 260) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.25 + Math.random() * 0.9);
    st.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: 0.9 + Math.random() * 0.7, max: 1.6,
      color: colors[i % colors.length], size: 3 + Math.random() * 5, alpha: 0.95,
    });
  }
}
function smoke(x, y, n = 30) {
  for (let i = 0; i < n; i++) {
    st.particles.push({
      x: x + (Math.random() - 0.5) * 130, y: y + (Math.random() - 0.5) * 60,
      vx: (Math.random() - 0.5) * 70, vy: -45 - Math.random() * 80,
      life: 1.6 + Math.random() * 1.6, max: 3.2,
      color: i % 3 ? '#3a3f46' : '#ff7a2a', size: 12 + Math.random() * 18,
      alpha: 0.55, grow: true,
    });
  }
}
function stepParticles(dt) {
  for (const pt of st.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vy += (pt.grow ? -14 : 190) * dt;
    pt.life -= dt;
  }
  st.particles = st.particles.filter((pt) => pt.life > 0);
}

// ---- flight model ----
function step(dt) {
  const p = st.plane;
  st.t += dt;
  stepParticles(dt);
  st.shake = Math.max(0, st.shake - dt * 26);
  if (st.screen !== 'play') { updateAudio(); return; }

  st.timeLeft -= dt;
  if (st.timeLeft <= 0) {
    st.timeLeft = 0;
    return crash('Out of fuel — the engine sputtered and died.');
  }

  // Controls: keyboard, with mouse steering blended in when moved.
  let rollIn = 0, pitchIn = 0;
  if (keys.has('arrowleft') || keys.has('a')) rollIn -= 1;
  if (keys.has('arrowright') || keys.has('d')) rollIn += 1;
  if (keys.has('arrowup')) pitchIn += 1;
  if (keys.has('arrowdown')) pitchIn -= 1;
  if (mouse.active && !keys.size) {
    rollIn = clamp((mouse.x - W / 2) / 330, -1, 1);
    pitchIn = clamp((H / 2 - mouse.y) / 260, -1, 1);
  }
  if (keys.has('w')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (keys.has('s')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
  st.boosting = (keys.has('shift')) && p.throttle > 0.25;
  if (st.boosting) st.timeLeft -= dt * 1.6; // boost drinks fuel

  const targetRoll = rollIn * 1.05;
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.4);
  p.heading = wrapAngle(p.heading + Math.sin(p.roll) * dt * 0.62 * clamp(p.speed / 170, 0.55, 1.35));
  const stall = p.speed < 105;
  p.pitch = clamp(p.pitch + pitchIn * dt * 0.85 - (stall ? dt * 0.55 : 0), -0.52, 0.46);
  if (!pitchIn) p.pitch += (0.015 - p.pitch) * Math.min(1, dt * 0.7);

  const targetSpeed = 78 + p.throttle * 205 + (st.boosting ? 62 : 0) - Math.sin(p.pitch) * 130;
  p.speed += (targetSpeed - p.speed) * Math.min(1, dt * (targetSpeed > p.speed ? 0.34 : 0.55));
  p.speed = clamp(p.speed, 55, 345);

  const v = p.speed * 0.514; // knots -> m/s-ish world units
  p.x += Math.sin(p.heading) * Math.cos(p.pitch) * v * dt;
  p.z += Math.cos(p.heading) * Math.cos(p.pitch) * v * dt;
  p.vy = Math.sin(p.pitch) * v - (stall ? 26 : 0) + (p.speed > 150 ? 2.5 : 0);
  p.y += p.vy * dt;
  p.x = clamp(p.x, -2350, 2350);
  p.z = clamp(p.z, -850, 7150);
  p.y = Math.min(p.y, 1150);

  // Contrail puffs in chase view.
  if (st.view === 'chase' && Math.random() < 0.75) {
    for (const sgn of [-1, 1]) {
      st.particles.push({
        x: W / 2 + sgn * 225 * Math.cos(p.roll), y: H * 0.66 + 40 + sgn * 225 * Math.sin(-p.roll),
        vx: (Math.random() - 0.5) * 16, vy: 66,
        life: 0.75, max: 0.75, color: '#ffffff', size: 5.5, alpha: 0.4, grow: true,
      });
    }
  }

  // Ring capture.
  const next = st.world.rings.find((r) => !r.got);
  if (next) {
    const d = Math.hypot(p.x - next.x, p.y - next.y, p.z - next.z);
    if (d < RING_RADIUS) {
      next.got = true;
      next.accuracy = clamp(1 - d / RING_RADIUS, 0, 1);
      st.ringsGot += 1;
      const pts = 400 + Math.round(next.accuracy * 600);
      st.ringPoints += pts;
      st.score += pts;
      burst(W / 2, H * 0.44, ['#ffd21f', '#ff8a00', '#37e08b', '#ffffff'], 54, 320);
      beep(880, 0.16, 'sine', 0.18);
      setTimeout(() => beep(1318, 0.24, 'sine', 0.16), 90);
      const label = next.accuracy > 0.78 ? '🎯 DEAD CENTRE!' : next.accuracy > 0.45 ? '✨ CLEAN THROUGH!' : '✓ RING ' + st.ringsGot + '!';
      say(`${label}  +${pts}`, '#37e08b', 2.1);
      if (st.ringsGot >= st.world.rings.length) {
        setTimeout(() => { if (st.screen === 'play') say('ALL RINGS! LAND ON THE RUNWAY 🛬', '#ffd21f', 3.4); }, 1500);
      }
    }
  }

  // Terrain + landing.
  const ground = terrainHeight(st.world, p.x, p.z);
  st.terrainWarn = p.y - ground < 95 && p.vy < 4;
  const r = st.world.runway;
  const onRunway = Math.abs(p.x - r.x) < r.halfWidth + 6 && p.z > r.z0 - 10 && p.z < r.z1 + 10;
  if (p.y <= Math.max(ground, 0) + 4) {
    if (st.ringsGot >= st.world.rings.length && onRunway && ground < 20) {
      const align = Math.abs(wrapAngle(p.heading)) < 0.42 || Math.abs(Math.abs(wrapAngle(p.heading)) - Math.PI) < 0.42;
      if (align && p.vy > -17 && p.speed < 205) return win();
      return crash(!align ? 'Touched down sideways — the gear folded.'
        : p.vy <= -17 ? 'Slammed into the runway far too hard.'
        : 'Too fast on touchdown — you ran out of runway.');
    }
    if (onRunway && ground < 20 && p.vy > -17 && p.speed < 205
      && Math.abs(wrapAngle(p.heading)) < 0.42) {
      return crash(`Landed safely, but ${st.world.rings.length - st.ringsGot} ring(s) still glow unthreaded.`);
    }
    return crash(ground > 60 ? 'Clipped a snowy mountainside.'
      : onRunway ? 'Rough arrival on the runway.'
      : 'Came down in the fields short of the runway.');
  }
  updateAudio();
}

function finishBreakdown(landingPts, timePts) {
  st.breakdown = [
    [`Golden rings × ${st.ringsGot}`, st.ringPoints],
    ['Landing bonus', landingPts],
    ['Fuel remaining bonus', timePts],
  ];
}
function win() {
  const p = st.plane;
  const landingPts = Math.round(600 + clamp(1 - Math.abs(p.vy) / 17, 0, 1) * 900
    + clamp(1 - Math.abs(p.x) / 48, 0, 1) * 500);
  const timePts = Math.round(st.timeLeft) * 12;
  st.score += landingPts + timePts;
  finishBreakdown(landingPts, timePts);
  st.screen = 'win';
  st.shake = 3;
  burst(W / 2, H * 0.4, ['#ffd21f', '#37e08b', '#7fd4ff', '#ff6b9d', '#ffffff'], 110, 420);
  beep(659, 0.2, 'triangle', 0.18);
  setTimeout(() => beep(880, 0.2, 'triangle', 0.18), 160);
  setTimeout(() => beep(1174, 0.42, 'triangle', 0.2), 330);
  updateAudio();
}
function crash(reason) {
  st.reason = reason;
  finishBreakdown(0, 0);
  st.screen = 'crash';
  st.shake = 22;
  smoke(W / 2, H * 0.62, 42);
  burst(W / 2, H * 0.6, ['#ff7a2a', '#ffd21f', '#3a3f46'], 46, 300);
  noiseBurst(0.85, 0.34);
  beep(160, 0.7, 'sawtooth', 0.14, 42);
  updateAudio();
}

// ---- input ----
function pressStart() {
  ensureAudio();
  if (audio && audio.ac.state === 'suspended') audio.ac.resume();
  if (st.screen === 'title' || st.screen === 'win' || st.screen === 'crash') newGame();
  else if (st.screen === 'pause') st.screen = 'play';
}
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  ensureAudio();
  if (k === 'enter' || k === ' ') { pressStart(); return; }
  if (k === 'c' || k === 'v') {
    st.view = st.view === 'chase' ? 'cockpit' : 'chase';
    say(st.view === 'cockpit' ? '🛩 COCKPIT VIEW' : '🛩 CHASE VIEW', '#7fd4ff', 1.4);
    return;
  }
  if (k === 'p' || k === 'escape') {
    if (st.screen === 'play') st.screen = 'pause';
    else if (st.screen === 'pause') st.screen = 'play';
    return;
  }
  keys.add(k);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - rect.left) / rect.width * W;
  mouse.y = (e.clientY - rect.top) / rect.height * H;
  mouse.active = true;
});
canvas.addEventListener('click', (e) => {
  ensureAudio();
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width * W;
  const y = (e.clientY - rect.top) / rect.height * H;
  const inBtn = x >= START_BTN.x && x <= START_BTN.x + START_BTN.w
    && y >= START_BTN.y - 40 && y <= START_BTN.y + START_BTN.h + 60;
  if (st.screen !== 'play' && (inBtn || st.screen === 'title')) pressStart();
});

// ---- deterministic screenshot compositions (real renders, fixed state) ----
function setupShot(name) {
  const rand = rng(seed * 31 + 5);
  st.t = 12.4;
  st.particles = [];
  if (name === 'title') {
    st.screen = 'title'; st.view = 'chase';
    st.plane = { x: -60, y: 262, z: 240, heading: 0.06, pitch: 0.03, roll: -0.16, speed: 176, throttle: 0.66, vy: 4 };
  } else if (name === 'chase') {
    st.screen = 'play'; st.view = 'chase';
    st.world.rings[0].got = true; st.world.rings[1].got = true;
    st.ringsGot = 2; st.ringPoints = 1740; st.score = 1740; st.timeLeft = 196;
    const ring = st.world.rings[2];
    st.plane = { x: ring.x - 30, y: ring.y + 16, z: ring.z - 430, heading: 0.05, pitch: 0.02, roll: -0.3, speed: 214, throttle: 0.78, vy: 3 };
    say('✨ CLEAN THROUGH!  +870', '#37e08b', 99);
    for (let i = 0; i < 46; i++) {
      st.particles.push({
        x: W / 2 + (rand() - 0.5) * 560, y: H * 0.42 + (rand() - 0.5) * 300,
        vx: 0, vy: 0, life: 1, max: 1.6,
        color: ['#ffd21f', '#ff8a00', '#37e08b', '#ffffff'][i % 4],
        size: 3 + rand() * 5, alpha: 0.95,
      });
    }
  } else if (name === 'cockpit') {
    st.screen = 'play'; st.view = 'cockpit';
    st.world.rings[0].got = true; st.world.rings[1].got = true; st.world.rings[2].got = true;
    st.ringsGot = 3; st.ringPoints = 2610; st.score = 2610; st.timeLeft = 168;
    const ring = st.world.rings[3];
    st.plane = { x: ring.x + 18, y: ring.y + 6, z: ring.z - 640, heading: -0.04, pitch: 0.05, roll: 0.14, speed: 196, throttle: 0.72, vy: 6 };
    say('RING 4 AHEAD — LINE IT UP!', '#ffd21f', 99);
  } else if (name === 'win') {
    st.screen = 'win'; st.view = 'chase';
    for (const r of st.world.rings) r.got = true;
    st.ringsGot = 8; st.ringPoints = 6840; st.timeLeft = 74;
    st.score = 6840 + 1740 + 888;
    finishBreakdown(1740, 888);
    st.plane = { x: 6, y: 26, z: 4920, heading: 0.01, pitch: 0.01, roll: 0.05, speed: 132, throttle: 0.3, vy: -3 };
    for (let i = 0; i < 90; i++) {
      st.particles.push({
        x: W / 2 + (rand() - 0.5) * 900, y: 90 + rand() * 420,
        vx: 0, vy: 0, life: 1.2, max: 1.6,
        color: ['#ffd21f', '#37e08b', '#7fd4ff', '#ff6b9d', '#ffffff'][i % 5],
        size: 3 + rand() * 5.5, alpha: 0.95,
      });
    }
  }
}

resetPlane();
if (shot) {
  // Frame the canvas edge-to-edge for clean 1280x720 captures.
  document.body.style.background = '#000';
  const stage = document.getElementById('stage');
  stage.style.width = '1280px';
  stage.style.padding = '0';
  document.getElementById('fallback').style.display = 'none';
  canvas.style.border = 'none';
  canvas.style.borderRadius = '0';
  canvas.style.boxShadow = 'none';
  setupShot(shot);
  draw(ctx, st);
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (st.screen === 'title') {
      // Gentle attract-mode drift behind the title.
      st.t += dt;
      st.plane.heading = Math.sin(st.t * 0.16) * 0.14;
      st.plane.roll = Math.sin(st.t * 0.16 + 0.6) * 0.2;
      st.plane.z += dt * 55;
      if (st.plane.z > 2600) { st.plane.z = -260; st.plane.x = 0; }
      st.plane.x += Math.sin(st.plane.heading) * dt * 55;
      stepParticles(dt);
    } else {
      step(dt);
    }
    draw(ctx, st);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
