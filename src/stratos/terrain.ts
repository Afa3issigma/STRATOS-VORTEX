export type Biome =
  | "Alpine Fjords"
  | "Coastal Megacity"
  | "Red Canyon"
  | "Archipelago"
  | "Volcanic Caldera"
  | "Glacial Icefield"
  | "Emerald Rainforest"
  | "Salt Flats"
  | "Highland Moor"
  | "Neon Industrial";

const BIOMES: Biome[] = [
  "Alpine Fjords",
  "Coastal Megacity",
  "Red Canyon",
  "Archipelago",
  "Volcanic Caldera",
  "Glacial Icefield",
  "Emerald Rainforest",
  "Salt Flats",
  "Highland Moor",
  "Neon Industrial",
];

export function hash(ix: number, iz: number) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function vnoise(x: number, z: number) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridged(x: number, z: number) {
  let freq = 1;
  let amp = 0.62;
  let weight = 1;
  let sum = 0;
  for (let i = 0; i < 6; i++) {
    let n = vnoise(x * freq, z * freq) * 2 - 1;
    n = 1 - Math.abs(n);
    n *= n;
    n *= weight;
    weight = Math.min(1, Math.max(0, n * 2.15));
    sum += n * amp;
    freq *= 2.17;
    amp *= 0.48;
  }
  return sum;
}

function smooth(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

export function biomeIndex(x: number, z: number) {
  const t = vnoise(x * 0.00009, z * 0.00009);
  const m = vnoise(x * 0.00009 + 19.2, z * 0.00009 - 7.4);
  const i = Math.floor(Math.min(0.999, t * 0.62 + m * 0.38) * BIOMES.length);
  return i;
}

export function biomeAt(x: number, z: number): Biome {
  const dx = (x - 200) / 1400;
  const dz = (z - 320) / 1400;
  if (dx * dx + dz * dz < 1) return "Alpine Fjords";
  return BIOMES[biomeIndex(x, z)];
}

function legacyHeight(x: number, z: number) {
  const warp = vnoise(x * 0.00032, z * 0.00032);
  const warp2 = vnoise(x * 0.00032 + 5.1, z * 0.00032 - 2.4);
  const wx = x * 0.00125 + warp * 2.8;
  const wz = z * 0.00125 + warp2 * 2.8;
  let n = Math.pow(Math.max(0, ridged(wx, wz)), 1.55);
  const r = Math.hypot(x, z) / 1690;
  let mask = smooth(1.04 - r);
  mask = Math.max(mask, Math.exp(-((x + 820) ** 2 + (z - 480) ** 2) / (300 * 300)) * 0.88);
  let h = (n * 1.45 - 0.06) * mask * 290;
  const gorge = Math.abs(vnoise(x * 0.0024 + 19, z * 0.0024) * 2 - 1);
  if (gorge < 0.07 && h > 24) h *= 0.15 + (gorge / 0.07) * 0.85;
  const shore = (x0: number, x1: number, z0: number, z1: number) =>
    smooth((x - x0) / 36) * (1 - smooth((x - x1) / 36)) * smooth((z - z0) / 28) * (1 - smooth((z - z1) / 28));
  const pad = Math.max(shore(120, 500, 310, 410), shore(120, 500, 90, 220));
  if (pad > 0.02) h = h * (1 - pad) + 4 * pad;
  const across = Math.exp(-((z - 268) ** 2) / (32 * 32));
  const along = smooth((x - 20) / 30) * (1 - smooth((x - 540) / 50));
  h *= 1 - across * along * 0.985;
  const runway = Math.exp(-((x - 190) ** 2) / (28 * 28)) * smooth((z - 280) / 20) * (1 - smooth((z - 470) / 20));
  if (runway > 0.2) h = h * (1 - runway) + 3.4 * runway;
  return h;
}

function farHeight(x: number, z: number) {
  const warp = vnoise(x * 0.00022, z * 0.00022);
  const wx = x * 0.0011 + warp * 3.2;
  const wz = z * 0.0011 + vnoise(x * 0.00022 + 4, z * 0.00022) * 3.2;
  const ridge = Math.pow(Math.max(0, ridged(wx, wz)), 1.45);
  const i = biomeIndex(x, z);
  const dunes = Math.abs(Math.sin(x * 0.01 + vnoise(x * 0.002, z * 0.002) * 4)) * 8;
  let h = ridge * 160;
  if (i === 1) h = 4 + ridge * 18;
  else if (i === 2) h = 30 + Math.round(ridge * 7) * 12;
  else if (i === 3) h = ridge > 0.34 ? (ridge - 0.28) * 90 : 0;
  else if (i === 4) h = ridge * 220;
  else if (i === 5) h = 40 + ridge * 50;
  else if (i === 6) h = 20 + ridge * 130;
  else if (i === 7) h = dunes + ridge * 6;
  else if (i === 8) h = 16 + ridge * 70;
  else if (i === 9) h = 3 + ridge * 14;
  else h = ridge * 250;
  const channel = Math.abs(vnoise(x * 0.0016 + i, z * 0.0016) * 2 - 1);
  if (channel < 0.05 && h > 8 && i !== 5 && i !== 7) h *= 0.2;
  return h;
}

/** Single elevation query for meshes, props, radar, and collision. */
export function getTerrainHeight(x: number, z: number) {
  const dx = (x - 200) / 1500;
  const dz = (z - 320) / 1500;
  const spawn = Math.exp(-(dx * dx + dz * dz));
  const h = legacyHeight(x, z) * spawn + farHeight(x, z) * (1 - spawn);
  return h < 0.35 ? 0 : h;
}

export function slopeAt(x: number, z: number) {
  const e = 6;
  return Math.hypot(getTerrainHeight(x + e, z) - getTerrainHeight(x - e, z), getTerrainHeight(x, z + e) - getTerrainHeight(x, z - e)) / (e * 2);
}

export function cloudDensity(x: number, y: number, z: number, time: number) {
  if (y < 170 || y > 540) return 0;
  const n = vnoise(x * 0.0016 + time * 0.004, z * 0.0016);
  const band = 1 - Math.abs(y - 320) / 180;
  return Math.max(0, (n - 0.52) * 3.2) * Math.max(0, band);
}
