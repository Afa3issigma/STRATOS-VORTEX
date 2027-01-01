import * as THREE from "three";
import { biomeAt, elevation, hash } from "./terrain";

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
        vec3 N = normalize(vWNorm);
        vec2 uv = vWPos.xz;
        float patchiness = texture2D(uGrass, uv / 410.0).g;
        float height = vWPos.y + 24.0 * (patchiness - 0.18);
        float steep = smoothstep(0.13, 0.44, 1.0 - N.y);
        float rockM = max(steep, smoothstep(170.0, 330.0, height));
        float snowM = smoothstep(285.0, 365.0, height + N.z * 32.0) * (1.0 - steep);
        float sandM = 1.0 - smoothstep(2.0, 9.0, vWPos.y + patchiness * 7.0);
        vec3 rock = tri(uRock, vWPos, N, 0.013);
        rock *= 0.65 + tri(uRock, vWPos + 33.0, N, 0.069) * 2.0;
        vec3 grass = texture2D(uGrass, uv / 54.0).rgb;
        grass *= mix(vec3(0.56,0.74,0.84), vec3(1.85,1.32,0.85), smoothstep(0.08,0.32,patchiness));
        float beds = texture2D(uRock, uv / 315.0).g;
        rock *= mix(vec3(0.42,0.48,0.54),vec3(1.1,0.98,0.86),smoothstep(0.065,0.34,beds));
        vec3 alb = mix(grass * vec3(0.65,0.74,0.72), rock, rockM);
        alb = mix(alb, vec3(0.54,0.40,0.22) * (0.75 + rock), sandM);
        alb = mix(alb, texture2D(uSnow, uv / 91.0).rgb, snowM);
        alb *= mix(0.46, 1.0, smoothstep(0.0, 2.8, vWPos.y));
        diffuseColor.rgb = alb * (0.88 + diffuseColor.rgb * 0.42);
        roughnessFactor = mix(0.94, 0.77, rockM);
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
        heights[j * n + i] = elevation(cx * SIZE + i * step, cz * SIZE + j * step);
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
    // Central differences sample across tile boundaries to avoid lighting seams.
    const normals = geo.attributes.normal;
    const normal = new THREE.Vector3();
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        if (i && j && i < SEGS && j < SEGS) continue;
        const x = cx * SIZE + i * step;
        const z = cz * SIZE + j * step;
        normal.set(elevation(x-step,z) - elevation(x+step,z), 2*step,
          elevation(x,z-step) - elevation(x,z+step)).normalize();
        normals.setXYZ(j*n+i, normal.x, normal.y, normal.z);
      }
    }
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
