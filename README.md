# NEO TOKYO — Cyberpunk 2077 Clone

A browser-playable cyberpunk city game built with Next.js and Three.js:
title screen, five missions, vehicles, and a procedurally generated neon
city you can drive and fight through.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

## Saves: offline-first, database optional

Progress is always saved in the browser (`localStorage`), so the game builds
and runs with **no database and no environment variables** — including on
static/free hosting.

If you set `DATABASE_URL` to a Postgres connection string, saves are also
mirrored to the server (per-browser cookie identity) via `/api/save`, and a
server save takes precedence on load. See `.env.example`.

`GET /api/health` reports which mode is active:

- No database: `{ "ok": true, "database": "not configured", "save": "local" }`
- With database: `{ "ok": true, "database": "connected", "save": "server" }`

## Scripts

- `npm run dev` — development server
- `npm run build` — production build (works without `DATABASE_URL`)
- `npm run typecheck` — TypeScript check
- `npm run lint` — ESLint

## License

MIT
