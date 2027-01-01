import * as THREE from "three";
import { district } from "./countryside.ts";
import { regionColors, elevation, vnoise } from "./terrain.ts";
import { woodland } from "./valley.ts";

export const SIZE = 640;
export const SEGS = 64;
const RADIUS = 9;

// Coarse cells use a triangle fan on the perimeter. A 10 m vertex spacing
// there exactly matches detailed tiles even as they stream in one at a time.
function template() {
  const positions: number[] = [];
  const indices: number[] = [];
  const vertices = new Map<number, number>();
  function vertex(x: number, z: number) {
    const key = z * (SEGS + 1) + x;
    const found = vertices.get(key);
    if (found !== undefined) return found;
    const index = positions.length / 3;
    positions.push((x * SIZE) / SEGS - SIZE / 2, 0, (z * SIZE) / SEGS - SIZE / 2);
    vertices.set(key, index);
    return index;
  }
  const stride = 4;
  for (let z = 0; z < SEGS; z += stride) {
    for (let x = 0; x < SEGS; x += stride) {
      const right = x + stride,
        bottom = z + stride;
      if (x && z && right < SEGS && bottom < SEGS) {
        const a = vertex(x, z),
          b = vertex(x, bottom),
          c = vertex(right, bottom),
          d = vertex(right, z);
        indices.push(a, b, d, b, c, d);
        continue;
      }
      const center = vertex(x + stride / 2, z + stride / 2);
      function edge(i: number, j: number, dx: number, dz: number, outer: boolean) {
        const step = outer ? 1 : stride;
        for (let k = 0; k < stride; k += step) {
          indices.push(center, vertex(i + k * dx, j + k * dz), vertex(i + (k + step) * dx, j + (k + step) * dz));
        }
      }
      edge(x, z, 0, 1, x === 0);
      edge(x, bottom, 1, 0, bottom === SEGS);
      edge(right, bottom, 0, -1, right === SEGS);
      edge(right, z, -1, 0, z === 0);
    }
  }
  return { positions, indices };
}
const grid = template();

function distantTile(cx: number, cz: number, material: THREE.Material) {
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.Float32BufferAttribute(grid.positions, 3);
  const parcels = new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4);
  const climate = new Float32Array(pos.count * 4);
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const ox = (cx + 0.5) * SIZE,
    oz = (cz + 0.5) * SIZE;
  for (let i = 0; i < pos.count; i++) {
    const x = ox + pos.getX(i),
      z = oz + pos.getZ(i);
    regionColors(x, z, climate, i);
    const h = elevation(x, z);
    const { u, v } = district(x, z);
    pos.setY(i, h);
    colors.setXYZ(i, 0.07, 0.14, 0.06);
    parcels.setXYZW(i, u, v, vnoise(x / 280 + 19, z / 280 - 3), woodland(x, z, h, u, v));
  }
  geo.setAttribute("climate", new THREE.BufferAttribute(climate, 4));
  geo.setAttribute("position", pos);
  geo.setAttribute("color", colors);
  geo.setAttribute("parcel", parcels);
  geo.setIndex(grid.indices);
  geo.computeVertexNormals();
  const tile = new THREE.Mesh(geo, material);
  tile.position.set(ox, 0, oz);
  tile.receiveShadow = true;
  return tile;
}

export class Horizon extends THREE.Group {
  private readonly tiles = new Map<string, THREE.Mesh>();
  private readonly material: THREE.Material;

  constructor(material: THREE.Material) {
    super();
    this.material = material;
  }

  sync(cx: number, cz: number, detailed: ReadonlyMap<string, THREE.Mesh>) {
    const keep = new Set<string>();
    for (let dz = -RADIUS; dz <= RADIUS; dz++) {
      for (let dx = -RADIUS; dx <= RADIUS; dx++) {
        if (dx * dx + dz * dz > RADIUS * RADIUS) continue;
        const key = `${cx + dx}:${cz + dz}`;
        if (detailed.has(key)) continue;
        keep.add(key);
        if (!this.tiles.has(key)) {
          const tile = distantTile(cx + dx, cz + dz, this.material);
          this.tiles.set(key, tile);
          this.add(tile);
        }
      }
    }
    for (const [key, mesh] of this.tiles) {
      if (keep.has(key)) continue;
      this.remove(mesh);
      mesh.geometry.dispose();
      this.tiles.delete(key);
    }
  }

  dispose() {
    for (const tile of this.tiles.values()) tile.geometry.dispose();
    this.tiles.clear();
    this.clear();
  }
}
