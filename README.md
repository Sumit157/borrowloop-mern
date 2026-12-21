# BorrowLoop

BorrowLoop is a local-first community borrowing and lending marketplace, built for the Frigga Cloud assessment. Members can share listings, request items, coordinate handover and return, receive notifications, and review completed transactions. The assessment demo runs entirely on the local machine; it does not require hosting, cloud storage, paid services, or an external database.

![BorrowLoop local dashboard with synthetic demo data](assets/screenshots/local-demo-dashboard.png)

## Features

- Community-based discovery and membership
- Free and paid listings (payments are arranged between members; BorrowLoop does not process them)
- Local listing image upload, protected delivery, and removal
- Two-party borrowing handover and return confirmations with reservation conflict protection
- Notifications, dashboard summaries, profile reviews, user/item reports, and role-protected moderation
- Visi animated companion and deterministic assistant actions; Visi cannot approve or change transactions
- Responsive desktop and mobile interface

## Architecture

```text
React 19 + Vite ── JSON API / HttpOnly refresh cookie ── Express 5
       │                                               │
       └── local browser                         Mongoose 9
                                                       │
                                                Local MongoDB
                                                Local image files
```

- **Client:** React, Vite, React Router, Zustand, Axios, Tailwind CSS, `visi-react`
- **Server:** Node.js, Express, Mongoose, Zod, bcrypt, JWT
- **Verification:** Vitest, Supertest, Playwright, ESLint, Prettier
- **Image storage:** `server/src/utils/imageStore.js` keeps filesystem access behind one existing storage abstraction. Images are stored under `server/uploads/items/` by default.

### Borrowing lifecycle and security boundaries

The server is authoritative for ownership, community visibility, pricing, request eligibility, status transitions, and reservation overlap. A lender approves or rejects a pending request; both participants confirm handover and return. The request becomes complete only after both return confirmations. On replica-set MongoDB, reservation changes use transactions; the standalone local path uses guarded updates and compensation to avoid double-booking (a crash can conservatively leave a date range blocked).

Access tokens are short-lived and held in client memory. Refresh tokens are HttpOnly cookies, rotated and stored only as hashes. The server validates all user input and independently enforces admin permissions. Community-only items and their images are only available to authorized members. The app stores city/area, not precise home addresses. Admin role provisioning is out-of-band; there is no public admin bootstrap.

### Data and query design

Mongoose models cover users, communities/memberships, items, borrowing requests, sessions, notifications, reviews, reports, and append-only admin audit events. Unique and partial indexes protect membership, active pending requests, reviews, sessions, and pending reports. Compound indexes support owner/community listing filters and newest-first sorting. API list limits are capped, and page numbers are bounded to avoid unbounded skip work. Text search is a bounded escaped regex for this local demo; it is not a full-text search service.

### Visi architecture

The app owns business logic. Visi reflects successful UI events and can request only validated, allowlisted navigation/search actions. Assistant submissions remain disabled until auth bootstrap completes. Deterministic recognition works without an external provider; leave any optional model configuration unset for the fully local assessment demo.

## Windows local setup

### 1. Install prerequisites

- Node.js 20.19+ or 22.12+ (Vite 8 requirement) and npm
- MongoDB Community Server with `mongod.exe`
- Git (optional if using a source archive)

No Windows MongoDB service configuration needs to be changed. For an isolated BorrowLoop database, start a normal foreground MongoDB process on port **27018** with its own data directory. In PowerShell:

```powershell
New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\BorrowLoop\mongo-data"

# Replace 9.0 with the installed MongoDB version, or use the path where mongod.exe is installed.
& "C:\Program Files\MongoDB\Server\9.0\bin\mongod.exe" `
  --dbpath "$env:LOCALAPPDATA\BorrowLoop\mongo-data" `
  --bind_ip 127.0.0.1 `
  --port 27018
```

Leave that terminal open. This starts a separate local process and data directory; it does not install, edit, or reconfigure a Windows service. If port 27018 is occupied, choose another unused local port and update `MONGODB_URI` below.

### 2. Configure ignored environment files

From the repository root, in another PowerShell terminal:

```powershell
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```

Set `server/.env` to local-only values. Generate each JWT secret separately:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Example (replace both secret values with independently generated values):

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27018/borrowloop
JWT_ACCESS_SECRET=replace-with-a-generated-secret
JWT_REFRESH_SECRET=replace-with-a-different-generated-secret
CLIENT_URL=http://localhost:5173
```

`client/.env` can keep the example default:

```env
VITE_API_URL=http://localhost:5000/api/v1
```

Do not put server secrets in `client/.env` or any `VITE_*` variable. Never commit either `.env` file. Local uploads default to `server/uploads`; optionally set `BORROWLOOP_UPLOAD_DIR` to a different local parent directory.

### 3. Install and run

From the repository root:

```powershell
npm ci
npm run dev
```

`npm run dev` starts Express at `http://localhost:5000` and Vite at `http://localhost:5173`. Open **http://localhost:5173**. Stop the app with `Ctrl+C`. If using a different MongoDB port, edit only the ignored `server/.env`.

## Environment variables

| Variable                   | Location         | Purpose                                                               |
| -------------------------- | ---------------- | --------------------------------------------------------------------- |
| `PORT`                     | Server           | Express port; defaults to `5000`                                      |
| `NODE_ENV`                 | Server           | `development`, `test`, or `production`                                |
| `MONGODB_URI`              | Server           | Local MongoDB connection string                                       |
| `JWT_ACCESS_SECRET`        | Server           | Required access-token signing secret                                  |
| `JWT_REFRESH_SECRET`       | Server           | Required refresh-token signing secret                                 |
| `JWT_ACCESS_TTL`           | Server, optional | Access-token lifetime; defaults to `15m`                              |
| `CLIENT_URL`               | Server           | Exact local browser origin permitted by CORS and cookie-origin checks |
| `BORROWLOOP_UPLOAD_DIR`    | Server, optional | Parent directory for local `items/` image storage                     |
| `AUTH_RATE_LIMIT_MAX`      | Server, optional | Per-process auth rate-limit maximum                                   |
| `BORROW_RATE_LIMIT_MAX`    | Server, optional | Per-process borrowing write limit                                     |
| `ITEM_RATE_LIMIT_MAX`      | Server, optional | Per-process item write limit                                          |
| `ASSISTANT_RATE_LIMIT_MAX` | Server, optional | Per-process assistant request limit                                   |
| `VITE_API_URL`             | Client           | API base URL; defaults to `http://localhost:5000/api/v1`              |

The `.env.example` files are tracked templates, not secret stores. Actual `.env` files are ignored.

## API overview

All endpoints are under `/api/v1`. Authenticated routes use a Bearer access token; refresh/logout also use the HttpOnly cookie and origin check.

| Area                | Routes                                                                       |
| ------------------- | ---------------------------------------------------------------------------- |
| Health              | `GET /health/live`, `GET /health/ready`, `GET /health`                       |
| Authentication      | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me` |
| Communities         | `/communities` and `/:id` membership/detail routes                           |
| Marketplace         | `/items`, `/items/my-listings`, `/items/:id`, item image routes              |
| Borrowing           | `/borrow-requests`, `/sent`, `/received`, `/:id`, lifecycle action routes    |
| Notifications       | `/notifications`, read-one and read-all routes                               |
| Reviews/reports     | `/reviews`, `/users/:id/reviews`, `/reports`, `/reports/mine`                |
| Moderation          | `/admin/reports`, report status and item archive routes (admin only)         |
| Dashboard/assistant | `/dashboard/summary`, `/assistant`                                           |

Request schemas, pagination bounds, and route definitions are in `server/src/validators/` and `server/src/routes/`.

## Testing and code quality

Run from the repository root:

```powershell
npm test
npm run test:e2e
npm run lint
npm run format:check
npm run build
```

The Playwright suite runs desktop Chromium and mobile Chromium. It starts an isolated in-memory MongoDB replica set, uses dedicated ports **5001/5174**, and points image storage at a temporary directory. It does not connect to the MongoDB instance in `server/.env` or write to normal `server/uploads`. Close any stale E2E process before rerunning if those dedicated ports are occupied. Install the browser once with:

```powershell
npx playwright install chromium
```

For focused runs:

```powershell
npm test --workspace server
npm test --workspace client
npm run test:e2e -- --project=chromium
```

The committed screenshot is captured by the desktop E2E flow using synthetic `Demo Lender`/`Demo Borrower` data and no emails or personal records.

## Local database backup and recovery

Back up both MongoDB data and images. `mongodump`/`mongorestore` are MongoDB Database Tools; install them locally if they are not already available. With the isolated local instance running:

```powershell
New-Item -ItemType Directory -Force .\local-backups
mongodump --uri "mongodb://127.0.0.1:27018/borrowloop" --out ".\local-backups\borrowloop-$(Get-Date -Format yyyyMMdd-HHmmss)"
Copy-Item -Recurse server\uploads ".\local-backups\uploads-$(Get-Date -Format yyyyMMdd-HHmmss)"
```

For recovery, stop the app first, restore the matching database dump, then restore that backup’s `uploads` directory to `server/uploads` (or the configured `BORROWLOOP_UPLOAD_DIR`). Keep each database dump and upload copy paired: item image metadata without the corresponding files produces broken images, and vice versa. Backups can contain user data; keep them local and do not commit them.

## Troubleshooting

- **MongoDB connection refused:** confirm the foreground `mongod.exe` terminal is still running and that `MONGODB_URI` uses its port.
- **Port already in use:** stop the conflicting local process or change `PORT`/`CLIENT_URL`/`VITE_API_URL` together in ignored env files. Do not point E2E at the regular demo ports.
- **Login or refresh loops:** use the exact `localhost` origin in the browser and `CLIENT_URL`; restart the server after environment changes.
- **Images missing:** confirm the configured local upload directory exists and that the matching image files were not removed; restore database and uploads as one backup pair.
- **Playwright browser missing:** run `npx playwright install chromium`.
- **MongoDB tools unavailable:** the server can still run; `mongodump`/`mongorestore` are separate local Database Tools.

## Known limitations

- This project is for a local assessment demonstration, not an internet-facing deployment.
- MongoDB and image files are local; the user is responsible for local backup/recovery.
- Rate limits are in-memory and per process.
- The optional LLM adapter is not required and should remain unconfigured for a no-external-services demo.
- Local standalone MongoDB does not provide replica-set transactions; the app uses its tested conservative fallback.
- No real-time chat, payment processing, public anonymous browsing, or admin-role provisioning UI is included.
