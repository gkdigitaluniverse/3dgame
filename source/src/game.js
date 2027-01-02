/* ============================================================
   GAME — renderer, driving model, camera, traffic, race logic
   ============================================================ */
const Game = (() => {
  let renderer, scene, camera, clock;
  let track = null, trackDef = null, world = null, env = null;
  let player = null, playerSpec = null, perf = null;
  let carGroup = null, carShadow = null, brakePool = null, headPool = null;
  let steerWheel = null;        // cockpit overlay (camMode 1 only)
  let cockpitMirror = null;     // rear-view pane in the cockpit view
  let mirrorCam = null, mirrorRt = null, mirrorFrame = 0;

  let trafficPool = null, rivalPool = null;
  let coins = [], coinInst = null;
  let skidInst = null, skidIdx = 0;
  let particles = [], boostFlames = [];
  let sprayPool = [], sprayT = 0;
  let sparkPool = [];           // wall-contact sparks (additive sprites)
  let vapT = 0;                 // cold-start exhaust vapour timer

  let state = 'boot';           // boot | menu | showroom | countdown | race | paused | finished
  let quality = 2;
  let handlingLevel = 'easy';
  const HANDLING = {
    easy:   { lat: 1.30, speed: 0.86, grip: 1.30 },
    normal: { lat: 1.00, speed: 1.00, grip: 1.00 },
    pro:    { lat: 0.94, speed: 1.10, grip: 0.88 }
  };

  /* ---- tyre temperature, 0..1 ----
     TYRE_COLD is where a car sits on the grid, TYRE_COLD_BASE is the floor it
     cools to when it stands still, TYRE_OPT the top of the working window.
     Grip is full from TYRE_OPT up, so the bar and the handling agree. */
  const TYRE_COLD = 0.32, TYRE_COLD_BASE = 0.40, TYRE_OPT = 0.92;
  let mode = 'race';
  let timeScale = 1;

  /* ---- lap delta ----
     A lap is sampled at SPLIT_N equally spaced points along the centreline.
     The samples of your best lap become the reference, so the HUD can say
     "you are 0.34 s up" at the exact point you are standing, not just when
     the lap ends. 48 points on a ~1 km lap is one every ~20 m. */
  const SPLIT_N = 48;
  let splitBest = null;         // Float32Array(SPLIT_N), -1 = not sampled
  let splitBestTrack = null, bestLapT = 0;

  function clearSplits() {
    splitBest = null; splitBestTrack = null; bestLapT = 0;
  }

  function setSplits(rec) {
    if (!rec || !Array.isArray(rec.s) || rec.s.length !== SPLIT_N || !(rec.t > 0)) { clearSplits(); return; }
    const arr = new Float32Array(SPLIT_N);
    for (let k = 0; k < SPLIT_N; k++) {
      const v = rec.s[k];
      if (!isFinite(v) || v < 0) { clearSplits(); return; }
      arr[k] = v;
    }
    splitBest = arr; splitBestTrack = trackDef ? trackDef.id : null; bestLapT = rec.t;
  }

  const pr = {};                // projection scratch
  const tmpV = new THREE.Vector3();

  const P = {
    pos: new THREE.Vector3(), yaw: 0, vel: new THREE.Vector3(),
    vF: 0, vS: 0, steer: 0, wheelSpin: 0,
    nitro: 100, nitroMax: 100, nitroOn: false,
    lap: 1, lastS: 0, dist: 0, position: 1, racers: 1,
    offroad: false, gravel: 0, slip: 0, shake: 0, boostVis: 0,
    prevVF: 0, pitch: 0, roll: 0, load: 0, brakeHeat: 0, revVis: 0,
    lapTimes: [], lapStart: 0, raceStart: 0, raceTime: 0,
    coinsRun: 0, topSpeed: 0, drifts: 0, crashCd: 0, gates: 0, travel: 0, lapCd: 0,
    gear: 0, shiftT: 0, blipT: 0, shiftCount: 0, popCd: 0, pops: 0, wasThrottle: false,
    rpm: 0, limiter: 0, limT: 0,
    tyreTemp: TYRE_COLD, tyreMul: 1, engTemp: 0,
    kerb: 0, kerbPhase: 0, rearLock: 0, draft: 0, engBrake: 0,
    latG: 0, lonG: 0,
    splitT: null, splitI: -1, splitOn: false, splitFromLine: false,
    delta: 0, deltaOn: false
  };

  const input = { steer: 0, throttle: 0, brake: 0, nitro: false, handbrake: false };
  const hooks = {};

  /* ---------------- showroom ---------------- */
  const showScene = new THREE.Scene();
  const showCam = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
  let showCar = null, showT = 0, showSpin = 0;
  const showGroup = new THREE.Group();

  /* ============================================================
     INIT
     ============================================================ */
  function init(canvas) {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, powerPreference: 'high-performance',
      alpha: false, stencil: false
    });
    renderer.setClearColor(0x05070a, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(62, 1, 0.4, 5000);

    /* rear-view mirror buffer — the cockpit view renders the scene a
       second time from the same eye point, aimed backwards, into this.
       288x96 is 3:1, the pane's own shape, so the picture is never
       squashed, and it is small enough that the extra pass costs a few
       thousand pixels of fill rather than a second full frame. */
    mirrorRt = new THREE.WebGLRenderTarget(288, 96, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat, depthBuffer: true
    });
    mirrorRt.texture.encoding = THREE.sRGBEncoding;
    mirrorCam = new THREE.PerspectiveCamera(34, 3, 0.4, 2600);
    camera.position.set(0, 6, -12);
    clock = new THREE.Clock();

    /* showroom */
    showScene.background = new THREE.Color(0x070a0e);
    showScene.add(showGroup);
    const key = new THREE.DirectionalLight(0xffffff, 1.55); key.position.set(4, 7, 6); showScene.add(key);
    const fill = new THREE.DirectionalLight(0x88b6ff, 0.75); fill.position.set(-6, 3, -4); showScene.add(fill);
    const rim = new THREE.DirectionalLight(0xff7a3c, 1.25); rim.position.set(-2, 2, -8); showScene.add(rim);
    showScene.add(new THREE.HemisphereLight(0x9fc4e8, 0x151a20, 0.45));
    const plat = new THREE.Mesh(
      new THREE.CylinderGeometry(3.3, 3.5, 0.22, 64),
      new THREE.MeshStandardMaterial({ color: 0x151b22, metalness: 0.8, roughness: 0.35 })
    );
    plat.position.y = -0.11;
    showGroup.add(plat);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.35, 0.03, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0xff5a1f, toneMapped: false })
    );
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.01;
    showGroup.add(ring);
    const grid = new THREE.GridHelper(22, 22, 0x2a333d, 0x161d24);
    grid.position.y = -0.23;
    showGroup.add(grid);

    applyEnv(THEMES.coast);
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      const st = new THREE.CanvasTexture(studioEnvCanvas());
      st.mapping = THREE.EquirectangularReflectionMapping;
      st.encoding = THREE.sRGBEncoding;
      showScene.environment = pm.fromEquirectangular(st).texture;
      st.dispose(); pm.dispose();
    } catch (e) { }
    resize();
    window.addEventListener('resize', resize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, quality >= 2 ? 2 : (quality === 1 ? 1.6 : 1.25));
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    showCam.aspect = w / h;
    showCam.updateProjectionMatrix();
  }

  function setQuality(q) {
    quality = q;
    if (!renderer) return;
    renderer.shadowMap.enabled = q > 0;
    if (env && env.sun) {
      env.sun.castShadow = q > 0;
      const S = q >= 2 ? 2048 : (q === 1 ? 1024 : 512);
      env.sun.shadow.mapSize.set(S, S);
      if (env.sun.shadow.map) { env.sun.shadow.map.dispose(); env.sun.shadow.map = null; }
    }
    resize();
  }

  /* ============================================================
     SHOWROOM
     ============================================================ */
  function showroom(carId) {
    state = 'showroom';
    const spec = CAR_BY_ID[carId] || CAR_SPECS[0];
    if (showCar) { showGroup.remove(showCar); disposeObj(showCar); }
    showCar = buildCar(spec, { headlights: false });
    showCar.position.y = 0;
    showCar.add(buildContactShadow(spec, 0.55));
    showGroup.add(showCar);
    showT = 0; showSpin = 0;
    showCam.position.set(0, 2.35, 9.6);
    showCam.lookAt(0, 0.62, 0);
    return spec;
  }

  function disposeObj(o) {
    o.traverse(n => {
      if (n.geometry) n.geometry.dispose();
    });
  }

  function renderShowroom(dt) {
    showT += dt;
    showSpin += dt * 0.30;
    showGroup.rotation.y = showSpin;
    const portrait = window.innerHeight > window.innerWidth;
    const bx = portrait ? 0 : -2.15;
    const by = portrait ? -0.32 : 0;
    showGroup.position.x = damp(showGroup.position.x, bx, 4, dt);
    showGroup.position.y = damp(showGroup.position.y, by, 4, dt);
    showCam.position.x = Math.sin(showT * 0.18) * 1.4;
    showCam.position.y = 2.3 + Math.sin(showT * 0.24) * 0.22;
    showCam.lookAt(0, 0.6, 0);
    renderer.render(showScene, showCam);
  }

  /* ============================================================
     TRACK / RACE SETUP
     ============================================================ */
  function clearScene() {
    if (track) { scene.remove(track.group); track.dispose(); track = null; }
    if (world) { scene.remove(world.group); world.dispose(); world = null; }
    env = null;
    if (carGroup) { scene.remove(carGroup); carGroup = null; }
    if (carShadow) { scene.remove(carShadow); carShadow = null; }
    if (brakePool) { scene.remove(brakePool); brakePool = null; }
    if (headPool) { scene.remove(headPool); headPool = null; }
    if (steerWheel) { scene.remove(steerWheel); disposeCockpitWheel(steerWheel); steerWheel = null; }
    if (cockpitMirror) { scene.remove(cockpitMirror); disposeCockpitMirror(cockpitMirror); cockpitMirror = null; }
    if (trafficPool && trafficPool.lights) for (const m of trafficPool.lights) scene.remove(m);
    if (rivalPool && rivalPool.lightMesh) scene.remove(rivalPool.lightMesh);
    for (const k of ['trafficPool', 'rivalPool', 'coinInst', 'skidInst']) {
      const o = { trafficPool, rivalPool, coinInst, skidInst }[k];
      if (o) { scene.remove(o.mesh || o); }
    }
    trafficPool = rivalPool = coinInst = skidInst = null;
    for (const p of particles) if (p.sprite.parent) scene.remove(p.sprite);
    particles.length = 0;
    for (const p of sparkPool) {
      if (p.sprite.parent) scene.remove(p.sprite);
      p.sprite.material.dispose();
    }
    sparkPool.length = 0;
    sprayPool.length = 0; sprayT = 0; vapT = 0;
    coins.length = 0;
    boostFlames.length = 0;
    while (scene.children.length) scene.remove(scene.children[0]);
  }

  function startRace(trackId, carId, md) {
    mode = md || 'race';
    /* the reference belongs to one circuit — main.js re-loads the saved one */
    clearSplits();
    const def = TRACK_DEFS.find(t => t.id === trackId) || TRACK_DEFS[0];
    trackDef = def;
    playerSpec = CAR_BY_ID[carId] || CAR_SPECS[0];
    perf = carPerf(playerSpec);

    clearScene();
    if (mode === 'open') {
      world = new OpenWorld(quality);
      scene.add(world.build());
      env = world;
      trackDef = { id: 'meridian', name: 'Meridian City', sub: 'Open world · free roam', theme: 'metro',
                   laps: 0, targetTime: 0, targetCoins: 0, reward: 0, width: 18, difficulty: 2 };
      applyEnv(world.theme);
      scene.fog = new THREE.Fog(world.theme.fog, world.theme.fogNear, world.theme.fogFar);
    } else {
      track = new Track(def, quality);
      scene.add(track.build());
      env = track;
      applyEnv(track.theme);
      scene.fog = new THREE.Fog(track.theme.fog, track.theme.fogNear, track.theme.fogFar);
    }
    scene.background = null;

    /* what can stand between the lens and the sun */
    glare.occl.length = 0;
    if (world && world.bMesh) glare.occl.push(world.bMesh);
    if (track && track.mountains) glare.occl.push(track.mountains);
    glare.on = 0; glare.blocked = false; glare.tick = 0;

    /* player car */
    carGroup = buildCar(playerSpec, { headlights: !!env.theme.night });
    carGroup.rotation.order = 'YXZ';
    scene.add(carGroup);

    /* soft contact shadow under the car — keeps it planted on the road
       even when the sun shadow map is soft or switched off */
    carShadow = buildContactShadow(playerSpec);
    scene.add(carShadow);

    /* red pool the brake lights throw on the tarmac (created once, hidden
       until the player actually brakes) */
    brakePool = buildBrakePool(playerSpec);
    scene.add(brakePool);

    /* the wheel in your hands — built once per race, shown only in the
       cockpit view (it is a flat overlay, so it costs one hidden group
       in the other two cameras) */
    steerWheel = buildCockpitWheel(playerSpec);
    scene.add(steerWheel);

    /* the mirror over your shoulder — same deal, one hidden group in the
       other two cameras, and its texture is the buffer made in init() */
    cockpitMirror = buildCockpitMirror(mirrorRt ? mirrorRt.texture : null);
    scene.add(cockpitMirror);

    /* the beam the headlights lay on the tarmac — night tracks only, so a
       day circuit never pays for it */
    if (env.theme.night) {
      headPool = buildHeadPool(playerSpec);
      scene.add(headPool);
    }

    /* boost flames */
    boostFlames.length = 0;
    const flameGeo = new THREE.ConeGeometry(0.16, 1.1, 8, 1, true);
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({
        color: 0x8fd8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false
      }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(s * 0.30, playerSpec.shape.wheelR + 0.03, -playerSpec.shape.len / 2 - 0.5);
      m.scale.set(0.001, 0.001, 0.001);
      m.visible = false;
      carGroup.add(m);
      boostFlames.push(m);
    }

    /* traffic + rivals */
    if (world) { buildOpenTraffic(); buildOpenCoins(); }
    else { buildTraffic(); buildCoins(); }
    buildSkids();

    /* reset physics */
    if (mode === 'open') {
      P.pos.set(0, 0, world.half * 0.72);
      P.yaw = Math.PI;
    } else {
      const s0 = track._at(6);
      P.pos.set(s0.x, 0, s0.z);
      P.yaw = Math.atan2(s0.tx, s0.tz);
    }
    P.vel.set(0, 0, 0);
    P.vF = P.vS = 0; P.steer = 0; P.wheelSpin = 0;
    P.nitro = perf.nitroCap; P.nitroMax = perf.nitroCap; P.nitroOn = false;
    P.lap = 1; P.lastS = 6; P.dist = 6; P.position = 1;
    P.gates = 0; P.travel = 0; P.lapCd = 0;
    P.offroad = false; P.gravel = 0; P.slip = 0; P.shake = 0; P.boostVis = 0;
    P.prevVF = 0; P.pitch = 0; P.roll = 0; P.brakeVis = 0; P.brakeHeat = 0; P.kerb = 0; P.kerbPhase = 0; P.rearLock = 0; P.revVis = 0;
    P.tyreTemp = TYRE_COLD; P.tyreMul = 1; P.engTemp = 0; P.draft = 0; vapT = 0;
    P.latG = 0; P.lonG = 0;
    rivalSndCd = 0; SFX.rivalOff();
    P.lapTimes = []; P.lapStart = 0; P.raceTime = 0;
    P.splitT = new Float32Array(SPLIT_N); P.splitT.fill(-1); P.splitT[0] = 0;
    P.splitI = 0; P.splitOn = true; P.splitFromLine = false;
    P.delta = 0; P.deltaOn = false;
    P.coinsRun = 0; P.topSpeed = 0; P.drifts = 0; P.crashCd = 0;
    P.racers = 1 + (rivalPool ? rivalPool.count : 0);
    resetSkidTrail();

    carGroup.position.copy(P.pos);
    carGroup.rotation.set(0, P.yaw, 0);
    if (carShadow) {
      carShadow.position.set(P.pos.x, 0.02, P.pos.z);
      carShadow.rotation.y = P.yaw;
    }
    if (brakePool) {
      brakePool.visible = false;
      brakePool.material.opacity = 0;
    }
    if (headPool) {
      headPool.visible = false;
      headPool.material.opacity = 0;
    }

    /* camera snap */
    const f = { x: Math.sin(P.yaw), z: Math.cos(P.yaw) };
    camera.position.set(P.pos.x - f.x * 9, 4, P.pos.z - f.z * 9);
    camera.fov = 62; camera.updateProjectionMatrix();
    camera.lookAt(P.pos.x + f.x * 8, 1.2, P.pos.z + f.z * 8);

    input.steer = 0; input.throttle = 0; input.brake = 0; input.nitro = false;
    P.gear = 0; P.shiftT = 0; P.blipT = 0; P.shiftCount = 0; P.popCd = 0; P.pops = 0; P.wasThrottle = false;
    P.rpm = 0; P.limiter = 0; P.limT = 0;
    P.load = 0;
    P.engBrake = 0;
    state = 'countdown';
    P.countdown = 3.9;
    P.cdFlags = {};
    P.goFired = false;
    SFX.engineOff();
    return def;
  }

  function applyEnv(theme) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const cv = envCanvasFor(theme);
      const tex = new THREE.CanvasTexture(cv);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.encoding = THREE.sRGBEncoding;
      const env = pmrem.fromEquirectangular(tex).texture;
      scene.environment = env;
      tex.dispose(); pmrem.dispose();
    } catch (e) { console.warn('env failed', e); }
  }

  /* ---------- traffic ---------- */
  function trafficGeo(kind) {
    const parts = [];
    const bodyC = 0xffffff, dark = 0x0e1216, glassC = 0x1a2530, lightC = 0xfff2cc, tailC = 0xd42a20;
    if (kind === 0) {           // sedan
      parts.push({ geo: BOX(1.86, 0.52, 4.3), matrix: T(0, 0.62, 0), color: bodyC });
      parts.push({ geo: BOX(1.70, 0.46, 2.15), matrix: T(0, 1.08, -0.15), color: glassC });
      parts.push({ geo: BOX(1.74, 0.12, 2.3), matrix: T(0, 1.33, -0.15), color: bodyC });
      parts.push({ geo: BOX(1.90, 0.14, 4.34), matrix: T(0, 0.40, 0), color: dark });
    } else if (kind === 1) {    // hatch
      parts.push({ geo: BOX(1.78, 0.56, 3.6), matrix: T(0, 0.64, 0), color: bodyC });
      parts.push({ geo: BOX(1.62, 0.56, 2.1), matrix: T(0, 1.16, -0.3), color: glassC });
      parts.push({ geo: BOX(1.66, 0.12, 2.2), matrix: T(0, 1.44, -0.3), color: bodyC });
      parts.push({ geo: BOX(1.82, 0.14, 3.64), matrix: T(0, 0.40, 0), color: dark });
    } else {                    // van
      parts.push({ geo: BOX(2.0, 1.1, 5.0), matrix: T(0, 0.95, 0), color: bodyC });
      parts.push({ geo: BOX(1.94, 0.5, 1.1), matrix: T(0, 1.55, 1.75), color: glassC });
      parts.push({ geo: BOX(2.04, 0.14, 5.04), matrix: T(0, 0.42, 0), color: dark });
    }
    /* wheels */
    for (const z of [1.35, -1.35]) for (const s of [1, -1]) {
      const g = CYL(0.34, 0.34, 0.24, 10);
      parts.push({ geo: g, matrix: TRS(s * 0.9, 0.34, z, 0, 0, Math.PI / 2), color: 0x0b0d10 });
    }
    /* lights */
    for (const s of [1, -1]) {
      parts.push({ geo: BOX(0.34, 0.12, 0.06), matrix: T(s * 0.6, 0.72, kind === 2 ? 2.52 : 2.16), color: lightC });
      parts.push({ geo: BOX(0.30, 0.12, 0.06), matrix: T(s * 0.62, 0.76, kind === 2 ? -2.52 : -2.16), color: tailC });
    }
    return mergeParts(parts);
  }

  function rivalGeo() {
    const parts = [];
    parts.push({ geo: BOX(1.94, 0.5, 4.5), matrix: T(0, 0.6, 0), color: 0xffffff });
    parts.push({ geo: BOX(1.6, 0.42, 2.0), matrix: T(0, 1.02, -0.2), color: 0x101820 });
    parts.push({ geo: BOX(1.98, 0.1, 4.54), matrix: T(0, 0.36, 0), color: 0x0d1013 });
    parts.push({ geo: BOX(1.7, 0.06, 0.34), matrix: T(0, 1.28, -2.05), color: 0x1b1f24 });
    for (const z of [1.4, -1.4]) for (const s of [1, -1]) {
      parts.push({ geo: CYL(0.36, 0.36, 0.26, 10), matrix: TRS(s * 0.94, 0.36, z, 0, 0, Math.PI / 2), color: 0x0b0d10 });
    }
    for (const s of [1, -1]) {
      parts.push({ geo: BOX(0.4, 0.1, 0.06), matrix: T(s * 0.62, 0.68, 2.26), color: 0xfff4d6 });
      parts.push({ geo: BOX(0.36, 0.1, 0.06), matrix: T(s * 0.64, 0.7, -2.26), color: 0xff2a1a });
    }
    return mergeParts(parts);
  }

  const TRAFFIC_COLORS = [0xcfd6dd, 0x8d99a6, 0x2d3742, 0xb03a2e, 0x2f5d7c, 0xd9c48c, 0x3f6b4a, 0x6b4a7a, 0xe0e4e8, 0x4a4f57];

  /* ---------- night lamps on the AI cars ----------
     A night street is read by its lights: the red pair of a car ahead, the
     white pair of one coming the other way. The instanced bodies carry
     painted lamp boxes, but paint does not glow — at 200 m an unlit car is a
     slab with two dead rectangles on it. So every AI car gets an additive
     quad pair that rides on the same instance matrix as its body: one extra
     draw call per body type, no per-car light, no render target, and day
     circuits never build it at all. */
  const LAMP_MAT = () => new THREE.MeshBasicMaterial({
    vertexColors: true, blending: THREE.AdditiveBlending, transparent: true,
    opacity: 0.92, depthWrite: false, toneMapped: false,
    /* single-sided on purpose: a headlamp quad must not be readable from
       behind the car (it peeks over the roof at chase-camera height) and a
       tail lamp quad must not glow through the nose — each pair faces only
       the side a real lens faces */
    side: THREE.FrontSide, fog: false
  });

  function carLightGeo(frontZ, backZ, halfW, y) {
    const parts = [];
    for (const s of [1, -1]) {
      /* headlamp: a wide, low wash of warm white at the nose */
      parts.push({ geo: new THREE.PlaneGeometry(0.62, 0.24), matrix: TRS(s * halfW, y, frontZ), color: 0xfff2d8 });
      /* tail lamp: smaller, deeper red, turned to face whoever is behind */
      parts.push({ geo: new THREE.PlaneGeometry(0.52, 0.18), matrix: TRS(s * halfW, y, backZ, 0, Math.PI, 0), color: 0xff2010 });
    }
    return mergeParts(parts);
  }

  function addCarLights(geo, count, night) {
    if (!night) return null;
    const mesh = new THREE.InstancedMesh(geo, LAMP_MAT(), Math.max(1, count));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }

  /* lamp footprints per body: [frontZ, backZ, halfWidth, lampY] */
  const LAMP_SPEC = [[2.16, -2.16, 0.60, 0.72], [1.80, -1.80, 0.58, 0.72], [2.50, -2.50, 0.62, 0.80]];

  /* ---------- rival corner pace ----------
     A rival used to hold one flat speed for the whole lap: a hairpin taken
     as fast as the straight before it, and a tail lamp that never once
     changed. Curvature is read off the spline samples the track already
     stores — the angle between the tangents either side of a sample, per
     metre — then smoothed, taken as a maximum over the next ~30 m (a driver
     lifts before the corner, not in it) and turned into a pace factor. The
     factor is normalised by its harmonic mean, so the time a lap takes and
     therefore the race itself stay exactly as they were. */
  let rivalPace = null;
  const RIVAL_LOOK = 30;
  const LAMP_TINT = new THREE.Color(1, 1, 1);
  function buildRivalPace() {
    const N = track.N, ds = track.length / N;
    const step = Math.max(1, Math.round(8 / ds));
    const k = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - step + N) % N, b = (i + step) % N;
      const dot = track.tx[a] * track.tx[b] + track.tz[a] * track.tz[b];
      k[i] = Math.acos(clamp(dot, -1, 1)) / (2 * step * ds);   /* rad per metre */
    }
    const sm = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let sum = 0;
      for (let j = -2; j <= 2; j++) sum += k[(i + j + N) % N];
      sm[i] = sum / 5;
    }
    const ahead = Math.max(1, Math.round(RIVAL_LOOK / ds));
    const raw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let m = 0;
      for (let j = 0; j <= ahead; j++) { const v = sm[(i + j) % N]; if (v > m) m = v; }
      raw[i] = clamp(1.12 - 29 * m, 0.66, 1.12);
    }
    /* scale the spread down to a believable amount, then pin the harmonic
       mean at exactly 1 so the time a lap takes does not move */
    let inv = 0;
    for (let i = 0; i < N; i++) inv += 1 / raw[i];
    const h = N / inv;
    for (let i = 0; i < N; i++) raw[i] = 1 + (raw[i] / h - 1) * 0.72;
    inv = 0;
    for (let i = 0; i < N; i++) inv += 1 / raw[i];
    const h2 = N / inv;
    for (let i = 0; i < N; i++) raw[i] /= h2;
    rivalPace = raw;
  }

  function buildTraffic() {
    const nT = [7, 10, 13][quality];
    const geos = [trafficGeo(0), trafficGeo(1), trafficGeo(2)];
    const night = !!(env && env.theme && env.theme.night);
    const lampGeos = LAMP_SPEC.map(s => carLightGeo(s[0], s[1], s[2], s[3]));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.42 });
    const counts = [Math.ceil(nT * 0.55), Math.ceil(nT * 0.3), Math.floor(nT * 0.15)];
    trafficPool = { list: [], meshes: [], lights: [] };
    const rnd = mulberry32(99);
    let idx = 0;
    const lanes = [-4.2, -1.4, 1.4, 4.2];
    for (let k = 0; k < 3; k++) {
      const mesh = new THREE.InstancedMesh(geos[k], mat, Math.max(1, counts[k]));
      mesh.castShadow = quality > 1;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      trafficPool.meshes.push(mesh);
      const lmesh = addCarLights(lampGeos[k], counts[k], night);
      if (lmesh) trafficPool.lights.push(lmesh);
      for (let i = 0; i < counts[k]; i++) {
        const s = 120 + rnd() * (track.length - 260);
        trafficPool.list.push({
          kind: k, mesh, lmesh, slot: i,
          s, lat: lanes[Math.floor(rnd() * lanes.length)] + (rnd() - .5) * 0.6,
          speed: 13 + rnd() * 15,
          targetLat: 0, phase: rnd() * 10,
          yaw: 0, x: 0, z: 0, active: true
        });
        mesh.setColorAt(i, new THREE.Color(TRAFFIC_COLORS[Math.floor(rnd() * TRAFFIC_COLORS.length)]));
        idx++;
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    /* rivals */
    const nR = mode === 'race' ? [3, 4, 5][quality] : 0;
    rivalPool = { list: [], mesh: null, count: nR };
    if (nR > 0) {
      const rmesh = new THREE.InstancedMesh(rivalGeo(), mat, nR);
      rmesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      rmesh.castShadow = quality > 1;
      scene.add(rmesh);
      rivalPool.mesh = rmesh;
      /* a rival is a car you are chasing, so its tail lamps are the thing
         you actually see — same quad pair, one more draw call */
      const rlmesh = addCarLights(carLightGeo(2.28, -2.28, 0.64, 0.68), nR,
                                  !!(env && env.theme && env.theme.night));
      rivalPool.lightMesh = rlmesh;
      /* per-instance tint so a braking rival can flare its tail lamps; it
         multiplies the whole quad pair, but the headlamp quad faces forward
         and is back-face culled from behind, so only the tail reads */
      if (rlmesh) for (let i = 0; i < nR; i++) rlmesh.setColorAt(i, LAMP_TINT);
      buildRivalPace();
      const rc = [0xff5a1f, 0x17b8a6, 0xffc93c, 0x2f7fff, 0xff3b8a, 0x9ee83c];
      for (let i = 0; i < nR; i++) {
        const s = 70 + i * 26 + rnd() * 18;
        rivalPool.list.push({
          lmesh: rlmesh,
          s, lat: [-3.0, 0, 3.0][i % 3],
          base: 33 + rnd() * 7 + quality * 1.8, speed: 0, brake: 0,
          targetLat: 0, phase: rnd() * 10, lap: 1, lastS: s, dist: s, name: 'RIVAL ' + (i + 1),
          yaw: 0, x: 0, z: 0, slot: i
        });
        rmesh.setColorAt(i, new THREE.Color(rc[i % rc.length]));
      }
      if (rmesh.instanceColor) rmesh.instanceColor.needsUpdate = true;
    }
  }

  /* ---------- open-world traffic & coins ---------- */
  function buildOpenTraffic() {
    const nT = [10, 15, 20][quality];
    const geos = [trafficGeo(0), trafficGeo(1), trafficGeo(2)];
    const night = !!(env && env.theme && env.theme.night);
    const lampGeos = LAMP_SPEC.map(s => carLightGeo(s[0], s[1], s[2], s[3]));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.42 });
    const counts = [Math.ceil(nT * 0.55), Math.ceil(nT * 0.3), Math.floor(nT * 0.15)];
    trafficPool = { list: [], meshes: [], lights: [], open: true };
    rivalPool = { list: [], mesh: null, count: 0 };
    const rnd = mulberry32(1234);
    for (let k = 0; k < 3; k++) {
      const mesh = new THREE.InstancedMesh(geos[k], mat, Math.max(1, counts[k]));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = quality > 1;
      scene.add(mesh);
      trafficPool.meshes.push(mesh);
      const lmesh = addCarLights(lampGeos[k], counts[k], night);
      if (lmesh) trafficPool.lights.push(lmesh);
      for (let i = 0; i < counts[k]; i++) {
        const rp = world.randomRoadPoint(rnd);
        const dir = rnd() > 0.5 ? 1 : -1;
        trafficPool.list.push({
          kind: k, mesh, lmesh, slot: i, axis: rp.axis,
          fixed: rp.axis === 'z' ? rp.x : rp.z,
          pos: rp.axis === 'z' ? rp.z : rp.x,
          dir, speed: 9 + rnd() * 11, x: rp.x, z: rp.z, yaw: 0
        });
        mesh.setColorAt(i, new THREE.Color(TRAFFIC_COLORS[Math.floor(rnd() * TRAFFIC_COLORS.length)]));
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  function buildOpenCoins() {
    const n = 90;
    const geo = new THREE.CylinderGeometry(0.55, 0.55, 0.10, 16);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffc247, metalness: 1.0, roughness: 0.22,
      emissive: 0xffa000, emissiveIntensity: 0.55
    });
    coinInst = new THREE.InstancedMesh(geo, mat, n);
    coinInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(coinInst);
    const rnd = mulberry32(555);
    coins.length = 0;
    for (let i = 0; i < n; i++) {
      const rp = world.randomRoadPoint(rnd);
      coins.push({ s: 0, lat: 0, x: rp.x, z: rp.z, taken: false, spin: rnd() * TAU });
    }
    updateCoinMatrices();
  }

  /* ---------- coins ---------- */
  function buildCoins() {
    const n = Math.round(track.length / 34);
    const geo = new THREE.CylinderGeometry(0.55, 0.55, 0.10, 16);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffc247, metalness: 1.0, roughness: 0.22,
      emissive: 0xffa000, emissiveIntensity: 0.55
    });
    coinInst = new THREE.InstancedMesh(geo, mat, n);
    coinInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(coinInst);
    const rnd = mulberry32(31);
    coins.length = 0;
    for (let i = 0; i < n; i++) {
      const s = 90 + i * (track.length - 140) / n;
      const lat = [-4.2, -1.4, 1.4, 4.2][Math.floor(rnd() * 4)];
      const p = track._at(s);
      coins.push({ s, lat, x: p.x + p.nx * lat, z: p.z + p.nz * lat, taken: false, spin: rnd() * TAU });
    }
    updateCoinMatrices();
  }

  function updateCoinMatrices() {
    if (!coinInst) return;
    let k = 0;
    for (const c of coins) {
      if (c.taken) { coinInst.setMatrixAt(k++, TRS(0, -50, 0, 0, 0, 0, 0.001, 0.001, 0.001)); continue; }
      coinInst.setMatrixAt(k++, TRS(c.x, 1.05 + Math.sin(c.spin) * 0.10, c.z, 0, c.spin, 0));
    }
    coinInst.count = k;
    coinInst.instanceMatrix.needsUpdate = true;
  }

  /* ---------- skid marks ---------- */
  function buildSkids() {
    const g = new THREE.PlaneGeometry(0.34, 0.9);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ color: 0x0b0d10, transparent: true, opacity: 0.32, depthWrite: false });
    skidInst = new THREE.InstancedMesh(g, m, SKID_POOL);
    skidInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    skidInst.frustumCulled = false;
    scene.add(skidInst);
    for (let i = 0; i < SKID_POOL; i++) skidInst.setMatrixAt(i, TRS(0, -60, 0, 0, 0, 0, 0.001, 0.001, 0.001));
    skidInst.instanceMatrix.needsUpdate = true;
    skidIdx = 0;
    resetSkidTrail();
  }

  function addSkid(x, z, yaw, len = 0.9) {
    if (!skidInst) return;
    skidInst.setMatrixAt(skidIdx, TRS(x, 0.06, z, 0, yaw, 0, 1, 1, clamp(len / 0.9, 0.6, 2.4)));
    skidIdx = (skidIdx + 1) % SKID_POOL;
    skidInst.instanceMatrix.needsUpdate = true;
  }

  /* rear tyre marks: one strip per wheel, spaced by distance so mark density
     does not change with frame rate */
  const SKID_POOL = 460;
  const SKID_STEP = 0.34;
  let skidLx = 0, skidLz = 0, skidRx = 0, skidRz = 0, skidOn = false;

  function resetSkidTrail() { skidOn = false; }

  function laySkidPair(lx, lz, rx, rz) {
    if (!skidOn) {
      skidLx = lx; skidLz = lz; skidRx = rx; skidRz = rz; skidOn = true;
      return;
    }
    const dx = lx - skidLx, dz = lz - skidLz;
    const d = Math.hypot(dx, dz);
    if (d < SKID_STEP) return;
    const yaw = Math.atan2(dx, dz);            /* follow the slide, not the body */
    const len = Math.min(d * 1.15, 1.6);
    addSkid((lx + skidLx) / 2, (lz + skidLz) / 2, yaw, len);
    addSkid((rx + skidRx) / 2, (rz + skidRz) / 2, yaw, len);
    skidLx = lx; skidLz = lz; skidRx = rx; skidRz = rz;
  }

  /* rear tyre contact patch in world space (side: -1 left, +1 right) */
  function rearPatch(side, fwdX, fwdZ, rgtX, rgtZ) {
    const s = playerSpec.shape;
    const lx = side * (s.wid * 0.5 + 0.055), lz = -s.len * 0.295;
    return [P.pos.x + rgtX * lx + fwdX * lz, P.pos.z + rgtZ * lx + fwdZ * lz];
  }

  /* ---------- particles ---------- */
  const smokeTex = (() => {
    let t = null;
    return () => t || (t = makeTex(64, 64, (x, w, h) => {
      const g = x.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,.75)');
      g.addColorStop(.5, 'rgba(255,255,255,.28)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    }, { clamp: true }));
  })();

  function spawnSmoke(x, z, color = 0xdddddd, size = 1.6, life = 0.8, vy = 0.9, vx = 0, vz = 0, op = 0.55) {
    if (particles.length > 70) return;
    const m = new THREE.SpriteMaterial({
      map: smokeTex(), color, transparent: true, opacity: op,
      depthWrite: false, blending: THREE.NormalBlending
    });
    const sp = new THREE.Sprite(m);
    sp.position.set(x, 0.5, z);
    sp.scale.set(size, size, 1);
    scene.add(sp);
    particles.push({ sprite: sp, life, max: life, vy, size, vx, vz, op });
  }

  /* exhaust afterfire — a short orange flash out of both tailpipes; reuses
     the smoke pool, so it costs nothing new on the GPU */
  function exhaustPuff(fwdX, fwdZ, rgtX, rgtZ, power = 1) {
    for (const s of [1, -1]) {
      spawnSmoke(P.pos.x - fwdX * 2.15 + rgtX * 0.34 * s,
                 P.pos.z - fwdZ * 2.15 + rgtZ * 0.34 * s,
                 0xff7a2a, 0.55 * power, 0.22, 0.55, -fwdX * 1.2, -fwdZ * 1.2);
    }
  }

  /* ---------- cold-start exhaust vapour ----------
     A stone-cold engine steams a little at the tailpipes until it is up to
     temperature — the same warm-up the tyres already have. Only the first
     few seconds of a race: the puffs thin out as P.engTemp climbs, and the
     same number lifts the idle (fast idle) in stepPlayer. */
  function coldVapour(dt, spd) {
    const cold = 1 - clamp(P.engTemp / 0.75, 0, 1);
    if (cold <= 0.02 || spd > 9) { vapT = 0; return; }
    vapT += dt;
    if (vapT < 0.11) return;
    vapT = 0;
    const fwdX = Math.sin(P.yaw), fwdZ = Math.cos(P.yaw);
    const rgtX = Math.cos(P.yaw), rgtZ = -Math.sin(P.yaw);
    for (const s of [1, -1]) {
      spawnSmoke(P.pos.x - fwdX * 2.5 + rgtX * 0.34 * s,
                 P.pos.z - fwdZ * 2.5 + rgtZ * 0.34 * s,
                 0xeef5fd, 0.50 + 0.40 * cold, 0.9, 0.9,
                 P.vel.x * 0.25 - fwdX * 0.8, P.vel.z * 0.25 - fwdZ * 0.8,
                 0.46 * cold);
    }
  }

  /* ---------- wet-track tyre spray ----------
     Neo Harbour's asphalt is wet, so a car at speed peels a rooster tail of
     fine mist off its rear tyres: the water film is flung off at the tread's
     own surface speed, keeps a slice of the car's momentum, then drags out in
     the air. It is its own small pool, separate from the drift smoke — mist is
     thinner, cooler and gone in half a second, so it reads as water and not
     as burnt rubber. Only a wet theme emits it, and only above ~50 km/h;
     below that the tyre just pushes the water aside. */
  function spawnSpray(x, z, fwdX, fwdZ, rgtX, rgtZ, side, power) {
    if (sprayPool.length > 30) return;
    const m = new THREE.SpriteMaterial({
      map: smokeTex(), color: 0xc9dcea, transparent: true, opacity: 0.24,
      depthWrite: false, blending: THREE.NormalBlending
    });
    const sp = new THREE.Sprite(m);
    sp.position.set(x, 0.22 + Math.random() * 0.16, z);
    const size = 0.5 + power * 0.5 + Math.random() * 0.2;
    sp.scale.set(size, size, 1);
    scene.add(sp);
    const life = 0.48 + Math.random() * 0.2;
    /* thrown backwards off the tread and a little outwards, plus part of the
       car's own travel — that mix is what leaves the tail hanging behind the
       bumper instead of staying under it */
    const carry = 0.30 + power * 0.18;
    sprayPool.push({
      sprite: sp, life, max: life, size,
      vx: P.vel.x * carry - fwdX * (2.5 + power * 4.5) + rgtX * side * (0.5 + Math.random() * 0.9),
      vz: P.vel.z * carry - fwdZ * (2.5 + power * 4.5) + rgtZ * side * (0.5 + Math.random() * 0.9),
      vy: 0.9 + power * 1.1
    });
  }

  function updateSpray(dt) {
    /* droplets shed speed far faster than smoke — water is heavy */
    const drag = Math.pow(0.02, dt);
    for (let i = sprayPool.length - 1; i >= 0; i--) {
      const p = sprayPool[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.sprite); p.sprite.material.dispose();
        sprayPool.splice(i, 1); continue;
      }
      const t = 1 - p.life / p.max;
      p.vx *= drag; p.vz *= drag;
      p.vy = damp(p.vy, 0.1, 2.4, dt);
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.material.opacity = 0.24 * (1 - t) * (1 - t);
      const s = p.size * (1 + t * 1.1);
      p.sprite.scale.set(s, s, 1);
    }
  }

  /* ---------- wall-contact sparks ----------
     A car that touches a steel barrier at speed does not just bounce: the
     panel edge scrapes and chips of hot metal fly off along the wall and
     back along the car. They are tiny, additive, they fall under gravity
     and cool from white-hot to dull red inside about a third of a second —
     so the burst reads as an impact, not as a firework. Only the wall
     emits them; a car-to-car bump is soft bodywork and stays dust-only. */
  const sparkTex = (() => {
    let t = null;
    return () => t || (t = makeTex(32, 32, (x, w, h) => {
      const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(.3, 'rgba(255,226,160,.95)');
      g.addColorStop(1, 'rgba(255,130,20,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    }, { clamp: true }));
  })();

  function spawnSparks(x, y, z, nx, nz, power) {
    const n = Math.round(5 + power * 12);
    for (let i = 0; i < n; i++) {
      if (sparkPool.length >= 56) return;
      const m = new THREE.SpriteMaterial({
        map: sparkTex(), color: 0xffe8c0, transparent: true, opacity: 1,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
      });
      const sp = new THREE.Sprite(m);
      sp.position.set(x, y + (Math.random() - .5) * 0.25, z);
      const size = 0.07 + Math.random() * 0.10;
      sp.scale.set(size, size, 1);
      scene.add(sp);
      /* out along the wall normal, a slice of the car's own momentum (the
         chips keep some of the speed they were scraped off at), and a
         spread so no two fly the same line */
      const out = (1.5 + Math.random() * 5.5) * (0.45 + power);
      const life = 0.20 + Math.random() * 0.28;
      sparkPool.push({
        sprite: sp, life, max: life, size,
        vx: nx * out + P.vel.x * 0.30 + (Math.random() - .5) * 3.5,
        vz: nz * out + P.vel.z * 0.30 + (Math.random() - .5) * 3.5,
        vy: 1.0 + Math.random() * 4.0
      });
    }
  }

  function updateSparks(dt) {
    const drag = Math.pow(0.30, dt);
    for (let i = sparkPool.length - 1; i >= 0; i--) {
      const p = sparkPool[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.sprite); p.sprite.material.dispose();
        sparkPool.splice(i, 1); continue;
      }
      const t = 1 - p.life / p.max;
      p.vy -= 14 * dt;                       /* a chip of metal falls, it does not float */
      p.vx *= drag; p.vz *= drag;
      const pos = p.sprite.position;
      pos.x += p.vx * dt; pos.z += p.vz * dt; pos.y += p.vy * dt;
      if (pos.y < 0.03) {                    /* hits the tarmac and skips once */
        pos.y = 0.03; p.vy = -p.vy * 0.32; p.vx *= 0.55; p.vz *= 0.55;
      }
      p.sprite.material.color.setRGB(1, 0.90 - 0.55 * t, 0.75 - 0.65 * t);
      p.sprite.material.opacity = 1 - t * t;
      const s = p.size * (1 - 0.55 * t);
      p.sprite.scale.set(s, s, 1);
    }
  }

  function updateParticles(dt) {
    /* puffs carry the momentum they were born with, then drag out — so drift
       smoke trails behind the car instead of hovering over it */
    const drag = Math.pow(0.06, dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.sprite); p.sprite.material.dispose();
        particles.splice(i, 1); continue;
      }
      const t = 1 - p.life / p.max;
      p.vx *= drag; p.vz *= drag;
      p.vy = damp(p.vy, 0.3, 1.1, dt);
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.material.opacity = (p.op === undefined ? 0.55 : p.op) * (1 - t);
      const s = p.size * (1 + t * 1.8);
      p.sprite.scale.set(s, s, 1);
    }
  }

  /* ============================================================
     PHYSICS
     ============================================================ */
  function stepPlayer(dt) {
    const fwdX = Math.sin(P.yaw), fwdZ = Math.cos(P.yaw);
    const rgtX = Math.cos(P.yaw), rgtZ = -Math.sin(P.yaw);

    /* decompose velocity */
    let vF = P.vel.x * fwdX + P.vel.z * fwdZ;
    let vS = P.vel.x * rgtX + P.vel.z * rgtZ;

    const nitroWant = input.nitro && P.nitro > 1.5;
    P.nitroOn = nitroWant;
    const offroad = P.offroad;

    const hand = HANDLING[handlingLevel] || HANDLING.normal;

    /* ---- slipstream ----
       A car sitting in another car's wake sees less air: the low-pressure
       bubble behind a rival cuts drag, so the tow is strongest directly
       behind it and dies off with distance and with sideways offset. Only
       rivals count — traffic is too slow to leave a wake worth having, and
       an open-world run has none at all. The 0.30 in the acceleration line
       below is the share of the aero drag the wake takes away at full
       strength, so the tow is a drag cut and never free engine power. */
    let draftT = 0;
    if (rivalPool && rivalPool.list.length && Math.abs(vF) > perf.maxSpeed * 0.30) {
      for (const r of rivalPool.list) {
        const dx = r.x - P.pos.x, dz = r.z - P.pos.z;
        const ahead = dx * fwdX + dz * fwdZ;
        if (ahead < 3 || ahead > 26) continue;
        const lat = Math.abs(dx * rgtX + dz * rgtZ);
        if (lat > 2.4) continue;
        const st = (1 - (ahead - 3) / 23) * (1 - lat / 2.4);
        if (st > draftT) draftT = st;
      }
    }
    /* builds quickly as the nose enters the wake, bleeds off slowly when it
       pulls out, so the tow does not flicker at the edge of the bubble */
    P.draft = damp(P.draft || 0, draftT, draftT > (P.draft || 0) ? 6 : 2.2, dt);
    const draft = P.draft;

    const maxS = perf.maxSpeed * hand.speed * (nitroWant ? perf.nitroMul : 1) * (offroad ? 0.60 : 1) *
                 (1 + 0.035 * draft);

    /* ---- tyre temperature ----
       A cold tyre is a greasy tyre. Sliding the tread and pushing air past
       it puts heat in, standing still lets it out again, so the first lap is
       a warm-up: lateral grip and braking sit a few per cent low until the
       tyres are up to temperature. The HUD reads the same number. */
    const spd = Math.abs(vF);
    /* speed through the tread heats it, a sliding tread heats it faster,
       and standing still is the only thing that lets it cool right down */
    const tyreWork = clamp(Math.abs(vS) * 0.25 + spd / perf.maxSpeed, 0, 1);
    P.tyreTemp = damp(P.tyreTemp, TYRE_COLD_BASE + (1 - TYRE_COLD_BASE) * tyreWork, 0.10, dt);
    /* full grip from the working window up; ~8% down when stone cold */
    P.tyreMul = 0.88 + 0.12 * clamp(P.tyreTemp / TYRE_OPT, 0, 1);
    const tyreMul = P.tyreMul;

    /* engine warm-up: idling warms it slowly, load warms it fast. This is
       what makes the start of a race a cold start — fast idle and a little
       exhaust vapour until P.engTemp reaches 1 (about 10 s of driving) */
    P.engTemp = Math.min(1, P.engTemp + dt * (0.028 + 0.075 * clamp(input.throttle, 0, 1) * (0.4 + spd / perf.maxSpeed)));
    coldVapour(dt, spd);

    const th = clamp(input.throttle, 0, 1);
    const br = clamp(input.brake, 0, 1);

    /* ---- brake heat + fade ----
       A rotor is a heat sink, not a switch: the pads turn kinetic energy into
       temperature, so heat builds with pedal x speed^2 and only bleeds away
       with airflow. That is why one dab at 60 km/h does nothing and three
       hard stops from top speed leave the wheels glowing. The fronts do most
       of the work, so they light first and cool last.
       It is worked out here, before the brake force, because a rotor that is
       too hot stops biting: the pads out-gas and the fluid boils, so pedal
       pressure turns into fade instead of deceleration. Reading the heat a
       step later would make the fade arrive a frame behind the glow. */
    const brakeAmt = clamp(br + (input.handbrake ? 1 : 0), 0, 1);
    const braking = brakeAmt > 0.05 && vF > 0.5;
    const energy = clamp((spd - 4) / (perf.maxSpeed * 0.62), 0, 1);
    const heatIn = (braking ? brakeAmt : 0) * Math.pow(energy, 1.4) * 1.3;
    const airflow = 0.05 + 0.13 * clamp(spd / perf.maxSpeed, 0, 1.2);
    P.brakeHeat = clamp((P.brakeHeat || 0) + dt * (heatIn - airflow * (P.brakeHeat || 0)), 0, 1);
    /* pedal bite: untouched while the discs are cool, then a squared fall-off
       to 30% down at full orange — braking from top speed twice in a row
       costs you the second stop until the air has taken the heat back */
    const fade = 1 - 0.30 * P.brakeHeat * P.brakeHeat;

    /* ---- launch wheelspin ----
       A full-throttle start on cold rubber spins the driven tyres before
       they bite: below the working window the tread cannot put the torque
       down, so the rears turn faster than the road, smoke, and the car
       leaves a short black pair instead of driving away cleanly. The spin
       is read off the same cold-tyre number the grip already uses
       (P.tyreTemp), so a warmed-up car, a part-throttle getaway or a
       rolling start never spins at all. Worked out before the drive force,
       because a spinning tyre also pushes the car less. */
    const spinCap = perf.maxSpeed * 0.20;
    const spinT = (th > 0.55 && vF >= -0.5 && !offroad && spd < spinCap)
      ? clamp(th * Math.pow(1 - spd / spinCap, 1.2) * (1 - P.tyreTemp) * 2.0, 0, 1) : 0;
    P.wheelSpin = damp(P.wheelSpin || 0, spinT, spinT > (P.wheelSpin || 0) ? 18 : 7, dt);
    const wheelSpin = P.wheelSpin;

    /* longitudinal */
    let aF = 0;
    if (th > 0.02) {
      const t = clamp(vF / maxS, 0, 1);
      /* in a tow the air is thinner: the slipstream is felt as the aero
         drag fall-off softening, not as free engine power */
      aF += perf.accel * hand.speed * th * (1 - 0.70 * Math.pow(t, 1.8) * (1 - 0.30 * draft)) *
            (nitroWant ? 1.45 : 1) * (offroad ? 0.55 : 1) * (1 - 0.25 * wheelSpin);
    }
    if (br > 0.02) {
      if (vF > 0.6) aF -= 22 * br * tyreMul * fade;
      else aF -= 7 * br;
    }
    /* ---- engine braking: the gearbox is the brake ----
       Off both pedals the engine is still coupled to the wheels, and how
       hard it drags depends on where the box is: a low gear at high revs
       (P.rpm near the redline) slows the car like a light brake, while top
       gear at the same speed barely does anything. The factor is centred on
       1.0 at the mean rpm over the six gears, so the average coast-down is
       the same as before — what changes is that lifting off just before an
       upshift now bites, and lifting off in top gear carries you further. */
    if (th <= 0.02 && br <= 0.02) {
      P.engBrake = 0.5 + 0.85 * clamp(P.rpm || 0.18, 0, 1);
      aF -= vF * 0.62 * P.engBrake;
    } else {
      P.engBrake = 0;
    }
    if (input.handbrake) aF -= vF * 1.2;

    /* ---- longitudinal load transfer ----
       braking throws the weight onto the front axle, throttle squats it
       onto the rear. Front load sharpens turn-in, rear load adds rear
       grip — that difference is what makes trail-braking into a corner
       and picking the throttle up on exit feel like two different cars. */
    const loadT = clamp(-aF / 22, -0.55, 0.55);
    P.load = damp(P.load, loadT, 6, dt);
    const frontMul = 1 + 0.16 * P.load;     /* brakes on → more bite */
    const rearMul = 1 - 0.13 * P.load;      /* brakes on → looser tail */

    vF += aF * dt;
    if (vF > maxS) vF = lerp(vF, maxS, 1 - Math.exp(-8 * dt));
    if (vF < -10) vF = -10;

    /* ---- steering: lateral-grip limited ---- */
    P.steer = damp(P.steer, clamp(input.steer, -1, 1), 9, dt);
    /* rumble strip is a ribbed ridge: the tyre skips over it instead of
       biting, so lateral grip and drive both drop a little while on it */
    const kerbMul = 1 - 0.10 * P.kerb;
    const maxLat = perf.maxLat * hand.lat * kerbMul * tyreMul * (input.handbrake ? 0.62 : 1) * (offroad ? 0.62 : 1);
    const blend = clamp(spd / 7, 0, 1);
    const demand = P.steer * maxLat * frontMul * (1 - 0.10 * clamp(spd / perf.maxSpeed, 0, 1));
    let yawRate = (demand / Math.max(spd, 4.5)) * blend;
    if (vF < -0.3) yawRate = -yawRate;
    if (input.handbrake) yawRate *= 1.30;
    /* the camera reads this to lead into a corner (see updateCamera) */
    P.yawRate = yawRate;
    P.yaw -= yawRate * dt;

    /* ---- g-meter ----
       The two forces a driver feels, straight off this step: lateral g is
       the centripetal pull of the yaw rate at the current speed (v × yawRate,
       signed to the driver's right — steer right is positive yawRate here),
       longitudinal g is the drive/brake force aF over gravity. Both are
       damped because one step's value is spiky — the HUD ball reads these, not the steering
       input, so a wheelspin launch or a cold-tyre brake shows up as the
       force actually reaching the road. */
    P.latG = damp(P.latG || 0, (vF * yawRate) / 9.81, 12, dt);
    P.lonG = damp(P.lonG || 0, aF / 9.81, 12, dt);

    /* lateral grip */
    const gripK = perf.grip * hand.grip * rearMul * kerbMul * tyreMul * (input.handbrake ? 0.32 : 1) * (offroad ? 0.55 : 1);
    vS *= Math.exp(-gripK * 9 * dt);

    /* recompose */
    P.vel.x = fwdX * vF + rgtX * vS;
    P.vel.z = fwdZ * vF + rgtZ * vS;
    P.pos.x += P.vel.x * dt;
    P.pos.z += P.vel.z * dt;

    P.slip = Math.min(1, Math.abs(vS) / (Math.abs(vF) * 0.55 + 3.5));
    P.vS = vS;
    P.vF = vF;

    /* nitro tank */
    if (nitroWant) P.nitro = Math.max(0, P.nitro - 27 * dt);
    else P.nitro = Math.min(P.nitroMax, P.nitro + 4.2 * dt);
    if (P.nitro <= 0) P.nitroOn = false;

    /* ---- world / track constraints ---- */
    if (track) {
      track.project(P.pos.x, P.pos.z, pr);
      P.offroad = Math.abs(pr.lat) > track.halfW + 0.7;
      const lim = track.halfW + 3.85;
      if (Math.abs(pr.lat) > lim) {
        const over = Math.abs(pr.lat) - lim;
        const sgn = Math.sign(pr.lat);
        P.pos.x -= pr.nx * sgn * over;
        P.pos.z -= pr.nz * sgn * over;
        const vn = P.vel.x * pr.nx + P.vel.z * pr.nz;
        if (vn * sgn > 0) {
          P.vel.x -= pr.nx * vn * 1.45;
          P.vel.z -= pr.nz * vn * 1.45;
          P.vel.multiplyScalar(0.78);
          /* the barrier sits on the outside of the car, so the contact
             point is half a body-width off the centreline, at bumper
             height; the outward normal is the track normal times sgn */
          wallHit(Math.abs(vn), P.pos.x + pr.nx * sgn * 1.02, P.pos.z + pr.nz * sgn * 1.02,
                  pr.nx * sgn, pr.nz * sgn);
        }
      }
      const s = pr.s;
      const dS = s - P.lastS;
      P.lapCd = Math.max(0, (P.lapCd || 0) - dt);
      if (dS < -track.length * 0.5 && vF > 0.5 && P.lapCd <= 0) {
        P.lap++;
        P.lapCd = 5;
        const t = P.raceTime - P.lapStart;
        P.lapTimes.push(t);
        /* the finished lap can become the reference only if it was sampled
           from the line — lap 1 starts 6 m behind it, so it never qualifies */
        if (P.splitOn && P.splitT && P.splitFromLine) {
          let full = true;
          for (let k = 0; k < SPLIT_N; k++) if (P.splitT[k] < 0) { full = false; break; }
          if (full && (!splitBest || t < bestLapT)) {
            splitBest = Float32Array.from(P.splitT);
            splitBestTrack = trackDef ? trackDef.id : null;
            bestLapT = t;
          }
        }
        P.lapStart = P.raceTime;
        /* start sampling the next lap from the line */
        P.splitT.fill(-1);
        P.splitT[0] = 0; P.splitI = 0; P.splitOn = true; P.splitFromLine = true;
        P.delta = 0; P.deltaOn = false;
        if (hooks.onLap) hooks.onLap(P.lap, t);
        if (mode === 'race' && P.lap > trackDef.laps) { finish(); return; }
      }
      P.lastS = s;
      P.dist = (P.lap - 1) * track.length + s;

      /* ---- lap delta ----
         fill every split we passed since the last step, then compare the
         running lap clock against the best lap interpolated at this exact s */
      if (P.splitOn && P.splitT) {
        const frac = s / track.length * SPLIT_N;
        const si = Math.min(SPLIT_N - 1, Math.max(0, Math.floor(frac)));
        const tNow = P.raceTime - P.lapStart;
        if (si > P.splitI) {
          for (let k = P.splitI + 1; k <= si; k++) P.splitT[k] = tNow;
          P.splitI = si;
        }
        if (splitBest && splitBestTrack === trackDef.id) {
          const f = Math.min(SPLIT_N - 1.0001, frac);
          const i0 = Math.max(0, Math.floor(f));
          const i1 = Math.min(SPLIT_N - 1, i0 + 1);
          const a = splitBest[i0], b = splitBest[i1];
          if (a >= 0 && b >= 0) {
            P.delta = tNow - (a + (b - a) * (f - i0));
            P.deltaOn = true;
          } else { P.deltaOn = false; }
        } else { P.deltaOn = false; }
      } else { P.deltaOn = false; }

      /* ---- kerb ----
         track.js lays the rumble strips from halfW to halfW+0.9, and the
         shoulder takes over past halfW+0.7 — so the strip is felt from
         0.20 m out and fades again by 0.92 m. Below walking pace there is
         nothing to rattle. */
      const outK = Math.abs(pr.lat) - track.halfW;
      const kerbT = clamp(Math.min(outK / 0.20, (0.92 - outK) / 0.22), 0, 1) *
                    clamp(Math.abs(vF) / 5, 0, 1);
      /* a tyre reaches the strip and hits it in one frame, so the onset is
         fast (λ=45) and the release slow (λ=9) — the hit reads as an impact
         and the rattle dies away as the car climbs back onto the asphalt */
      P.kerb = damp(P.kerb, kerbT, kerbT > P.kerb ? 45 : 9, dt);
    } else if (world) {
      const before = Math.abs(P.vF);
      const hitB = world.resolve(P.pos, 1.15);
      if (hitB) {
        P.vel.multiplyScalar(0.28);
        P.vF *= 0.28;
        P.shake = Math.min(1, before / 22);
        if (P.crashCd <= 0) {
          P.crashCd = 0.55;
          SFX.crash(clamp(before / 26, 0.3, 1));
          if (hooks.onCrash) hooks.onCrash(before);
        }
      }
      P.offroad = !world.onRoad(P.pos.x, P.pos.z);
      P.travel += Math.hypot(P.vel.x, P.vel.z) * dt;
      P.dist = P.travel;
    }

    /* ---- coins ---- */
    for (const c of coins) {
      if (c.taken) continue;
      const dx = c.x - P.pos.x, dz = c.z - P.pos.z;
      if (dx * dx + dz * dz < 9) {
        c.taken = true;
        P.coinsRun++;
        P.nitro = Math.min(P.nitroMax, P.nitro + 13);
        SFX.coin();
        if (hooks.onCoin) hooks.onCoin(P.coinsRun);
      }
    }
    updateCoinMatrices();

    /* ---- checkpoint gates (open world) ---- */
    if (world) {
      for (const gt of world.gates) {
        if (gt.taken) continue;
        const dx = gt.x - P.pos.x, dz = gt.z - P.pos.z;
        if (dx * dx + dz * dz < 46) {
          gt.taken = true;
          P.gates++;
          P.nitro = Math.min(P.nitroMax, P.nitro + 20);
          SFX.coin();
          if (hooks.onGate) hooks.onGate(P.gates, world.gates.length);
          if (P.gates >= world.gates.length) { finishOpen(); return; }
        }
      }
    }

    /* ---- collisions with traffic / rivals ---- */
    if (P.crashCd > 0) P.crashCd -= dt;
    for (const t of trafficPool.list) {
      const dx = t.x - P.pos.x, dz = t.z - P.pos.z;
      if (dx * dx + dz * dz < 7.2) collideWith(t);
    }
    if (rivalPool) for (const r of rivalPool.list) {
      const dx = r.x - P.pos.x, dz = r.z - P.pos.z;
      if (dx * dx + dz * dz < 7.2) collideWith(r);
    }

    /* ---- visuals ---- */
    P.prevVF = P.prevVF || vF;
    const longA = (vF - P.prevVF) / Math.max(dt, 0.0001);
    P.prevVF = vF;
    P.pitch = damp(P.pitch, clamp(-longA * 0.0045, -0.07, 0.07), 8, dt);
    const latA = vF * yawRate;
    P.roll = damp(P.roll, clamp(-latA * 0.0075, -0.10, 0.10), 8, dt);

    /* kerb heave: the wheels ride up over the ribs, so the whole car
       rattles vertically — the contact shadow stays flat on the road */
    P.kerbPhase += dt * (26 + spd * 1.4);
    const heave = Math.sin(P.kerbPhase) * 0.045 * P.kerb * clamp(spd / 8, 0, 1);
    carGroup.position.set(P.pos.x, heave, P.pos.z);
    carGroup.rotation.set(P.pitch, P.yaw, P.roll);

    /* contact shadow: flat on the road, yawed with the car, breathing
       with body pitch and thinning as the body rolls onto one side */
    if (carShadow) {
      const shp = playerSpec.shape;
      carShadow.position.set(P.pos.x, 0.02, P.pos.z);
      carShadow.rotation.y = P.yaw;
      const lift = Math.abs(P.pitch) * 0.6;
      carShadow.scale.x = shp.wid * (1.30 + lift * 0.30);
      carShadow.scale.z = shp.len * (1.14 + lift * 0.22);
      carShadow.material.opacity = carShadow.userData.baseOpacity - Math.min(0.18, Math.abs(P.roll) * 1.2);
    }

    /* wheel spin */
    const wheelOmega = vF / playerSpec.shape.wheelR;
    const spin = wheelOmega * dt;
    const visSteer = P.steer * perf.steerMax * (1 / (1 + spd * 0.10));
    /* handbrake: the cable grabs the rear wheels only. They lock and
       slide, while the fronts keep rolling at road speed — a locked tyre
       is not turning, so its spokes stand still and its blur dies. Only
       above walking pace; a parked car with the handbrake on is simply
       standing still */
    P.rearLock = damp(P.rearLock, (input.handbrake && spd > 1.5) ? 1 : 0, 26, dt);
    animateWheels(carGroup, spin, -visSteer, P.pitch, P.roll, wheelOmega, P.rearLock, wheelSpin * 28 * dt);

    /* brake lights: the lens brightens with pedal pressure (not a binary
       on/off), blooms into a soft halo, and throws a red pool on the road
       behind the car. The handbrake lights them too, as on a real car.
       brakeAmt / braking come from the brake-heat block up in the physics,
       so the lamps, the glow and the fade all read one pedal value. */
    P.brakeVis = damp(P.brakeVis || 0, braking ? 1 : 0, 20, dt);
    const bv = P.brakeVis;
    const u = carGroup.userData;
    const night = !!env.theme.night;
    u.tailMat.emissiveIntensity = 0.7 + 2.5 * bv * (0.62 + 0.38 * brakeAmt);
    if (u.tailGlow) u.tailGlow.material.opacity = bv * (night ? 0.92 : 0.70);
    u.headMat.emissiveIntensity = night ? 2.4 : 1.4;
    if (brakePool) {
      brakePool.visible = bv > 0.02;
      if (brakePool.visible) {
        brakePool.position.set(P.pos.x - fwdX * 1.75, 0.03, P.pos.z - fwdZ * 1.75);
        brakePool.rotation.y = P.yaw;
        brakePool.material.opacity = bv * (night ? 0.60 : 0.32);
      }
    }

    /* reverse lamps: the white lenses under the tail bar light only while
       the car is really rolling backwards — the same vF < -0.5 the dash
       uses to show R. Holding the brake at a standstill is not reversing
       yet, so the lamp waits until the car has actually gone negative.
       They fade rather than snap, like the brake lights above. */
    const reversing = vF < -0.5;
    P.revVis = damp(P.revVis || 0, reversing ? 1 : 0, 18, dt);
    const rv = P.revVis;
    if (u.revMat) u.revMat.emissiveIntensity = 0.05 + 2.6 * rv;
    if (u.revHalo) u.revHalo.material.opacity = rv * (night ? 0.80 : 0.55);

    /* brake disc glow — the same P.brakeHeat the fade reads, drawn as heat */
    const gF = Math.pow(P.brakeHeat, 1.35), gR = Math.pow(P.brakeHeat * 0.55, 1.35);
    if (u.brakeGlowF) {
      u.brakeGlowF.opacity = gF * 0.85;
      u.brakeGlowF.color.setRGB(1, 0.32 + 0.50 * gF, 0.08 + 0.30 * gF);
    }
    if (u.brakeGlowR) {
      u.brakeGlowR.opacity = gR * 0.85;
      u.brakeGlowR.color.setRGB(1, 0.32 + 0.50 * gR, 0.08 + 0.30 * gR);
    }
    /* the same heat, spilled into the air around each wheel — this is the part
       a chase camera can actually see */
    if (u.brakeBloomF) {
      u.brakeBloomF.opacity = gF * 0.62;
      u.brakeBloomF.color.setRGB(1, 0.32 + 0.50 * gF, 0.08 + 0.30 * gF);
    }
    if (u.brakeBloomR) {
      u.brakeBloomR.opacity = gR * 0.62;
      u.brakeBloomR.color.setRGB(1, 0.32 + 0.50 * gR, 0.08 + 0.30 * gR);
    }

    /* headlights: the painted beam follows the nose, swings a few degrees
       into the steering (like a cornering lamp) and fades in on race start */
    if (headPool) {
      const nose = headPool.userData.nose;
      headPool.visible = true;
      headPool.position.set(P.pos.x + fwdX * (nose - 0.1), 0.04, P.pos.z + fwdZ * (nose - 0.1));
      headPool.rotation.y = P.yaw + P.steer * 0.10;
      headPool.material.opacity = damp(headPool.material.opacity || 0, 0.55, 6, dt);
    }

    /* nitro visuals */
    P.boostVis = damp(P.boostVis, P.nitroOn ? 1 : 0, 9, dt);
    for (const f of boostFlames) {
      const sc = P.boostVis;
      f.visible = sc > 0.02;
      const flick = 0.85 + Math.random() * 0.3;
      f.scale.set(sc * 0.9, sc * 0.9, sc * (1.5 + Math.random() * 0.8) * flick);
      f.material.opacity = 0.85 * sc;
    }

    /* smoke + skids */
    const rp = rearPatch(-1, fwdX, fwdZ, rgtX, rgtZ);
    const rp2 = rearPatch(1, fwdX, fwdZ, rgtX, rgtZ);
    if (P.slip > 0.45 && spd > 6) {
      P.drifts += dt;
      const sgn = Math.sign(vS) || 1;
      const carry = 0.45;                       /* share of the car's momentum */
      const out = 1.1 + clamp(P.slip, 0, 2) * 1.4;   /* fan-out from the loaded tyre */
      const hot = sgn > 0 ? rp : rp2;           /* outside/loaded wheel smokes most */
      const cold = sgn > 0 ? rp2 : rp;
      if (Math.random() < 0.85) {
        spawnSmoke(hot[0], hot[1], 0xf2f2f2, 1.35, 0.75, 0.7,
          P.vel.x * carry + rgtX * sgn * out, P.vel.z * carry + rgtZ * sgn * out);
      }
      if (Math.random() < 0.45) {
        spawnSmoke(cold[0], cold[1], 0xd8dbe0, 1.0, 0.6, 0.6,
          P.vel.x * carry - rgtX * sgn * out * 0.5, P.vel.z * carry - rgtZ * sgn * out * 0.5);
      }
      laySkidPair(rp[0], rp[1], rp2[0], rp2[1]);
    } else {
      resetSkidTrail();
    }
    /* launch wheelspin: the rears are turning faster than the road, so they
       smoke and leave a short black pair while the car is still crawling
       off the line — the same two contact patches and the same smoke pool
       the slide uses, just driven by P.wheelSpin instead of slip */
    if (wheelSpin > 0.18) {
      if (Math.random() < 0.30 + 0.50 * wheelSpin) {
        spawnSmoke(rp[0], rp[1], 0xf1f1f1, 0.85 + 0.65 * wheelSpin, 0.55, 0.7,
          P.vel.x * 0.30, P.vel.z * 0.30);
        spawnSmoke(rp2[0], rp2[1], 0xe7e9ed, 0.75 + 0.55 * wheelSpin, 0.50, 0.6,
          P.vel.x * 0.30, P.vel.z * 0.30);
      }
      laySkidPair(rp[0], rp[1], rp2[0], rp2[1]);
    }
    /* how much loose ground is under the tyres right now — drives the
       surface audio bed and the extra camera bumpiness. Rises fast, falls
       slower, so a wheel dipping off the seal is heard before the grip goes */
    const offSurface = P.offroad && spd > 3;
    P.gravel = damp(P.gravel, offSurface ? clamp((spd - 3) / 18, 0, 1) : 0, 8, dt);

    if (P.offroad && spd > 8 && Math.random() < 0.55) {
      const gtx = env ? env.theme.groundTex : 'asphalt';
      const c = gtx === 'dirt' ? 0xd9a86a : (gtx === 'sand' ? 0xe4cf9a : 0x9aa4ad);
      spawnSmoke(P.pos.x - fwdX * 1.5, P.pos.z - fwdZ * 1.5, c, 1.7, 0.9, 1.1,
        P.vel.x * 0.28, P.vel.z * 0.28);
    }

    /* wet asphalt: past ~50 km/h the rear tyres start throwing a rooster
       tail. Emission is on a timer, not per frame, so a 120 Hz phone and a
       30 fps laptop get the same density; the two wheels fire on alternate
       ticks so the tails stay apart instead of merging into one blob */
    if (env && env.theme && env.theme.wet && !P.offroad && spd > 14) {
      const power = clamp((spd - 14) / (perf.maxSpeed * 0.70), 0, 1);
      sprayT += dt;
      const interval = 0.085 - power * 0.055;
      let guard = 0;
      while (sprayT > interval && guard++ < 4) {
        sprayT -= interval;
        P.spraySide = -(P.spraySide || 1);
        const w = P.spraySide < 0 ? rp : rp2;
        spawnSpray(w[0], w[1], fwdX, fwdZ, rgtX, rgtZ, P.spraySide, power);
      }
      if (sprayT > interval) sprayT = 0;
    } else {
      sprayT = 0;
    }

    /* engine audio — a six-speed box read off road speed, so the note climbs
       inside a gear and drops on every upshift instead of rising in one sweep */
    const ratio = clamp(spd / perf.maxSpeed, 0, 1.2);
    const gearRaw = ratio * 6.2;
    const gear = Math.min(6, Math.floor(gearRaw) + 1);
    /* inside-gear position is measured from the clamped gear index: the old
       `gearRaw % 1` kept wrapping once the index stuck at 6, so the note fell
       and climbed again while the car sat flat out in top gear */
    const gLocal = clamp(gearRaw - (gear - 1), 0, 1);
    let rpm = clamp(0.18 + gLocal * 0.82, 0, 1);
    /* cold fast idle: while the engine is still cold the throttle rests a
       touch open, so the needle and the note sit above warm idle */
    if (spd < 4 && th <= 0.02) rpm = clamp(rpm + (1 - P.engTemp) * 0.11, 0, 1);

    /* rev limiter — the engine cannot keep pulling past the redline: the note
       bounces off it and the torque cuts in and out, so top speed arrives as a
       hard stutter instead of a clean pin */
    const redline = gear >= 6 && gLocal > 0.965 && spd > 4;
    P.limiter = damp(P.limiter, redline ? 1 : 0, 12, dt);
    if (redline) {
      P.limT += dt * 2 * Math.PI * 13;      /* ~13 bounces a second */
      const b = 0.5 + 0.5 * Math.sin(P.limT);
      rpm = 0.945 + 0.055 * b;              /* needle rides the redline */
      if (b < 0.38) {                       /* cut window: fuel pulled */
        P.vF -= Math.sign(P.vF) * Math.min(Math.abs(P.vF), 3.4 * dt);
      }
    } else {
      P.limT = 0;
    }

    P.popCd = Math.max(0, P.popCd - dt);
    P.blipT = Math.max(0, (P.blipT || 0) - dt);
    if (P.gear && gear !== P.gear && spd > 3) {
      const up = gear > P.gear;
      P.shiftT = 0.13;
      P.shiftCount++;
      SFX.shift(up ? 1 : -1);
      if (up && ratio > 0.30) { P.pops++; exhaustPuff(fwdX, fwdZ, rgtX, rgtZ, 1); }
      /* downshift: the next gear is the lower one, so the engine has to come
         UP to meet it. The box blips the throttle for a moment (rev-match),
         the needle jumps above the new gear's revs and settles, and the
         unburnt charge lights in the tailpipe — one short orange pop. Before
         this every downshift cut the note by half like an upshift, so braking
         into a corner made the engine fall in pitch and then jump back up */
      if (!up && ratio > 0.30) {
        P.blipT = 0.16;
        P.pops++;
        exhaustPuff(fwdX, fwdZ, rgtX, rgtZ, 0.85);
      }
    }
    P.gear = gear;
    if (P.shiftT > 0) {              /* brief torque cut through the shift */
      P.shiftT -= dt;
      if (P.blipT <= 0) rpm *= 0.52; /* upshift drops the note; a blip does not */
    }
    if (P.blipT > 0) {
      const b = P.blipT / 0.16;
      rpm = Math.min(1, rpm + 0.14 * b * b);
    }

    /* lift-off afterfire: throttle shuts at speed, the exhaust cracks once */
    const onThrottle = th > 0.35;
    if (P.wasThrottle && !onThrottle && ratio > 0.42 && P.popCd <= 0) {
      P.popCd = 0.55; P.pops++;
      SFX.pop();
      exhaustPuff(fwdX, fwdZ, rgtX, rgtZ, 0.8);
    }
    P.wasThrottle = onThrottle;

    P.rpm = rpm;
    SFX.engine(rpm, th * 0.85 + (P.nitroOn ? 0.35 : 0), ratio);
    SFX.wind(ratio);
    /* rubber squeals on the seal; on grass or dirt the same slip is a
       scrub, so fade the squeal out as the surface bed comes up */
    const squeal = Math.max(P.slip > 0.4 ? (P.slip - 0.4) * 1.6 : 0, P.wheelSpin * 0.55);
    SFX.skid(squeal * (1 - P.gravel * 0.85));
    SFX.kerb(P.kerb);
    SFX.gravel(P.gravel, ratio, env && env.theme ? env.theme.groundTex : 'dirt');
    SFX.nitro(P.nitroOn, 1);

    P.topSpeed = Math.max(P.topSpeed, spd * 3.6);
    P.shake = Math.max(0, P.shake - dt * 2.4);
  }

  function collideWith(t) {
    if (P.crashCd > 0) return;
    const dx = P.pos.x - t.x, dz = P.pos.z - t.z;
    const d = Math.hypot(dx, dz) || 0.001;
    const push = (2.7 - d);
    P.pos.x += (dx / d) * push * 0.9;
    P.pos.z += (dz / d) * push * 0.9;
    const impact = Math.abs(P.vF);
    P.vel.multiplyScalar(0.55);
    P.vF *= 0.55;
    P.shake = 0.55;
    P.crashCd = 0.6;
    SFX.crash(clamp(impact / 40, 0.35, 1));
    if (hooks.onCrash) hooks.onCrash(impact);
    for (let i = 0; i < 5; i++) {
      spawnSmoke(P.pos.x + (Math.random() - .5) * 2, P.pos.z + (Math.random() - .5) * 2, 0xffffff, 1.2, 0.5, 1.4);
    }
  }

  function wallHit(vn, cx, cz, nx, nz) {
    if (P.crashCd > 0) return;
    P.crashCd = 0.45;
    P.shake = 0.4;
    SFX.crash(clamp(vn / 30, 0.25, 0.9));
    if (hooks.onWall) hooks.onWall(vn);
    for (let i = 0; i < 3; i++) spawnSmoke(P.pos.x, P.pos.z, 0xffe0a0, 0.9, 0.35, 1.2);
    /* a real barrier scrape throws metal, not just dust: the harder the
       hit, the wider the fan of chips. A gentle brush (under ~11 km/h into
       the wall) only puffs the dust above */
    if (cx !== undefined) {
      const pw = clamp((vn - 3) / 20, 0, 1);
      if (pw > 0) spawnSparks(cx, 0.46, cz, nx, nz, pw);
    }
  }

  /* ============================================================
     CAMERA
     ============================================================ */
  let camMode = 0, camRoll = 0, camLead = 0, camPitch = 0;
  function updateCamera(dt) {
    const fwdX = Math.sin(P.yaw), fwdZ = Math.cos(P.yaw);
    const spd = Math.abs(P.vF);
    const ratio = clamp(spd / perf.maxSpeed, 0, 1.2);

    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const narrow = aspect < 1 ? clamp(1 / aspect, 1, 2.2) : 1;
    let dist = (7.5 + ratio * 3.2) * (1 + (narrow - 1) * 0.42);
    let height = (2.65 + ratio * 0.50) * (1 + (narrow - 1) * 0.30);
    let ahead = 7 + ratio * 6;
    let fovT = 60 + ratio * 14 + (P.nitroOn ? 5 : 0) + (narrow - 1) * 9;

    if (camMode === 1) { dist = -0.2; height = 1.28; ahead = 14; fovT = 66 + ratio * 12; }
    else if (camMode === 2) { dist = 13 + ratio * 5; height = 5.4 + ratio; fovT = 56 + ratio * 10; }

    const sway = P.steer * 0.9;
    const tx = P.pos.x - fwdX * dist + Math.cos(P.yaw) * sway;
    const tz = P.pos.z - fwdZ * dist - Math.sin(P.yaw) * sway;

    const k = camMode === 1 ? 22 : 7.5;
    camera.position.x = damp(camera.position.x, tx, k, dt);
    camera.position.z = damp(camera.position.z, tz, k, dt);
    camera.position.y = damp(camera.position.y, height, k * 0.8, dt);

    if (P.shake > 0.001) {
      const s = P.shake * 0.42;
      camera.position.x += (Math.random() - .5) * s;
      camera.position.y += (Math.random() - .5) * s;
      camera.position.z += (Math.random() - .5) * s;
    }

    /* subtle road vibration — grows with speed, never with crashes (that is P.shake) */
    const rumble = ratio * ratio * (camMode === 1 ? 0.022 : 0.012);
    if (rumble > 0.001) {
      camera.position.y += (Math.random() - .5) * rumble;
      camera.position.x += (Math.random() - .5) * rumble * 0.5;
    }

    /* kerb rattle — much sharper and higher-frequency than the road rumble,
       so clipping a rumble strip reads through the camera itself */
    if (P.kerb > 0.01) {
      const kr = P.kerb * (camMode === 1 ? 0.045 : 0.030);
      camera.position.y += (Math.random() - .5) * kr;
      camera.position.x += (Math.random() - .5) * kr;
    }

    /* off-road chatter — loose ground is uneven, so the car rides it as a
       softer, slower bounce than a rumble strip, and it never goes away
       until all four wheels are back on tarmac */
    if (P.gravel > 0.01) {
      const gb = P.gravel * (camMode === 1 ? 0.038 : 0.024);
      camera.position.y += (Math.random() - .5) * gb;
      camera.position.x += (Math.random() - .5) * gb;
    }

    /* corner look-ahead — a real chase rig (and a driver's eye) does not
       stare down the bonnet, it aims where the car is going. The lead is
       read from the yaw rate times speed, i.e. lateral acceleration, not
       from the steering wheel: it self-limits when the tyres are out of
       grip (kerb, gravel, handbrake) instead of over-aiming into the wall,
       and it is zero at walking pace because nothing is turning yet.
       Cockpit gets half of it — the eye there is already near the nose. */
    const leadA = -(P.yawRate || 0) * Math.abs(P.vF);   /* m/s², along rgt */
    const leadT = clamp(leadA * 0.26, -2.8, 2.8) * (camMode === 1 ? 0.5 : 1);
    /* turns in quickly, releases slowly, so the view settles on exit
       instead of snapping back to the centreline */
    camLead = damp(camLead, leadT, Math.abs(leadT) > Math.abs(camLead) ? 7 : 4, dt);
    const rgX = Math.cos(P.yaw), rgZ = -Math.sin(P.yaw);

    /* brake dive / throttle squat — the body already pitches with weight
       transfer, but the camera stayed dead level, so the horizon never
       moved. A camera bolted to the chassis tips with it: the aim point
       drops under braking and lifts under power, which is what sells the
       weight of the car far more than the body roll alone. Damped on the
       same rate as the body pitch, so the two never fight. */
    camPitch = damp(camPitch, P.pitch || 0, 9, dt);
    const pitchY = clamp(-Math.tan(camPitch) * ahead * 0.8, -0.85, 0.85) *
                   (camMode === 1 ? 1.15 : 1);

    tmpV.set(P.pos.x + fwdX * ahead + rgX * camLead, 1.02 + pitchY,
             P.pos.z + fwdZ * ahead + rgZ * camLead);
    camera.lookAt(tmpV);

    /* corner bank — the chase cam leans into the turn with the car, which
       sells weight and speed the way a flat horizon never does */
    const bankK = camMode === 1 ? 0.085 : 0.055;
    const bankT = clamp(P.steer * ratio * bankK + P.roll * 0.35, -0.10, 0.10);
    camRoll = damp(camRoll, bankT, 6, dt);
    camera.rotateZ(camRoll);

    camera.fov = damp(camera.fov, fovT, 4, dt);
    camera.updateProjectionMatrix();

    updateGlare(dt);
    updateCockpitWheel(ratio);
    updateCockpitMirror(aspect, ratio);
  }

  /* ============================================================
     SUN GLARE — lens flare on the projected sun
     The sky shader already paints a bright disc where the sun sits,
     but a camera lens does more than that: the disc bleeds a wide
     veil over the frame, throws a flat horizontal streak, and
     bounces a few faint ghosts across the optical centre. All of it
     is one 2D layer over the canvas, placed from the projected sun,
     so the GPU cost is zero and the scene graph is untouched.
     The flare only appears when the sun is really in front of the
     lens, and a throttled raycast against the buildings and the
     mountain ring hides it whenever they stand in the way.
     ============================================================ */
  const GLARE_IN = 0.55;            /* cos of the widest off-axis angle */
  const GLARE_T = [1.18, 1.62, 2.30];   /* ghost spacing past the centre */
  const glare = {
    root: null, veil: null, streak: null, core: null, ghosts: [],
    on: 0, tint: -1, occl: [], tick: 0, blocked: false,
    sun: new THREE.Vector3(), ray: new THREE.Raycaster()
  };
  const glV = new THREE.Vector3();

  function glareInit() {
    if (glare.root) return;
    glare.root = document.getElementById('glare');
    if (!glare.root) return;
    glare.veil = glare.root.querySelector('.glare__veil');
    glare.streak = glare.root.querySelector('.glare__streak');
    glare.core = glare.root.querySelector('.glare__core');
    glare.ghosts = Array.prototype.slice.call(glare.root.querySelectorAll('.glare__ghost'));
  }

  /* the flare takes the sun's own colour, so the low amber sun of the
     coast and the pale moon of the night circuit glow differently */
  function glarePaint(hex) {
    if (hex === glare.tint) return;
    glare.tint = hex;
    const c = new THREE.Color(hex);
    const r = Math.round(c.r * 255), g = Math.round(c.g * 255), b = Math.round(c.b * 255);
    const rgba = a => `rgba(${r},${g},${b},${a})`;
    if (glare.core) glare.core.style.background =
      `radial-gradient(circle, rgba(255,255,255,.92) 0%, ${rgba(.60)} 13%, ${rgba(.20)} 36%, ${rgba(0)} 70%)`;
    if (glare.veil) glare.veil.style.background =
      `radial-gradient(circle, ${rgba(.32)} 0%, ${rgba(.12)} 24%, ${rgba(0)} 58%)`;
    if (glare.streak) glare.streak.style.background =
      `radial-gradient(ellipse at center, ${rgba(.55)} 0%, ${rgba(.17)} 30%, ${rgba(0)} 72%)`;
    const gs = [[r, g, b, .34], [150, 205, 255, .26], [r, g, b, .18]];
    glare.ghosts.forEach((el, i) => {
      const s = gs[i] || gs[0];
      el.style.background =
        `radial-gradient(circle, rgba(${s[0]},${s[1]},${s[2]},${s[3]}) 0%, ` +
        `rgba(${s[0]},${s[1]},${s[2]},${s[3] * 0.35}) 48%, rgba(${s[0]},${s[1]},${s[2]},0) 74%)`;
    });
  }

  function glareHide() {
    glareInit();
    glare.on = 0;
    glare.blocked = false;
    glare.tick = 0;
    if (!glare.root || glare.root.style.visibility === 'hidden') return;
    glare.root.style.opacity = '0';
    glare.root.style.visibility = 'hidden';
  }

  /* only the two big occluders are tested — the city's building instances
     and the mountain ring — and only every fifth frame, so a raycast never
     shows up in the frame budget */
  function glareOccluded() {
    if (!glare.occl.length) return false;
    glare.ray.set(camera.position, glare.sun);
    glare.ray.near = 0.4;
    glare.ray.far = 3300;
    return glare.ray.intersectObjects(glare.occl, false).length > 0;
  }

  function updateGlare(dt) {
    glareInit();
    if (!glare.root) return;

    const th = env && env.theme;
    let target = 0;
    if (th && th.sunPos) {
      glare.sun.set(th.sunPos[0], th.sunPos[1], th.sunPos[2]).normalize();
      camera.getWorldDirection(glV);
      const dot = glV.dot(glare.sun);
      if (dot > GLARE_IN) {
        target = smoothstep(GLARE_IN, 0.995, dot);
        target *= target;                 /* the veil only peaks near the disc */
        if (th.night) target *= 0.55;     /* a moon flares, but gently */
        glarePaint(th.sun);
      }
    }

    if (target > 0.02) {
      if (glare.tick++ % 5 === 0 || glare.blocked) glare.blocked = glareOccluded();
      if (glare.blocked) target = 0;
    } else {
      glare.blocked = false;
      glare.tick = 0;
    }

    glare.on = damp(glare.on, target, target > glare.on ? 9 : 5, dt);
    if (glare.on < 0.004) {
      if (glare.root.style.visibility !== 'hidden') {
        glare.root.style.opacity = '0';
        glare.root.style.visibility = 'hidden';
      }
      return;
    }
    if (glare.root.style.visibility === 'hidden') glare.root.style.visibility = 'visible';

    /* where the sun lands on screen this frame */
    glV.copy(glare.sun).multiplyScalar(1400).add(camera.position).project(camera);
    const W = window.innerWidth, H = window.innerHeight;
    const sx = (glV.x * 0.5 + 0.5) * W, sy = (-glV.y * 0.5 + 0.5) * H;
    const o = glare.on;
    const px = sx.toFixed(1), py = sy.toFixed(1);
    glare.root.style.opacity = o.toFixed(3);
    glare.core.style.transform = `translate3d(${px}px,${py}px,0) scale(${(0.82 + 0.30 * o).toFixed(3)})`;
    glare.veil.style.transform = `translate3d(${px}px,${py}px,0)`;
    glare.streak.style.transform = `translate3d(${px}px,${py}px,0) scaleX(${(0.70 + 0.50 * o).toFixed(3)})`;
    const cx = W * 0.5, cy = H * 0.5;
    for (let i = 0; i < glare.ghosts.length; i++) {
      const t = GLARE_T[i] || 1.5;
      glare.ghosts[i].style.transform =
        `translate3d(${(sx + (cx - sx) * t).toFixed(1)}px,${(sy + (cy - sy) * t).toFixed(1)}px,0)`;
    }
  }

  /* ============================================================
     COCKPIT WHEEL
     Placed in camera space every frame (offset rotated by the camera's
     own quaternion) instead of being parented to the camera — the scene
     is rebuilt per race, so a child of the camera would have to be
     re-attached on every restart.
     ============================================================ */
  const WHEEL_OFF = { x: 0.235, y: -0.245, z: -0.66 };   /* right-hand drive */
  const WHEEL_TILT = -0.26;                              /* rim top leans away */
  let wheelReduced = null;

  function updateCockpitWheel(ratio) {
    if (!steerWheel) return;
    const on = camMode === 1;
    if (steerWheel.visible !== on) steerWheel.visible = on;
    if (!on) return;

    if (wheelReduced === null) {
      wheelReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    tmpV.set(WHEEL_OFF.x, WHEEL_OFF.y, WHEEL_OFF.z)
      .applyQuaternion(camera.quaternion)
      .add(camera.position);
    steerWheel.position.copy(tmpV);
    steerWheel.quaternion.copy(camera.quaternion);
    steerWheel.rotateX(WHEEL_TILT);

    /* a real rack gives less lock the faster you go: full 83° at a crawl,
       about 59° at top speed. The physics already trims steering with
       speed, so the rim now agrees with what the front tyres are doing. */
    const lock = 1.45 - 0.42 * clamp(ratio, 0, 1);
    let ang = -P.steer * lock;

    /* road and kerb come up the column, and a wall hit kicks the rim */
    if (!wheelReduced) {
      const jolt = P.shake * 0.9 + P.kerb * 0.10;
      if (jolt > 0.0005) ang += (Math.random() - 0.5) * jolt * 0.5;
      const bob = P.kerb * 0.009 + ratio * ratio * 0.0035;
      if (bob > 0.0002) {
        steerWheel.position.y += (Math.random() - 0.5) * bob;
        steerWheel.position.x += (Math.random() - 0.5) * bob * 0.6;
      }
    }
    steerWheel.rotateZ(ang);
  }

  /* ============================================================
     RIVAL PROXIMITY AUDIO
     The nearest opponent is the one you can hear: its engine bed rises
     with distance closing, is pitched by the Doppler factor of the actual
     relative velocity, and pans to the side it is really on. A rival that
     goes by close and fast also fires one swoosh, so a pass is an event
     and not just a dip in the mix.
     ============================================================ */
  let rivalSndCd = 0;
  function updateRivalAudio(dt) {
    rivalSndCd = Math.max(0, rivalSndCd - dt);
    if (!rivalPool || !rivalPool.list.length || state !== 'race') { SFX.rivalOff(); return; }
    let best = null, bestD = 1e9;
    for (const r of rivalPool.list) {
      const d = Math.hypot(r.x - P.pos.x, r.z - P.pos.z);
      if (d < bestD) { bestD = d; best = r; }
    }
    if (!best) { SFX.rivalOff(); return; }
    const d = Math.max(0.001, bestD);
    const ux = (best.x - P.pos.x) / d, uz = (best.z - P.pos.z) / d;
    /* rival's own velocity: it runs along its spline tangent at r.speed */
    const rvx = Math.sin(best.yaw) * best.speed, rvz = Math.cos(best.yaw) * best.speed;
    /* closing speed = how fast the gap shrinks along the line of sight */
    const closing = -((rvx - P.vel.x) * ux + (rvz - P.vel.z) * uz);
    /* side from the player's right axis, so the pan is the side you see */
    const side = clamp(ux * Math.cos(P.yaw) - uz * Math.sin(P.yaw), -1, 1);
    const revs = clamp(best.speed / 55, 0.15, 1);
    SFX.rival(bestD, closing, side, revs);
    if (bestD < 7 && closing < -8 && rivalSndCd <= 0) {
      rivalSndCd = 2.2;
      SFX.rivalPass(side, clamp(Math.abs(closing) / 40, 0.4, 1));
    }
  }

  /* ============================================================
     WORLD UPDATE
     ============================================================ */
  function updateWorld(dt) {
    const time = performance.now() / 1000;
    /* the one clock the foliage shader reads — trees, palms, bushes and
       cacti all sway off it (see windSway in track.js) */
    WIND.value = time;
    /* traffic */
    if (trafficPool.open) {
      const lim = world.half + world.cell * 0.8;
      for (const t of trafficPool.list) {
        t.pos += t.dir * t.speed * dt;
        if (t.pos > lim) t.pos = -lim;
        if (t.pos < -lim) t.pos = lim;
        if (t.axis === 'z') { t.x = t.fixed; t.z = t.pos; t.yaw = t.dir > 0 ? 0 : Math.PI; }
        else { t.x = t.pos; t.z = t.fixed; t.yaw = t.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
        const mtx = TRS(t.x, 0, t.z, 0, t.yaw, 0);
        t.mesh.setMatrixAt(t.slot, mtx);
        if (t.lmesh) t.lmesh.setMatrixAt(t.slot, mtx);
      }
    } else {
      for (const t of trafficPool.list) {
        t.s += t.speed * dt;
        if (t.s > track.length) t.s -= track.length;
        const p = track._at(t.s);
        t.lat += Math.sin(time * 0.4 + t.phase) * dt * 0.55;
        t.lat = clamp(t.lat, -track.halfW + 1.2, track.halfW - 1.2);
        t.x = p.x + p.nx * t.lat;
        t.z = p.z + p.nz * t.lat;
        t.yaw = Math.atan2(p.tx, p.tz);
        const mtx = TRS(t.x, 0, t.z, 0, t.yaw, 0);
        t.mesh.setMatrixAt(t.slot, mtx);
        if (t.lmesh) t.lmesh.setMatrixAt(t.slot, mtx);
      }
    }
    for (const m of trafficPool.meshes) m.instanceMatrix.needsUpdate = true;
    if (trafficPool.lights) for (const m of trafficPool.lights) m.instanceMatrix.needsUpdate = true;

    /* checkpoint gates */
    if (world) {
      for (const gt of world.gates) {
        gt.spin += dt * 0.9;
        gt.mesh.rotation.z = gt.spin;
        gt.mesh.visible = !gt.taken;
        gt.pillar.visible = !gt.taken;
      }
    }

    /* rivals */
    if (rivalPool && rivalPool.list.length) {
      for (const r of rivalPool.list) {
        if (!r.base) { r.base = r.speed; r.brake = 0; }
        /* pace from the corner table: lift into a bend, run on the straight */
        const ci = Math.min(track.N - 1, Math.max(0, Math.floor(r.s / track.length * track.N)));
        const tgt = r.base * (rivalPace ? rivalPace[ci] : 1);
        const prev = r.speed;
        r.speed = damp(r.speed, tgt, 1.7, dt);
        const dv = dt > 1e-4 ? (prev - r.speed) / (dt * 3.0) : 0;
        r.brake = damp(r.brake, clamp(dv, 0, 1), 10, dt);
        r.s += r.speed * dt;
        if (r.s > track.length) { r.s -= track.length; r.lap++; }
        const p = track._at(r.s);
        r.targetLat = Math.sin(time * 0.35 + r.phase) * (track.halfW - 3.2);
        r.lat = damp(r.lat, r.targetLat, 0.8, dt);
        r.x = p.x + p.nx * r.lat;
        r.z = p.z + p.nz * r.lat;
        r.yaw = Math.atan2(p.tx, p.tz);
        r.dist = (r.lap - 1) * track.length + r.s;
        const mtx = TRS(r.x, 0, r.z, 0, r.yaw, 0);
        rivalPool.mesh.setMatrixAt(r.slot, mtx);
        if (r.lmesh) r.lmesh.setMatrixAt(r.slot, mtx);
      }
      rivalPool.mesh.instanceMatrix.needsUpdate = true;
      if (rivalPool.lightMesh) {
        rivalPool.lightMesh.instanceMatrix.needsUpdate = true;
        if (rivalPool.lightMesh.instanceColor) {
          for (const r of rivalPool.list) {
            const b = 1 + 1.6 * r.brake;
            LAMP_TINT.setRGB(b, b, b);
            rivalPool.lightMesh.setColorAt(r.slot, LAMP_TINT);
          }
          LAMP_TINT.setRGB(1, 1, 1);
          rivalPool.lightMesh.instanceColor.needsUpdate = true;
        }
      }
      updateRivalAudio(dt);
      /* position */
      let pos = 1;
      for (const r of rivalPool.list) if (r.dist > P.dist) pos++;
      if (pos !== P.position) {
        if (pos < P.position && hooks.onOvertake) hooks.onOvertake(pos);
        P.position = pos;
      }
    }

    /* coins spin */
    for (const c of coins) c.spin += dt * 2.4;
    updateCoinMatrices();

    updateParticles(dt);
    updateSpray(dt);
    updateSparks(dt);
    if (track && track.sea) {
      track.sea.material.map.offset.y = (time * 0.006) % 1;
      track.sea.material.map.offset.x = (time * 0.003) % 1;
    }
    /* rain (wet themes only): two uniform writes — the drops are wrapped
       around the camera inside the vertex shader, nothing is re-uploaded.
       The open-world city is wet too, and its rain lives on `world`, not
       on a circuit, so look at whichever of the two is loaded. */
    const rainMat = (track && track.rain) || (world && world.rain) || null;
    if (rainMat) {
      const ru = rainMat.uniforms;
      ru.uTime.value = time;
      ru.uCam.value.copy(camera.position);
      ru.uWind.value.set(1.5 + 1.1 * Math.sin(time * 0.13), 0.9 + 0.7 * Math.sin(time * 0.09 + 1.7));
      SFX.rain(1);
    } else {
      SFX.rain(0);
    }
    if (env && env.sun) {
      const th = env.theme;
      env.sun.position.set(P.pos.x + th.sunPos[0] * 90, 90 + th.sunPos[1] * 60, P.pos.z + th.sunPos[2] * 90);
      env.sun.target.position.set(P.pos.x, 0, P.pos.z);
      env.sun.target.updateMatrixWorld();
    }
  }

  /* ============================================================
     COCKPIT REAR-VIEW MIRROR
     A second camera at the driver's eye, turned 180 degrees about its own
     up axis, renders the same scene into mirrorRt; the pane built in
     cars.js shows that buffer. Three things keep it honest and cheap:

     - the pane and the wheel are hidden for the pass (they are overlays
       with depth test off, so they would otherwise paint over everything
       in the mirror), and so is the player's own body, which from the
       inside is a wall of paint;
     - the shadow map is not redrawn — the main pass owns it, so the
       extra render reuses this frame's shadows;
     - it only runs in the cockpit view, and only every second or third
       frame. A mirror that lags a frame is indistinguishable from one
       that does not, and the pane is small enough that the missing
       frames are never visible.
     ============================================================ */
  /* anchored left of the minimap and clear of the LAP/TIME chips: 18% of
     the frame wide, which is about the share a real mirror takes from the
     driver's eye, and small enough that no HUD block sits under it */
  const MIRROR_X = -0.42, MIRROR_Y = 0.70, MIRROR_W = 0.36;  /* half-frame units */
  const MIRROR_Z = -0.62;
  const mirrorQ = new THREE.Quaternion();
  const UP_Y = new THREE.Vector3(0, 1, 0);

  function updateCockpitMirror(aspect, ratio) {
    if (!cockpitMirror || !mirrorRt) return;
    const on = camMode === 1;
    if (cockpitMirror.visible !== on) cockpitMirror.visible = on;
    if (!on) return;

    /* placed from the camera's own lens, so the pane keeps the same
       share of the frame on a phone in portrait as on a desktop */
    const halfH = Math.tan(camera.fov * Math.PI / 360) * Math.abs(MIRROR_Z);
    const halfW = halfH * aspect;
    cockpitMirror.scale.setScalar(MIRROR_W * halfW);
    tmpV.set(MIRROR_X * halfW, MIRROR_Y * halfH, MIRROR_Z)
      .applyQuaternion(camera.quaternion)
      .add(camera.position);
    cockpitMirror.position.copy(tmpV);
    cockpitMirror.quaternion.copy(camera.quaternion);

    const every = quality >= 2 ? 2 : (quality === 1 ? 3 : 4);
    if ((mirrorFrame++ % every) !== 0) return;

    mirrorQ.setFromAxisAngle(UP_Y, Math.PI);
    mirrorCam.position.copy(camera.position);
    mirrorCam.quaternion.copy(camera.quaternion).multiply(mirrorQ);
    mirrorCam.updateMatrixWorld();

    const carVis = carGroup ? carGroup.visible : false;
    const wheelVis = steerWheel ? steerWheel.visible : false;
    if (carGroup) carGroup.visible = false;
    if (steerWheel) steerWheel.visible = false;
    cockpitMirror.visible = false;
    const shadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(mirrorRt);
    renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = shadowAuto;
    if (carGroup) carGroup.visible = carVis;
    if (steerWheel) steerWheel.visible = wheelVis;
    cockpitMirror.visible = true;
  }

  /* ============================================================
     RACE FLOW
     ============================================================ */
  function finishOpen() {
    state = 'finished';
    SFX.nitro(false);
    SFX.engineOff();
    if (hooks.onFinishOpen) hooks.onFinishOpen({
      time: P.raceTime, coins: P.coinsRun, gates: P.gates, gatesTotal: world.gates.length,
      topSpeed: P.topSpeed, travel: P.travel, drifts: P.drifts, carId: playerSpec.id
    });
  }

  function finish() {
    state = 'finished';
    SFX.nitro(false);
    SFX.engineOff();
    const total = P.raceTime;
    if (hooks.onFinish) hooks.onFinish({
      time: total, lapTimes: P.lapTimes.slice(), coins: P.coinsRun,
      position: P.position, racers: P.racers, topSpeed: P.topSpeed,
      drifts: P.drifts, trackId: trackDef.id, mode
    });
  }

  function update(dt) {
    if (state === 'showroom') { glareHide(); renderShowroom(dt); return; }
    if (!track && !world) { glareHide(); return; }

    if (state === 'countdown') {
      P.countdown -= dt;
      const f = P.cdFlags || (P.cdFlags = {});
      if (P.countdown < 3.0 && !f.a) { f.a = true; SFX.beep(false); if (hooks.onCount) hooks.onCount(3); }
      if (P.countdown < 2.0 && !f.b) { f.b = true; SFX.beep(false); if (hooks.onCount) hooks.onCount(2); }
      if (P.countdown < 1.0 && !f.c) { f.c = true; SFX.beep(false); if (hooks.onCount) hooks.onCount(1); }
      if (P.countdown <= 0) {
        state = 'race';
        P.raceStart = 0; P.raceTime = 0; P.lapStart = 0;
        SFX.beep(true);
        if (hooks.onGo) hooks.onGo();
      }
      /* the engine is already cold on the grid, so it steams while you wait */
      coldVapour(dt, 0);
      updateCamera(dt);
      updateWorld(dt);
      renderer.render(scene, camera);
      return;
    }

    if (state === 'race') {
      P.raceTime += dt * 1000;
      const steps = 2;
      for (let i = 0; i < steps; i++) stepPlayer(dt / steps);
      if (state !== 'race') return;   // finished inside step
      updateCamera(dt);
      updateWorld(dt);
      if (hooks.onTick) hooks.onTick(dt);
      renderer.render(scene, camera);
      return;
    }

    if (state === 'paused' || state === 'finished') {
      updateWorld(dt * 0.25);
      updateCamera(dt);
      renderer.render(scene, camera);
    }
  }

  function pause() { if (state === 'race' || state === 'countdown') { state = 'paused'; SFX.engineOff(); } }
  function resume() { if (state === 'paused') { state = 'race'; } }
  function cycleCamera() { camMode = (camMode + 1) % 3; return camMode; }

  return {
    init, resize, setQuality, startRace, showroom, update, pause, resume,
    cycleCamera, hooks, input, P, orbit: (d) => { showSpin += d; },
    setHandling: (l) => { if (HANDLING[l]) handlingLevel = l; },
    get handling() { return handlingLevel; },
    get world() { return world; }, get env() { return env; },
    get state() { return state; }, set state(v) { state = v; },
    get rivals() { return rivalPool ? rivalPool.list : null; },
    get track() { return track; }, get perf() { return perf; }, get mode() { return mode; },
    get car() { return carGroup; }, get brakePool() { return brakePool; },
    setSplits,
    get splits() {
      if (!splitBest || !splitBestTrack) return null;
      return { track: splitBestTrack, lapT: bestLapT, s: Array.from(splitBest) };
    },
    get headPool() { return headPool; },
    get sparks() { return sparkPool.length; },
    get camMode() { return camMode; }
  };
})();
