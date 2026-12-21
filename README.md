# BorrowLoop

**Share more. Own less.**

BorrowLoop is a community-based borrowing and lending marketplace built with the MERN stack. It helps people in campus and neighbourhood communities discover items, list things they are willing to lend, and manage borrowing requests through return.

## Features

- User registration, login and session management
- Campus and neighbourhood communities
- Marketplace listings, search, filtering and discovery
- Listing image uploads
- Borrowing requests, approval and rejection
- Handover and return confirmation workflow
- In-app notifications
- Transaction-based reviews and reporting
- Dashboard for borrowing and lending activity
- Visi companion interface

## Technology

- **Frontend:** React, Vite, React Router, Zustand, Axios and Tailwind CSS
- **Backend:** Node.js and Express
- **Database:** MongoDB with Mongoose
- **Validation and security:** Zod, bcrypt and JWT-based authentication
- **Testing:** Vitest, Supertest, React Testing Library and Playwright

## Architecture

BorrowLoop uses a client-server architecture. The React client provides the interface and communicates with the Express API. The server applies authentication, validation and business rules, while MongoDB stores application data. Listing images are stored locally in the development setup.

## Run locally

1. Install Node.js and MongoDB.
2. Clone the repository:

   ```bash
   git clone https://github.com/Sumit157/borrowloop-mern.git
   cd borrowloop-mern
   ```

3. Install dependencies:

   ```bash
   npm install
   ```

4. Create the client and server environment files using the checked-in example files as a guide. Configure the MongoDB connection string and required authentication secrets.
5. Start the development environment:

   ```bash
   npm run dev
   ```

6. Open the local Vite address shown in the terminal. The API server uses the port configured by the project.

Never commit real environment files, credentials, tokens or production secrets.

## Quality checks

The repository includes scripts for tests, linting, formatting and production builds. Run the scripts defined in the root `package.json`:

```bash
npm test
npm run lint
npm run format:check
npm run build
npm run test:e2e
```

Only report test results for runs that have actually completed.

## AI-assisted development and Code0 evidence

Code0 was used in VS Code for the following documented activities.

### 1. Codebase exploration and architecture analysis

Code0 was asked to inspect the BorrowLoop repository without changing files. It returned a high-level architecture overview, identified major modules and described frontend-to-backend communication. Its Graph view displayed repository modules and inferred dependencies.

Evidence:
- `evidence/code0/01-codebase-analysis-request.webp`
- `evidence/code0/02-repository-dependency-graph.webp`
- `evidence/code0/03-architecture-overview.webp`
- `evidence/code0/04-modules-and-communication.webp`

### 2. Authentication middleware review

Code0 was asked to review the authentication middleware for security, edge cases, error handling and maintainability without modifying source files. The captured output documents its inspection and review observations.

Evidence:
- `evidence/code0/05-authentication-review-request-and-inspection.webp`
- `evidence/code0/06-authentication-review-findings.webp`

The captured Code0 session used the OpenRouter provider. These screenshots document analysis and review activity, not code changes. Suggested changes should be independently checked before implementation.

## Application screenshots

The `evidence/application/` directory contains screenshots of the local login, dashboard, marketplace discovery, borrowing and communities screens.

## Submission notes

- **Repository:** https://github.com/Sumit157/borrowloop-mern
- This is a local development submission. It does not claim a public production deployment.
- Screenshots are supporting evidence and do not replace source code or test results.
