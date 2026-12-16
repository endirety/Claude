# Ramp Wreck

A 3D browser car-crash game: race down a ramp, launch, wreck the car, earn cash, upgrade.
Plays on phones (portrait or landscape) and computers. No build step: plain ES modules.

## Files

- `index.html`: page layout and all CSS (garage, HUD, results, loading screen).
- `js/main.js`: start-up, game states, camera, physics stepping, scoring and saving.
- `js/world.js`: sky, lighting and time of day (noon, sunset, night, each with its own colours per arena), the four arenas (Desert Canyon: sand and cactus between canyon walls, see `canyon.js`, with mesas on the horizon; Frosty Peaks: a ring of alpine massifs with ridges, dark rock faces and snow on the gentler slopes, a hazy range behind, pine groves and forests of tall spruces on the hills, snow fences, falling snow and string lights on the ramp, see also `snowlife.js`; Neon City: see `city.js`; Jet Field: see `airfield.js`), ramp tower (rebuilt per ramp level), floodlights, garage pit.
- `js/chopper.js`: the CRASH TV news helicopter: it hovers behind the garage, waits over the field to film each car flying past, chases it and circles the wreck; rotors turn, nav lights blink, and after dark it holds a searchlight on the car.
- `js/canyon.js`: Desert Canyon dressing: walls of layered red sandstone down both sides (the layers run at the same heights right across, as in a real canyon), hoodoos, a natural arch, and Dusty's, a chrome roadside diner by the start with its neon roof sign, an EATS sign with chasing bulbs, gas pumps under a lit canopy, a water tower and a windpump turning in the wind.
- `js/snowlife.js`: Frosty Peaks dressing: a log-cabin ski lodge beside the field (snow on the roof, icicles, fairy lights on the eaves, warm windows that light the snow after dark, smoke from the chimney), a chairlift with its chairs going round up the hillside, and the northern lights over the mountains at night.
- `js/airfield.js`: Jet Field: an airfield with the show held on its main runway: mown grass, a parallel taxiway and a second runway, the terminal with airliners at the gates and jet bridges, a row of hangars (the big one open with a jet inside, lit up after dark), the control tower with its beacon, a fire station, a radar, windsocks, tree belts and hills with wind turbines; runway, taxiway and approach lights after dark, the approach strobes running in towards the runway. Built from `aircraft.js` (airliners in any colours, a light plane, the display jets) and `glow.js` (lights that stay a few pixels across far away, steady or flashing).
- `js/airtraffic.js`: Jet Field's traffic: airliners landing, rolling out and turning off, others taxiing out and taking off from the second runway, one taxiing past the terminal, all with their navigation lights, strobes and landing lights and a shadow on the grass; and the display team: five jets that roar in low over the car as it sets off, trailing coloured smoke (trails of light after dark), and fan out down the field; in the garage they now and then sweep over and pull up into a bomb burst. Their roar (Doppler and all) is in `audio.js`.
- `js/skyshow.js`: the show in the sky: a CRASH TV blimp circling each arena with a scrolling LED screen down both sides, and after dark four searchlights on trailers sweeping the sky like a film premiere.
- `js/searchlight.js`: the helicopter's searchlight on the car, worked out in the car's own shaders so only the car's pixels pay for it.
- `js/puffs.js`: puffs of steam or smoke that rise, swell, drift and fade, all on the GPU (the city's manholes, the lodge chimney).
- `js/desertlife.js`: life in the desert: tumbleweeds rolling across the landing field in the wind (drive into one and it flies), vultures circling overhead and a dust devil wandering on the flats.
- `js/city.js`: Neon City: blocks of buildings down both sides of the landing boulevard (offices, glass towers, brick and art-deco blocks, drawn by one shader with lit windows, shops and setbacks), a glass spire at the far end, a distant skyline, neon signs and roof lines, rooftop billboards with blinking aerial lights, street lamps, jersey barriers, steam rising from manholes on the boulevard, wet-road puddles that mirror the lights, and reflections of the city in the car's paint.
- `js/stands.js`: grandstands along the landing strip with a crowd that cheers big moments.
- `js/car.js`: procedural 3D cars, paint finishes (gloss, matte, metal flake, chrome, colour shift), suspension, air control, dents, parts that fly off, crash-test dummy. Brain Freeze, the ice cream truck, has a giant cone on the roof that comes off in a tumble, a serving hatch with a striped awning, and pink frosting running down its sides; its crashes throw out scoops and sprinkles.
- `js/props.js`: things to smash on the landing field (crates, barrels, explosive barrels, tyres, cones, junk cars, giant bowling pins; in the snow, gift boxes and snowmen that burst into powder; in the city, cardboard boxes, yellow taxis and pins with glowing neon bands; at the airfield, aluminium air cargo cases), and the garage dressing for each arena (a Christmas tree and presents in the snow, a parked taxi in the city, a jet engine on its stand and a baggage cart piled with suitcases at the airfield).
- `js/rings.js`: stunt rings placed along each car's flight path; flying through one gives cash and a speed kick, and the last one is a harder gold ring.
- `js/target.js`: the painted landing target (red and cream rings, a glowing arrow above it); touching down on it pays a bonus, and the yellow centre pays a bigger BULLSEYE bonus.
- `js/boosts.js`: one-run power-ups bought in the garage's Boosts tab, and the props they put on the car: a roof rocket that fires at the lip, TNT that goes off at the first big hit, bouncy tyres that spring the car back up, and a lucky horseshoe for ×1.5 cash.
- `js/mods.js`: upgrades you can see on the car: sponsor stickers (more at each Sponsors level, drawn by the paint shader so they dent with the panels), a chrome supercharger through the bonnet from Engine level 4, nitro bottles from Nitro level 3, and glider wings that shoot out after take-off and snap off in the crash.
- `js/photo.js`: a second camera snaps the crash of each run; the results card shows it, and it becomes a share card (the phone's share sheet, or a download on computers).
- `js/replay.js`: records each run and plays it back like a TV replay (cameras at the lip, alongside the flight and at the crash, slow motion at the big hit; long jumps cut to a telephoto CHOPPER CAM from the news helicopter); the REPLAY button on the results card starts it.
- `js/fx.js`: particles (dust, smoke, fire, sparks, nitro), tyre marks, confetti, glass and wood shards, cash popups, camera shake.
- `js/post.js`: bloom (glow on bright things); turns itself off on slow devices.
- `js/ui.js`: garage screens (upgrades, cars and paint shop, boosts, goals, the arena picker under the best jump, settings), HUD and touch controls, countdown, results.
- `js/audio.js`: all sound, synthesised with Web Audio (engine, crashes, music; sleigh bells in the snow, a synth arpeggio and claps in the city; the ice cream truck's tune from its tinny roof speaker, which winds down like a broken music box when it crashes).
- `js/textures.js`: canvas-drawn textures (sand, snow, packed snow, wood, log walls and the lodge sign, the diner's signs and water tank, signs, banner, snow fence, the sponsor sticker sheet with each car's racing number; for the city: asphalt, road markings, barriers, cardboard, the neon sign sheet, billboards and the skyline seen in reflections).
- `js/data.js`: tuning: upgrades and prices, cars, paints, boosts, arenas (where each unlocks, tyre grip and ground friction: the snow is icy), prop values, cash rates, save format.
- `vendor/`: three.js (rendering) and Rapier (physics), bundled locally. Licences in `vendor/README.md`.
- `icons/` and `manifest.webmanifest`: the app icon, favicon, and the details phones use when the game is added to the home screen.
- `fonts/`: the Lilita One and Barlow fonts, served with the game (SIL Open Font License, texts alongside).

## Running

Serve the folder with any static web server and open `index.html` (ES modules don't load from `file://`).
For example: `npx serve ramp-wreck` or `python3 -m http.server` inside the folder.
It is deployed from this branch to Cloudflare Pages, with `ramp-wreck` as the output directory.

Progress is saved in the browser's localStorage.

Arenas: the game starts in Desert Canyon. Frosty Peaks opens when the best jump reaches 120 m, Neon City at 250 m and Jet Field at 400 m; the results card says so and a NEW badge appears on the arena button in the garage. Tap that button (it shows the arena's name) to switch. Each arena remembers its own time of day (the sun/moon button); Neon City starts at night, Jet Field at sunset.

Free gift: after the first run a gift button appears under the arena button. Every 4 hours it opens a box with cash (more as the best jump grows, sometimes ×1.5 to ×3) or a free boost for the next run; between gifts it shows a countdown.

Settings (the gear button in the garage): sound, music, vibration (on phones that support it), camera shake, graphics (Auto steps the glow and resolution down by itself when frames run slow, Fast starts low for older phones, Best keeps everything on) and Start over, which erases progress but keeps the settings.

Testing switches in the address: `?nobloom` turns the glow off, `?bloom` keeps it on even when the device is slow.

## Controls

- Phone: hold **Nitro** to boost down the ramp; hold the two round buttons in the air to flip back or forward.
- Keyboard: Space or Up for nitro, Left/Right (or A/D) to flip, Enter to drive again, Escape for the garage, R to watch the replay.
