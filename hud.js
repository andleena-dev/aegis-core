import { createTelemetryClient } from './telemetry.js';

const client = createTelemetryClient();

export function mountAegisHud({ getStage, onStageChange, onInjectPrompt } = {}) {
  const host = document.createElement('aside');
  host.id = 'aegis-telemetry-hud';
  host.innerHTML = `
    <style>
      #aegis-telemetry-hud {
        position: fixed;
        right: 16px;
        bottom: 76px;
        width: 340px;
        max-height: 70vh;
        overflow: auto;
        z-index: 9999;
        background: rgba(11, 15, 23, 0.92);
        color: #e6edf3;
        border: 1px solid rgba(125, 211, 252, 0.28);
        border-radius: 12px;
        padding: 12px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 12px;
        backdrop-filter: blur(10px);
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
      }
      #aegis-telemetry-hud .hud-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
      }
      #aegis-telemetry-hud .hud-title {
        font-weight: 700;
        color: #7dd3fc;
        letter-spacing: 0.04em;
      }
      #aegis-telemetry-hud .hud-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 6px;
        margin-bottom: 10px;
      }
      #aegis-telemetry-hud .hud-kpi {
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 8px;
        padding: 6px 8px;
      }
      #aegis-telemetry-hud .hud-kpi span {
        display: block;
        font-size: 10px;
        color: #94a3b8;
      }
      #aegis-telemetry-hud .hud-kpi strong {
        font-size: 13px;
        color: #f8fafc;
      }
      #aegis-telemetry-hud .hud-chaos {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        margin-bottom: 10px;
      }
      #aegis-telemetry-hud button {
        background: rgba(56, 189, 248, 0.14);
        color: #e0f2fe;
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 6px;
        padding: 4px 7px;
        font-size: 11px;
        cursor: pointer;
      }
      #aegis-telemetry-hud button.active {
        background: #0284c7;
        border-color: #38bdf8;
        color: #fff;
      }
      #aegis-telemetry-hud .hud-traces {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-height: 150px;
        overflow: auto;
      }
      #aegis-telemetry-hud .hud-trace-row {
        display: flex;
        justify-content: space-between;
        gap: 6px;
        padding: 4px 6px;
        border-radius: 6px;
        background: rgba(255, 255, 255, 0.03);
        font-size: 11px;
      }
      #aegis-telemetry-hud .hud-trace-row.err {
        border-left: 3px solid #f87171;
      }
      #aegis-telemetry-hud .hud-trace-row.ok {
        border-left: 3px solid #34d399;
      }
    </style>
    <div class="hud-top">
      <span class="hud-title">AEGIS TELEMETRY</span>
      <div>
        <button id="hud-export" type="button">Export</button>
        <button id="hud-toggle" type="button">Min</button>
      </div>
    </div>
    <div id="hud-body">
      <div class="hud-grid">
        <div class="hud-kpi"><span>TOTAL TRACES</span><strong id="kpi-total">0</strong></div>
        <div class="hud-kpi"><span>P95 LATENCY</span><strong id="kpi-p95">0ms</strong></div>
        <div class="hud-kpi"><span>ERROR RATE</span><strong id="kpi-err">0%</strong></div>
        <div class="hud-kpi"><span>CHAOS MODE</span><strong id="kpi-chaos">clear</strong></div>
      </div>
      <div class="hud-chaos">
        <button data-chaos="clear" type="button">Clear</button>
        <button data-chaos="latency_spike" type="button">Latency</button>
        <button data-chaos="upstream_503" type="button">503</button>
        <button data-chaos="burst_flood" type="button">429 Flood</button>
      </div>
      <div class="hud-traces" id="hud-traces"></div>
    </div>
  `;

  document.body.appendChild(host);

  let latestMetrics = null;
  let latestTraces = [];
  let latestChaos = null;
  let collapsed = false;

  const bodyEl = host.querySelector('#hud-body');
  const toggleBtn = host.querySelector('#hud-toggle');
  const exportBtn = host.querySelector('#hud-export');
  const tracesEl = host.querySelector('#hud-traces');

  toggleBtn.addEventListener('click', () => {
    collapsed = !collapsed;
    bodyEl.style.display = collapsed ? 'none' : 'block';
    toggleBtn.textContent = collapsed ? 'Open' : 'Min';
  });

  exportBtn.addEventListener('click', () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      activeStage: getStage ? getStage() : 0,
      chaos: latestChaos,
      metrics: latestMetrics,
      traces: latestTraces
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aegis-postmortem-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  host.querySelectorAll('[data-chaos]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const profile = btn.getAttribute('data-chaos');
      await client.setChaos(profile);
      await refresh();
    });
  });

  async function refresh() {
    try {
      const [m, t, c] = await Promise.all([
        client.fetchMetrics(),
        client.fetchTraces(),
        client.fetchChaos()
      ]);
      latestMetrics = m.summary || {};
      latestTraces = t.traces || [];
      latestChaos = c.active || {};

      host.querySelector('#kpi-total').textContent = String(latestMetrics.total ?? 0);
      host.querySelector('#kpi-p95').textContent = `${latestMetrics.p95DurationMs ?? 0}ms`;
      host.querySelector('#kpi-err').textContent = `${latestMetrics.errorRatePct ?? 0}%`;
      host.querySelector('#kpi-chaos').textContent = latestChaos.id || 'clear';

      host.querySelectorAll('[data-chaos]').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-chaos') === latestChaos.id);
      });

      tracesEl.innerHTML = latestTraces
        .slice(0, 8)
        .map((tr) => {
          const isErr = Number(tr.status) >= 400;
          return `
            <div class="hud-trace-row ${isErr ? 'err' : 'ok'}" title="${(tr.preview || '').replace(/"/g, '&quot;')}">
              <span>S${tr.stage ?? 0} · ${tr.status}</span>
              <span>${tr.durationMs ?? 0}ms</span>
            </div>
          `;
        })
        .join('');
    } catch {
      // keep HUD resilient during restarts
    }
  }

  refresh();
  const timer = setInterval(refresh, 3000);

  return {
    refresh,
    streamDiagnostic: client.streamDiagnostic,
    setStage: (s) => onStageChange?.(s),
    injectPrompt: (p) => onInjectPrompt?.(p),
    destroy: () => {
      clearInterval(timer);
      host.remove();
    }
  };
}(function () {
  const style = document.createElement('style');
  style.id = 'aegis-pro-layout';
  style.textContent = `
    #aegis-telemetry-hud {
      position: fixed !important;
      left: 20px !important;
      bottom: 20px !important;
      right: auto !important;
      top: auto !important;
      z-index: 40 !important;
      max-width: min(360px, calc(100vw - 420px)) !important;
      transition: transform 0.22s ease, opacity 0.22s ease;
    }
    #aegis-telemetry-hud.aegis-collapsed {
      width: auto !important;
      max-height: 48px !important;
      overflow: hidden !important;
    }
    .aegis-topbar-actions {
      position: fixed;
      top: 18px;
      right: 20px;
      z-index: 60;
      display: flex;
      gap: 8px;
    }
    .aegis-pill-btn {
      background: rgba(9, 18, 28, 0.82);
      color: #e6f4ff;
      border: 1px solid rgba(94, 234, 212, 0.35);
      border-radius: 999px;
      padding: 7px 14px;
      font: 600 12px/1 system-ui, sans-serif;
      cursor: pointer;
      backdrop-filter: blur(10px);
    }
    .aegis-pill-btn:hover { border-color: #5eead4; }
    #aegis-showcase-modal {
      position: fixed;
      inset: 0;
      z-index: 10000;
      display: none;
      align-items: center;
      justify-content: center;
      background: rgba(3, 8, 15, 0.84);
      backdrop-filter: blur(12px);
      padding: 24px;
    }
    #aegis-showcase-modal.open { display: flex; }
    .aegis-showcase-card {
      width: min(820px, 100%);
      background: #07111c;
      border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 18px;
      padding: 24px;
      color: #e2e8f0;
      box-shadow: 0 24px 80px rgba(0,0,0,0.65);
    }
    .aegis-reel-bar {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 18px;
    }
    .aegis-reel-seg { height: 4px; border-radius: 999px; background: rgba(148,163,184,0.25); overflow: hidden; }
    .aegis-reel-seg > i { display: block; height: 100%; width: 0%; background: #34d399; transition: width 0.35s ease; }
    .aegis-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 16px 0; }
    .aegis-mini-card { background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(148,163,184,0.2); border-radius: 12px; padding: 12px; font-size: 13px; }
    @media (max-width: 900px) {
      #aegis-telemetry-hud { max-width: calc(100vw - 40px) !important; }
      .aegis-grid-3 { grid-template-columns: 1fr; }
    }
  `;
  document.head.appendChild(style); const p1 = document.createElement('div'); p1.innerHTML = `<style id="aegis-phase1-dock">
  .aegis-topbar-actions { top: 14px !important; right: 16px !important; z-index: 10020 !important; gap: 8px !important; }
  .telemetry-hud {
    position: fixed !important;
    top: 64px !important;
    right: 16px !important;
    bottom: auto !important;
    left: auto !important;
    z-index: 9980 !important;
  }
  #aegis-telemetry-hud {
    position: fixed !important;
    left: 50% !important;
    right: auto !important;
    bottom: 20px !important;
    top: auto !important;
    transform: translateX(-50%) !important;
    width: min(860px, calc(100vw - 48px)) !important;
    max-height: 240px !important;
    overflow-y: auto !important;
    z-index: 9990 !important;
    backdrop-filter: blur(12px) !important;
  }
</style><style id="aegis-mobile-ask-fix">@media (max-width: 640px) { #aegis-telemetry-hud { display: block !important; visibility: visible !important; opacity: 1 !important; bottom: 88px !important; max-height: 132px !important; width: calc(100vw - 24px) !important; z-index: 99999 !important; } body.aegis-diag-open #aegis-telemetry-hud { opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; } .copilot-toggle, button.copilot-toggle { position: fixed !important; right: 14px !important; bottom: 14px !important; z-index: 2147483647 !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; visibility: visible !important; opacity: 1 !important; pointer-events: auto !important; transform: none !important; } }</style>`; if (p1.firstElementChild) document.head.appendChild(p1.firstElementChild);

  const beats = [
    { tag: '01 / OVERVIEW', title: 'Aegis Core - Zero-Trust Systems Command', body: 'Inspect live 3D architecture stages, isolate 502/503/429 anomalies, and ask context-aware diagnostics in one workspace.' },
    { tag: '02 / HOW IT WORKS', title: 'Telemetry + Gemini Triage Loop', body: 'Every request records hop latency and status traces; click any stage (Core, Shield, Limiter, Mesh) to run targeted root-cause checks.' },
    { tag: '03 / UNIQUENESS', title: 'Chaos Simulation Meets Proof', body: 'Unlike static dashboards, you can trigger Latency, 503, or 429 Flood modes and verify recovery in real time.' },
    { tag: '04 / SHARE & SCALE', title: 'Built for Teams & Architecture Reviews', body: 'Export JSON/CSV traces, share a reproducible local demo with teammates, or embed the diagnostics drawer into ops workflows.' }
  ];

  const bar = document.createElement('div');
  bar.className = 'aegis-topbar-actions';
  bar.innerHTML = '<button class="aegis-pill-btn" id="aegis-open-reel">Watch Showcase</button><button class="aegis-pill-btn" id="aegis-share-link">Copy Share Pitch</button>';
  document.body.appendChild(bar);

  const modal = document.createElement('div');
  modal.id = 'aegis-showcase-modal';
  modal.innerHTML = `
    <div class="aegis-showcase-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <span id="aegis-beat-tag" style="font:700 12px monospace;color:#34d399;"></span>
        <button class="aegis-pill-btn" id="aegis-close-reel">Skip / Close</button>
      </div>
      <div class="aegis-reel-bar" id="aegis-reel-bars"></div>
      <h2 id="aegis-beat-title" style="margin:0 0 8px;font-size:24px;color:#f8fafc;"></h2>
      <p id="aegis-beat-body" style="margin:0;color:#94a3b8;line-height:1.6;"></p>
      <div class="aegis-grid-3">
        <div class="aegis-mini-card"><strong>Fast Triage</strong><br/>Spot 502/503 spikes with p95 context.</div>
        <div class="aegis-mini-card"><strong>Interactive Stages</strong><br/>Switch Shield, Limiter & Mesh seamlessly.</div>
        <div class="aegis-mini-card"><strong>Exportable Proof</strong><br/>Download traces for audits & demos.</div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <div style="display:flex;gap:8px;">
          <button class="aegis-pill-btn" id="aegis-prev-beat">Prev</button>
          <button class="aegis-pill-btn" id="aegis-next-beat">Next</button>
        </div>
        <button class="aegis-pill-btn" id="aegis-enter-app" style="background:#10b981;color:#041016;border-color:#34d399;">Enter Live Workspace</button>
      </div>
    </div>`;
  document.body.appendChild(modal);

  let idx = 0, timer = null;
  const renderBeat = () => {
    const b = beats[idx];
    document.getElementById('aegis-beat-tag').textContent = b.tag;
    document.getElementById('aegis-beat-title').textContent = b.title;
    document.getElementById('aegis-beat-body').textContent = b.body;
    const bars = document.getElementById('aegis-reel-bars');
    if (!bars.dataset.ready) { bars.innerHTML = beats.map((_, i) => '<div class="aegis-reel-seg"><i></i></div>').join(''); bars.dataset.ready = '1'; } [...bars.children].forEach((seg, i) => { seg.firstElementChild.style.width = i <= idx ? '100%' : '0%'; });
  };
  const openModal = () => {
    idx = 0; renderBeat(); modal.classList.add('open');
    clearInterval(timer);
    timer = setInterval(() => { idx = (idx + 1) % beats.length; renderBeat(); }, 4500);
  };
  const closeModal = () => { clearInterval(timer); modal.classList.remove('open'); sessionStorage.setItem('aegis_reel_seen', '1'); };

  document.getElementById('aegis-open-reel').onclick = openModal;
  document.getElementById('aegis-close-reel').onclick = closeModal;
  document.getElementById('aegis-enter-app').onclick = closeModal;
  document.getElementById('aegis-prev-beat').onclick = () => { idx = (idx - 1 + beats.length) % beats.length; renderBeat(); clearInterval(timer); timer = setInterval(() => { idx = (idx + 1) % beats.length; renderBeat(); }, 4500); };
  document.getElementById('aegis-next-beat').onclick = () => { idx = (idx + 1) % beats.length; renderBeat(); clearInterval(timer); timer = setInterval(() => { idx = (idx + 1) % beats.length; renderBeat(); }, 4500); };
  document.getElementById('aegis-share-link').onclick = async () => {
    const pitch = 'Check out Aegis Core - interactive zero-trust mesh & telemetry diagnostics with live Gemini triage (localhost:3000).';
    try { await navigator.clipboard.writeText(pitch); } catch (_) {}
    alert('Share pitch copied!');
  };
  if (!sessionStorage.getItem('aegis_reel_seen')) setTimeout(openModal, 400);
})();

window.addEventListener('DOMContentLoaded', () => {
  const btn = document.querySelector('.copilot-toggle');
  const hud = document.getElementById('aegis-telemetry-hud');
  const closeBtn = document.querySelector('.copilot-close');
  const drawer = document.querySelector('.copilot-drawer');
  let busy = false;
  let timer = null;
  const syncMobileHud = () => {
    if (busy) return;
    busy = true;
    try {
      const isMobile = window.innerWidth <= 640;
      const drawerOpen = Boolean(drawer && drawer.getAttribute('aria-hidden') === 'false');
      if (drawer && drawer.getAttribute('aria-hidden') === 'true' && closeBtn && drawer.contains(document.activeElement)) {
        closeBtn.blur();
      }
      document.body.classList.toggle('aegis-diag-open', isMobile && drawerOpen);
      if (btn && isMobile) {
        btn.style.setProperty('position', 'fixed', 'important');
        btn.style.setProperty('right', '14px', 'important');
        btn.style.setProperty('bottom', '14px', 'important');
        btn.style.setProperty('z-index', '2147483647', 'important');
        btn.style.setProperty('display', 'inline-flex', 'important');
        btn.style.setProperty('visibility', 'visible', 'important');
        btn.style.setProperty('opacity', '1', 'important');
      }
      if (hud) {
        if (!isMobile) {
          hud.style.removeProperty('display');
          hud.style.removeProperty('bottom');
          hud.style.removeProperty('max-height');
          hud.style.removeProperty('opacity');
          hud.style.removeProperty('visibility');
          hud.style.removeProperty('pointer-events');
        } else {
          hud.style.setProperty('display', 'block', 'important');
          hud.style.setProperty('bottom', '88px', 'important');
          hud.style.setProperty('max-height', '132px', 'important');
          hud.style.setProperty('opacity', drawerOpen ? '0' : '1', 'important');
          hud.style.setProperty('visibility', drawerOpen ? 'hidden' : 'visible', 'important');
          hud.style.setProperty('pointer-events', drawerOpen ? 'none' : 'auto', 'important');
        }
      }
    } finally {
      busy = false;
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(syncMobileHud, 120);
  };
  syncMobileHud();
  if (drawer) {
    new MutationObserver(schedule).observe(drawer, { attributes: true, attributeFilter: ['aria-hidden', 'class'] });
  }
  window.addEventListener('resize', schedule);
});
window.addEventListener('DOMContentLoaded', () => {
  const dockDesktopHud = () => {
    const hud = document.getElementById('aegis-telemetry-hud');
    if (!hud) return;
    let st = document.getElementById('aegis-desktop-hud-dock');
    if (!st) {
      st = document.createElement('style');
      st.id = 'aegis-desktop-hud-dock';
      document.head.appendChild(st);
    }
    if (window.innerWidth <= 640) {
      st.textContent = '';
      return;
    }
    const allEls = Array.from(document.querySelectorAll('div,section,aside,nav,ul,ol'));
    const shieldCard = allEls.find(el =>
      el !== hud &&
      /EDGE SHIELD|CORE IDLE/i.test(el.textContent || '') &&
      el.getBoundingClientRect().width > 220 &&
      el.getBoundingClientRect().height < 220 &&
      el.getBoundingClientRect().top < 240
    );
    const r = shieldCard ? shieldCard.getBoundingClientRect() : null;
    const sbW = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    const cardGap = r ? Math.max(0, Math.round(window.innerWidth - r.right - sbW)) : 0;
    const rightPx = cardGap <= 28 ? sbW : Math.round(window.innerWidth - r.right);
    const widthPx = r ? Math.round(r.width) : 340;
    const topPx = r ? Math.round(r.bottom + 12) : 196;
    const drawerOpen = Boolean(document.querySelector('.copilot-drawer[aria-hidden="false"]'));
    const maxH = drawerOpen ? 185 : 350;
    st.textContent = `@media (min-width: 641px) {
      #aegis-telemetry-hud {
        position: fixed !important;
        top: ${topPx}px !important;
        right: ${rightPx}px !important;
        left: auto !important;
        bottom: auto !important;
        width: ${widthPx}px !important;
        max-width: ${widthPx}px !important;
        max-height: ${maxH}px !important;
        margin: 0 !important;
        transform: none !important;
        border-radius: 14px !important;
        z-index: 40 !important;
      }
    }`;
  };
  dockDesktopHud();
  const drawer = document.querySelector('.copilot-drawer');
  if (drawer) {
    new MutationObserver(() => setTimeout(dockDesktopHud, 60)).observe(drawer, { attributes: true, attributeFilter: ['aria-hidden', 'class'] });
  }
  window.addEventListener('resize', () => setTimeout(dockDesktopHud, 80));
  setTimeout(dockDesktopHud, 400);
});
window.addEventListener('DOMContentLoaded', () => {
  const dockDesktopHud = () => {
    const hud = document.getElementById('aegis-telemetry-hud');
    if (!hud) return;
    let st = document.getElementById('aegis-desktop-hud-dock');
    if (!st) {
      st = document.createElement('style');
      st.id = 'aegis-desktop-hud-dock';
      document.head.appendChild(st);
    }
    if (window.innerWidth <= 640) {
      st.textContent = '';
      return;
    }
    const allEls = Array.from(document.querySelectorAll('div,section,aside,nav,ul,ol'));
    const dotsEl = allEls.find(el => {
      if (el === hud || el.contains(hud) || hud.contains(el)) return false;
      const r = el.getBoundingClientRect();
      const children = el.children ? Array.from(el.children) : [];
      const looksLikeDots = children.length >= 3 && children.length <= 8 &&
        children.every(c => {
          const cr = c.getBoundingClientRect();
          return cr.width > 0 && cr.width <= 30 && cr.height > 0 && cr.height <= 30;
        });
      return looksLikeDots && r.height > 28 && r.height < 260;
    });
    if (dotsEl) {
      dotsEl.style.setProperty('position', 'fixed', 'important');
      dotsEl.style.setProperty('left', '24px', 'important');
      dotsEl.style.setProperty('right', 'auto', 'important');
      dotsEl.style.setProperty('top', '76px', 'important');
      dotsEl.style.setProperty('bottom', 'auto', 'important');
      dotsEl.style.setProperty('display', 'flex', 'important');
      dotsEl.style.setProperty('flex-direction', 'column', 'important');
      dotsEl.style.setProperty('align-items', 'center', 'important');
      dotsEl.style.setProperty('gap', '10px', 'important');
      dotsEl.style.setProperty('opacity', '1', 'important');
      dotsEl.style.setProperty('visibility', 'visible', 'important');
      dotsEl.style.setProperty('z-index', '60', 'important');
    }
    const shieldCard = allEls.find(el =>
      el !== hud &&
      /EDGE SHIELD|CORE IDLE/i.test(el.textContent || '') &&
      el.getBoundingClientRect().width > 220 &&
      el.getBoundingClientRect().height < 220 &&
      el.getBoundingClientRect().top < 240
    );
    const r = shieldCard ? shieldCard.getBoundingClientRect() : null;
    const sbW = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    const cardGap = r ? Math.max(0, Math.round(window.innerWidth - r.right - sbW)) : 0;
    const rightPx = r ? (cardGap <= 28 ? sbW : Math.round(window.innerWidth - r.right)) : sbW;
    const widthPx = r ? Math.round(r.width) : 340;
    const topPx = r ? Math.round(r.bottom + 12) : 196;
    const drawerOpen = Boolean(document.querySelector('.copilot-drawer[aria-hidden="false"]'));
    const maxH = drawerOpen ? 185 : 350;
    st.textContent = `@media (min-width: 641px) {
      #aegis-telemetry-hud {
        position: fixed !important;
        top: ${topPx}px !important;
        right: ${rightPx}px !important;
        left: auto !important;
        bottom: auto !important;
        width: ${widthPx}px !important;
        max-width: ${widthPx}px !important;
        max-height: ${maxH}px !important;
        margin: 0 !important;
        transform: none !important;
        border-radius: 14px !important;
        z-index: 40 !important;
      }
    }`;
  };
  dockDesktopHud();
  const drawer = document.querySelector('.copilot-drawer');
  if (drawer) {
    new MutationObserver(() => setTimeout(dockDesktopHud, 60)).observe(drawer, { attributes: true, attributeFilter: ['aria-hidden', 'class'] });
  }
  window.addEventListener('resize', () => setTimeout(dockDesktopHud, 80));
  setTimeout(dockDesktopHud, 400);
});
// === AEGIS PHASE 2.1: RECOVERY DIFF & INCIDENT BRIEF ===
window.addEventListener('DOMContentLoaded', () => {
  const hud = document.getElementById('aegis-telemetry-hud');
  if (!hud || hud.dataset.aegisPhase21Bound === '1') return;
  hud.dataset.aegisPhase21Bound = '1';

  let baselineSnapshot = null;
  let latestSnapshot = null;

  const getHudText = () => {
    const clone = hud.cloneNode(true);
    clone.querySelectorAll('#aegis-recovery-brief-bar, #aegis-replay-scrubber, #aegis-stage-chips-bar').forEach(n => n.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim();
  };

  const extractMetrics = () => {
    const t = getHudText();
    const traces = (t.match(/TOTAL\s*TRACES\s*([0-9]+)/i) || [])[1] || '0';
    const p95 = (t.match(/P95\s*LATENCY\s*([0-9]+(?:\.[0-9]+)?\s*ms)/i) || [])[1] || 'n/a';
    const err = (t.match(/ERROR\s*RATE\s*([0-9]+(?:\.[0-9]+)?\s*%)/i) || [])[1] || 'n/a';
    const activeBtn = hud.querySelector('button.active, [aria-pressed="true"]');
    const mode = (activeBtn && /clear|latency|503|429/i.test(activeBtn.textContent || ''))
      ? activeBtn.textContent.trim()
      : (((t.match(/CHAOS\s*MODE\s*([a-zA-Z0-9_-]+)/i) || [])[1]) || 'clear');
    return { mode, traces, err, p95, at: new Date().toLocaleTimeString() };
  };

  const box = document.createElement('div');
  box.id = 'aegis-recovery-brief-bar';
  box.style.cssText = 'margin-top:8px;padding:8px;border:1px solid rgba(56,189,248,0.28);border-radius:10px;background:rgba(15,23,42,0.72);font-size:11px;line-height:1.35;color:#cbd5e1;';
  box.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
      <strong style="color:#7dd3fc;">Recovery Diff</strong>
      <button type="button" id="aegis-copy-brief-btn" style="padding:3px 8px;border-radius:6px;border:1px solid rgba(125,211,252,0.45);background:rgba(14,116,144,0.35);color:#e0f2fe;font-size:11px;cursor:pointer;">Copy Brief</button>
    </div>
    <div id="aegis-recovery-diff-text">Before: idle | After: pending (trigger Latency/503/429, then Clear)</div>
  `;
  hud.appendChild(box);

  const diffEl = box.querySelector('#aegis-recovery-diff-text');
  const copyBtn = box.querySelector('#aegis-copy-brief-btn');

  const renderDiff = () => {
    const cur = extractMetrics();
    if (baselineSnapshot && latestSnapshot) {
      diffEl.textContent = `Before (${baselineSnapshot.mode}): err ${baselineSnapshot.err}, p95 ${baselineSnapshot.p95} -> After (clear): err ${latestSnapshot.err}, p95 ${latestSnapshot.p95}`;
    } else if (baselineSnapshot) {
      diffEl.textContent = `Incident captured (${baselineSnapshot.mode}): err ${baselineSnapshot.err}, p95 ${baselineSnapshot.p95} - click Clear to record After`;
    } else {
      diffEl.textContent = `Current: ${cur.mode} | err ${cur.err} | p95 ${cur.p95}`;
    }
  };

  const buildBrief = () => {
    const cur = extractMetrics();
    return [
      'AEGIS CORE — INCIDENT BRIEF',
      `Timestamp: ${new Date().toISOString()}`,
      `Current State: mode=${cur.mode}, traces=${cur.traces}, err=${cur.err}, p95=${cur.p95}`,
      baselineSnapshot
        ? `Before Recovery (${baselineSnapshot.mode} @ ${baselineSnapshot.at}): err=${baselineSnapshot.err}, p95=${baselineSnapshot.p95}`
        : 'Before Recovery: not captured',
      latestSnapshot
        ? `After Recovery (clear @ ${latestSnapshot.at}): err=${latestSnapshot.err}, p95=${latestSnapshot.p95}`
        : 'After Recovery: pending'
    ].join('\n');
  };

  copyBtn.addEventListener('click', async () => {
    const text = buildBrief();
    try {
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = 'Copied';
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      copyBtn.textContent = 'Copied';
    }
    setTimeout(() => { copyBtn.textContent = 'Copy Brief'; }, 1400);
  });

  hud.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button');
    if (!btn || btn.id === 'aegis-copy-brief-btn') return;
    if (/latency|503|429/i.test(btn.textContent || '')) {
      setTimeout(() => { baselineSnapshot = extractMetrics(); renderDiff(); }, 250);
    } else if (/clear/i.test(btn.textContent || '')) {
      setTimeout(() => { latestSnapshot = extractMetrics(); renderDiff(); }, 250);
    }
  });

  const chipsBar = document.createElement('div');
  chipsBar.id = 'aegis-stage-chips-bar';
  chipsBar.style.cssText = 'margin-top:8px;padding:8px;border:1px solid rgba(168,85,247,0.3);border-radius:10px;background:rgba(15,23,42,0.72);font-size:11px;color:#e9d5ff;';
  const stages = [
    { label: 'Core', prompt: 'Diagnose Aegis Core baseline latency and trace health.' },
    { label: 'Perimeter', prompt: 'Review Perimeter Shield protection against 503 upstream faults.' },
    { label: 'Limiter', prompt: 'Explain Adaptive Limiter behavior during 429 flood traffic.' },
    { label: 'Zero-Trust', prompt: 'Audit Zero-Trust Mesh recovery diff after clearing chaos.' }
  ];
  chipsBar.innerHTML = '<div style="margin-bottom:5px;"><strong style="color:#d8b4fe;">Ask Aegis Stage Chips</strong></div><div style="display:flex;flex-wrap:wrap;gap:5px;"></div>';
  const chipWrap = chipsBar.lastElementChild;

  const sendToDrawer = (prompt) => {
    const toggle = document.querySelector('.copilot-toggle, button.copilot-toggle');
    const drawer = document.querySelector('.copilot-drawer');
    if (drawer && drawer.getAttribute('aria-hidden') === 'true' && toggle) toggle.click();
    setTimeout(() => {
      const input = document.querySelector('.copilot-drawer textarea, .copilot-drawer input[type="text"], #aegis-ask-input');
      if (input) {
        input.focus();
        input.value = prompt;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const sendBtn = document.querySelector('.copilot-drawer button[type="submit"], .copilot-send');
      if (sendBtn && input && input.value) sendBtn.click();
    }, 120);
  };

  stages.forEach((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = s.label;
    b.style.cssText = 'padding:3px 7px;border-radius:6px;border:1px solid rgba(216,180,254,0.4);background:rgba(88,28,135,0.35);color:#f3e8ff;font-size:10.5px;cursor:pointer;';
    b.addEventListener('click', () => sendToDrawer(s.prompt));
    chipWrap.appendChild(b);
  });
  hud.appendChild(chipsBar);

  const history = [];
  const maxFrames = 40;
  const panel = document.createElement('div');
  panel.id = 'aegis-replay-scrubber';
  panel.style.cssText = 'margin-top:8px;padding:8px;border:1px solid rgba(148,163,184,0.3);border-radius:10px;background:rgba(15,23,42,0.72);font-size:11px;color:#cbd5e1;';
  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
      <strong style="color:#93c5fd;">Replay Scrubber</strong>
      <span id="aegis-replay-meta" style="color:#94a3b8;font-size:10px;">0/0</span>
    </div>
    <input id="aegis-replay-range" type="range" min="0" max="0" value="0" style="width:100%;cursor:pointer;" />
    <div id="aegis-replay-frame" style="margin-top:4px;color:#e2e8f0;font-size:10.5px;">Waiting for telemetry frames...</div>
  `;
  hud.appendChild(panel);

  const range = panel.querySelector('#aegis-replay-range');
  const meta = panel.querySelector('#aegis-replay-meta');
  const frameEl = panel.querySelector('#aegis-replay-frame');

  const showFrame = (idx) => {
    const item = history[idx];
    if (!item) return;
    meta.textContent = `${idx + 1}/${history.length}`;
    frameEl.textContent = `[${item.at}] mode=${item.mode} | traces=${item.traces} | err=${item.err} | p95=${item.p95}`;
  };

  const recordFrame = () => {
    const snap = extractMetrics();
    const prev = history[history.length - 1];
    if (!prev || prev.mode !== snap.mode || prev.err !== snap.err || prev.p95 !== snap.p95 || prev.traces !== snap.traces) {
      history.push(snap);
      if (history.length > maxFrames) history.shift();
      range.max = String(Math.max(0, history.length - 1));
      range.value = String(history.length - 1);
      showFrame(history.length - 1);
    }
  };

  range.addEventListener('input', () => showFrame(Number(range.value) || 0));
  setInterval(recordFrame, 1500);
  setTimeout(() => { recordFrame(); renderDiff(); }, 450);
});
// === AEGIS PHASE 3.2: SHOWCASE AUTO-DIM & COMPACT DOCK ===
window.addEventListener('DOMContentLoaded', () => {
  const hud = document.getElementById('aegis-telemetry-hud');
  if (!hud || hud.dataset.aegisPhase32Bound === '1') return;
  hud.dataset.aegisPhase32Bound = '1';

  const style = document.createElement('style');
  style.id = 'aegis-phase3-showcase-style';
  style.textContent = `
    body.aegis-showcase-active .copilot-toggle,
    body.aegis-showcase-active .share-pitch-btn,
    body.aegis-showcase-active [class*="showcase"] {
      transition: opacity 280ms ease;
    }
    body.aegis-showcase-active.aegis-chrome-dimmed .copilot-toggle {
      opacity: 0.35;
    }
    body.aegis-showcase-active.aegis-chrome-dimmed .copilot-toggle:hover {
      opacity: 1;
    }
  `;
  document.head.appendChild(style);

  let dimTimer = null;
  let showcaseActive = false;

  const scheduleDim = () => {
    clearTimeout(dimTimer);
    document.body.classList.remove('aegis-chrome-dimmed');
    if (!showcaseActive) return;
    dimTimer = setTimeout(() => {
      document.body.classList.add('aegis-chrome-dimmed');
    }, 2600);
  };

  document.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button, a');
    if (!btn) return;
    const label = (btn.textContent || '').trim();
    if (/watch showcase/i.test(label)) {
      showcaseActive = true;
      document.body.classList.add('aegis-showcase-active');
      hud.classList.add('aegis-collapsed');
      scheduleDim();
    } else if (/exit|stop|close/i.test(label) && showcaseActive) {
      showcaseActive = false;
      document.body.classList.remove('aegis-showcase-active', 'aegis-chrome-dimmed');
    }
  });

  ['mousemove', 'keydown', 'scroll', 'touchstart'].forEach((evt) => {
    window.addEventListener(evt, scheduleDim, { passive: true });
  });
});
// === AEGIS PHASE 3.3: COLLAPSE TOGGLE FIX ===
window.addEventListener('DOMContentLoaded', () => {
  const hud = document.getElementById('aegis-telemetry-hud');
  if (!hud || hud.dataset.aegisPhase33Bound === '1') return;
  hud.dataset.aegisPhase33Bound = '1';

  const fixStyle = document.createElement('style');
  fixStyle.id = 'aegis-phase33-expand-fix';
  fixStyle.textContent = `
    #aegis-telemetry-hud:not(.aegis-collapsed) {
      max-height: calc(100vh - 245px) !important;
      overflow-y: auto !important;
    }
    #aegis-telemetry-hud.aegis-collapsed > :not(.hud-top):not(#aegis-recovery-brief-bar) {
      display: none !important;
    }
  `;
  document.head.appendChild(fixStyle);

  hud.addEventListener('click', (ev) => {
    const minBtn = ev.target.closest('button');
    const isMin = minBtn && /^(min|max|expand|collapse)$/i.test((minBtn.textContent || '').trim());
    const clickedHeader = ev.target.closest('.hud-top') && !ev.target.closest('button');
    if (isMin || (hud.classList.contains('aegis-collapsed') && clickedHeader)) {
      ev.preventDefault();
      ev.stopPropagation();
      hud.classList.toggle('aegis-collapsed');
      if (minBtn && isMin) {
        minBtn.textContent = hud.classList.contains('aegis-collapsed') ? 'Max' : 'Min';
      }
    }
  }, true);
});
// === AEGIS ASK-BUTTON ALWAYS VISIBLE FIX ===
(() => {
  const s = document.createElement('style');
  s.id = 'aegis-ask-always-visible';
  s.textContent = `
    .copilot-toggle, button.copilot-toggle {
      position: fixed !important;
      right: 16px !important;
      bottom: 16px !important;
      z-index: 2147483647 !important;
      display: inline-flex !important;
      visibility: visible !important;
      opacity: 1 !important;
      pointer-events: auto !important;
    }
  `;
  document.head.appendChild(s);
})();
// === AEGIS DRAWER OVERLAP FIX ===
(() => {
  const s = document.createElement('style');
  s.id = 'aegis-drawer-overlap-fix';
  s.textContent = `
    body.aegis-drawer-open #aegis-telemetry-hud {
      opacity: 0.12 !important;
      pointer-events: none !important;
      transition: opacity 180ms ease;
    }
    body.aegis-drawer-open #aegis-telemetry-hud:hover {
      opacity: 1 !important;
      pointer-events: auto !important;
    }
  `;
  document.head.appendChild(s);

  let wasOpen = false;
  const syncDrawerState = () => {
    const drawer = document.querySelector('.copilot-drawer.open, .copilot-drawer.is-open, .aegis-drawer.open, [data-open="true"][class*="drawer"]');
    const visible = !!(drawer && drawer.getBoundingClientRect().width > 120 && drawer.getBoundingClientRect().height > 160 && getComputedStyle(drawer).display !== 'none' && getComputedStyle(drawer).visibility !== 'hidden');
    document.body.classList.toggle('aegis-drawer-open', visible);
    const hud = document.getElementById('aegis-telemetry-hud');
    if (hud && visible && !wasOpen) hud.classList.add('aegis-collapsed');
    if (hud && !visible && wasOpen) hud.classList.remove('aegis-collapsed');
    wasOpen = visible;
  };

  new MutationObserver(syncDrawerState).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'data-open'] });
  setInterval(syncDrawerState, 500);
})();
