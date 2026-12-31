# Aegis Core

Interactive 3D scroll-story architecture showcase built with Three.js, GSAP ScrollTrigger, and a stage-aware diagnostics drawer.

## Highlights
- **60fps WebGL Assembly**: Multi-layer icosahedron core, wireframe shell, and counter-rotating torus rings with DPR clamping and pointer parallax.
- **Scroll Choreography**: Scrubbed GSAP timelines synced to architectural chapters (`Perimeter Shield`, `Adaptive Limiter`, `Zero-Trust Mesh`).
- **Stage-Reactive Telemetry**: Lighting, emissive palette, ring cadence, and diagnostics context shift dynamically per scroll stage.
- **Zero Exposed Secrets**: Client-side diagnostics run with deterministic fallbacks so production LLM calls can be routed behind a server/edge worker.

## Run Locally
Serve the folder over HTTP (required for ES modules):

```bash
python -m http.server 5500
```
## Preview

| Desktop | Mobile |
| :---: | :---: |
| ![Aegis Core Desktop Preview](assets/desktop-preview.jpg) | ![Aegis Core Mobile Preview](assets/mobile-preview.jpg) |
