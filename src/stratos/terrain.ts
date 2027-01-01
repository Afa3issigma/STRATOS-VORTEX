export type Biome =
  | Region["name"]
  | "Green Valley"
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

// The four flight starts also exist in the continuous world. Their coordinates
// define the origin of the landforms, planting and shader blends.
export const regions = [
  { name: "Copper Mesas", x: 8100, z: 4400, altitude: 292 },
  { name: "Boreal Lakes", x: -7900, z: 4100, altitude: 232 },
  { name: "Glacier Range", x: 280, z: -7700, altitude: 390 },
  { name: "Autumn Vale", x: 280, z: 13400, altitude: 238 },
] as const;
export type Region = (typeof regions)[number];

export function regionAt(x: number, z: number) {
  const r = x > 4080 ? regions[0] : x < -3880 ? regions[1] : z < -3600 ? regions[2] : z > 9300 ? regions[3] : undefined;
  if (!r || Math.abs(x - r.x) > 3950 || Math.abs(z - r.z) > 3950) return;
  return r;
}
export function influence(r: Region, x: number, z: number) {
  const radius = Math.hypot(x - r.x, z - r.z);
  if (radius < 2440) return 1;
  if (radius > 3950) return 0;
  return smooth((3440 + 490 * vnoise(x / 690, z / 680) - radius) / 1000);
}

export function regionColors(x: number, z: number, values: Float32Array, index: number) {
  const r = regionAt(x, z);
  if (r) values[4 * index + regions.indexOf(r)] = influence(r, x, z);
}

function landform(region: Region, x: number, z: number) {
  const dx = x - region.x,
    dz = z - region.z;
  const detail = vnoise(x / 96, z / 103) - 0.5;
  const hills = vnoise(x / 436 + 2, z / 501);
  const drainage = dx - 114 * Math.sin(dz / 310) - 52 * Math.sin(dz / 163);
  const side = smooth((Math.abs(drainage) - 88) / 470);
  switch (region.name) {
    case "Copper Mesas": {
      const n = vnoise(x / 490 + 0.7, z / 437) + 0.13 * vnoise(x / 162, z / 188) + detail * 0.05;
      // Interrupted ledges, broad flat caps and a dry wash between the mesas.
      const mesa = 50 * smooth((n - 0.33) / 0.29) + 106 * smooth((n - 0.52) / 0.045) + 58 * smooth((n - 0.69) / 0.034);
      return 29 + detail * 5 + 18 * hills + side * mesa - 8 * Math.exp(-((drainage / 46) ** 2));
    }
    case "Boreal Lakes": {
      const lake = vnoise(x / 580, z / 665) * 0.68 + vnoise(x / 230, z / 279) * 0.32 + detail * 0.09;
      return (lake - 0.43) * 152 + 72 * side * hills - 28 * Math.exp(-((drainage / 107) ** 2));
    }
    case "Glacier Range": {
      const wall = ridged(x / 930, z / 1360);
      return 137 + 55 * hills + 18 * detail + side * (220 + 520 * wall + 162 * hills);
    }
    case "Autumn Vale": {
      const river = Math.abs(drainage - 163);
      return -9 + smooth((river - 16) / 68) * (23 + river * 0.013 + 67 * hills + detail * 9 + side * 83);
    }
  }
}

export function biomeIndex(x: number, z: number) {
  const t = vnoise(x * 0.00009, z * 0.00009);
  const m = vnoise(x * 0.00009 + 19.2, z * 0.00009 - 7.4);
  const i = Math.floor(Math.min(0.999, t * 0.62 + m * 0.38) * BIOMES.length);
  return i;
}

export function biomeAt(x: number, z: number): Biome {
  const r = regionAt(x, z);
  if (r && influence(r, x, z) > 0.5) return r.name;
  if (Math.abs(x - 265) < 550 && z > -330 && z < 455) return "Coastal Megacity";
  if (valleyWeight(x, z) > 0.5) return "Green Valley";
  const dx = (x - 200) / 1400;
  const dz = (z - 320) / 1400;
  if (dx * dx + dz * dz < 1) return "Alpine Fjords";
  return BIOMES[biomeIndex(x, z)];
}

export const runway = { x: 280, z: 4500, width: 45, length: 1400, altitude: 54 };

export function runwayDistance(x: number, z: number) {
  return Math.max(Math.abs(x - runway.x) - runway.width / 2, Math.abs(z - runway.z) - runway.length / 2);
}

export function valleyWeight(x: number, z: number) {
  return smooth((3600 - Math.abs(z - 5600)) / 1200) * smooth((4200 - Math.abs(x - runway.x)) / 1400);
}

// Rolling pasture between two irregular wooded ridgelines. The apron and
// both thresholds are part of the height field used for wheels and radar.
function valleyHeight(x: number, z: number) {
  const dx = Math.abs(x - runway.x + 125 * Math.sin(z / 340));
  const hills = vnoise(x / 410 + 4, z / 470) * 67 + vnoise(x / 173, z / 161) * 18;
  const ridge = smooth((dx - 160) / 650) * (40 + 110 * vnoise(x / 640, z / 860));
  return runway.altitude + smooth((runwayDistance(x, z) - 60) / 280) * (ridge + hills - 31);
}

// Signed elevation keeps the seabed below the waves. Flight uses sea level.
export function elevation(x: number, z: number): number {
  const r = regionAt(x, z);
  const w = r ? influence(r, x, z) : 0;
  if (r && w === 1) return landform(r, x, z);
  const base = mainland(x, z);
  return r && w ? base + w * (landform(r, x, z) - base) : base;
}

function mainland(x: number, z: number) {
  const weight = valleyWeight(x, z);
  if (weight === 1) return valleyHeight(x, z);
  const u = x + 205 * (vnoise(x / 490 + 11, z / 490) - 0.5);
  const v = z + 185 * (vnoise(x / 510, z / 510 - 5) - 0.5);
  const shelf = vnoise(u / 970 + 3.7, v / 970 - 2.2);
  const relief = ridged((u + v * 0.32) / 640, (v - u * 0.32) / 880);
  const detail = vnoise(u / 105, v / 105) - 0.5;
  // Two broken mountain chains frame a sheltered basin and an outlet to sea.
  const radius = Math.hypot((u - 220) / 920, (v - 180) / 800);
  const rim = Math.exp(-((radius - 1.23) ** 2) * 5.5);
  const inlet = smooth((v - 350) / 650) * (1 - smooth((v - 1450) / 800)) * (1 - smooth(Math.abs(u - 240) / 460));
  // Break up open ocean with smaller headlands between the main ridges.
  const headlands = vnoise(u / 355 + 17, v / 355 - 6);
  const land = shelf * 0.62 + headlands * 0.38 + rim * 0.33 - inlet * 0.51 - 0.365;
  const coast = smooth((radius - 0.38) / 0.56);
  const mountain = 36 + 435 * relief + 95 * shelf;
  // Low rolling foothills around the city leave room for the gate course.
  const islands = 70 * vnoise(u / 255 + 9, v / 230) + 20 * detail - 17;
  const basin = islands * (1 - coast) + (land * 105 + smooth(land / 0.52) * mountain + detail * 22) * coast;
  // Flat quays flank the channel. Blend into irregular beaches beyond the docks.
  const dx = Math.abs(x - 320);
  const dz = Math.abs(z - 268);
  const harbor = (1 - smooth((dx - 193) / 83)) * (1 - smooth((dz - 170) / 77));
  const quay = -12 + 16 * smooth((dz - 24) / 16);
  // Extend the shipping channel into a winding estuary on both sides.
  const beyond = Math.max(0, dx - 193);
  const river = Math.abs(z - 268 - 54 * Math.sin(beyond / 115) * smooth(beyond / 130));
  const channel = (1 - smooth((river - 36) / 62)) * (1 - smooth((beyond - 275) / 220));
  const banks = basin - Math.max(0, basin + 11) * channel;
  let landscape = banks + (quay - banks) * harbor;
  let terrace = 0;
  // A gently rising terrace behind the northern quay carries the old town.
  if (z < 110 && z > -530 && x > -590 && x < 1010) {
    terrace = smooth((110 - z) / 104) * smooth((z + 530) / 195) * smooth((x + 590) / 205) * smooth((1010 - x) / 220);
    const hill = 15 + Math.max(0, 104 - z) * 0.035 + headlands * 5 + detail * 2;
    landscape += terrace * (hill - landscape);
  }

  if (weight > 0) return landscape + weight * (valleyHeight(x, z) - landscape);

  // A glacial pass links the harbor approach to the northern lowlands.
  // Carve only the raised terrain, preserving the natural shoreline.
  if (z >= 40 || z <= -2750 || Math.abs(x - 280) > 630) return landscape;
  const pass = smooth((40 - z) / 310) * smooth((z + 2750) / 580);
  const stream = 280 + 82 * Math.sin(z / 196) + 28 * Math.cos(z / 73);
  const offset = Math.abs(x - stream);
  const valley = 1 - smooth((offset - 128) / (305 + 94 * headlands));
  const floor = -7 + smooth((offset - 11) / 88) * (28 + headlands * 54 + detail * 13);
  return landscape - (1 - terrace) * pass * valley * Math.max(0, landscape - floor);
}

export function getTerrainHeight(x: number, z: number) {
  return Math.max(0, elevation(x, z));
}

export function slopeAt(x: number, z: number) {
  const e = 6;
  return (
    Math.hypot(
      getTerrainHeight(x + e, z) - getTerrainHeight(x - e, z),
      getTerrainHeight(x, z + e) - getTerrainHeight(x, z - e),
    ) /
    (e * 2)
  );
}

export function cloudDensity(x: number, y: number, z: number, time: number) {
  if (y < 170 || y > 540) return 0;
  const n = vnoise(x * 0.0016 + time * 0.004, z * 0.0016);
  const band = 1 - Math.abs(y - 320) / 180;
  return Math.max(0, (n - 0.52) * 3.2) * Math.max(0, band);
}
