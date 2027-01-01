// Meridian • original light jet for Lumen Automate. Metres, Y up, nose -Z.
// Run in a new scene, then Download scene GLB as src/stratos/assets/models/jet.glb.
/* global lumen */
if (lumen.objects.some((o) => !["Cube", "Sun", "Fill", "Camera"].includes(o.name)))
  throw new Error("Start with a new scene");
for (const o of lumen.objects) lumen.delete(o.id);
const paints = {
  Pearl: ["#f6f8fa", 0.26, 0.12],
  Navy: ["#142e4d", 0.28, 0.22],
  Copper: ["#f59937", 0.28, 0.21],
  Alloy: ["#afbbc4", 0.3, 0.64],
  Rubber: ["#14171e", 0.82, 0.04],
  Glass: ["#122a3a", 0.13, 0.42],
  Graphite: ["#394654", 0.4, 0.45],
  Red: ["#fd1e14", 0.23, 0],
  Green: ["#22ff91", 0.23, 0],
};
const batches = {};
function surface(label, points, faces, pivot = [0, 0, 0]) {
  const part = batches[label] || (batches[label] = { v: [], f: [], pivot });
  const base = part.v.length / 3;
  for (const p of points) part.v.push(p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]);
  for (const f of faces) part.f.push(f.map((i) => i + base));
}
// Join a series of cross sections with individually editable faces.
function loft(label, rings, reverse = false, caps = true, pivot) {
  const n = rings[0].length,
    end = (rings.length - 1) * n,
    faces = [];
  for (let j = 0; j < end; j += n) {
    for (let i = 0; i < n; i++) {
      const a = j + i,
        b = j + ((i + 1) % n);
      faces.push([a, a + n, b + n, b]);
    }
  }
  if (caps) {
    faces.push(
      rings[0].map((_, i) => i),
      rings[0].map((_, i) => end + n - 1 - i),
    );
  }
  surface(label, rings.flat(), reverse ? faces.map((f) => f.reverse()) : faces, pivot);
}
function circle(n, fn) {
  return Array.from({ length: n }, (_, i) => fn(Math.sin((i * 2 * Math.PI) / n), Math.cos((i * 2 * Math.PI) / n)));
}
function tube(label, x, y, sections, caps = true, n = 32) {
  loft(
    label,
    sections.map(([z, r]) => circle(n, (a, b) => [x + a * r, y + b * r, z])),
    false,
    caps,
  );
}
const frames = [
  [-7.15, 0.025, 0.03, -0.27],
  [-7.04, 0.19, 0.15, -0.26],
  [-6.7, 0.41, 0.33, -0.22],
  [-6.15, 0.64, 0.5, -0.16],
  [-5.62, 0.8, 0.65, -0.1],
  [-5.28, 0.86, 0.75, -0.04],
  [-4.65, 0.96, 0.94, 0.05],
  [-4.25, 0.985, 1.0, 0.08],
  [-3.6, 1, 1.02, 0.08],
  [1.95, 1, 1.02, 0.08],
  [3.1, 0.94, 0.96, 0.115],
  [4.5, 0.7, 0.72, 0.235],
  [5.6, 0.465, 0.48, 0.38],
  [6.6, 0.24, 0.25, 0.52],
  [7.12, 0.081, 0.087, 0.59],
];
function hull([z, w, h, center], t, offset = 0) {
  return [(w + offset) * Math.sin(t), center + (h + offset) * Math.cos(t), z];
}
loft(
  "Pearl_Fuselage",
  frames.map((f) => circle(48, (x, y) => hull(f, Math.atan2(x, y)))),
);
tube("Alloy_Tailcap", 0, 0.59, [
  [7.115, 0.088],
  [7.17, 0.066],
]);
// Wrap the paint bands and cockpit windows around the hull.
function band(name, s, rows, lo, hi, steps = 1) {
  const points = [],
    faces = [];
  rows.forEach((f, j) => {
    for (let i = 0; i <= steps; i++) {
      const k = points.length;
      points.push(hull(f, s * (lo(f) + ((hi(f) - lo(f)) * i) / steps), 0.009));
      if (j && i) faces.push([k - steps - 2, k - 1, k, k - steps - 1]);
    }
  });
  surface(name, points, s < 0 ? faces.map((f) => f.reverse()) : faces);
}
for (const side of [-1, 1]) {
  const sweep = (f) => 1.96 - 0.89 * Math.pow(Math.max(0, (f[0] - 1) / 6.12), 1.6);
  band("Navy_Cheatline", side, frames.slice(1), sweep, (f) => sweep(f) + 0.34, 5);
  band(
    "Copper_Pinstripe",
    side,
    frames.slice(2),
    (f) => sweep(f) - 0.11,
    (f) => sweep(f) - 0.04,
  );
  band(
    "Glass_Windscreen",
    side,
    frames.slice(4, 7),
    () => 0.025,
    (f) => (f[0] < -5.5 ? 0.59 : 0.8),
    8,
  );
  band(
    "Glass_Windscreen",
    side,
    frames.slice(5, 8),
    () => 0.86,
    () => 1.36,
    5,
  );
  for (let i = 0; i < 6; i++) {
    const z = -3.05 + i * 0.86;
    for (const [label, r] of [
      ["Alloy_Sills", 0.227],
      ["Glass_Cabin", 0.201],
    ]) {
      const ring = circle(28, (a, b) =>
        hull([z + a * r, 1, 1.02, 0.08], side * (1.245 - b * r * 1.28), r > 0.22 ? 0.012 : 0.023),
      );
      const faces = [];
      for (let k = 0; k < 28; k++) faces.push([28, k, (k + 1) % 28]);
      surface(
        label,
        [...ring, hull([z, 1, 1.02, 0.08], side * 1.245, r > 0.22 ? 0.015 : 0.03)],
        side < 0 ? faces.map((f) => f.reverse()) : faces,
      );
    }
  }
}
// Span, height, leading edge, trailing edge, half-thickness.
function foil(label, s, rows, pivot, vertical = false) {
  const profile = [
    [0, 0],
    [0.032, 0.54],
    [0.15, 0.91],
    [0.32, 1],
    [0.66, 0.62],
    [1, 0.11],
    [1, -0.11],
    [0.44, -0.55],
    [0.16, -0.67],
    [0.03, -0.38],
  ];
  const rings = rows.map(([x, y, front, back, h]) =>
    profile.map(([u, v]) => {
      const z = front + u * (back - front);
      return vertical ? [-v * h, x, z] : [s * x, y + v * h, z];
    }),
  );
  loft(label, rings, s > 0, true, pivot);
}
const fin = [
  [0.48, 0, 3.66, 6.74, 0.18],
  [1.05, 0, 4.49, 6.75, 0.14],
  [3.14, 0, 5.79, 6.94, 0.085],
];
foil("Navy_Fin", 1, fin, undefined, true);
foil(
  "Copper_Fin",
  1,
  [
    [2.39, 0, 5.31, 6.89, 0.114],
    [2.58, 0, 5.43, 6.91, 0.11],
  ],
  undefined,
  true,
);
foil(
  "Pearl_Fin",
  1,
  [
    [2.6, 0, 5.45, 6.91, 0.108],
    [3.2, 0, 5.81, 6.96, 0.096],
  ],
  undefined,
  true,
);
foil(
  "Pearl_Rudder",
  1,
  [
    [0.82, 0, 6.78, 7.12, 0.054],
    [3.05, 0, 6.97, 7.31, 0.045],
  ],
  [0, 0.82, 6.77],
  true,
);
for (const s of [-1, 1]) {
  const side = s < 0 ? "L" : "R";
  foil("Pearl_Wings", s, [
    [0.48, -0.56, -1.97, 1.96, 0.31],
    [1.37, -0.52, -1.25, 1.86, 0.225],
    [3.43, -0.33, -0.26, 1.89, 0.14],
    [5.94, -0.065, 1.06, 2.1, 0.076],
    [6.06, 0, 1.13, 2.13, 0.066],
  ]);
  foil("Navy_Winglets", s, [
    [6.04, -0.012, 1.13, 2.13, 0.07],
    [6.16, 0.13, 1.23, 2.15, 0.054],
    [6.34, 0.84, 1.72, 2.26, 0.038],
  ]);
  foil("Copper_Winglets", s, [
    [6.34, 0.84, 1.72, 2.26, 0.04],
    [6.37, 0.97, 1.82, 2.28, 0.025],
  ]);
  foil(
    "Pearl_Aileron" + side,
    s,
    [
      [3.45, -0.33, 1.906, 2.27, 0.048],
      [5.95, -0.067, 2.12, 2.38, 0.037],
    ],
    [s * 3.45, -0.33, 1.91],
  );
  foil("Pearl_Flaps", s, [
    [1.09, -0.54, 1.89, 2.43, 0.07],
    [3.4, -0.33, 1.91, 2.28, 0.047],
  ]);
  foil("Alloy_Leading", s, [
    [1.3, -0.52, -1.34, -1.21, 0.091],
    [3.43, -0.33, -0.295, -0.195, 0.056],
    [5.94, -0.065, 1.03, 1.11, 0.032],
  ]);
  foil("Navy_Cuffs", s, [
    [5.6, -0.1, 0.875, 2.075, 0.089],
    [5.78, -0.079, 0.96, 2.105, 0.085],
  ]);
  foil("Pearl_Tailplane", s, [
    [0, 3.16, 5.24, 6.99, 0.114],
    [2.71, 3.24, 6.37, 7.21, 0.045],
  ]);
  foil(
    "Pearl_Elevator" + side,
    s,
    [
      [0.16, 3.16, 7.01, 7.43, 0.044],
      [2.69, 3.24, 7.23, 7.49, 0.03],
    ],
    [0, 3.16, 7],
  );
  foil("Navy_TailTips", s, [
    [2.49, 3.235, 6.27, 7.21, 0.06],
    [2.72, 3.24, 6.36, 7.22, 0.05],
  ]);
  // Paired nacelles with polished intake lips, fan blades and concentric exhausts.
  foil("Alloy_Pylons", s, [
    [0.62, 0.27, 2.17, 4.29, 0.14],
    [1.56, 0.53, 2.53, 4.36, 0.097],
  ]);
  const x = 1.66 * s,
    y = 0.54;
  tube(
    "Pearl_Cowls",
    x,
    y,
    [
      [2.13, 0.56],
      [2.36, 0.598],
      [3.5, 0.59],
      [4.15, 0.53],
    ],
    false,
  );
  tube(
    "Navy_Cowls",
    x,
    y,
    [
      [4.15, 0.53],
      [4.47, 0.48],
    ],
    false,
  );
  tube(
    "Copper_Cowls",
    x,
    y,
    [
      [4.47, 0.48],
      [4.56, 0.46],
    ],
    false,
  );
  tube(
    "Alloy_Rims",
    x,
    y,
    [
      [2.31, 0.47],
      [2.09, 0.48],
      [2.032, 0.513],
      [2.07, 0.548],
      [2.13, 0.56],
    ],
    false,
  );
  tube("Rubber_Inlets", x, y, [
    [2.31, 0.47],
    [2.6, 0.48],
  ]);
  for (let i = 0; i < 20; i++) {
    const a = (i * Math.PI) / 10;
    const vane = (r, t, z) => [x + r * Math.sin(a + t), y + r * Math.cos(a + t), z];
    surface(
      "Graphite_Fans",
      [vane(0.09, 0, 2.25), vane(0.47, 0.18, 2.26), vane(0.47, 0.39, 2.28), vane(0.09, 0.21, 2.28)],
      [[0, 1, 2, 3]],
    );
  }
  tube("Alloy_Spinners", x, y, [
    [2.1, 0.027],
    [2.23, 0.112],
    [2.32, 0.127],
  ]);
  tube(
    "Graphite_Tailpipes",
    x,
    y,
    [
      [4.56, 0.46],
      [4.79, 0.409],
      [4.95, 0.39],
      [4.95, 0.351],
      [4.68, 0.326],
    ],
    false,
  );
  tube("Rubber_Exhaust", x, y, [
    [4.66, 0.33],
    [4.74, 0.33],
  ]);
  tube("Alloy_Core", x, y, [
    [4.73, 0.203],
    [4.85, 0.179],
    [5.04, 0.048],
  ]);
  tube(s < 0 ? "Red_Nav" : "Green_Nav", s * 6.12, 0.1, [
    [1.12, 0.035],
    [1.24, 0.067],
    [1.35, 0.048],
  ]);
}
tube("Pearl_Beacon", 0, 3.21, [
  [7.16, 0.069],
  [7.28, 0.043],
]);
for (const [x, z, id] of [
  [-1.52, 0.87, "L"],
  [1.52, 0.87, "R"],
  [0, -4.62, "N"],
]) {
  const pivot = [x, -0.58, z],
    r = x ? 0.292 : 0.226;
  const axle = -1.71 + r;
  loft(
    "Alloy_Strut" + id,
    [-0.55, axle].map((y) => circle(12, (a, b) => [x + a * 0.072, y, z + b * 0.072])),
    false,
    true,
    pivot,
  );
  for (const [paint, width, radius] of [
    ["Rubber_Wheel", 0.125, r],
    ["Alloy_Hub", 0.132, r * 0.54],
  ]) {
    loft(
      paint + id,
      [-1, -0.76, 0.76, 1].map((k) =>
        circle(24, (a, b) => [
          x + k * width,
          axle + b * radius * (Math.abs(k) === 1 ? 0.87 : 1),
          z - a * radius * (Math.abs(k) === 1 ? 0.87 : 1),
        ]),
      ),
      false,
      true,
      pivot,
    );
  }
}
for (const [name, part] of Object.entries(batches)) {
  const [color, roughness, metalness] = paints[name.split("_")[0]];
  lumen.mesh(name, part.v, part.f, part.pivot);
  lumen.material("$last", { color, roughness, metalness });
}
lumen.exportGLB();
