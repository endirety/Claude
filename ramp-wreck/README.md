# Ramp Wreck

A 3D browser car-crash game: race down a ramp, launch, wreck the car, earn cash, upgrade.
Plays on phones (portrait or landscape) and computers. No build step: plain ES modules.

## Files

- `index.html`: page layout and all CSS (garage, HUD, results, loading screen).
- `js/main.js`: start-up, game states, camera, physics stepping, scoring and saving.
- `js/world.js`: sky, lighting, desert, ramp tower (rebuilt per ramp level), garage pit.
- `js/car.js`: procedural 3D cars, suspension, air control, dents, parts that fly off, crash-test dummy.
- `js/props.js`: things to smash on the landing field (crates, barrels, explosive barrels, tyres, cones, junk cars).
- `js/fx.js`: particles (dust, smoke, fire, sparks), glass and wood shards, cash popups, camera shake.
- `js/ui.js`: garage screens, HUD and touch controls, countdown, results.
- `js/audio.js`: all sound, synthesised with Web Audio (engine, crashes, music).
- `js/textures.js`: canvas-drawn textures (sand, wood, signs, banner).
- `js/data.js`: tuning: upgrades and prices, cars, prop values, cash rates, save format.
- `vendor/`: three.js (rendering) and Rapier (physics), bundled locally. Licences in `vendor/README.md`.

## Running

Serve the folder with any static web server and open `index.html` (ES modules don't load from `file://`).
For example: `npx serve ramp-wreck` or `python3 -m http.server` inside the folder.
It is deployed from this branch to Cloudflare Pages, with `ramp-wreck` as the output directory.

Progress is saved in the browser's localStorage.

## Controls

- Phone: hold **Nitro** to boost down the ramp; hold the two round buttons in the air to flip back or forward.
- Keyboard: Space or Up for nitro, Left/Right (or A/D) to flip, Enter to drive again, Escape for the garage.
