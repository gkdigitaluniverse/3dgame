# Changelog — APEX DRIVE

Har din ka ek chhota update. Naya entry sabse upar.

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
