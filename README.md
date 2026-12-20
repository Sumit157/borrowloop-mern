# BorrowLoop — OpenCode Development Pack

**Product:** BorrowLoop  
**Tagline:** Share more. Own less.  
**Purpose:** A peer-to-peer borrowing and lending marketplace for college communities and local neighbourhoods.  
**Development approach:** OpenCode, working in seven controlled phases.

This pack is the project brief and implementation guide. It is not an implemented application. Start with Phase 1 and complete its acceptance checks before moving on.

## Product decisions (keep these stable)

- BorrowLoop serves both campus communities and local neighbourhoods.
- Users can be both lenders and borrowers.
- Users may belong to more than one community.
- Discovery is area-based and list-first. **Do not add a map to the MVP.**
- Listings can be community-only or wider discovery. Wider discovery means visibility to authenticated users in participating communities, not anonymous public access.
- Lenders choose whether an item is free or paid.
- Paid borrowing is an agreement between users only. No payment processing in the MVP.
- No real-time chat in the MVP.
- Visi is both a persistent animated companion and a conversational assistant.
- Assistant behaviour is hybrid: deterministic intents first, with an optional LLM adapter later.
- Premium dark interface, fixed desktop sidebar and responsive mobile navigation.
- Keep the name **BorrowLoop**. “Pro” was a visual direction, not a subscription tier.

## Brand assets

The `assets/` folder contains:
- `borrowloop-logo-primary.svg` — light background logo.
- `borrowloop-logo-reversed.svg` — dark background logo.
- `borrowloop-favicon.svg` — compact icon.

Use the primary logo on light surfaces and the reversed logo on dark surfaces. Use the favicon for browser/app icon use. Keep the original aspect ratio. Do not recreate the mark in CSS or replace it with emoji.

## Suggested stack

### Client
- React + Vite
- Tailwind CSS
- React Router
- Zustand for small client-side UI/auth state
- Axios for API requests
- TanStack Query where useful for server state
- Lucide React
- `visi-react` for Visi

### Server
- Node.js + Express
- MongoDB + Mongoose
- Zod for request validation
- bcrypt for password hashing
- JWT access tokens and secure refresh-cookie strategy

### Quality and deployment
- Vitest, React Testing Library, Supertest
- MongoDB Atlas
- Vercel for the client and a suitable Node host for the API
- Cloudinary or another image host if required

Check current installation instructions and free-tier limits before committing to a provider. Do not assume older Tailwind or hosting configuration conventions still apply.

## Repository structure

Use one monorepo:

```text
borrowloop/
├── client/
│   ├── public/
│   │   └── favicon.svg
│   └── src/
│       ├── assets/
│       ├── components/
│       │   ├── common/
│       │   ├── layout/
│       │   ├── marketplace/
│       │   ├── borrowing/
│       │   ├── communities/
│       │   └── visi/
│       ├── pages/
│       ├── hooks/
│       ├── services/
│       ├── store/
│       ├── utils/
│       └── App.jsx
├── server/
│   └── src/
│       ├── config/
│       ├── models/
│       ├── routes/
│       ├── controllers/
│       ├── services/
│       ├── middleware/
│       ├── validators/
│       ├── utils/
│       └── server.js
├── docs/
├── assets/
└── package.json
```

Copy the favicon to `client/public/favicon.svg`. Keep the supplied originals in the root `assets/` folder. The two logo variants can be imported from the root assets after configuring the client asset path, or copied into `client/src/assets/` if that is simpler.

## OpenCode working agreement

Use OpenCode as the implementation agent. Do not use Codex-specific prompts or assume Codex is available.

For every phase:
1. Ask OpenCode to inspect the existing repository and the relevant phase document.
2. Ask it to produce a short plan and list files it expects to change.
3. Review the plan before implementation.
4. Let it implement only that phase.
5. Run the phase's tests and acceptance checks.
6. Ask OpenCode to review its own changes for security, regressions and contract mismatches.
7. Fix issues before starting the next phase.
8. Commit the working phase to Git.

Do not ask OpenCode to implement all seven phases in one request. Do not let it silently skip tests or claim tests passed without running them.

### Reusable OpenCode instruction

Paste this at the beginning of a phase task:

> You are working on BorrowLoop. Read `README.md` and the requested phase document in `docs/` before changing anything. First inspect the existing repository, identify its current architecture and report a concise implementation plan, dependencies, expected files to change and risks. Do not modify files until the plan is presented. Implement only the requested phase after approval. Preserve existing working code and conventions. Do not invent completed features, fake test results, hard-code secrets, or use production mock data. Validate all untrusted input on the server. Keep API contracts consistent between client and server. Run relevant tests and report exact commands and outcomes. Finish with changed files, remaining issues and the acceptance checklist.

## Environment examples

Server `.env.example`:

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
CLIENT_URL=http://localhost:5173
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

Client `.env.example`:

```env
VITE_API_URL=http://localhost:5000/api/v1
```

Never put database credentials, JWT secrets or Cloudinary secrets in client-side variables. Use secure, HttpOnly, SameSite refresh cookies. Consider CSRF protection based on the chosen cookie and deployment setup.

## Image storage and lifecycle (Phase 3)

Listing photos live in `server/uploads/items/<itemId>/<uuid>.<ext>` (git-ignored). Only `server/src/utils/imageStore.js` touches the bytes, so the store can be swapped for S3/Cloudinary later without changing controllers or visibility rules.

- **Write ordering:** the `items` document is saved before any file is written; if a write then fails, already-written files are deleted. A failed create/update request therefore leaves no orphan files. A crash between the DB save and the file write leaves a DB row without a file, which image delivery handles as a 404.
- **Removal:** `PATCH /items/:id` with `removeImages` deletes each file in the same request as the DB update (best effort). A delete that fails at the OS level can leave an orphan file on disk; a periodic sweep that diffs `server/uploads/items/**` against `items.images` reclaims such files (deferred to Phase 7 hardening).
- **Archiving:** archives keep their files (the owner can still view the listing; archived is terminal in the MVP, so no un-archive path exists).
- **Backups:** `server/uploads/` must be backed up together with MongoDB — restoring `items.images` without the matching files produces broken images, and vice versa. Treat the database and the upload directory as one backup unit.

## MVP exclusions

Do not build these unless the scope is explicitly changed:
- payment gateway or wallet
- real-time chat
- public anonymous access to wider listings
- map-based discovery
- complex identity verification integrations
- AI-controlled approval, rejection or transaction updates

## Phase sequence

1. Foundation, repository and design system
2. Authentication, users and communities
3. Marketplace listings and discovery
4. Borrowing lifecycle and notifications
5. Visi companion and hybrid assistant
6. Dashboard, reviews and admin basics
7. Testing, hardening, deployment and documentation

See each `docs/PHASE-*.md` for the detailed brief and OpenCode task prompt.
