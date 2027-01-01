# STRATOS // VORTEX

A WebGL flight game built with Three.js and custom GLSL shaders. The aircraft, buildings, terrain textures and daylight sky are served locally from `public/assets`.

## How to Run
Open the deployed site, or from this repo:

```
npm install
npm run dev
```

Choose **Valley Flight** for a daylight approach to Runway 36 or **Harbor** to start above the waterfront at golden hour. Both starts share the same world. Fly straight over the runway for about 34 seconds at cruise speed to reach the harbor. **Gate Run** and **Intercept** start at the port.

Press **H** to hide or restore the instruments and **R** to return to your starting point. For a clean valley view, choose the chase camera with **C** and hide the instruments.

## Key Features
* **Graphics:** Rolling farmland, hedgerows, forest canopies, a marked 1,400 m runway, a Lumen waterfront, animated ocean reflections, and a panoramic daylight sky.
* **Audio & Physics:** Synthesized Web Audio jet sounds, arcade-sim 6-DOF flight controls, sonic booms, and three camera views.
* **Modes:** Free Flight (with time-of-day toggles), Canyon & Sky-Gate Run, and Target Intercept.

## Controls
* `W/S` or `Up/Down` — Pitch
* `A/D` or `Left/Right` — Roll
* `Q/E` — Yaw
* `Shift` / `Ctrl` — Afterburner / Airbrake
* `Space` or `Left Click` — Fire micro-missiles
* `G` — Landing gear | `H` — Toggle HUD
* `C` — Switch camera | `T` — Time of day | `M` — Mute | `R` — Respawn

*Tip: Open the collapsible graphics drawer in the corner to toggle heavy shader effects and monitor FPS.*
Move on to prompt.md after this.

## World assets

Distances use metres. The Lumen [waterfront script](art/lumen/waterfront.js) builds the four tower models. Run it in a new [Lumen](https://lumen-blender-web.vercel.app) scene with Automate, then download the scene GLB to `public/assets/models/waterfront.glb`. The game places the towers and adds window textures. See the [photography credits](public/assets/textures/CREDITS.md) for the surface maps and sky.

Run the flight and terrain checks with `node --test scripts/{dimensions,terrain,valley,world}.test.mjs` in Bash.
