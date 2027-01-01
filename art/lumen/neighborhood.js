// Run in a fresh Lumen Automate scene. Download the scene GLB to
// src/stratos/assets/models/neighborhood.glb. The front door faces +Z.
/* global lumen */
if (lumen.objects.some((o) => !["Cube", "Sun", "Camera", "Fill"].includes(o.name)))
  throw new Error("Start in a new scene");
for (const obj of lumen.objects) lumen.delete(obj.id);
let address = 0;
function building(name, width, depth, levels, wall, roof, style) {
  const parts = {};
  function prism(color, x, y, z, w, h, d, pitch = 0) {
    const part = parts[color] || (parts[color] = { points: [], faces: [] });
    const start = part.points.length / 3;
    const profile = [
      [-w / 2, 0],
      [w / 2, 0],
      [w / 2, h],
    ];
    if (pitch) profile.push([0, h + pitch]);
    profile.push([-w / 2, h]);
    const n = profile.length;
    for (const side of [-1, 1]) for (const [dx, dy] of profile) part.points.push(x + dx, y + dy, z + (side * d) / 2);
    const ids = profile.map((_, i) => start + i);
    part.faces.push(
      ids.slice().reverse(),
      ids.map((i) => i + n),
    );
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      part.faces.push([start + i, start + j, start + j + n, start + i + n]);
    }
  }
  const glass = "#304654",
    trim = "#dfd5c2",
    shadow = "#364047",
    h = levels * 3.12;
  const flat = style === "block",
    rise = flat ? 0 : width * 0.235;
  prism(wall, 0, -1.9, 0, width, h + 1.9, depth, rise);
  prism("#827b73", 0, -1.95, 0, width + 0.16, 2.26, depth + 0.16);
  if (flat) {
    prism(trim, 0, h, 0, width + 0.46, 0.43, depth + 0.46);
    prism(roof, 0, h + 0.43, 0, width - 0.5, 0.07, depth - 0.5);
    prism(wall, -width * 0.22, h + 0.49, -1, 3.5, 1.92, 4);
    prism(shadow, -width * 0.22, h + 2.41, -1, 3.8, 0.18, 4.3);
    for (let i = 0; i < 3; i++) prism("#b5b6ae", width * 0.32, h + 0.49, -3 + i * 2.3, 1.6, 0.95, 1.5);
  } else {
    // Parallel roof planes with an overhanging eave and ridge cap.
    for (const s of [-1, 1]) {
      const part = parts[roof] || (parts[roof] = { points: [], faces: [] });
      const base = part.points.length / 3;
      for (const dz of [-depth / 2 - 0.38, depth / 2 + 0.38]) {
        for (const [x, y] of [
          [0, rise - 0.02],
          [width / 2 + 0.42, -0.22],
          [width / 2 + 0.42, 0.04],
          [0, rise + 0.24],
        ])
          part.points.push(s * x, h + y, dz);
      }
      for (const face of [
        [0, 3, 2, 1],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [1, 2, 6, 5],
        [2, 3, 7, 6],
        [3, 0, 4, 7],
      ]) {
        part.faces.push((s > 0 ? face : face.reverse()).map((i) => base + i));
      }
    }
    prism(roof, 0, h + rise + 0.14, 0, 0.25, 0.18, depth + 0.9);
    prism("#816659", width * 0.24, h - 0.1, -depth * 0.23, 0.8, rise + 0.6, 0.8);
    prism(shadow, width * 0.24, h + rise + 0.5, -depth * 0.23, 0.94, 0.16, 0.94);
    prism(glass, 0, h + 0.2, depth / 2, 0.85, 0.75, 0.08);
  }
  for (let i = 0; i < levels; i++) {
    const y = i * 3.12;
    for (const sign of [-1, 1]) {
      for (let j = 0; j < (flat ? 5 : 3); j++) {
        const x = width * ((j + 0.5) / (flat ? 5 : 3) - 0.5);
        if (i === 0 && sign === 1 && j === (flat ? 2 : 1)) continue;
        prism(glass, x, y + 1.01, (sign * depth) / 2, flat ? 1.9 : 1.48, 1.5, 0.12);
      }
      for (let j = -1; j <= 1; j++) prism(glass, (sign * width) / 2, y + 1.04, j * depth * 0.31, 0.14, 1.48, 1.76);
    }
    if (flat && i > 0) {
      prism(trim, 0, y, depth / 2 + 0.33, width - 0.55, 0.22, 1.1);
      prism(shadow, 0, y + 0.22, depth / 2 + 0.8, width - 0.58, 0.56, 0.09);
    }
  }
  prism(shadow, 0, 0, depth / 2 + 0.06, style === "barn" ? 4.2 : 1.54, 2.45, 0.19);
  prism(trim, 0, 0.04, depth / 2 + 0.5, 2.55, 0.25, 1.12);
  if (style !== "barn") {
    prism(roof, 0, 2.55, depth / 2 + 0.65, 3.6, 0.2, 1.55);
    for (const s of [-1, 1]) prism(trim, s * 1.5, 0, depth / 2 + 1.18, 0.16, 2.6, 0.16);
  }
  if (style === "villa") {
    prism(wall, -width / 2 - 1.5, -1.6, -1.2, 3.3, 4.47, 6.1);
    prism(roof, -width / 2 - 1.5, 2.87, -1.2, 3.8, 0.22, 6.5);
    prism(shadow, -width / 2 - 1.5, 0, 1.9, 2.8, 2.32, 0.1);
  }
  let layer = 0;
  for (const [color, part] of Object.entries(parts)) {
    lumen.mesh(name + "_" + layer++, part.points, part.faces, [address, 0, 0]);
    lumen.material("$last", { color, roughness: 0.8, metalness: 0.02 });
  }
  address += 23;
}
building("Cottage", 7.4, 9, 1, "#dcd3bd", "#464b54", "gable");
building("Villa", 7.8, 9.5, 2, "#eedec8", "#964b35", "villa");
building("Barn", 9.4, 13, 1, "#8b4937", "#534f48", "barn");
building("Lodge", 8.2, 10.2, 2, "#9a7858", "#414543", "gable");
building("Terrace", 10.8, 11, 3, "#b98964", "#584b45", "gable");
building("Brick", 15, 11, 4, "#99624e", "#706b5d", "block");
building("Court", 16, 12, 6, "#d1c5ac", "#656872", "block");
building("Shop", 12, 10, 2, "#c3ad8c", "#595f62", "block");
lumen.exportGLB();
