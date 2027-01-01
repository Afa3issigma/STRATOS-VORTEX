// Lumen Automate • run in a new scene, then download the scene GLB.
// Metres, Y up. Objects are batched by finish within each building.
// The street address and texture phase are assigned by the game.
/* global lumen */
if (lumen.objects.some((o) => !["Cube", "Camera", "Sun", "Fill"].includes(o.name))) {
  throw new Error("Open a new Lumen scene before running the waterfront script.");
}
for (const o of lumen.objects) lumen.delete(o.id);

const finishes = {
  Glass: ["#446680", 0.24, 0.46],
  Stone: ["#c6bfb2", 0.8, 0.03],
  Frame: ["#223845", 0.41, 0.45],
  Trim: ["#d3d8da", 0.33, 0.62],
  Bronze: ["#a76643", 0.48, 0.48],
  Roof: ["#546068", 0.72, 0.16],
  Lobby: ["#1c313c", 0.21, 0.45],
  Beacon: ["#ff5430", 0.3, 0.1],
};

function build(name, address, levels, width, depth, style) {
  const batches = {};
  // Extrude a clipped rectangle, keeping each face editable.
  function slab(finish, x, base, z, w, h, d, cut = 0) {
    const data = batches[finish] || (batches[finish] = { points: [], faces: [] });
    const start = data.points.length / 3;
    const a = w / 2,
      b = d / 2,
      c = cut;
    const outline =
      c > 0
        ? [
            [-a + c, -b],
            [a - c, -b],
            [a, -b + c],
            [a, b - c],
            [a - c, b],
            [-a + c, b],
            [-a, b - c],
            [-a, -b + c],
          ]
        : [
            [-a, -b],
            [a, -b],
            [a, b],
            [-a, b],
          ];
    const n = outline.length;
    for (const y of [base, base + h]) {
      for (const [u, v] of outline) data.points.push(x + u, y, z + v);
    }
    const lower = outline.map((_, i) => start + i);
    data.faces.push(lower, lower.map((i) => i + n).reverse());
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      data.faces.push([start + i, start + i + n, start + j + n, start + j]);
    }
  }

  const accent = style === 1 ? "Bronze" : style === 2 ? "Stone" : "Trim";
  slab("Stone", 0, 0, 0, width + 1.6, 0.55, depth + 1.6, 0.6);
  slab("Lobby", 0, 0.55, 0, width - 1, 4.5, depth - 1, 0.9);
  for (const sign of [-1, 1]) {
    for (let k = -2; k <= 2; k++) slab(accent, (k * width) / 5, 0.55, sign * (depth / 2 - 0.2), 0.58, 4.55, 0.6);
    slab("Frame", 0, 3.9, sign * (depth / 2 + 0.55), 8.4, 0.27, 2.3);
  }
  slab(accent, 0, 5, 0, width + 1, 0.7, depth + 1, 0.7);
  const floor = 3.55;
  let y = 5.7;
  const sections = style === 3 ? [27, 11, 9] : style === 2 ? [22, 10] : [levels];
  for (let tier = 0; tier < sections.length; tier++) {
    const count = sections[tier];
    const w = width - tier * 4.2,
      d = depth - tier * 2.3;
    const cut = style === 3 ? 2 : 0.55;
    const h = count * floor;
    slab("Glass", 0, y, 0, w, h, d, cut);
    for (let i = 1; i <= count; i++) {
      const balcony = style === 1 && i % 2 === 0;
      const lip = balcony ? 1.4 : 0.24;
      slab(balcony ? "Stone" : "Frame", 0, y + i * floor - 0.28, 0, w + lip, 0.28, d + lip, cut);
    }
    for (const sign of [-1, 1]) {
      const bays = style === 2 ? 8 : 5;
      for (let i = 0; i <= bays; i++) {
        const x = (i / bays - 0.5) * (w - 2 * cut - 0.6);
        slab(accent, x, y, (sign * d) / 2, style === 2 ? 0.55 : 0.22, h, 0.54);
      }
      for (let i = -2; i <= 2; i++) slab(accent, (sign * w) / 2, y, (i * (d - 2 * cut - 0.6)) / 4, 0.52, h, 0.32);
      if (style === 3) slab("Trim", sign * w * 0.19, y, 0, 0.5, h + 1.1, d + 1);
    }
    y += h;
    slab(accent, 0, y, 0, w + 0.66, 0.46, d + 0.66, cut);
    slab("Roof", 0, y + 0.46, 0, w, 0.32, d, cut);
    y += 0.78;
  }

  slab("Stone", 0, y, 0, 9, 3.8, 5.7);
  slab("Frame", 0, y + 3.8, 0, 9.4, 0.42, 6.1);
  for (const s of [-1, 1]) {
    for (let k = -1; k <= 1; k++) {
      slab("Trim", s * 6.4, y, k * 2.8, 2.1, 1.6, 2.3);
      slab("Frame", s * 6.4, y + 1.6, k * 2.8, 1.6, 0.1, 1.72);
    }
  }
  if (levels >= 30) {
    const mast = style === 3 ? 12 : 5;
    slab("Trim", 0, y + 4.22, 0, 0.32, mast, 0.32);
    slab("Beacon", 0, y + 4.22 + mast, 0, 0.44, 0.5, 0.44);
  }
  for (const [finish, data] of Object.entries(batches)) {
    lumen.mesh(name + "_" + finish, data.points, data.faces, [address, 0, 0]);
    const [color, roughness, metalness] = finishes[finish];
    lumen.material("$last", { color, roughness, metalness });
    lumen.uv("$last", "box");
  }
}
build("Quay", -60, 10, 28, 17, 0);
build("Terrace", -20, 18, 26, 18, 1);
build("Arcade", 20, 32, 29, 19, 2);
build("Summit", 60, 47, 30, 20, 3);
lumen.exportGLB();
