const STAGE_LABELS = {
  0: 'Core Control Plane',
  1: 'Perimeter Shield',
  2: 'Adaptive Limiter',
  3: 'Zero-Trust Mesh'
};

export function createTelemetryClient() {
  async function fetchMetrics() {
    const res = await fetch('/api/metrics', { cache: 'no-store' });
    if (!res.ok) throw new Error(`Metrics ${res.status}`);
    return res.json();
  }

  async function fetchTraces() {
    const res = await fetch('/api/traces', { cache: 'no-store' });
    if (!res.ok) throw new Error(`Traces ${res.status}`);
    return res.json();
  }

  async function fetchChaos() {
    const res = await fetch('/api/chaos', { cache: 'no-store' });
    if (!res.ok) throw new Error(`Chaos ${res.status}`);
    return res.json();
  }

  async function setChaos(profile, delayMs) {
    const payload = { profile };
    if (typeof delayMs === 'number') payload.delayMs = delayMs;
    const res = await fetch('/api/chaos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`Chaos update ${res.status}`);
    return res.json();
  }

  async function streamDiagnostic({ message, stage = 0, hud = {}, onToken, onDone, onFallback }) {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, stage, hud, stream: true })
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !res.body) {
      const data = await res.json().catch(() => ({}));
      const reply = data.reply || data.error || 'Fallback response';
      onFallback?.({ reply, status: res.status, data });
      return reply;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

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
          const evt = JSON.parse(raw);
          if (evt.token) {
            fullText += evt.token;
            onToken?.(evt.token, fullText, evt);
          }
          if (evt.fallback && evt.reply) {
            fullText = evt.reply;
            onFallback?.({ reply: evt.reply, status: res.status, data: evt });
          }
          if (evt.done) {
            fullText = evt.reply || fullText;
            onDone?.(evt);
          }
        } catch {
          // ignore partial SSE chunk
        }
      }
    }

    return fullText;
  }

  return {
    STAGE_LABELS,
    fetchMetrics,
    fetchTraces,
    fetchChaos,
    setChaos,
    streamDiagnostic
  };
}