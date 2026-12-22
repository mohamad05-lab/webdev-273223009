# Agent log

One entry per agent session, newest at the bottom. Be honest: what went wrong is the useful part.

<!-- Copy this block for each session:

## YYYY-MM-DD · <short title>
- Goal:
- Delegated:
- Checkpoints:
- Went wrong:
- Changed by hand:

-->
## 2026-12-15 · ChatGPT assistance

- Goal: Build and test an MCP server from scratch.
- Delegated: Asked ChatGPT for explanations, coding guidance, code examples and testing instructions.
- Checkpoints: 3/8, 8/12, 9/12 and finally 12/12 checks passed.
- Went wrong: Initially had difficulty using GitHub, navigating the editor and implementing error handling.
- Changed by hand: Entered and edited the server code, ran tests and recorded the session transcript.

## 2026-12-15 · Gemini CLI

- Goal: Connect an AI agent to the MCP server.
- Delegated: Attempted to configure Gemini CLI.
- Checkpoints: Gemini CLI started successfully.
- Went wrong: Authentication was not completed.
- Changed by hand: Switched to GitHub Copilot as an alternative.

## 2026-12-16 · GitHub Copilot

- Goal: Test the MCP server and perform the description experiment.
- Delegated: Asked Copilot what lecture 7 covers.
- Checkpoints: Copilot successfully called find_lecture before and after the description change.
- Went wrong: Both questions were asked in the same conversation, which may have influenced the experiment.
- Changed by hand: Modified the tool description, restarted the MCP server and documented the results.

## 2026-12-18 · GitHub Copilot

- Goal: Fix Codespaces login-origin handling, build the upcoming events page, and record Slice 1 manual verification.
- Delegated: None.
- Checkpoints: AC-9 manually returned `302 Found` with `Location: /login`; InPrivate showed the outer Codespaces private-port gate. AC-10 manually displayed all three seeded events with available counts 23, 32, and 39. AC-11 manually removed the reservation-free seeded event, confirmed it disappeared, restored its original record, and confirmed all three returned. The user approved clarifying AC-9 to distinguish the outer gate from the app redirect. `npm test` passed; `node checks/ex2.mjs` passed 32/32 checks.
- Went wrong: The browser sent `http://localhost:3000` while Express derived the HTTPS forwarded origin; `PUBLIC_BASE_URL` was unset and `.env` was not loaded. The events page was initially a placeholder, and AC-9 verification also involved a separate outer Codespaces access gate.
- Changed by hand: Added an exact Codespaces localhost-origin fallback; built the responsive events list with loading, empty, error and success states, without reservation actions; recorded the manual results and the approved AC-9 clarification.
## 2026-12-19 · Exercise 3 plan

Goal: Event reservations and cancellations.
Autonomy: Copilot works on one approved step at a time.
Approved plan:
1. Add `db/migrations/002_reservation_constraints.sql` with a partial unique index for confirmed `(event_id, user_id)` reservations. Test it in `test/reservations.integration.test.js` using an isolated PostgreSQL test database; cover AC-14. Preserve existing migrations and seed data.
2. Add `src/data/reservations.js` and `src/services/reservationsService.js`; cover AC-12–AC-16 and AC-18–AC-19 in `test/reservationsService.test.js`. Enforce capacity atomically by locking the event row, counting confirmed reservations, then inserting. Test AC-13 with concurrent requests for the last place; test AC-19 rollback/no partial writes.
3. Add only `POST /api/events/:eventId/reservations` and `DELETE /api/reservations/:reservationId` in `src/routes/reservationsRoutes.js`, mounted in `src/app.js`. Reuse `GET /api/events` by updating `src/routes/eventsRoutes.js`, `src/services/eventsService.js`, and `src/data/events.js` to return the signed-in student's reservation information. Test in `test/reservationsApi.test.js`: 201 success; 409 full/duplicate; 204 own cancellation; 403 other-owner cancellation; 401 unauthenticated; 404 missing event/reservation; 500 database failure.
4. Reuse existing authentication and ownership protections; never trust a user ID from request arguments. Add the SPEC-listed `list_events`, `my_reservations`, and `reserve_event` tools in `mcp-server/server.js`, calling the same services and retaining Lab 1 tools. Cover AC-16–AC-17 and MCP behavior in `test/reservationsAuthorization.test.js` and `test/mcpReservations.test.js`; preserve MCP conformance. Do not add a cancellation MCP tool unless separately approved and listed in SPEC.
5. Add loading, empty, error, and success states to `public/events.html`, `public/assets/events.js`, and `public/assets/app.css`; refresh availability after successful actions. Verify the four states and update Slice 2 test traceability in `SPEC.md`.
Cross-cutting: Keep Lab 1 and Lab 2 behavior and existing migrations intact. Before the final Exercise 3 check, ensure AC-5–AC-11 also have ID-named tests, implement/test the separate model feature (Gemini timeout, deterministic fallback, validated output, fake-client tests; no reservation data sent), meet 100% service and 80% overall coverage, and run `npm test`, MCP conformance, and `node checks/ex3.mjs`. The user will write the architecture note.
Checkpoints:
- Plan approved. Review each diff; the user will make each commit.
- Corrected the phantom AC-3 example to AC-N and added AC-5/AC-6 traceability.
- Implemented organizer event creation/editing and the capacity-reduction guard. The isolated-database suite passed with 31 tests, 0 failures, and 0 skips; `eventsService.js` coverage was 100% for lines, branches, and functions.
- The Exercise 3 self-check passed 12/18 checks. Remaining failures: traceability for AC-7/8/9/11; model provider call, service-layer placement, timeout, and fallback; and the architecture note. The check confirms the model-feature fake-client test, MCP requirements, and existing commits/log checks pass.
- The stage changes are uncommitted. No commits or pushes were made. The user will write the architecture note.
Changed in review:
- Limit the reservation API to two new endpoints.
- Use isolated database tests and future-dated test fixtures.
- The user will write the architecture note.

## 2026-12-20 · Lab 3 AC-9/AC-11 test closure

- Goal: Add automated coverage for the unauthenticated `/events` redirect and event removal after a database delete; verify all acceptance criteria and run the Lab 3 checker.
- Delegated: None.
- Checkpoints: AC-9 verifies `302` and `/login`; AC-11 verifies an event appears, is deleted from the isolated database, then is absent from the refreshed event list. A check of all 15 criteria (AC-5–AC-19) found a matching test title for each.
- Test results: `npm test` passed 45/45 with 0 skips against a disposable PostgreSQL test database.
- Official check: `node checks/ex3.mjs` passed 17/18. The only failure is the architecture note, intentionally left for the user as requested; the checker was not modified.
- Went wrong: None.
- Changed by hand: Added the AC-9 and AC-11 tests and updated SPEC traceability/results. No commit was created.

## 2026-12-20 · Lab 3 final verification

- Disclosure: The user completed the architecture note in `SPEC.md` with AI assistance, permitted by their professor. I did not write or modify the note.
- Verification results: On a fresh disposable PostgreSQL test database with migrations 001–004 applied, `npm test` passed 45/45 with 0 skips; the official Lab 3 self-check passed 18/18; MCP conformance passed 12/12; `node checks/ex2.mjs` passed 32/32. The CI whole-source line-coverage gate passed at 86.14% (80% required). The strict service gate failed: 76.94% lines, 88.07% branches, and 76.32% functions (100% required). `node checks/ex4.mjs` passed 8/14: still required are a Dockerfile, a single coverage command, completed/evidence-backed UI checklist, `READINESS.md`, and a live URL in `course.json`. No checker or threshold was modified; no real provider calls or credentials were used; no commit was created.

## 2026-12-20 · CI database and coverage repair

- Goal: Ensure CI runs database-backed tests and close remaining service coverage gaps without weakening existing checks.
- Changed: Added a health-checked PostgreSQL service, `TEST_DATABASE_URL`, and ordered test-database migrations to both CI test and coverage jobs. Added `scripts/migrate-test-db.js`, which validates the isolated test database name and applies the migration files in order. Added focused auth, event-description, provider-client, event-listing, and reservation-list tests. Provider tests stub `fetch`; no real credentials or model calls were used.
- Verification: On a disposable PostgreSQL test database with migrations 001–004 applied, `npm test` passed 66/66 with 0 skips. The strict service gate passed 100% lines, branches, and functions; the whole-source gate passed at 95.14% lines (80% required). MCP conformance passed 12/12 and `node checks/ex3.mjs` passed 18/18.
- Went wrong: The first strict coverage run exposed untested branches in auth input handling and event description mapping; focused tests were added and the gate then passed.
- Changed by hand: No production behavior, migrations, official checkers, acceptance criteria, or thresholds were changed. No commit was created.

## 2026-12-20 · Exercise 4 startup configuration

- Goal: Validate startup configuration, support optional local `.env` loading with Node.js 22, and make the configuration example match actual behavior.
- Changed: Added production `DATABASE_URL` validation, `PORT` and `PUBLIC_BASE_URL` checks, and a clear database-connectivity error that does not expose connection details. Kept the local database fallback, optional Google OAuth, Gemini manual-entry fallback, MCP authentication behavior, and existing coverage thresholds. Updated `npm start` to use Node's `--env-file-if-exists` option, removed unused `SESSION_SECRET` and `MODEL_NAME` entries from `.env.example`, and added startup tests.
- Verification: `node --test test/server.test.js` passed 4/4. `npm test` passed 32 tests with 0 failures; 38 database-backed tests were skipped because `TEST_DATABASE_URL` was not set. `git diff --check` passed.
- Went wrong: None.
- Changed by hand: No real `.env` was read or changed; no secrets were requested or logged. No commit was created.

## 2026-12-20 · Exercise 4 Neon event verification

- Verified evidence (user-reported): Neon database setup was verified; the user signed in as an organizer, created “Lab Test Event” with capacity 30, and confirmed the event record in Neon. No credentials or account details were recorded.
- Changed by hand: None.

## 2026-12-20 · Exercise 4 Step 4 health and error handling

- Goal: Add a public database health check, preserve safe 404/500 responses, and test behavior without connecting to Neon.
- Changed: Added a data-layer database check, health service and `GET /health` route returning only generic 200/503 responses. Preserved page/API 404s, made missing static assets return 404, and extracted the existing stack-safe error responses into middleware.
- Verification: Focused health/startup tests passed 10/10. `npm test` passed 38 tests with 0 failures; 38 database-backed tests were skipped because `TEST_DATABASE_URL` was unset. No automated test connected to Neon. Coverage thresholds were unchanged.
- Went wrong: None.
- Changed by hand: No credentials were read or exposed. No commit was created.

## 2026-12-20 · Exercise 4 manual HTTP verification

- Verified evidence (user-reported): Manual HTTP checks returned 200 from `/health`, 404 for an unknown page, and 400 for invalid JSON without a stack trace.
- Changed by hand: None.

## 2026-12-20 · Exercise 4 Step 5 container and startup health

- Goal: Package the app in a production Node 22 Alpine image and keep health checks available when PostgreSQL is unavailable.
- Changed: Added a Dockerfile that installs production dependencies, copies only runtime application files, runs as the `node` user, exposes port 3000, and starts with `npm start`. Added a `.dockerignore` for environment files, dependencies, tests, and development/course files. Removed the startup database preflight so the server can listen and report health as 503 when its database is unavailable.
- Verification: Focused health/startup tests passed 10/10. `npm test` passed 38 tests with 0 failures; 38 database-backed tests were skipped because `TEST_DATABASE_URL` was unset. The health service remains covered at 100% lines, branches, and functions; thresholds were not changed. The Docker image built successfully with `npm ci --omit=dev`. No automated tests connected to Neon. A container runtime smoke test was not run.
- Went wrong: The container smoke-test invocation was denied, so runtime behavior inside the built image was not verified.
- Changed by hand: No `.env` was read, no credentials were exposed, and no commit was created.

## 2026-12-20 · Exercise 4 Step 6 coverage and container evidence

- Goal: Add one coverage command enforcing the service and overall thresholds, use it in CI, and require a Docker image build.
- Changed: Added `npm run coverage` with 100% service line, branch, and function coverage plus at least 80% overall line coverage. GitHub CI now invokes that command directly after migrating its isolated PostgreSQL test database; the Docker build is a required CI step. Documented the coverage command in `AGENTS.md`.
- Verification: On a fresh disposable loopback-only PostgreSQL 17 test database, migrations applied and both coverage runs passed 76/76 tests with 0 skips. Service coverage was 100% for lines, branches, and functions; overall line coverage was 95.19%. `docker build -t ci-check .` succeeded. The disposable database container was removed. No automated test connected to Neon.
- Verified evidence (user-reported): The user ran the Docker image and observed HTTP 200 with `{"status":"ok","db":"ok"}`. The user also confirmed the website still showed “Lab Test Event” with 30 available places.
- Went wrong: None.
- Changed by hand: No `.env` was read, no credentials were exposed, and no commit was created.

## 2026-12-20 · Exercise 4 deployment, browser, and readiness evidence

- Goal: Verify deployment and rollback evidence, isolate UI-state tests, review ownership/security behavior, and document Exercise 4 readiness.
- Render and persistence (user-reported): `course.json` was set to `https://webdev-273223009.onrender.com`. The user reported `/health` returned `{"status":"ok","db":"ok"}`, “Live Persistence Test” (capacity 10) remained after redeployment, and “Lab Test Event” retained 30 available places. The assistant did not independently access Render or Neon.
- Rollback and timeout (user-reported): The events heading was temporarily changed to “Rollback Test” for the rollback demonstration and later restored to “Upcoming events.” The reported rollback stopwatch was 17.42 seconds; Render showed an 11.3-second deployment duration. Commit `a7b6548` later failed after 18 minutes 15 seconds with a health-check timeout; the previous `d762742` deployment remained healthy. Retrying `a7b6548` succeeded in 50.1 seconds without code changes. The cause remains unknown. Comparing the commits found no change to startup, port binding, Dockerfile, or health endpoint that explained the failure.
- CI and production image: CI installs Chromium and its Linux dependencies for browser/coverage jobs, runs tests and coverage, and builds the production image. The Dockerfile uses `npm ci --omit=dev` and copies only `src/` and `public/`, excluding Playwright tests and browser dependencies. The user reported that a deliberately failing CI check prevented deployment; this was not independently verified in Render settings.
- Browser states: Added isolated Playwright tests for loading, empty, and error states with mocked API responses; all three passed. Testing exposed that CSS display rules overrode the list's `hidden` attribute, so the stylesheet was corrected to hide the list in empty/error states. A later rerun also passed 3/3. Six local Playwright screenshots were generated with mocked responses and external browser requests blocked; they are labeled simulated in `docs/UI.md` and `docs/ui/`.
- Test and coverage results: A full suite against a disposable local PostgreSQL database passed 79/79 tests. Service coverage was 100% for lines, branches, and functions; overall line coverage was 95.19%. These tests did not use Neon.
- Reservation ownership: The AC-16 test passed 1/1 against a fresh disposable local PostgreSQL container: cancelling another student's reservation returned HTTP 403 and left the reservation unchanged. The one-shot test container was removed. A manual two-account demonstration was also reported as returning `reservation_not_owned` with the reservation still confirmed.
- Security review: A delegated review found no confirmed ownership bypass in reservation cancellation; it noted that login and Google account linking accept a missing `Origin` header, and that SPEC.md does not define cross-organizer event ownership. A subsequent source review found the MCP `reserve_event` tool does not enforce the SPEC-required student role: it accepts any active session, including an organizer session. No application authorization code was changed.
- Gemini: Provider-focused tests used fake clients and reported 18 passed, six database-dependent tests skipped, and zero failures; no real Gemini request was made in those tests. The user reported that the live manual-entry fallback appeared when credentials were unavailable and that manual event creation still worked. The source-level payload, 120-character title limit, 300-character keyword limit, and absence of personal-data filtering were documented in READINESS.md. Provider pricing/deprecation claims remain unverified in this repository review.
- Documentation and architecture: Updated READINESS.md and docs/UI.md, preserving the AI-assistance disclosure and existing test results. SPEC.md has an Architecture section with a prose request-flow description, but no architecture table; it was not edited.
- Went wrong: The deployment health-check timeout could not be explained from the compared commits. The loading test does not measure its checklist's approximately 100 ms target, so that item remains unticked.
- Changed by hand: This log entry records prior Exercise 4 work and user-reported observations separately. No application code was changed in this documentation update; no commit or push was made.

## 2026-12-22 · Lab 5 self-review compilation

- Goal: Record the CE-01–CE-07 self-review findings, resolutions, local commit hashes and available test evidence, while keeping them separate from the required classmate review.
- Delegated: None for this compilation. Used the existing project records, current tests, local Git history and the Exercise 5 checker.
- Checkpoints: Created `SELF_REVIEW.md` with the CE findings and evidence. `node checks/ex5.mjs` reported 3/6 checks passed: REVIEW.md is absent, the R-numbered test-before-fix history is absent, and no `test(Rn)` commit exists. Traceability passed. The checker reports DEFENSE.md as written, but manual inspection found its answer sections remain blank.
- Went wrong: No classmate review was available, so no R findings, peer verdicts or replies could be recorded. Usage records are session-level and do not provide per-CE attribution; unavailable values remain unknown.
- Changed by hand: Added `SELF_REVIEW.md`, appended this log entry and documented available/unknown usage in `USAGE.md`. Did not create or modify REVIEW.md, did not invent peer feedback, and left DEFENSE.md unchanged. No code change, commit or push was made.
