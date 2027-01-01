// Coordinates in metres along the rural road network. Both the terrain shader
// and the buildings use this grid, so the streets continue across tile edges.
export const ROAD_X = 366;
export const ROAD_Z = 492;

export function district(x: number, z: number) {
  const u = x + z * 0.21 + 33 * Math.sin(z / 116) + 19 * Math.sin((x - z) / 78) + 97;
  const v = z - x * 0.21 + 45 * Math.sin(x / 155) + 8 * Math.cos((x + z) / 71) + 64;
  return { u, v };
}

export function roadDistance(u: number, v: number) {
  return Math.min(Math.abs(u - ROAD_X * Math.round(u / ROAD_X)), Math.abs(v - ROAD_Z * Math.round(v / ROAD_Z)));
}

export function nearHarbor(x: number, z: number) {
  return x > 112 && x < 526 && z > 90 && z < 445;
}
