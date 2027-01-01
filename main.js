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
      .to(ringTwo.scale, { x: 1.45, y: 1.45, z: 1.45, duration: 1 }, 1)
      .to(innerCore.scale, { x: 1.25, y: 1.25, z: 1.25, duration: 1 }, 2)
      .to(coreGroup.position, { x: 0, y: 0, z: 1.1, duration: 1 }, 2);
  }

  const panels = document.querySelectorAll('.panel[data-stage]');
  panels.forEach((panel) => {
    const stageNum = Number(panel.getAttribute('data-stage')) || 0;

    ScrollTrigger.create({
      trigger: panel,
      start: 'top center',
      end: 'bottom center',
      onEnter: () => applyStage(stageNum),
      onEnterBack: () => applyStage(stageNum)
    });

    if (stageNum === 0 || prefersReducedMotion) return;
    const items = panel.querySelectorAll('h2, p');
    gsap.from(items, {
      y: 40,
      opacity: 0,
      duration: 0.9,
      stagger: 0.15,
      ease: 'power3.out',
      scrollTrigger: {
        trigger: panel,
        start: 'top 72%',
        toggleActions: 'play none none reverse'
      }
    });
  });
}

// Aegis diagnostics drawer
const toggleBtn = document.querySelector('.copilot-toggle');
const drawer = document.querySelector('.copilot-drawer');
const closeBtn = document.querySelector('.copilot-close');
const form = document.querySelector('.copilot-form');
const input = form?.querySelector('input');
const log = document.querySelector('.copilot-log');
const chips = document.querySelectorAll('.copilot-chips button');

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineBold(escapedText) {
  return escapedText
    .replace(/\*\*([\s\S]+?)\*\*/g, '<strong style="color:#e0f2fe;font-weight:700;">$1</strong>')
    .replace(/\*\*/g, '');
}

function formatMarkdownLight(raw) {
  const cleaned = String(raw || '')
    .replace(/```[a-zA-Z]*\n?/g, '')
    .replace(/```/g, '');
  const lines = cleaned.split('\n');
  const out = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push('<br>');
      continue;
    }
    if (trimmed === '---') {
      out.push('<hr style="border:0;border-top:1px solid rgba(125,211,252,0.22);margin:8px 0;">');
      continue;
    }
    const headingMatch = trimmed.match(/^#{1,4}\s+(.*)$/);
    if (headingMatch) {
      const h = formatInlineBold(escapeHtml(headingMatch[1]));
      out.push(`<div style="font-weight:700;color:#7dd3fc;margin:8px 0 4px;">${h}</div>`);
      continue;
    }
    const bulletMatch = trimmed.match(/^[-*]\s+(.*)$/);
    if (bulletMatch) {
      const b = formatInlineBold(escapeHtml(bulletMatch[1]));
      out.push(`<div style="padding-left:12px;margin:2px 0;">• ${b}</div>`);
      continue;
    }
    const p = formatInlineBold(escapeHtml(trimmed));
    out.push(`<div style="margin:2px 0;">${p}</div>`);
  }

  return out.join('');
}

function setDrawerOpen(open) {
  if (!drawer || !toggleBtn) return;
  drawer.classList.toggle('is-open', open);
  drawer.setAttribute('aria-hidden', String(!open));
  toggleBtn.setAttribute('aria-expanded', String(open));
  if (open) input?.focus();
}

function appendMsg(text, sender, isHtml = false) {
  if (!log) return;
  const div = document.createElement('div');
  div.className = `msg ${sender}`;
  if (isHtml) {
    div.innerHTML = text;
  } else {
    div.textContent = text;
  }
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
  return div;
}

function replyFor(query) {
  const q = query.toLowerCase();
  if (q.includes('shield') || q.includes('perimeter') || q.includes('edge') || q.includes('latency')) {
    return 'Perimeter Shield drops malformed packets at PoP edges, keeping origin workers off cold TLS handshakes.';
  }
  if (q.includes('spike') || q.includes('limit') || q.includes('burst')) {
    return 'Adaptive Limiter pairs sliding windows with token debt so sudden bursts degrade gracefully instead of cascading.';
  }
  if (q.includes('mesh') || q.includes('trust') || q.includes('hop')) {
    return 'Zero-Trust Mesh rotates short-lived mTLS identities per hop and enforces policy before payload deserialization.';
  }
  const current = stagePalette[activeStage]?.label || 'Stage 0 · Core';
  return `[${current}] Aegis Core coordinates edge filtering, burst pacing, and mTLS verification without central bottlenecks.`;
}

async function askAegis(query, onToken) {
  const hud = {
    layer: hudLayer?.textContent || '',
    latency: hudLatency?.textContent || '',
    rps: hudRps?.textContent || '',
    blocked: hudBlocked?.textContent || ''
  };

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: query, stage: activeStage, hud, stream: true })
    });
    if (!res.ok) return replyFor(query);

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !res.body) {
      const data = await res.json();
      const text = data?.reply || replyFor(query);
      onToken?.(text);
      return text;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let streamedText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const raw = line.slice(6).trim();
        if (!raw || raw === '[DONE]') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed?.reply) {
            streamedText = parsed.reply;
            onToken?.(streamedText);
          } else if (parsed?.token) {
            streamedText += parsed.token;
            onToken?.(streamedText);
          }
        } catch {
          // ignore partial SSE fragment
        }
      }
    }

    return streamedText.trim() || replyFor(query);
  } catch {
    return replyFor(query);
  }
}

async function submitQuery(text) {
  appendMsg(text, 'user');
  const botBubble = appendMsg('Thinking...', 'bot');
  const reply = await askAegis(text, (partial) => {
    if (!botBubble || !log) return;
    botBubble.innerHTML = formatMarkdownLight(partial);
    log.scrollTop = log.scrollHeight;
  });
  if (botBubble && log) {
    botBubble.innerHTML = formatMarkdownLight(reply);
    log.scrollTop = log.scrollHeight;
  }
}

toggleBtn?.addEventListener('click', () => {
  const isOpen = drawer?.classList.contains('is-open');
  setDrawerOpen(!isOpen);
});

closeBtn?.addEventListener('click', () => setDrawerOpen(false));

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && drawer?.classList.contains('is-open')) {
    setDrawerOpen(false);
  }
});

chips.forEach((chip) => {
  chip.addEventListener('click', () => {
    const q = chip.getAttribute('data-q');
    if (!q) return;
    setDrawerOpen(true);
    submitQuery(q);
  });
});

form?.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input?.value.trim();
  if (!text) return;
  input.value = '';
  submitQuery(text);
});

function tick() {
  const t = clock.getElapsedTime();
  const burstFactor = performance.now() < burstUntil ? 2.4 : 1;

  if (!prefersReducedMotion) {
    innerCore.rotation.y = t * 0.35 * spinBoost * burstFactor;
    innerCore.rotation.x = t * 0.18 * spinBoost * burstFactor;

    outerShell.rotation.y = -t * 0.18 * burstFactor;
    ringOne.rotation.z = t * 0.25 * spinBoost * burstFactor;
    ringTwo.rotation.z = -t * 0.2 * spinBoost * burstFactor;

    coreGroup.rotation.y += (mouse.x * 0.35 - coreGroup.rotation.y) * 0.05;
    coreGroup.rotation.x += (mouse.y * 0.25 - coreGroup.rotation.x) * 0.05;
  }

  if (!gsap || !ScrollTrigger) {
    const maxScroll = Math.max(1, document.body.scrollHeight - window.innerHeight);
    if (progressBar) progressBar.style.width = `${(window.scrollY / maxScroll) * 100}%`;
  }

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

tick();
