# ARKO-WEB

Workforce & site management for a painting company (schildersbedrijf): WhatsApp-driven daily planning parsed by AI, GPS check-in for painters, Extra (overtime) approval, live Netherlands map, payroll reports and automatic weekly PDF reports to the manager's WhatsApp.

```
arko web/
├── backend/                      Express + TypeScript (Railway, 24/7)
│   ├── src/
│   │   ├── config/               env.ts (Zod-validated env), db.ts
│   │   ├── models/               User, Site, WorkLog (pre-save totalEarned), WhatsAppSession,
│   │   │                         SystemSettings, ParseLog, GeocodeCache
│   │   ├── services/
│   │   │   ├── whatsapp/         mongoAuthState.ts (Baileys auth in MongoDB), whatsappService.ts
│   │   │   ├── openaiParser.ts   gpt-4o-mini Structured Outputs parser
│   │   │   ├── geocoder.ts       Google → Nominatim, memory + Mongo cache, 1 req/s throttle
│   │   │   ├── assignmentService.ts  planning, GPS geofence check-in, Extra workflow
│   │   │   ├── messageProcessor.ts   group message → parse → apply → confirm
│   │   │   ├── payroll.ts        (1 + approvedExtra) × dailyRate + carBonus
│   │   │   ├── reportService.ts  per worker / per address / per day / crew
│   │   │   ├── pdfGenerator.ts   pdfkit reports
│   │   │   └── notifier.ts       WhatsApp alerts to the manager
│   │   ├── cron/                 weeklyReportCron.ts (Sun 20:00), dailyCron.ts (23:45 → ABSENT)
│   │   ├── middleware/           JWT auth (httpOnly cookie), error handler
│   │   └── routes/               auth, worker (PWA), admin/* (Zod-validated)
│   └── .env.example
└── frontend/                     Next.js 14 App Router + Tailwind + shadcn-style UI + Leaflet
    ├── src/app/
    │   ├── page.tsx              /  — painter PWA: address, Google Maps, GPS check-in, car toggle, Extra
    │   ├── login/                /login — painter login (phone + PIN)
    │   └── admin/
    │       ├── page.tsx          /admin — manager login (phone + password)
    │       └── (panel)/          /admin/dashboard, workers, sites, reports, whatsapp (QR), settings
    ├── public/                   PWA icons, service worker (sw.js), offline page
    └── .env.example
```

## Business rules (enforced in the backend)

| Rule | Where |
|---|---|
| One `WorkLog` per painter per day (unique `{workerId, date}`); re-posting moves the painter | `models/WorkLog.ts`, `assignWorker()` |
| GPS check-in only within `GEOFENCE_RADIUS_M` (200 m) of the geocoded site | `gpsCheckIn()` |
| `totalPay = (1 + approvedExtra) × dailyRate + (hasCarToday ? carBonus : 0)` — only for `CHECKED_IN` days | `services/payroll.ts`, WorkLog pre-save hook |
| `PENDING` / `REJECTED` extras are never paid (hook forces `extraApproved = 0`) | WorkLog pre-save hook |
| Daily rate and car bonus are snapshotted at check-in, so later rate changes don't alter history | `gpsCheckIn()`, `manualCheckIn()` |
| Extra request → manager gets WhatsApp alert + dashboard toast; Approve / Modify (0.5↔1.0) / Reject | `requestExtra()`, `decideExtra()` |
| A WhatsApp re-post cannot move a painter who already checked in elsewhere (manual override can) | `assignWorker()` |
| Planned-but-never-checked-in painters become `ABSENT` at 23:45 | `cron/dailyCron.ts` |
| Painters with payroll history are deactivated, never hard-deleted | `DELETE /admin/workers/:id` |

## Run locally

Requirements: Node 20+, a MongoDB (local `mongod`, Docker `docker run -p 27017:27017 mongo:7`, or a Railway MongoDB URL).

```powershell
cd backend; copy .env.example .env   # fill in JWT_SECRET, ADMIN_PHONE, ADMIN_PASSWORD, OPENAI_API_KEY
npm install; npm run dev              # http://localhost:4000/api/health
```

```powershell
cd frontend; copy .env.example .env.local
npm install; npm run dev              # http://localhost:3000
```

Log in at `/admin` with `ADMIN_PHONE` / `ADMIN_PASSWORD`. Then:

1. **WhatsApp ulash (QR)** → scan the QR code with the bot's WhatsApp (Linked devices).
2. **Instellingen** → pick the planning group and enter the manager's WhatsApp number.
3. **Schilders** → add painters with WhatsApp aliases (the names the manager types), phone, PIN, daily rate and default car.
4. Post in the group, e.g. `Burak Mehmet\nPopulierenkade 4\nWormerveer` — the planning appears on the map; the manager gets a confirmation.
5. Painters open the site root on their phone, log in with phone + PIN and install it (Android: install button; iPhone: Share → Add to Home Screen). Sessions renew themselves (400-day sliding cookie) until the user logs out.

## Deploy

Step-by-step guide (Uzbek): **[DEPLOY_UZ.md](DEPLOY_UZ.md)** — Railway (MongoDB + backend via Dockerfile) and Vercel (frontend).

## Deploy on Railway (frontend also on Railway — alternative)

Create one Railway project with **three** services from this repository.

### 1. MongoDB
*New → Database → MongoDB*. It exposes `MONGO_URL`.

### 2. Backend
*New → GitHub repo* → **Root Directory** `/backend`, **Railway Config File** `/backend/railway.json` (Dockerfile build, health check `/api/health`, `numReplicas: 1`).

Variables (see `backend/.env.example`):

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `MONGO_URL` | `${{MongoDB.MONGO_URL}}` |
| `JWT_SECRET` | 64+ random chars |
| `ADMIN_PHONE`, `ADMIN_PASSWORD`, `ADMIN_NAME` | first manager login |
| `MANAGER_PHONE` | manager WhatsApp, e.g. `31612345678` (optional, also in UI) |
| `OPENAI_API_KEY` | your key |
| `NOMINATIM_USER_AGENT` | `ARKO-WEB/1.0 (yourdomain.nl)` |
| `GOOGLE_MAPS_API_KEY` | optional |

Important:
- **Keep exactly 1 replica.** Two instances would open two WhatsApp sockets on the same session and kick each other out.
- No volume is needed: the WhatsApp session is stored in the `whatsapp_sessions` collection, so redeploys keep it logged in.
- Railway keeps the service running 24/7 (no sleeping), which the WhatsApp listener and the cron jobs need. Do not enable "App Sleeping" on this service.

### 3. Frontend
*New → GitHub repo* → **Root Directory** `frontend`.

| Variable | Value |
|---|---|
| `BACKEND_URL` | `http://${{backend.RAILWAY_PRIVATE_DOMAIN}}:${{backend.PORT}}` (private network) or the backend's public `https://…up.railway.app` URL |
| `NEXT_TELEMETRY_DISABLED` | `1` |

`BACKEND_URL` is read at **build** time (Next.js rewrites), so redeploy the frontend after changing it. If you use the private-network form, set `PORT=4000` explicitly on the backend so `${{backend.PORT}}` resolves.

Generate a public domain for the **frontend** only (*Settings → Networking → Generate Domain*, or attach your own domain). The browser only ever talks to the frontend; `/api/*` is proxied to the backend, so the login cookie is first-party and works in mobile Safari. The backend needs no public domain if you use the private network.

GPS (`navigator.geolocation`) requires HTTPS, which Railway domains provide.

## API overview

All routes are under `/api`. Worker routes need a WORKER token; `/admin/*` needs an ADMIN token.

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/login` · `/auth/admin/login` · `/auth/logout` | sessions (httpOnly JWT cookie) |
| GET | `/worker/today` | today + tomorrow assignment for the PWA |
| PATCH | `/worker/today/car` | car toggle before check-in |
| POST | `/worker/today/checkin` | `{lat, lng, accuracy, hasCarToday}` → 200 m geofence |
| POST | `/worker/today/extra` | `{amount: 0.5 \| 1}` → PENDING + WhatsApp alert |
| GET/POST/PATCH/DELETE | `/admin/workers` · `/admin/workers/roster?date=` | painters & status matrix |
| GET/POST/PATCH | `/admin/sites` · `/admin/sites/:id/geocode` | addresses |
| GET/POST/PATCH/DELETE | `/admin/worklogs` · `/:id/checkin` · `/:id/extra` · `/extras/pending` | override & approvals |
| GET | `/admin/dashboard/map?day=today\|tomorrow` · `/admin/dashboard/kpis` | dashboard |
| GET | `/admin/reports/worker/:id` · `/site/:id` · `/daily` (+ `?from=&to=`) | reports |
| GET/POST | `/admin/reports/worker/:id/pdf` · `/worker/:id/whatsapp` · `/crew/pdf` · `/crew/whatsapp` | PDFs |
| GET/POST/PUT | `/admin/whatsapp/*` · `/admin/settings` · `/admin/parser/run` · `/admin/parser/logs` | system |

## Notes

- **WhatsApp:** Baileys is an unofficial WhatsApp Web client. Use a dedicated number for the bot; WhatsApp can restrict numbers that behave like spam. The bot only reads the selected group and only messages the manager.
- **PDF fonts:** the built-in Helvetica cannot draw ş/ğ/ı/İ, so those are transliterated. For exact Turkish characters, add a TTF (e.g. DejaVuSans.ttf) to the backend and set `PDF_FONT_PATH`.
- **Geocoding:** Nominatim's free service allows ~1 request/second; results are cached in MongoDB. Addresses that cannot be found are flagged on the dashboard and can be fixed under **Adressen** (re-geocode or enter coordinates).
