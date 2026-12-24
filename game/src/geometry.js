// Low-poly geometry for LANTERNWARD, built from boxes, prisms and cones.
// Every vertex carries a colour and a glow factor; dynamic parts (lamp cores,
// tower fire, windows) are tagged so the renderer can light them per state.
import { mulberry32, seededRange, WORLD_SEED } from './seed.js';
import {
  VALLEY, TOWERS, LAMPS, VILLAGES, ROUTE, riverZ, terrainHeight,
} from './layout.js';

export function hex(rgb) {
  return [((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255];
}

const C = {
  coldGround: hex(0x3c4e70), meadow: hex(0x4a6a86), pine: hex(0x1f4a44),
  rock: hex(0x7d8499), stoneDark: hex(0x4a5064), roof: hex(0x8a4a3a),
  roofBlue: hex(0x3a4a6e), wall: hex(0xc9bda2), timber: hex(0x5a3d2b),
  lampCore: hex(0xfff0b3), towerFire: hex(0xff9d2e), window: hex(0xffca66),
  routeGold: hex(0xf5b041), water: hex(0x35607f), sail: hex(0xe8d9b0),
  cloth: hex(0xd8d2c5), skin: hex(0xc89878), hat: hex(0xb08a4a),
  trunk: hex(0x4a3423), snow: hex(0xcfd8ea),
};

export class MeshBuilder {
  constructor() { this.data = []; this.count = 0; }
  vert(x, y, z, color, glow = 0, shade = 1) {
    this.data.push(x, y, z, color[0] * shade, color[1] * shade, color[2] * shade, glow);
    this.count++;
  }
  tri(a, b, c, color, glow = 0, shade = 1) {
    this.vert(...a, color, glow, shade);
    this.vert(...b, color, glow, shade);
    this.vert(...c, color, glow, shade);
  }
  quad(a, b, c, d, color, glow = 0, shade = 1) {
    this.tri(a, b, c, color, glow, shade);
    this.tri(a, c, d, color, glow, shade);
  }
  // Axis-aligned or yaw-rotated box centred at (x,y,z).
  box(x, y, z, w, h, d, color, glow = 0, yaw = 0) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const corner = (lx, ly, lz) => [
      x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos,
    ];
    const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2, z0 = -d / 2, z1 = d / 2;
    const faces = [
      [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], 1.12],
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0.95],
      [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0.72],
      [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 0.85],
      [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 0.62],
    ];
    for (const [a, b, c, dd, shade] of faces) {
      this.quad(corner(...a), corner(...b), corner(...c), corner(...dd), color, glow, shade);
    }
  }
  // Roof prism: ridge along local x, eaves overhang.
  roof(x, y, z, w, h, d, color, yaw = 0) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const p = (lx, ly, lz) => [x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos];
    const hw = w / 2, hd = d / 2;
    this.quad(p(-hw, 0, -hd), p(hw, 0, -hd), p(hw, h, 0), p(-hw, h, 0), color, 0, 0.8);
    this.quad(p(hw, 0, hd), p(-hw, 0, hd), p(-hw, h, 0), p(hw, h, 0), color, 0, 1.05);
    this.tri(p(-hw, 0, hd), p(-hw, 0, -hd), p(-hw, h, 0), color, 0, 0.65);
    this.tri(p(hw, 0, -hd), p(hw, 0, hd), p(hw, h, 0), color, 0, 0.9);
  }
  cone(x, y, z, r, h, color, glow = 0, sides = 8) {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const shade = 0.72 + 0.28 * Math.abs(Math.sin(a0 + 0.7));
      this.tri(
        [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r],
        [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r],
        [x, y + h, z], color, glow, shade,
      );
    }
  }
  build(gl) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    return { vao, count: this.count };
  }
}

function buildTerrain(mb) {
  // Far ground skirt so no sky shows through the valley rim.
  mb.quad([-420, -1.5, -320], [420, -1.5, -320], [420, -1.5, 320], [-420, -1.5, 320],
    hex(0x33415e), 0, 1);
  const step = 4;
  for (let x = VALLEY.xMin; x < VALLEY.xMax; x += step) {
    for (let z = VALLEY.zMin; z < VALLEY.zMax; z += step) {
      const corners = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]]
        .map(([cx, cz]) => [cx, terrainHeight(cx, cz), cz]);
      const hAvg = corners.reduce((s, c) => s + c[1], 0) / 4;
      const riverDist = Math.abs(z + step / 2 - riverZ(x + step / 2));
      const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
      let color = mixc(C.meadow, hex(0x46587a), Math.min(1, Math.max(0, (hAvg - 12) / 22)));
      color = mixc(color, C.rock, Math.min(1, Math.max(0, (hAvg - 34) / 26)));
      if (riverDist < 14 && hAvg < 16) color = mixc(color, hex(0x5d7f96), 0.55);
      const jitter = 0.96 + 0.07 * Math.abs(Math.sin(x * 12.9898 + z * 78.233));
      mb.quad(corners[0], corners[1], corners[2], corners[3], color, 0, jitter);
    }
  }
  // River ribbon at water level, catching a pale dusk sheen.
  for (let x = VALLEY.xMin; x < VALLEY.xMax; x += 8) {
    const z0 = riverZ(x), z1 = riverZ(x + 8);
    mb.quad(
      [x, VALLEY.waterY + 2.4, z0 - 7], [x + 8, VALLEY.waterY + 2.4, z1 - 7],
      [x + 8, VALLEY.waterY + 2.4, z1 + 7], [x, VALLEY.waterY + 2.4, z0 + 7],
      C.water, 0.15, 1.05,
    );
  }
}

function buildRoute(mb) {
  // Golden dashed pilgrim path, slightly above ground, emissive.
  for (let i = 0; i < ROUTE.length - 1; i++) {
    const [ax, az] = ROUTE[i], [bx, bz] = ROUTE[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.floor(len / 3.2);
    for (let s = 0; s < steps; s++) {
      if (s % 2 === 1) continue;
      const t0 = s / steps, t1 = (s + 0.72) / steps;
      const px = ax + (bx - ax) * t0, pz = az + (bz - az) * t0;
      const qx = ax + (bx - ax) * t1, qz = az + (bz - az) * t1;
      const dx = (bz - az) / len * 0.85, dz = -(bx - ax) / len * 0.85;
      mb.quad(
        [px - dx, terrainHeight(px, pz) + 0.32, pz - dz],
        [px + dx, terrainHeight(px, pz) + 0.32, pz + dz],
        [qx + dx, terrainHeight(qx, qz) + 0.32, qz + dz],
        [qx - dx, terrainHeight(qx, qz) + 0.32, qz - dz],
        C.routeGold, 0.55, 1,
      );
    }
  }
}

function buildTower(mb, tower, lit) {
  const { x, z, baseY, height } = tower;
  const tiers = 3;
  let y = baseY;
  for (let i = 0; i < tiers; i++) {
    const w = 7.5 - i * 1.7;
    const th = height * 0.27;
    mb.box(x, y + th / 2, z, w, th, w, i % 2 ? hex(0xbfb096) : hex(0xa89a80), 0, 0.2);
    mb.roof(x, y + th, z, w + 2.6, 1.7, w + 2.6, C.roofBlue, 0.2);
    // Lit slit windows on each tier.
    if (lit) {
      mb.box(x, y + th * 0.55, z + w / 2 + 0.06, 0.9, 1.3, 0.12, C.window, 1.6, 0.2);
    }
    y += th + 0.9;
  }
  const cragRand = mulberry32(WORLD_SEED + x * 13 + z * 7);
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + cragRand() * 0.4;
    const rr = 6.5 + cragRand() * 3.5;
    const rx = x + Math.cos(ang) * rr, rz = z + Math.sin(ang) * rr;
    mb.cone(rx, terrainHeight(rx, rz) - 0.4, rz, 1.6 + cragRand() * 1.6,
      2.6 + cragRand() * 3.2, C.rock, 0, 6);
  }
  // Beacon brazier: stone bowl, fire cone, light column when lit.
  mb.box(x, y + 0.5, z, 3.4, 1.0, 3.4, C.stoneDark, 0, 0.2);
  if (lit) {
    mb.cone(x, y + 1.0, z, 1.7, 4.6, C.towerFire, 1.45, 9);
    mb.cone(x, y + 2.2, z, 0.95, 3.4, C.lampCore, 1.6, 8);
  } else {
    mb.cone(x, y + 1.0, z, 1.2, 1.6, C.stoneDark, 0, 8);
  }
  return y + 1;
}

function buildLamp(mb, lamp, lit) {
  const y = terrainHeight(lamp.x, lamp.z);
  mb.box(lamp.x, y + 0.35, lamp.z, 1.5, 0.7, 1.5, C.rock);
  mb.box(lamp.x, y + 1.7, lamp.z, 0.55, 2.1, 0.55, C.stoneDark);
  mb.box(lamp.x, y + 3.15, lamp.z, 1.12, 1.1, 1.12,
    lit ? C.lampCore : hex(0x8a93a8), lit ? 1.0 : 0.05);
  for (const [ox, oz] of [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]]) {
    mb.box(lamp.x + ox, y + 3.15, lamp.z + oz, 0.16, 1.3, 0.16, C.timber);
  }
  mb.roof(lamp.x, y + 3.8, lamp.z, 2.1, 0.8, 2.1, C.roofBlue);
  if (lit) mb.cone(lamp.x, y + 3.5, lamp.z, 0.5, 1.5, C.towerFire, 2.0, 7);
}

function buildHouse(mb, x, z, yaw, scale, windowsLit, rand) {
  const y = terrainHeight(x, z);
  const w = 6 * scale, d = 5 * scale, h = 3.4 * scale;
  mb.box(x, y + h / 2, z, w, h, d, rand() > 0.5 ? C.wall : hex(0xcbb894), 0, yaw);
  mb.roof(x, y + h, z, w + 1.6, 2.0 * scale, d + 1.6,
    rand() > 0.45 ? C.roof : C.roofBlue, yaw);
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  for (const sideSign of [1, -1]) {
    for (const off of [-w * 0.26, w * 0.26]) {
      const wx = x + off * cos + sideSign * (d / 2 + 0.07) * sin;
      const wz = z - off * sin + sideSign * (d / 2 + 0.07) * cos;
      mb.box(wx, y + h * 0.55, wz, 0.95, 1.15, 0.12,
        windowsLit ? C.window : hex(0x39435c), windowsLit ? 1.05 : 0, yaw);
    }
  }
  // Door lantern post by every house.
  const dx = x + (w / 2 + 0.8) * cos, dz = z - (w / 2 + 0.8) * sin;
  mb.box(dx, terrainHeight(dx, dz) + 1.1, dz, 0.22, 2.2, 0.22, C.timber);
  mb.box(dx, terrainHeight(dx, dz) + 2.35, dz, 0.55, 0.6, 0.55,
    windowsLit ? C.lampCore : hex(0x8a93a8), windowsLit ? 2.0 : 0);
}

function buildVillager(mb, x, z, yaw, sway) {
  const y = terrainHeight(x, z);
  const lean = Math.sin(sway) * 0.05;
  mb.box(x, y + 0.75, z, 0.62, 1.5, 0.4, hex(0x7a4a3a), 0, yaw + lean);
  mb.box(x, y + 1.72, z, 0.42, 0.42, 0.42, C.skin, 0, yaw);
  mb.cone(x, y + 1.9, z, 0.55, 0.35, C.hat, 0, 8);
  mb.box(x + Math.sin(yaw) * 0.45, y + 1.05, z + Math.cos(yaw) * 0.45,
    0.3, 0.42, 0.3, C.lampCore, 1.8, yaw);
}

function buildVillage(mb, village, windowsLit, time) {
  const rand = mulberry32(WORLD_SEED + village.seed * 7919);
  for (let i = 0; i < village.houses; i++) {
    const ang = (i / village.houses) * Math.PI * 2 + rand() * 0.5;
    const dist = 6 + rand() * 11;
    const hx = village.x + Math.cos(ang) * dist;
    const hz = village.z + Math.sin(ang) * dist * 0.78;
    buildHouse(mb, hx, hz, rand() * 0.7 - 0.35, 0.85 + rand() * 0.45, windowsLit, rand);
  }
  buildVillager(mb, village.x + 2.5, village.z + 3, 2.4, time * 1.3 + village.seed);
  buildVillager(mb, village.x - 3.5, village.z - 1, -0.8, time * 1.1 + village.seed * 2);
  // Village well / shrine stone at the centre.
  const y = terrainHeight(village.x, village.z);
  mb.box(village.x, y + 0.8, village.z, 2.2, 1.6, 2.2, C.rock);
  mb.roof(village.x, y + 1.6, village.z, 3.2, 1.1, 3.2, C.roof);
}

function buildBridge(mb) {
  // Stone arch bridge beside T2, spanning the river bend.
  const cx = -6, cz = 21, yaw = 0.85;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  for (let i = -6; i <= 6; i++) {
    const t = i / 6;
    const lx = t * 15;
    const y = 11.5 + (1 - t * t) * 4.6;
    const wx = cx + lx * cos, wz = cz - lx * sin;
    mb.box(wx, y, wz, 2.7, 0.9, 4.6, C.rock, 0, yaw);
    mb.box(wx + 2.1 * sin, y + 0.85, wz + 2.1 * cos, 2.7, 0.8, 0.4, C.stoneDark, 0, yaw);
    mb.box(wx - 2.1 * sin, y + 0.85, wz - 2.1 * cos, 2.7, 0.8, 0.4, C.stoneDark, 0, yaw);
  }
  for (let i = -6; i < 6; i++) {
    const t0 = i / 6, t1 = (i + 1) / 6;
    const y0 = 11.5 + (1 - t0 * t0) * 4.6 - 0.8;
    const y1 = 11.5 + (1 - t1 * t1) * 4.6 - 0.8;
    const ax = cx + t0 * 15 * cos, az = cz - t0 * 15 * sin;
    const bx = cx + t1 * 15 * cos, bz = cz - t1 * 15 * sin;
    const px = 2.3 * sin, pz = 2.3 * cos;
    mb.quad([ax - px, y0, az - pz], [ax + px, y0, az + pz],
      [bx + px, y1, bz + pz], [bx - px, y1, bz - pz], C.stoneDark, 0, 0.9);
    mb.quad([ax + px, y0, az + pz], [ax - px, y0, az - pz],
      [bx - px, y1, bz - pz], [bx + px, y1, bz + pz], C.stoneDark, 0, 0.7);
  }
  for (const end of [-15, 15]) {
    const wx = cx + end * cos, wz = cz - end * sin;
    mb.box(wx, 7.5, wz, 3.4, 9, 5.0, C.stoneDark, 0, yaw);
  }
}

function buildNature(mb) {
  const rand = mulberry32(WORLD_SEED);
  let pines = 0;
  for (let i = 0; i < 900 && pines < 260; i++) {
    const x = seededRange(rand, -198, 198);
    const z = seededRange(rand, -128, 128);
    const h = terrainHeight(x, z);
    if (h < 8 || h > 44) continue;
    if (Math.abs(z - riverZ(x)) < 10) continue;
    let nearLandmark = false;
    for (const p of [...TOWERS, ...VILLAGES, ...LAMPS]) {
      if (Math.hypot(x - p.x, z - p.z) < 13) { nearLandmark = true; break; }
    }
    if (nearLandmark) continue;
    let nearRoute = false;
    for (const [rx, rz] of ROUTE) {
      if (Math.hypot(x - rx, z - rz) < 17) { nearRoute = true; break; }
    }
    if (nearRoute) continue;
    const clearSpots = [[42, 2], [68, -12], [-24, 8], [-12, 20], [-4, 10], [54, 62], [66, 54]];
    if (clearSpots.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 15)) continue;
    const s = 0.62 + rand() * 0.85;
    mb.box(x, h + 1.1 * s, z, 0.45 * s, 2.2 * s, 0.45 * s, C.trunk);
    mb.cone(x, h + 1.8 * s, z, 2.1 * s, 3.6 * s, C.pine, 0, 7);
    mb.cone(x, h + 3.9 * s, z, 1.55 * s, 3.0 * s, hex(0x27594c), 0, 7);
    mb.cone(x, h + 5.8 * s, z, 1.0 * s, 2.4 * s, hex(0x2f6a54), 0, 7);
    pines++;
  }
  for (let i = 0; i < 130; i++) {
    const x = seededRange(rand, -196, 196);
    const z = seededRange(rand, -126, 126);
    const h = terrainHeight(x, z);
    if (h < 6) continue;
    const s = 0.6 + rand() * 2.0;
    mb.cone(x, h - 0.2, z, s, s * (0.7 + rand() * 0.7),
      rand() > 0.6 ? C.rock : C.stoneDark, 0, 6);
  }
  // Distant ridge silhouettes ringing the valley.
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2;
    const rx = Math.cos(ang) * 265, rz = Math.sin(ang) * 185;
    const h = 46 + rand() * 42;
    mb.cone(rx, -2, rz, 44 + rand() * 30, h, hex(0x2a3550), 0, 6);
    mb.cone(rx, h - 14, rz, 13, 14, C.snow, 0, 6);
  }
}

// The lamp-keeper: wide asymmetric straw hat, square oil chest on the back,
// short forked wind-board with a triangular paper sail. No cloak anywhere.
export function buildPlayer(mb, px, pz, heading, sailUp, bob) {
  const y = terrainHeight(px, pz) + 0.55 + bob;
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const at = (lx, lz) => [px + lx * cos + lz * sin, pz - lx * sin + lz * cos];
  // Wind-board: twin forked planks.
  for (const side of [-0.42, 0.42]) {
    const [bx, bz] = at(side, 0.25);
    mb.box(bx, y, bz, 0.34, 0.16, 2.5, C.timber, 0, heading);
    const [tx, tz] = at(side, 1.62);
    mb.box(tx, y + 0.16, tz, 0.3, 0.14, 0.7, C.timber, 0, heading);
  }
  const [mx, mz] = at(0, 0.1);
  mb.box(mx, y + 0.12, mz, 1.15, 0.14, 1.7, hex(0x8a6238), 0, heading);
  // Legs in a riding stance, torso, arms to the sail rope.
  for (const side of [-0.3, 0.3]) {
    const [lx, lz] = at(side, side > 0 ? 0.32 : -0.28);
    mb.box(lx, y + 0.52, lz, 0.3, 0.85, 0.34, hex(0x4a3a52), 0, heading);
  }
  mb.box(px, y + 1.32, pz, 0.78, 0.95, 0.5, C.cloth, 0, heading);
  mb.box(px, y + 1.05, pz, 0.84, 0.22, 0.56, hex(0xa03a30), 0, heading);
  for (const side of [-0.52, 0.52]) {
    const [ax, az] = at(side, 0.34);
    mb.box(ax, y + 1.34, az, 0.24, 0.78, 0.26, C.cloth, 0, heading + side * 0.35);
  }
  // Square bamboo-and-wood oil chest, warm oil level glowing on its side.
  const [cx, cz] = at(0, -0.52);
  mb.box(cx, y + 1.42, cz, 0.72, 0.92, 0.42, hex(0x9a7038), 0, heading);
  const [ox, oz] = at(0.38, -0.52);
  mb.box(ox, y + 1.3, oz, 0.08, 0.55, 0.3, C.routeGold, 1.7, heading);
  const [lx2, lz2] = at(0, -0.78);
  mb.box(lx2, y + 1.95, lz2, 0.34, 0.4, 0.34, C.lampCore, 2.2, heading);
  // Head and the wide asymmetric hat with a copper bell.
  mb.box(px, y + 2.02, pz, 0.44, 0.46, 0.44, C.skin, 0, heading);
  const [hx, hz] = at(0.1, 0.04);
  mb.cone(hx, y + 2.22, hz, 0.86, 0.34, C.hat, 0, 10);
  const [bx2, bz2] = at(0.82, 0.1);
  mb.box(bx2, y + 2.1, bz2, 0.14, 0.2, 0.14, C.routeGold, 1.2, heading);
  // Mast and triangular paper sail; furled low when not sprinting.
  const [mastX, mastZ] = at(0, 0.72);
  const mastH = sailUp ? 3.1 : 2.0;
  mb.box(mastX, y + mastH / 2, mastZ, 0.11, mastH, 0.11, C.timber, 0, heading);
  const top = [mastX, y + mastH, mastZ];
  const foot = [mastX, y + 0.35, mastZ];
  const [clewX, clewZ] = at(sailUp ? -1.55 : -0.7, sailUp ? -0.55 : 0.15);
  const clew = [clewX, y + (sailUp ? 0.85 : 0.55), clewZ];
  mb.tri(top, foot, clew, C.sail, 0.08, 1.0);
  mb.tri(foot, top, clew, hex(0xd9c69a), 0.05, 0.88);
  // Golden wake ribbon trailing the board.
  for (let i = 0; i < 7; i++) {
    const back = 1.3 + i * 1.15;
    const [wx, wz] = at(0, -back);
    const w = 0.85 - i * 0.09;
    mb.box(wx, terrainHeight(wx, wz) + 0.4, wz, w, 0.1, 0.95,
      C.routeGold, 1.5 - i * 0.18, heading);
  }
  return y;
}

// Whole static world for one lighting state. Rebuilt when a beacon changes.
export function buildWorld(state) {
  const mb = new MeshBuilder();
  buildTerrain(mb);
  buildRoute(mb);
  buildNature(mb);
  buildBridge(mb);
  const towerTops = TOWERS.map((t, i) => buildTower(mb, t, state.towers[i]));
  LAMPS.forEach((lamp, i) => buildLamp(mb, lamp, state.lamps[i]));
  VILLAGES.forEach((v, i) => buildVillage(mb, v, state.villages[i], state.time));
  return { builder: mb, towerTops };
}

export { C };
