import * as THREE from "three";
import { biomeAt, elevation, hash, vnoise } from "./terrain";

import { district, roadDistance, nearHarbor, ROAD_X, ROAD_Z } from "./countryside";
import { batch, cottage, distantPine, pineGeometry, type Site } from "./scenery";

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
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;\nattribute vec3 parcel;\nvarying vec3 vParcel;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvParcel = parcel; vWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNorm = normalize(mat3(modelMatrix) * normal);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vWPos;
        varying vec3 vWNorm;
        varying vec3 vParcel;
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
        // Fields follow the same warped grid as village roads and tree lines.
        vec2 block = vec2(${ROAD_X}.0, ${ROAD_Z}.0);
        vec2 tile = vParcel.xy / block;
        vec2 field = tile * vec2(3.0, 4.0);
        float seed = fract(sin(dot(floor(field),vec2(81.7,139.4))) * 4587.2);
        vec2 border = abs(fract(field + 0.5) - 0.5);
        float hedges = 1.0 - smoothstep(0.004,0.028,min(border.x,border.y));
        float rows = field.x * 112.0;
        float furrows = 0.94 + 0.06 * sin(rows) * (1.0 - smoothstep(0.8,3.0,fwidth(rows)));
        vec3 crop = mix(vec3(0.05,0.124,0.038),vec3(0.43,0.292,0.068),seed*seed);
        crop *= furrows * (0.64 + grass.g * 1.7) * (1.0 - hedges * 0.58);
        float inland = smoothstep(4.0,10.0,vWPos.y) * (1.0 - smoothstep(70.0,155.0,height));
        float farms = inland * smoothstep(0.88,0.99,N.y) * smoothstep(0.37,0.62,vParcel.z);
        alb = mix(alb,crop,farms * 0.91);
        vec2 distRoad = abs(fract(tile + 0.5) - 0.5) * block;
        float rd = min(distRoad.x,distRoad.y);
        float aa = clamp(fwidth(rd),0.3,4.0);
        float asphalt = 1.0 - smoothstep(3.2-aa,3.2+aa,rd);
        float verge = 1.0 - smoothstep(4.6-aa,4.6+aa,rd);
        vec3 road = mix(vec3(0.23,0.18,0.12),vec3(0.049,0.056,0.064),asphalt);
        alb = mix(alb,road,verge * smoothstep(0.76,0.93,N.y) * inland);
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
  private readonly lowPine = distantPine();
  private pine = this.lowPine;
  private readonly house = cottage();
  private readonly paint = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly woods = new Map<THREE.Mesh, THREE.InstancedMesh>();
  foliage = true;

  constructor(surfaces: { rock: THREE.Texture; grass: THREE.Texture; snow: THREE.Texture }) {
    this.material = terrainMaterial(surfaces);
    this.group.name = "chunks";
  }

  setPine(model: THREE.Object3D) {
    this.pine = pineGeometry(model);
  }

  private release(mesh: THREE.Mesh) {
    this.woods.delete(mesh);
    for (const child of mesh.children) if (child instanceof THREE.InstancedMesh) child.dispose();
    this.group.remove(mesh);
    mesh.geometry.dispose();
  }

  dispose() {
    for (const mesh of this.chunks.values()) this.release(mesh);
    this.chunks.clear();
    this.pine.dispose();
    if (this.pine !== this.lowPine) this.lowPine.dispose();
    this.house.dispose();
    this.paint.dispose();
    this.material.dispose();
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
      if (need.has(key)) {
        const trees = this.woods.get(mesh);
        if (trees) {
          const distance = Math.hypot(x - mesh.position.x, z - mesh.position.z);
          trees.visible = this.foliage && distance < 1800;
          trees.geometry = distance < 815 ? this.pine : this.lowPine;
        }
        continue;
      }
      this.release(mesh);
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
    const spots: Site[] = [];
    const homes: Site[] = [];
    const parcel = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    geo.setAttribute("parcel", parcel);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const idx = j * n + i;
        const h = heights[idx];
        pos.setY(idx, h);
        const il = Math.max(0, i - 1);
        const ir = Math.min(n - 1, i + 1);
        const jd = Math.max(0, j - 1);
        const ju = Math.min(n - 1, j + 1);
        const slope =
          Math.hypot(heights[j * n + ir] - heights[j * n + il], heights[ju * n + i] - heights[jd * n + i]) / (2 * step);
        const biome = biomeAt(cx * SIZE + i * step, cz * SIZE + j * step);
        col.set(TINT[biome] ?? TINT["Alpine Fjords"]);
        if (h < 5) col.lerp(sand, 0.4);
        colors[idx * 3] = col.r;
        colors[idx * 3 + 1] = col.g;
        colors[idx * 3 + 2] = col.b;
        const x = cx * SIZE + i * step;
        const z = cz * SIZE + j * step;
        const { u, v } = district(x, z);
        const farmland = vnoise(x / 280 + 19, z / 280 - 3);
        parcel.setXYZ(idx, u, v, farmland);
        if (i === SEGS || j === SEGS || h < 8 || h > 205 || slope > 0.59 || nearHarbor(x, z)) continue;
        const distance = roadDistance(u, v);
        const a = hash(x, z);
        const b = hash(z + 7, x - 33);
        if (
          distance >= 11 &&
          distance < 23 &&
          slope < 0.18 &&
          h < 95 &&
          farmland > 0.51 &&
          i % 2 === 0 &&
          j % 2 === 0 &&
          a > 0.21
        ) {
          const next = district(x + 1, z);
          homes.push({
            x: x - cx * SIZE - SIZE / 2,
            y: h,
            z: z - cz * SIZE - SIZE / 2,
            scale: 0.8 + b * 0.36,
            yaw: Math.atan2(next.v - v, next.u - u),
            shade: 0.42 + a * 0.78,
          });
        } else if (
          distance > 10 &&
          biome !== "Salt Flats" &&
          biome !== "Coastal Megacity" &&
          (farmland < 0.49 || slope > 0.24 || h > 115) &&
          a < 0.47 * Math.max(0, vnoise(x / 98, z / 98) - 0.27)
        ) {
          spots.push({
            x: x - cx * SIZE - SIZE / 2 + (b - 0.5) * 5,
            y: h - 0.75,
            z: z - cz * SIZE - SIZE / 2 + (hash(x + 1, z) - 0.5) * 5,
            scale: 1.45 + hash(x - 4, z) * 2.1,
            yaw: b * 6.28,
            shade: 0.57 + b * 0.59,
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
        normal
          .set(
            elevation(x - step, z) - elevation(x + step, z),
            2 * step,
            elevation(x, z - step) - elevation(x, z + step),
          )
          .normalize();
        normals.setXYZ(j * n + i, normal.x, normal.y, normal.z);
      }
    }
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set((cx + 0.5) * SIZE, 0, (cz + 0.5) * SIZE);
    mesh.receiveShadow = true;
    if (spots.length) {
      const trees = batch(spots, this.lowPine, this.paint);
      this.woods.set(mesh, trees);
      mesh.add(trees);
    }
    if (homes.length) mesh.add(batch(homes, this.house, this.paint));
    this.group.add(mesh);
    return mesh;
  }
}
