// The valley of LANTERNWARD: 400 x 260 metres of dusk, three beacon towers,
// ten stone lamps and two lit villages along one golden route.
export const VALLEY = { xMin: -200, xMax: 200, zMin: -130, zMax: 130, waterY: 2 };
export const START = { x: -145, z: 55, heading: 1.95 };

export const TOWERS = [
  { id: 'T1', name: '西麓灯台', x: -75, z: -15, baseY: 22, height: 14 },
  { id: 'T2', name: '溪口古塔', x: 15, z: 30, baseY: 16, height: 16 },
  { id: 'T3', name: '青崖主塔', x: 125, z: -45, baseY: 31, height: 22 },
];

export const LAMPS = [
  { id: 'L1', x: -122, z: 38 }, { id: 'L2', x: -102, z: 16 },
  { id: 'L3', x: -88, z: -2 }, { id: 'L4', x: -48, z: -2 },
  { id: 'L5', x: -22, z: 10 }, { id: 'L6', x: -2, z: 22 },
  { id: 'L7', x: 42, z: 18 }, { id: 'L8', x: 68, z: 2 },
  { id: 'L9', x: 92, z: -16 }, { id: 'L10', x: 110, z: -32 },
];

export const VILLAGES = [
  { id: 'V1', name: '石坂村', x: -110, z: 40, houses: 6, seed: 11 },
  { id: 'V2', name: '渡口集', x: 0, z: 38, houses: 7, seed: 23 },
  { id: 'V3', name: '松崖居', x: 74, z: 60, houses: 4, seed: 37 }, // z=60: clear of the river bend (was in the channel)
];

// The pilgrim route the minimap dashes along: start, lamps and towers in order.
export const ROUTE = [
  [START.x, START.z], [-122, 38], [-110, 40], [-102, 16], [-88, -2],
  [-75, -15], [-48, -2], [-22, 10], [-2, 22], [0, 38], [15, 30],
  [42, 18], [68, 2], [92, -16], [110, -32], [125, -45],
];

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// River centre line wandering down the valley floor.
export function riverZ(x) {
  return 34 * Math.sin(x * 0.011 + 0.6) + 12 * Math.sin(x * 0.027);
}

const PADS = [
  ...TOWERS.map((t) => ({ x: t.x, z: t.z, y: t.baseY, r: t.id === 'T3' ? 40 : 44 })),
  ...VILLAGES.map((v) => ({ x: v.x, z: v.z, y: v.id === 'V3' ? 20 : 12, r: 34 })),
  { x: START.x, z: START.z, y: 12, r: 22 },
];

// Natural (pre-pad) river bed profile along the centre line. The pads used
// to fill the channel flat (bridge over dry ground, water buried); the bed
// is carved back through them below so the river actually flows.
function naturalHeight(x, z) {
  const edge = Math.pow(Math.abs(z) / 130, 2.2) * 52
    + Math.pow(Math.max(0, Math.abs(x) - 150) / 50, 2) * 30;
  const hills = 5.5 * Math.sin(x * 0.021 + 1.7) * Math.cos(z * 0.017)
    + 3.2 * Math.sin(x * 0.047 - z * 0.031)
    + 1.6 * Math.sin(x * 0.11 + z * 0.09)
    + 0.55 * Math.sin(x * 0.23 - z * 0.19 + 2.1)
    + 0.28 * Math.sin(x * 0.51 + z * 0.43)
    + 0.13 * Math.sin(x * 1.07 - z * 0.89 + 0.7);
  return 7 + edge + hills;
}
export function riverBedY(x) {
  return naturalHeight(x, riverZ(x)) - 6.5;
}
// Smoothed stepped-pool surface: never below the old 4.4 m datum, riding
// ~0.55 m over the bed where the channel climbs (mountain-stream terraces).
const WATER_PROFILE = [];
for (let x = -204; x <= 204; x += 4) {
  // No absolute floor: the old 4.4 m datum floated the sheet up to 11 m
  // above deep reaches (saturated-blue cliff, empty underneath -- Hao
  // photo). The surface now rides the natural bed everywhere.
  WATER_PROFILE.push(riverBedY(x) + 0.85);
}
for (let pass = 0; pass < 3; pass++) {
  for (let i = 1; i < WATER_PROFILE.length - 1; i++) {
    WATER_PROFILE[i] = (WATER_PROFILE[i - 1] + WATER_PROFILE[i] * 2
      + WATER_PROFILE[i + 1]) / 4;
  }
}
export function waterYAt(x) {
  const f = Math.min(WATER_PROFILE.length - 1.001,
    Math.max(0, (x + 204) / 4));
  const i = Math.floor(f);
  return WATER_PROFILE[i] * (1 - (f - i)) + WATER_PROFILE[i + 1] * (f - i);
}

// Deterministic height field: a cold valley bowl with a river cut through it,
// flattened pads under every landmark so towers sit level.
export function terrainHeight(x, z) {
  const edge = Math.pow(Math.abs(z) / 130, 2.2) * 52
    + Math.pow(Math.max(0, Math.abs(x) - 150) / 50, 2) * 30;
  const hills = 5.5 * Math.sin(x * 0.021 + 1.7) * Math.cos(z * 0.017)
    + 3.2 * Math.sin(x * 0.047 - z * 0.031)
    + 1.6 * Math.sin(x * 0.11 + z * 0.09)
    + 0.55 * Math.sin(x * 0.23 - z * 0.19 + 2.1)
    + 0.28 * Math.sin(x * 0.51 + z * 0.43)
    + 0.13 * Math.sin(x * 1.07 - z * 0.89 + 0.7);
  let h = 7 + edge + hills;
  const riverDist = Math.abs(z - riverZ(x));
  h -= 6.5 * (1 - smoothstep(0, 17, riverDist));
  for (const pad of PADS) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    const w = 1 - smoothstep(pad.r * 0.35, pad.r, d);
    h = h * (1 - w) + pad.y * w;
  }
  // Re-carve the river channel through the pads: bed at the natural
  // profile, banks rising ~5.8 m at 11 m out. Protected near towers and
  // village centres so landmarks keep their footing; the bridge gorge
  // (between V2 and T2) is carved in full so water flows under the arch.
  if (riverDist < 13) {
    const channel = riverBedY(x) + Math.pow(riverDist, 1.65) * 0.13;
    // Guard only the landmark cores (tower/village islands); the old
    // 10-24 m guard left the bridge gorge filled to pad height, so the
    // river vanished under the arch (Hao: 桥下空).
    let guard = 1;
    for (const p of [...TOWERS, ...VILLAGES]) {
      const d = Math.hypot(x - p.x, z - p.z);
      guard = Math.min(guard, 0.06 + 0.94 * smoothstep(7, 16, d));
    }
    const w = (1 - smoothstep(8, 13, riverDist)) * guard;
    if (channel < h) h = h * (1 - w) + channel * w;
  }
  return h;
}

export function routePoint(t) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < ROUTE.length - 1; i++) {
    const len = Math.hypot(ROUTE[i + 1][0] - ROUTE[i][0], ROUTE[i + 1][1] - ROUTE[i][1]);
    segs.push(len); total += len;
  }
  let want = t * total;
  for (let i = 0; i < segs.length; i++) {
    if (want <= segs[i] || i === segs.length - 1) {
      const f = segs[i] === 0 ? 0 : want / segs[i];
      return [
        ROUTE[i][0] + (ROUTE[i + 1][0] - ROUTE[i][0]) * f,
        ROUTE[i][1] + (ROUTE[i + 1][1] - ROUTE[i][1]) * f,
      ];
    }
    want -= segs[i];
  }
  return ROUTE[ROUTE.length - 1];
}

// Stone arch bridge beside T2. Deck height is walkable ground: the board
// rides the arch instead of clipping through it at terrain height.
export const BRIDGE = { cx: -6, cz: 21, yaw: 0.85, halfLen: 15, halfWid: 2.3 };
export function bridgeDeckY(x, z) {
  const cos = Math.cos(BRIDGE.yaw), sin = Math.sin(BRIDGE.yaw);
  const dx = x - BRIDGE.cx, dz = z - BRIDGE.cz;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  if (Math.abs(lx) > BRIDGE.halfLen || Math.abs(lz) > BRIDGE.halfWid) return -Infinity;
  const t = lx / BRIDGE.halfLen;
  return 11.5 + (1 - t * t) * 4.6 + 0.45; // deck top surface
}
export function groundHeight(x, z) {
  return Math.max(terrainHeight(x, z), bridgeDeckY(x, z));
}
// Stateful bridge layer: the deck only carries the traveller who stepped
// onto it from a bridge end (previous ground near deck height) or is
// already on it. Passing UNDER the arch keeps terrain height — the old
// unconditional max() snapped Hao from the riverbed onto the deck.
export function bridgeGroundY(x, z, prevY, onBridge) {
  const deck = bridgeDeckY(x, z);
  const terr = terrainHeight(x, z);
  if (!Number.isFinite(deck)) return { y: terr, onBridge: false };
  const steppedOn = onBridge
    || (prevY >= deck - 1.7 && prevY <= deck + 2.6);
  return steppedOn
    ? { y: Math.max(deck, terr), onBridge: true }
    : { y: terr, onBridge: false };
}
