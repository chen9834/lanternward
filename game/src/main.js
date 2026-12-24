// LANTERNWARD main: WebGL2 renderer, wind-board movement, auto-ignition of
// stone lamps and beacon towers, storyboard cameras for the four screenshots.
import { START, TOWERS, LAMPS, terrainHeight } from './layout.js';
import { MeshBuilder, buildWorld, buildPlayer, C, hex } from './geometry.js';
import { VERT_SRC, FRAG_SRC, SKY_VERT, SKY_FRAG } from './shaders.js';
import { drawHud } from './hud.js';
import { startAudio, setWind, lampBell, towerGong } from './audio.js';
import { mulberry32, WORLD_SEED } from './seed.js';

const canvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
const hudCtx = hudCanvas.getContext('2d');

function compile(type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader));
  }
  return shader;
}
function program(vert, frag) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vert));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(p);
  return p;
}
const worldProg = program(VERT_SRC, FRAG_SRC);
const skyProg = program(SKY_VERT, SKY_FRAG);
const u = {};
for (const name of ['uMVP', 'uModel', 'uCam', 'uBeacons', 'uTime', 'uAlpha']) {
  u[name] = gl.getUniformLocation(worldProg, name);
}
const uWarmth = gl.getUniformLocation(skyProg, 'uWarmth');

// --- small matrix helpers (column-major) ---
function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0,
    0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
}
function lookAt(eye, target, up) {
  const z = norm(sub(eye, target));
  const x = norm(cross(up, z));
  const y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
}
function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    }
  }
  return out;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function norm(a) { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// --- game state ---
const state = {
  towers: [false, false, false],
  lamps: new Array(10).fill(false),
  villages: [false, false, false],
  time: 0,
};
const player = {
  x: START.x, z: START.z, heading: START.heading,
  vx: 0, vz: 0, speed: 0, sailUp: false,
};
let camYaw = START.heading;
let camPitch = 0.32;
let banner = '';
let bannerUntil = 0;
let igniteFx = null; // {x,z,y,t0,big}
let worldMesh = null;
let worldDirty = true;
let startedAt = performance.now();

function litCount() {
  return {
    towers: state.towers.filter(Boolean).length,
    lamps: state.lamps.filter(Boolean).length,
  };
}
function nearestTower() {
  let best = null;
  TOWERS.forEach((t, i) => {
    if (state.towers[i]) return;
    const d = Math.hypot(player.x - t.x, player.z - t.z);
    if (!best || d < best.d) best = { tower: t, d };
  });
  return best;
}
function taskText() {
  const counts = litCount();
  const next = nearestTower();
  if (!next) {
    return { title: '山谷重明', sub: `烽火塔 3/3 · 石灯 ${counts.lamps}/10` };
  }
  return {
    title: `点燃${next.tower.name}`,
    sub: `${counts.towers}/3 · ${Math.round(next.d)}m · 石灯 ${counts.lamps}/10`,
  };
}

function igniteCheck() {
  LAMPS.forEach((lamp, i) => {
    if (state.lamps[i]) return;
    if (Math.hypot(player.x - lamp.x, player.z - lamp.z) < 6.5) {
      state.lamps[i] = true;
      worldDirty = true;
      igniteFx = { x: lamp.x, z: lamp.z, y: terrainHeight(lamp.x, lamp.z) + 3.4, t0: state.time, big: false };
      lampBell(i);
      showBanner(`石灯长明 · ${litCount().lamps}/10`, 1.6);
    }
  });
  TOWERS.forEach((tower, i) => {
    if (state.towers[i]) return;
    if (Math.hypot(player.x - tower.x, player.z - tower.z) < 11) {
      state.towers[i] = true;
      state.villages[i] = true;
      worldDirty = true;
      igniteFx = {
        x: tower.x, z: tower.z,
        y: tower.baseY + tower.height * 0.95, t0: state.time, big: true,
      };
      towerGong();
      const n = litCount().towers;
      showBanner(n === 3 ? '山谷重明 · 3/3' : `烽火已燃 · ${n}/3`, 3.2);
    }
  });
}
function showBanner(text, seconds) {
  banner = text;
  bannerUntil = state.time + seconds;
}

// --- storyboard presets: fixed state, camera and HUD for each screenshot ---
const SHOTS = {
  cover: {
    towers: [true, true, false],
    lamps: [true, true, true, true, true, true, true, true, true, false],
    villages: [true, true, false],
    player: { x: 60, z: -6, heading: 2.02, sailUp: true },
    cam: { back: 14, side: -8, up: 6, ahead: 46, lookUp: 13 },
    task: { title: '点燃青崖主塔', sub: '2/3 · 133m · 石灯 9/10' },
    title: true, tutorial: false, banner: '',
  },
  village: {
    towers: [true, false, false],
    lamps: [true, true, true, true, true, true, false, false, false, false],
    villages: [true, true, false],
    player: { x: -14, z: 16, heading: 1.25, sailUp: true },
    cam: { back: 14, side: 8.5, up: 7, ahead: 34, lookUp: 2 },
    task: { title: '巡行渡口集', sub: '石灯 6/10 · 烽火塔 1/3' },
    title: false, tutorial: true, banner: '',
  },
  ignite: {
    towers: [true, true, false],
    lamps: [true, true, true, true, true, true, true, false, false, false],
    villages: [true, true, false],
    player: { x: -4, z: 10, heading: 0.78, sailUp: true },
    cam: { back: 17, side: 7.5, up: 3.6, ahead: 30, lookUp: 8 },
    task: { title: '烽火已燃 · 2/3', sub: '新航道开启 · 青崖主塔 133m' },
    title: false, tutorial: false, banner: '',
    fx: { tower: 1, age: 0.55 },
  },
  panorama: {
    towers: [true, true, true],
    lamps: new Array(10).fill(true),
    villages: [true, true, true],
    player: { x: 66, z: 54, heading: -0.5, sailUp: true },
    cam: { abs: [96, 94, 120], look: [-16, 4, -12] },
    task: { title: '山谷重明', sub: '3/3 · 石灯 10/10' },
    title: true, tutorial: false, banner: '山谷重明 · 3/3',
  },
};

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const shot = shotName ? SHOTS[shotName] : null;
if (shot) {
  state.towers = [...shot.towers];
  state.lamps = [...shot.lamps];
  state.villages = [...shot.villages];
  Object.assign(player, shot.player);
  state.time = 12.0;
  if (shot.fx) {
    const t = TOWERS[shot.fx.tower];
    igniteFx = {
      x: t.x, z: t.z, y: t.baseY + t.height * 0.95,
      t0: state.time - shot.fx.age, big: true,
    };
  }
}

// --- input ---
const keys = {};
let dragging = false;
let lastMouse = null;
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  startAudio();
  if (e.code === 'KeyR' && !shot) resetGame();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('pointerdown', (e) => {
  dragging = true; lastMouse = [e.clientX, e.clientY]; startAudio();
});
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointermove', (e) => {
  if (!dragging || !lastMouse) return;
  camYaw -= (e.clientX - lastMouse[0]) * 0.005;
  camPitch = Math.min(1.1, Math.max(0.05, camPitch + (e.clientY - lastMouse[1]) * 0.004));
  lastMouse = [e.clientX, e.clientY];
});
function resetGame() {
  state.towers = [false, false, false];
  state.lamps = new Array(10).fill(false);
  state.villages = [false, false, false];
  player.x = START.x; player.z = START.z; player.heading = START.heading;
  player.vx = 0; player.vz = 0;
  camYaw = START.heading;
  startedAt = performance.now();
  worldDirty = true;
}

function stepPlayer(dt) {
  const fwd = [Math.sin(camYaw), Math.cos(camYaw)];
  const right = [Math.cos(camYaw), -Math.sin(camYaw)];
  let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) { ix += fwd[0]; iz += fwd[1]; }
  if (keys.KeyS || keys.ArrowDown) { ix -= fwd[0]; iz -= fwd[1]; }
  if (keys.KeyD || keys.ArrowRight) { ix += right[0]; iz += right[1]; }
  if (keys.KeyA || keys.ArrowLeft) { ix -= right[0]; iz -= right[1]; }
  const sprint = keys.ShiftLeft || keys.ShiftRight;
  player.sailUp = !!sprint && (ix !== 0 || iz !== 0);
  const accel = sprint ? 26 : 15;
  const len = Math.hypot(ix, iz) || 1;
  if (ix !== 0 || iz !== 0) {
    player.vx += (ix / len) * accel * dt;
    player.vz += (iz / len) * accel * dt;
    const target = Math.atan2(ix, iz);
    let diff = target - player.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    player.heading += diff * Math.min(1, dt * 5);
  }
  const drag = Math.exp(-dt * (sprint ? 0.55 : 0.9));
  player.vx *= drag; player.vz *= drag;
  player.x = Math.min(196, Math.max(-196, player.x + player.vx * dt));
  player.z = Math.min(126, Math.max(-126, player.z + player.vz * dt));
  player.speed = Math.hypot(player.vx, player.vz);
  setWind(Math.min(1, player.speed / 24));
  igniteCheck();
}

function beaconUniforms() {
  const arr = new Float32Array(14 * 4);
  LAMPS.forEach((lamp, i) => {
    arr.set([lamp.x, lamp.z, 11, state.lamps[i] ? 0.95 : 0], i * 4);
  });
  TOWERS.forEach((tower, i) => {
    arr.set([tower.x, tower.z, 42, state.towers[i] ? 1.05 : 0], (10 + i) * 4);
  });
  arr.set([player.x, player.z, 10.5, 0.85], 13 * 4);
  return arr;
}

function playerMesh() {
  const mb = new MeshBuilder();
  const bob = Math.sin(state.time * 2.2) * 0.09;
  buildPlayer(mb, player.x, player.z, player.heading, player.sailUp, bob);
  return mb;
}
function dynamicMesh() {
  const mb = new MeshBuilder();
  // Light columns over lit towers.
  TOWERS.forEach((tower, i) => {
    if (!state.towers[i]) return;
    const topY = tower.baseY + tower.height + 6;
    mb.cone(tower.x, topY, tower.z, 2.1, 30, hex(0xd9903a), 0.55, 10);
  });
  // Ignition shockwave ring and sparks.
  if (igniteFx) {
    const age = state.time - igniteFx.t0;
    const life = igniteFx.big ? 2.6 : 1.2;
    if (age < life) {
      const r = (igniteFx.big ? 34 : 12) * (age / life);
      const rand = mulberry32(WORLD_SEED + 99);
      for (let i = 0; i < 46; i++) {
        const ang = (i / 46) * Math.PI * 2;
        const sx = igniteFx.x + Math.cos(ang) * r;
        const sz = igniteFx.z + Math.sin(ang) * r;
        mb.box(sx, igniteFx.y - 6 + Math.sin(ang * 2) * 0.5, sz, 1.7, 0.45, 0.7,
          C.routeGold, 2.0, ang);
      }
      for (let i = 0; i < 60; i++) {
        const ang = rand() * Math.PI * 2;
        const dist = rand() * r * 0.8;
        const sy = igniteFx.y + rand() * 12 * (1 - age / life);
        mb.box(igniteFx.x + Math.cos(ang) * dist, sy,
          igniteFx.z + Math.sin(ang) * dist, 0.42, 0.42, 0.42,
          C.lampCore, 2.4, ang);
      }
    }
  }
  // Stars and a low moon.
  const rand = mulberry32(WORLD_SEED + 7);
  for (let i = 0; i < 170; i++) {
    const ang = rand() * Math.PI * 2;
    const elev = 0.35 + rand() * 0.9;
    const sx = Math.cos(ang) * Math.cos(elev) * 330;
    const sy = Math.sin(elev) * 330;
    const sz = Math.sin(ang) * Math.cos(elev) * 330;
    const s = 0.7 + rand() * 1.1;
    mb.box(sx, sy, sz, s, s, s, hex(0xe8eeff), 1.1);
  }
  mb.box(-190, 148, -250, 17, 17, 2, hex(0xf5ecd2), 1.25);
  mb.box(-183, 152, -249, 14, 14, 2, hex(0x4a5375), 0.12);
  return mb;
}

function resize() {
  const w = shot ? 1280 : Math.min(innerWidth, 1280);
  const h = shot ? 480 : Math.min(innerHeight, 800);
  canvas.width = w; canvas.height = h;
  hudCanvas.width = w; hudCanvas.height = h;
  canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
  hudCanvas.style.width = `${w}px`; hudCanvas.style.height = `${h}px`;
  gl.viewport(0, 0, w, h);
}
addEventListener('resize', resize);
resize();

function cameraFor() {
  if (shot && shot.cam.abs) {
    return { eye: shot.cam.abs, target: shot.cam.look };
  }
  if (shot) {
    const f = [Math.sin(player.heading), Math.cos(player.heading)];
    const right = [Math.cos(player.heading), -Math.sin(player.heading)];
    const py = terrainHeight(player.x, player.z);
    const eye = [
      player.x - f[0] * shot.cam.back + right[0] * shot.cam.side,
      py + shot.cam.up,
      player.z - f[1] * shot.cam.back + right[1] * shot.cam.side,
    ];
    const target = [
      player.x + f[0] * shot.cam.ahead,
      py + shot.cam.lookUp,
      player.z + f[1] * shot.cam.ahead,
    ];
    return { eye, target };
  }
  const py = terrainHeight(player.x, player.z);
  const dist = 13.5;
  const eye = [
    player.x - Math.sin(camYaw) * Math.cos(camPitch) * dist,
    py + 2.2 + Math.sin(camPitch) * dist,
    player.z - Math.cos(camYaw) * Math.cos(camPitch) * dist,
  ];
  return { eye, target: [player.x, py + 2.4, player.z] };
}

let lastT = performance.now();
function frame(now) {
  const dt = shot ? 1 / 60 : Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  if (!shot) {
    state.time += dt;
    stepPlayer(dt);
  }
  if (worldDirty) {
    const built = buildWorld(state);
    worldMesh = built.builder.build(gl);
    worldDirty = false;
  }
  const w = canvas.width, h = canvas.height;
  // Sky pass.
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(skyProg);
  const skyVao = gl.createVertexArray();
  gl.bindVertexArray(skyVao);
  const skyBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
  gl.bufferData(gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1f(uWarmth, litCount().towers / 3);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  // World pass.
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.useProgram(worldProg);
  const { eye, target } = cameraFor();
  const proj = perspective(1.02, w / h, 0.1, 900);
  const view = lookAt(eye, target, [0, 1, 0]);
  const mvp = multiply(proj, view);
  gl.uniformMatrix4fv(u.uMVP, false, mvp);
  gl.uniformMatrix4fv(u.uModel, false, IDENTITY);
  gl.uniform3fv(u.uCam, eye);
  gl.uniform4fv(u.uBeacons, beaconUniforms());
  gl.uniform1f(u.uTime, state.time);
  gl.uniform1f(u.uAlpha, 1);
  gl.bindVertexArray(worldMesh.vao);
  gl.drawArrays(gl.TRIANGLES, 0, worldMesh.count);
  const dyn = dynamicMesh().build(gl);
  gl.bindVertexArray(dyn.vao);
  gl.drawArrays(gl.TRIANGLES, 0, dyn.count);
  // The traveller is drawn 1.4x so the silhouette reads at thumbnail size.
  const py = terrainHeight(player.x, player.z);
  const S = 1.4;
  const model = [S, 0, 0, 0, 0, S, 0, 0, 0, 0, S, 0,
    player.x * (1 - S), py * (1 - S), player.z * (1 - S), 1];
  gl.uniformMatrix4fv(u.uMVP, false, multiply(mvp, model));
  const pm = playerMesh().build(gl);
  gl.bindVertexArray(pm.vao);
  gl.drawArrays(gl.TRIANGLES, 0, pm.count);
  gl.uniformMatrix4fv(u.uMVP, false, mvp);
  // HUD pass.
  const counts = litCount();
  const task = shot ? shot.task : taskText();
  const showTutorial = shot
    ? shot.tutorial
    : (now - startedAt < 14000 && counts.towers === 0);
  drawHud(hudCtx, w, h, {
    state, px: player.x, pz: player.z,
    showTitle: shot ? shot.title : counts.towers === 0,
    taskTitle: task.title, taskSub: task.sub,
    tutorial: showTutorial,
    banner: shot ? shot.banner : (state.time < bannerUntil ? banner : ''),
    settlement: !shot && counts.towers === 3 && counts.lamps === 10,
  });
  if (!shot) requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__lanternward = { state, player, litCount };
