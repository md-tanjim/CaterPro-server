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
- `npm run build` — compile TypeScript into `dist/`.
- `npm start` — start the compiled server.

## Current status

Backend foundation only. Authentication, business modules, Stripe, ImgBB and AI integration will be added in their planned phases.
