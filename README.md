# Aegis Core

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Render-2ea44f)](https://aegis-core-andleena.onrender.com)

**Live App:** [https://aegis-core-andleena.onrender.com](https://aegis-core-andleena.onrender.com)

> Note: Hosted on Render Free Tier — first load after idle time can take up to ~50 seconds to wake up.

Interactive 3D scroll-story architecture showcase built with Three.js, GSAP ScrollTrigger, and a stage-aware diagnostics drawer.

## Preview

| Desktop | Mobile |
| :---: | :---: |
| ![Aegis Core Desktop Preview](assets/desktop-preview.jpg) | ![Aegis Core Mobile Preview](assets/mobile-preview.jpg) |

## Highlights
- **60fps WebGL Assembly**: Multi-layer icosahedron core, wireframe shell, and counter-rotating torus rings with DPR clamping and pointer parallax.
- **Scroll Choreography**: Scrubbed GSAP timelines synced to architectural chapters (`Perimeter Shield`, `Adaptive Limiter`, `Zero-Trust Mesh`).
- **Stage-Reactive Telemetry**: Lighting, emissive palette, ring cadence, and diagnostics context shift dynamically per scroll stage.
- **Zero Exposed Secrets**: Client-side diagnostics run with deterministic fallbacks so production LLM calls can be routed behind a server/edge worker.

## Run Locally
Install dependencies and start the Node.js backend (required for ES modules, live SSE telemetry, and chaos controls):

```bash
npm install
node server.mjs
```
