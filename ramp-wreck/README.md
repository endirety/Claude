# Ramp Wreck

A browser car-crash game: drive at a ramp, launch, wreck the car, earn cash, upgrade.

- `index.html`: page layout, garage, HUD and results screens (HTML + CSS).
- `game.js`: everything else: physics (planck.js, loaded from jsDelivr), cars, props, damage, camera, drawing, sound, save data.

Open `index.html` in a browser to play (it needs internet once, for the physics engine and fonts).
Progress is saved in the browser's localStorage.

Controls: on a phone, hold **Nitro** for speed and use the two arrows to tilt and flip in the air.
On a keyboard: Space/Up for nitro, Left/Right (or A/D) to tilt, Enter to drive again.

Tuning lives near the top of `game.js`: `UPS` (upgrade prices and effects), `CARS` (car stats and shapes),
`PT` (crates, barrels and so on), and `ORDER` (when parts fall off).
