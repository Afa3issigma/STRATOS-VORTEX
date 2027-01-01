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

// Signed elevation keeps the seabed below the waves. Flight uses sea level.
export function elevation(x: number, z: number) {
  const u = x + 205 * (vnoise(x / 490 + 11, z / 490) - 0.5);
  const v = z + 185 * (vnoise(x / 510, z / 510 - 5) - 0.5);
  const shelf = vnoise(u / 970 + 3.7, v / 970 - 2.2);
  const relief = ridged((u + v * 0.32) / 640, (v - u * 0.32) / 880);
  const detail = vnoise(u / 105, v / 105) - 0.5;
  // Two broken mountain chains frame a sheltered basin and an outlet to sea.
  const radius = Math.hypot((u - 220) / 920, (v - 180) / 800);
  const rim = Math.exp(-((radius - 1.23) ** 2) * 5.5);
  const inlet = smooth((v - 350) / 650) * (1 - smooth(Math.abs(u - 240) / 460));
  const land = shelf * 0.84 + rim * 0.54 - inlet * 0.65 - 0.5;
  const coast = smooth((radius - 0.38) / 0.56);
  const mountain = 36 + 435 * relief + 95 * shelf;
  const islands = 54 * vnoise(u / 255 + 9, v / 230) + 12 * detail - 37;
  const basin = islands * (1 - coast) + (land * 105 + smooth(land / 0.52) * mountain + detail * 22) * coast;
  // Flat quays flank the channel. Blend into irregular beaches beyond the docks.
  const dx = Math.abs(x - 320);
  const dz = Math.abs(z - 268);
  const harbor = (1 - smooth((dx - 193) / 83)) * (1 - smooth((dz - 170) / 77));
  const quay = -12 + 16 * smooth((dz - 24) / 16);
  return basin + (quay - basin) * harbor;
}

export function getTerrainHeight(x: number, z: number) {
  return Math.max(0, elevation(x, z));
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
