import * as THREE from "three";

function hash(ix: number, iz: number) {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, z: number) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number) {
  let n = 0;
  let a = 0.55;
  let f = 3;
  let sum = 0;
  for (let i = 0; i < 5; i++) {
    n += a * valueNoise(x * f, z * f);
    sum += a;
    a *= 0.5;
    f *= 2;
  }
  return n / sum;
}

function canvasTex(size: number, aniso: number, paint: (x: number, y: number, n: number) => [number, number, number]) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  const img = g?.createImageData(size, size);
  if (g && img) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = fbm(x / size, y / size);
        const [r, gc, b] = paint(x, y, n);
        const i = (y * size + x) * 4;
        img.data[i] = r;
        img.data[i + 1] = gc;
        img.data[i + 2] = b;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.anisotropy = aniso;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function makeSurfaces(aniso: number) {
  const rock = canvasTex(512, aniso, (x, y, n) => {
    const crack = fbm(x / 512 + 4.2, y / 512 + 1.7);
    const strata = 0.78 + 0.22 * Math.sin((y / 512) * Math.PI * 10 + n * 6);
    let v = (78 + n * 110) * strata;
    if (crack > 0.68) v *= 0.42;
    else if (crack < 0.28) v *= 1.18;
    const chip = hash(x, y) > 0.985 ? 40 : 0;
    const s = Math.max(0, Math.min(255, v + chip));
    return [s * 0.92, s * 0.88, s * 0.82];
  });
  const grass = canvasTex(512, aniso, (x, y, n) => {
    const patch = fbm(x / 512 + 9, y / 512 + 3);
    const blade = hash(x * 3, y * 3) > 0.82 ? 18 : 0;
    const r = 36 + n * 28 + patch * 10;
    const g = 78 + n * 70 + blade;
    const b = 32 + patch * 16;
    return [r, Math.min(255, g), b];
  });
  const snow = canvasTex(256, aniso, (_x, _y, n) => {
    const s = 205 + n * 40;
    return [s, s + 2, s + 6];
  });
  const concrete = canvasTex(256, aniso, (x, y, n) => {
    const pit = hash(x, y) > 0.96 ? 36 : 0;
    const s = Math.max(0, 150 + n * 50 - pit);
    return [s, s * 0.98, s * 0.94];
  });
  return { rock, grass, snow, concrete };
}
