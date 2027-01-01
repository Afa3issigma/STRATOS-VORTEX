import * as THREE from "three";
import type { Plan } from "./settlements";

// Rasterize curving streets and driveways onto the height field, avoiding
// floating road meshes. Slots are shared only by tiles outside the active ring.
export function streetMap(span: number, size: number) {
  const res = 512,
    pixels = res * res;
  const data = new Uint8Array(pixels * span * span * 2);
  const texture = new THREE.DataArrayTexture(data, res, res, span * span);
  texture.format = THREE.RGFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = res;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const used = new Set<number>();
  function bake(cx: number, cz: number, plan: Plan) {
    const layer = THREE.MathUtils.euclideanModulo(cx, span) + span * THREE.MathUtils.euclideanModulo(cz, span);
    const start = layer * pixels * 2;
    if (!plan.roads.length && !plan.lots.length) {
      if (used.delete(layer)) {
        data.fill(0, start, start + pixels * 2);
        texture.addLayerUpdate(layer);
        texture.needsUpdate = true;
      }
      return;
    }
    used.add(layer);
    ctx.resetTransform();
    ctx.clearRect(0, 0, res, res);
    ctx.scale(res / size, res / size);
    ctx.translate(-cx * size, -cz * size);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const lot of plan.lots) {
      ctx.save();
      ctx.translate(lot.x, lot.z);
      ctx.rotate(-lot.yaw);
      const w = lot.radius;
      ctx.fillStyle = lot.type >= 5 ? "#999" : "#575";
      ctx.fillRect(-w, -w, w * 2, w * 2);
      ctx.fillStyle = "#383838";
      ctx.fillRect(-w * 0.92 - 1, -w * 0.8 - 2, w * 1.65, w * 1.5);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(lot.x, lot.z);
      ctx.lineTo(...lot.front);
      ctx.strokeStyle = "#bababa";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // Paint all shoulders before the asphalt, so junctions stay open.
    for (let pass = 0; pass < 3; pass++) {
      for (const road of plan.roads) {
        if (pass === 2 && road.width < 7) continue;
        ctx.lineWidth = pass === 0 ? road.width + (road.urban ? 4.8 : 2.2) : pass === 1 ? road.width : 0.52;
        ctx.strokeStyle = pass === 0 ? "#aaa" : pass === 1 ? (road.width < 6 ? "#787878" : "#505050") : "#eee";
        ctx.setLineDash(pass === 2 ? [4, 6] : []);
        ctx.beginPath();
        for (const [x, z] of road.points) ctx.lineTo(x, z);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    const rgba = ctx.getImageData(0, 0, res, res).data;
    for (let i = 0; i < pixels; i++) {
      data[start + 2 * i] = rgba[i * 4];
      data[start + 2 * i + 1] = rgba[i * 4 + 3];
    }
    texture.addLayerUpdate(layer);
    texture.needsUpdate = true;
  }
  function occupied(cx: number, cz: number, x: number, z: number) {
    const layer = THREE.MathUtils.euclideanModulo(cx, span) + span * THREE.MathUtils.euclideanModulo(cz, span);
    if (!used.has(layer)) return false;
    const u = Math.floor((x / size - cx) * res),
      v = Math.floor((z / size - cz) * res);
    for (let i = -4; i <= 4; i += 2)
      for (let j = -4; j <= 4; j += 2) {
        if (
          u + i >= 0 &&
          u + i < res &&
          v + j >= 0 &&
          v + j < res &&
          data[2 * (layer * pixels + (v + j) * res + u + i) + 1] > 48
        )
          return true;
      }
    return false;
  }
  return { texture, bake, occupied };
}
