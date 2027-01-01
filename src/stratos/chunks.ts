import * as THREE from "three";
import { biomeAt, getTerrainHeight, hash, slopeAt } from "./terrain";

const SIZE = 640;
const SEGS = 48;
const RADIUS = 3;

const TINT: Record<string, THREE.Color> = {
  "Alpine Fjords": new THREE.Color("#3e6b46"),
  "Coastal Megacity": new THREE.Color("#8d9290"),
  "Red Canyon": new THREE.Color("#a15a3a"),
  Archipelago: new THREE.Color("#c4b48a"),
  "Volcanic Caldera": new THREE.Color("#3a3538"),
  "Glacial Icefield": new THREE.Color("#d5e4ee"),
  "Emerald Rainforest": new THREE.Color("#1f6a3c"),
  "Salt Flats": new THREE.Color("#efe6d2"),
  "Highland Moor": new THREE.Color("#6d7058"),
  "Neon Industrial": new THREE.Color("#3d4654"),
};

function terrainMaterial(detail: THREE.Texture) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02 });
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
        float rockM = smoothstep(0.32, 0.7, slope);
        float snowM = smoothstep(210.0, 270.0, vWPos.y) * (1.0 - smoothstep(0.5, 0.85, slope));
        float sandM = (1.0 - smoothstep(0.3, 7.0, vWPos.y)) * (1.0 - rockM);
        vec3 alb = diffuseColor.rgb;
        alb = mix(alb, vec3(0.40, 0.37, 0.34), rockM * 0.85);
        alb = mix(alb, vec3(0.93, 0.95, 0.97), snowM);
        float grit = texture2D(uDetail, vWPos.xz * 0.02).r;
        float cliff = texture2D(uDetail, vWPos.xy * 0.03).r * slope;
        alb *= 0.95 + 0.07 * mix(grit, cliff, rockM);
        diffuseColor.rgb = alb;
        float b = texture2D(uDetail, vWPos.xz * 0.035).r;
        vec3 nW = normalize(vWNorm + vec3(dFdx(b), 0.0, dFdy(b)) * 0.55);
        normal = normalize(mat3(viewMatrix) * nW);
        float rough = mix(0.9, 0.55, snowM);
        rough = mix(rough, 0.32, sandM);
        roughnessFactor = rough;`,
      );
  };
  return mat;
}

export class ChunkWorld {
  readonly group = new THREE.Group();
  count = 0;
  private readonly mats: THREE.MeshStandardMaterial;
  private readonly chunks = new Map<string, THREE.Mesh>();
  private queue: { cx: number; cz: number }[] = [];
  private pine: THREE.BufferGeometry | null = null;
  private pineMat: THREE.Material | null = null;

  constructor(detail: THREE.Texture) {
    this.mats = terrainMaterial(detail);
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
        if (!this.chunks.has(key) && !this.queue.some((q) => q.cx === cx0 + ix && q.cz === cz0 + iz)) {
          const ahead = iz < 0 ? 0 : 1;
          this.queue.splice(ahead, 0, { cx: cx0 + ix, cz: cz0 + iz });
        }
      }
    }
    let built = 0;
    while (this.queue.length && built < 2) {
      const job = this.queue.shift()!;
      const key = `${job.cx}:${job.cz}`;
      if (!need.has(key) || this.chunks.has(key)) continue;
      this.chunks.set(key, this.build(job.cx, job.cz));
      built++;
    }
    for (const [key, mesh] of this.chunks) {
      if (!need.has(key)) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
        mesh.children.forEach((c) => {
          const inst = c as THREE.InstancedMesh;
          inst.geometry?.dispose?.();
        });
        this.chunks.delete(key);
      }
    }
    this.count = this.chunks.size;
    return built;
  }

  private build(cx: number, cz: number) {
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEGS, SEGS);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    const sand = new THREE.Color("#c4b48a");
    const rock = new THREE.Color("#6d655c");
    const snow = new THREE.Color("#e7eef4");
    const originX = (cx + 0.5) * SIZE;
    const originZ = (cz + 0.5) * SIZE;
    let trees = 0;
    const spots: { x: number; y: number; z: number; s: number; r: number }[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = originX + pos.getX(i);
      const z = originZ + pos.getZ(i);
      const h = getTerrainHeight(x, z);
      pos.setY(i, h);
      const biome = biomeAt(x, z);
      col.copy(TINT[biome] ?? TINT["Alpine Fjords"]);
      const s = slopeAt(x, z);
      if (s > 0.45) col.lerp(rock, 0.65);
      if (h < 6) col.lerp(sand, 0.45);
      if (h > 210) col.lerp(snow, Math.min(1, (h - 210) / 50));
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
      if (trees < 36 && this.pine && h > 8 && h < 150 && s < 0.42 && hash(i, cx + cz * 13) > 0.86 && biome !== "Salt Flats" && biome !== "Coastal Megacity") {
        spots.push({ x, y: h, z, s: 1.4 + hash(i, 3) * 1.6, r: hash(i, 9) * Math.PI * 2 });
        trees++;
      }
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.mats);
    mesh.position.set(originX, 0, originZ);
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    if (this.pine && this.pineMat && spots.length) {
      const inst = new THREE.InstancedMesh(this.pine, this.pineMat, spots.length);
      const dummy = new THREE.Object3D();
      const m = new THREE.Matrix4();
      for (let i = 0; i < spots.length; i++) {
        dummy.position.set(spots[i].x - originX, spots[i].y, spots[i].z - originZ);
        dummy.rotation.y = spots[i].r;
        dummy.scale.setScalar(spots[i].s);
        dummy.updateMatrix();
        m.copy(dummy.matrix);
        inst.setMatrixAt(i, m);
      }
      inst.instanceMatrix.needsUpdate = true;
      mesh.add(inst);
    }
    this.group.add(mesh);
    return mesh;
  }
}
