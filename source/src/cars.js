/* ============================================================
   CARS — procedural sports cars.
   One continuous side silhouette (nose → hood → windscreen →
   roof → fastback → tail) extruded and sculpted with plan-taper
   and tumblehome, then glazed with inset panels.
   ============================================================ */
const CAR_SPECS = [
  {
    id: 'falcon', name: 'Falcon GT', cls: 'Sports', price: 0, body: 0xff5a1f, accent: 0x14171b,
    stats: { speed: 0.62, accel: 0.66, grip: 0.60, nitro: 0.58 },
    shape: { len: 4.36, wid: 1.90, roof: 1.00, nose: 0.56, hood: 0.64, cowl: 0.70, deck: 0.80, tail: 0.66, wheelR: 0.35, spoiler: 0 },
    blurb: 'Balanced all-rounder. Forgiving, quick out of corners.'
  },
  {
    id: 'vortex', name: 'Vortex R', cls: 'Tuned', price: 600, body: 0x17b8a6, accent: 0x0c1116,
    stats: { speed: 0.70, accel: 0.74, grip: 0.72, nitro: 0.64 },
    shape: { len: 4.42, wid: 1.94, roof: 0.98, nose: 0.52, hood: 0.60, cowl: 0.67, deck: 0.77, tail: 0.62, wheelR: 0.36, spoiler: 1 },
    blurb: 'Low nose, high grip. Loves long sweepers.'
  },
  {
    id: 'nighthawk', name: 'Nighthawk', cls: 'Muscle', price: 1600, body: 0x24272d, accent: 0xd21f2b,
    stats: { speed: 0.82, accel: 0.86, grip: 0.56, nitro: 0.72 },
    shape: { len: 4.72, wid: 2.02, roof: 1.06, nose: 0.60, hood: 0.70, cowl: 0.76, deck: 0.86, tail: 0.72, wheelR: 0.38, spoiler: 2 },
    blurb: 'Brutal straight-line speed. Tame it with brakes.'
  },
  {
    id: 'apex', name: 'Apex RS', cls: 'Track', price: 2600, body: 0xeef2f5, accent: 0x1d4ed8,
    stats: { speed: 0.76, accel: 0.78, grip: 0.92, nitro: 0.68 },
    shape: { len: 4.30, wid: 2.00, roof: 1.00, nose: 0.50, hood: 0.58, cowl: 0.66, deck: 0.76, tail: 0.60, wheelR: 0.35, spoiler: 1 },
    blurb: 'Track weapon. Surgical turn-in, huge mechanical grip.'
  },
  {
    id: 'thunder', name: 'Thunderbolt', cls: 'Hyper', price: 3800, body: 0xffc93c, accent: 0x1a1d22,
    stats: { speed: 0.90, accel: 0.88, grip: 0.74, nitro: 0.94 },
    shape: { len: 4.60, wid: 1.98, roof: 0.96, nose: 0.48, hood: 0.56, cowl: 0.64, deck: 0.74, tail: 0.58, wheelR: 0.37, spoiler: 2 },
    blurb: 'Nitro monster. Biggest tank, biggest kick.'
  },
  {
    id: 'phantom', name: 'Phantom X', cls: 'Hyper', price: 5500, body: 0xb9c4cf, accent: 0x101418,
    stats: { speed: 1.00, accel: 0.96, grip: 0.88, nitro: 0.82 },
    shape: { len: 4.66, wid: 2.02, roof: 0.94, nose: 0.46, hood: 0.54, cowl: 0.62, deck: 0.72, tail: 0.56, wheelR: 0.37, spoiler: 2 },
    blurb: 'The flagship. Everything, turned to eleven.'
  }
];
const CAR_BY_ID = {};
CAR_SPECS.forEach(c => CAR_BY_ID[c.id] = c);

function carPerf(spec) {
  const s = spec.stats;
  return {
    maxSpeed: 38 + s.speed * 13,          // m/s  -> 166 .. 184 km/h
    accel: 6.6 + s.accel * 3.6,           // m/s^2
    maxLat: 11.5 + s.grip * 4.5,          // m/s^2 lateral grip limit
    grip: 0.88 + s.grip * 0.28,
    steerMax: 0.52 + s.grip * 0.10,
    nitroMul: 1.14 + s.nitro * 0.14,
    nitroCap: 70 + s.nitro * 45
  };
}


/* ---------- paint ----------
   Body panels are automotive paint, not a single glossy surface: a
   coloured metallic base (soft, slightly rough sheen) under a thin clear
   coat. r149's physical material also samples the environment map for the
   clear coat, so the coat adds the sharp highlight streak real paint
   picks up from the sky/sun, while the base keeps the colour reading
   deep instead of washing out to a flat mirror. */
function carPaint(color, coatRough) {
  return new THREE.MeshPhysicalMaterial({
    color: color,
    metalness: 0.52,
    roughness: 0.34,
    clearcoat: 1.0,
    clearcoatRoughness: coatRough === undefined ? 0.055 : coatRough,
    envMapIntensity: 1.05
  });
}

/* ---------- materials ---------- */
const CarMat = {};
function carMats(spec) {
  if (CarMat[spec.id]) return CarMat[spec.id];
  const m = {
    body: carPaint(spec.body),
    dark: new THREE.MeshStandardMaterial({ color: 0x14181d, metalness: 0.30, roughness: 0.55 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0a1017, metalness: 0.62, roughness: 0.16, envMapIntensity: 0.60, side: THREE.DoubleSide }),
    accent: new THREE.MeshStandardMaterial({ color: spec.accent, metalness: 0.45, roughness: 0.35, envMapIntensity: 1.2 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xc8d2dc, metalness: 0.95, roughness: 0.16, envMapIntensity: 1.6 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x0d0f12, metalness: 0.05, roughness: 0.95 }),
    head: new THREE.MeshStandardMaterial({ color: 0xf2f8ff, emissive: 0xbfe4ff, emissiveIntensity: 1.4, toneMapped: false }),
    tail: new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff1e10, emissiveIntensity: 0.7, toneMapped: false })
  };
  CarMat[spec.id] = m;
  return m;
}

const RIM_TEX = (() => {
  let t = null;
  return () => {
    if (t) return t;
    t = makeTex(128, 128, (x, w, h) => {
      x.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      x.fillStyle = '#0e1114'; x.beginPath(); x.arc(cx, cy, 62, 0, TAU); x.fill();
      x.fillStyle = '#c9d3dd';
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU;
        x.save(); x.translate(cx, cy); x.rotate(a);
        x.beginPath();
        x.moveTo(-5, -58); x.lineTo(5, -58); x.lineTo(9, -16); x.lineTo(-9, -16);
        x.closePath(); x.fill();
        x.restore();
      }
      x.fillStyle = '#8d99a5'; x.beginPath(); x.arc(cx, cy, 18, 0, TAU); x.fill();
      x.fillStyle = '#2b3138'; x.beginPath(); x.arc(cx, cy, 9, 0, TAU); x.fill();
      x.strokeStyle = '#aab6c2'; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, 56, 0, TAU); x.stroke();
    }, { clamp: true });
    return t;
  };
})();

/* ---------- wheel rotation blur ----------
   A rim has five spokes; at speed they strobe instead of spinning (a wheel
   at 160 km/h turns ~2.5 rad per frame at 60 fps, so the eye reads a
   backwards-flickering star, not rotation). A soft grey disc over the rim
   face, faded in by angular velocity, is the cheap honest fix — the spokes
   smear into a ring the way they do in a photograph. The disc sits on the
   non-spinning hub group so it never rotates itself. */
const WHEEL_BLUR_TEX = (() => {
  let t = null;
  return () => {
    if (t) return t;
    t = makeTex(128, 128, (x, w, h) => {
      x.clearRect(0, 0, w, h);
      const g = x.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      g.addColorStop(0.00, 'rgba(126,136,148,0.00)');
      g.addColorStop(0.26, 'rgba(126,136,148,0.10)');
      g.addColorStop(0.58, 'rgba(150,160,172,0.66)');
      g.addColorStop(0.90, 'rgba(146,156,168,0.58)');
      g.addColorStop(1.00, 'rgba(146,156,168,0.00)');
      x.fillStyle = g;
      x.beginPath(); x.arc(w / 2, h / 2, w / 2, 0, TAU); x.fill();
    }, { clamp: true });
    return t;
  };
})();

/* ---------- contact shadow ----------
   A soft AO blob that sits on the tarmac under the car. The sun shadow
   map is soft and only covers a window around the player, so the blob is
   what actually pins the car to the road — it also still works with
   shadows switched off at the lowest quality. */
const CONTACT_TEX = (() => {
  let t = null;
  return () => {
    if (t) return t;
    t = makeTex(128, 128, (x, w, h) => {
      x.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      const g = x.createRadialGradient(cx, cy, 3, cx, cy, w * 0.5);
      g.addColorStop(0, 'rgba(0,0,0,0.92)');
      g.addColorStop(0.46, 'rgba(0,0,0,0.52)');
      g.addColorStop(0.74, 'rgba(0,0,0,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    }, { clamp: true, linear: true });
    return t;
  };
})();

function buildContactShadow(spec, opacity = 0.62) {
  const sh = spec.shape;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: CONTACT_TEX(), color: 0x000000, transparent: true, opacity,
    depthWrite: false, toneMapped: false
  });
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sh.wid * 1.30, 1, sh.len * 1.14);
  m.position.y = 0.02;
  m.renderOrder = 2;
  m.frustumCulled = false;
  m.userData.baseOpacity = opacity;
  return m;
}

/* ---------- brake light glow ----------
   Real lamps are not just bright pixels: the lens blooms into the haze and
   throws a red pool on the tarmac behind the car. Both are faked with one
   additive gradient (no extra real lights), and both are driven by brake
   pressure so they cost nothing while the player is off the middle pedal. */
const GLOW_TEX = (() => {
  let t = null;
  return () => {
    if (t) return t;
    t = makeTex(128, 128, (x, w, h) => {
      x.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      const g = x.createRadialGradient(cx, cy, 2, cx, cy, w * 0.5);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.28, 'rgba(255,255,255,0.58)');
      g.addColorStop(0.62, 'rgba(255,255,255,0.15)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    }, { clamp: true, linear: true });
    return t;
  };
})();

function glowMat(color, opacity) {
  return new THREE.MeshBasicMaterial({
    map: GLOW_TEX(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
}

/* flat red pool on the road behind the tail — kept in world space (like the
   contact shadow) so body pitch/roll never tips it into the tarmac */
/* heat bloom around a wheel — the discs below read from the side, but a chase
   camera sees the wheels edge-on, so the rotor's glow also spills into the air
   around the wheel as one billboard per corner */
function brakeBloomMat() {
  return new THREE.SpriteMaterial({
    map: GLOW_TEX(), color: 0xff5a18, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
}

function buildBrakePool(spec) {
  const sh = spec.shape;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = glowMat(0xff1c08, 0);
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -3;
  mat.polygonOffsetUnits = -3;
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sh.wid * 1.55, 1, 2.6);
  m.position.y = 0.03;
  m.renderOrder = 3;
  m.frustumCulled = false;
  m.visible = false;
  return m;
}

/* ---------- headlight pool ----------
   The night cars already carry two real spotlights, but a real lamp also
   lays a bright wedge on the tarmac: hot just past the bumper, fanning out
   and gone by ~25 m. A spotlight alone reads flat here because the road
   material is dark and its specular is broad, so the wedge is painted with
   the same additive-gradient trick as the brake pool (no extra light, no
   shadow cost). */
const BEAM_TEX = (() => {
  let t = null;
  return () => {
    if (t) return t;
    t = makeTex(128, 256, (x, w, h) => {
      x.clearRect(0, 0, w, h);
      /* v=0 (canvas bottom) sits at the bumper, v=1 (top) at the far end */
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.20, 'rgba(255,255,255,0.30)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.70)');
      g.addColorStop(1, 'rgba(255,255,255,1)');
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
      /* soften the sides so the cone has no hard edge */
      const e = x.createLinearGradient(0, 0, w, 0);
      e.addColorStop(0, 'rgba(0,0,0,0)');
      e.addColorStop(0.16, 'rgba(0,0,0,1)');
      e.addColorStop(0.84, 'rgba(0,0,0,1)');
      e.addColorStop(1, 'rgba(0,0,0,0)');
      x.globalCompositeOperation = 'destination-in';
      x.fillStyle = e;
      x.fillRect(0, 0, w, h);
      x.globalCompositeOperation = 'source-over';
    }, { clamp: true, linear: true });
    return t;
  };
})();

/* trapezoid, flat on the road: narrow at the nose, wide and faded at 25 m.
   Kept in world space (like the brake pool) so body pitch/roll never tips
   the beam into the tarmac. */
function buildHeadPool(spec) {
  const hw = spec.shape.len / 2;
  const near = 2.9, far = 9.6, len = 25;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -near / 2, 0, 0, near / 2, 0, 0, far / 2, 0, len, -far / 2, 0, len
  ]), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1
  ]), 2));
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({
    map: BEAM_TEX(), color: 0xdcefff, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    side: THREE.DoubleSide
  });
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -4;
  mat.polygonOffsetUnits = -4;
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.04;
  m.renderOrder = 3;
  m.frustumCulled = false;
  m.visible = false;
  m.userData.nose = hw;
  return m;
}

/* ---------- helpers ---------- */
function extrudeShape(pts, depth, bevel = 0.045) {
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (p.length === 4) sh.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    else sh.lineTo(p[0], p[1]);
  }
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.85,
    bevelSegments: 2, curveSegments: 8, steps: 1
  });
  g.translate(0, 0, -depth / 2);
  g.rotateY(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/* plan-taper + tumblehome so the slab becomes a sculpted body */
function sculptBody(geo, L, bodyY, roofY) {
  const pos = geo.attributes.position;
  const span = Math.max(0.001, roofY - bodyY);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const tz = clamp(z / (L * 0.5), -1.25, 1.25);
    const taper = 1 - 0.16 * tz * tz - 0.06 * Math.max(0, tz);
    const ty = clamp((y - bodyY) / span, 0, 1);
    const tumble = 1 - 0.26 * Math.pow(ty, 1.45);
    pos.setX(i, x * taper * tumble);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/* quad spanning the width: pts = [[z,y],[z,y]] bottom->top */
function quadAcross(z1, y1, z2, y2, w1, w2, mat, off) {
  const g = new THREE.BufferGeometry();
  const nz = (y2 - y1), ny = -(z2 - z1);
  const nl = Math.hypot(nz, ny) || 1;
  off = off === undefined ? 0.055 : off;
  const oz = (nz / nl) * off, oy = (ny / nl) * off;
  const v = new Float32Array([
    -w1 / 2, y1 + oy, z1 + oz, w1 / 2, y1 + oy, z1 + oz, w2 / 2, y2 + oy, z2 + oz,
    -w1 / 2, y1 + oy, z1 + oz, w2 / 2, y2 + oy, z2 + oz, -w2 / 2, y2 + oy, z2 + oz
  ]);
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

/* flat side panel at x = ±xo, pts = [[z,y] x4] */
function quadSide(pts, xo, mat) {
  const g = new THREE.BufferGeometry();
  const v = new Float32Array([
    xo, pts[0][1], pts[0][0], xo, pts[1][1], pts[1][0], xo, pts[2][1], pts[2][0],
    xo, pts[0][1], pts[0][0], xo, pts[2][1], pts[2][0], xo, pts[3][1], pts[3][0]
  ]);
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

function makeWheel(r, w, mats, simple, brakeGlow, blurMat) {
  let blurs = null;
  const pivot = new THREE.Group();
  /* ZYX so a hub counter-rotation exactly cancels the car's YXZ tilt */
  pivot.rotation.order = 'ZYX';
  const steer = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(steer); steer.add(spin);

  const tire = new THREE.Mesh(CYL(r, r, w, simple ? 12 : 20), mats.tyre);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  spin.add(tire);

  if (!simple) {
    const rt = RIM_TEX();
    const rimMat = new THREE.MeshStandardMaterial({ map: rt, transparent: true, metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide });
    for (const s of [1, -1]) {
      const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 18), rimMat);
      face.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      face.position.x = s * (w / 2 + 0.006);
      spin.add(face);
    }
    /* the smear disc rides the steer group, not the spin group */
    if (blurMat) {
      blurs = [];
      for (const s of [1, -1]) {
        const bd = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), blurMat);
        bd.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
        bd.position.x = s * (w / 2 + 0.020);
        bd.scale.set(r * 1.92, r * 1.92, 1);
        bd.renderOrder = 4;
        bd.frustumCulled = false;
        bd.visible = false;
        steer.add(bd);
        blurs.push(bd);
      }
    }
  }

  /* brake disc heat — the rotor sits inside this barrel and stays hidden
     behind the rim face, so its temperature is painted on instead: one
     additive disc per wheel face, sharing a material per axle, dark at
     ambient and only lit once the pads have actually done work */
  if (!simple && brakeGlow) {
    for (const s of [1, -1]) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), brakeGlow);
      g.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.position.x = s * (w / 2 + 0.012);
      g.scale.set(r * 1.9, r * 1.9, 1);
      g.renderOrder = 5;
      g.frustumCulled = false;
      spin.add(g);
    }
  }
  return { pivot, steer, spin, blurs };
}

/* ---------- main builder ---------- */
function buildCar(spec, opts = {}) {
  const P = spec.shape, M = carMats(spec);
  const simple = !!opts.simple;
  const grp = new THREE.Group();
  const L = P.len, W = P.wid, hw = L / 2, hwid = W / 2;
  const wheelR = P.wheelR;
  const bodyY = wheelR - 0.03;
  const roofY = P.roof;

  /* profile stations along the length */
  const zNose = hw * 0.965, zHoodF = hw * 0.60, zCowl = hw * 0.24;
  const zRoofF = hw * 0.06, zRoofR = -hw * 0.17, zDeck = -hw * 0.70, zTail = -hw * 0.975;

  /* ---- body ---- */
  const bodyPts = [
    [-hw, bodyY],
    [hw, bodyY],
    [hw, bodyY + 0.12],
    [zNose, P.nose],
    [zHoodF, P.hood],
    [zCowl, P.cowl],
    [zRoofF, roofY],
    [zRoofR, roofY + 0.004],
    [zDeck, P.deck],
    [zTail, P.tail],
    [-hw, P.tail - 0.05],
    [-hw, bodyY]
  ];
  const bev = simple ? 0.03 : 0.04;
  const bodyGeo = sculptBody(extrudeShape(bodyPts, W, bev), L, bodyY, roofY);
  const bevT = bev;                      // extrusion-axis bevel (half-width)
  const bevS = bev * 0.85;               // profile-plane bevel (outward)
  const body = new THREE.Mesh(bodyGeo, M.body);
  body.castShadow = true; body.receiveShadow = true;
  grp.add(body);

  /* ---- underbody ---- */
  const tub = new THREE.Mesh(BOX(W * 0.97, 0.26, L * 0.88), M.dark);
  tub.position.set(0, bodyY - 0.05, 0);
  grp.add(tub);

  /* ---- glazing (offset clear of the bevel) ---- */
  const gOff = bevS + 0.014;
  const glassW = W * 0.78;
  grp.add(quadAcross(zCowl - 0.03, P.cowl + 0.015, zRoofF, roofY - 0.005, glassW, glassW * 0.90, M.glass, gOff));
  grp.add(quadAcross(zRoofR + 0.03, roofY - 0.005, zDeck + 0.02, P.deck + 0.015, glassW * 0.90, glassW * 0.84, M.glass, gOff));

  /* side glass follows the sculpted flank */
  const surfX = (z, y) => {
    const tz = clamp(z / (L * 0.5), -1.25, 1.25);
    const taper = 1 - 0.16 * tz * tz - 0.06 * Math.max(0, tz);
    const ty = clamp((y - bodyY) / (roofY - bodyY), 0, 1);
    return (hwid + bevT) * taper * (1 - 0.26 * Math.pow(ty, 1.45));
  };
  const dlo = [
    [zCowl + 0.04, P.cowl - 0.01],
    [zRoofF + 0.02, roofY - 0.055],
    [zRoofR - 0.03, roofY - 0.055],
    [zDeck + 0.12, P.deck - 0.015]
  ];
  for (const s of [1, -1]) {
    const pts = dlo.map(([z, y]) => [z, y]);
    const g = new THREE.BufferGeometry();
    const x = pts.map(([z, y]) => (surfX(z, y) + 0.012) * s);
    const v = new Float32Array([
      x[0], pts[0][1], pts[0][0], x[1], pts[1][1], pts[1][0], x[2], pts[2][1], pts[2][0],
      x[0], pts[0][1], pts[0][0], x[2], pts[2][1], pts[2][0], x[3], pts[3][1], pts[3][0]
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(v, 3));
    g.computeVertexNormals();
    grp.add(new THREE.Mesh(g, M.glass));
  }

  /* ---- widebody wheel arches ---- */
  const axles = [L * 0.305, -L * 0.295];
  const trackW = hwid + 0.055;
  /* one arch material per car (four arches share it) — same paint as the
     panels, a touch smoother so the lip catches the highlight */
  const archMat = carPaint(spec.body, 0.035);
  archMat.side = THREE.DoubleSide;
  for (const z of axles) {
    for (const s of [1, -1]) {
      const g = new THREE.RingGeometry(wheelR * 1.00, wheelR * 1.30, 20, 1, 0, Math.PI);
      g.rotateY(Math.PI / 2);
      const arch = new THREE.Mesh(g, archMat);
      arch.position.set(s * (hwid + 0.035), wheelR, z);
      grp.add(arch);
    }
  }

  /* ---- side skirts ---- */
  for (const s of [1, -1]) {
    const sk = new THREE.Mesh(BOX(0.12, 0.11, L * 0.30), M.dark);
    sk.position.set(s * (hwid - 0.02), bodyY + 0.01, 0);
    grp.add(sk);
  }

  /* ---- aero ---- */
  const splitter = new THREE.Mesh(BOX(W * 0.92, 0.055, 0.44), M.dark);
  splitter.position.set(0, bodyY - 0.055, hw - 0.10);
  grp.add(splitter);

  const diffuser = new THREE.Mesh(BOX(W * 0.80, 0.11, 0.38), M.dark);
  diffuser.position.set(0, bodyY + 0.01, -hw + 0.14);
  grp.add(diffuser);
  for (const fx of [-0.28, -0.09, 0.09, 0.28]) {
    const fin = new THREE.Mesh(BOX(0.04, 0.12, 0.30), M.chrome);
    fin.position.set(fx * W, bodyY + 0.06, -hw + 0.16);
    grp.add(fin);
  }

  /* ---- face: grille, intakes, lights ---- */
  const grille = new THREE.Mesh(BOX(W * 0.50, 0.10, 0.05), M.dark);
  grille.position.set(0, bodyY + 0.07, hw + 0.005);
  grp.add(grille);
  for (const s of [1, -1]) {
    const intake = new THREE.Mesh(BOX(0.30, 0.085, 0.04), M.dark);
    intake.position.set(s * W * 0.33, bodyY + 0.02, hw + 0.002);
    grp.add(intake);
    const hl = new THREE.Mesh(BOX(0.30, 0.055, 0.05), M.head);
    hl.position.set(s * W * 0.29, P.nose - 0.045, hw - 0.02);
    hl.rotation.y = s * 0.10;
    grp.add(hl);
  }
  /* tail bar */
  const tail = new THREE.Mesh(BOX(W * 0.66, 0.06, 0.05), M.tail);
  tail.position.set(0, P.tail - 0.055, -hw + 0.005);
  grp.add(tail);
  const tail2 = new THREE.Mesh(BOX(W * 0.22, 0.035, 0.04), M.tail);
  tail2.position.set(0, P.tail + 0.015, -hw + 0.01);
  grp.add(tail2);
  /* halo: the lens blooming into the air just behind the bar */
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat(0xff2a12, 0));
  halo.position.set(0, P.tail - 0.03, -hw - 0.07);
  halo.rotation.y = Math.PI;
  halo.scale.set(W * 1.45, 0.60, 1);
  halo.renderOrder = 4;
  halo.frustumCulled = false;
  grp.add(halo);

  /* reverse lamps — two small clear lenses tucked under the tail bar.
     A reversing lamp is white, not red, and it only comes on while the car
     is actually rolling backwards (the same moment the dash reads R). They
     get their own material instead of the shared CarMat one, so lighting
     them on the player never lights the showroom car's lenses too. */
  const revMat = simple ? null : new THREE.MeshStandardMaterial({
    color: 0x24282d, emissive: 0xf0f6ff, emissiveIntensity: 0, toneMapped: false
  });
  let revHalo = null;
  if (!simple) {
    for (const s of [1, -1]) {
      const rl = new THREE.Mesh(BOX(W * 0.15, 0.045, 0.045), revMat);
      rl.position.set(s * W * 0.27, P.tail - 0.125, -hw + 0.006);
      grp.add(rl);
    }
    /* the white bloom the lenses throw into the haze behind the bumper */
    revHalo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat(0xeaf3ff, 0));
    revHalo.position.set(0, P.tail - 0.12, -hw - 0.06);
    revHalo.rotation.y = Math.PI;
    revHalo.scale.set(W * 0.95, 0.30, 1);
    revHalo.renderOrder = 4;
    revHalo.frustumCulled = false;
    grp.add(revHalo);
  }

  /* exhausts */
  for (const s of [1, -1]) {
    const ex = new THREE.Mesh(CYL(0.05, 0.05, 0.12, 8), M.chrome);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(s * 0.26, bodyY + 0.03, -hw + 0.02);
    grp.add(ex);
  }

  /* ---- mirrors ---- */
  if (!simple) {
    for (const s of [1, -1]) {
      const arm = new THREE.Mesh(BOX(0.10, 0.03, 0.05), M.dark);
      arm.position.set(s * (hwid * 0.86 + 0.03), P.cowl + 0.02, zCowl + 0.10);
      grp.add(arm);
      const mir = new THREE.Mesh(BOX(0.085, 0.06, 0.11), M.body);
      mir.position.set(s * (hwid * 0.86 + 0.09), P.cowl + 0.025, zCowl + 0.10);
      grp.add(mir);
    }
    /* bonnet vents */
    for (const s of [1, -1]) {
      const v = new THREE.Mesh(BOX(0.13, 0.012, 0.34), M.dark);
      v.position.set(s * 0.30, P.hood + 0.015, zHoodF + 0.14);
      v.rotation.x = -0.09;
      grp.add(v);
    }
    /* racing stripe */
    if (spec.id !== 'nighthawk') {
      for (const s of [1, -1]) {
        const st = new THREE.Mesh(BOX(0.115, 0.008, L * 0.52), M.accent);
        st.position.set(s * 0.16, P.hood + 0.014, hw * 0.12);
        st.rotation.x = -0.055;
        grp.add(st);
      }
    }
  }

  /* ---- rear wing ---- */
  if (P.spoiler > 0) {
    const wingW = W * (P.spoiler === 2 ? 0.92 : 0.78);
    const wingY = P.tail + (P.spoiler === 2 ? 0.26 : 0.13);
    const wing = new THREE.Mesh(BOX(wingW, 0.05, 0.32), M.accent);
    wing.position.set(0, wingY, -hw + 0.14);
    wing.rotation.x = -0.12;
    wing.castShadow = true;
    grp.add(wing);
    for (const s of [1, -1]) {
      const stay = new THREE.Mesh(BOX(0.05, wingY - P.tail + 0.04, 0.12), M.dark);
      stay.position.set(s * wingW * 0.33, (wingY + P.tail) / 2, -hw + 0.16);
      grp.add(stay);
    }
  }

  /* ---- wheels ---- */
  /* the front rotors do roughly two thirds of the braking, so each axle gets
     its own glow material and the fronts reach orange first */
  const brakeGlowF = simple ? null : glowMat(0xff5a18, 0);
  const brakeGlowR = simple ? null : glowMat(0xff5a18, 0);
  const wheelBlurMat = simple ? null : new THREE.MeshBasicMaterial({
    name: 'wheelBlur', map: WHEEL_BLUR_TEX(), transparent: true, opacity: 0,
    depthWrite: false, side: THREE.DoubleSide
  });
  /* the rear axle gets its own copy of the smear material: under the
     handbrake those wheels stop turning, so their blur has to fall to
     zero while the fronts keep smearing. One shared material could only
     hold one opacity for all four corners */
  const wheelBlurMatR = wheelBlurMat ? wheelBlurMat.clone() : null;
  const wheels = [];
  for (let i = 0; i < 4; i++) {
    const front = i < 2;
    const s = (i % 2 === 0) ? -1 : 1;
    const w = makeWheel(wheelR, 0.27, M, simple, front ? brakeGlowF : brakeGlowR, front ? wheelBlurMat : wheelBlurMatR);
    const baseX = s * trackW, baseZ = front ? axles[0] : axles[1];
    w.pivot.position.set(baseX, wheelR, baseZ);
    grp.add(w.pivot);
    wheels.push({ ...w, front, side: s, baseX, baseY: wheelR, baseZ });
  }
  const brakeBloomF = simple ? null : brakeBloomMat();
  const brakeBloomR = simple ? null : brakeBloomMat();
  if (!simple) {
    for (const wl of wheels) {
      const bm = new THREE.Sprite(wl.front ? brakeBloomF : brakeBloomR);
      bm.position.set(wl.baseX, wheelR, wl.baseZ);
      bm.scale.set(wheelR * 3.6, wheelR * 3.6, 1);
      bm.renderOrder = 5;
      bm.frustumCulled = false;
      grp.add(bm);
    }
  }

  /* ---- night headlights ---- */
  let spots = null;
  if (opts.headlights) {
    spots = [];
    for (const s of [1, -1]) {
      const sp = new THREE.SpotLight(0xdcefff, 4.0, 90, 0.52, 0.5, 1.2);
      sp.position.set(s * W * 0.29, P.nose - 0.04, hw - 0.05);
      sp.target.position.set(s * W * 0.55, -0.7, hw + 24);
      grp.add(sp); grp.add(sp.target);
      spots.push(sp);
    }
  }

  grp.userData = { spec, wheels, tailLight: tail, tailLight2: tail2, tailGlow: halo, spots, headMat: M.head, tailMat: M.tail, bodyMat: M.body, brakeGlowF, brakeGlowR, brakeBloomF, brakeBloomR, wheelBlurMat, wheelBlurMatR, revMat, revHalo };
  return grp;
}

function animateWheels(car, spinDelta, steerAngle, bodyPitch, bodyRoll, wheelOmega, rearLock, rearSpin) {
  const u = car.userData;
  if (!u || !u.wheels) return;
  /* rearLock 0…1: the handbrake cable has grabbed the rear wheels. They
     stop turning and slide, so their smear disc fades with the rolling
     speed that is left (omega × (1 − lock)) instead of the road speed */
  const lock = clamp(rearLock || 0, 0, 1);
  /* rearSpin: extra rotation for the driven wheels only — launch wheelspin,
     where the rears turn faster than the road while the fronts free-roll */
  const extra = rearSpin || 0;
  const omega = wheelOmega || 0;
  /* spin blur: nothing below ~55 km/h (the spokes are still readable and a
     disc there would just dull them), full smear from ~165 km/h up */
  if (u.wheelBlurMat) {
    const b = clamp((Math.abs(omega) - 45) / 95, 0, 1);
    u.wheelBlurMat.opacity = b * 0.82;
    const vis = b > 0.012;
    if (vis !== u.blurVisF) {
      u.blurVisF = vis;
      for (const w of u.wheels) if (w.front && w.blurs) for (const bd of w.blurs) bd.visible = vis;
    }
  }
  if (u.wheelBlurMatR) {
    const b = clamp((Math.abs(omega * (1 - lock)) - 45) / 95, 0, 1);
    u.wheelBlurMatR.opacity = b * 0.82;
    const vis = b > 0.012;
    if (vis !== u.blurVisR) {
      u.blurVisR = vis;
      for (const w of u.wheels) if (!w.front && w.blurs) for (const bd of w.blurs) bd.visible = vis;
    }
  }
  const roll = bodyRoll || 0, pitch = bodyPitch || 0;
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  for (const w of u.wheels) {
    w.spin.rotation.x += spinDelta * (w.front ? 1 : (1 - lock)) + (w.front ? 0 : extra);
    if (w.front) w.steer.rotation.y = steerAngle;
    if (w.baseX === undefined) continue;
    /* The body rolls into a corner and dives under braking; the tyres
       stay square to the road. Counter-rotate each hub by the body's
       roll/pitch (pivot order ZYX cancels the car's YXZ tilt exactly),
       then undo the arc that tilt swings the hub through, so the
       contact patch neither floats above nor sinks into the tarmac. */
    const y1 = (w.baseY + w.baseZ * sp) / cp;     /* hub height after roll */
    const Y = (y1 - w.baseX * sr) / cr;
    w.pivot.position.x = (w.baseX + Y * sr) / cr;
    w.pivot.position.y = Y;
    w.pivot.position.z = (w.baseZ - y1 * sp) / cp;
    w.pivot.rotation.x = -pitch;
    w.pivot.rotation.z = -roll;
  }
}

/* ---------- cockpit: steering wheel + dash lip ----------
   The cockpit camera (camMode 1) looked out over an empty nose — road,
   HUD, and nothing in your hands. Every shipped racer puts the wheel
   there, and it does two jobs: it shows which way you are steering
   before the car has answered, and it makes the view read as sitting
   *in* the car instead of floating over it.
   Drawn as a flat overlay (depth test off, fixed draw order, opacity 1)
   so the bonnet, mirrors or a rear wing can never clip through it. Kept
   small and low-right of frame so it never fights the speedo or the
   nitro bar. Right-hand drive, like the cars most players here sit in. */
function buildCockpitWheel(spec) {
  const accent = (spec && spec.accent !== undefined) ? spec.accent : 0x1d4ed8;
  const grp = new THREE.Group();
  grp.visible = false;
  grp.frustumCulled = false;

  const R = 0.104;
  const flat = { transparent: true, opacity: 1, depthTest: false, depthWrite: false };

  const rimMat = new THREE.MeshStandardMaterial(Object.assign({
    color: 0x15181d, roughness: 0.80, metalness: 0.05,
    emissive: 0x0c1016, emissiveIntensity: 1.0
  }, flat));
  const spokeMat = new THREE.MeshStandardMaterial(Object.assign({
    color: 0x2b3138, roughness: 0.46, metalness: 0.55,
    emissive: 0x141a20, emissiveIntensity: 0.85
  }, flat));
  const accentMat = new THREE.MeshStandardMaterial(Object.assign({
    color: accent, roughness: 0.34, metalness: 0.85,
    emissive: accent, emissiveIntensity: 0.22
  }, flat));

  const parts = [];
  const add = (geo, mat, x, y, z, order) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.renderOrder = order;
    m.frustumCulled = false;
    parts.push(m);
    grp.add(m);
    return m;
  };

  /* rim: a 9-and-3 grip wheel, the shape a track car actually uses */
  add(new THREE.TorusGeometry(R, 0.0125, 8, 44), rimMat, 0, 0, 0, 911);
  /* machined ring just inside the leather */
  add(new THREE.TorusGeometry(R - 0.018, 0.0030, 6, 40), accentMat, 0, 0, 0.0035, 912);

  /* two spokes out to the grips, angled down a touch like a real column */
  const spokeGeo = new THREE.BoxGeometry(R * 0.86, 0.017, 0.010);
  const spL = add(spokeGeo, spokeMat, -R * 0.43, -0.011, 0.002, 913);
  spL.rotation.z = 0.10;
  const spR = add(spokeGeo, spokeMat, R * 0.43, -0.011, 0.002, 913);
  spR.rotation.z = -0.10;

  /* hub + badge */
  const hub = add(new THREE.CylinderGeometry(0.036, 0.039, 0.018, 18), spokeMat, 0, -0.009, 0, 914);
  hub.rotation.x = Math.PI / 2;
  add(new THREE.CircleGeometry(0.014, 16), accentMat, 0, -0.009, 0.012, 915);

  /* column stub, so the wheel is mounted rather than floating */
  const col = add(new THREE.CylinderGeometry(0.016, 0.020, 0.20, 10), rimMat, 0, -0.009, -0.115, 910);
  col.rotation.x = Math.PI / 2;

  grp.userData = { rim: parts[0], radius: R };
  return grp;
}

function disposeCockpitWheel(grp) {
  if (!grp) return;
  grp.traverse(n => {
    if (n.geometry) n.geometry.dispose();
    if (n.material) n.material.dispose();
  });
}

/* ---------- cockpit rear-view mirror ----------
   The cockpit view let you look forward and nothing else: a rival could
   sit on your gearbox for a whole straight and you would never know,
   because the only camera that faces backwards is the chase cam you are
   not using. Every cockpit racer solves this with a mirror, so this is a
   3:1 pane at the top of the windscreen fed by a second camera (see
   updateCockpitMirror in game.js). The glass is a flat overlay like the
   wheel — depth test off, fixed draw order — so the roof, the A-pillars
   and the rear wing can never clip through it.
   The texture arrives with its U axis reversed: a mirror shows you what
   is behind *and* reverses it left to right, which the rear camera's own
   image does not do on its own. */
function buildCockpitMirror(tex) {
  const grp = new THREE.Group();
  grp.visible = false;
  grp.frustumCulled = false;

  const flat = { transparent: true, opacity: 1, depthTest: false, depthWrite: false };

  if (tex) { tex.repeat.set(-1, 1); tex.offset.set(1, 0); }

  /* bezel: a dark plate a hair larger than the glass, then a machined rim */
  const bezel = new THREE.Mesh(
    new THREE.PlaneGeometry(1.07, 0.402),
    new THREE.MeshBasicMaterial(Object.assign({ color: 0x090c10 }, flat))
  );
  bezel.position.z = -0.004;
  bezel.renderOrder = 904;
  bezel.frustumCulled = false;
  grp.add(bezel);

  const rim = new THREE.Mesh(
    new THREE.PlaneGeometry(1.018, 0.352),
    new THREE.MeshBasicMaterial(Object.assign({ color: 0x424b56 }, flat))
  );
  rim.position.z = -0.002;
  rim.renderOrder = 905;
  rim.frustumCulled = false;
  grp.add(rim);

  /* the glass itself — 1 : 1/3, the shape of the render target */
  const glassMat = new THREE.MeshBasicMaterial(Object.assign({
    map: tex || null, color: tex ? 0xffffff : 0x10161d, toneMapped: false
  }, flat));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1 / 3), glassMat);
  glass.renderOrder = 906;
  glass.frustumCulled = false;
  grp.add(glass);

  /* mount tab so the pane hangs off the header instead of floating */
  const mount = new THREE.Mesh(
    new THREE.PlaneGeometry(0.075, 0.055),
    new THREE.MeshBasicMaterial(Object.assign({ color: 0x0d1116 }, flat))
  );
  mount.position.y = 1 / 6 + 0.024;
  mount.renderOrder = 903;
  mount.frustumCulled = false;
  grp.add(mount);

  grp.userData = { glass, glassMat };
  return grp;
}

function disposeCockpitMirror(grp) {
  if (!grp) return;
  grp.traverse(n => {
    if (n.geometry) n.geometry.dispose();
    if (n.material) n.material.dispose();   /* the render target owns the map */
  });
}
