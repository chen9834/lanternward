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
  rock: hex(0x6b7284), stoneDark: hex(0x4a5064), roof: hex(0x8a4a3a),
  roofBlue: hex(0x3a4a6e), wall: hex(0xc9bda2), timber: hex(0x5a3d2b),
  lampCore: hex(0xfff0b3), towerFire: hex(0xff9d2e), window: hex(0xffca66),
  routeGold: hex(0xffb338), water: hex(0x35607f), sail: hex(0xd9c69a),
  cloth: hex(0xb8ab90), skin: hex(0xc89878), hat: hex(0xb08a4a),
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
  quadVC(a, b, c, d, ca, cb, cc, cd, glow = 0, mat = -1, normals = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const n = [nx / nl, ny / nl, nz / nl];
    const ns = normals || [n, n, n, n];
    this.vert(...a, ca, glow, 1, mat, ns[0]); this.vert(...b, cb, glow, 1, mat, ns[1]);
    this.vert(...c, cc, glow, 1, mat, ns[2]);
    this.vert(...a, ca, glow, 1, mat, ns[0]); this.vert(...c, cc, glow, 1, mat, ns[2]);
    this.vert(...d, cd, glow, 1, mat, ns[3]);
  }
  // Quad with per-corner alpha in the glow channel (water surface).
  quadAlpha(a, b, c, d, color, alphas, mat, colors = null) {
    const cols = colors || [color, color, color, color];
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
    const rings = 7, sides = 13;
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
  let color = mixc(hex(0x27503f), hex(0x34634a), patch * 0.6); // deep teal-green dusk meadow, saturated (never pale snow, never royal blue)
  color = mixc(color, hex(0x37586a), (h - 16) / 26);            // cold high ground, kept dark
  color = mixc(color, hex(0x42454e), (slope - 0.35) / 1.3);       // exposed rock, dark neutral
  color = mixc(color, hex(0x9fb4d8), (h - 57) / 14);            // snow only on the highest ridge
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
      // Smooth per-vertex normals: flat quad normals drew a 2 m grid of
      // light seams across every slope (Hao white-line report).
      const ns = pts.map(([cx, cz]) => {
        const e = 1.6;
        const gx = terrainHeight(cx + e, cz) - terrainHeight(cx - e, cz);
        const gz = terrainHeight(cx, cz + e) - terrainHeight(cx, cz - e);
        const l = Math.hypot(gx, 2 * e, gz) || 1;
        return [-gx / l, 2 * e / l, -gz / l];
      });
      mb.quadVC(corners[0], corners[1], corners[2], corners[3],
        cols[0], cols[1], cols[2], cols[3], 0, MAT.terrain, ns);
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
  const bed = new MeshBuilder(); // opaque pool floor + skirts
  // Filled valley (Hao): one continuous water body end to end, surface
  // riding the natural bed profile (layout.waterYAt, no datum floor).
  // Three layers so there is never empty space under the sheet:
  //  1. opaque pebble pool floor 0.5 m under the surface, full width;
  //  2. the transparent surface, diving under banks that rise above it;
  //  3. wet-rock skirts from both edges down into the terrain.
  const offs = [-12.5, -10.5, -8.6, -7.2, -5.8, -4.5, -3.3, -2.2, -1.1, 0,
    1.1, 2.2, 3.3, 4.5, 5.8, 7.2, 8.6, 10.5, 12.5];
  const pt = (xx, off) => {
    const z = riverZ(xx) + off;
    const surf = waterYAt(xx);
    const terr = terrainHeight(xx, z);
    const depth = Math.max(0, surf - terr);
    // Bank above water: dive the sheet under the terrain, alpha to 0,
    // so the shoreline is a true intersection, never a sliced cliff.
    const dive = Math.min(1, Math.max(0, (terr - surf + 0.15) / 0.8));
    return {
      p: [xx, surf - dive * (terr - surf + 0.45), z], terr, surf, depth,
      col: [Math.min(1, depth / 4.2), Math.min(1, Math.abs(off) / 12.5), 0],
      alpha: Math.min(0.96, 0.42 + depth * 0.26) * (1 - dive),
    };
  };
  const bedPt = (xx, off) => {
    const z = riverZ(xx) + off;
    const surf = waterYAt(xx);
    const terr = terrainHeight(xx, z);
    // Pool floor: flat under the surface where the bed drops away,
    // buried under terrain where the bank rises through it.
    const y = Math.min(surf - 0.5, terr - 0.25);
    return [xx, y, z];
  };
  for (let x = VALLEY.xMin; x < VALLEY.xMax; x += 1.6) {
    for (let i = 0; i < offs.length - 1; i++) {
      const a = pt(x, offs[i]), b = pt(x + 1.6, offs[i]);
      const c = pt(x + 1.6, offs[i + 1]), d = pt(x, offs[i + 1]);
      // Pool floor first (opaque, drawn in the same pass under alpha).
      bed.quadAlpha(bedPt(x, offs[i]), bedPt(x + 1.6, offs[i]),
        bedPt(x + 1.6, offs[i + 1]), bedPt(x, offs[i + 1]),
        hex(0x45403a), [1, 1, 1, 1], MAT.rock);
      mb.quadAlpha(a.p, b.p, c.p, d.p, hex(0x1d4468),
        [a.alpha, b.alpha, c.alpha, d.alpha],
        MAT.water, [a.col, b.col, c.col, d.col]);
    }
    // Edge skirts: wet rock walls closing sheet-to-terrain on both
    // sides, so no viewpoint ever sees under the water (Hao: 下面空的).
    for (const off of [-12.5, 12.5]) {
      const a = pt(x, off), b = pt(x + 1.6, off);
      const aBot = [a.p[0], a.terr - 1.8, a.p[2]];
      const bBot = [b.p[0], b.terr - 1.8, b.p[2]];
      bed.quadAlpha(a.p, b.p, bBot, aBot, hex(0x3c4248), [1, 1, 1, 1], MAT.rock);
      bed.quadAlpha(b.p, a.p, aBot, bBot, hex(0x343a40), [1, 1, 1, 1], MAT.rock);
    }
  }
  return { builder: mb, bedBuilder: bed };
}

function buildRoute(mb, litLamps) {
  // Continuous golden pilgrim ribbon: bright where lamps already burn,
  // a dim blue-grey thread ahead so the road reads as one journey.
  // Heights are slope-limited globally: sampling groundHeight raw made
  // a steep blue wall/pipe where the route crosses the bridge footprint.
  const samples = [];
  for (let i = 0; i < ROUTE.length - 1; i++) {
    const [ax, az] = ROUTE[i], [bx, bz] = ROUTE[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(2, Math.floor(len / 0.9));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      // Gentle S-meander inside each segment (zero at the lamp/tower
      // nodes) so the ribbon reads as a walked pilgrim path, not a
      // ruler-straight stripe painted across the valley.
      const sway = Math.sin(t * Math.PI) * Math.sin(len * 0.32 + i * 1.7) * 1.15;
      const x = ax + (bx - ax) * t + ((bz - az) / len) * sway;
      const z = az + (bz - az) * t - ((bx - ax) / len) * sway;
      samples.push({ x, z, seg: i, dx: (bz - az) / len, dz: -(bx - ax) / len,
        y: terrainHeight(x, z) + 0.30 }); // route hugs ground, never deck pipe
    }
  }
  const [lx, lz] = ROUTE[ROUTE.length - 1];
  samples.push({ x: lx, z: lz, seg: ROUTE.length - 2, dx: 0, dz: 1,
    y: terrainHeight(lx, lz) + 0.30 });
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < samples.length; i++) {
      const d = Math.hypot(samples[i].x - samples[i - 1].x,
        samples[i].z - samples[i - 1].z);
      const maxDy = d * 0.55;
      samples[i].y = Math.min(samples[i - 1].y + maxDy,
        Math.max(samples[i - 1].y - maxDy, samples[i].y));
    }
    for (let i = samples.length - 2; i >= 0; i--) {
      const d = Math.hypot(samples[i].x - samples[i + 1].x,
        samples[i].z - samples[i + 1].z);
      const maxDy = d * 0.55;
      samples[i].y = Math.min(samples[i + 1].y + maxDy,
        Math.max(samples[i + 1].y - maxDy, samples[i].y));
    }
  }
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i], b = samples[i + 1];
    const litSeg = a.seg <= litLamps + 2;
    if (!litSeg && i % 4 >= 2) continue; // dim thread = dotted guide, no pipe
    const wdt = litSeg ? 0.30 : 0.12; // slender thread, not a road stripe
    const col = litSeg ? hex(0xd47324) : hex(0x6a6a72); // dim warm-grey thread
    const edge = col.map((v) => v * 0.30);
    const glow = litSeg ? 0.26 : 0.10;
    // Corner heights hug terrain individually: centre-height ribbons
    // became vertical blue walls/pipes across slopes and the gorge.
    const gy = (x, z) => terrainHeight(x, z) + 0.30;
    const aL = [a.x - a.dx * wdt, a.z - a.dz * wdt];
    const aR = [a.x + a.dx * wdt, a.z + a.dz * wdt];
    const bL = [b.x - b.dx * wdt, b.z - b.dz * wdt];
    const bR = [b.x + b.dx * wdt, b.z + b.dz * wdt];
    mb.quadVC([aL[0], gy(...aL), aL[1]], [a.x, gy(a.x, a.z) + 0.02, a.z],
      [b.x, gy(b.x, b.z) + 0.02, b.z], [bL[0], gy(...bL), bL[1]],
      edge, col, col, edge, glow, 0);
    mb.quadVC([a.x, gy(a.x, a.z) + 0.02, a.z], [aR[0], gy(...aR), aR[1]],
      [bR[0], gy(...bR), bR[1]], [b.x, gy(b.x, b.z) + 0.02, b.z],
      col, edge, edge, col, glow, 0);
    if (litSeg) {
      mb.quad(
        [a.x - a.dx * 0.09, a.y + 0.08, a.z - a.dz * 0.09],
        [a.x + a.dx * 0.09, a.y + 0.08, a.z + a.dz * 0.09],
        [b.x + b.dx * 0.09, b.y + 0.08, b.z + b.dz * 0.09],
        [b.x - b.dx * 0.09, b.y + 0.08, b.z - b.dz * 0.09],
        hex(0xffb338), 0.55, 1);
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
      mb.sphere(x + ox * (w / 2 + 1.3), y + th + 0.72, z + oz * (w / 2 + 1.3),
        0.2, lit ? C.lampCore : hex(0x9a7a4a), lit ? 0.9 : 0.12);  // soft eave lamp dots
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
  colliderSink.push({ x, z, r: 4.7 }); // foundation ring r~5.0: no entry
  const cragRand = mulberry32(WORLD_SEED + x * 13 + z * 7);
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + cragRand() * 0.4;
    const rr = 6.5 + cragRand() * 3.5;
    const rx = x + Math.cos(ang) * rr, rz = z + Math.sin(ang) * rr;
    const cs = 1.3 + cragRand() * 1.3;
    colliderSink.push({ x: rx, z: rz, r: cs * 0.95 });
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
  colliderSink.push({ x: lamp.x, z: lamp.z, r: 1.05 });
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
    // Flame stays inside the lantern cage: the old cone poked a yellow
    // tip through the lamp roof (Hao photo, bridge-village wall).
    mb.cone(lamp.x, y + 2.95, lamp.z, 0.34, 0.72, C.towerFire, 2.0, 7);
    mb.sphere(lamp.x, y + 3.15, lamp.z, 0.62, hex(0xffc46b), 0.85);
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

// Talus ring: half-buried boulders banked against a house foundation on
// every side, so a house on a steep pad reads as built into the slope
// instead of hovering over a sheer stone box.
function buildTalus(mb, at, fw, fd) {
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.26;
    const [px, pz] = at(Math.cos(a) * (fw + 0.55), Math.sin(a) * (fd + 0.55));
    const r = 0.62 + 0.3 * Math.abs(Math.sin(i * 2.39));
    mb.sphere(px, terrainHeight(px, pz) + r * 0.18, pz, r,
      i % 2 ? C.rock : C.stoneDark, 0, -1, 0.66);
  }
}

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
  buildTalus(mb, at, fw, fd);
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
  const [thrX, thrZ] = at(0, d / 2 + 0.30);
  const thrG = terrainHeight(thrX, thrZ);
  mb.box(thrX, (thrG - 0.9 + wallY) / 2, thrZ, 1.7 * scale,
    wallY - thrG + 0.9, 0.85, C.stoneDark, 0, yaw); // grounded threshold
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
  colliderSink.push({ x, z, r: 4.45 * scale }); // covers foundation corners + eaves: no wall entry
  // Stone-and-timber front fence: sunk stone feet, posts buried 0.7 m,
  // two sloped rails following the terrain — no floating wooden stakes.
  const fencePts = [];
  for (let fp = -2; fp <= 2; fp++) {
    const [fx, fz] = at(fp * 1.55, d / 2 + 2.6);
    const gy = terrainHeight(fx, fz);
    // No fence-post colliders: posts 1.55 m apart with r=0.38 sealed
    // into a wall that wedged the board against the house collider.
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
  colliderSink.push({ x: dx, z: dz, r: 0.42 });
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
  const placed = [];
  for (let i = 0; i < village.houses; i++) {
    let ang = (i / village.houses) * Math.PI * 2 + rand() * 0.5;
    let dist = 6 + rand() * 11;
    let hx = village.x + Math.cos(ang) * dist;
    let hz = village.z + Math.sin(ang) * dist * 0.78;
    // Houses never intersect each other or the well (V2 was 6.1 m apart
    // with 7.8 m wide houses -- wall-through-wall clipping).
    for (let attempt = 0; attempt < 24; attempt++) {
      const clear = Math.hypot(hx - village.x, hz - village.z) > 7.5
        && placed.every(([px, pz]) => Math.hypot(hx - px, hz - pz) > 9.8);
      if (clear) break;
      ang += 0.38; dist += 0.7;
      hx = village.x + Math.cos(ang) * dist;
      hz = village.z + Math.sin(ang) * dist * 0.78;
    }
    placed.push([hx, hz]);
    buildHouse(mb, hx, hz, rand() * 0.7 - 0.35, 0.85 + rand() * 0.45, windowsLit, rand);
  }
  buildVillager(mb, village.x + 2.5, village.z + 3, 2.4, time * 1.3 + village.seed);
  buildVillager(mb, village.x - 3.5, village.z - 1, -0.8, time * 1.1 + village.seed * 2);
  // Village well / shrine stone at the centre.
  const y = terrainHeight(village.x, village.z);
  colliderSink.push({ x: village.x, z: village.z, r: 1.85 });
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
      colliderSink.push({ x: wx + sgn * 2.1 * sin, z: wz + sgn * 2.1 * cos, r: 0.5, y0: y - 0.6, y1: y + 2.2 }); // rails only block on deck, not under arch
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
  // --- Bridge underside, finished for the under-arch view (Hao photo):
  // voussoir arch rings on both faces, spandrel walls closing deck-to-
  // arch, cross beams under the barrel, hanging lanterns, wing walls.
  for (let i = -8; i <= 8; i++) {
    const t = i / 8, lx = t * 15;
    const yTop = 11.5 + (1 - t * t) * 4.6;
    const wx = cx + lx * cos, wz = cz - lx * sin;
    for (const sgn of [1, -1]) {
      const fx = wx + sgn * 2.32 * sin, fz = wz + sgn * 2.32 * cos;
      // Arch ring stones following the curve, alternating shades.
      mb.box(fx, yTop - 0.55, fz, 1.95, 1.15, 0.34,
        i % 2 ? C.rock : C.stoneDark, 0, yaw);
      // Spandrel wall from arch ring up to deck edge (no see-through gap).
      mb.box(fx, yTop + 0.18, fz, 1.95, 0.75, 0.30, C.stoneDark, 0, yaw);
    }
    if (i % 2 === 0) { // cross beams under the barrel
      mb.box(wx, yTop - 1.05, wz, 0.5, 0.5, 4.7, C.timber, 0, yaw);
    }
  }
  // Hanging lanterns under the arch crown, chains to the barrel.
  for (const lx of [-4.5, 0, 4.5]) {
    const t = lx / 15;
    const yTop = 11.5 + (1 - t * t) * 4.6;
    const wx = cx + lx * cos, wz = cz - lx * sin;
    mb.box(wx, yTop - 0.75, wz, 0.09, 1.1, 0.09, C.timber);
    mb.box(wx, yTop - 1.55, wz, 0.52, 0.62, 0.52, C.lampCore, 1.5);
    mb.roof(wx, yTop - 1.18, wz, 0.85, 0.32, 0.85, C.roofBlue, yaw);
  }
  // Abutment wing walls flaring into the banks at both ends.
  for (const end of [-15, 15]) {
    for (const sgn of [1, -1]) {
      for (let k = 0; k < 3; k++) {
        const along = end + Math.sign(end) * (1.2 + k * 1.7);
        const out = sgn * (2.6 + k * 0.9);
        const px2 = cx + along * cos + out * sin;
        const pz2 = cz - along * sin + out * cos;
        const gy = terrainHeight(px2, pz2);
        const top = 12.4 - k * 0.9;
        colliderSink.push({ x: px2, z: pz2, r: 1.05 });
        mb.box(px2, (gy - 1.4 + top) / 2, pz2, 1.9, top - gy + 1.4, 0.8,
          k % 2 ? C.rock : C.stoneDark, 0, yaw + sgn * 0.35);
      }
    }
  }
  for (const end of [-15, 15]) {
    const wx = cx + end * cos, wz = cz - end * sin;
    for (const sgn of [1, -1]) { // pier sides only: centre stays walkable
      colliderSink.push({ x: wx + sgn * 2.7 * sin, z: wz + sgn * 2.7 * cos, r: 1.5 });
    }
    const pierBottom = Math.min(terrainHeight(wx, wz), 4.4) - 1.6;
    mb.box(wx, (pierBottom + 12) / 2, wz, 3.4, 12 - pierBottom, 5.0,
      C.stoneDark, 0, yaw);
    mb.box(wx, pierBottom + 0.8, wz, 4.4, 1.6, 6.0, C.rock, 0, yaw);
    // Talus boulders banked around both abutments: the arch lands in a
    // scree slope on each bank, never on a bare floating pier face.
    for (const sgn of [1, -1]) {
      for (let k = 0; k < 4; k++) {
        const along = end + Math.sign(end) * (0.6 + k * 1.35);
        const out = sgn * (3.1 + (k % 2) * 0.9);
        const px2 = cx + along * cos + out * sin;
        const pz2 = cz - along * sin + out * cos;
        const r = 0.75 + 0.35 * Math.abs(Math.sin(k * 1.9 + sgn));
        mb.sphere(px2, terrainHeight(px2, pz2) + r * 0.15, pz2, r,
          k % 2 ? C.stoneDark : C.rock, 0, -1, 0.64);
      }
    }
  }
}

// Layered pine: tapered trunk with root flare and four needle tiers
// (12-gon, alternating shades) so near trees read as solid modelled
// foliage, never flat translucent cones.
function buildPine(mb, x, h, z, s, dark = false) {
  mb.cone(x, h - 0.35, z, 0.62 * s, 1.1 * s, C.trunk, 0, 8); // root flare, sunk
  mb.box(x, h + 2.4 * s, z, 0.45 * s, 5.6 * s, 0.45 * s, C.trunk); // trunk through tiers
  const tiers = dark
    ? [[2.5, 1.7, 4.2, 0x14332c], [2.05, 3.4, 3.8, 0x183a30],
       [1.55, 5.0, 3.2, 0x1d4436], [1.0, 6.5, 2.6, 0x24503e]]
    : [[2.3, 1.35, 3.9, 0x183a30], [1.95, 2.9, 3.6, 0x1d4436],
       [1.55, 4.4, 3.2, 0x24503e], [1.12, 5.8, 2.8, 0x2c5c46],
       [0.68, 7.1, 2.2, 0x35684e]];
  for (const [r, y0, hh, col] of tiers) {
    // Deep overlap (1.25 m into the tier below): one continuous needle
    // canopy, never stepped cone faults showing blue faces (Hao photo).
    mb.cone(x, h + (y0 - 1.25) * s, z, r * s, (hh + 1.25) * s, hex(col), 0, 14);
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
    if (Math.abs(z - riverZ(x)) < 11) continue;
    if (Math.abs(terrainHeight(x + 2, z) - h)
      + Math.abs(terrainHeight(x, z + 2) - h) > 1.3) continue;
    let nearLandmark = false;
    for (const p of [...TOWERS, ...VILLAGES, ...LAMPS]) {
      const keep = VILLAGES.includes(p) ? 21 : 13;
      if (Math.hypot(x - p.x, z - p.z) < keep) { nearLandmark = true; break; }
    }
    if (nearLandmark) continue;
    let nearRoute = false;
    for (const [rx, rz] of ROUTE) {
      if (Math.hypot(x - rx, z - rz) < 17) { nearRoute = true; break; }
    }
    if (nearRoute) continue;
    const clearSpots = [[42, 2], [68, -12], [-24, 8], [-12, 20], [-4, 10], [54, 62], [66, 54],
      [-46, 16], [-40, 11]]; // cover camera eye + right foreground: no giant cut-edge pine
    if (clearSpots.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 15)) {
      rand(); rand(); // keep the seeded stream identical past the clearing
      continue;
    }
    const s = 0.62 + rand() * 0.95;
    rand(); // keep the seeded stream identical to earlier versions
    colliderSink.push({ x, z, r: 0.8 * s + 0.15 });
    buildPine(mb, x, h, z, s);
    pines++;
  }
  for (let i = 0; i < 240; i++) {
    const x = seededRange(rand, -196, 196);
    const z = seededRange(rand, -126, 126);
    const h = terrainHeight(x, z);
    if (h < 6) continue;
    if ([...TOWERS, ...VILLAGES, ...LAMPS].some(
      (p) => Math.hypot(x - p.x, z - p.z)
        < (VILLAGES.includes(p) ? 21 : 16))) continue; // never pierce houses
    const s = 0.6 + rand() * 2.0;
    if (s > 0.9) colliderSink.push({ x, z, r: s * 0.92 });
    mb.sphere(x, h - s * 0.18, z, s, rand() > 0.6 ? C.rock : C.stoneDark, 0, -1, 0.66);
  }
  for (let i = 0; i < 820; i++) {  // bushes and grass tufts
    const x = seededRange(rand, -196, 196);
    const z = seededRange(rand, -126, 126);
    const h = terrainHeight(x, z);
    if (h < 7 || h > 40) continue;
    if (Math.abs(z - riverZ(x)) < 10) continue;
    // No bush/grass cone may pierce a tower base, house foundation or
    // village wall (Hao photo: yellow cone through bridge-village wall).
    if ([...TOWERS, ...VILLAGES, ...LAMPS].some(
      (p) => Math.hypot(x - p.x, z - p.z)
        < (VILLAGES.includes(p) ? 20 : 11))) continue;
    const bslope = Math.abs(terrainHeight(x + 1.5, z) - h)
      + Math.abs(terrainHeight(x, z + 1.5) - h);
    if (bslope > 0.65) continue; // no foliage cones on gorge walls
    let nearRoute = false;
    for (const [rx, rz] of ROUTE) {
      if (Math.hypot(x - rx, z - rz) < 6) { nearRoute = true; break; }
    }
    if (nearRoute) continue;
    if (rand() > 0.45) {
      const bs = 0.7 + rand() * 1.1;
      mb.cone(x, h - 0.75, z, bs, bs * 1.15,
        rand() > 0.5 ? hex(0x2c5f4c) : hex(0x38684e), 0, 7);
      mb.cone(x + bs * 0.5, terrainHeight(x + bs * 0.5, z + bs * 0.3) - 0.7, z + bs * 0.3, bs * 0.65, bs * 0.95,
        hex(0x42755a), 0, 6);
    } else {
      for (let g = 0; g < 3; g++) {
        mb.cone(x + (rand() - 0.5) * 1.2, h - 0.35, z + (rand() - 0.5) * 1.2,
          0.34, 1.1 + rand() * 0.7, hex(0x5d8a6a), 0, 5);
      }
    }
  }
  // Distant ridge silhouettes ringing the valley.
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2;
    const rx = Math.cos(ang) * 265, rz = Math.sin(ang) * 185;
    const h = 46 + rand() * 42;
    mb.cone(rx, -2, rz, 44 + rand() * 30, h, hex(0x22304f), 0, 6);
    mb.cone(rx, h - 9, rz, 7.5, 9, hex(0x8fa3c8), 0, 6);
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
    colliderSink.push({ x, z, r: s * 1.0 });
    mb.sphere(x, h + s * 0.32, z, s, rand() > 0.5 ? C.rock : C.stoneDark, 0, -1, 0.72);
    if (Math.abs(terrainHeight(x + 2, z) - h) + Math.abs(terrainHeight(x, z + 2) - h) < 1.0
      && Math.abs(z - riverZ(x)) > 11) mb.cone(x + s + 0.6, terrainHeight(x + s + 0.6, z + 0.5) - 0.75, z + 0.5,
      0.85 + rand() * 0.6, 1.45 + rand() * 0.7, hex(0x2c5f4c), 0, 7);
    mb.cone(x - s - 0.4, terrainHeight(x - s - 0.4, z - 0.6) - 0.65, z - 0.6,
      0.42, 1.25, hex(0x5d8a6a), 0, 5);
  }
  // Dark framing pines/boulders for the cover's empty lower corners.
  for (const [x, z, s] of [[-50, -5, 1.0], [-46, 31, 0.9], [-26, 30, 0.95], [-56, 9, 0.8]]) {
    const h = terrainHeight(x, z);
    colliderSink.push({ x, z, r: 0.8 * s + 0.15 });
    buildPine(mb, x, h, z, s, true);
  }
  // Spawn composition: framing pines, boulders and a lit stone lamp so
  // the first frame already reads route -> village -> tower depth.
  for (const [x, z, s] of [[-154, 44, 1.3], [-136, 66, 1.15], [-158, 62, 1.0]]) {
    const h = terrainHeight(x, z);
    colliderSink.push({ x, z, r: 0.8 * s + 0.15 });
    buildPine(mb, x, h, z, s, true);
  }
  for (const [x, z, s] of [[-138, 48, 1.1], [-152, 58, 0.9], [-141, 63, 0.7]]) {
    const h = terrainHeight(x, z);
    colliderSink.push({ x, z, r: s * 1.0 });
    mb.sphere(x, h + s * 0.3, z, s, C.rock, 0, -1, 0.7);
  }
  buildLamp(mb, { x: -140.5, z: 51 }, true);
  // Two bridge-head stone lamps framing the village shot.
  buildLamp(mb, { x: -16.5, z: 27.5 }, true);
  buildLamp(mb, { x: 5.5, z: 12.5 }, true);
}

// The lamp-keeper: straw hat, teal robe, small rounded oil pack with red
// straps, short forked wind-board with a triangular paper sail. No cloak.
export function buildPlayer(mb, px, pz, heading, sailUp, bob, lean = 0, groundY = null) {
  const sail = sailUp === true ? 1 : sailUp === false ? 0 : sailUp || 0;
  const y = (groundY ?? groundHeight(px, pz)) + 0.55 + bob; // stateful layer: deck only when stepped on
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
  // Legs in a wide riding stance with dark boots, teal robe torso,
  // arms reaching to the sail rope: a person first, pack second.
  for (const side of [-0.34, 0.34]) {
    const [lx, lz] = at(side, side > 0 ? 0.36 : -0.32);
    mb.box(lx, y + 0.52, lz, 0.28, 0.85, 0.32, hex(0x3d3350), 0, heading);
    const [bx3, bz3] = at(side, (side > 0 ? 0.36 : -0.32) + 0.14);
    mb.box(bx3, y + 0.16, bz3, 0.30, 0.18, 0.52, hex(0x2c2118), 0, heading);
  }
  const lx = lean * cos, lz = -lean * sin; // carve lean shifts the rider
  mb.sphere(px + lx, y + 1.36, pz + lz, 0.50, hex(0x2e5a6a), 0, -1, 1.08); // teal robe torso
  mb.box(px, y + 1.04, pz, 0.82, 0.22, 0.54, hex(0xa03a30), 0, heading); // red sash
  mb.sphere(px + lx, y + 1.86, pz + lz, 0.34, hex(0xa03a30), 0, -1, 0.45); // scarf ring
  for (const side of [-0.56, 0.56]) {
    const [ax, az] = at(side, 0.36);
    mb.box(ax, y + 1.32, az, 0.25, 0.82, 0.27, hex(0x2e5a6a), 0, heading + side * 0.4);
    const [hndx, hndz] = at(side * 1.12, 0.52);
    mb.sphere(hndx, y + 0.98, hndz, 0.14, C.skin, 0); // hands on the rope
  }
  // Small rounded oil pack slung low on the back with two red straps and
  // a glowing amber gourd: luggage on a person, never a boxy house.
  const [cx, cz] = at(0, -0.50);
  mb.sphere(cx, y + 1.30, cz, 0.35, hex(0x8a6238), 0, -1, 1.18);
  for (const side of [-0.20, 0.20]) {
    const [stx, stz] = at(side, -0.42);
    mb.box(stx, y + 1.52, stz, 0.11, 0.72, 0.30, hex(0xa03a30), 0, heading);
  }
  const [gx, gz] = at(0.42, -0.44);
  mb.sphere(gx, y + 1.22, gz, 0.19, hex(0xffb338), 0.95, -1, 1.15); // oil gourd
  const [lx2, lz2] = at(-0.40, -0.46);
  mb.sphere(lx2, y + 1.58, lz2, 0.17, hex(0xffcf6b), 1.5); // hand lantern core
  // Head and the straw hat (kept narrow so it never reads as a roof).
  mb.sphere(px + lx * 1.5, y + 2.06, pz + lz * 1.5, 0.32, C.skin, 0); // rounded head
  const [hx, hz] = at(0.1, 0.04);
  mb.cone(hx, y + 2.22, hz, 0.70, 0.34, C.hat, 0, 14);
  mb.sphere(hx, y + 2.32, hz, 0.30, C.hat, 0, -1, 0.62); // domed crown
  const [bx2, bz2] = at(0.66, 0.1);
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

// v6.5 ignition-spike fix: every lit/unlit variant is built ONCE at load
// (route x11 by lit-lamp count, tower/lamp/village x2 each). Igniting
// then only swaps which prebuilt mesh is drawn — zero rebuild, zero GPU
// re-upload on the ignition frame (was ~60-80 ms CPU + 4.4 MB upload,
// max frame 66.7 ms on the RX 570). Colliders/smoke/house spots are
// collected on the first variant of each entity only (snapshot-truncate
// after later variants, which re-push identical entries).
export function buildLitParts() {
  SMOKE_SPOTS.length = 0;
  HOUSE_SPOTS.length = 0;
  LIT_COLLIDERS.length = 0;
  colliderSink = LIT_COLLIDERS;
  const variant = (buildFn) => {
    const snap = [SMOKE_SPOTS.length, HOUSE_SPOTS.length, LIT_COLLIDERS.length];
    const mb = new MeshBuilder();
    buildFn(mb);
    return { mb, snap };
  };
  const pair = (buildFn) => {
    const a = variant((mb) => buildFn(mb, false));
    const b = variant((mb) => buildFn(mb, true));
    // Second variant re-pushed the same colliders/spots: truncate them.
    SMOKE_SPOTS.length = b.snap[0];
    HOUSE_SPOTS.length = b.snap[1];
    LIT_COLLIDERS.length = b.snap[2];
    return [a.mb, b.mb];
  };
  const route = [];
  for (let n = 0; n <= 10; n++) {
    const mb = new MeshBuilder();
    buildRoute(mb, n);
    route.push(mb);
  }
  const towers = TOWERS.map((t) => pair((mb, lit) => buildTower(mb, t, lit)));
  const lamps = LAMPS.map((l) => pair((mb, lit) => buildLamp(mb, l, lit)));
  const villages = VILLAGES.map((v) => pair(
    (mb, lit) => buildVillage(mb, v, lit, 0)));
  return { route, towers, lamps, villages };
}
export function buildWorld(state) {
  const a = buildStaticWorld();
  const b = buildLitWorld(state);
  a.builder.data.push(...b.builder.data);
  a.builder.count += b.builder.count;
  return { builder: a.builder, towerTops: b.towerTops };
}

export { C };
