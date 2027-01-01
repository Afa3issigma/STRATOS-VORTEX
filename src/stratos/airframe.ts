import * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

// Each animated mesh in the Lumen export has its own local hinge origin.
export function rigMeridian(model: THREE.Object3D) {
  const part = (name: string) => {
    const mesh = model.getObjectByName(name);
    if (!(mesh instanceof THREE.Mesh)) throw new Error("Missing Meridian mesh " + name);
    return mesh;
  };
  model.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    m.side = THREE.DoubleSide;
    if (/Fuselage|Cowls|Core|Tailpipes|Windscreen|Cabin|Rims|Spinners|Wings/.test(mesh.name)) {
      mesh.geometry = toCreasedNormals(mesh.geometry, Math.PI / 5);
    }
    if (mesh.name.endsWith("_Nav") || mesh.name === "Pearl_Beacon") {
      m.emissive.copy(m.color);
      m.emissiveIntensity = 2.6;
    }
  });
  const beacon = part("Pearl_Beacon");
  const rudder = part("Pearl_Rudder");
  const left = part("Pearl_AileronL"),
    right = part("Pearl_AileronR");
  const elevators = [part("Pearl_ElevatorL"), part("Pearl_ElevatorR")];
  const legs = ["L", "R", "N"].map((id) => ["Alloy_Strut", "Rubber_Wheel", "Alloy_Hub"].map((p) => part(p + id)));
  const fans = part("Graphite_Fans");
  // Both fans share one draw. Spin each set of blades around its own hub.
  const phase = { value: 0 };
  fans.material = fans.material.clone();
  fans.material.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.phase = phase;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float phase;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec2 hub=vec2(sign(position.x)*1.66,0.54);
        float c=cos(phase),s=sin(phase);
        transformed.xy=hub+mat2(c,s,-s,c)*(position.xy-hub);`,
      );
  };
  return (dt: number, time: number, roll: number, pitch: number, yaw: number, extension: number, power: number) => {
    const blend = 1 - Math.exp(-11 * dt);
    left.rotation.x += (-roll * 0.36 - left.rotation.x) * blend;
    right.rotation.x = -left.rotation.x;
    for (const e of elevators) e.rotation.x += (-pitch * 0.35 - e.rotation.x) * blend;
    rudder.rotation.y += (-yaw * 0.4 - rudder.rotation.y) * blend;
    beacon.visible = time % 1.35 < 0.085;
    phase.value = (phase.value + dt * (4 + power * 67)) % (Math.PI * 2);
    const retract = 1 - extension * extension * (3 - 2 * extension);
    legs.forEach((leg, i) => {
      for (const piece of leg) {
        piece.visible = extension > 0.01;
        piece.rotation.z = i === 2 ? 0 : (i === 0 ? 1 : -1) * retract * 1.58;
        piece.rotation.x = i === 2 ? 1.58 * retract : 0;
      }
    });
  };
}

// Planar transfers fit the actual wing and fin dimensions in the Lumen file.
export function paintMeridian(model: THREE.Object3D) {
  const transfers: THREE.CanvasTexture[] = [];
  function transfer(name: string, draw: (g: CanvasRenderingContext2D) => void, fin: boolean) {
    const mesh = model.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 512;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 1024, 512);
    draw(g);
    const p = mesh.geometry.attributes.position;
    const uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
    for (let i = 0; i < p.count; i++) {
      if (fin) uv.setXY(i, (p.getZ(i) - 3.6) / 3.4, p.getY(i) / 3.3);
      else uv.setXY(i, Math.abs(p.getX(i)) / 6.1, (2 - p.getZ(i)) / 4.1);
    }
    mesh.geometry.setAttribute("uv", uv);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    mesh.material = mesh.material.clone();
    if (fin) mesh.material.color.set(0xffffff);
    mesh.material.map = map;
    transfers.push(map);
  }
  transfer(
    "Navy_Fin",
    (g) => {
      g.fillStyle = "#142e4d";
      g.fillRect(0, 0, 1024, 512);
      g.scale(1.94, 1);
      for (const [x, y, color] of [
        [311, 269, "#edf7ff"],
        [334, 269, "#f59937"],
      ] as const) {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(x, y + 19);
        g.lineTo(x + 54, y - 42);
        g.lineTo(x + 40, y + 19);
        g.lineTo(x + 32, y + 19);
        g.lineTo(x + 39, y - 13);
        g.lineTo(x + 12, y + 19);
        g.closePath();
        g.fill();
      }
    },
    true,
  );
  transfer(
    "Pearl_Wings",
    (g) => {
      g.strokeStyle = "#909da9";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(180, 152);
      g.lineTo(1005, 408);
      g.moveTo(175, 403);
      g.lineTo(1000, 470);
      for (let x = 300; x < 990; x += 142) {
        g.moveTo(x, 132 + 0.31 * (x - 180));
        g.lineTo(x, 502);
      }
      g.stroke();
      g.fillStyle = "#394654";
      for (const x of [238, 360, 502, 644, 786]) g.fillRect(x, 380 + 0.08 * (x - 180), 26, 4);
      g.strokeStyle = "#788995";
      g.lineWidth = 4;
      g.beginPath();
      g.arc(539, 319, 13, 0, Math.PI * 2);
      g.stroke();
    },
    false,
  );
  return () => transfers.forEach((map) => map.dispose());
}
