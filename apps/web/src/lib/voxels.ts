export type VoxMap = Map<string, number>;
export type Preset = "island" | "robot" | "rack" | "site";

export const vkey = (x: number, y: number, z: number) => `${x},${y},${z}`;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Col = number | ((x: number, y: number, z: number) => number);
function box(m: VoxMap, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col) {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) m.set(vkey(x, y, z), typeof c === "function" ? c(x, y, z) : c);
}
function ball(m: VoxMap, cx: number, cy: number, cz: number, r: number, c: Col) {
  const R = Math.ceil(r);
  for (let x = -R; x <= R; x++) for (let y = -R; y <= R; y++) for (let z = -R; z <= R; z++) {
    if (x * x + y * y + z * z <= r * r) { const X = cx + x, Y = cy + y, Z = cz + z; m.set(vkey(X, Y, Z), typeof c === "function" ? c(X, Y, Z) : c); }
  }
}

const C = { grass: [0x5fae45, 0x58a33f], dirt: 0x8a5a3a, stone: [0x77777e, 0x6c6c74], water: 0x3ba7ff, wood: 0x6b4423, leaf: [0x2f7d3a, 0x3a9146, 0x2a6e33], plank: 0xd9c7a0, roof: 0xb5452f, cream: 0xe9e4d4, ink: 0x1f2328, orange: 0xff7a1a, blue: 0x3b6cff, grey: 0xa8a8ad, white: 0xf5f5f5 };

function island(seed: number): VoxMap {
  const m: VoxMap = new Map(), r = rng(seed), R = 9;
  for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) {
    const d = Math.hypot(x, z) + (r() - 0.5) * 1.3;
    if (d > R) continue;
    const depth = Math.max(1, Math.round((R - d) * 0.85) + (r() < 0.3 ? 1 : 0));
    m.set(vkey(x, 0, z), C.grass[(x + z) & 1]);
    for (let y = -1; y >= -depth; y--) m.set(vkey(x, y, z), y >= -2 ? C.dirt : C.stone[r() < 0.5 ? 0 : 1]);
  }
  for (let x = 1; x <= 7; x++) for (let z = 0; z <= 6; z++) if (Math.hypot(x - 4, z - 3) < 2.3 && m.has(vkey(x, 0, z))) m.set(vkey(x, 0, z), C.water);
  // tree
  for (let y = 1; y <= 4; y++) m.set(vkey(1, y, -5), C.wood);
  ball(m, 1, 6, -5, 2.4, () => C.leaf[Math.floor(r() * 3)]);
  // house
  box(m, -6, 1, -3, -3, 3, 0, C.plank);
  box(m, -7, 4, -4, -2, 4, 1, C.roof); box(m, -6, 5, -3, -3, 5, 0, C.roof); box(m, -5, 6, -2, -4, 6, -1, C.roof);
  box(m, -5, 1, 0, -4, 2, 0, C.wood);
  m.set(vkey(-7, 1, 1), 0xffb347); m.set(vkey(-2, 1, 1), 0xffb347);
  // flowers
  const fl = [0xf48fb1, 0xffffff, 0xf2c744];
  for (let i = 0; i < 14; i++) { const x = Math.round((r() - 0.5) * 14), z = Math.round((r() - 0.5) * 14), k = vkey(x, 0, z); if (m.get(k) === C.grass[0] || m.get(k) === C.grass[1]) { if (!m.has(vkey(x, 1, z))) m.set(vkey(x, 1, z), fl[i % 3]); } }
  return m;
}

function robot(): VoxMap {
  const m: VoxMap = new Map();
  box(m, -3, 0, -2, 3, 5, 2, C.cream); box(m, -1, 2, 3, 1, 4, 3, C.orange); box(m, -1, 2, 2, 1, 4, 2, C.cream);
  box(m, -3, 6, -2, 3, 10, 2, C.grey);
  box(m, -2, 8, 2, -1, 9, 2, C.orange); box(m, 1, 8, 2, 2, 9, 2, C.orange); box(m, -1, 6, 2, 1, 6, 2, 0x555560);
  box(m, 0, 11, 0, 0, 12, 0, C.grey); m.set(vkey(0, 13, 0), C.orange);
  box(m, -5, 1, -1, -4, 4, 1, C.grey); box(m, 4, 1, -1, 5, 4, 1, C.grey);
  box(m, -3, -4, -1, -1, -1, 1, 0x5a5a62); box(m, 1, -4, -1, 3, -1, 1, 0x5a5a62);
  box(m, -4, -5, -2, 0, -5, 2, C.ink); box(m, 0, -5, -2, 4, -5, 2, C.ink);
  box(m, 7, 7, 0, 14, 11, 0, 0xf3efe0); box(m, 6, 6, 0, 8, 6, 0, 0xf3efe0);
  for (const x of [9, 11, 13]) m.set(vkey(x, 9, 1), 0x555560);
  return m;
}

function rack(): VoxMap {
  const m: VoxMap = new Map();
  box(m, -8, -2, -6, 8, -1, 6, 0x2a2a30);
  for (const y of [0, 3, 6]) {
    box(m, -6, y, -4, 6, y + 2, 4, C.cream);
    box(m, -6, y + 2, -4, 6, y + 2, 4, 0xd9d3bf);
    for (let i = 0; i < 4; i++) m.set(vkey(-5 + i * 2, y + 1, 5), i === 0 ? C.orange : 0x6a6a72);
    box(m, 1, y + 1, 5, 5, y + 1, 5, 0x2a2a30);
  }
  ball(m, -3, 12, 0, 2.6, C.white); ball(m, 1, 13, 0, 3.2, C.white); ball(m, 5, 12, 0, 2.6, C.white);
  box(m, -9, 0, 0, -9, 10, 0, C.orange); box(m, 9, 0, 0, 9, 10, 0, 0x8a8a92);
  return m;
}

function site(): VoxMap {
  const m: VoxMap = new Map();
  box(m, -9, -6, 0, 9, 6, 1, 0xf1efe8);
  box(m, -9, 5, 0, 9, 6, 1, 0xd9d5c8);
  m.set(vkey(-8, 5, 2), 0xff5f57); m.set(vkey(-6, 5, 2), 0xfebc2e); m.set(vkey(-4, 5, 2), 0x28c840);
  box(m, -7, 2, 2, 1, 3, 2, C.ink);
  box(m, -7, 0, 2, -1, 0, 2, 0x9a9aa3); box(m, -7, -1, 2, -3, -1, 2, 0x9a9aa3);
  box(m, -7, -4, 2, -3, -3, 2, C.orange);
  box(m, 3, -4, 2, 7, 3, 2, C.blue);
  ball(m, 6, 2, 3, 1.2, 0xf2c744);
  box(m, 3, -4, 3, 7, -3, 3, 0x2f55d4);
  box(m, -9, -9, -1, 9, -8, 3, 0x2a2a30);
  return m;
}

export function buildPreset(p: Preset, seed = 1): VoxMap {
  return p === "robot" ? robot() : p === "rack" ? rack() : p === "site" ? site() : island(seed);
}

export const PALETTE = [0x5fae45, 0x8a5a3a, 0x77777e, 0xe9e4d4, 0xff7a1a, 0x3b6cff, 0xef5b52, 0xf2c744, 0xb26bff, 0x1f2328];
export const BOUNDS = { x: 16, ymin: -12, ymax: 18, z: 16 };
