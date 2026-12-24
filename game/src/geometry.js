// Low-poly geometry for LANTERNWARD, built from boxes, prisms and cones.
// Every vertex carries a colour and a glow factor; dynamic parts (lamp cores,
// tower fire, windows) are tagged so the renderer can light them per state.
import { mulberry32, seededRange, WORLD_SEED } from './seed.js';
import {
  VALLEY, TOWERS, LAMPS, VILLAGES, ROUTE, riverZ, terrainHeight, waterYAt,
  BRIDGE, groundHeight,
} from './layout.js';

export function hex(rgb) {
  return [((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255];
}

const C = {
  coldGround: hex(0x3c4e70), meadow: hex(0x4a6a86), pine: hex(0x1f4a44),
  rock: hex(0x7d8499), stoneDark: hex(0x4a5064), roof: hex(0x8a4a3a),
  roofBlue: hex(0x3a4a6e), wall: hex(0xc9bda2), timber: hex(0x5a3d2b),
  lampCore: hex(0xfff0b3), towerFire: hex(0xff9d2e), window: hex(0xffca66),
  routeGold: hex(0xffb338), water: hex(0x35607f), sail: hex(0xe8d9b0),
  cloth: hex(0xd8d2c5), skin: hex(0xc89878), hat: hex(0xb08a4a),
  trunk: hex(0x4a3423), snow: hex(0xcfd8ea),
};

// Material ids sampled in the fragment shader (0 = flat colour only).
export const MAT = {
  none: 0, terrain: 1, water: 2, plaster: 3, roof: 4, stone: 5,
  foliage: 6, wood: 7, sail: 8, rock: 9, particle: 10,
};
const MAT_BY_COLOR = [
  [C.wall, MAT.plaster], [hex(0xcbb894), MAT.plaster], [hex(0xbfb096), MAT.plaster],
  [hex(0xa89a80), MAT.plaster], [C.roof, MAT.roof], [C.roofBlue, MAT.roof],
  [C.rock, MAT.rock], [C.stoneDark, MAT.stone], [C.pine, MAT.foliage],
  [hex(0x27594c), MAT.foliage], [hex(0x2f6a54), MAT.foliage],
  [hex(0x2a5c4a), MAT.foliage], [hex(0x1c423e), MAT.foliage],
  [hex(0x3a7a5c), MAT.foliage], [hex(0x2c5f4c), MAT.foliage],
  [hex(0x38684e), MAT.foliage], [hex(0x42755a), MAT.foliage],
  [hex(0x5d8a6a), MAT.foliage], [C.timber, MAT.wood], [C.trunk, MAT.wood],
  [C.sail, MAT.sail], [hex(0xd9c69a), MAT.sail],
];
function matForColor(color) {
  for (const [c, m] of MAT_BY_COLOR) {
    if (Math.abs(c[0] - color[0]) < 0.004 && Math.abs(c[1] - color[1]) < 0.004
      && Math.abs(c[2] - color[2]) < 0.004) return m;
  }
  return 0;
}

export class MeshBuilder {
  constructor() { this.data = []; this.count = 0; }
  vert(x, y, z, color, glow = 0, shade = 1, mat = -1, normal = [0, 1, 0]) {
    this.data.push(x, y, z, color[0] * shade, color[1] * shade, color[2] * shade,
      glow, mat < 0 ? matForColor(color) : mat,
      normal[0], normal[1], normal[2]);
    this.count++;
  }
  tri(a, b, c, color, glow = 0, shade = 1, mat = -1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    this.vert(...a, color, glow, shade, mat, [nx, ny, nz]);
    this.vert(...b, color, glow, shade, mat, [nx, ny, nz]);
    this.vert(...c, color, glow, shade, mat, [nx, ny, nz]);
  }
  // Sloped beam between two points (bridge rails, fence rails): a real
  // prism following the slope, never floating horizontal planks.
  beam(a, b, w, h, color, glow = 0, mat = -1) {
    const dx = b[0] - a[0], dz = b[2] - a[2];
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len * w / 2, pz = dx / len * w / 2;
    const aL = [a[0] - px, a[1], a[2] - pz], aR = [a[0] + px, a[1], a[2] + pz];
    const bL = [b[0] - px, b[1], b[2] - pz], bR = [b[0] + px, b[1], b[2] + pz];
    const up = (p) => [p[0], p[1] + h, p[2]];
    this.quad(aL, bL, up(bL), up(aL), color, glow, 0.82, mat);
    this.quad(bR, aR, up(aR), up(bR), color, glow, 0.95, mat);
    this.quad(up(aL), up(bL), up(bR), up(aR), color, glow, 1.1, mat);
    this.quad(aR, aL, up(aL), up(aR), color, glow, 0.7, mat);
    this.quad(bL, bR, up(bR), up(bL), color, glow, 0.7, mat);
  }
  quad(a, b, c, d, color, glow = 0, shade = 1, mat = -1) {
    this.tri(a, b, c, color, glow, shade, mat);
    this.tri(a, c, d, color, glow, shade, mat);
  }
  // Quad with a colour per corner, for smooth terrain blending.
  quadVC(a, b, c, d, ca, cb, cc, cd, glow = 0, mat = -1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const n = [nx / nl, ny / nl, nz / nl];
    this.vert(...a, ca, glow, 1, mat, n); this.vert(...b, cb, glow, 1, mat, n);
    this.vert(...c, cc, glow, 1, mat, n);
    this.vert(...a, ca, glow, 1, mat, n); this.vert(...c, cc, glow, 1, mat, n);
    this.vert(...d, cd, glow, 1, mat, n);
  }
  // Quad with per-corner alpha in the glow channel (water surface).
  quadAlpha(a, b, c, d, color, alphas, mat) {
    const cols = [color, color, color, color];
    const pts = [a, b, c, d];
    const idx = [0, 1, 2, 0, 2, 3];
    for (const i of idx) {
      this.vert(...pts[i], cols[i], alphas[i], 1, mat, [0, 1, 0]);
    }
  }
  // Axis-aligned or yaw-rotated box centred at (x,y,z).
  box(x, y, z, w, h, d, color, glow = 0, yaw = 0, mat = -1) {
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
      this.quad(corner(...a), corner(...b), corner(...c), corner(...dd), color, glow, shade, mat);
    }
  }
  // Roof prism: ridge along local x, eaves overhang.
  roof(x, y, z, w, h, d, color, yaw = 0, mat = -1) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const p = (lx, ly, lz) => [x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos];
    const hw = w / 2, hd = d / 2;
    this.quad(p(-hw, 0, -hd), p(hw, 0, -hd), p(hw, h, 0), p(-hw, h, 0), color, 0, 0.8, mat);
    this.quad(p(hw, 0, hd), p(-hw, 0, hd), p(-hw, h, 0), p(hw, h, 0), color, 0, 1.05, mat);
    this.tri(p(-hw, 0, hd), p(-hw, 0, -hd), p(-hw, h, 0), color, 0, 0.65, mat);
    this.tri(p(hw, 0, -hd), p(hw, 0, hd), p(hw, h, 0), color, 0, 0.9, mat);
  }
  cone(x, y, z, r, h, color, glow = 0, sides = 8, mat = -1) {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const shade = 0.72 + 0.28 * Math.abs(Math.sin(a0 + 0.7));
      this.tri(
        [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r],
        [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r],
        [x, y + h, z], color, glow, shade, mat,
      );
    }
  }
  // Low-poly sphere for rounded heads, lamp cores and boulders.
  sphere(x, y, z, r, color, glow = 0, mat = -1, squash = 1) {
    const rings = 5, sides = 9;
    for (let i = 0; i < rings; i++) {
      const p0 = (i / rings) * Math.PI, p1 = ((i + 1) / rings) * Math.PI;
      for (let j = 0; j < sides; j++) {
        const a0 = (j / sides) * Math.PI * 2, a1 = ((j + 1) / sides) * Math.PI * 2;
        const pt = (p, a) => [x + Math.sin(p) * Math.cos(a) * r,
          y + Math.cos(p) * r * squash, z + Math.sin(p) * Math.sin(a) * r];
        const shade = 0.74 + 0.26 * Math.abs(Math.sin(a0 + 0.6));
        this.quad(pt(p0, a0), pt(p0, a1), pt(p1, a1), pt(p1, a0), color, glow, shade, mat);
      }
    }
  }
  build(gl) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 44, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 44, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 44, 28);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 44, 32);
    return { vao, buf, count: this.count };
  }
}

function terrainColor(x, z, h) {
  const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
  const slope = Math.abs(terrainHeight(x + 2, z) - h) + Math.abs(terrainHeight(x, z + 2) - h);
  const patch = 0.5 + 0.5 * Math.sin(x * 0.045 + Math.sin(z * 0.06) * 2.2)
    * Math.cos(z * 0.038 - x * 0.02);
  let color = mixc(hex(0x2e4f76), hex(0x365f7c), patch * 0.55); // deep indigo meadow, soft patches
  color = mixc(color, hex(0x40598c), (h - 14) / 24);            // cold high ground
  color = mixc(color, hex(0x5d6a86), (slope - 1.1) / 2.4);       // exposed rock
  color = mixc(color, hex(0xb9c8e4), (h - 48) / 16);            // snow line
  const riverDist = Math.abs(z - riverZ(x));
  if (riverDist < 13) { // wet pebble riverbed under the transparent water
    const wet = Math.min(1, Math.max(0, (waterYAt(x) + 0.9 - h) / 2.4));
    color = mixc(color, hex(0x4c463c), wet * 0.75);
    color = mixc(color, hex(0x8a7a5c),
      Math.min(1, Math.max(0, (11 - riverDist) / 11)) * (1 - wet) * 0.55);
  }
  const fleck = 0.97 + 0.05 * Math.abs(Math.sin(x * 12.9898 + z * 78.233));
  return color.map((v) => v * fleck);
}

function buildTerrain(mb) {
  mb.quad([-420, -1.5, -320], [420, -1.5, -320], [420, -1.5, 320], [-420, -1.5, 320],
    hex(0x1f2e4d), 0, 1);
  const step = 2;
  for (let x = VALLEY.xMin; x < VALLEY.xMax; x += step) {
    for (let z = VALLEY.zMin; z < VALLEY.zMax; z += step) {
      const pts = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]];
      const corners = pts.map(([cx, cz]) => [cx, terrainHeight(cx, cz), cz]);
      const cols = pts.map(([cx, cz], i) => terrainColor(cx, cz, corners[i][1]));
      mb.quadVC(corners[0], corners[1], corners[2], corners[3],
        cols[0], cols[1], cols[2], cols[3], 0, MAT.terrain);
    }
  }
  // Wet riverbed ribbon under the transparent surface: dark pebbles the
  // player can see through the shallows, feathering into the banks.
  for (let x = VALLEY.xMin; x < VALLEY.xMax; x += 2) {
    const z0 = riverZ(x), z1 = riverZ(x + 2);
    const y0 = waterYAt(x) - 0.55, y1 = waterYAt(x + 2) - 0.55;
    if (terrainHeight(x, z0) > y0 + 0.4) continue; // buried reach, no bed
    mb.quad([x, y0, z0 - 7.6], [x + 2, y1, z1 - 7.6],
      [x + 2, y1, z1 + 7.6], [x, y0, z0 + 7.6],
      hex(0x3e3a34), 0, 1.0, MAT.rock);
  }
}

// Transparent river surface, drawn in its own alpha pass: cross-section
// strips fade alpha 0 at the banks to 0.88 mid-channel, surface rides the
// stepped-pool profile, and reaches where the bed rises above the water
// (guarded landmark pads) fade out instead of slicing through terrain.
export function buildWater() {
  const mb = new MeshBuilder();
  const offs = [-8.2, -6.4, -4.6, -3.0, -1.5, 0, 1.5, 3.0, 4.6, 6.4, 8.2];
  const alpha = [0, 0.24, 0.52, 0.74, 0.86, 0.92, 0.86, 0.74, 0.52, 0.24, 0];
  for (let x = VALLEY.xMin; x < VALLEY.xMax; x += 2) {
    const depth0 = waterYAt(x) - terrainHeight(x, riverZ(x));
    const depth1 = waterYAt(x + 2) - terrainHeight(x + 2, riverZ(x + 2));
    const fade0 = Math.min(1, Math.max(0, depth0 / 1.6));
    const fade1 = Math.min(1, Math.max(0, depth1 / 1.6));
    if (fade0 <= 0.01 && fade1 <= 0.01) continue;
    for (let i = 0; i < offs.length - 1; i++) {
      const pt = (xx, off) => [xx, waterYAt(xx), riverZ(xx) + off];
      mb.quadAlpha(pt(x, offs[i]), pt(x + 2, offs[i]),
        pt(x + 2, offs[i + 1]), pt(x, offs[i + 1]),
        hex(0x1d4468),
        [alpha[i] * fade0, alpha[i] * fade1,
         alpha[i + 1] * fade1, alpha[i + 1] * fade0],
        MAT.water);
    }
  }
  return { builder: mb };
}

function buildRoute(mb, litLamps) {
  // Continuous golden pilgrim ribbon: bright where lamps already burn,
  // a dim blue-grey thread ahead so the road reads as one journey.
  for (let i = 0; i < ROUTE.length - 1; i++) {
    const [ax, az] = ROUTE[i], [bx, bz] = ROUTE[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(2, Math.floor(len / 2.2));
    const litSeg = i <= litLamps + 2;
    for (let sIdx = 0; sIdx < steps; sIdx++) {
      const t0 = sIdx / steps, t1 = (sIdx + 1) / steps;
      const px = ax + (bx - ax) * t0, pz = az + (bz - az) * t0;
      const qx = ax + (bx - ax) * t1, qz = az + (bz - az) * t1;
      const dx = (bz - az) / len, dz = -(bx - ax) / len;
      const wdt = litSeg ? 0.54 : 0.27; // 25% slimmer, soft-edged ribbon
      const col = litSeg ? hex(0xd47324) : hex(0x46587e);
      const edge = col.map((v) => v * 0.30);
      const glow = litSeg ? 0.30 : 0.10;
      const py0 = terrainHeight(px, pz) + 0.30, py1 = terrainHeight(qx, qz) + 0.30;
      // Two half-strips: dim feathered edge rising to the bright centre line.
      mb.quadVC([px - dx * wdt, py0, pz - dz * wdt], [px, py0 + 0.05, pz],
        [qx, py1 + 0.05, qz], [qx - dx * wdt, py1, qz - dz * wdt],
        edge, col, col, edge, glow, 0);
      mb.quadVC([px, py0 + 0.05, pz], [px + dx * wdt, py0, pz + dz * wdt],
        [qx + dx * wdt, py1, qz + dz * wdt], [qx, py1 + 0.05, qz],
        col, edge, edge, col, glow, 0);
      if (litSeg) {  // continuous amber heart-line #ffb338, never neon
        mb.quad(
          [px - dx * 0.19, terrainHeight(px, pz) + 0.38, pz - dz * 0.19],
          [px + dx * 0.19, terrainHeight(px, pz) + 0.38, pz + dz * 0.19],
          [qx + dx * 0.19, terrainHeight(qx, qz) + 0.38, qz + dz * 0.19],
          [qx - dx * 0.19, terrainHeight(qx, qz) + 0.38, qz - dz * 0.19],
          hex(0xffb338), 0.62, 1,
        );
      }
    }
  }
}

function buildTower(mb, tower, lit) {
  const { x, z, baseY, height } = tower;
  // Segmented stone foundation from below terrain to the first tier, so
  // the tower never floats where pads overlap (T2 sits over V2's pad).
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const px = x + Math.cos(a) * 4.1, pz = z + Math.sin(a) * 4.1;
    const bottom = Math.min(terrainHeight(px, pz), baseY) - 1.8;
    mb.box(px, (bottom + baseY + 0.5) / 2, pz, 1.9,
      baseY + 0.5 - bottom, 1.9, i % 3 ? C.stoneDark : C.rock, 0, a);
  }
  mb.box(x, baseY + 0.25, z, 8.6, 0.7, 8.6, C.rock, 0, 0.2);
  const tiers = 3;
  let y = baseY;
  for (let i = 0; i < tiers; i++) {
    const w = 7.5 - i * 1.7;
    const th = height * 0.27;
    mb.box(x, y + th / 2, z, w, th, w, i % 2 ? hex(0xbfb096) : hex(0xa89a80), 0, 0.2);
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      mb.box(x + ox * w * 0.46, y + th / 2, z + oz * w * 0.46, 0.5, th, 0.5, C.timber, 0, 0.2);
    }
    mb.box(x, y + th + 0.28, z, w + 1.1, 0.34, w + 1.1, C.timber, 0, 0.2); // balcony slab
    for (let rp = -2; rp <= 2; rp++) {
      mb.box(x + rp * w * 0.22, y + th + 0.85, z + w * 0.55, 0.16, 0.85, 0.16, C.timber, 0, 0.2);
    }
    mb.roof(x, y + th + 0.45, z, w + 2.9, 1.85, w + 2.9, C.roofBlue, 0.2);
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      mb.cone(x + ox * (w / 2 + 1.35), y + th + 0.55, z + oz * (w / 2 + 1.35),
        0.34, 0.9, C.routeGold, lit ? 0.8 : 0.1, 5);  // upturned eave tips
    }
    // Lit slit windows on each tier.
    for (const off of [-w * 0.24, w * 0.24]) {
      mb.box(x + off, y + th * 0.55, z + w / 2 + 0.06, 0.85, 1.25, 0.12,
        lit ? C.window : hex(0x39435c), lit ? 1.7 : 0, 0.2);
      mb.box(x + off, y + th * 0.55, z + w / 2 + 0.14, 0.1, 1.25, 0.06, C.timber, 0, 0.2);
    }
    if (lit) {  // hanging banner under the eaves
      mb.box(x, y + th * 0.42, z + w / 2 + 0.35, 0.8, 1.9, 0.08, hex(0xa03a30), 0.35, 0.2);
    }
    y += th + 0.9;
  }
  colliderSink.push({ x, z, r: 3.4 });
  const cragRand = mulberry32(WORLD_SEED + x * 13 + z * 7);
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + cragRand() * 0.4;
    const rr = 6.5 + cragRand() * 3.5;
    const rx = x + Math.cos(ang) * rr, rz = z + Math.sin(ang) * rr;
    colliderSink.push({ x: rx, z: rz, r: 1.3 });
    const cs = 1.3 + cragRand() * 1.3;
    mb.sphere(rx, terrainHeight(rx, rz) + cs * 0.25, rz, cs, C.rock, 0, -1, 0.68);
    mb.sphere(rx + cs * 0.55, terrainHeight(rx, rz) + cs * 0.12, rz + cs * 0.3,
      cs * 0.62, C.stoneDark, 0, -1, 0.6);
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
  colliderSink.push({ x: lamp.x, z: lamp.z, r: 0.95 });
  const y = terrainHeight(lamp.x, lamp.z);
  mb.box(lamp.x, y - 0.3, lamp.z, 1.7, 2.0, 1.7, C.rock); // sunk stone base
  mb.box(lamp.x, y + 1.7, lamp.z, 0.55, 2.1, 0.55, C.stoneDark);
  mb.box(lamp.x, y + 3.15, lamp.z, 1.12, 1.1, 1.12,
    lit ? C.lampCore : hex(0x8a93a8), lit ? 1.0 : 0.05);
  for (const [ox, oz] of [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]]) {
    mb.box(lamp.x + ox, y + 3.15, lamp.z + oz, 0.16, 1.3, 0.16, C.timber);
  }
  mb.roof(lamp.x, y + 3.8, lamp.z, 2.1, 0.8, 2.1, C.roofBlue);
  if (lit) {
    mb.cone(lamp.x, y + 3.5, lamp.z, 0.5, 1.5, C.towerFire, 2.0, 7);
    mb.sphere(lamp.x, y + 3.15, lamp.z, 0.72, hex(0xffc46b), 0.85);
  }
}

// Chimney tops (smoke point sprites) and house footprints (collision /
// camera anti-roof), collected while the world mesh is built.
export const SMOKE_SPOTS = [];
export const HOUSE_SPOTS = [];
// Solid-world circular colliders {x,z,r}: houses, pines, rocks, lamps,
// bridge rails, towers, wells. Rebuilt with the world mesh each state.
export const COLLIDERS = [];
export const LIT_COLLIDERS = [];
let colliderSink = COLLIDERS;

function buildHouse(mb, x, z, yaw, scale, windowsLit, rand) {
  const y = terrainHeight(x, z);
  const w = 6 * scale, d = 5 * scale, h = 3.4 * scale;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const at = (lx, lz) => [x + lx * cos + lz * sin, z - lx * sin + lz * cos];
  // --- Segmented stone foundation skirt: every ~0.85 m of perimeter is a
  // stone block running from 1.5 m BELOW local terrain up to the floor
  // slab, so no side can float over a slope (Hao: 木桩悬空/底下空). Two
  // protruding stone courses + corner piers read as built masonry.
  const fw = w / 2 + 0.42, fd = d / 2 + 0.42;
  const floorY = y + 0.42;
  const per = [];
  const seg = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / 0.85));
    for (let i = 0; i < n; i++) per.push([x0 + (x1 - x0) * (i + 0.5) / n,
      z0 + (z1 - z0) * (i + 0.5) / n, len / n]);
  };
  seg(-fw, -fd, fw, -fd); seg(fw, -fd, fw, fd);
  seg(fw, fd, -fw, fd); seg(-fw, fd, -fw, -fd);
  per.forEach(([lx, lz], i) => {
    const [px, pz] = at(lx, lz);
    const ground = terrainHeight(px, pz);
    const bottom = Math.min(ground, y) - 1.6;
    const top = floorY + 0.10;
    const alongX = Math.abs(lz) > Math.abs(lx) * (fd / fw);
    mb.box(px, (bottom + top) / 2, pz,
      alongX ? 0.92 : 0.62, top - bottom, alongX ? 0.62 : 0.92,
      i % 3 ? C.stoneDark : C.rock, 0, yaw);
  });
  for (const [lx, lz] of [[-fw, -fd], [fw, -fd], [fw, fd], [-fw, fd]]) {
    const [px, pz] = at(lx, lz);
    const bottom = Math.min(terrainHeight(px, pz), y) - 1.7;
    mb.box(px, (bottom + floorY + 0.22) / 2, pz, 0.95,
      floorY + 0.22 - bottom, 0.95, C.rock, 0, yaw); // corner pier
  }
  // Protruding cap course + floor slab the walls stand on.
  mb.box(x, floorY + 0.02, z, w + 1.15, 0.30, d + 1.15, C.rock, 0, yaw);
  mb.box(x, floorY + 0.24, z, w + 0.55, 0.22, d + 0.55, C.stoneDark, 0, yaw);
  // Stone apron paving around the house, segmented to hug the slope:
  // grounds the building with a contact shadow line on every side.
  for (let i = -3; i <= 3; i++) for (const sz of [-1, 1]) {
    const [px, pz] = at(i * (w / 6.2), sz * (fd + 0.85));
    mb.box(px, terrainHeight(px, pz) + 0.02, pz, w / 6.0, 0.34, 1.25,
      (i + (sz > 0 ? 1 : 0)) % 2 ? C.rock : C.stoneDark, 0, yaw);
  }
  const wallY = floorY + 0.35;
  const wallCol = rand() > 0.5 ? C.wall : hex(0xcbb894);
  mb.box(x, wallY + h / 2, z, w, h, d, wallCol, 0, yaw);
  // Stone wainscot band around the wall foot (mossy masonry, opaque body).
  for (const sz of [-1, 1]) {
    const [px, pz] = at(0, sz * (d / 2 + 0.06));
    mb.box(px, wallY + 0.42, pz, w + 0.1, 0.85, 0.16, C.stoneDark, 0, yaw);
  }
  for (const sx of [-1, 1]) {
    const [px, pz] = at(sx * (w / 2 + 0.06), 0);
    mb.box(px, wallY + 0.42, pz, 0.16, 0.85, d + 0.1, C.stoneDark, 0, yaw);
  }
  // Eaves: fascia boards + soffit shadow line under the roof overhang.
  mb.roof(x, wallY + h, z, w + 1.7, 2.05 * scale, d + 1.7,
    rand() > 0.45 ? C.roof : C.roofBlue, yaw);
  for (const sz of [-1, 1]) {
    const [px, pz] = at(0, sz * (d / 2 + 0.82));
    mb.box(px, wallY + h + 0.10, pz, w + 1.75, 0.30, 0.14, C.timber, 0, yaw);
  }
  // Solid timber framing: corner posts + rails on both long walls.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const [px, pz] = at(sx * (w / 2), sz * (d / 2));
    mb.box(px, wallY + h / 2, pz, 0.36 * scale, h, 0.36 * scale, C.timber, 0, yaw);
  }
  for (const sz of [-1, 1]) {
    for (const ry of [0.95, h - 0.35]) {
      const [px, pz] = at(0, sz * (d / 2 + 0.06));
      mb.box(px, wallY + ry * scale, pz, w, 0.30 * scale, 0.18, C.timber, 0, yaw);
    }
    // Diagonal brace between rails, alternating per house.
    const [ax, az] = at(-w * 0.42, sz * (d / 2 + 0.09));
    const [bx, bz] = at(w * 0.42, sz * (d / 2 + 0.09));
    mb.beam([ax, wallY + 1.05 * scale, az], [bx, wallY + (h - 0.55) * scale, bz],
      0.16, 0.20, C.timber);
  }
  // Windows: recessed dark frame, lattice bars, sill, side shutters.
  for (const sideSign of [1, -1]) {
    for (const off of [-w * 0.27, w * 0.27]) {
      const [wx, wz] = at(off, sideSign * (d / 2 + 0.05));
      mb.box(wx, wallY + h * 0.58, wz, 1.18, 1.38, 0.14, C.timber, 0, yaw);
      mb.box(wx, wallY + h * 0.58, wz, 0.98, 1.18, 0.18,
        windowsLit ? C.window : hex(0x2e3a52), windowsLit ? 1.05 : 0, yaw);
      mb.box(wx, wallY + h * 0.58, wz, 0.09, 1.18, 0.22, C.timber, 0, yaw);
      mb.box(wx, wallY + h * 0.58, wz, 0.98, 0.09, 0.22, C.timber, 0, yaw);
      const [sx3, sz3] = at(off, sideSign * (d / 2 + 0.16));
      mb.box(sx3, wallY + h * 0.58 - 0.72, sz3, 1.34, 0.16, 0.30, C.rock, 0, yaw);
      for (const sh of [-0.82, 0.82]) {
        const [hx2, hz2] = at(off + sh, sideSign * (d / 2 + 0.10));
        mb.box(hx2, wallY + h * 0.58, hz2, 0.42, 1.24, 0.09,
          hex(0x6a4a30), 0, yaw);
      }
    }
  }
  // Plank door with frame, lintel, iron handle ring and sunk stone steps.
  const [doorX, doorZ] = at(0, d / 2 + 0.07);
  mb.box(doorX, wallY + 1.08 * scale, doorZ, 1.34 * scale, 2.24 * scale, 0.16,
    C.timber, 0, yaw);
  for (const pl of [-0.38, 0, 0.38]) {
    const [px, pz] = at(pl * scale, d / 2 + 0.13);
    mb.box(px, wallY + 1.08 * scale, pz, 0.36 * scale, 2.1 * scale, 0.10,
      hex(0x7a5232), 0, yaw);
  }
  mb.box(doorX, wallY + 2.32 * scale, doorZ, 1.6 * scale, 0.24 * scale, 0.24,
    C.timber, 0, yaw);
  const [ringX, ringZ] = at(0.42 * scale, d / 2 + 0.22);
  mb.sphere(ringX, wallY + 1.15 * scale, ringZ, 0.11, hex(0x2c2c34), 0);
  for (let st = 0; st < 2; st++) {
    const [stepX, stepZ] = at(0, d / 2 + 0.75 + st * 0.62);
    const gy = terrainHeight(stepX, stepZ);
    mb.box(stepX, (gy - 0.8 + wallY - st * 0.22) / 2, stepZ,
      (1.9 - st * 0.3) * scale, wallY - st * 0.22 - gy + 0.8,
      0.72 * scale, C.rock, 0, yaw);
  }
  // Roof ridge beam + ridge tile caps.
  mb.box(x, wallY + h + 2.05 * scale, z, w + 1.8, 0.28 * scale, 0.38 * scale,
    C.timber, 0, yaw);
  for (let i = -3; i <= 3; i++) {
    const [px, pz] = at(i * (w / 6.4), 0);
    mb.box(px, wallY + h + 2.24 * scale, pz, w / 7.2, 0.20, 0.52,
      C.roofBlue, 0, yaw);
  }
  const [chx, chz] = at(w * 0.3, 0);
  mb.box(chx, wallY + h + 1.55 * scale, chz, 0.58, 1.8, 0.58, C.rock, 0, yaw);
  mb.box(chx, wallY + h + 2.5 * scale, chz, 0.82, 0.18, 0.82, C.stoneDark, 0, yaw);
  SMOKE_SPOTS.push([chx, wallY + h + 2.65 * scale, chz]);
  HOUSE_SPOTS.push({ x, z, r: 3.3 * scale, top: wallY + h + 2.1 * scale });
  colliderSink.push({ x, z, r: 3.3 * scale });
  // Stone-and-timber front fence: sunk stone feet, posts buried 0.7 m,
  // two sloped rails following the terrain — no floating wooden stakes.
  const fencePts = [];
  for (let fp = -2; fp <= 2; fp++) {
    const [fx, fz] = at(fp * 1.55, d / 2 + 2.6);
    const gy = terrainHeight(fx, fz);
    mb.box(fx, gy - 0.25, fz, 0.55, 0.9, 0.55, C.rock, 0, yaw); // stone foot
    mb.box(fx, gy + 0.35, fz, 0.18, 1.9, 0.18, C.timber, 0, yaw); // buried post
    fencePts.push([fx, gy, fz]);
  }
  for (let i = 0; i < fencePts.length - 1; i++) {
    const [ax, ay, az] = fencePts[i], [bx, by, bz] = fencePts[i + 1];
    mb.beam([ax, ay + 0.95, az], [bx, by + 0.95, bz], 0.13, 0.16, C.timber);
    mb.beam([ax, ay + 0.45, az], [bx, by + 0.45, bz], 0.11, 0.13, C.timber);
  }
  // Door lantern on a stone-footed post.
  const [dx, dz] = at(w / 2 + 1.0, d / 2 + 0.6);
  const dgy = terrainHeight(dx, dz);
  mb.box(dx, dgy - 0.2, dz, 0.6, 0.8, 0.6, C.rock, 0, yaw);
  mb.box(dx, dgy + 0.9, dz, 0.22, 2.6, 0.22, C.timber);
  mb.box(dx, dgy + 2.35, dz, 0.58, 0.64, 0.58,
    windowsLit ? C.lampCore : hex(0x8a93a8), windowsLit ? 2.0 : 0);
  mb.roof(dx, dgy + 2.72, dz, 0.95, 0.4, 0.95, C.roofBlue, yaw);
}

function buildVillager(mb, x, z, yaw, sway) {
  colliderSink.push({ x, z, r: 0.55 });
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
  colliderSink.push({ x: village.x, z: village.z, r: 1.55 });
  mb.box(village.x, y - 0.6, village.z, 3.0, 2.2, 3.0, C.stoneDark);
  mb.box(village.x, y + 0.8, village.z, 2.2, 1.6, 2.2, C.rock);
  mb.roof(village.x, y + 1.6, village.z, 3.2, 1.1, 3.2, C.roof);
}

function buildBridge(mb) {
  // Stone arch bridge beside T2, spanning the river bend.
  const { cx, cz, yaw } = BRIDGE;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  for (let i = -8; i <= 8; i++) { // 16-segment smooth stone arch
    const t = i / 8;
    const lx = t * 15;
    const y = 11.5 + (1 - t * t) * 4.6;
    const wx = cx + lx * cos, wz = cz - lx * sin;
    mb.box(wx, y, wz, 2.05, 0.85, 4.6, C.rock, 0, yaw);
    for (const sgn of [1, -1]) { // rail posts sunk into the deck (solid)
      colliderSink.push({ x: wx + sgn * 2.1 * sin, z: wz + sgn * 2.1 * cos, r: 0.5 });
      mb.box(wx + sgn * 2.1 * sin, y + 0.75, wz + sgn * 2.1 * cos,
        0.26, 1.7, 0.26, C.stoneDark, 0, yaw);
      if (i < 8) { // sloped handrail + mid rail following the arch
        const t2 = (i + 1) / 8, lx2 = t2 * 15;
        const y2 = 11.5 + (1 - t2 * t2) * 4.6;
        const wx2 = cx + lx2 * cos, wz2 = cz - lx2 * sin;
        mb.beam([wx + sgn * 2.1 * sin, y + 1.52, wz + sgn * 2.1 * cos],
          [wx2 + sgn * 2.1 * sin, y2 + 1.52, wz2 + sgn * 2.1 * cos],
          0.30, 0.20, C.timber);
        mb.beam([wx + sgn * 2.1 * sin, y + 0.95, wz + sgn * 2.1 * cos],
          [wx2 + sgn * 2.1 * sin, y2 + 0.95, wz2 + sgn * 2.1 * cos],
          0.16, 0.14, C.timber);
      }
    }
    if (i % 4 === 0) { // bridge-head lanterns on the rails
      mb.sphere(wx + 2.1 * sin, y + 1.85, wz + 2.1 * cos, 0.34, C.lampCore, 1.6);
      mb.sphere(wx - 2.1 * sin, y + 1.85, wz - 2.1 * cos, 0.34, C.lampCore, 1.6);
    }
  }
  for (let i = -8; i < 8; i++) {
    const t0 = i / 8, t1 = (i + 1) / 8;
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
    colliderSink.push({ x: wx, z: wz, r: 2.3 });
    const pierBottom = Math.min(terrainHeight(wx, wz), 4.4) - 1.6;
    mb.box(wx, (pierBottom + 12) / 2, wz, 3.4, 12 - pierBottom, 5.0,
      C.stoneDark, 0, yaw);
    mb.box(wx, pierBottom + 0.8, wz, 4.4, 1.6, 6.0, C.rock, 0, yaw);
  }
}

// Layered pine: tapered trunk with root flare and four needle tiers
// (12-gon, alternating shades) so near trees read as solid modelled
// foliage, never flat translucent cones.
function buildPine(mb, x, h, z, s, dark = false) {
  mb.cone(x, h - 0.15, z, 0.55 * s, 0.9 * s, C.trunk, 0, 8); // root flare
  mb.box(x, h + 1.1 * s, z, 0.45 * s, 2.2 * s, 0.45 * s, C.trunk);
  const tiers = dark
    ? [[2.5, 2.0, 3.8, 0x173d38], [1.9, 4.2, 3.2, 0x1c423e], [1.2, 6.0, 2.4, 0x24504a]]
    : [[2.25, 1.6, 3.4, 0x1c423e], [1.8, 3.4, 3.0, 0x24504a],
       [1.3, 5.0, 2.6, 0x2f6a54], [0.78, 6.4, 2.0, 0x3a7a5c]];
  for (const [r, y0, hh, col] of tiers) {
    mb.cone(x, h + y0 * s, z, r * s, hh * s, hex(col), 0, 12);
    // drooping branch skirt under each tier for silhouette depth
    mb.cone(x, h + (y0 - 0.35) * s, z, r * 1.08 * s, hh * 0.34 * s,
      hex(0x173d38), 0, 12);
  }
}

function buildNature(mb) {
  const rand = mulberry32(WORLD_SEED);
  let pines = 0;
  for (let i = 0; i < 2200 && pines < 500; i++) {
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
    const s = 0.62 + rand() * 0.95;
    rand(); // keep the seeded stream identical to earlier versions
    colliderSink.push({ x, z, r: 0.5 * s + 0.15 });
    buildPine(mb, x, h, z, s);
    pines++;
  }
  for (let i = 0; i < 240; i++) {
    const x = seededRange(rand, -196, 196);
    const z = seededRange(rand, -126, 126);
    const h = terrainHeight(x, z);
    if (h < 6) continue;
    if ([...TOWERS, ...VILLAGES, ...LAMPS].some(
      (p) => Math.hypot(x - p.x, z - p.z) < 16)) continue; // never pierce houses
    const s = 0.6 + rand() * 2.0;
    if (s > 0.9) colliderSink.push({ x, z, r: s * 0.72 });
    mb.sphere(x, h + s * 0.22, z, s, rand() > 0.6 ? C.rock : C.stoneDark, 0, -1, 0.66);
  }
  for (let i = 0; i < 820; i++) {  // bushes and grass tufts
    const x = seededRange(rand, -196, 196);
    const z = seededRange(rand, -126, 126);
    const h = terrainHeight(x, z);
    if (h < 7 || h > 40) continue;
    if (Math.abs(z - riverZ(x)) < 8) continue;
    let nearRoute = false;
    for (const [rx, rz] of ROUTE) {
      if (Math.hypot(x - rx, z - rz) < 6) { nearRoute = true; break; }
    }
    if (nearRoute) continue;
    if (rand() > 0.45) {
      const bs = 0.7 + rand() * 1.1;
      mb.cone(x, h - 0.1, z, bs, bs * 0.95,
        rand() > 0.5 ? hex(0x2c5f4c) : hex(0x38684e), 0, 7);
      mb.cone(x + bs * 0.5, h - 0.1, z + bs * 0.3, bs * 0.65, bs * 0.7,
        hex(0x42755a), 0, 6);
    } else {
      for (let g = 0; g < 3; g++) {
        mb.cone(x + (rand() - 0.5) * 1.2, h - 0.05, z + (rand() - 0.5) * 1.2,
          0.32, 0.85 + rand() * 0.7, hex(0x5d8a6a), 0, 5);
      }
    }
  }
  // Distant ridge silhouettes ringing the valley.
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2;
    const rx = Math.cos(ang) * 265, rz = Math.sin(ang) * 185;
    const h = 46 + rand() * 42;
    mb.cone(rx, -2, rz, 44 + rand() * 30, h, hex(0x22304f), 0, 6);
    mb.cone(rx, h - 11, rz, 10, 11, hex(0xaebfdd), 0, 6);
  }
}

// Foreground dressing where the storyboard cameras look: bridge-head stone
// lamps, boulders and shrubs so no frame opens on a bare smooth slope.
function buildForeground(mb) {
  const spots = [
    [-18, 8], [-11, 4], [-20, 18], [-8, 26], [4, 4], [-2, 30],
    [-16, 26], [8, 16], [-24, 12], [2, 34], [-13, 32], [12, 24],
    [46, -14], [54, -2], [38, -18], [30, 4], [48, 8],
  ];
  const rand = mulberry32(WORLD_SEED + 4242);
  for (const [x, z] of spots) {
    const h = terrainHeight(x, z);
    const s = 0.8 + rand() * 1.3;
    colliderSink.push({ x, z, r: s * 0.9 });
    mb.sphere(x, h + s * 0.32, z, s, rand() > 0.5 ? C.rock : C.stoneDark, 0, -1, 0.72);
    mb.cone(x + s + 0.6, h - 0.1, z + 0.5, 0.85 + rand() * 0.6, 1.1 + rand() * 0.7,
      hex(0x2c5f4c), 0, 7);
    mb.cone(x - s - 0.4, h - 0.05, z - 0.6, 0.4, 0.95, hex(0x5d8a6a), 0, 5);
  }
  // Dark framing pines/boulders for the cover's empty lower corners.
  for (const [x, z, s] of [[-47, 0, 1.5], [-43, 27, 1.25], [-26, 30, 1.05], [-52, 14, 1.1]]) {
    const h = terrainHeight(x, z);
    colliderSink.push({ x, z, r: 0.55 * s + 0.15 });
    buildPine(mb, x, h, z, s, true);
  }
  // Spawn composition: framing pines, boulders and a lit stone lamp so
  // the first frame already reads route -> village -> tower depth.
  for (const [x, z, s] of [[-154, 44, 1.3], [-136, 66, 1.15], [-158, 62, 1.0]]) {
    const h = terrainHeight(x, z);
    colliderSink.push({ x, z, r: 0.55 * s + 0.15 });
    buildPine(mb, x, h, z, s, true);
  }
  for (const [x, z, s] of [[-138, 48, 1.1], [-152, 58, 0.9], [-141, 63, 0.7]]) {
    const h = terrainHeight(x, z);
    colliderSink.push({ x, z, r: s * 0.9 });
    mb.sphere(x, h + s * 0.3, z, s, C.rock, 0, -1, 0.7);
  }
  buildLamp(mb, { x: -140.5, z: 51 }, true);
  // Two bridge-head stone lamps framing the village shot.
  buildLamp(mb, { x: -16.5, z: 27.5 }, true);
  buildLamp(mb, { x: 5.5, z: 12.5 }, true);
}

// The lamp-keeper: wide asymmetric straw hat, square oil chest on the back,
// short forked wind-board with a triangular paper sail. No cloak anywhere.
export function buildPlayer(mb, px, pz, heading, sailUp, bob, lean = 0) {
  const sail = sailUp === true ? 1 : sailUp === false ? 0 : sailUp || 0;
  const y = groundHeight(px, pz) + 0.55 + bob; // rides bridge deck, no clip
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const at = (lx, lz) => [px + lx * cos + lz * sin, pz - lx * sin + lz * cos];
  // Wind-board: twin forked planks.
  for (const side of [-0.42, 0.42]) {
    const [bx, bz] = at(side, 0.25);
    mb.box(bx, y + side * lean * 0.55, bz, 0.34, 0.16, 2.5, C.timber, 0, heading);
    const [tx, tz] = at(side, 1.62);
    mb.box(tx, y + 0.16 + side * lean * 0.55, tz, 0.3, 0.14, 0.7, C.timber, 0, heading);
  }
  const [mx, mz] = at(0, 0.1);
  mb.box(mx, y + 0.12, mz, 1.15, 0.14, 1.7, hex(0x8a6238), 0, heading);
  mb.box(mx, y + 0.21, mz, 0.3, 0.06, 1.7, hex(0xa03a30), 0.25, heading);
  // Legs in a riding stance, torso, arms to the sail rope.
  for (const side of [-0.3, 0.3]) {
    const [lx, lz] = at(side, side > 0 ? 0.32 : -0.28);
    mb.box(lx, y + 0.52, lz, 0.3, 0.85, 0.34, hex(0x4a3a52), 0, heading);
  }
  const lx = lean * cos, lz = -lean * sin; // carve lean shifts the rider
  mb.sphere(px + lx, y + 1.34, pz + lz, 0.52, C.cloth, 0, -1, 1.05); // rounded torso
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
  // Back face: deep timber frame + glowing oil-level slit #ffcf6b, so the
  // chest reads as a precision lamp-oil case, never a plain brown box.
  const [fx, fz] = at(0, -0.75);
  mb.box(fx, y + 1.42, fz, 0.62, 0.82, 0.07, hex(0x3d2817), 0, heading);
  const [sx2, sz2] = at(0, -0.80);
  mb.box(sx2, y + 1.38, sz2, 0.13, 0.60, 0.05, hex(0xffcf6b), 2.1, heading);
  for (const side of [-0.24, 0.24]) {
    const [rx2, rz2] = at(side, -0.79);
    mb.box(rx2, y + 1.42, rz2, 0.07, 0.74, 0.05, hex(0x5a3d2b), 0, heading);
  }
  const [lx2, lz2] = at(0, -0.78);
  mb.sphere(lx2, y + 1.95, lz2, 0.21, hex(0xffb338), 1.15); // warm lantern core
  // Head and the wide asymmetric hat with a copper bell.
  mb.sphere(px + lx * 1.5, y + 2.04, pz + lz * 1.5, 0.30, C.skin, 0); // rounded head
  const [hx, hz] = at(0.1, 0.04);
  mb.cone(hx, y + 2.20, hz, 0.88, 0.36, C.hat, 0, 14);
  mb.sphere(hx, y + 2.30, hz, 0.34, C.hat, 0, -1, 0.62); // domed crown
  const [bx2, bz2] = at(0.82, 0.1);
  mb.box(bx2, y + 2.1, bz2, 0.14, 0.2, 0.14, C.routeGold, 1.2, heading);
  // Mast and triangular paper sail; furled low when not sprinting.
  const [mastX, mastZ] = at(0, 0.72);
  const mastH = 2.0 + 1.1 * sail; // sail unfurls gradually with sprint
  mb.box(mastX, y + mastH / 2, mastZ, 0.11, mastH, 0.11, C.timber, 0, heading);
  const top = [mastX, y + mastH, mastZ];
  const foot = [mastX, y + 0.35, mastZ];
  const [clewX, clewZ] = at(-0.7 - 0.85 * sail, 0.15 - 0.7 * sail);
  const clew = [clewX, y + 0.55 + 0.3 * sail, clewZ];
  mb.tri(top, foot, clew, C.sail, 0.10, 1.02);
  mb.tri(foot, top, clew, hex(0xd9c69a), 0.05, 0.88);
  // The amber wake is an alpha ribbon in the renderer (v5: width/alpha
  // double decay, ground-hugging), not opaque geometry in the player mesh.
  return y;
}

// Static world (terrain/nature/bridge) is built once. The lit layer
// (route/towers/lamps/villages) rebuilds on ignition — rebuilding the
// whole world per lamp caused ~400 ms frame spikes on the RX 570.
export function buildStaticWorld() {
  COLLIDERS.length = 0;
  colliderSink = COLLIDERS;
  const mb = new MeshBuilder();
  buildTerrain(mb);
  buildNature(mb);
  buildForeground(mb);
  buildBridge(mb);
  return { builder: mb };
}
export function buildLitWorld(state) {
  SMOKE_SPOTS.length = 0;
  HOUSE_SPOTS.length = 0;
  LIT_COLLIDERS.length = 0;
  colliderSink = LIT_COLLIDERS;
  const mb = new MeshBuilder();
  buildRoute(mb, state.lamps.filter(Boolean).length);
  const towerTops = TOWERS.map((t, i) => buildTower(mb, t, state.towers[i]));
  LAMPS.forEach((lamp, i) => buildLamp(mb, lamp, state.lamps[i]));
  VILLAGES.forEach((v, i) => buildVillage(mb, v, state.villages[i], state.time));
  return { builder: mb, towerTops };
}
export function buildWorld(state) {
  const a = buildStaticWorld();
  const b = buildLitWorld(state);
  a.builder.data.push(...b.builder.data);
  a.builder.count += b.builder.count;
  return { builder: a.builder, towerTops: b.towerTops };
}

export { C };
