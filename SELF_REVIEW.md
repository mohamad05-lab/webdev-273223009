# Self-review: CE-01–CE-07

This file records the self-review findings about the Club Events project. It is separate from the required classmate review. No classmate feedback was present in the repository or supplied for this record; these CE findings must not be presented as peer findings or relabeled as `R1`, `R2`, and so on.

Commit hashes below are copied from local Git history. Test evidence is identified as either a specific test/check or a cumulative result; no per-finding usage or test result is inferred where none is recorded.

## Findings, resolutions, commits, and evidence

### CE-01 — Organizer reservations

- **Finding:** Organizers could create reservations through the HTTP API and MCP, contrary to the student-only reservation policy.
- **Resolution:** The shared reservation service now requires the student role. HTTP returns 403, MCP reports a clear student-only error, and the organizer UI hides reservation controls.
- **Commits:** Regression tests: `269a60a73500130f4d58b889f58c368738158c41`. Fix: `8c54fac93a68624d18d5be3ff2b6a3335e4342a9`.
- **Evidence:** `test/reservationsApi.test.js` contains “an organizer cannot reserve an event through HTTP”; `test/mcpReservations.test.js` contains “MCP reserve_event rejects organizers without creating a reservation.” The latest cumulative suite recorded in `READINESS.md` passed 94/94 with no skips.

### CE-02 — Organizer event ownership policy

- **Finding:** The intended scope of organizer event-edit permissions was unclear; the implementation allowed organizers to edit events created by other organizers.
- **Resolution:** The project documents organizers as a shared events-management team. Any authenticated organizer may manage any event; the security trade-off is documented. No schema or application-code change was made.
- **Commits:** Policy and test: `5c801d853166fb31eb0d29d9cb494d6d0dff1a90`. Acceptance-criteria formatting correction: `88cf9da108d5dbf9fc2b29e8f30cfd96baf6041d`.
- **Evidence:** `test/eventsManagementApi.test.js` contains “AC-20 an organizer can edit an event created by another organizer.” After the formatting correction, `node checks/ex2.mjs` passed 32/32.

### CE-03 — Personal data in Gemini inputs

- **Finding:** Event titles and keywords were sent to Gemini without filtering obvious email addresses or phone numbers.
- **Resolution:** Server-side checks reject obvious email and common formatted phone patterns before the provider call. The UI warns users not to enter personal or sensitive information. Manual description entry remains available. Pattern checks cannot identify all personal information.
- **Commits:** Regression tests: `ffe52b9be63d02b5aedf7ee99d64cceb869ed235`. Fix: `fcb8e6580e4370268e2c304787dd4442e9e50708`.
- **Evidence:** `test/eventDescription.test.js` covers email/phone inputs and ordinary accepted input using fake provider clients. `READINESS.md` records 18 focused tests passing with no skips and no real provider requests.

### CE-04 — MCP process identity and deployment boundary

- **Finding:** Authenticated MCP tools use one process-level `MCP_TOKEN`; individual clients are not authenticated. Sharing a process would share its session identity. The server also logs raw request lines to stderr.
- **Resolution:** Documentation defines MCP as a dedicated local single-user stdio process, says not to expose or multiplex it as a shared service, and records the request-logging privacy limitation. The checked-in Docker configuration excludes MCP; live Render settings remain unverified.
- **Commit:** Documentation: `910c11bb0b5d63a4ec35bc1c30d579c51b51602e`.
- **Evidence and limitation:** MCP conformance is recorded as 12/12. That checks protocol behavior, not per-client identity isolation or the live deployment configuration. No dedicated identity-isolation test or independent Render configuration verification is recorded.

### CE-05 — Missing Origin on authentication POSTs

- **Finding:** Password login and Google account-link POSTs accepted requests without an `Origin` header.
- **Resolution:** Both POSTs now require an allowed same-origin header. Same-origin authentication and Google account linking remain functional; the Google OAuth callback GET remains unchanged. Clients or proxies that omit or rewrite Origin may receive 403.
- **Commits:** Regression tests: `58f1df43e417b519b01e1d756d48cedda54bc97d`. Fix: `926092e9dc784600a0a15616cc6153bfc758c671`.
- **Evidence:** `test/googleAuth.test.js` covers both missing-Origin POSTs and successful same-origin flows. Before the fix, the two new cases returned 303 rather than the expected 403. The latest cumulative suite recorded in `READINESS.md` passed 94/94.

### CE-06 — Database-specific error handling in the service

- **Finding:** `src/services/reservationsService.js` inspects PostgreSQL error code `23505` and a database index name to translate a duplicate reservation into a domain error. This is a layering mismatch, not a demonstrated functional or security defect.
- **Resolution/status:** No code change was made. `SPEC.md` documents the mismatch and the decision to retain it for now. The database-specific coupling remains; moving exact constraint translation into the data layer would be needed if strict layer separation is required.
- **Commit:** No CE-06 commit was found in the local history.
- **Evidence:** `test/reservationsService.test.js` covers the specific unique-index translation and propagation of an unrelated unique violation. AC-14 integration and API tests cover duplicate prevention and HTTP 409. The latest cumulative suite recorded in `READINESS.md` passed 94/94.

### CE-07 — Button touch targets

- **Finding:** Reservation, event-edit, and Gemini suggestion buttons had a 40px minimum height, below the documented 44px touch-target requirement.
- **Resolution:** Their minimum heights were raised to 44px. A browser test measures visible button width and height at a 375px viewport for student and organizer views, including organizer edit mode.
- **Commit:** `92bcde470687e93c17e04bfa084bbac45032014d` (the fix, browser test, and documentation are in this commit).
- **Evidence:** `test/events.browser.test.js` contains “student and organizer event buttons meet the 44px touch-target minimum.” The focused browser file passed 6/6 on rerun; an earlier run had one transient failure in an existing organizer-card wait. The subsequent full suite recorded in `READINESS.md` passed 94/94.

## Lab 5 separation and status

- `REVIEW.md` is absent. `node checks/ex5.mjs` reported 3/6 checks passed; it failed the REVIEW.md existence check and the R-numbered test/fix commit checks.
- Since REVIEW.md is absent, its conditional requirements were not evaluated: at least four `R` findings, a verdict and evidence for each, precision per review pass, what no agent found, a reply to the review of this project, and coverage of the model, MCP, authorization, and UI/accessibility.
- Existing `CE` findings are not classmate findings. No `R` findings, classmate verdicts, or replies are supplied here. The checker’s “every fix has its test” passed with no `R` fixes found and is not evidence that peer-review fixes were verified.
- The checker reports DEFENSE.md as written, but `DEFENSE.md` still has empty answers and template prompts. It was left unchanged. Acceptance-criteria test traceability passed.
