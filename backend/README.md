# Community API

Node + Express + Mongoose API service.

## Prerequisites

- Node.js 20+ (tested on Node 24)
- MongoDB running locally or accessible via `MONGODB_URI`

## Setup

1. Install dependencies from the `backend` directory:

```bash
npm install
```

2. Create your environment file from `.env.example`:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

3. Update `.env` values as needed:
   - `PORT` (default `5000`)
   - `MONGODB_URI` (e.g. `mongodb://127.0.0.1:27017/community_api`)
   - `JWT_SECRET` (strong random secret)
   - `ENC_KEY` (strong random key used for phone hashing and encryption)
   - `FRONTEND_ORIGIN` (allowed CORS origin, e.g. `http://localhost:5173`)
   - `GEMINI_API_KEY`, `GEMINI_MODEL`, `SIM_FAIL`

## Run

Development (auto-reloads on file changes):

```bash
npm run dev
```

Production:

```bash
npm start
```

Seed sample demo data (creates demo user with PIN `1234`, placeholder sample services, coarse areas, referrals, and simulated alerts):

```bash
npm run seed
```

Or via HTTP in development: `POST /api/dev/seed`.

## Test

Runs the API test suite (in-memory model stub over real HTTP, Express, bcrypt, JWT, CORS, rate-limiting, and lockout logic):

```bash
npm test
```

## Smoke flow

With the API running and at least one service in the directory, run the end-to-end curl flow:

```bash
bash scripts/smoke.sh
```

Set `BASE_URL` to target a deployed API, for example `BASE_URL=https://your-host.example bash scripts/smoke.sh`. The script registers a fresh account, checks the five-attempt PIN lockout, adds and accepts a contact, configures escalation, exercises failed and successful simulated alerts, creates and withdraws a referral, files and looks up a report, and fetches analytics. It does not print the generated phone numbers, request bodies, or auth token. The alert failure/success pair uses the `x-sim-fail` simulation override, which takes precedence over the `SIM_FAIL` process default.

## Deployment

The neutral deployment names are project `community-platform` and service `community-api`.

- **Render:** use `backend/render.yaml` as the Blueprint file. It sets the monorepo root directory, install command, `sh scripts/start.sh`, health check, and required environment variables.
- **Railway:** create project `community-platform` and service `community-api`, set the service root directory to `backend`, and use the included `railway.json`. The start command is `sh scripts/start.sh` (equivalent to `npm start`).
- Set `MONGODB_URI`, `JWT_SECRET`, `ENC_KEY`, and `FRONTEND_ORIGIN` in the host environment. `GEMINI_API_KEY` may be left blank when scripted chat fallback is desired. Keep `SIM_FAIL=false` outside simulation runs.

## Implemented Endpoints

- `GET /api/health` — service health check
- `POST /api/auth/register` — register with `{ phone, pin, language }`, returns `{ token, user }`
- `POST /api/auth/login` — login with `{ phone, pin }`, returns `{ token, user }` (enforces progressive PIN lockout: 15m after 5 failed attempts, doubling on each further lockout, returning `429 { error: { code: 'LOCKED', retryAfterSeconds } }` without revealing account existence)
- `GET /api/me` — authenticated user profile
- `PATCH /api/me` — update `{ language, disguise, onboarded, offlineSmsFallback, offlineSave }`

Rate limiting (`express-rate-limit`) is mounted on `/api/auth`, `/api/chat`, `/api/reports`, and `/api/sim-sms`.
