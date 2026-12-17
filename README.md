# CareSync Backend

A work-in-progress Express/TypeScript API for the CareSync specialist directory and healthcare booking platform. The intended frontend is https://caresync-health.vercel.app. **This is not a complete implementation and must not be deployed for real patient or payment data.** No live backend deployment has been verified.

## Current capabilities

- Patient and operator registration with bcrypt password hashes; JWT bearer login and Google ID-token verification.
- Session lookup against the database on each authenticated request, account suspension checks and admin role checks.
- Personal profile reads/updates with strict allowlisted fields.
- Doctor applications, administrative verification, verified specialist directory with compound filters, sorting, `.skip()`/`.limit()` and pagination metadata.
- Basic department and clinic administration and public listings.
- Contact ticket submission and administrator ticket management.
- Helmet, CORS, rate limits, Zod input validation, centralized error handling and a process health endpoint.
- Initial API reference at `/docs` (partial, not a complete contract).

## Important missing work

Slots and schedule collision prevention, appointments, atomic double-booking prevention, payments and SSLCommerz verification, medical history, prescriptions, reviews, AI assistant, analytics, transaction audits, comprehensive OpenAPI request/response schemas, and integration/concurrency tests are **not implemented**. OAuth, database, deployment, and all external services have not been tested with real credentials. Doctor/clinic affiliations are not independently verified. Suspended-account and role-change verification resets are not transactional. Security, privacy, availability, indexes and operational controls need independent review before any production use. This project does not yet meet the assignment's complete backend requirements or the requested 12 server commits.

## Stack

Node.js 20+, Express, TypeScript, MongoDB/Mongoose, bcryptjs, JWT, Google Auth Library, Zod, Helmet, CORS, express-rate-limit, Swagger UI and Vitest.

## Local setup

1. Install Node.js 20+ and start MongoDB or provision an Atlas database. Allow your server network access to Atlas and create a database user with appropriate privileges.
2. Run `npm ci`, copy `.env.example` to `.env`, and set `MONGODB_URI`, `CLIENT_URL`, and a random `JWT_SECRET` of at least 32 characters. Never commit `.env` or real credentials.
3. Run `npm run dev`. The process listens on port 5000 by default; `GET /health` checks the process, not database readiness.
4. Run `npm run build` and `npm start` for a production-style build, and `npm test` for the current mocked security tests.

For Google login, set `GOOGLE_CLIENT_ID` to the client ID issued by Google. The frontend must obtain a Google ID token and send `{ "credential": "..." }` to `POST /api/auth/google`. Accounts with an already-registered email are not automatically linked. A Google login creates a patient account; operator onboarding is not yet supported through Google. Real OAuth verification requires a configured Google project and has not been tested here.

## Demonstration admin seed

There is no public admin signup. For a **local assignment-only database**, set `SEED_ADMIN_EMAIL=admin@caresync.com` and `SEED_ADMIN_PASSWORD=Admin@1234` in your local environment and run `npm run seed`. The script refuses to overwrite an existing account and creates the six required departments. Do not use these public demo credentials in production. In production, the seed requires a password of at least 12 characters. Remove seed credentials after use. No patient or doctor demo accounts have been created; register them explicitly if needed. This seed was not run in this environment.

## API and authorization

All responses use `{ success, message, data }` on success, and `{ success, message }` with validation details where applicable on errors. Pass `Authorization: Bearer <token>` on protected requests. Tokens are signed with HS256 and `JWT_EXPIRES_IN` (default `1d`); the frontend must choose secure storage and protect against XSS. The token is not a replacement for a production session lifecycle, refresh/revocation design, or audit log.

- `POST /api/auth/register`, `/login`, `/google`
- `GET/PATCH /api/users/me`, `GET /api/users/:id` (self/admin only)
- `GET /api/doctors` (query: `department` ID, `location`, `search`, `minFee`, `maxFee`, `sort`, `page`, `limit`); `GET /api/doctors/:id`; `POST /api/doctors`; `PATCH /api/doctors/me` (operator).
- `GET /api/departments`, `GET /api/departments/:id`, `GET /api/clinics`, `GET /api/clinics/:id`.
- `POST /api/contact` creates a ticket; `/api/admin/tickets` lists tickets, `PATCH /api/admin/tickets/:id` updates status.
- `/api/admin/doctor-applications`, `/api/admin/doctors/:id/verification`, `/api/admin/users`, `/api/admin/users/:id`, `/api/admin/departments`, `/api/admin/departments/:id`, `/api/admin/clinics`, `/api/admin/clinics/:id` require an Admin bearer token. Mutations use POST for creation and PATCH for updates.

`GET /api/doctors` returns `{ doctors, pagination: { total, page, pageSize, totalPages } }` within `data`. Search values are escaped before use in MongoDB regexes. Only verified doctors appear in the public directory. Updating a doctor profile resets verification to pending. License URLs are visible to admins in application listings, but a private document-storage and access-control strategy is still required before use.

## Payments, AI and Render

SSLCommerz and AI configuration keys appear in `.env.example` to document planned integrations only; setting them does **not** enable any payment or AI functionality. Sandbox setup and callback endpoints must be implemented and verified with the payment provider before use; never trust a browser redirect as payment proof. AI must include emergency escalation and safety controls before use.

For future Render deployment, configure build command `npm ci && npm run build`, start command `npm start`, health check path `/health`, Atlas access, secrets, and `CLIENT_URL` for the frontend origin. These instructions do not imply the deployment has been tested or is production-ready. No CORS, uptime, or 504 guarantees can be made without a real deployment and end-to-end tests.
