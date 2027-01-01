import { CatmullRomCurve3, Vector3 } from "three";
import { elevation, hash, runwayDistance, slopeAt } from "./terrain.ts";
import { nearHarbor } from "./countryside.ts";

type Point = [number, number];
export const houseTypes = ["Cottage", "Villa", "Barn", "Lodge", "Terrace", "Brick", "Court", "Shop"] as const;
type Road = { points: Point[]; width: number; urban: boolean; minX: number; maxX: number; minZ: number; maxZ: number };
export type Lot = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  shade: number;
  type: number;
  front: Point;
  radius: number;
};
export type Plan = { roads: Road[]; lots: Lot[] };

function street(plan: Plan, anchors: Point[], width: number, urban = false) {
  const curve = new CatmullRomCurve3(anchors.map(([x, z]) => new Vector3(x, 0, z)));
  const points: Point[] = curve.getSpacedPoints(Math.ceil(curve.getLength() / 5)).map((p) => [p.x, p.z]);
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  plan.roads.push({
    points,
    width,
    urban,
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  });
}

// Segments and existing lots share a spatial index. A corner plot must fit
// beside both streets, and a lot on a tile edge still reserves its far side.
function subdivide(plan: Plan) {
  const cells = new Map<string, { roads: Point[]; lots: Lot[] }>();
  function cell(x: number, z: number) {
    const key = Math.floor(x / 32) + ":" + Math.floor(z / 32);
    let c = cells.get(key);
    if (!c) {
      c = { roads: [], lots: [] };
      cells.set(key, c);
    }
    return c;
  }
  for (const road of plan.roads) for (const p of road.points) cell(...p).roads.push(p);
  function clear(x: number, z: number, radius: number) {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const c = cell(x + i * 32, z + j * 32);
        if (c.roads.some(([u, v]) => (x - u) ** 2 + (z - v) ** 2 < (radius + 5.6) ** 2)) return false;
        if (c.lots.some((l) => (x - l.x) ** 2 + (z - l.z) ** 2 < (radius + l.radius + 1.2) ** 2)) return false;
      }
    return true;
  }
  for (const road of plan.roads) {
    const { points, urban } = road;
    for (const side of [-1, 1]) {
      let gap = 12;
      for (let i = 1; i < points.length - 1; i++) {
        const [u, v] = points[i];
        gap -= Math.hypot(u - points[i - 1][0], v - points[i - 1][1]);
        if (gap > 0) continue;
        const n = hash(u, v + side * 803),
          b = hash(v, u + side * 197);
        gap = urban ? 19 + 7 * n : 22 + 12 * n;
        // Low-density country lanes, clustered village streets, then perimeter blocks.
        if (n < (urban ? 0.06 : road.width > 7 ? 0.84 : 0.19)) continue;
        const center = urban && Math.hypot((u - 274) * 0.54, v - 78) < 205;
        const type = urban
          ? (center ? [4, 5, 5, 6, 7] : [0, 1, 3, 4, 5, 7])[Math.floor(b * (center ? 5 : 6))]
          : b < 0.31
            ? 0
            : b < 0.58
              ? 1
              : b < 0.69
                ? 2
                : b < 0.94
                  ? 3
                  : 4;
        const scale = 0.88 + hash(u + 61, v) * 0.17;
        const radius = [6.8, 9.6, 8.9, 7.6, 8.7, 10.3, 11.2, 8.9][type] * scale;
        const distance = radius + 6.8 + (urban ? 2 : 6) * hash(v + 44, u);
        const angle = Math.atan2(points[i + 1][1] - points[i - 1][1], points[i + 1][0] - points[i - 1][0]);
        const x = u - Math.sin(angle) * side * distance,
          z = v + Math.cos(angle) * side * distance;
        if (
          nearHarbor(x, z) ||
          runwayDistance(x, z) < 82 ||
          elevation(x, z) < 4 ||
          slopeAt(x, z) > 0.14 ||
          !clear(x, z, radius)
        )
          continue;
        if (x > 103 && x < 533 && z > 96 && z < 450) continue;
        const y = elevation(x, z);
        if (
          [
            [radius, 0],
            [-radius, 0],
            [0, radius],
            [0, -radius],
          ].some(([a, b]) => Math.abs(elevation(x + a, z + b) - y) > 1.65)
        )
          continue;
        const lot = {
          x,
          z,
          y,
          type,
          scale,
          shade: 0.76 + hash(u, v + 19) * 0.43,
          yaw: Math.atan2(u - x, v - z),
          front: points[i],
          radius,
        };
        cell(x, z).lots.push(lot);
        plan.lots.push(lot);
      }
    }
  }
}

// A through street, a loop on one side and a shorter back lane on the other.
// Local bends vary between villages. Endpoints stay joined to the main street.
function village(plan: Plan, x: number, z: number, angle: number, scale = 1) {
  const c = Math.cos(angle) * scale,
    s = Math.sin(angle) * scale;
  const at = (u: number, v: number): Point => [x + c * u - s * v, z + s * u + c * v];
  const bend = hash(x, z) * 45 - 22;
  street(plan, [at(-232, 0), at(-134, 14), at(0, 0), at(124, bend), at(226, 0)], 6.5);
  street(plan, [at(-134, 14), at(-152, -72), at(-63, -108), at(62, -85 + bend), at(124, bend)], 5.3);
  street(plan, [at(0, 0), at(17, 77), at(121, 100), at(196, 61), at(226, 0)], 5);
  street(plan, [at(-232, 0), at(-203, 73), at(-98, 96 - bend), at(17, 77)], 4.6);
}

function capital() {
  const p: Plan = { roads: [], lots: [] };
  const town = (...points: Point[]) => {
    // End side streets on the curved centerline, including between control points.
    for (const index of [0, points.length - 1]) {
      const [x, z] = points[index];
      let nearest = 16 ** 2;
      for (const road of p.roads) {
        for (const sample of road.points) {
          const distance = (sample[0] - x) ** 2 + (sample[1] - z) ** 2;
          if (distance < nearest) {
            nearest = distance;
            points[index] = sample;
          }
        }
      }
    }
    street(p, points, 7.4, true);
  };
  // Continue the actual bridge boulevard and quay cross streets inland.
  town([-291, 8], [-104, 13], [110, 40], [280, 38], [516, 15], [740, 66]);
  town([-291, 8], [-315, -119], [-191, -257], [51, -309], [292, -275], [578, -301], [732, -185], [740, 66]);
  town([-315, -119], [-98, -96], [93, -126], [262, -92], [467, -140], [732, -185]);
  town([280, 119], [280, 38], [262, -92], [292, -275]);
  town([171, 119], [171, 41], [93, -126], [51, -309]);
  town([465, 119], [465, 20], [467, -140], [578, -301]);
  town([-104, 13], [-98, -96], [-191, -257]);
  town([600, 29], [597, -61], [639, -162], [674, -249]);
  town([348, 119], [348, 33], [362, -116], [419, -286]);
  town([-264, -188], [-109, -192], [71, -222], [275, -183], [515, -223], [674, -249]);
  town([-214, 9], [-196, -106], [-226, -214]);
  town([12, 27], [3, -110], [-36, -298]);
  town([420, 119], [420, 26]);
  town([220, 119], [220, 42]);
  town([-291, 8], [-251, 91], [-86, 92], [34, 67], [110, 40]);
  subdivide(p);
  return p;
}
function valley() {
  const p: Plan = { roads: [], lots: [] };
  // Two winding collectors loop around the airfield clear zone.
  street(
    p,
    [
      [25, 5500],
      [79, 5210],
      [12, 4920],
      [56, 4590],
      [16, 4160],
      [104, 3730],
      [347, 3560],
      [543, 3790],
      [548, 4210],
      [476, 4620],
      [551, 4980],
      [526, 5420],
      [373, 5610],
      [117, 5760],
      [25, 5500],
    ],
    8.4,
  );
  street(
    p,
    [
      [117, 5760],
      [172, 6040],
      [469, 6215],
      [692, 6110],
      [657, 5720],
      [526, 5420],
    ],
    7.6,
  );
  village(p, 25, 5500, 0.25, 0.94);
  village(p, 548, 4210, 1.21, 0.86);
  village(p, 469, 6215, -0.18);
  village(p, 16, 4160, -1.6, 0.85);
  street(
    p,
    [
      [79, 5210],
      [113, 5080],
      [121, 4810],
      [56, 4590],
    ],
    5.5,
  );
  street(
    p,
    [
      [476, 4620],
      [425, 4730],
      [425, 4880],
      [551, 4980],
    ],
    5.8,
  );
  subdivide(p);
  return p;
}

// Satellite settlements grow on gentle ground. Screen the entire road loop
// before accepting a site, so roads don't vanish into cliffs or lakes.
function satellite(cx: number, cz: number) {
  const p: Plan = { roads: [], lots: [] };
  for (let i = 0; i < 9; i++) {
    const x = (cx + hash(cx + 97 * i, cz) * 0.6 - 0.3) * 1920;
    const z = (cz + hash(cz + 7, cx + 79 * i) * 0.6 - 0.3) * 1920;
    if (Math.abs(x - 280) < 1200 && z > -1100 && z < 7300) continue;
    const h = elevation(x, z);
    if (h < 10 || h > 125 || slopeAt(x, z) > 0.09) continue;
    village(p, x, z, hash(x, z) * Math.PI, 0.8 + hash(z, x) * 0.28);
    if (p.roads.every((r) => r.points.every(([u, v]) => elevation(u, v) > 4 && slopeAt(u, v) < 0.24))) break;
    p.roads.length = 0;
  }
  subdivide(p);
  return p;
}
export class Settlements {
  private readonly harbor = capital();
  private readonly airfield = valley();
  private readonly cache = new Map<string, Plan>();
  tile(x: number, z: number, size: number): Plan {
    const plans: Plan[] = [];
    if (x < 900 && x + size > -400 && z < 200 && z + size > -400) plans.push(this.harbor);
    if (x < 1000 && x + size > -400 && z < 6700 && z + size > 3400) plans.push(this.airfield);
    for (let i = Math.ceil((x - 950) / 1920); i <= Math.floor((x + size + 950) / 1920); i++) {
      for (let j = Math.ceil((z - 950) / 1920); j <= Math.floor((z + size + 950) / 1920); j++) {
        const key = i + ":" + j;
        let satellitePlan = this.cache.get(key);
        if (!satellitePlan) {
          satellitePlan = satellite(i, j);
          this.cache.set(key, satellitePlan);
          if (this.cache.size > 40) this.cache.delete(this.cache.keys().next().value!);
        }
        plans.push(satellitePlan);
      }
    }
    const roads = plans
      .flatMap((p) => p.roads)
      .filter((r) => r.maxX >= x - 12 && r.minX < x + size + 12 && r.maxZ >= z - 12 && r.minZ < z + size + 12);
    const lots = plans
      .flatMap((p) => p.lots)
      .filter((l) => l.x >= x - 30 && l.x < x + size + 30 && l.z >= z - 30 && l.z < z + size + 30);
    return { roads, lots };
  }
}
