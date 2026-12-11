# Agent Studio Frontend

React + TypeScript + Vite authoring UI for creating headless enterprise AI agents.

## Standalone Run

1. Install dependencies: `npm install`
2. Run against the built-in browser mock: `npm run dev`
3. Run against the local backend simulator on port `8080`: `VITE_BUILDER_MODE=http npm run dev` (Vite proxies `/agent-builder` to `http://localhost:8080`; override with `BUILDER_PROXY_TARGET`).

## Scripts

- `npm run dev` — Start Vite dev server
- `npm run build` — Production build to `dist/`
- `npm test` — Run Vitest unit tests (and optional live integration test when `BUILDER_URL` is set)
- `npm run lint` — Type-check with TypeScript
