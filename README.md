# CareSync Backend

CareSync is an Express/TypeScript API for a specialist booking and telehealth platform. Assignment demo: frontend https://caresync-health-fawn.vercel.app and backend https://caresync-backend-baem.onrender.com. **This implementation is not production-ready; do not use real patient data or real payments.** The requested plain `caresync-health.vercel.app` domain is not currently the verified demo origin.

## Implemented so far

- Patient/operator registration, bcrypt password hashing, JWT sessions, Google ID-token login, role checks and user profile management.
- Doctor applications and verification, departments, clinics, compound doctor search and server-side pagination.
- Operator slots and patient reservations using MongoDB transactions, overlap checks and an atomic slot reservation; patient cancellation and paid appointment progress.
- Symptom logs, operator consultation access, prescription drafts/issuance and consultation note downloads, completed-appointment reviews.
- Operator and admin aggregation analytics, contact tickets, admin appointment and payment listings.
- SSLCommerz initialization and server-side payment validation code, payment histories and receipt data; Gemini triage integration with a disclaimer and rate limits.
- Helmet, CORS, validation, rate limits, central error handling, `/health`, `/ready`, and an OpenAPI reference at `/docs`. Health record read access is recorded with minimal audit metadata.

## Important limitations and unfinished work

**Do not deploy for real use.** Google login and one Gemini demo prompt have been reported working in the deployed demo. MongoDB booking transactions, concurrency protection, and SSLCommerz sandbox payments have not been verified end to end. End-to-end and adversarial tests, production security and medical-privacy review, consent policy review, comprehensive audit coverage, retention controls, backup/recovery, and detailed endpoint-specific response schemas are still required. The healthcare assistant is not clinically validated; an LLM can produce incorrect or unsafe advice.

Payments: an uncertain or unreachable gateway deliberately keeps the appointment locked. An administrator can query the provider via `POST /api/payments/reconcile` with `{ "transactionId": "..." }`; only a provider-confirmed terminal failure unlocks it, and a provider-confirmed success is independently validated. A patient can retry after a verified terminal failure; old attempts remain in history. Browser callbacks redirect to `/payment/success`, `/payment/fail`, or `/payment/cancel` on `CLIENT_URL` (the frontend must implement these pages). An IPN endpoint is present. Unknown gateway states require manual provider investigation. The full-refund flow has been implemented for admin-approved, paid, confirmed consultations, but has not been validated with the sandbox; it must not be used for real payments before end-to-end verification. Sandbox verification of callback and inquiry formats, retry behavior, race conditions, currency and refunds remains essential.

Other gaps include an auditable workflow for independently verifying clinic affiliations and credentials, detailed patient history beyond symptom logs and issued prescriptions, comprehensive account suspension semantics, real integration test data/credentials, full role and ownership tests, and complete production-ready documentation. Do not interpret a green unit test run as proof of production readiness. Deployment exists for demonstration, but no full assignment compliance or end-to-end verification is claimed. npm audit reports production dependency advisories, including critical ones; see `npm audit --omit=dev`.

## Setup

Requirements: Node.js 20+, npm and a MongoDB **replica set** (Atlas supports transactions). A standalone MongoDB instance cannot run scheduling, booking, reviews or payment transactions.

1. Run `npm ci --include=dev` and copy `.env.example` to `.env`.
2. Set `MONGODB_URI`, `CLIENT_URL`, and a random `JWT_SECRET` of at least 32 characters. Set `PORT` if needed. Never commit credentials.
3. Run `npm run dev`. Run `npm run build` and `npm start` for a compiled build. `/health` checks process liveness; `/ready` checks database readiness. The server creates required indexes before accepting traffic and refuses startup if they fail; legacy payment-index migration must be run first when applicable.
4. Run `npm test` for mocked tests. Replica-set integration tests are skipped without `MONGODB_TEST_URI`. To run them, set this variable to a **dedicated disposable replica-set test database** and run `npm test`; the tests insert and delete their own data. They were not run here.

To enable Google login, set `GOOGLE_CLIENT_ID`; the frontend sends its Google ID token in `{ "credential": "..." }` to `POST /api/auth/google`. Email accounts are not automatically linked. For a new Google account, optional `role` can be `User` or `Operator`; a supplied role never changes an existing account.

## Assignment demonstration admin

For a **local assignment-only database**, set `SEED_ADMIN_EMAIL=admin@caresync.com` and `SEED_ADMIN_PASSWORD=Admin@1234` and run `npm run seed`. The seed refuses to overwrite accounts and creates the six required departments in one MongoDB transaction. It only requires `MONGODB_URI`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD`; do not copy the production JWT secret to your local computer. Do not use these published demo credentials in production. Production seeding requires a password of at least 12 characters. Remove seed credentials after use. For the shared deployment, create private credentials yourself; do not publish passwords in Git. Patient registration is available in the frontend. A separate, explicitly fictional operator and test slots can be created using `npm run seed:test-doctor` (see `data/README.md`). The public-directory reference import remains separate and does not create bookable doctors.

## API summary

Bearer JWT is required except for auth, public directory, reviews, contact and payment callbacks. Responses use `{ success, message, data }` or `{ success, message }` with validation errors when appropriate. See `/docs` for the route reference and request schemas. Response envelopes are generic and require further endpoint-specific detail.

- Auth/profile: `/api/auth/{register,login,google}`, `/api/users/me`.
- Public directory: `/api/doctors`, `/api/doctors/featured`, `/api/departments`, `/api/clinics`. Doctor filters include `department` (ID), `location`, `search`, `minFee`, `maxFee`, `sort`, `page`, `limit`. A doctor application is created at `POST /api/doctors`. `GET /api/doctors/me` provides an operator their own application and documents. An admin assigns clinic affiliations via `PATCH /api/admin/doctors/:id/clinic`; operators cannot self-assign a clinic. Previously created slots retain their original clinic snapshot.
- Slots: `GET /api/slots/available?doctor=<id>`, `GET /api/slots/mine`, `POST /api/slots`, `PATCH/DELETE /api/slots/:id`. Slot creation takes `{ startAt, endAt, fee, mode }`; timestamps must be ISO-8601 with timezone. The server derives doctor and clinic; times are stored in UTC.
- Appointments: `POST /api/appointments` with `{ slotId, doctorId }`, `GET /api/appointments/mine`, `/queue`, `/:id`, `POST /:id/cancel`, `PATCH /:id/progress`, `PATCH /:id/attendance` (operator). Unpaid bookings start Pending; paid confirmed consultations can move to In-Progress then Completed. Unlocked unpaid reservations expire after `BOOKING_HOLD_MINUTES` (default 15) or at the slot start, whichever comes first. A background worker runs each minute; gateway-locked reservations never expire automatically and require reconciliation.
- Medical records: `POST /api/records/symptoms`, `GET /api/records/symptoms/me`, `GET /api/records/patients/:patientId/symptoms`. A patient can set or revoke consent via `PATCH /api/appointments/:id/history-consent` with `{ "shareHistory": true }` or `false`. An operator can access symptoms and issued prescription history at `/api/records/patients/:patientId/history` only with consent for a confirmed, in-progress or completed consultation between seven days ahead and 30 days ago. This policy still requires privacy and clinical review before use.
- Prescriptions: `POST /api/prescriptions` issues immediately by default, matching the frontend’s “Issue prescription” action. Send `"draft": true` to create an unissued editable draft; `POST /api/prescriptions/:id/issue` issues a draft. `POST /api/prescriptions`, `GET /api/prescriptions/appointment/:appointmentId`, `PATCH /api/prescriptions/:id` (unissued draft), `POST /api/prescriptions/:id/issue`, `GET /api/prescriptions/mine`, `GET /api/prescriptions/:id`, `GET /api/prescriptions/:id/notes/download`.
- Reviews: `POST /api/reviews`, `GET /api/reviews/doctor/:id`. Analytics: `/api/analytics/operator`, `/api/analytics/admin`.
- Refunds: `POST /api/refunds` (admin, `{ "paymentId": "...", "reason": "..." }`), `POST /api/refunds/:id/sync` (admin), `GET /api/refunds` (admin), `GET /api/refunds/mine` (patient). Only full refunds of confirmed paid consultations are supported; refunds require SSLCommerz refund privileges and possibly IP allowlisting. Outcomes without a provider reference remain locked for manual investigation and are never blindly retried. Settlement is recorded only after a provider status query confirms `refunded`. Existing payments without a stored bank transaction ID must be revalidated with the gateway before refunding. Receipt data includes refund status; analytics exclude fully refunded appointments.
- Payments: `POST /api/payments/initialize` with `{ appointmentId }`, provider callbacks `/api/payments/{success,fail,cancel,ipn}`, `/api/payments/mine`, `/api/payments/:id/receipt`.
- AI: `POST /api/ai/triage` with `{ question }` sends the question to Gemini, subject to its data policies. The triage endpoint itself does not save it. The separate opt-in `GET/POST/DELETE /api/ai/history` endpoints can store patient chat turns for 30 minutes; see `docs/ai-chat-history.md` for TTL and privacy limitations. The frontend must integrate these endpoints for cross-device history. Do not submit sensitive information without proper consent and safeguards.
- Audit: `GET /api/audit/mine` lists a patient’s own recorded medical-data read events; `GET /api/audit` is admin-only. Events contain actor, patient, action, resource identifier and timestamp, not medical content. Coverage is currently limited to symptom, history, prescription and note reads; this is not a complete tamper-proof compliance audit.
- Support: `POST /api/contact`. Admin routes under `/api/admin` manage doctor verification, users, departments, clinics, tickets, appointments and payment listings.

## Payment sandbox and AI configuration

If upgrading an existing database from the previous payment schema, stop all API instances, back up the database, then run `npm run migrate:payments` before deploying the new code. The migration backfills active attempts and replaces the original unique appointment index with a partial unique index; resolve any duplicate/conflicting data and verify the index before restarting traffic. Do not run schema migrations concurrently with the app.

Set `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_LIVE=false` and public `API_BASE_URL` to the backend origin. SSLCommerz must be able to reach the callback URLs. Test with actual sandbox credentials before relying on any result. Gateway secrets stay on the server. The success handler checks the provider validation response and amount before confirming an appointment; a frontend redirect alone cannot mark it paid.

Set `GEMINI_API_KEY` and optionally `GEMINI_MODEL` to enable AI. The server supplies the key to the provider. The default is `gemini-3.5-flash-lite`; the selected model must support JSON structured output and be available to your Gemini project. If Render already has a `GEMINI_MODEL` value, it overrides this default and must be changed if it names a retired model. A limited non-exhaustive emergency keyword rule bypasses the model for obvious urgent symptoms; failure to match does not mean a situation is safe.

## Render deployment

Build command `npm ci --include=dev && npm run build`, start command `npm start`, health path `/health`. The explicit `--include=dev` is necessary because TypeScript and tsx are development dependencies and Render may set `NODE_ENV=production` during build. A `render.yaml` blueprint is provided; set its unsynced environment values in Render. Supply Atlas and other environment values in Render and set `CLIENT_URL` to the frontend origin. The public callback base must use HTTPS. Rate limiting currently uses in-memory storage and needs a shared store for multiple instances. No CORS, uptime or timeout guarantees are made without a real deployment and end-to-end tests.
