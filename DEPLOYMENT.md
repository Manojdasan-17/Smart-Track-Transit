# SMART TRACK — Developer Deployment Guide

A real-time village bus tracking platform built on **MERN** (MongoDB, Express, React, Node.js) with TypeScript, WebSockets, Leaflet maps, and Progressive Web App (PWA) install support for both laptop and mobile.

## Project File Map

### Server & Backend
| File | Purpose |
| --- | --- |
| `server.ts` | Express API server, WebSocket live updates (`/ws`), auth middleware, and Vite/static frontend serving |
| `server/transitService.ts` | Core transit business logic (search, live tracking, GPS route detection, stop progression, admin CRUD, analytics) |
| `server/mongoDatabase.ts` | MongoDB driver adapter syncing all collections (`stops`, `routes`, `buses`, `drivers`, `trips`, `alerts`, `meta`) |
| `server/initialTransitData.ts` | Initial catalog (44 villages/stops, 26 bidirectional routes, 130 buses, 8 drivers, 130 trips, 2 alerts) auto-seeded on first run |

### Frontend (`src/`)
| File | Purpose |
| --- | --- |
| `src/App.tsx` | Portal router (`/`, `/driver`, `/admin`, `/routes`), slide-out side menu, global stop-alert watcher, and live reconnect bar |
| `src/components/PassengerHome.tsx` | Village search form, saved favorite routes, nearby buses, live services, and alerts |
| `src/components/BusSearchResults.tsx` | Next available buses summary card, exact departure/arrival times, remaining distance/ETA |
| `src/components/LiveTrackingView.tsx` | Live bus map, route progress bar, stop-by-stop distance/ETA timeline, previous-stop auto alerts, share link |
| `src/components/RoutesDirectory.tsx` | Browse all active routes and calculate village-to-village distance and travel time |
| `src/components/DriverDashboard.tsx` | Driver sign-in, GPS Signal Check, Detect My Route, live GPS sharing, auto-stop toggle, one-tap delay reporting |
| `src/components/AdminDashboard.tsx` | Full operations control (villages, stops, routes, buses, drivers, assignments, trips, alerts, reports) |
| `src/components/VillageTimetablePanel.tsx` | Per-village next available buses table and village-to-village timetable checker in Admin Dashboard |
| `src/components/StopLocationPicker.tsx` | Interactive Leaflet map pin picker for adding/editing village bus stops |
| `src/components/ErrorBoundary.tsx` | Recovery screen preventing unexpected runtime errors from blanking the UI |

### Configuration & Assets
| File | Purpose |
| --- | --- |
| `.env.example` | Server environment variable template (never commit real secrets) |
| `vite.config.ts` | Vite + Tailwind CSS + PWA manifest & service worker configuration |
| `public/` | App SVG mark and crisp PNG icons for desktop/mobile install |

## Environment Variables

Configure these in your hosting provider's Secrets / Environment settings (do **not** prefix secrets with `VITE_`):

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | Recommended | MongoDB Atlas or server connection string (`mongodb://` or `mongodb+srv://`). If omitted, the server safely runs with a local JSON fallback (`data/transit-store.json`). |
| `MONGODB_DB_NAME` | Optional | MongoDB database name (defaults to `smart_track`). |
| `ADMIN_PASSCODE` | Production | Overrides the first-run Admin setup form and disables demo Admin login. |
| `ALLOW_DEMO_LOGIN` | Optional | Set to `false` in production to disable one-click demo Driver/Admin sign-in buttons. |
| `PORT` | Optional | Server port (defaults to `3000`). |

## Build & Deploy Steps

```bash
# 1. Install dependencies
npm install

# 2. Type-check the codebase
npm run lint

# 3. Build the production frontend into dist/
npm run build

# 4. Start the Express + WebSocket + MongoDB server
npm start
```

### Verify After Deployment
- Open `/api/health` and confirm:
  - `"status": "ok"`
  - `"mode": "mongodb"` and `"connected": true` (when `MONGODB_URI` is set)
  - Collection counts show `44` stops, `26` routes, `130+` buses, and `130+` trips (auto-seeded on first connection).
- Open `/`, `/driver`, `/admin`, and `/routes` directly to confirm SPA routing works cleanly.
- Before sharing publicly, set `ADMIN_PASSCODE` and `ALLOW_DEMO_LOGIN=false` in production environment variables.
