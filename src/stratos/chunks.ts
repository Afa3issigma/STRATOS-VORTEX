import * as THREE from "three";
import type { Surfaces } from "./surfaces";
import { biomeAt, elevation, hash, runway, runwayDistance, valleyWeight, vnoise } from "./terrain";

import { forestShadows, canopyMaterial, runwayPaint, woodland } from "./valley";
import { district, roadDistance, nearHarbor, ROAD_X, ROAD_Z } from "./countryside";
import { batch, cottage, distantPine, pineGeometry, type Site } from "./scenery";

import { Horizon, SIZE, SEGS } from "./horizon";
const RADIUS = 3;
const SPAN = RADIUS * 2 + 1;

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

function terrainMaterial(
  surfaces: Surfaces,
  markings: THREE.Texture,
  occlusion: THREE.DataArrayTexture,
  trees: THREE.IUniform<boolean>,
) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.02 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOcclusion = { value: occlusion };
    shader.uniforms.uTrees = trees;
    shader.uniforms.uPaint = { value: markings };
    shader.uniforms.uRock = { value: surfaces.rock };
    shader.uniforms.uGrass = { value: surfaces.grass };
    shader.uniforms.uHeath = { value: surfaces.heath };
    shader.uniforms.uSand = { value: surfaces.sand };
    shader.uniforms.uAsphalt = { value: surfaces.asphalt };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;\nattribute vec4 parcel;\nvarying vec4 vParcel;",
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
        varying vec4 vParcel;
        uniform highp sampler2DArray uOcclusion;
        uniform bool uTrees;
        uniform sampler2D uPaint;
        uniform sampler2D uRock;
        uniform sampler2D uGrass;
        uniform sampler2D uHeath;
        uniform sampler2D uSand;
        uniform sampler2D uAsphalt;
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
        // Blend broad vegetation bands with close detail at independent scales.
        vec2 rotated = mat2(0.8,0.6,-0.6,0.8) * uv;
        vec3 heath = texture2D(uHeath,rotated/176.0).rgb;
        float patchiness = texture2D(uGrass,uv/486.0).g;
        float height = vWPos.y + 70.0 * (patchiness - 0.24) + 54.0 * (heath.r-0.17);
        float slope = 1.0-clamp(N.y,0.0,1.0);
        float steep = smoothstep(0.068,0.34,slope + (heath.g-0.12)*0.37);
        float rockM = max(steep, smoothstep(175.0,345.0,height));
        float snowM = smoothstep(347.0,423.0,height+N.z*46.0)*(1.0-steep);
        float sandM = 1.0-smoothstep(1.0,6.5,vWPos.y+heath.g*12.0);
        vec3 strata = tri(uRock,vWPos,N,1.0/93.0);
        float stone = dot(strata,vec3(0.48,0.44,0.08));
        vec3 rock = mix(strata,vec3(stone),0.82)*vec3(1.12,1.2,1.28);
        rock *= 0.62 + tri(uRock,vWPos+33.0,N,1.0/19.0).r*2.2;
        vec3 grass = texture2D(uGrass,uv/17.0).rgb * vec3(0.29,0.73,0.5);
        grass *= mix(vec3(0.43,0.6,0.71),vec3(1.58,1.22,1.13),smoothstep(0.11,0.35,patchiness));
        grass *= 0.58 + heath.r * 2.4;
        vec3 alb = mix(grass,rock,rockM);
        alb = mix(alb,texture2D(uSand,uv/45.0).rgb*vec3(1.4,1.31,1.12),sandM);
        alb = mix(alb,vec3(0.72,0.8,0.88)*(0.86+stone),snowM);
        alb *= mix(0.35,1.0,smoothstep(0.0,2.8,vWPos.y));
        // Fields follow the same warped grid as village roads and tree lines.
        vec2 strip = uv - vec2(${runway.x}.0, ${runway.z}.0);
        vec2 extent = vec2(${runway.width}.0, ${runway.length}.0);
        vec2 edge = abs(strip) - extent * 0.5;
        float apron = max(edge.x,edge.y);
        float valley = smoothstep(0.,1200.,3600.-abs(uv.y-5600.))*smoothstep(0.,1400.,4200.-abs(strip.x));
        vec2 block = vec2(${ROAD_X}.0, ${ROAD_Z}.0);
        vec2 tile = vParcel.xy / block;
        vec2 field = tile * vec2(3.0, 4.0);
        float seed = fract(sin(dot(floor(field),vec2(81.7,139.4))) * 4587.2);
        vec2 border = abs(fract(field + 0.5) - 0.5);
        float hedges = 1.0 - smoothstep(0.004,0.028,min(border.x,border.y));
        float rows = field.x * 112.0;
        float furrows = 0.94 + 0.06 * sin(rows) * (1.0 - smoothstep(0.8,3.0,fwidth(rows)));
        vec3 crop = mix(vec3(0.05,0.124,0.038),vec3(0.43,0.292,0.068),seed*seed);
        vec3 pasture = mix(vec3(0.048,0.14,0.022),vec3(0.19,0.31,0.065),seed);
        pasture = mix(pasture,vec3(0.47,0.38,0.135),smoothstep(0.71,0.94,seed));
        crop = mix(crop,pasture,valley);
        crop *= furrows * (0.64 + grass.g * 1.7) * (1.0 - hedges * 0.58);
        float inland = smoothstep(4.0,10.0,vWPos.y) * (1.0 - smoothstep(70.0,155.0,height));
        float farms = inland * smoothstep(0.88,0.99,N.y) * smoothstep(0.37,0.62,vParcel.z);
        farms = mix(farms,1.0-smoothstep(0.03,0.19,slope),valley);
        alb = mix(alb,crop,farms * 0.91);
        vec3 forest = vec3(0.017,0.046,0.012) * (0.52 + grass.g*3.0);
        alb = mix(alb,forest,vParcel.w);
        vec2 distRoad = abs(fract(tile + 0.5) - 0.5) * block;
        float rd = min(distRoad.x,distRoad.y);
        float aa = clamp(fwidth(rd),0.3,4.0);
        float asphalt = 1.0 - smoothstep(3.2-aa,3.2+aa,rd);
        float verge = 1.0 - smoothstep(4.6-aa,4.6+aa,rd);
        vec3 road = mix(vec3(0.23,0.18,0.12),texture2D(uAsphalt,uv/10.0).rgb*0.46,asphalt);
        alb = mix(alb,road,verge * smoothstep(0.76,0.93,N.y) * inland);
        if (apron < 66.0) {
          vec3 turf = vec3(0.30,0.34,0.096)*(0.56 + grass.g*1.7);
          alb = mix(turf,alb,smoothstep(48.0,66.0,apron));
          vec2 ru = strip / extent + 0.5;
          float paint = texture2D(uPaint,ru).a;
          vec3 tarmac = texture2D(uAsphalt,uv/24.0).rgb*0.35;
          tarmac *= 0.72 + 0.28 * smoothstep(1.0,4.0,abs(abs(strip.x)-3.0));
          vec3 surface = mix(tarmac, vec3(0.92,0.94,0.88),paint);
          float blur = clamp(fwidth(apron),0.2,2.0);
          alb = mix(surface,alb,smoothstep(-blur,blur,apron));
        }
        // Broad bands of cloud shade reveal the contours of distant hills.
        alb *= 1.0 - valley * 0.42 * smoothstep(0.12,0.23,texture2D(uHeath,uv/2700.0).r);
        float range = distance(uv,cameraPosition.xz);
        if (uTrees && range < 1900.0 && valley > 0.0) {
          vec2 grid = uv / ${SIZE}.0;
          vec2 slot = mod(floor(grid),${SPAN}.0);
          float shade = texture(uOcclusion,vec3(fract(grid),slot.x + slot.y * ${SPAN}.0)).r;
          alb *= 1.0 - shade * (1.0-smoothstep(1350.0,1900.0,range));
        }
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
  private readonly horizon: Horizon;
  private readonly chunks = new Map<string, THREE.Mesh>();
  private readonly queued = new Set<string>();
  private readonly order: string[] = [];
  private readonly shadows = forestShadows(SPAN, SIZE);
  private readonly showTrees = { value: true };
  private readonly markings = runwayPaint();
  private readonly leaf = canopyMaterial();
  private readonly crown = new THREE.PlaneGeometry(1, 1.12).translate(0, 0.51, 0);
  private readonly stands = new Map<THREE.Mesh, THREE.InstancedMesh>();
  private readonly lowPine = distantPine();
  private pine = this.lowPine;
  private readonly house = cottage();
  private readonly paint = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly woods = new Map<THREE.Mesh, THREE.InstancedMesh>();
  foliage = true;

  constructor(surfaces: Surfaces) {
    this.material = terrainMaterial(surfaces, this.markings, this.shadows.texture, this.showTrees);
    this.horizon = new Horizon(this.material);
    this.group.add(this.horizon);
    this.group.name = "chunks";
  }

  setPine(model: THREE.Object3D) {
    this.pine = pineGeometry(model);
  }

  private release(mesh: THREE.Mesh) {
    this.woods.delete(mesh);
    this.stands.delete(mesh);
    for (const child of mesh.children) if (child instanceof THREE.InstancedMesh) child.dispose();
    this.group.remove(mesh);
    mesh.geometry.dispose();
  }

  dispose() {
    for (const mesh of this.chunks.values()) this.release(mesh);
    this.chunks.clear();
    this.pine.dispose();
    if (this.pine !== this.lowPine) this.lowPine.dispose();
    this.horizon.dispose();
    this.markings.dispose();
    this.shadows.texture.dispose();
    this.leaf.map?.dispose();
    this.leaf.dispose();
    this.crown.dispose();
    this.house.dispose();
    this.paint.dispose();
    this.material.dispose();
  }

  update(x: number, z: number, preload = false) {
    this.showTrees.value = this.foliage;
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
    while (this.order.length && (preload || built < 2)) {
      const key = this.order.shift()!;
      this.queued.delete(key);
      if (!need.has(key) || this.chunks.has(key)) continue;
      const [cx, cz] = key.split(":").map(Number);
      this.chunks.set(key, this.build(cx, cz));
      built++;
    }
    for (const [key, mesh] of this.chunks) {
      if (need.has(key)) {
        const stand = this.stands.get(mesh);
        if (stand) stand.visible = this.foliage;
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
    if (built) this.horizon.sync(cx0, cz0, this.chunks);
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
    const crowns: Site[] = [];
    const spots: Site[] = [];
    const homes: Site[] = [];
    const parcel = new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4);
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
        const density = woodland(x, z, h, u, v);
        parcel.setXYZW(idx, u, v, farmland, density);
        if (runwayDistance(x, z) < 65) continue;
        if (i === SEGS || j === SEGS || h < 8 || h > 205 || slope > 0.59 || nearHarbor(x, z)) continue;
        const distance = roadDistance(u, v);
        const a = hash(x, z);
        const b = hash(z + 7, x - 33);
        if (density > 0 && distance > 8 && a < density) {
          crowns.push({
            x: x - cx * SIZE - SIZE / 2 + (b - 0.5) * 10,
            y: h - 0.8,
            z: z - cz * SIZE - SIZE / 2 + (hash(x + 1, z) - 0.5) * 10,
            scale: (9 + hash(x - 4, z) * 8) * (density < 0.65 ? 0.63 : 1),
            yaw: 0,
            shade: 0.44 + b * 0.8,
          });
        } else if (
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
          valleyWeight(x, z) < 0.5 &&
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
            scale: 2.25 + hash(x - 4, z) * 2.85,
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
    this.shadows.bake(cx, cz, crowns);
    if (crowns.length) {
      const stand = batch(crowns, this.crown, this.leaf);
      this.stands.set(mesh, stand);
      mesh.add(stand);
    }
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
