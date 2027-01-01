import * as THREE from "three";
import { biomeAt, getTerrainHeight, hash } from "./terrain";

const SIZE = 640;
const SEGS = 64;
const RADIUS = 3;

const TINT: Record<string, string> = {
  "Alpine Fjords": "#3f6a44",
  "Coastal Megacity": "#8a8f88",
  "Red Canyon": "#a15a3a",
  Archipelago: "#c4b48a",
  "Volcanic Caldera": "#3a3538",
  "Glacial Icefield": "#d5e4ee",
  "Emerald Rainforest": "#1f6a3c",
  "Salt Flats": "#efe6d2",
  "Highland Moor": "#6d7058",
  "Neon Industrial": "#3d4654",
};

function terrainMaterial(surfaces: { rock: THREE.Texture; grass: THREE.Texture; snow: THREE.Texture }) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.02 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRock = { value: surfaces.rock };
    shader.uniforms.uGrass = { value: surfaces.grass };
    shader.uniforms.uSnow = { value: surfaces.snow };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNorm = normalize(mat3(modelMatrix) * normal);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vWPos;
        varying vec3 vWNorm;
        uniform sampler2D uRock;
        uniform sampler2D uGrass;
        uniform sampler2D uSnow;
        vec3 tri(sampler2D tex, vec3 p, vec3 n, float sc) {
          vec3 b = abs(n);
          b = pow(max(b, vec3(0.001)), vec3(3.0));
          b /= b.x + b.y + b.z;
          return texture2D(tex, p.yz * sc).rgb * b.x
            + texture2D(tex, p.xz * sc).rgb * b.y
            + texture2D(tex, p.xy * sc).rgb * b.z;
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float slope = 1.0 - clamp(vWNorm.y, 0.0, 1.0);
        float steep = smoothstep(0.1, 0.38, slope);
        float snowM = smoothstep(340.0, 420.0, vWPos.y) * (1.0 - steep);
        float rockM = (1.0 - snowM) * smoothstep(22.0, 55.0, vWPos.y);
        float sandM = (1.0 - smoothstep(1.0, 7.0, vWPos.y)) * (1.0 - rockM);
        vec3 rockCol = tri(uRock, vWPos, vWNorm, 0.055);
        rockCol = mix(rockCol, tri(uRock, vWPos, vWNorm, 0.16), 0.4);
        vec3 grassCol = tri(uGrass, vWPos, vWNorm, 0.09);
        vec3 snowCol = tri(uSnow, vWPos, vWNorm, 0.07);
        vec3 alb = mix(grassCol, rockCol, rockM);
        alb = mix(alb, vec3(0.55, 0.48, 0.34), sandM);
        alb = mix(alb, snowCol, snowM);
        alb = mix(alb, alb * diffuseColor.rgb * 1.35, 0.12);
        diffuseColor.rgb = alb;
        float hgt = dot(rockCol, vec3(0.3, 0.5, 0.2));
        vec3 nW = normalize(vWNorm + vec3(dFdx(hgt), 0.0, dFdy(hgt)) * 0.65);
        normal = normalize(mat3(viewMatrix) * nW);
        roughnessFactor = mix(0.9, 0.74, rockM);
        roughnessFactor = mix(roughnessFactor, 0.58, snowM);
        roughnessFactor = mix(roughnessFactor, 0.42, sandM);`,
      );
  };
  return mat;
}

export class ChunkWorld {
  readonly group = new THREE.Group();
  count = 0;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly chunks = new Map<string, THREE.Mesh>();
  private readonly queued = new Set<string>();
  private readonly order: string[] = [];
  private pine: THREE.BufferGeometry | null = null;
  private pineMat: THREE.Material | null = null;

  constructor(surfaces: { rock: THREE.Texture; grass: THREE.Texture; snow: THREE.Texture }) {
    this.material = terrainMaterial(surfaces);
    this.group.name = "chunks";
  }

  setPine(geo: THREE.BufferGeometry, mat: THREE.Material) {
    this.pine = geo;
    this.pineMat = mat;
  }

  update(x: number, z: number) {
    const cx0 = Math.floor(x / SIZE);
    const cz0 = Math.floor(z / SIZE);
    const need = new Set<string>();
    for (let iz = -RADIUS; iz <= RADIUS; iz++) {
      for (let ix = -RADIUS; ix <= RADIUS; ix++) {
        const key = `${cx0 + ix}:${cz0 + iz}`;
        need.add(key);
        if (!this.chunks.has(key) && !this.queued.has(key)) {
          this.queued.add(key);
          if (iz <= 0) this.order.unshift(key);
          else this.order.push(key);
        }
      }
    }
    let built = 0;
    while (this.order.length && built < 2) {
      const key = this.order.shift()!;
      this.queued.delete(key);
      if (!need.has(key) || this.chunks.has(key)) continue;
      const [cx, cz] = key.split(":").map(Number);
      this.chunks.set(key, this.build(cx, cz));
      built++;
    }
    for (const [key, mesh] of this.chunks) {
      if (need.has(key)) continue;
      this.group.remove(mesh);
      mesh.geometry.dispose();
      this.chunks.delete(key);
    }
    this.count = this.chunks.size;
    return built;
  }

  private build(cx: number, cz: number) {
    const n = SEGS + 1;
    const step = SIZE / SEGS;
    const heights = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        heights[j * n + i] = getTerrainHeight(cx * SIZE + i * step, cz * SIZE + j * step);
      }
    }
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEGS, SEGS);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    const sand = new THREE.Color("#c2b48c");
    const spots: { x: number; y: number; z: number; s: number; r: number }[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const idx = j * n + i;
        const h = heights[idx];
        pos.setY(idx, h);
        const il = Math.max(0, i - 1);
        const ir = Math.min(n - 1, i + 1);
        const jd = Math.max(0, j - 1);
        const ju = Math.min(n - 1, j + 1);
        const slope = Math.hypot(heights[j * n + ir] - heights[j * n + il], heights[ju * n + i] - heights[jd * n + i]) / (2 * step);
        const biome = biomeAt(cx * SIZE + i * step, cz * SIZE + j * step);
        col.set(TINT[biome] ?? TINT["Alpine Fjords"]);
        if (h < 5) col.lerp(sand, 0.4);
        colors[idx * 3] = col.r;
        colors[idx * 3 + 1] = col.g;
        colors[idx * 3 + 2] = col.b;
        if (
          spots.length < 28 &&
          this.pine &&
          h > 8 &&
          h < 140 &&
          slope < 0.4 &&
          hash(i + cx * 3, j + cz * 5) > 0.9 &&
          biome !== "Salt Flats" &&
          biome !== "Coastal Megacity"
        ) {
          spots.push({
            x: (i / SEGS - 0.5) * SIZE,
            y: h,
            z: (j / SEGS - 0.5) * SIZE,
            s: 1.3 + hash(i, j) * 1.4,
            r: hash(j, i) * Math.PI * 2,
          });
        }
      }
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set((cx + 0.5) * SIZE, 0, (cz + 0.5) * SIZE);
    mesh.receiveShadow = true;
    if (this.pine && this.pineMat && spots.length) {
      const inst = new THREE.InstancedMesh(this.pine, this.pineMat, spots.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < spots.length; i++) {
        dummy.position.set(spots[i].x, spots[i].y, spots[i].z);
        dummy.rotation.y = spots[i].r;
        dummy.scale.setScalar(spots[i].s);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      mesh.add(inst);
    }
    this.group.add(mesh);
    return mesh;
  }
}
