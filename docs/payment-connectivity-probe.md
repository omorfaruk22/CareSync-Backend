# Credential-free SSLCommerz hosting connectivity probe

Before migrating a backend to another hosting service, test its network separately without changing the existing backend, deployment, frontend, database, or payment records. This probe is a standalone HTTP process, not the CareSync API. It makes one unauthenticated IPv4 TCP connection and one unauthenticated HTTPS GET to the official sandbox hostname on startup; it does not send credentials or create a payment session. HTTPS certificate verification stays enabled. It emits fixed diagnostic messages only and has no database access.

On a separate disposable web service from the latest backend main branch:

- Build: `npm ci --include=dev && npm run build`
- Start: `npm run probe:payment`
- Use the hosting provider's `PORT` environment variable. Do **not** set MongoDB, JWT, gateway, Google, or other credentials on the probe service.
- Read its startup logs: `SSLCommerz sandbox TCP IPv4: connected` means the TCP handshake succeeded; `SSLCommerz sandbox connectivity: HTTP response received` means an HTTPS response arrived. An HTTP response does **not** prove merchant credentials or transaction processing work.
- No frontend changes or payments should be attempted merely because the probe succeeds. When testing is finished, remove the temporary service. Assess provider fees, public exposure, sleep behavior, IP ranges, and privacy policies before migrating the actual backend.

The real app still needs its own separate deployment and secure environment variables, publicly reachable HTTPS callback URL, MongoDB network access, frontend API configuration, and end-to-end sandbox validation. Existing uncertain transactions must be reconciled; never mark them paid or unlock them based on this network probe.
