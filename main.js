import * as THREE from 'three';

const canvas = document.querySelector('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0, 7);

// Lights
const ambient = new THREE.AmbientLight(0xffffff, 0.35);
scene.add(ambient);

const keyLight = new THREE.DirectionalLight(0x6ea8fe, 2.2);
keyLight.position.set(5, 5, 5);
scene.add(keyLight);

const rimLight = new THREE.PointLight(0x22d3ee, 3, 20);
rimLight.position.set(-4, -3, 3);
scene.add(rimLight);

// Aegis Core assembly
const coreGroup = new THREE.Group();
scene.add(coreGroup);

const innerGeo = new THREE.IcosahedronGeometry(1.1, 1);
const innerMat = new THREE.MeshStandardMaterial({
  color: 0x38bdf8,
  emissive: 0x0ea5e9,
  emissiveIntensity: 0.45,
  metalness: 0.7,
  roughness: 0.2
});
const innerCore = new THREE.Mesh(innerGeo, innerMat);
coreGroup.add(innerCore);

const shellGeo = new THREE.IcosahedronGeometry(1.65, 1);
const shellMat = new THREE.MeshBasicMaterial({
  color: 0x7dd3fc,
  wireframe: true,
  transparent: true,
  opacity: 0.28
});
const outerShell = new THREE.Mesh(shellGeo, shellMat);
coreGroup.add(outerShell);

const ringGeo = new THREE.TorusGeometry(2.3, 0.04, 16, 100);
const ringMat = new THREE.MeshStandardMaterial({
  color: 0xe2e8f0,
  metalness: 0.9,
  roughness: 0.15
});
const ringOne = new THREE.Mesh(ringGeo, ringMat);
ringOne.rotation.x = Math.PI / 2.4;
coreGroup.add(ringOne);

const ringTwo = ringOne.clone();
ringTwo.rotation.y = Math.PI / 3;
ringTwo.scale.setScalar(1.15);
coreGroup.add(ringTwo);

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Subtle mouse tilt
const mouse = { x: 0, y: 0 };
window.addEventListener('pointermove', (e) => {
  if (prefersReducedMotion) return;
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

const clock = new THREE.Clock();
let activeStage = 0;
let spinBoost = 1;
let burstUntil = 0;
let burstTimer = null;

const stagePalette = {
  0: {
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    label: 'Stage 0 · Core',
    hud: 'Core Idle',
    latency: '14ms',
    rps: '42.1k',
    blocked: '128/s',
    boost: 1.0
  },
  1: {
    color: 0x22d3ee,
    emissive: 0x0891b2,
    label: 'Stage 1 · Perimeter Shield',
    hud: 'Edge Shield',
    latency: '9ms',
    rps: '68.4k',
    blocked: '1.9k/s',
    boost: 1.25
  },
  2: {
    color: 0x60a5fa,
    emissive: 0x2563eb,
    label: 'Stage 2 · Adaptive Limiter',
    hud: 'Burst Control',
    latency: '11ms',
    rps: '114.2k',
    blocked: '8.4k/s',
    boost: 1.65
  },
  3: {
    color: 0x34d399,
    emissive: 0x059669,
    label: 'Stage 3 · Zero-Trust Mesh',
    hud: 'mTLS Verified',
    latency: '13ms',
    rps: '96.7k',
    blocked: '412/s',
    boost: 1.15
  }
};

const drawerTitle = document.querySelector('.copilot-title');
const progressBar = document.querySelector('.progress-bar');
const hudLayer = document.querySelector('.hud-layer');
const hudLatency = document.querySelector('#hud-latency');
const hudRps = document.querySelector('#hud-rps');
const hudBlocked = document.querySelector('#hud-blocked');
const burstBtn = document.querySelector('.hud-burst');
const navButtons = document.querySelectorAll('.stage-nav button');

function syncHudMetrics(spec) {
  if (hudLatency) hudLatency.textContent = spec.latency;
  if (hudRps) hudRps.textContent = spec.rps;
  if (hudBlocked) hudBlocked.textContent = spec.blocked;
}

function applyStage(stageIndex) {
  activeStage = stageIndex;
  const spec = stagePalette[stageIndex] || stagePalette[0];
  spinBoost = spec.boost;
  innerMat.color.setHex(spec.color);
  innerMat.emissive.setHex(spec.emissive);

  if (drawerTitle) drawerTitle.textContent = `Aegis Diagnostics · ${spec.label}`;
  if (hudLayer) hudLayer.textContent = spec.hud;
  if (performance.now() >= burstUntil) syncHudMetrics(spec);

  navButtons.forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.getAttribute('data-jump')) === stageIndex);
  });
}

function triggerBurst() {
  const now = performance.now();
  burstUntil = now + 3200;
  burstBtn?.classList.add('is-active');
  if (hudLayer) hudLayer.textContent = 'Spike Absorbing';
  innerMat.emissiveIntensity = 1.15;

  clearInterval(burstTimer);
  const tickBurst = () => {
    if (performance.now() >= burstUntil) {
      clearInterval(burstTimer);
      burstBtn?.classList.remove('is-active');
      innerMat.emissiveIntensity = 0.45;
      applyStage(activeStage);
      return;
    }
    const rps = (240 + Math.random() * 85).toFixed(1);
    const blocked = (24 + Math.random() * 14).toFixed(1);
    const p99 = Math.round(15 + Math.random() * 6);
    if (hudLatency) hudLatency.textContent = `${p99}ms`;
    if (hudRps) hudRps.textContent = `${rps}k`;
    if (hudBlocked) hudBlocked.textContent = `${blocked}k/s`;
  };
  tickBurst();
  burstTimer = setInterval(tickBurst, 260);
}

burstBtn?.addEventListener('click', triggerBurst);

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetStage = btn.getAttribute('data-jump');
    const targetPanel = document.querySelector(`.panel[data-stage="${targetStage}"]`);
    targetPanel?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  });
});

// Scroll-driven choreography
const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;

if (gsap && ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger);

  gsap.to('.progress-bar', {
    width: '100%',
    ease: 'none',
    scrollTrigger: {
      trigger: '.story',
      start: 'top top',
      end: 'bottom bottom',
      scrub: true
    }
  });

  if (!prefersReducedMotion) {
    const reveal = gsap.timeline({
      scrollTrigger: {
        trigger: '.story',
        start: 'top top',
        end: 'bottom bottom',
        scrub: 1.1
      }
    });

    reveal
      .to(coreGroup.position, { x: 1.8, y: 0.2, z: -0.6, duration: 1 }, 0)
      .to(outerShell.scale, { x: 1.35, y: 1.35, z: 1.35, duration: 1 }, 0)
      .to(ringOne.position, { z: 0.8, duration: 1 }, 0.35)
      .to(coreGroup.position, { x: -1.6, y: -0.15, z: 0.4, duration: 1 }, 1)
      .to(ringTwo.scale, { x: 1.45, y: 1.45, z: 1.45, duration: 1
