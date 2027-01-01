import * as THREE from "three";
import type { Site } from "./scenery";
import { regionAt, influence, hash, runway, runwayDistance, valleyWeight, vnoise } from "./terrain.ts";

// Tree sites and the undergrowth on the ground share one continuous mask.
// Thin strips between pastures form hedgerows beyond the larger stands.
export function woodland(x: number, z: number, h: number, u: number, v: number) {
  const r = regionAt(x, z);
  const valley = r?.name === "Autumn Vale" ? influence(r, x, z) : valleyWeight(x, z);
  if (!valley || runwayDistance(x, z) < 63 || h < 7) return 0;
  const boundary = Math.min(Math.abs(u - 122 * Math.round(u / 122)), Math.abs(v - 123 * Math.round(v / 123)));
  const growth = vnoise(x / 260 + 4, z / 284) * 0.65 + vnoise(x / 86, z / 106) * 0.22 + (h - 75) / 360;
  const forest = THREE.MathUtils.smoothstep(growth, 0.45, 0.52);
  return valley * Math.max(forest, boundary < 4 ? 0.52 : 0);
}

// Bake a leaf canopy once. Each tree then costs two triangles, even in a
// solid forest. Mipmaps keep distant leaves from shimmering in flight.
export function canopyMaterial() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#46392c";
  ctx.fillRect(93, 126, 6, 66);
  let seed = 1;
  const random = () => hash(seed++, 174);
  const branches = Array.from({ length: 135 }, () => {
    const angle = random() * 6.283;
    const r = Math.sqrt(random());
    return { x: Math.cos(angle) * r, y: Math.sin(angle) * r, z: Math.sqrt(1 - r * r) };
  });
  branches.sort((a, b) => a.z - b.z);
  for (const branch of branches) {
    const brightness = 0.32 + random() * 0.41 - 0.39 * branch.y + 0.15 * branch.x;
    for (let i = 0; i < 94; i++) {
      const angle = random() * 6.283;
      const r = Math.sqrt(random()) * 15;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      const value = Math.max(0.15, brightness * (0.52 + random() * 0.68 - y * 0.029));
      ctx.fillStyle = `rgb(${value * 80},${value * 109},${value * 56})`;
      ctx.beginPath();
      ctx.arc(96 + branch.x * 76 + x, 84 + branch.y * 65 + y, 1.4 + random() * 3.3, 0, 6.2832);
      ctx.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.35 });
  mat.onBeforeCompile = (shader) => {
    // Orient each crown in view space, keeping the root fixed to the slope.
    shader.vertexShader = shader.vertexShader
      .replace("#include <defaultnormal_vertex>", "vec3 transformedNormal = mat3(viewMatrix) * vec3(0.,1.,0.);")
      .replace(
        "#include <project_vertex>",
        `
        vec4 mvPosition = modelViewMatrix * instanceMatrix[3];
        float size = length(instanceMatrix[0].xyz);
        float seed = fract(size * 9.77);
        vec2 local = position.xy * vec2(0.91 + 0.23 * seed, 1.15 - 0.3 * seed);
        local.x += local.y * (fract(size * 4.7) - 0.5) * 0.18;
        mvPosition.xy += local * size;
        gl_Position = projectionMatrix * mvPosition;
      `,
      );
  };
  return mat;
}

// White airfield paint in runway-local metres. One mipmapped mask covers
// the reciprocal headings and all stripes without coplanar geometry.
export function runwayPaint() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 4096;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(canvas.width / runway.width, canvas.height / runway.length);
  ctx.fillStyle = "white";
  const half = runway.length / 2;
  for (const number of ["36", "18"]) {
    for (const side of [-1, 1]) {
      ctx.fillRect(side * 21 - 0.5, 0, 1, half);
      for (let i = 0; i < 6; i++) ctx.fillRect(side * (3 + 3 * i) - 0.9, half - 38, 1.8, 30);
      ctx.fillRect(side * 11 - 3, half - 295, 6, 45);
      for (const d of [145, 410]) ctx.fillRect(side * 11 - 1.5, half - d, 3, 24);
    }
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(number, 0, half - 54, 16);
    for (let d = 0; d < half - 100; d += 60) ctx.fillRect(-0.6, d, 1.2, 30);
    ctx.rotate(Math.PI);
  }
  const paint = new THREE.CanvasTexture(canvas);
  paint.flipY = false;
  paint.anisotropy = 8;
  return paint;
}

// Layer slots repeat every seven tiles, so the active square never aliases.
// Upload only the new tile when streaming. These soft contact shadows stay
// anchored to the terrain, even when the billboards turn with the camera.
const resolution = 256;
export function forestShadows(span: number, size: number) {
  const pixels = resolution * resolution;
  const data = new Uint8Array(pixels * span * span);
  const texture = new THREE.DataArrayTexture(data, resolution, resolution, span * span);
  texture.format = THREE.RedFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  const scale = resolution / size;
  function bake(cx: number, cz: number, trees: Site[]) {
    const layer = THREE.MathUtils.euclideanModulo(cx, span) + span * THREE.MathUtils.euclideanModulo(cz, span);
    const start = layer * pixels;
    data.fill(0, start, start + pixels);
    for (const tree of trees) {
      const x = (tree.x - tree.scale * 0.14) * scale + resolution / 2;
      const z = (tree.z - tree.scale * 0.31) * scale + resolution / 2;
      const r = tree.scale * scale * 0.69;
      for (let j = Math.max(0, Math.floor(z - r)); j < Math.min(resolution, z + r); j++) {
        for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(resolution, x + r); i++) {
          const distance = ((i + 0.5 - x) ** 2 + (j + 0.5 - z) ** 2) / (r * r);
          const k = start + j * resolution + i;
          data[k] = Math.max(data[k], Math.min(175, 265 * (1 - distance)));
        }
      }
    }
    texture.addLayerUpdate(layer);
    texture.needsUpdate = true;
  }
  return { texture, bake };
}
