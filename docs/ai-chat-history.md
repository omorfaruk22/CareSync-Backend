# AI chat history (backend API)

This backend feature is opt-in through explicit frontend calls. Until the separate frontend is updated, the existing UI does not save or restore chat. Before enabling, show the user that their health-related messages will be stored on the server and may be reviewed by service operators with database access. Do not log question or reply content. Do not use real medical data without a privacy/security review.

Patient JWT required. All endpoints use `Cache-Control: no-store`; ownership is derived from the authenticated session. Each saved exchange expires independently 30 minutes after its initial server-side save. The API never returns expired entries. MongoDB TTL deletion is asynchronous, so physical deletion may be delayed; backups and logs have their own retention policies. This is not a guarantee of physical deletion at exactly 30 minutes.

* `GET /api/ai/history` — returns at most 100 unexpired turns in chronological order: `turnId`, `question`, `reply`, optional `recommendedDepartment`, `createdAt`, `expiresAt`.
* `POST /api/ai/history` — JSON `{ "turnId": "<client-generated UUID>", "question": "...", "reply": "...", "recommendedDepartment": "..." }`. `recommendedDepartment` is optional. Save only successfully displayed exchanges. The idempotency key is scoped to the patient; retry with the same UUID does not extend the expiry. The server rejects client-supplied user IDs or timestamps.
* `DELETE /api/ai/history` — immediately requests deletion of all the signed-in patient's turns. Database backups may retain copies according to their separate policies.

Frontend integration must load on login/mount, clear on logout/account changes, avoid writing to shared browser storage, give an explicit notice and delete control, and suppress each item when its `expiresAt` is reached even if the page stays open. Clear state on 401/403. Do not persist provider/API error messages as if they were clinical responses. Handle save failures visibly and avoid silently overwriting chats on concurrent devices. AI triage itself remains stateless: chat history is for display, not model conversation context.
