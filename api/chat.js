import crypto from 'node:crypto';
import { CircuitBreaker, buildDiagnosticContext } from '../lib/diagnostics.js';

const MODEL = 'gemini-3.5-flash-lite';
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:streamGenerateContent?alt=sse`;
const breaker = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 15000 });

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function buildFallbackReply(ctx, reason) {
  return [
    `[${ctx.profile.name} · Degraded Mode]`,
    `Upstream check failed (${reason}); failure mode remains ${ctx.profile.focus}.`,
    `Immediate mitigation: ${ctx.profile.defaultMitigation}`
  ].join(' ');
}

async function fetchGeminiStream(apiKey, systemPrompt, message, signal) {
  const payload = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: [{ text: message }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 360 }
  };

  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(payload),
        signal
      });
      if (res.ok && res.body) return res;
      const text = await res.text();
      lastErr = new Error(`Gemini ${res.status}: ${text.slice(0, 260)}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) {
      lastErr = e;
    }
    if (attempt === 0) await sleep(250 + Math.floor(Math.random() * 150));
  }
  throw lastErr || new Error('Upstream unavailable');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const started = performance.now();
  const requestId = crypto.randomUUID().slice(0, 8);
  const { message, stage = 0, hud = {}, stream = true } = req.body || {};

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Message is required', requestId });
  }

  const ctx = buildDiagnosticContext({
    message,
    stage,
    hud,
    breakerState: breaker.snapshot()
  });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return res.status(503).json({
      fallback: true,
      reply: buildFallbackReply(ctx, 'GEMINI_API_KEY missing'),
      breaker: breaker.snapshot(),
      requestId
    });
  }

  if (!breaker.canRequest()) {
    const snap = breaker.snapshot();
    return res.status(503).json({
      fallback: true,
      reply: buildFallbackReply(ctx, `circuit open (${snap.cooldownRemainingMs}ms left)`),
      breaker: snap,
      requestId
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);

  try {
    const upstream = await fetchGeminiStream(
      apiKey,
      ctx.systemPrompt,
      ctx.cleanMessage,
      controller.signal
    );

    if (!stream || typeof res.writeHead !== 'function') {
      const raw = await upstream.text();
      const chunks = [...raw.matchAll(/"text"\s*:\s*"((?:\\.|[^"\\])*)"/g)].map((m) =>
        JSON.parse(`"${m[1]}"`)
      );
      const reply = chunks.join('').trim();
      if (!reply) throw new Error('Empty model stream');
      breaker.recordSuccess();
      const latencyMs = Math.round(performance.now() - started);
      return res.status(200).json({
        reply,
        source: 'gemini',
        stage: ctx.stage,
        breaker: breaker.snapshot(),
        requestId,
        latencyMs
      });
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Request-Id': requestId
    });

    const reader = upstream.body.getReader();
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
        const jsonStr = line.slice(6).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(jsonStr);
          const token = parsed?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
          if (token) {
            fullText += token;
            res.write(`data: ${JSON.stringify({ token, requestId, stage: ctx.stage })}\n\n`);
          }
        } catch {
          // ignore partial SSE fragment
        }
      }
    }

    const finalReply = fullText.trim();
    if (!finalReply) throw new Error('Empty final SSE response');

    breaker.recordSuccess();
    const latencyMs = Math.round(performance.now() - started);
    res.write(
      `data: ${JSON.stringify({
        done: true,
        reply: finalReply,
        source: 'gemini',
        stage: ctx.stage,
        breaker: breaker.snapshot(),
        requestId,
        latencyMs
      })}\n\n`
    );
    res.end();
  } catch (err) {
    breaker.recordFailure();
    const snap = breaker.snapshot();
    const latencyMs = Math.round(performance.now() - started);
    console.error(`[${requestId}] Aegis error (${snap.state}):`, err?.message || err);

    const fallbackReply = buildFallbackReply(ctx, err?.name === 'AbortError' ? 'timeout' : 'upstream error');

    if (!res.headersSent) {
      return res.status(502).json({
        fallback: true,
        reply: fallbackReply,
        breaker: snap,
        requestId,
        latencyMs
      });
    }

    res.write(
      `data: ${JSON.stringify({
        fallback: true,
        error: 'Stream interrupted',
        reply: fallbackReply,
        breaker: snap,
        requestId,
        latencyMs
      })}\n\n`
    );
    res.end();
  } finally {
    clearTimeout(timer);
  }
}
