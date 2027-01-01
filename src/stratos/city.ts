import * as THREE from "three";
import { hash } from "./terrain.ts";
import type { Surfaces } from "./surfaces.ts";

// These names and floor dimensions match the Lumen source in art/lumen.
const types = ["Quay", "Terrace", "Arcade", "Summit"] as const;
const floorHeight = 3.55;
const floors = 16;
const panes = 16;

function windows(index: number, aniso: number) {
  const diffuse = document.createElement("canvas");
  const light = document.createElement("canvas");
  for (const c of [diffuse, light]) {
    c.width = 512;
    c.height = 1024;
  }
  const g = diffuse.getContext("2d")!;
  const e = light.getContext("2d")!;
  g.fillStyle = "#243642";
  g.fillRect(0, 0, 512, 1024);
  e.fillStyle = "black";
  e.fillRect(0, 0, 512, 1024);
  for (let row = 0; row < floors; row++) {
    for (let col = 0; col < panes; col++) {
      const x = col * 32;
      const y = row * 64;
      const n = hash(row + 64 * index, col + 45);
      const tint = hash(row + 3, Math.floor(col / 3) + index * 8);
      g.fillStyle = `hsl(${[204, 192, 214, 201][index]}, ${19 + tint * 19}%, ${27 + n * 15 + tint * 17}%)`;
      g.fillRect(x + 1, y + 3, 30, 47);
      g.fillStyle = "rgba(223,239,245,0.33)";
      g.fillRect(x + 1, y + 3, 1, 47);
      g.fillRect(x + 1, y + 3, 30, 1);
      if (n > 0.68) {
        g.fillStyle = "rgba(224,218,204,0.41)";
        g.fillRect(x + 2, y + 4, 28, Math.ceil(tint * 30));
      }
      g.fillStyle = "#354452";
      g.fillRect(x, y + 52, 32, 7);
      if (tint > 0.42 && n > 0.54) {
        e.fillStyle = n > 0.88 ? "#93c6eb" : "#ffcf90";
        e.fillRect(x + 2, y + 5, 28, 43);
      }
    }
  }
  const maps = [diffuse, light].map((canvas) => {
    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = aniso;
    return map;
  });
  return new THREE.MeshStandardMaterial({
    map: maps[0],
    emissiveMap: maps[1],
    emissive: 0xffffff,
    emissiveIntensity: 0.3,
    metalness: 0.34,
    roughness: 0.23,
  });
}

// Project in local metres. The vertical origin restarts at each tier, so
// the sill of every row meets its physical slab, even at a setback.
function facadeUV(geometry: THREE.BufferGeometry) {
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const along = Math.abs(normal.getX(i)) > 0.7 ? z : x;
    const tier = Math.round((((y - 5.7) / floorHeight - Math.round((y - 5.7) / floorHeight)) * floorHeight) / 0.78);
    uv.setXY(i, along / (1.75 * panes), (y - 5.7 - tier * 0.78) / (floorHeight * floors));
  }
  uv.needsUpdate = true;
}

export function prototypes(source: THREE.Object3D, glazing: THREE.Material[]) {
  return types.map((type, index) => {
    const group = new THREE.Group();
    group.name = type;
    source.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !part.name.startsWith(type + "_")) return;
      const piece = part.clone();
      // Remove only the horizontal spacing of the four models in the editor.
      piece.position.x = 0;
      if (piece.name.endsWith("_Glass")) {
        facadeUV(piece.geometry);
        piece.material = glazing[index];
      }
      if (piece.name.endsWith("_Beacon")) {
        piece.material = new THREE.MeshStandardMaterial({ color: 0xff6633, emissive: 0xff3d13, emissiveIntensity: 2 });
      }
      group.add(piece);
    });
    if (!group.children.length) throw new Error("Missing Lumen model " + type);
    return group;
  });
}

// Each row is a line of 42 m lots. Empty lots leave the strip, bridge and
// low gate approaches open. The two tallest models sit outside those paths.
const waterfront = [
  { z: 140, lots: [1, 2, 0, null, null, null, 2, 1] },
  { z: 170, lots: [0, 3, 1, null, null, 1, 0, 2] },
  { z: 200, lots: [1, 0, null, null, 2, 0, 2, 0] },
  { z: 341, lots: [1, null, 2, null, 0, 3, 1, 2] },
  { z: 370, lots: [2, null, 0, null, 3, 1, 0, 1] },
  { z: 399, lots: [0, null, 1, null, 1, 2, 0, 0] },
];

export function placeBuildings(parent: THREE.Object3D, models: THREE.Group[], housing?: THREE.BufferGeometry[]) {
  const brick = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  for (const { z, lots } of waterfront) {
    lots.forEach((type, column) => {
      if (type === null) return;
      // Step down to older masonry blocks on the outer quays.
      const low = housing && (column === 0 || column === 7 || (type === 0 && hash(column, z) < 0.68));
      const building = low ? new THREE.Group() : models[type].clone();
      if (low) {
        for (const side of [-1, 1]) {
          const row = new THREE.Mesh(housing[side < 0 ? 5 : 7], brick);
          row.position.x = side * 8;
          row.rotation.y = z < 268 ? Math.PI : 0;
          building.add(row);
        }
      } else if (housing) {
        building.scale.x = 0.89 + hash(column, z) * 0.13;
        building.scale.z = 0.85 + hash(z, column) * 0.17;
      }
      building.position.set(150 + column * 42, 4, z);
      parent.add(building);
    });
  }
}

export function buildCity(
  parent: THREE.Object3D,
  renderer: THREE.WebGLRenderer,
  surfaces: Surfaces,
  source: THREE.Object3D,
  housing: THREE.BufferGeometry[],
) {
  const glazing = types.map((_, i) => windows(i, renderer.capabilities.getMaxAnisotropy()));
  placeBuildings(parent, prototypes(source, glazing), housing);
  const quay = new THREE.MeshStandardMaterial({ map: surfaces.concrete, color: 0xc1c5c8, roughness: 0.87 });
  const asphalt = new THREE.MeshStandardMaterial({ map: surfaces.asphalt, color: 0x949ba1, roughness: 0.93 });
  function pave(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
    metres: number,
  ) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv;
    const p = geo.attributes.position;
    const n = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (n.getX(i) ? p.getZ(i) : p.getX(i)) / metres, (n.getY(i) ? p.getZ(i) : p.getY(i)) / metres);
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
  for (const z of [170, 370]) {
    pave(320, 3.79, z, 380, 0.5, 124, quay, 8);
    for (let i = 0; i < 8; i++) pave(171 + i * 42, 4.05, z, 7, 0.1, 120, asphalt, 12);
  }
  for (const z of [308, 232]) pave(320, 4.4, z, 380, 1.4, 8, quay, 8);
}
