import * as THREE from "three";
import { getTerrainHeight, hash } from "./terrain";

const BAY = 3.6;

type Kind = { w: number; d: number; h: number; step: boolean };

const KINDS: Kind[] = [
  { w: 34, d: 18, h: 22, step: false },
  { w: 24, d: 20, h: 42, step: false },
  { w: 18, d: 16, h: 68, step: true },
  { w: 16, d: 16, h: 96, step: true },
  { w: 14, d: 14, h: 128, step: true },
];

function tile(lit: boolean) {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "#d5dbe1";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#10202c";
    g.fillRect(6, 8, 52, 44);
    if (lit) {
      g.fillStyle = hash(3, 7) > 0.2 ? "#f0c48a" : "#9ec4e0";
      g.fillRect(8, 10, 22, 18);
      g.fillStyle = "#163044";
      g.fillRect(34, 10, 22, 18);
      g.fillStyle = "#e8b56a";
      g.fillRect(8, 32, 48, 16);
    } else {
      g.fillStyle = "#0c1218";
      g.fillRect(8, 10, 48, 38);
    }
    g.strokeStyle = "#5c6770";
    g.lineWidth = 2;
    g.strokeRect(5, 7, 54, 46);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  return tex;
}

function repeatFaces(geo: THREE.BoxGeometry, w: number, h: number, d: number) {
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  const su = [d / BAY, d / BAY, w / BAY, w / BAY, w / BAY, w / BAY];
  const sv = [h / BAY, h / BAY, d / BAY, d / BAY, h / BAY, h / BAY];
  for (let face = 0; face < 6; face++) {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      uv.setXY(i, uv.getX(i) * su[face], uv.getY(i) * sv[face]);
    }
  }
  uv.needsUpdate = true;
}

function box(w: number, h: number, d: number, y: number, mat: THREE.Material) {
  const geo = new THREE.BoxGeometry(w, h, d);
  repeatFaces(geo, w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y + h / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeBuilding(kind: Kind, glass: THREE.Material, stone: THREE.Material, crown: THREE.Material, beaconMat: THREE.Material) {
  const g = new THREE.Group();
  const podiumH = Math.min(8, kind.h * 0.18);
  g.add(box(kind.w + 4, podiumH, kind.d + 4, 0, stone));
  if (!kind.step) {
    g.add(box(kind.w, kind.h - podiumH, kind.d, podiumH, glass));
  } else {
    const shaft = kind.h * 0.62;
    g.add(box(kind.w, shaft, kind.d, podiumH, glass));
    const mid = kind.h * 0.24;
    g.add(box(kind.w * 0.72, mid, kind.d * 0.72, podiumH + shaft, glass));
    const top = kind.h - podiumH - shaft - mid;
    g.add(box(kind.w * 0.42, Math.max(6, top), kind.d * 0.42, podiumH + shaft + mid, crown));
  }
  const cap = kind.h + 1.2;
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), beaconMat);
  beacon.name = "Beacon";
  beacon.position.y = cap;
  g.add(beacon);
  return g;
}

export function buildCity(parent: THREE.Object3D, renderer: THREE.WebGLRenderer) {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const glassMap = tile(false);
  const glowMap = tile(true);
  glassMap.anisotropy = aniso;
  glowMap.anisotropy = aniso;
  const glass = new THREE.MeshStandardMaterial({
    map: glassMap,
    emissiveMap: glowMap,
    emissive: new THREE.Color("#ffb56a"),
    emissiveIntensity: 0.35,
    color: new THREE.Color("#d5dde4"),
    roughness: 0.28,
    metalness: 0.62,
  });
  const stone = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#6a6258"),
    roughness: 0.82,
    metalness: 0.04,
  });
  const crown = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#3c444c"),
    roughness: 0.45,
    metalness: 0.55,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#ffd7a8"),
    emissive: new THREE.Color("#ff9a3c"),
    emissiveIntensity: 3,
    roughness: 0.4,
  });

  const shores = [
    { z0: 330, z1: 400, cols: 8 },
    { z0: 120, z1: 210, cols: 8 },
  ];
  for (const shore of shores) {
    const rows = shore.z1 - shore.z0 > 60 ? 3 : 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < shore.cols; c++) {
        const x = 150 + c * 42 + (hash(c, r + shore.z0) - 0.5) * 6;
        const z = shore.z0 + ((r + 0.5) / rows) * (shore.z1 - shore.z0);
        if (Math.abs(x - 190) < 24 && z > 300) continue;
        const kind = KINDS[Math.floor(hash(c + 2, r + Math.floor(shore.z0)) * KINDS.length)];
        const b = makeBuilding(kind, glass, stone, crown, beaconMat);
        const y = getTerrainHeight(x, z);
        b.position.set(x, y, z);
        b.rotation.y = hash(c, r) > 0.5 ? 0 : Math.PI / 2;
        parent.add(b);
      }
    }
  }
}
