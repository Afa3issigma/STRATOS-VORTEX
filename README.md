# STRATOS // VORTEX

A WebGL flight game built with Three.js and custom GLSL shaders. The aircraft, buildings, terrain textures and daylight sky are served locally from `src/stratos/assets`.

## How to Run
Open the deployed site, or from this repo:

```
npm install
npm run dev
```

Choose **Green Valley** and click **Fly region** for a daylight approach to Runway 36 or **Harbor** to start above the waterfront at golden hour. Copper Mesas, Boreal Lakes, Glacier Range and Autumn Vale are also available in the region selector. All starts share the same world. Fly straight over the runway for about 55 seconds at the starting speed to reach the harbor. **Gate Run** and **Intercept** start at the port.

Press **H** to hide or restore the instruments and **R** to return to your starting point. For a clean valley view, choose the chase camera with **C** and hide the instruments.

## Flying the Meridian

In Free Flight, use short inputs. Hold **A** or **D** to roll, release to hold the bank, and use the opposite key to bring the wings level. **W** raises the nose and **S** lowers it. The flight path takes time to follow the nose. The throttle stays where you leave it.

The landing gear lowers automatically on a slow descent. **G** takes manual control until takeoff or respawn. Cross the runway threshold with the wings level and ease the nose up to slow your descent. Hold **B** to stop. For takeoff, advance the throttle with **Shift**, then hold **W** to rotate at about 107 knots.

## Key Features
* **Graphics:** Rolling farmland, hedgerows, forest canopies, a marked 1,400 m runway, a Lumen waterfront, animated ocean reflections, and a panoramic daylight sky.
* **Audio & Physics:** Synthesized Web Audio jet sounds, assisted flight with lift, drag, banked turns and engine spool time, sonic booms, and three camera views.
* **Modes:** Free Flight (with time-of-day toggles), Canyon & Sky-Gate Run, and Target Intercept.

## Controls
* `W/S` or `Up/Down` — Pitch
* `A/D` or `Left/Right` — Roll
* `Q/E` — Yaw
* `Shift` / `B` (or `Ctrl`) — Increase throttle / reduce throttle and brake in Free Flight, boost / airbrake in the challenge modes
* `Space` or `Left Click` — Fire micro-missiles
* `G` — Landing gear | `H` — Toggle HUD
* `C` — Switch camera | `T` — Time of day | `M` — Mute | `R` — Respawn

*Tip: Open the collapsible graphics drawer in the corner to toggle heavy shader effects and monitor FPS.*
Move on to prompt.md after this.

## World assets

Distances use metres. The Lumen [waterfront script](art/lumen/waterfront.js) builds the four tower models. Run it in a new [Lumen](https://lumen-blender-web.vercel.app) scene with Automate, then download the scene GLB to `src/stratos/assets/models/waterfront.glb`. The game places the towers and adds window textures. See the [photography credits](src/stratos/assets/textures/CREDITS.md) for the surface maps and sky.

The [Meridian aircraft script](art/lumen/meridian.js) exports the airframe, materials and hinge locations from Lumen. Download the scene as `src/stratos/assets/models/jet.glb`. The game adds the wing markings, tail emblem and animations.

Run the [neighborhood script](art/lumen/neighborhood.js) in an empty Lumen scene and download the eight buildings together as `src/stratos/assets/models/neighborhood.glb`. The street generator places them on lots facing the nearest street.

Run the flight and terrain checks with `node --test scripts/{dimensions,flight,terrain,valley,world,regions}.test.mjs` in Bash.
