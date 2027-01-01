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

type Style = "glass" | "concrete" | "dark";

function paintBay(style: Style, lit: boolean) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  if (!g) return new THREE.CanvasTexture(c);
  if (style === "glass") {
    g.fillStyle = "#d7e3ee";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#5d6f80";
    for (let x = 0; x < 128; x += 16) g.fillRect(x, 0, 3, 128);
    for (let y = 0; y < 128; y += 28) g.fillRect(0, y, 128, 3);
    g.fillStyle = "#b7d0e4";
    g.fillRect(4, 4, 10, 22);
    g.fillRect(20, 32, 10, 22);
    g.fillRect(68, 4, 10, 22);
  } else if (style === "concrete") {
    g.fillStyle = "#c8c0b2";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#2a333c";
    g.fillRect(36, 18, 56, 22);
    g.fillRect(36, 52, 56, 22);
    g.fillRect(36, 86, 56, 22);
  } else {
    g.fillStyle = "#4a545e";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#1a242e";
    g.fillRect(16, 14, 28, 100);
    g.fillRect(84, 14, 28, 100);
  }
  if (lit) {
    g.globalCompositeOperation = "source-over";
    const panes: [number, number, number, number, string][] =
      style === "glass"
        ? [
            [10, 10, 46, 50, "#f2c48a"],
            [72, 10, 46, 50, "#8eb8d4"],
            [10, 68, 46, 48, "#d8e6f0"],
            [72, 68, 46, 48, "#e0b06a"],
          ]
        : style === "concrete"
          ? [[34, 30, 60, 28, "#f0c48a"], [34, 66, 60, 26, "#9ec0d8"]]
          : [
              [22, 22, 32, 18, "#f0c48a"],
              [74, 22, 32, 18, "#101820"],
              [22, 52, 32, 18, "#101820"],
              [74, 52, 32, 18, "#e8b56e"],
              [22, 82, 32, 18, "#9ebcda"],
              [74, 82, 32, 18, "#101820"],
            ];
    for (const [x, y, w, h, color] of panes) {
      g.fillStyle = color;
      g.fillRect(x, y, w, h);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  return tex;
}

function emissiveBay(style: Style) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  if (!g) return new THREE.CanvasTexture(c);
  g.fillStyle = "#000";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#ffbf7a";
  const panes: [number, number, number, number][] =
    style === "glass"
      ? [
          [6, 8, 8, 14],
          [22, 36, 8, 14],
          [70, 8, 8, 14],
          [86, 64, 8, 14],
        ]
      : style === "concrete"
        ? [
            [42, 22, 18, 10],
            [64, 56, 18, 10],
          ]
        : [
            [20, 20, 16, 12],
            [88, 48, 16, 12],
          ];
  for (const [x, y, w, h] of panes) g.fillRect(x, y, w, h);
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

export function buildCity(parent: THREE.Object3D, renderer: THREE.WebGLRenderer, concrete: THREE.Texture) {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const styles: Style[] = ["glass", "concrete", "dark"];
  const facades = styles.map((style) => {
    const map = paintBay(style, false);
    const glow = emissiveBay(style);
    map.anisotropy = aniso;
    glow.anisotropy = aniso;
    return new THREE.MeshStandardMaterial({
      map,
      emissiveMap: glow,
      emissive: new THREE.Color("#ffc48a"),
      emissiveIntensity: style === "concrete" ? 0.25 : 0.5,
      color: new THREE.Color("#ffffff"),
      roughness: style === "glass" ? 0.16 : style === "concrete" ? 0.8 : 0.42,
      metalness: style === "glass" ? 0.78 : style === "concrete" ? 0.05 : 0.35,
    });
  });
  const stoneMap = concrete.clone();
  stoneMap.needsUpdate = true;
  const asphaltMap = concrete.clone();
  asphaltMap.needsUpdate = true;
  const stone = new THREE.MeshStandardMaterial({
    map: stoneMap,
    color: new THREE.Color("#d9d2c6"),
    roughness: 0.84,
    metalness: 0.04,
  });
  const crown = new THREE.MeshStandardMaterial({
    map: stoneMap,
    color: new THREE.Color("#4a525a"),
    roughness: 0.45,
    metalness: 0.55,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#ffd7a8"),
    emissive: new THREE.Color("#ff9a3c"),
    emissiveIntensity: 3,
    roughness: 0.4,
  });
  const asphalt = new THREE.MeshStandardMaterial({
    map: asphaltMap,
    color: new THREE.Color("#3a4046"),
    roughness: 0.94,
    metalness: 0.02,
  });
  asphaltMap.repeat.set(40, 3);
  const quayMap = concrete.clone();
  quayMap.repeat.set(48, 2);
  quayMap.needsUpdate = true;
  const quay = new THREE.MeshStandardMaterial({
    map: quayMap,
    color: new THREE.Color("#c4bbae"),
    roughness: 0.7,
    metalness: 0.06,
  });

  const shores = [
    { z0: 330, z1: 400, cols: 8 },
    { z0: 120, z1: 210, cols: 8 },
  ];
  for (const shore of shores) {
    const rows = shore.z1 - shore.z0 > 60 ? 3 : 2;
    const yRoad = getTerrainHeight(300, (shore.z0 + shore.z1) / 2);
    const district = new THREE.Mesh(new THREE.BoxGeometry(380, 0.5, 124), quay);
    district.position.set(320, yRoad - 0.21, shore.z0 > 300 ? 370 : 170);
    parent.add(district);
    for (let lane = 0; lane < 8; lane++) {
      const street = new THREE.Mesh(new THREE.BoxGeometry(7, 0.1, 120), asphalt);
      street.position.set(171 + lane * 42, yRoad + 0.05, district.position.z);
      parent.add(street);
    }
    const avenue = new THREE.Mesh(new THREE.BoxGeometry(360, 0.3, 10), asphalt);
    avenue.position.set(320, yRoad + 0.2, shore.z0 + 6);
    avenue.receiveShadow = true;
    parent.add(avenue);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < shore.cols; c++) {
        const x = 150 + c * 42 + (hash(c, r + shore.z0) - 0.5) * 6;
        const z = shore.z0 + ((r + 0.5) / rows) * (shore.z1 - shore.z0);
        if (Math.abs(x - 190) < 24 && z > 300) continue;
        // Leave the bridge approach and the climb out of the channel clear.
        if (Math.abs(x - 280) < 30 || (z < 210 && Math.abs(x - (454 - z * 0.95)) < 37)) continue;
        const kind = KINDS[Math.floor(hash(c + 2, r + Math.floor(shore.z0)) * KINDS.length)];
        const roll = hash(c + 5, r + 3);
        const facade = facades[roll > 0.78 ? 2 : roll > 0.42 ? 1 : 0];
        const b = makeBuilding(kind, facade, stone, crown, beaconMat);
        const y = getTerrainHeight(x, z);
        b.position.set(x, y, z);
        b.scale.y = (0.61 + 0.4 * hash(c + 12, r + shore.z0)) * (z > 330 ? 0.76 : 1);
        b.scale.x = b.scale.z = 0.82;
        b.rotation.y = (Math.floor(hash(c, r) * 4) * Math.PI) / 2;
        parent.add(b);
      }
    }
  }
  for (const z of [308, 232]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(380, 1.4, 8), quay);
    edge.position.set(320, getTerrainHeight(320, z) + 0.4, z);
    edge.receiveShadow = true;
    parent.add(edge);
  }
}
