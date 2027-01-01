import * as THREE from "three";
import { biomeAt, getTerrainHeight, hash } from "./terrain";

const SIZE = 640;
const SEGS = 48;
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

function terrainMaterial(detail: THREE.Texture) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.02 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetail = { value: detail };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNorm = normalize(mat3(modelMatrix) * normal);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;\nuniform sampler2D uDetail;")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float slope = 1.0 - clamp(vWNorm.y, 0.0, 1.0);
        float rock = smoothstep(0.34, 0.72, slope);
        float snow = smoothstep(210.0, 270.0, vWPos.y) * (1.0 - smoothstep(0.5, 0.85, slope));
        float sand = (1.0 - smoothstep(0.4, 8.0, vWPos.y)) * (1.0 - rock);
        vec3 alb = diffuseColor.rgb;
        alb = mix(alb, vec3(0.38, 0.35, 0.32), rock);
        alb = mix(alb, vec3(0.72, 0.64, 0.48), sand * 0.65);
        alb = mix(alb, vec3(0.93, 0.95, 0.97), snow);
        float grit = texture2D(uDetail, vWPos.xz * 0.018).r;
        alb *= 0.96 + 0.06 * grit;
        diffuseColor.rgb = alb;
        float b = texture2D(uDetail, vWPos.xz * 0.03).r;
        vec3 nW = normalize(vWNorm + vec3(dFdx(b), 0.0, dFdy(b)) * 0.4);
        normal = normalize(mat3(viewMatrix) * nW);
        roughnessFactor = mix(mix(0.9, 0.58, snow), 0.35, sand);`,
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

  constructor(detail: THREE.Texture) {
    this.material = terrainMaterial(detail);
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
    const rock = new THREE.Color("#6a635c");
    const snow = new THREE.Color("#e7eef4");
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
        if (slope > 0.45) col.lerp(rock, 0.7);
        if (h < 6) col.lerp(sand, 0.5);
        if (h > 210) col.lerp(snow, Math.min(1, (h - 210) / 50));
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
