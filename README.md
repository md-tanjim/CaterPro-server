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

3. Set `IMGBB_API_KEY` in the backend `.env` file to enable authenticated image uploads. Keep this key server-side; never add it to frontend environment variables.

4. Start the development server:

   ```bash
   npm run dev
   ```

5. Check the API health endpoint at `http://localhost:5000/api/health`.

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

The integration tests use Vitest and Supertest. They start the Express app in-process, create temporary Customer/Admin accounts, authenticate requests, and verify customer profile, manager application submission/editing/review, manager suspension/reactivation and access control, and Admin user-management workflows.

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

Backend foundation, BetterAuth/JWT authentication, customer profile management, authenticated ImgBB profile-image uploads, manager application submission/editing/Admin review, Admin user management, and manager suspension/reactivation are implemented. The latest recorded backend check passed TypeScript, 18 tests across 2 test files, and production build. Tests cover the implemented manager/Admin workflows and ImgBB upload-service behavior. This verifies the current foundation only; it does not mean the remaining business modules are complete. The project now follows the approved vertical-slice roadmap rather than paired backend/frontend phases. Manager-only business routes must apply `requireActiveManager` after authentication and `authorize("CATERING_MANAGER")`. Categories, packages, bookings, payments, reviews, analytics and assistant modules remain to be implemented.
