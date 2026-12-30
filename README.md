# Moth & Vellum

A 2.5D cut-paper shadow theatre puzzle-platformer set across stacked cardstock depth planes.

## Tech Stack

- React 19 + TypeScript
- Vite 8 + Tailwind CSS v4
- Zustand for state management
- HTML5 Canvas 2D rendering & Web Audio procedural foley

## Local Development

```bash
npm install
npm run dev
```

The dev server starts at `http://localhost:3000`.

## Checks & Build

```bash
npm run lint    # Type-check with tsc --noEmit
npm run build   # Build production bundle into dist/
npm run preview # Preview the production build locally
```

Unit tests use Node's built-in test runner:

```bash
node --import tsx --test "src/**/*.test.ts"
```

## Deployment

Deployment configuration for Cloudflare Workers Static Assets lives in `wrangler.jsonc`, serving the built `./dist` directory as a single-page application.

```bash
npm run build
npx wrangler deploy
```
