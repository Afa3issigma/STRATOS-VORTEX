**Act as a senior graphics programmer, game designer, and audio engineer. Build a complete, playable, visually breathtaking single-file HTML5 game using Three.js and custom GLSL shaders.** 



**THE CONCEPT: "STRATOS // VORTEX" — A high-altitude coastal stunt and interception jet game set over an atmospheric, golden-hour-to-storm archipelago featuring a futuristic megacity built into volcanic fjords. Everything MUST be contained inside ONE self-contained HTML file with zero external asset URLs (generate all textures, heightmaps, audio, and geometry procedurally in code). Include an automatic quality scaler + a collapsible graphics settings panel so it runs smoothly across different GPUs.**



**---**



**### 1. REQUIRED RENDERING \& SHADER PIPELINE**

**Implement and integrate every single one of these features with clean comments and smart WebGL optimizations:**



**1. \*\*PBR Materials (Custom procedural maps):\*\***

&#x20;  **- Generate offscreen `<canvas>` diffuse, roughness, metalness, and normal maps for brushed titanium jet skin (with panel lines, rivets, and decals), weathered concrete/glass skyscrapers, basalt rock, wet asphalt, and snow.**

&#x20;  **- Give the jet fuselage clearcoat-like specular highlights that catch the sun as you roll, plus glowing emissive cockpit glass, navigation strobes (red port, green starboard, white tail), and heat-tinted titanium engine nozzles.**



**2. \*\*Ridged Fractal Terrain:\*\***

&#x20;  **- Build a large, seamless chunked/LOD heightmap world using multi-octave ridged multifractal noise (abs-inverted Perlin/Simplex noise) to create razor-sharp alpine ridges, deep coastal fjords, dramatic sea stacks, and flat valley basins.**

&#x20;  **- Apply triplanar or slope/elevation-based shader blending: wet dark volcanic sand near sea level, mossy tundra/grass on gentle lower slopes, jagged slate rock on steep cliffs, and windswept snow caps on peaks.**



**3. \*\*Procedural Foliage:\*\***

&#x20;  **- Use `THREE.InstancedMesh` to scatter thousands of stylized coastal pines, alpine shrubs, and cliffside grass clusters.**

&#x20;  **- Strictly filter placement by elevation (above tide line, below snowline) and terrain normal slope (no trees floating on sheer cliffs). Add subtle vertex-shader wind sway that increases near storm zones.**



**4. \*\*Particle Simulation (GPU-friendly / instanced):\*\***

&#x20;  **- Multi-layered afterburner plume (blue-white shock diamonds near the nozzle transitioning to orange flicker at max thrust).**

&#x20;  **- Persistent ribbon/particle wingtip contrails that thicken during high-G turns and vanish at low speed.**

&#x20;  **- Mach cone vapor bursts when breaking the sound barrier.**

&#x20;  **- Micro-debris, sea-spray mist when skimming below 15m over water, sparks on ring grazes, and fiery explosion/smoke shockwaves on crash or target destruction.**



**5. \*\*Procedural City:\*\***

&#x20;  **- Construct a dense coastal megacity tucked into a sheltered bay between two mountain ridges, using instanced/merged geometry for performance.**

&#x20;  **- Include varied building archetypes: stepped glass supertalls, suspension bridges spanning the fjord, rooftop helipads with blinking aviation warning beacons, glowing window grids driven by procedural emissive maps, and light-trail traffic lanes along coastal highways.**



**6. \*\*Screen Space Reflections (SSR):\*\***

&#x20;  **- Implement a lightweight screen-space reflection pass (or depth/normal-informed planar+SSR hybrid shader) on the ocean surface and glossy wet city rooftops/runway surfaces so the jet, glowing skyscrapers, and mountain silhouettes visibly reflect in real time. Include a toggle in the graphics menu and a crisp cubemap/sky reflection fallback.**



**7. \*\*Ocean Waves Spectrum:\*\***

&#x20;  **- Build an animated Gerstner wave / FFT-inspired ocean spectrum shader combining 6–8 layered directional waves of varying frequencies and amplitudes.**

&#x20;  **- Include subsurface scattering glow (turquoise translucency through wave crests backlit by the sun), crisp specular sun-glitter paths, dynamic whitecap foam based on wave steepness, and depth-based shoreline foam wrapping around sea stacks and beaches.**



**8. \*\*Raymarched Vapor:\*\***

&#x20;  **- Implement a localized raymarched volumetric shader effect for trailing vortex condensation, jet exhaust heat/vapor plumes, and dense sea-level fjord mist hugging the water between peaks. Keep step counts adaptive (e.g., 12–24 steps with blue-noise/dither jitter) so it looks velvety without stalling frame rates.**



**9. \*\*Volumetric Clouds:\*\***

&#x20;  **- Create layered 3D volumetric cloud decks using a raymarched skybox/dome shader combined with pass-through volumetric cloud billboards/puffs at mid-altitude so you can literally punch through cloud banks, experience momentary visibility loss, and burst back into blinding sunlight.**

&#x20;  **- Self-shadow the cloud undersides and tint their tops warm gold/coral relative to the sun vector.**



**10. \*\*God Rays (Crepuscular Shafts):\*\***

&#x20;   **- Add a screen-space radial light-scattering post-processing pass anchored to the sun's projected screen position. Ensure mountain peaks, skyscrapers, and cloud gaps cleanly occlude the sun to cast dramatic, shifting diagonal light shafts across the cockpit and ocean.**



**11. \*\*Anamorphic Lens:\*\***

&#x20;   **- Build a custom post-processing bloom \& anamorphic lens flare shader producing subtle horizontal cyan/amber streaks whenever looking near the sun, firing full afterburner in chase view, or triggering a sonic boom/gate burst. Add very subtle chromatic aberration and speed-based vignette distortion during high-G dives.**



**---**



**### 2. AIRCRAFT DESIGN \& PHYSICS**

**- \*\*Detailed Procedural Fighter Jet:\*\* Sculpt a sleek twin-tail stealth/delta-wing jet from layered custom geometry with articulated control surfaces (ailerons, elevators, twin rudders that visibly deflect with player input), variable-geometry thruster petals that open on afterburner, a translucent tinted canopy with an interior seat/HUD glow, and subtle landing-gear/airbrake flaps that pop open when braking.**

**- \*\*Tactile Flight Model (Sim-lite Arcade):\*\***

&#x20; **- Smooth 6-DOF feel with pitch, roll, yaw, airspeed inertia, lift/stall curves at low speed, gravity acceleration in dives, and G-force momentum.**

&#x20; **- Wing-flex and subtle camera shake proportional to speed, turbulence in clouds, and proximity to mountain ridges.**

&#x20; **- Three distinct camera modes (toggle with `C`): Dynamic Chase Cam (lags slightly during high-G turns), Cockpit/Canopy Cam (with an integrated holographic glass HUD), and Cinematic Flyby Cam.**



**---**



**### 3. CREATIVE GAMEPLAY, MODES \& WORLD EVENTS**

**Include a sleek, minimal start overlay letting the player pick a mode immediately:**

**1. \*\*Free Flight \& Time-of-Day Sandbox:\*\* Switch dynamically between \*Golden Hour\*, \*Alpine Storm\* (darker clouds, higher wave spectrum, lightning flashes that light up the volumetric clouds), and \*Midnight Neon\* (city windows and jet afterburners pop dramatically).**

**2. \*\*Canyon \& Sky-Gate Run:\*\* A chained course of glowing holographic rings winding \*under\* the suspension bridge, \*between\* city supertalls, \*through\* volumetric cloud decks, and \*skimming\* just above ocean wave crests. Passing cleanly builds a combo multiplier and refills afterburner boost; grazing triggers sparks and slow-mo impact flash.**

**3. \*\*Target Intercept (Arcade Action):\*\* Spawn rogue flying drones/balloons drifting through the fjords. Fire lock-on micro-missiles (`Space` or `Left Click`) with smoking raymarched trails and crisp explosion bursts.**



**\*\*Risk/Reward Mechanics:\*\***

**- \*\*Wave Skim Bonus:\*\* Flying under 15m above the ocean kicks up water spray particles and continuously ticks up bonus score.**

**- \*\*Knife-Edge Canyon Bonus:\*\* Flying close to cliff walls or between skyscrapers with >60° roll triggers a "DANGER CLOSE" multiplier and whooshing proximity audio.**

**- \*\*Sonic Boom:\*\* Crossing Mach 1.0 triggers a brief white vapor cone, muffled bass thump, subtle radial screen shockwave, and anamorphic flare burst.**



**---**



**### 4. PROCEDURAL WEB AUDIO ENGINE**

**Synthesize all audio dynamically using the Web Audio API (no external MP3s), unlocked on first user interaction:**

**- Continuous jet turbine whine (filtered saw/sine oscillators pitch-shifted by throttle).**

**- Deep roaring afterburner rumble (bandpass-filtered pink/white noise).**

**- Wind rush and high-G airframe creak/buffet noise.**

**- Crisp Doppler whoosh when passing close to buildings, bridges, or rings.**

**- Bassy sonic boom thump on breaking Mach 1.**

**- Clean metallic chimes for ring passes and rising synth tones for combos.**



**---**



**### 5. UI, HUD \& POLISH**

**- \*\*Diegetic Glass-style Minimal HUD:\*\* Pitch ladder / artificial horizon centered cleanly, airspeed (knots + Mach readout), altitude (meters AGL above terrain/ocean), G-force meter, afterburner fuel gauge, mini-radar showing gates/city/drones, and score/combo indicator.**

**- \*\*Controls:\*\* `W/S` or `Up/Down` (Pitch), `A/D` or `Left/Right` (Roll), `Q/E` (Yaw), `Shift` (Afterburner), `Ctrl` (Airbrake), `C` (Camera), `T` (Time of Day), `M` (Mute Audio), `R` (Instant Respawn), plus optional \*\*Mouse-Steering toggle\*\* so it's easy to fly one-handed.**

**- \*\*Graphics Debug/Toggle Drawer (collapsed by default):\*\* Toggle switches for SSR, Volumetric Clouds, God Rays, Raymarched Vapor, Anamorphic Lens, Foliage Density, and live FPS counter.**



**---**



**### 6. CODE QUALITY \& RELIABILITY**

**- Organize the code into clearly labeled sections (`// --- AUDIO ---`, `// --- TERRAIN ---`, `// --- CITY ---`, `// --- OCEAN SHADER ---`, `// --- POST PROCESSING ---`, `// --- FLIGHT PHYSICS ---`, etc.).**

**- Ensure there are zero WebGL shader compilation errors: keep GLSL strictly compatible with WebGL2/Three.js, avoid reserved keywords, normalize all vectors safely, and handle window resizing cleanly.**

**- Provide the complete HTML file ready to save as `jet-game.html` and open directly in Chrome/Edge/Firefox.**

