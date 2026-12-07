/* ============================================================
   GK Connector Bridge — core.js
   Shared UI: 3D scene, nav, tilt, reveal
   Runs on every page. Fails safe: if three.js cannot load,
   the CSS background still looks complete.
   ============================================================ */

/* ---------------- nav ---------------- */
function initNav() {
  const toggle = document.getElementById("navToggle");
  const nav = document.getElementById("mainNav");

  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.addEventListener("click", (e) => {
      if (e.target.closest(".tab")) nav.classList.remove("open");
    });
  }

  // mark the current page
  const here = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  document.querySelectorAll("#mainNav .tab").forEach((a) => {
    const href = (a.getAttribute("href") || "").split("/").pop().toLowerCase();
    if (href === here || (here === "" && href === "index.html")) {
      a.classList.add("active");
    }
  });
}

/* ---------------- reveal on scroll ---------------- */
function initReveal() {
  const items = document.querySelectorAll(".reveal");
  if (!items.length) return;

  if (!("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("in"));
    return;
  }

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
  );

  items.forEach((el, i) => {
    el.style.transitionDelay = Math.min(i * 60, 320) + "ms";
    io.observe(el);
  });
}

/* ---------------- 3D tilt on cards (pointer devices only) ---------------- */
function initTilt() {
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!fine || reduce) return;

  document.querySelectorAll(".card, .stat, .nav-card").forEach((el) => {
    el.classList.add("tilt");
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty("--ry", (px * 7).toFixed(2) + "deg");
      el.style.setProperty("--rx", (-py * 7).toFixed(2) + "deg");
    });
    el.addEventListener("pointerleave", () => {
      el.style.setProperty("--ry", "0deg");
      el.style.setProperty("--rx", "0deg");
    });
  });
}

/* ---------------- three.js scene ---------------- */
async function initScene() {
  const canvas = document.getElementById("gl");
  if (!canvas) return;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) { canvas.style.display = "none"; return; }

  let THREE;
  try {
    THREE = await import("https://unpkg.com/three@0.160.0/build/three.module.js");
  } catch (e) {
    canvas.style.display = "none"; // CSS background carries the page
    return;
  }

  const isSmall = window.innerWidth < 760;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isSmall, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSmall ? 1.25 : 1.6));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x04050c, 0.055);

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 120);
  camera.position.set(0, 0, 14);

  /* particles */
  const count = isSmall ? 700 : 1800;
  const positions = new Float32Array(count * 3);
  const spread = 34;

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * spread;
    positions[i * 3 + 1] = (Math.random() - 0.5) * spread;
    positions[i * 3 + 2] = (Math.random() - 0.5) * spread;
  }

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));

  const pMat = new THREE.PointsMaterial({
    color: 0x8ea2ff,
    size: isSmall ? 0.11 : 0.085,
    transparent: true,
    opacity: 0.75,
    sizeAttenuation: true,
    depthWrite: false,
  });

  const points = new THREE.Points(pGeo, pMat);
  scene.add(points);

  /* wireframe solid */
  const icoGeo = new THREE.IcosahedronGeometry(4.1, 1);
  const icoMat = new THREE.MeshBasicMaterial({
    color: 0x7c5cff,
    wireframe: true,
    transparent: true,
    opacity: 0.28,
  });
  const ico = new THREE.Mesh(icoGeo, icoMat);
  ico.position.set(0, 0, -4);
  scene.add(ico);

  const ringGeo = new THREE.TorusGeometry(7.4, 0.012, 8, 160);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.32 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2.6;
  ring.position.z = -3;
  scene.add(ring);

  /* pointer parallax */
  const pointer = { x: 0, y: 0 };
  const target = { x: 0, y: 0 };

  window.addEventListener("pointermove", (e) => {
    target.x = (e.clientX / window.innerWidth - 0.5) * 2;
    target.y = (e.clientY / window.innerHeight - 0.5) * 2;
  }, { passive: true });

  /* scroll depth */
  let scrollY = 0;
  window.addEventListener("scroll", () => { scrollY = window.scrollY; }, { passive: true });

  let visible = true;
  document.addEventListener("visibilitychange", () => { visible = !document.hidden; });

  let raf = null;
  const clock = new THREE.Clock();

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!visible) return;

    const t = clock.getElapsedTime();

    pointer.x += (target.x - pointer.x) * 0.045;
    pointer.y += (target.y - pointer.y) * 0.045;

    points.rotation.y = t * 0.035 + pointer.x * 0.22;
    points.rotation.x = pointer.y * 0.16;

    ico.rotation.y = t * 0.16 + pointer.x * 0.35;
    ico.rotation.x = t * 0.1 + pointer.y * 0.28;
    ico.position.y = Math.sin(t * 0.6) * 0.35;

    ring.rotation.z = t * 0.12;

    camera.position.x = pointer.x * 0.9;
    camera.position.y = -pointer.y * 0.7 - scrollY * 0.0022;
    camera.lookAt(0, 0, -3);

    renderer.render(scene, camera);
  }

  frame();

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  window.addEventListener("pagehide", () => {
    if (raf) cancelAnimationFrame(raf);
    renderer.dispose();
  });
}

/* ---------------- boot ---------------- */
function bootCore() {
  initNav();
  initReveal();
  initTilt();
  initScene();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootCore);
} else {
  bootCore();
}
