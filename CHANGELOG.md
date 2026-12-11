# Changelog — APEX DRIVE

Har din ka ek chhota update. Naya entry sabse upar.

## 2026-12-12 — car paint: clear coat ke saath asli body panel finish
- Body ab `MeshPhysicalMaterial` hai — metallic base (roughness 0.34, metalness 0.52) ke upar ek patla, bahut smooth clear coat (`clearcoat` 1.0, `clearcoatRoughness` 0.055)
- r149 ka physical material env map ko clear coat ke liye bhi sample karta hai, isliye sky/sun se ek tez highlight streak aata hai; base colour deep rehta hai, mirror-jaisa flat nahi
- Wheel arch lips ko bhi wahi paint mila (coat thoda smoother, 0.035) — ek hi material per car, pehle har arch ka apna material banta tha (4 per car bachaye)
- 6 cars ke paint values same palette par rehte hain; dark cars (Nighthawk) zyada gloss, white/silver (Apex, Phantom) zyada sheen dikhate hain
- `source/src/cars.js` (naya `carPaint()` helper, body + arch), build clean; headless test: menu load, 420 physics steps + 21 rendered frames, top speed 201 km/h, body material `MeshPhysicalMaterial` clearcoat 1.0 confirm, 0 console/page errors

## 2026-12-11 (update 2) — contact shadow: car ab road par tika hua lagta hai
- Car ke neeche ek soft AO blob (radial-gradient plane) — sun shadow map soft hone par, shadow window ke bahar, aur lowest quality (shadows off) par bhi car ground se juda dikhta hai
- Blob flat road par rehta hai (car body ke pitch/roll ke saath tilt nahi hota), sirf yaw follow karta hai; body pitch par thoda stretch, roll par halka patla — squat/dive ka feel padhta hai
- `polygonOffset` + `renderOrder` se road/kerb par z-fight nahi; `depthWrite` off, `frustumCulled` off
- Showroom/garage preview mein bhi wahi blob (halka, 0.55 opacity)
- `source/src/cars.js` (naya `CONTACT_TEX` + `buildContactShadow`), `source/src/game.js` (create/update/clear + showroom); build clean, headless test: menu load, 566 physics steps + 9 rendered frames, top speed 86 km/h, 0 console/page errors

## 2026-12-11 — tyre contact FX: momentum smoke + per-wheel skid marks
- Drift smoke ab car ki momentum inherit karta hai (velocity ka ~45% + tyre se bahar fan-out) aur drag ke saath dheere hota hai — puff car ke upar hangne ke bajaye peeche trail karta hai
- Smoke ab dono rear tyres ke contact patch se aata hai; loaded (outside) wheel zyada, andar wala halka
- Skid marks ab per-wheel do strips hain (pehle ek centre strip) — slide ki direction mein orient hoti hain, distance-based spacing (fps se density nahi badalti), pool 260 → 460, length step ke hisaab se stretch
- Offroad dust bhi halka momentum carry karta hai
- `source/src/game.js` only (particles, skids, `stepPlayer`); build clean, headless test: 600 physics steps, max slip 0.86, 45 smoke sprites + 8 skid instances live, 0 console/page errors

## 2026-12-10 — camera bank + road rumble
- Chase cam ab corner mein car ke saath bank karta hai (`camera.rotateZ`, damped, max ~6°) — turn ka weight aur speed feel hota hai
- Speed ke saath halka road rumble (camera position jitter, ~0.012–0.022 units) — cockpit view mein thoda zyada
- Crash shake (`P.shake`) se alag rakha, dono ek dusre ko cancel nahi karte
- `source/src/game.js` (`updateCamera`) only; build clean, headless test: 340 physics steps, 0 console/page errors

## 2026-11-21 — baseline
- Single-file build (`index.html`, ~914 KB) from `source/` — three.js r149 + fonts embedded
- 3 circuits (Costa Verde, Redrock Canyon, Neo Harbour) + Meridian City open world
- 6 procedural sports cars, grip-limited arcade handling (Easy/Normal/Pro), nitro, traffic, rivals, coins, checkpoint gates
- Touch controls: buttons / steering wheel / tilt, customisable size, sensitivity, handedness, opacity
- Fullscreen, garage with live 3D preview, results + star objectives, localStorage save
- Reproducible build: `python3 source/build.py`
