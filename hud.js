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
}