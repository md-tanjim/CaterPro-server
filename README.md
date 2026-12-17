# CaterPro Server

Express + TypeScript backend for the CaterPro catering service platform.

## Requirements

- Node.js
- npm
- MongoDB Atlas database (or a local MongoDB instance)

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and set a valid MongoDB connection string.

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Check the API health endpoint at `http://localhost:5000/api/health`.

## Available scripts

- `npm run dev` — start the development server with reload.
- `npm run typecheck` — check TypeScript types.
- `npm test` — run the automated test suite once.
- `npm run test:watch` — run tests in watch mode during development.
- `npm run test:api` — run API integration tests against an isolated test database.
- `npm run build` — compile TypeScript into `dist/`.
- `npm run check` — run typecheck, API integration tests and production build in sequence.
- `npm start` — start the compiled server.

## Automated API testing

The integration tests use Vitest and Supertest. They start the Express app in-process, create temporary Customer/Admin accounts, authenticate requests, and verify customer profile, manager application submission/editing/review, and Admin user-management workflows.

Safety measures:
- Tests use a dedicated database named `caterpro_test_<process-id>`; they do not use the development database name.
- The test database is dropped before and after the suite.
- The test server uses a process-specific local port.
- The test suite does not require the development server to be running.
- Keep a valid `.env` with MongoDB and BetterAuth configuration available. The test runner overrides the database name and auth URL for its isolated process.

Run the complete backend check with:

```bash
npm run check
```

## Current status

Backend foundation, BetterAuth/JWT authentication, customer profile management, manager application submission/editing/Admin review, and Admin user management are implemented. Phase 2.0, 2.1, 2.2 and 2.3 are complete; Phase 2.4 (manager activation/deactivation/suspension) and 2.5 (integration/security gate) remain. The automated API suite currently passes 10 integration tests. Other business modules remain in their planned phases.
