# Changelog — APEX DRIVE

Har din ka ek chhota update. Naya entry sabse upar.

## 2027-01-02 (update 2) — rivals ab corner mein lift karte hain aur brake par tail lamp tez hota hai
- Rival ek hi flat speed par poora lap karta tha: hairpin bhi utni hi raftaar se, jitni usse pehle ki straight, aur tail lamp kabhi badalta hi nahi tha. Ab pace track ki hi spline samples se nikalti hai — har sample ke aas-paas ke tangents ka angle per metre = curvature — 5-sample smoothing, phir agle ~30 m ka max (driver apex se pehle lift karta hai, andar nahi), aur wahi pace factor ban jaata hai
- Factor ko harmonic mean 1 par pin kiya gaya hai, isliye ek lap ka time — aur race — wahi rehta hai; sirf uske andar ki speed badalti hai. Costa Verde par naapa: 0.87× (sabse tight corner) se 1.16× (straight), spread 0.72 se scale kiya
- Speed ab `damp(…, 1.7)` se target tak jaati hai aur usse `brake` (0..1) nikalkar rival ke lamp mesh ka per-instance tint `1 + 1.6 × brake` ho jaata hai — raat mein kisi rival ke peeche ho to uske tail lamp brake par roshan dikhte hain (headlamp quad aage ki taraf hai, peeche se back-face culled, isliye sirf tail padhta hai). Din ke circuits par lamp mesh banta hi nahi, wahan sirf pace dikhta hai
- Grid par rivals ab 0 se launch karte hain (pehle race shuru hote hi poori speed par the) — countdown ke dauran hi pace par pahunch jaate hain
- Files: `source/src/game.js` (`buildRivalPace`, `LAMP_TINT`, rival loop mein speed/brake, lamp tint update). `index.html` rebuild kiya gaya
- Test: headless chromium — menu load, zero console error / pageerror; Neo Harbour (night, lamp mesh + instanceColor path) aur Costa Verde dono par race start karke 270+ physics steps bina exception ke (coast: 3.15 s race time, 74 km/h, gear 3)

## 2027-01-02 — brake dive aur throttle squat ab camera tak aate hain: braking par nazar jhukti hai, power par uthti hai
- Body to pehle se weight transfer par pitch karti thi (`P.pitch`, ±4°), par camera bilkul seedha rehta tha — uski aim height hardcoded `1.02` thi, isliye car jitna bhi dive kare, horizon ek hi jagah chipka rehta tha. Ab chase aur cockpit dono camera usi pitch ko follow karte hain: brake par aim neeche, throttle par upar
- Nayi state `camPitch` (damp rate 9) `P.pitch` ko follow karta hai, aur aim offset `-tan(camPitch) × ahead × 0.8` hai — matlab lead distance ke saath badhta hai (zyada speed = zyada dive), ±0.85 m par clamp, aur cockpit mein 1.15× (aankh nose ke paas hai). Koi naya draw call, mesh ya texture nahi
- Bank roll (`camRoll`) se alag layer hai, dono ek saath chalte hain: corner mein tilt aur braking par dive
- Files: `source/src/game.js` (`camPitch` declaration + `updateCamera` mein aim height). `index.html` rebuild kiya gaya
- Test: headless chromium — menu load, zero console error / pageerror; Neo Harbour par countdown ke baad 330 physics steps bina exception ke (throttle 200 steps → 22.8 m/s, brake 40 steps → 9.2, throttle wapas → 16.6), teeno camera modes clean. Debug copy par naapa: camera direction ka y throttle par −0.0745, brake par −0.1287 (≈ 3.1° extra dive), `P.pitch` +0.07 tak

## 2027-01-01 (update 2) — Meridian City mein bhi ab barish girti hai: wet night city ka aasman bhi geela
- Open world city (Meridian) ka theme shuru se hi wet hai — puddles, tyre spray, geele tarmac — par uske upar ka aasman sukha tha, kyunki barish ka system sirf circuit ke `Track` par banta tha. Ab wahi `rainSystem` (track.js) city par bhi lagta hai: 2600 streaks (quality 2), 17–28 m/s, hawa ke saath tirchi, aur woh box camera ke saath chalta hai to poore 4200 m ke map par bhi per frame do uniform hi likhe jaate hain
- Do jagah ka hook badla: `updateWorld` ab `track.rain` ya `world.rain` — jo bhi loaded ho — uske uniforms bharta hai (pehle sirf `track.rain` dekhta tha, isliye city mein barish update hi nahi hoti), aur `LENS` (glass par boondein) ab `Game.env.rain` dekhta hai, to city mein bhi camera ke sheeshe par boondein baithti hain aur speed par streak ban ke udti hain. Rain bed (`SFX.rain`) wahi ek line se city mein bhi bajta hai
- Dry themes (Costa Verde, Redrock) par `th.wet` false hai, to wahan rain mesh banta hi nahi — koi extra cost nahi
- Files: `source/src/world.js` (build ke end mein `if (th.wet) this.rain = rainSystem(g, this.q)`), `source/src/game.js` (`rainMat` = track ya world), `source/src/ui.js` (LENS wet condition `Game.env.rain`). `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror. Open world (Meridian) mein 60 updates bina exception ke — `world.rain` mojood, 1800 vertices (quality 0 par 900 boondein), `uTime` 0 → 2.67, `uCam` camera ke saath (0, 2.65, 243.66), `LENS.level` 0.80 aur canvas drawn; Neo Harbour circuit par 40 updates clean (regression: `track.rain` 113.3, level 0.94); Costa Verde par level 0.047 tak gir kar canvas saaf

## 2027-01-01 — barish ab camera ke sheeshe par bhi hai: boondein ruki rehti hain, speed par streak ban ke ud jaati hain
- Kal wet circuits par upar se barish girti thi, par jis kaanch se camera dekhta hai woh sukha tha. Ab Neo Harbour (aur city theme) par screen par ~52 paani ki boondein baithi rehti hain. Ruke hue car par woh dheere-dheere neeche sarkti hain (gravity), aur jaise hi speed badhti hai wahi boondein hawa se dab kar lambi vertical streak ban ke upar ud jaati hain — phir neeche se nayi boondein aati rehti hain
- Poora effect ek 2D canvas overlay hai (`#lensfx`), 3D scene ya shader ko chhua nahi: speed streaks wala hi half-resolution buffer, aur boond ek baar pre-render ki hui sprite hai (radial gradient body, neeche safed crescent, upar specular dot) — har frame sirf ek `drawImage` per boond, koi gradient rebuild nahi
- Blow seedha physics se aata hai, input se nahi: `ratio = |vF| / maxSpeed`, `blow = clamp((ratio - 0.15) / 0.50, 0, 1)` par damp 3/s. Isliye 15% speed se neeche boondein bas rasti hain, 65% par poora blow, aur stretch `1 + blow × 1.9` — udte waqt alpha bhi 48% tak girti hai taaki road padhna mushkil na ho. Cockpit view (camMode 1) mein 1.22× zyada, kyunki wahan woh windscreen hi hai
- Dry themes (Costa Verde, Redrock) par `track.rain` hi nahi hota, to level 0 par pahunchte hi canvas clear ho jaata hai aur wahan per frame kuch draw hi nahi hota
- Files: `source/src/ui.js` (naya `LENS` module), `source/src/index.html` (`#lensfx` canvas), `source/src/style.css` (layer z-index 4, HUD ke neeche), `source/src/main.js` (boot mein `LENS.init()`, loop mein `LENS.update(dt)`). `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror. Neo Harbour par countdown + 200 physics steps (100 `Game.update`), max 31.7 m/s, `LENS.level` 0.998 → 1, `blow` 0.955, canvas ke 4.4% pixel bhare; cockpit view mein bhi 200 steps clean (7.3% → 4.4% tuning ke baad); Costa Verde par level 0, `drawn` 0, painted pixel 0 — canvas bilkul saaf. Screenshot mein grid par gol boondein aur speed par streaks dono dikhte hain

## 2026-12-31 (update 2) — Neo Harbour mein ab barish bhi hoti hai: sadak ke upar boondein girti hain
- Wet theme ab poori tarah geela hai. Pehle sirf zameen bheegi thi — puddles, tyre spray, gehra tarmac — par aasman sukha tha. Ab city circuit par upar se barish girti hai: ~2600 streaks (quality 2 par 2600, 1 par 1600, 0 par 900), 17–28 m/s ki raftaar aur halki hawa ke saath tirchi. Costa Verde aur Redrock (dry themes) par rain system banta hi nahi
- 2600 boondein har frame CPU par simulate karke GPU ko bhejna mehnga hota, isliye poora kaam vertex shader mein: har boond ki ek fixed position hai ek 56×22×56 m ke box mein, woh `mod` se girti hai aur hawa se khisakti hai, aur box khud camera ke saath chalta hai (`uCam`) — to barish hamesha lens ke aas-paas rehti hai aur per frame sirf do uniform likhe jaate hain (`uCam`, `uTime`). Boond box ke kinare par doosri taraf koodti hai, par wahi pal jab distance fade pehle hi use zero kar chuka hai — isliye car chalte waqt bhi field pop nahi karta
- Streak ke liye `LineSegments`: do vertex per boond (`aTail` 0/1), tail fall vector ke upwind — tez boond lambi line kheenchti hai. 2–6 m ke andar fade (lens ke saamne moti line nahi) aur box ke 0.30–0.50 hisse (17–28 m) par fade out. Additive blending, depthWrite off, depth test on — deewaron aur car ke peeche ki barish chhup jaati hai. `frustumCulled = false`, kyunki vertex shader hi position hilata hai aur geometry ka bounding sphere jhoota hota hai
- Kaan ke liye ek chhota rain bed: `audio.js` mein highpass 1400 + bandpass 4200 ka noise, gain 0.05. `SFX.rain(1)` sirf wet circuit par chalta hai, 0.4 s mein fade hota hai, `engineOff` par band
- Files: `source/src/track.js` (`rainSystem` + build hook), `source/src/game.js` (updateWorld mein uCam/uTime/uWind + SFX.rain), `source/src/audio.js` (rain bed, `rain()`, export, engineOff). `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; city par race state mein 260 physics steps (130 `Game.update`) bina exception ke, `uTime` 0 → 3.16, `uCam` camera ke saath (239.7, 2.65, −2.14), rain mesh 5200 vertices; countdown 200 updates → green; coast par rain mesh zero; screenshot mein streaks saaf dikhte hain; `SFX.rain` init ke baad bina error chala

## 2026-12-31 — roadside foliage: ab sach mein dikhti hai, aur hawa mein hilti hai
- Pehle track ke kinare ke palm, ped, bush, cactus aur rock ek hi baar bane InstancedMesh the, par three r149 ka frustum culling unke liye sirf geometry ka apna bounding sphere dekhta hai — jo origin par ek hi paudhe ke size ka hota hai. Isliye jab tak map ka beech screen par na ho, poora kinara chup-chaap cull ho jaata tha; race mein woh kabhi draw hi nahi hote the. Ab `_instanced` har placed copy ke around ek asli sphere naapta hai aur wahi geometry par likh deta hai, to culling sahi field par lagti hai — pehli baar verge par hare palme/bush dikhte hain
- Aur woh static nahi lagte: naya `windSway(mat, amp, h0, h1)` vertex shader mein chhoti sway daalta hai. Har instance ka apna world position hi phase hai, isliye padosi paudhe alag-alag waqt par jhukte hain aur gust poore maidan par travel karta karta dikhta hai; `smoothstep` local height par sirf upar ka hissa hilata hai, tana zameen par tika rehta hai. Offset world space mein instance matrix ke baad judta hai, to 7 m palm aur 1 m bush dono ek hi centimetre mein bend hote hain
- Ek hi shared clock `WIND` (track.js) sab materials ko chalata hai, `updateWorld` mein ek uniform write per frame. Rocks ko sway nahi milta — woh rigid hi rehte hain. Open world ke park ke ped bhi wahi `windSway` lete hain (non-instanced branch `modelMatrix` se phase nikalta hai)
- Files: `source/src/track.js` (windSway + WIND, `_instanced` bounding sphere, palm/bush/cactus/tree materials), `source/src/world.js` (park trees), `source/src/game.js` (WIND.value). `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; coast par 500 physics steps (250 `Game.update`) bina exception ke, meridian free-ride 240 steps clean; `uWind` do programs mein compile hua aur har frame badhta hai (values 1.45 → 5.96), pehle foliage ke 160/220/90 instance draws zero the aur ab render hote hain

## 2026-12-30 (update 2) — start lights: grid par paanching laal lamps, ek-ek karke jalti hain aur GO par ek saath bujhti hain
- Pehle countdown sirf 3-2-1 numbers aur beep tha. Ab screen ke upar ek chhoti start-light gantry hai: paanch laal lamps, countdown ke 0.4 s par ek jalti hai, aakhri 1.4 s tak saari lit rehti hain, phir lights-out par ek saath bujh jaati hain — wahi pal jab lambi beep bajti hai aur clock 0 se chalu hota hai
- Lamps ka number seedha `P.countdown` se nikalta hai (`floor((3.0 - cd) / 0.4) + 1`, 0-5 clamp), koi naya timer ya state nahi — `hudTick` mein 12 lines, wahi jagah jahan se g-meter aur TYRE/ENG bars padhe jaate hain. Lights out ke baad gantry 0.7 s tak dark dikhti hai (`P.raceTime < 700`), phir fade ho jaati hai, taaki cut na lage
- 3/2/1 ka bada message waisa hi rehta hai, gantry uske upar 19% par hai (sun disc se neeche, speedo/minimap se door). Portrait mein bhi chips se overlap nahi
- Files: `source/src/index.html` (`#gantry`), `source/src/style.css` (`.gantry`), `source/src/ui.js` (hudTick + el registry). `index.html` rebuild kiya gaya

## 2026-12-30 — G-meter: dial ke bagal ek chhoti ball jo car ke saath jhukti hai
- Pehle cornering aur braking ka asar sirf car ke roll/pitch aur tyre squeal se mehsoos hota tha — kitna g chal raha hai, wo kahin dikhta nahi tha. Ab speedo ke bagal ek chhoti G-ball hai: dot side mein jhukta hai cornering g se, brake par upar chadh jaata hai, throttle par neeche baith jaata hai
- Dono number seedhe `stepPlayer` se aate hain, steering input se nahi: `P.latG = vF × yawRate / 9.81` (jis yawRate se gaadi sach mein mudti hai, right turn positive) aur `P.lonG = aF / 9.81` (wahi aF jo drive/brake force lagata hai). Isliye wheelspin wale launch par ball pehle thoda kam dikhati hai, aur gear badalne par jhatka bhi — kyunki force badalta hai, input nahi
- Dono 12/s par damp hote hain (ek step ki value spiky hai), `startRace` par zero reset. Ball: 9 px per g, 2 g par kinare pe clamp; 0.7 g se amber, 1.0 g se orange dot. Neeche chhota numeric readout (`#g-num`) total g ka
- Koi naya shader, mesh ya sound nahi — sirf ek HUD element, wahi mono font aur `--hud-shadow` jo TYRE/ENG bars use karte hain. Phone par ball 36 px ho jaati hai aur TYRE/ENG bars ke bagal hi rehti hai (390×844, 360×640, 844×390 par overlap zero)
- Files: `source/src/game.js` (P.latG/P.lonG + reset), `source/src/ui.js` (`setG` + hudTick call), `source/src/index.html` (`#g-ball`), `source/src/style.css` (`.gmeter`). `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; countdown 220 steps + race 800 physics steps bina exception ke. Right turn par latG +1.59 (dot +14 px), left turn par −1.60 (dot −14 px), 30 m/s se hard brake par lonG −2.04 (dot upar), launch par lonG +0.73; tone `hi` par switch. Canyon par 235 countdown steps + 40 updates clean

## 2026-12-29 (update 2) — engine braking: neeche wale gear mein lift-off ab gaadi kheenchta hai, top gear mein bahne deta hai
- Pehle dono pedal chhodne par har gear mein ek hi drag tha (`aF -= vF * 0.62`) — 2nd gear mein high revs par aur 6th mein dheere revs par gaadi bilkul ek hi tarah dheemi hoti thi. Asli car mein engine wheels se juda rehta hai aur uska brake asar rpm par depend karta hai
- Ab `P.engBrake = 0.5 + 0.85 × clamp(P.rpm, 0, 1)` — wahi `P.rpm` jo gearbox ka note aur shift lights chalata hai. Redline ke paas (upshift se thoda pehle) 1.35x tak kheenchta hai, top gear mein dheere revs par 0.65x tak. Isliye corner se pehle downshift karke lift-off karo to gaadi tezi se rukti hai; highway par top gear mein lift-off karo to gaadi kaafi door tak bahati hai
- Factor ka average 1.0 hai (chhe gears ka mean rpm), isliye lap ka overall coast-down pehle jaisa hi rehta hai — 47 km/h se 100 frame coast par 16.8 → 17.3 km/h. Koi naya mesh, shader ya sound nahi; `P.engBrake` sirf readout ke liye P state mein hai aur `startRace` par reset hota hai
- Files: `source/src/game.js`. `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; coast 100 steps + paanch speeds par teleport se 500 physics steps bina exception; measured/(v × 0.62) ab 0.68, 0.71, 0.94, 1.25, 0.78 (baseline par har speed par flat 0.99); city, canyon aur open world par bhi 260 steps clean

## 2026-12-29 — downshift rev-match: gear girne par note ab upar uthta hai, aur tailpipe se ek pop
- Pehle har shift ek hi tarah handle hota tha: `shiftT` ke 0.13 s mein `rpm × 0.52`, chahe gear upar gaya ho ya neeche. Upshift par wahi sahi hai (torque cut), par downshift par galat — brake dabate hi engine ka note neeche girta tha aur agle frame phir upar kood jaata tha, jaise gearbox ulta chal raha ho. Asli car mein ulta hota hai: neeche wale gear mein engine ko zyada revs chahiye, isliye box throttle blip karke rev-match karta hai
- Ab sirf upshift note ko kaatta hai (`if (P.blipT <= 0) rpm *= 0.52`). Downshift par naya `P.blipT` (0.16 s) chalta hai: rpm `0.14 × b²` se upar uthta hai aur settle hota hai, `SFX.shift(-1)` ka pehle wala blip hi rehta hai, aur `ratio > 0.30` par ek chhota orange afterfire `exhaustPuff(..., 0.85)` tailpipe se nikalta hai (wahi purana smoke pool, koi naya sprite nahi)
- `P.blipT` P state mein declare aur `startRace` mein reset hota hai, isliye restart par purani blip leak nahi karti
- Files: `source/src/game.js`. `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; race start karke 1000 physics steps bina exception — 5 downshift, 5 upshift, 2 blip (baaki low speed par ratio < 0.30), blip ke waqt rpm +0.35 tak upar, 3 exhaust pops, koi exception nahi

## 2026-12-28 (update 2) — launch wheelspin: thandi tyres par full throttle se rear wheels spin hote hain
- Pehle grid se poori throttle par car seedha chipak kar nikal jaati thi — thandi tyre ka asar launch par kuch nahi tha. Ab cold rubber par driven (rear) tyres pehle spin karte hain: wo sadak se tez ghumte hain, dono rear contact patch se smoke uthta hai aur kaale nishan padte hain, aur jab tak tread bite na kare drive force kam milti hai
- Spin usi cold-tyre number se aata hai jo grip padhta hai (`P.tyreTemp`) — warm tyres, aadha throttle ya rolling start par zero. Sirf `spd < 0.20 × maxSpeed` (~33 km/h) tak, `(1 − spd/spinCap)^1.2` se girta hai; `P.wheelSpin` pehle se P state mein declared tha par kahin use nahi hota tha, ab wahi ise chalata hai
- Torque par `× (1 − 0.25 × wheelSpin)` — 25% tak drive zameen par nahi jaati
- Visuals purane pool se hi: wahi smoke sprites aur `laySkidPair`, sirf trigger slip ki jagah wheelSpin hai. `animateWheels` ko naya optional `rearSpin` mila — sirf rear wheels extra ghumte hain, fronts free-roll karte hain. Tyre squeal (`SFX.skid`) mein wheelSpin ka hissa jud gaya
- Files: `source/src/game.js`, `source/src/cars.js`. `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; race start karke 320 physics steps bina exception (160 frames); launch par `wheelSpin` 0.99 tak, ~25 frames tak 0.2 se upar, 60 frames par 72.1 km/h (pehle 77.3 — ~7% dheema launch); `tyreTemp = 1` karke wahi launch → maxSpin 0.000; city aur canyon par bhi 140-140 steps clean

## 2026-12-28 — brake fade: garam disc ki bite girti hai
- Pehle garam brake sirf dikhta tha (rotor orange glow) par rukta waisa hi tha — teen baar top speed se hard braking ke baad bhi pedal wahi 22 m/s² deta tha. Asli car mein itni garam disc out-gas karti hai aur fluid boil karta hai: pedal andar chala jaata hai, gaadi nahi rukti. Ab wahi hota hai
- `stepPlayer` mein brake heat ka hisaab pehle, brake force se upar shift kiya — pehle wo visuals wale hisse mein (physics ke baad) chalta tha, to fade glow se ek frame peeche aata. `brakeAmt` aur `braking` bhi wahi se aate hain, isliye brake lamp, rotor glow aur fade teeno ek hi pedal value padhte hain
- Naya `fade = 1 − 0.30 × brakeHeat²`: thandi disc par bite poora, garam hone par squared fall-off, full orange par 30% tak kam. Fade sirf chalte hue brake par lagta hai (`vF > 0.6`) — reverse/standstill wala 7 m/s² wala branch waise hi
- Heat model, rotor glow, halo aur wheel bloom bilkul pehle jaisa — koi naya shader, mesh ya HUD element nahi. Hint wahi purana glow hai: disc orange hone ka matlab ab bite bhi ja rahi hai
- Files: `source/src/game.js`. `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; countdown + race 399 steps bina exception ke (70 km/h, on road); 20 m/s se 6 steps full brake — thandi disc par 2.04 m/s speed loss, `brakeHeat = 1` par 1.43 m/s (theek 0.70x, fade ke barabar)

## 2026-12-27 (update 2) — wet road puddles: Neo Harbour ki sadak ab jagah-jagah pani reflect karti hai
- Pehle wet theme sirf tyre spray aur thoda neela rang tha — sadak khud sukhi lagti thi (roughness 0.86, poore road par ek hi flat sheen). Ab tarmac ke nichle hisson mein pani jama hai: puddle ka mask shader mein world-space noise se banta hai, jahan pani hai wahan roughness 0.86 se ~0.07 par gir jaati hai aur metalness 0.45 tak — scene ke env map se raat ka aasman aur lamp ki roshni sheen ban ke wapas dikhti hai
- Do octave value noise (`p * 0.052` bade dhabbe + `p * 0.17` chhote kinare), `smoothstep(0.62, 0.74)` — sadak ka roughly 15–20% hissa puddle, baaki damp
- Puddle wale hisse ka albedo 0.58x dark hota hai (geela tarmac sukhe se hamesha gehra); wet circuit ka base bhi thoda geela — roughness 0.86 → 0.62, metalness 0.06 → 0.10
- Mask UV par nahi, world XZ par — road ribbon ke 8 m UV tile mein puddle repeat nahi hote, aur wahi mask city grid ke road planes par bhi chalta hai
- Dry tracks (Costa Verde, Redrock Canyon) par koi change nahi — roughness 0.86, koi shader patch nahi
- `source/src/track.js` (naya `wetPuddles(mat)` + `this.roadMat`), `source/src/world.js` (Meridian road materials), build clean; headless test: menu load, Neo Harbour race 332 physics steps, open world roads patched, shader program key `wetPuddles`, 0 console/page errors

## 2026-12-27 — barrier scrape: deewar se takraane par chingariyan udti hain
- Pehle wall hit sirf dhool ka puff deta tha — ek steel barrier se 100 km/h par takrane ka asar dikhne mein kuch bhi khaas nahi tha. Ab contact point se chhoti hot metal chips ka ek fan udta hai: wall ke normal ki taraf bahar, car ke apne momentum ka ek hissa saath, aur thoda spread, taaki do chips ek hi line par na jaayein
- `game.js`: naya `sparkPool` (sprite pool, cap 56) `sprayPool` ke bilkul bagal. Har spark additive sprite hai — `sparkTex` ek 32px radial gradient, beech safed, kinare par orange. Gravity `-14 m/s²` se girta hai, tarmac par ek baar skip karta hai, aur `0.20–0.48 s` mein thanda ho kar laal ho jaata hai (`color.setRGB(1, 0.90−0.55t, 0.75−0.65t)`, opacity `1 − t²`) — impact jaisa flash, aag ka gola nahi
- Taakat impact ki speed se: `pw = clamp((vn − 3) / 20, 0, 1)` — 5 se 17 spark. Halka brush (~11 km/h se neeche wall ki taraf) par sirf purana dhool, koi spark nahi. Sirf barrier ginti hai; car-to-car takraav bodywork hai, wahan spark nahi
- `wallHit(vn)` ab optional contact point aur outward normal leta hai; `stepPlayer` ka wall clamp use `P.pos + normal × sgn × 1.02` (aadhi body-width, bumper ki oonchai 0.46) deta hai. `clearScene` pool saaf karta hai, `updateWorld` mein `updateSparks(dt)`, aur test ke liye `Game.sparks` getter
- Files: `source/src/game.js`. `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; countdown 232 steps + race 220 physics steps bina exception ke (86 km/h); wall par 22 m/s se takraane par `sparks` 16 tak pahuncha aur 60 frames mein 0 ho gaya; 1.5 m/s ke halke brush par 0 spark

## 2026-12-26 (update 2) — slipstream: rival ke wake mein drag kam, HUD par SLIPSTREAM tag
- Pehle tow ka koi asar nahi tha: kitna bhi chipak kar chalo, hawa wahi rehti thi. Ab `stepPlayer` har rival ke liye dekhta hai — car ke saamne 3 se 26 m, side se 2.4 m ke andar — aur wake ki taakat distance aur lateral offset ke saath girti hai. `P.draft` (0..1) smooth hota hai: wake mein ghusne par tezi se (λ 6), nikalne par dheere (λ 2.2), taaki bubble ke kinare par tag flicker na kare
- Asar aero drag par, free power par nahi: `maxS` mein +3.5% aur accel ka `0.70 * t^1.8` drag term 30% tak kam (`1 - 0.30 * draft`). Sirf race mode ke rivals ginte hain — traffic bahut dheema hai aur open world mein koi wake nahi; 30% top speed se neeche tow shuru hi nahi hota
- `ui.js`: `hudTick()` mein `P.draft > 0.25` par `#tow` chip ko `.on`; `index.html` mein nitro bar ke upar naya `#tow` element; `style.css` mein `.tow` — chhota neela tag, upar ki taraf arrow, `--hud-shadow` aur mono font purane HUD se hi
- Files: `source/src/game.js`, `source/src/ui.js`, `source/src/index.html`, `source/src/style.css`. `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; race start, 572 physics steps bina exception ke; rival 12 m aage rakhne par `P.draft ≈ 0.33` aur chip on, rival hatane par `0.0005` aur chip off

## 2026-12-26 — coolant gauge: dash par engine temperature bar, thanda engine dikhta hai
- Kal `P.engTemp` aaya tha (0 = thanda, 1 = garam) par player ko dikhta kuch nahi tha — sirf vapour band hone se andaza hota tha. Ab dial ke bagal, TYRE bar ke theek bagal ek dusri slim bar hai, `ENG` label ke saath
- `ui.js`: naya `setEng(t)` — `setTyre` ka mirror. Bar neeche se upar bharta hai: neele par thanda (`< 0.55`), amber jab garam ho raha ho (`< 0.9`), green jab up-to-temp (`≥ 0.9`). `hudTick()` mein `setTyre(P.tyreTemp)` ke turant baad `setEng(P.engTemp)`, wahi value jo physics aur vapour use karte hain
- `index.html`: speedo ke andar `#eng-gauge` / `#eng-fill` div, purane `.tyre` class ko reuse karta hai
- `style.css`: `.tyre--eng{ right:calc(100% + 24px); }` — ek slot left, chhoti screen par `+18px`; colour states purane `.tyre[data-tone]` se hi aate hain, koi naya gradient nahi
- Files: `source/src/ui.js`, `source/src/index.html`, `source/src/style.css`. `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; race start, 500 physics steps (250 countdown + 250 race) bina exception ke; `engTemp 0.394` par bar 39.4% bhara aur tone `cold`

## 2026-12-25 (update 2) — cold start: grid par engine fast-idle karta hai aur tailpipes se safed vapour nikalti hai
- Tyres pehle se thande hote the, par engine ko kuch pata hi nahi tha — race shuru hote hi gaadi garam engine jaisi hi chalti thi. Asli subah ke cold start mein engine thoda zyada idle par rehta hai aur thandi exhaust se safed bhaap nikalti hai, jab tak wo garam na ho. Ab game mein bhi wahi hai
- `game.js`: naya `P.engTemp` (0 = thanda, 1 = garam), startRace aur `clearScene` par reset. Warm-up `stepPlayer` mein: idle par dheema (`0.028/s`), throttle aur speed ke saath tez — full throttle par ~10 second, khade rehne par ~35 second. `P.tyreTemp` wale model ke bilkul bagal, wahi style
- Vapour: naya `coldVapour(dt, spd)` — jab tak `engTemp < 0.75` aur car ~32 km/h se neeche ho, har ~0.11 s par dono tailpipes se ek halka safed puff (`0xeef5fd`, chhota size, `0.46 × cold` opacity, peeche ki taraf dhakelta hua). Wahi purana smoke pool use hota hai, isliye GPU par kuch naya nahi; `spawnSmoke` ko ek optional `op` param mila (default 0.55, purane call sites waise hi) aur `updateParticles` ab `p.op` padhta hai. Countdown mein bhi emit hota hai (`update` ke countdown branch se call), to grid par khade waqt bhi bhaap dikhti hai
- Fast idle: `rpm` mein `spd < 4` aur throttle band hone par `(1 − engTemp) × 0.11` add hota hai — thande engine ka idle note aur shift-light ladder dono thoda upar, garam hote hi wapas 0.18 par
- Files: `source/src/game.js` (`P.engTemp`, `vapT`, `coldVapour`, `spawnSmoke` ka `op`, fast idle, countdown call, reset). `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; countdown 180 steps — 14-16 vapour sprites car ke tail ke paas; race 120 steps full throttle — 53 km/h, `engTemp 0.158`, sprites 0 (speed par vapour band); `engTemp = 1` par warm idle `rpm 0.18` vs cold idle `0.288`, koi exception nahi

## 2026-12-25 — reverse lamp: peeche jaate hi tail bar ke neeche white lens jal jaate hain
- Dash par R to pehle se aata tha, par gaadi peeche karte waqt dikhti kuch nahi thi — asli car mein reverse gear lagte hi bumper ke neeche do safed lens jal jaate hain. Ab game mein bhi wahi hai
- `cars.js` `buildCar` mein tail bar ke neeche do chhote safed lens (`BOX(W*0.15, 0.045, 0.045)`), dono taraf `±W*0.27` par, aur unke peeche ek white halo plane (wahi `glowMat` gradient jo brake halo use karta hai). Lens ka apna material hai — shared `CarMat` nahi — warna showroom ki gaadi ke lens bhi jal jaate. `grp.userData` mein `revMat` aur `revHalo`
- `game.js` visual step: `reversing = vF < -0.5` — bilkul wahi threshold jo HUD par R dikhata hai. `P.revVis` `damp(..., 18, dt)` se fade hota hai, `revMat.emissiveIntensity = 0.05 + 2.6 * rv`, halo opacity `rv * (night ? 0.80 : 0.55)`. Standstill par brake dabana abhi bhi reverse nahi hai, to lamp tab tak nahi jalta jab tak car sach mein peeche na chale
- Brake light se koi takraav nahi: `braking` condition `vF > 0.5` maangti hai, isliye peeche jaate hue laal tail bar chup rehta hai aur safed lamp jalta hai
- Files: `source/src/cars.js` (reverse lamp lens + halo, userData), `source/src/game.js` (`P.revVis` state + reset, reverse lamp visual step). `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; countdown 220 steps + race ke 660 physics steps bina exception; 55 km/h tak drive, phir brake+reverse — `vF = -10`, `revVis = 1.0` (lamp poori tarah jala), aage chalte waqt `revVis = 0`

## 2026-12-24 (update 2) — handbrake ab sirf peeche wale pahiye rokta hai: lock aur slide
- Space (handbrake) dabane par pehle chaaron wheels road speed par ghoomte rehte the — car slide karti thi par tyres jaise kuch hua hi na ho. Asli car mein handbrake cable sirf rear axle pakadti hai: peeche wale pahiye lock ho jaate hain aur slide karte hain, aage wale ghoomte rehte hain. Ab game bhi wahi karta hai
- `cars.js`: `animateWheels` mein naya `rearLock` arg (0…1). Rear wheel ka spin `spinDelta × (1 − lock)` par chalta hai, front poora. Blur ab axle ke hisaab se do material par hai — `wheelBlurMat` (aage) aur uska clone `wheelBlurMatR` (peeche). Pehle ek hi shared material tha, jo chaaron corner ke liye ek hi opacity rakh sakta tha; locked wheel par smear 0 ho jaata hai aur uske discs `visible = false` ho jaate hain, to ruka hua spoke saaf dikhta hai
- `game.js`: `P.rearLock` state (reset par 0), aur visual step mein `damp(P.rearLock, (input.handbrake && spd > 1.5) ? 1 : 0, 26, dt)` — lock turant lagta hai aur release par turant chhoot jaata hai; ruki hui car par handbrake ka koi asar nahi
- Files: `source/src/cars.js` (`wheelBlurMatR`, `makeWheel` ka per-axle blur material, `animateWheels` ka `rearLock` + per-axle blur visibility), `source/src/game.js` (`P.rearLock`, `animateWheels` call). `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; countdown 217 steps + race ke 260 physics steps bina exception (car 102 km/h tak gayi); 108 km/h par handbrake 20 steps — `rearLock = 1`, rear spin 2.8 rad vs front 24 rad, rear blur opacity 0 aur hidden, front blur 0.128 visible; handbrake chhodne par rear wheels phir ghoomne lage (43 rad / 90 steps) aur `rearLock = 0`

## 2026-12-24 — spinning wheels ab smear hote hain, strobe nahi: speed ke saath rim blur
- Tez chalne par rim ke paanch spoke ulti ghoomti hui star jaisi dikhte the. Wajah simple thi: 160 km/h par tyre har frame ~2.5 rad ghoomta hai (60 fps par), to eye ko rotation nahi, aliasing dikhta hai. Photo mein wheel spokes ek ring mein ghul jaate hain — ab game bhi wahi karta hai
- `cars.js` mein ek naya `WHEEL_BLUR_TEX`: radial-gradient disc, beech mein transparent (hub saaf rehta hai), spoke zone par sabse dense, bahar kinare par soft fade — taaki plate na lage, sirf smear lage. Disc `steer` group par baithta hai, `spin` par nahi, isliye wo khud kabhi nahi ghoomta
- Fade seedha angular velocity se: `b = clamp((|ω| − 45) / 95, 0, 1)`, opacity `b × 0.82`. Yaani ~55 km/h tak spokes poore saaf (wahan disc sirf dull karta), ~165 km/h par poori tarah smear. Ek shared material per car, chaar wheels, do discs per wheel — sirf player car par, rival/traffic instanced hain
- Jab opacity ~0 ho to meshes `visible = false` — ruke hue car par koi extra fill-rate kharch nahi
- Files: `source/src/cars.js` (`WHEEL_BLUR_TEX`, `makeWheel` ka naya `blurMat` arg, `animateWheels` ka `wheelOmega` arg), `source/src/game.js` (`wheelOmega` pass). `index.html` rebuild kiya gaya
- Test: headless chromium (low detail), menu load, zero console error / pageerror; race 235 physics frames, car 76 km/h tak gayi, blur material ka opacity 0 se 0.14 tak chadha — koi exception nahi

## 2026-12-23 (update 2) — rivals ab sunai dete hain: doppler pass-by aur side panning
- Race mein opponent pehle bilkul chup tha. Uski car mirror mein shape aur tail lamp ban kar aati thi, bas — jabki kaan hi sabse pehle batata hai ki koi aapke flank par aa raha hai. Ab `audio.js` mein ek alag rival engine bed hai: do detuned saws aur intake hiss, tracking low-pass ke saath, jo sirf sabse nazdeek rival ko bajata hai (do engines ka mix mush ho jaata hai)
- Doppler asli relative velocity se: `dop = 343 / (343 − v_closing)`, v line-of-sight par gap band hone ki speed hai, ±70 m/s par clamp — frame hitch ya respawn se aaya absurd number squeal nahi banata. Peeche se aata rival pitch aur volume dono mein chadhta hai, pass hote hi neeche girta hai
- Panning `StereoPannerNode` se: side player ke right axis par nikaali jaati hai, to rival jis taraf dikhta hai usi taraf sunai deta hai. Node na ho to bed mono chalta hai, error nahi
- Pass-by par ek baar `rivalPass` swoosh — noise band 2600 Hz se 480 Hz tak girti hui, usi side pan — taaki overtake ek event lage, sirf bed ka dip na ho. 2.2 s cooldown
- `engineOff`, race reset aur pause rival bed ko silence karte hain, warna quit karne par engine background mein bhaagta rehta
- Files: `source/src/audio.js` (rival bed, `rival`, `rivalOff`, `rivalPass`), `source/src/game.js` (`updateRivalAudio`, rival loop se call). `index.html` rebuild kiya gaya
- Test: headless chromium, menu load, zero console error / pageerror; race 224 physics frames, phir live AudioContext (`running`) ke saath 127 frames — rival bed har frame chala, koi exception nahi

## 2026-12-23 — cold tyres: pehla lap ab warm-up hai, aur dial ke paas tyre temperature bar
- Grid par tyres ab thande hote hain. Pehle car poore grip ke saath line se nikal jaati thi — asli race mein pehla lap isliye slow hota hai ki tread ko apne working window tak garam hona padta hai. Ab `game.js` ke `stepPlayer` mein ek chhota temperature model hai: speed se heat aati hai, slide (lateral slip) se zyada tez, aur khade rehne par hi thanda hota hai. 0.32 se shuru hokar ~15-20 second ke kaam ke baad working window tak pahunchta hai
- Grip seedha isi number se bandha hai: `tyreMul = 0.88 + 0.12 × temp` — thande tyre par lateral grip aur braking dono ~8% kam, isliye pehle corner par car thodi "greasy" lagti hai, phir bite aa jaata hai. Corner se corner tak ka farq ab tyre ke haal se aata hai, sirf throttle se nahi
- Naya HUD element: speedo dial ke bagal ek patli vertical bar (`#tyre-gauge`), neeche se bharti hai — **neela** = thanda, **amber** = aa raha hai, **hari** = working window, jahan physics poora grip deta hai. Bar aur handling ek hi number padhte hain, to jo dikhta hai wahi milta hai
- Race shuru hote hi ek baar toast aata hai — `COLD TYRES · FIRST LAP IS A WARM-UP` — taaki pehle corner ki slippage bug na lage. Baad ke restarts par bas bar bolti hai
- Files: `source/src/game.js` (model + grip/brake scaling), `source/src/ui.js` (`setTyre`, hudTick), `source/src/index.html` + `source/src/style.css` (gauge, mobile size), `source/src/main.js` (ek baar ka hint). `index.html` rebuild kiya gaya
- Test: headless chromium par menu load, zero console error / pageerror, Harbour race mein 420 update steps (= 840 physics sub-steps) bina exception, 137 km/h tak, temp 0.32 → 0.54; Meridian open world mein 260 steps, 80 km/h, koi error nahi

## 2026-12-22 (update 2) — cockpit mein rear-view mirror: pichhe ka race ab dikhta hai
- Cockpit view (camMode 1) aage ka view deta tha aur bas: koi rival poore straight aapki gearbox par baitha rahe aur pata bhi na chale, kyunki pichhe dekhne wala ek hi camera chase cam hai jo aap use nahi kar rahe. Ab windscreen ke top par ek chhota mirror hai jo asli pichhe ka scene dikhata hai
- Pane ek **live second render** hai: wahi scene, usi eye point se, ek doosre `PerspectiveCamera` se jo apni hi up-axis par 180° ghooma hua hai, aur output ek off-screen `WebGLRenderTarget` (288x96, exactly 3:1 — pane ka shape, isliye picture kabhi squash nahi hoti) mein jaata hai. `cars.js` ka `buildCockpitMirror()` sirf bezel, machined rim, glass aur mount tab banata hai; glass ka `map` wahi buffer hai
- Mirror left-right reverse karta hai, rear camera khud nahi karta — isliye texture ke UV udte waqt hi flip hote hain (`repeat.x = -1`, `offset.x = 1`). Isse geometry ka winding ulta nahi hota, koi `DoubleSide` ki zaroorat nahi
- Teen cheezein isse honest aur sasta rakhti hain: (1) pass ke dauraan pane, steering wheel aur player ki apni body chhup jaati hai — overlays `depthTest: false` hain isliye mirror mein sab kuch paint kar dete, aur andar se apni body paint ki deewar hai; (2) shadow map dobara nahi banta — `shadowMap.autoUpdate` pass ke liye band, main pass usi frame ke shadows rakhta hai; (3) sirf cockpit view mein, aur har doosre/teesre frame par (quality 2 → 2, quality 1 → 3, low → 4). Ek frame late mirror, turant mirror se alag nahi dikhta
- Pane camera ke apne lens se place hota hai (half-frame units), isliye phone portrait aur desktop par frame ka wahi hissa leta hai — aur LAP/TIME chips aur minimap ke beech, kisi HUD block ke neeche nahi
- Files: `source/src/cars.js` (+71), `source/src/game.js` (+87). Headless Chromium test: menu load, race start, cockpit view, 224 physics steps, zero console error / pageerror

## 2026-12-22 — raat ke AI cars ab roshni dete hain: traffic aur rivals ke head/tail lamps
- Din mein traffic theek dikhta hai, par raat mein street ki asli pehchaan uski lights hain — aage jaati gaadi ki do laal tail lamps, saamne se aati gaadi ki safed headlamps. Hamare AI cars ke bodies par lamp boxes painted the, par paint glow nahi karta: 200 m par unlit gaadi ek slab lagti thi jispar do bekaar rectangle chipke hain
- Har AI car (teeno traffic body types aur race ke rivals) ko ab additive quad pair milta hai — nose par chauda garam-safed wash, peeche chhota gehra laal. Ye bilkul wahi instance matrix use karta hai jo body use karti hai, isliye car ke saath free mein ghoomta, mudta aur lap karta hai
- Body type ke hisaab se geometry ek hi baar banti hai (`carLightGeo`), phir ek `InstancedMesh` per type — poora traffic 3 extra draw calls, rivals ek. Koi per-car light nahi, koi render target nahi, koi shader patch nahi; day circuits par `addCarLights` null lautata hai to mesh hi nahi banti
- Quads `FrontSide` hain, ye maine test ke baad badla: pehle `DoubleSide` par nose ke headlamps chase-camera ki height se gaadi ke roof ke upar se jhalak rahe the — peeche se aage ki gaadi ke safed headlamps dikhna galat tha. Ab har pair sirf usi taraf dikhta hai jis taraf asli lens hota hai
- `fog: false` jaan-boojh kar: asli lights dhundh ko kaat kar door tak jaati hain, isliye Meridian City ki fog mein bhi aage ka laal pair door se padh sakte ho. Blending additive, `depthWrite` off, isliye do lamps aapas mein jod kar bloom jaisa glare dete hain bina post-processing pass ke
- Files: `source/src/game.js` (`LAMP_MAT`, `carLightGeo`, `addCarLights`, `LAMP_SPEC`, traffic/rival builders aur `updateWorld` ke matrix writes, `clearScene` cleanup), plus `index.html` rebuild. Physics, handling, audio, HUD, day lighting chhue nahi
- Headless test: menu load, zero console error/pageerror, Neo Harbour par 225 physics steps bina exception, night par 4 lamp meshes (11 instances) car ke saath chalte mile, day coast par 0, open-world Meridian par 3 — sab pass, isliye push kiya

## 2026-12-21 (update 2) — sun glare: sooraj ab lens par flare daalta hai
- Sky shader sooraj ki disc paint karta hai, par asli camera lens sirf disc nahi dikhata: roshni frame par ek chauda parda daalti hai, ek flat horizontal streak chhodti hai, aur optical centre ke paar teen-chaar halke ghosts bounces karti hai. Woh sab gayab tha — sunset coast par bhi frame sookha lagta tha
- Ab `#glare` ek 2D layer hai canvas ke upar: core disc, veil, streak aur teen ghosts, sab radial gradients jo har frame `translate3d` se move hote hain. Zero draw calls, koi render target nahi, koi shader change nahi — scene graph bilkul waisa hi hai
- Flare sirf tab dikhta hai jab sooraj sach mein lens ke saamne ho: `camera.getWorldDirection()` ka dot sun-direction se 0.55 se upar, aur strength `smoothstep` se badhti hai to off-axis sooraj sirf halki dhundh deta hai, disc ke paas poora flare. Fade in 9, fade out 5 lambda par damp hota hai, isliye corner se aate sooraj par pop nahi hota
- Occlusion asli hai: har 5th frame ek raycast camera se sooraj ki taraf jaata hai aur sirf do bade occluders test karta hai — city ke building instances (`world.bMesh`) aur mountain ring (`track.mountains`). Building ke peeche sooraj hone par flare zero. Isi liye Meridian City mein towers ke beech flare nahi aata, khuli coast par aata hai
- Rang theme ke `sun` colour se aata hai: coast ka amber sooraj garam flare deta hai, night circuit ka `0x9fc0ff` moon thanda, aur `th.night` par strength 0.55 tak kam. Teen ghosts hain — do sun-tinted, beech ka ek cool blue, jaise asli coating
- `mix-blend-mode: screen` try kiya par chhod diya: full-screen blend layer ko canvas read-back karna padta hai, software rasteriser par 130 ms/frame vs 2.5 ms plain alpha. Plain alpha hi rakha
- Files: `source/src/game.js` (`updateGlare`/`glarePaint`/`glareOccluded`), `source/src/index.html`, `source/src/style.css`, plus `this.bMesh`/`this.mountains` expose karne ke liye `world.js` aur `track.js`. Physics, handling, audio, HUD chhue nahi
- Headless test: menu load, zero console error/pageerror, 240 physics steps bina exception (car 56 m gayi, 95.7 km/h), coast par flare opacity 0.56 tak pahuncha, city mein raycast ne 2 building hits diye aur flare 0 raha

## 2026-12-21 — wet asphalt spray: Neo Harbour par rear tyres rooster tail udaate hain
- Neo Harbour ka subtitle "Wet Asphalt" kehta hai, par car ke peeche paani ka koi nishaan nahi tha — geela track sookhe track jaisa hi dikhta tha. Ab theme par ek `wet: true` flag hai (`THEMES.city` aur `METRO_THEME`), aur usi flag se spray chalta hai
- 50 km/h (~14 m/s) se upar rear tyres se barik mist ka rooster tail uthta hai: boond tyre ke tread se peeche phenki jaati hai, car ke momentum ka 30–48% apne saath le jaati hai, phir hawa mein drag hoke ruk jaati hai — isi wajah se tail bumper ke peeche latakta hai, uske neeche nahi
- Mist ka apna chhota pool hai (max 30 sprites), drift smoke se alag: rang thanda `0xc9dcea`, opacity 0.24 se quadratically fade, life ~0.5 s. Smoke (0.55 opacity, 0.8 s, garam safed) se alag dikhta hai, isliye paani jaisa lagta hai, jala hua rubber jaisa nahi
- Emission frame-based nahi, timer-based hai (0.085 s se ghat kar 0.030 s tak, speed ke hisaab se), to 120 Hz phone aur 30 fps laptop par density same rehti hai; do wheels alternate ticks par fire karte hain taaki dono tail alag rahein. `P.offroad` par spray band — gili sadak par hi paani hai
- Speed ke saath power badhta hai: 50 km/h par patli dhundh, top speed par moti tail. Naya mesh, texture, light ya draw call nahi — sirf `source/src/game.js` (`spawnSpray`/`updateSpray`), `source/src/track.js` aur `source/src/world.js` mein flag. Physics, HUD, audio, camera chhue nahi gaye
- Headless test: menu load hua, zero console error/pageerror, teeno track (city, coast, canyon) par 240 physics steps bina exception; spray sirf city par (max 10 sprites ek saath), coast/canyon par zero

## 2026-12-20 (update 2) — door ke pahad ab dhulm mein ghulte hain: horizon ko asli gehrai
- Coast aur Canyon ke skyline mein 34 cone-peaks 2–3 km door khade hain, aur unka material `fog: false` par hai (itni door ek lit cone bas fog-colour ka flat slab ban jaata), to haze vertex colours mein hand-painted hai. Problem: har choti ko wahi ek 26% sky-wash milta tha — poora ring ek hi flat purple cut-out lagta tha, aur uske neeche ek seedhi, sharp horizon line dikhti thi
- Ab wash doori ke hisaab se badhta hai: `smoothstep(2000, 3250, r)` se sabse nazdeek ka ring apna rock-colour rakhta hai aur sabse door ka ring sky mein ghul jaata hai, jaisa 3 km par asli ridges karte hain
- Haze ka target sky ke rang se 7% gehra (`0.93`) rakha gaya — pehle try mein door ki chotiyan aas-paas ke sky se zyada roshan ho gayi thi aur self-lit lag rahi thi
- Sirf vertex colours badle: koi naya mesh, draw call, texture ya light nahi, frame time par asar zero. Sirf `source/src/track.js` (`_mountains`); physics, HUD, audio, camera chhue nahi gaye
- Headless test: menu load hua, teeno track (coast, canyon, city) par 300 physics steps bina exception, zero console error/pageerror

## 2026-12-20 — street-lamp light pools: har lamp ab sadak par garm roshni daalti hai
- Neo Harbour (raat, "wet asphalt") mein lamp ke head pe sirf ek chhota emissive box tha — pole jal raha tha par zameen andheri, jo night scene ka sabse bada jhooth hai. Asli street lamp apne neeche ek lamba, dhundhla pool daalta hai, aur wet tarmac usko zyada phaila ke dikhata hai
- Ab har lamp ke head ke neeche ek soft radial disc road par baithta hai: hot core, phir dheere-dheere zero tak fade. Texture canvas se banti hai (128px), to koi image load nahi hoti
- Pool `AdditiveBlending` + `depthWrite:false` par hai, yaani woh tarmac ko replace nahi karta — jo surface pehle se hai (asphalt noise, tyre-wear band, kerb paint, edge line) usko bas roshan karta hai. Isliye painted lines par light sahi se chadti hai, unke oopar safed patch nahi banta
- Centre lamp head se ~3.2 m andar rakha gaya hai, warna aadha disc barrier ke peeche shoulder par girta; y=0.07 par hai to dashes/kerbs se z-fight nahi karta
- Sab lamps ek hi `InstancedMesh` mein hain — 36 pools ke liye **ek hi extra draw call**, koi naya light object ya shadow map nahi, isliye frame time par asar na ke barabar
- Sirf `source/src/track.js` (`_lamps`, naya `lampPoolTex()`); physics, HUD, audio aur camera chhue nahi gaye. Headless test: menu load, 260 race steps city + 220 steps coast/canyon, zero console error/pageerror

## 2026-12-19 (update 2) — corner look-ahead: camera ab car ke jaane ki taraf dekhta hai
- Chase camera ab tak seedha bonnet ke aage dekhta tha, yaani car jahan **hai** wahan; asli onboard/chase rig aur driver ki nazar jahan car **ja rahi hai** wahan hoti hai. Ab aim point corner ke andar ki taraf shift hota hai, speed ke saath badhta hua (max ~2.8 m), isliye turn-in par apex frame mein pehle aa jaata hai aur exit par car centre se nahi bhagti
- Lead steering wheel se nahi, **yaw rate × speed** (lateral acceleration) se padha jaata hai. Iska matlab grip kam ho — rumble strip, gravel, handbrake, understeer — to lead khud kam ho jaata hai, camera wall ki taraf over-aim nahi karta. Rukne par zero hai, kyunki kuch turn hi nahi ho raha
- Cockpit view (camMode 1) mein aadha lead: wahan aankh already nose ke paas hai, poora offset sirf ghabrahat deta
- Damping asymmetric hai — turn-in tez (λ=7), release dheema (λ=4) — to exit par view centreline par snap nahi karta, settle hota hai; corner bank roll pehle se hi tha, ab dono ek saath kaam karte hain
- Sign reverse mein bhi sahi rehta hai, kyunki lead yaw rate se aata hai aur reverse mein `yawRate` khud flip hota hai
- Sirf camera — physics, grip, lap time aur HUD chhue nahi gaye; koi naya draw call ya texture nahi (do multiply aur ek damp)
- `source/src/game.js` (`P.yawRate` step se camera tak, `camLead`, `updateCamera`), build `python3 source/build.py`
- Test: headless Chromium (swiftshader) — menu load, **0 console error/pageerror**, 306 physics steps (260 race + 6 camera modes + 40 open world) bina exception, ek real frame render 11 ms; direction check: aim offset aur nose ka turn ek hi taraf (dot > 0)

## 2026-12-19 — brake disc heat: rotors garam hote hain aur orange glow karte hain
- Pichhla brake update sirf **lamp** tha (tail light, halo, road par laal pool). Asli car mein brake ka doosra hissa rotor hai: pad friction se kinetic energy ko garmi mein badalte hain, aur Le Mans/F1 style mein thodi der hard braking ke baad disc orange glow karne lagti hai. Wo detail ab game mein hai
- Rotor ab ek heat sink hai, switch nahi: `P.brakeHeat` pedal × speed² se badhta hai aur sirf airflow se ghatta hai (`0.05 + 0.13 × speed ratio` per second). Isliye 60 km/h par ek dabba kuch nahi karta, aur top speed se do-teen hard stops ke baad pahiye chamakte hain
- Front/rear bias: aage ke rotors kaam ka do-tihai karte hain, isliye unka apna material hai — aage pehle orange hote hain aur peeche se 0.55x hi garam dikhte hain
- Do layers se glow banta hai: wheel face par additive disc (side se dikhta hai) aur ek billboard halo per wheel (chase camera peeche se wheels edge-on dekhta hai, wahan sirf disc nahi dikhta). Colour heat ke saath orange se halka peela (`0xff5a18` → `0xfee8a4`) shift hota hai, jaise asli garam dhaatu
- Sirf visuals — braking force, lap time aur balance chhue nahi gaye. Material per car hai, to garage ke preview car thande rehte hain; koi naya real light nahi (additive only)
- `source/src/cars.js` (`brakeBloomMat`, `makeWheel` glow discs, `buildCar` bloom sprites), `source/src/game.js` (`P.brakeHeat` state + reset + heat model)
- Test: headless Chromium par menu load, 0 console error/pageerror, 220 physics frames bina exception; 175→0 km/h stop par heat 0.20→0.56, front glow 0.38 / rear 0.17, phir bina brake ke 2s mein 0.55→0.50 cool

## 2026-12-18 (update 2) — off-road surface feedback: gravel crunch, kaanpti car, chup tyre squeal
- Track se bahar jaate hi car ka grip gir jaata tha (0.55–0.62x) aur dhool udti thi, par **awaaz bilkul wahi rehti thi** — tarmac wala skid. Real car mein surface ka pehla signal kaan hai, isliye off-road ke liye apna audio bed banaya: ek low thump band (420 Hz lowpass) + ek mid grit band (1.5 kHz bandpass), aur ek slow amplitude flutter (LFO 9–35 Hz speed ke saath), taaki ye crunch lage, static nahi
- `SFX.gravel(a, speed, surface)` — `a` = kitna hissa car ka seal se bahar hai, `speed` = speed ratio (jitna tez, utna dense aur bright), `surface` = theme ka `groundTex`. Sand par top-end daba hua hai (sand awaaz nigalta hai), grass/dirt par khula
- `P.gravel` naya state hai: offroad + speed se 0…1, chadhta tez (8/s) aur girta dheere, isliye ek pahiya edge se bahar girte hi awaaz aati hai, grip jaane se pehle
- Camera ko bhi loose ground ka bump mila — kerb rattle se softer aur slower (chase 0.024, cockpit 0.038), rumble strip wale sharp jhatke se alag, taaki dono ek jaise na lagein
- Tarmac par tyre squeal wahi hai, par `P.gravel` badhne par squeal fade hota hai (×0.15 tak) — grass/dirt par slip scrub hai, squeal nahi
- `engineOff()` par bed bhi mute hota hai; koi per-frame node allocation nahi (graph ek baar `init` mein banta hai)
- `source/src/audio.js` (`gravelN`, `gravel`), `source/src/game.js` (`P.gravel`, camera bump, skid fade); build clean, headless test: menu load, 412 physics steps race mein (61 km/h, gear 3), gravel path force karke 6s chalaya — 0 console/page errors

## 2026-12-18 — cockpit view: haath mein steering wheel (right-hand drive)
- Cockpit camera (camMode 1) se sirf bonnet aur road dikh raha tha — koi wheel nahi. Shipped browser racers mein yahi ek cheez sabse zyada "car ke andar baitha hoon" ka feel deti hai, isliye wheel add kiya: leather rim, machined accent ring (car ke accent colour mein), do spoke, hub badge aur column stub — sab procedural, koi texture asset nahi
- Wheel `P.steer` padhta hai, isliye car ke mudne se pehle hi pata chalta hai ki kitna lock diya hai. Lock speed ke saath tight hota hai — rukne par ~83°, top speed par ~59°, jo physics ke speed-trim ke saath match karta hai
- Kerb rattle aur wall hit ka jhatka column se rim tak aata hai (P.kerb/P.shake se chhota wobble), `prefers-reduced-motion` par ye jitter band
- Right-hand drive: wheel frame ke right side par, speedo aur nitro bar ke upar — dono se overlap nahi karta. Flat overlay (depthTest off, fixed renderOrder) hai, isliye bonnet/mirror/wing kabhi usme se nahi cut karte; chase aur far camera mein group bas hidden rehta hai
- Race restart par overlay dobara banta hai aur purana dispose ho jaata hai (geometry + material), koi per-frame allocation nahi
- `source/src/cars.js` (`buildCockpitWheel`, `disposeCockpitWheel`), `source/src/game.js` (`updateCockpitWheel`, WHEEL_OFF); build clean, headless test: menu load, 300 physics steps straight + cockpit lock left/right + braking (680 steps total), top 70 km/h, rim lock ±72°, 0 console/page errors

## 2026-12-17 (update 2) — shift lights: speedo ke upar rpm ladder, shift point par laal LED blink
- Dash par speed aur gear the, par rpm ka koi visual nahi tha — upshift ka pata sirf engine note sun kar chalta tha. Search se yahi pattern mila: shipped browser racers (aur real clusters) mein shift lights standard hain — green se amber se laal, aur shift se pehle blink
- Ab speedo ke thik upar 10 chhote LED ki ek strip hai: pehle 6 green, phir 2 amber, aakhri 2 laal. Rev range ke neeche wala teehai (0.30 tak) andhera rehta hai, isliye idle par kuch nahi hilta — uske upar ladder bharta hai, aur shift point (~0.92) par laal jodi 7 Hz par blink karti hai
- Lights wahi `P.rpm` padhti hain jo engine note aur shift clack padhte hain, isliye kaan aur aankh ek hi waqt par shift maangte hain. Gear badalte waqt (torque cut, `P.shiftT`) ladder 0.28 opacity par dim ho jaati hai — asli dash ki tarah blink band, phir dobara bharta hai
- Rev limiter par (top gear) ladder poori bharti hai aur blink karti rehti hai, exactly jab arc laal hota hai. Sirf 10 DOM nodes, class sirf tab badalti hai jab count badle — koi per-frame layout kaam nahi
- `prefers-reduced-motion` par blink ki jagah steady glow; chhoti screen (≤520 px) par LED 3×5 px ho jaate hain. Strip dial ke bahar rakhi, isliye 160/200/240 ke tick labels ke saath overlap nahi hota
- `source/src/ui.js` (`SL_N`, `buildShiftLights`/`setShiftLights`, `hudTick` se call), `source/src/index.html` (`#spd-shift`), `source/src/style.css` (LED colours, dim, flash, responsive); build clean (948 KB); headless test: menu load, race start, **1136 physics steps** bina exception ke (max 86 km/h, gears 1→4, LEDs 0→10 bharte hue, shift par dim, shift point par blink, 0 console/page errors); final build par dobara 854 steps, 0 errors

## 2026-12-17 — lap delta: HUD batata hai aap apne best lap se kitna aage/pichhe ho
- Pehle lap ka waqt sirf ek chadhta clock tha (`hud-time`) — behtar ya kharab chalne ka pata sirf lap poora hone par chalta tha. Search se yahi pattern mila: shipped racers (aur browser-based sims) lap ke andar ek live delta dikhate hain, jo best lap ke usi point se compare karta hai
- Ab har lap ko centreline ke 48 barabar hisson par sample kiya jaata hai (~20 m ka gap) aur jo lap best nikle uska split array reference ban jaata hai. Delta har frame current clock se best lap ke **isi s** par interpolate kiye gaye time ka farq hai — checkpoint khatam hone ka intezaar nahi
- Naya HUD chip `Δ BEST` (TIME ke neeche): upar ho to green `−0.42`, pichhe ho to laal `+0.40`, bilkul barabar ho to `0.00`; open world mein `—`. Formatting tabular-nums, isliye number hilta nahi
- Lap 1 (grid se, line se 6 m peeche) kabhi reference nahi banti — warna chhoti lap hamesha "best" dikhti; par saved reference ho to lap 1 par bhi delta chalta hai. Naya best lap `localStorage` mein track ke hisaab se save hota hai (`S.d.splits`), isliye reload/restart ke baad bhi aap apne pichhle best se ladte ho
- Har track ka apna reference: race start par clear hota hai aur saved split set se dobara load; open world par object banta hi nahi. Koi GPU cost nahi — sirf 48 floats aur ek text node update
- `source/src/game.js` (SPLIT_N, `setSplits`/`splits`, split recorder + interpolated delta in `stepPlayer`), `source/src/ui.js` (`hud-delta`), `source/src/main.js` (save/restore), `source/src/index.html` + `style.css` (chip + tones); build clean (945 KB); headless test: menu load, coast race 260 steps with rendering (max 86 km/h, 0 errors), split walk — lap 2 par 48/48 splits, best lap 433 ms store + save, lap 3 par delta `−0.00` (flat), tez chalao to `−0.13` (green `up`), dheema chalao to `+0.40` (red `down`), restart par reference clear + saved best load + lap 1 delta `+0.33`, open world par `—` aur deltaOn false, 0 console/page errors

## 2026-12-16 — speed streaks: tez chalne par screen ke kinare se lines udti hain
- Pehle speed ka sirf ek visual cue tha — camera ka FOV khulta tha (60° → 74°), par frame ke kinare bilkul shaant rehte the. Search se yahi pattern mila: shipped racers FOV ke upar ek teesri layer rakhte hain — patli streaks jo beech se bahar ki taraf udti hain, kinaron par hi rehti hain taaki road padhne layak rahe
- Ab ek halka 2D canvas layer (`#speedfx`, z-index 4 — 3D view ke upar, HUD ke neeche) 60 streaks draw karta hai jo centre se bahar ki taraf drift karti hain; har streak ki apni speed, lambai, motai aur phase hai (seeded, isliye pattern har session mein same)
- Intensity top speed ke ~55% se shuru hoti hai aur 100% par poori — sheher mein dheere chalne par layer bilkul khaali rehti hai. Band level ke saath andar ki taraf badhta hai (0.98R → 0.72R) par screen ke beech tak kabhi nahi aata, isliye apex aur road saaf dikhte hain
- Nitro par level +0.40 tak chadhta hai aur streaks ka rang thoda garam (white → warm amber) ho jaata hai — boost ka asar rang aur gati dono par padta hai
- Pause, countdown, menu aur results par target 0 ho jaata hai aur layer ~0.3 s mein fade hoke clear ho jaati hai; koi naya three.js light/material/post-processing nahi, GPU cost zero — buffer half-resolution hai (1280×720 par 640×360) kyunki streaks waise bhi soft hain
- `source/src/index.html` (`#speedfx` canvas), `source/src/style.css` (layer + z-index), `source/src/ui.js` (naya `FX` module), `source/src/main.js` (`FX.init()` boot par, `FX.update(dt)` loop mein); build clean (941 KB); headless test: menu load, open world 1400 physics steps — streaks 0 → 0.70 par 143 km/h, 235 lit pixels layer par, nitro warm 1.0 / level 0.40, pause par layer clear (drawn 0), menu par level ~0, circuit race 460 steps clean, 0 console/page errors

## 2026-12-15 (update 2) — rev limiter: top gear par engine redline par tikta hai, note kaanpta hai
- Pehle top gear mein ek asli bug tha: `gearRaw % 1` ka sawtooth gear index 6 par clamp hone ke baad bhi chalta rehta tha, isliye top speed ke paas note gira aur phir chadha — jaise car beech mein hi shift kar rahi ho. Ab inside-gear position clamped index se nikalta hai (`gearRaw - (gear - 1)`), isliye 6th gear mein needle redline par hi rehti hai
- Asli car redline se aage nahi kheenchti: ab gear 6 mein redline ke paas `P.limT` 13 Hz par bounce karta hai — rpm 0.945…1.0 ke beech kaanpta hai aur cut window (cycle ka ~38%) mein fuel pull hota hai, isliye top speed clean pin ke bajaye halke stutter par rukti hai. Throttle chhodte hi limiter 12/s se mar jaata hai
- Dash bhi bolta hai: limiter par speedo arc, km/h number aur gear digit laal ho jaate hain (CSS `#spd-arc.redline` + drop-shadow glow) — theek us waqt jab engine note stutter karta hai
- Normal driving par koi asar nahi: 1–5 gear aur city speeds par rpm, shift clack aur afterfire waisa hi; naya GPU cost zero (sirf class toggle)
- `source/src/game.js` (`P.rpm`/`P.limiter`/`P.limT`, rpm fix + limiter in `stepPlayer`), `source/src/ui.js` (`setSpeed(..., limiter)`, redline class), `source/src/style.css` (redline styles); build clean (936 KB); headless test: menu load, race 320 steps + HUD ticks, limiter pinned at 165 km/h (top speed): limiter 0.999, rpm 0.946–1.000 bounce, red dash 30/30 steps, lift-off → limiter 0, open world 300 steps, 0 console/page errors

## 2026-12-15 — headlight beam: raat mein lamps ab sadak par roshni daalte hain
- Pehle night cars (Neo Harbour) par do real SpotLight the, par road material dark hone se unka asar flat padta tha — car ke aage tarmac bas thoda halka tha, lamp ka koi shape nahi dikhta tha. Search se yahi pattern mila: shipped racers headlight ke saath ek painted road wedge bhi rakhte hain, kyunki spotlight akela low-angle par wash out ho jaata hai
- Ab nose se shuru hone wala ek trapezoid wedge (2.9 m chauda → 9.6 m, 25 m lamba) tarmac par additive gradient ke saath baithta hai — bumper ke paas tez, door jaate fade. Koi naya real light nahi, koi shadow cost nahi (brake pool wala hi trick)
- Texture do gradient se banta hai: length ke saath alpha, aur `destination-in` se kinare soft — cone ka koi hard edge nahi
- Beam world space mein flat rehta hai (y=0.04), isliye body dive/roll use sadak mein nahi dhansaata; `P.steer * 0.10` se halka sa steering ki taraf ghoomta hai (cornering lamp jaisa), aur race start par 6/s se fade-in hota hai
- Sirf night theme par banta hai — din ke circuits par object hi nahi banta, isliye unka framerate aur look waisa hi
- `source/src/cars.js` (`BEAM_TEX`, `buildHeadPool`), `source/src/game.js` (`headPool` create/clear/reset/update, `headPool` getter); build clean (934 KB); headless test: menu load, 340 night physics steps — beam opacity 0 → 0.55, visible, position finite, 2 spotlights intact, 49 km/h; day track (coast) par `headPool` null aur 80 steps clean, 0 console/page errors

## 2026-12-14 (update 2) — kerb rumble: rumble strip par car ab kaanpti hai
- Pehle kerb sirf ek texture tha — us par se guzarna bilkul flat tha, bas `offroad` flag 0.7 m baad lagta tha. Asli car mein strip ek ribbed ridge hai: tyre uspar uchhalta hai, body vertical rattle karti hai, awaaz aati hai aur grip thodi kam hoti hai
- Ab har physics step par `pr.lat` se `P.kerb` (0…1) nikalta hai — strip halfW se halfW+0.9 tak hai, isliye 0.20 m bahar se feel hota hai aur 0.92 m par fade; 5 m/s se neeche kuch nahi
- Onset tez (λ=45) aur release dheema (λ=9) — tyre ek frame mein strip par chadhta hai, isliye hit impact jaisa lagta hai, aur wapas tarmac par aane par rattle 0.2 s mein mar jaata hai
- Body heave: `P.kerbPhase` (26 + speed rad/s) se car group ka y ±4.5 cm tak hilta hai; contact shadow road par flat rehta hai, isliye car zameen se juda dikhta hai
- Camera rattle road rumble se alag aur tez hai (chase 0.030, cockpit 0.045) — crash shake se multiply nahi hota
- Awaaz: `SFX.kerb()` — ek noise loop ke do bandpass (300 Hz chatter + 1500 Hz grit), kerb amount se gain aur pitch dono badhte hain; brake light jaisa koi naya light nahi, sirf audio
- Grip cost: strip par lateral grip aur cornering 10% tak kam (`kerbMul`) — kerb cutting ab free nahi hai. Clean line par `P.kerb` exactly 0, isliye baseline handling waisi hi
- `source/src/game.js` (`P.kerb`/`P.kerbPhase`, kerb calc in `stepPlayer`, heave, camera rattle, `SFX.kerb` call), `source/src/audio.js` (kerb noise chain + `kerb()`); build clean; headless test: menu load, 1400 physics steps — centreline par 400 steps kerb 0 / car y 0 (max lat 0.88 m, 127 km/h), strip par maxKerb 0.862 @ lat 9.12, peak heave 3.3 cm, 22 steps strip par, wapas line par kerb 0, open world 300 steps kerb 0, 0 console/page errors

## 2026-12-14 — brake light: pedal ke hisaab se chamak, halo aur road par laal pool
- Pehle brake light ek binary switch tha (`br > 0.1` → 3.2, warna 0.7) — halka touch aur full stomp ek jaisa dikhta tha, aur lamp ke aas-paas koi glow nahi tha
- Ab `P.brakeVis` (damp, λ=20) brake pressure se scale hota hai aur lens ki emissive 0.7 se 3.2 tak jaati hai — trail-braking mein pehle halki laal, phir tez; pedal chhodne par ~0.15 s mein wapas
- Do sasta fake light, koi naya real light nahi (search se yahi approach mila): tail bar ke peeche ek additive halo plane (lens ka bloom hawa mein) aur road par ek flat laal pool jo car ke 1.75 m peeche baithta hai — contact shadow ki tarah world space mein, isliye body pitch/roll use tarmac mein nahi dhansaata
- Handbrake bhi brake lights jalata hai (asli car jaisa). Raat (Neo Harbour) mein halo 0.92 / pool 0.60, din mein 0.70 / 0.32 — din ki roshni mein pool bas halka sa dikhta hai
- Rivals aur traffic instanced meshes hain apne material ke saath, unki lights par koi asar nahi; pool sirf tab draw hota hai jab `brakeVis > 0.02`
- `source/src/cars.js` (`GLOW_TEX`, `glowMat`, `buildBrakePool`, halo in `buildCar`), `source/src/game.js` (`P.brakeVis`, pool create/update/reset, `brakePool` getter); build clean; headless test: menu load, 320 physics steps (coast → throttle → hard brake → release), brakeVis 0→1→0, halo max 0.70, pool visible y=0.03, night track halo 0.92 / pool 0.60, 0 console/page errors

## 2026-12-13 (update 2) — weight transfer: brake par aage ka bojh, throttle par peeche ka
- Pehle lateral grip aur turn-in dono constant the — brake dabao ya throttle, car bilkul same tarah mudti thi. Asli car mein brake lagao to wazan front axle par aata hai (front bite, turn-in tez, tail halka) aur throttle par wazan rear par baithta hai (rear grip, stability)
- Ab `aF` (longitudinal accel) se ek damped `P.load` nikalta hai (−0.55…0.55); braking par front grip multiplier 1.16× tak, rear 0.87× tak — matlab trail-braking mein car corner mein ghus kar ghoomti hai aur corner exit par throttle car ko seedha karta hai
- Load `damp(..., 6, dt)` se smooth hai, isliye brake chhodne par 0.2 s mein wapas neutral; handbrake/offroad/handling-level multipliers jaise the waise hi multiply hote hain
- Clean line par asar nahi: baseline build aur naya build dono 133.7 km/h, 220 m, 0 offroad steps — farq sirf grip limit par dikhta hai
- `source/src/game.js` (`P.load`, `frontMul`/`rearMul` in `stepPlayer`) only; build clean; headless test: menu load, 875 physics steps on racing line, 0 console/page errors

## 2026-12-13 — gearshift ab sunai deta hai: shift clack, rpm dip aur lift-off afterfire
- Pehle rpm seedha speed se ek hi sawtooth tha — gear badalne ka koi event nahi, bas pitch ekdum gir jaati thi. Ab chhah-speed box speed se padha jaata hai aur har shift par ek chhota torque cut (~0.13 s) hota hai, isliye note gear ke andar chadhta hai aur upshift par girta hai
- Shift par ek mechanical clack (`SFX.shift`) — bandpass noise burst + low thump; upshift aur downshift ki pitch alag
- Lift-off afterfire: throttle band, speed ratio > 0.42 aur 0.55 s cooldown par ek soft exhaust pop (`SFX.pop`) + dono tailpipes se 0.22 s ka orange flash (smoke pool reuse, naya GPU cost nahi)
- HUD gear (`spd-gear`) ab wahi `P.gear` padhta hai jo audio use karta hai — dash ka number theek us waqt badalta hai jab clack sunai deta hai
- `source/src/audio.js` (naye `shift()` / `pop()`), `source/src/game.js` (gear + shift cut + `exhaustPuff`, P state reset), `source/src/ui.js` (gear readout); build clean; headless test: menu load, 260 steps weave/lift-off (2 shifts, 1 pop) + 700 steps straight (6 shifts, 2 pops, top 89 km/h), HUD gear == P.gear, 0 console/page errors

## 2026-12-12 (update 2) — suspension: body roll karti hai, tyres sadak par tike rehte hain
- Pehle car ka poora group (body + chaar wheels) ek saath roll/pitch karta tha — corner mein tyres bhi ~4-5° lean ho jaate the aur braking mein wheel arch ke saath aage jhukte the. Asli car mein body dive/roll karti hai, tyre ka contact patch flat rehta hai
- Ab har wheel hub body ka roll/pitch exactly cancel karta hai (`pivot.rotation.order = 'ZYX'`, kyunki car group `YXZ` hai) — tyre hamesha road ke perpendicular
- Hub ka arc bhi compensate hota hai (x/y/z) — warna roll/pitch par tyre ~8 cm hawa mein udta ya road mein dhans jaata
- Showroom preview par asar nahi (wahan body tilt 0 hai); rivals/traffic ka look wahi
- `source/src/cars.js` (`animateWheels` + hub base offsets), `source/src/game.js` (pitch/roll pass + `Game.car` getter), build clean; headless test: menu load, 193 countdown + 300 race steps, top 87 km/h, max roll 0.077 rad par body up-vector 0.9963 vs wheel 1.0000, hub error max 3.2 mm, 0 console/page errors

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
