# Exercise 4 — Production Readiness

Project: Club Events
Date: December 22, 2026

This report documents the tests performed during Exercise 4. AI assistance was used to organize and draft the report from observed results.

## 1. Live URL and how to verify it

Live application: https://webdev-273223009.onrender.com

The application is deployed on Render using Docker and connected to a Neon PostgreSQL database.

How I checked:
- Opened the live website and signed in.
- Opened `/health` and received `{"status":"ok","db":"ok"}`.
- Created Live Persistence Test with a capacity of 10 and confirmed that it remained available after redeployment.
- The original Lab Test Event also retained its 30 available places.

## 2. Environment variables

| Variable | Purpose | Source | Secret |
|---|---|---|---|
| DATABASE_URL | PostgreSQL connection | Neon | Yes |
| NODE_ENV | Production mode | Render configuration | No |
| PUBLIC_BASE_URL | Public application address and origin validation | Render configuration | No |
| PORT | Server listening port | Render | No |
| GOOGLE_CLIENT_ID | Google OAuth identification | Google | No |
| GOOGLE_CLIENT_SECRET | Google OAuth authentication | Google | Yes |
| GOOGLE_REDIRECT_URI | OAuth callback address | Application configuration | No |
| GEMINI_API_KEY | Gemini API authentication | Google | Yes |
| MCP_TOKEN | Active Club Events session used by authenticated MCP project tools | Local environment | Yes |
| CODESPACE_NAME | Enables the Codespaces localhost origin fallback | GitHub Codespaces | No |

Google OAuth is configured in Testing mode; access is limited to configured test users and should not be treated as generally available. Successful live OAuth checks are recorded in Section 6. Gemini credentials are not configured in production, and manual event creation remains available.

`MCP_TOKEN` is a regular Club Events session token, not a separately scoped MCP token. It is only needed when using the MCP project tools. `CODESPACE_NAME` is optional and is supplied by Codespaces.

How I checked: Inspected the environment references, confirmed that `.env` is ignored by Git, and verified that production startup rejects a missing DATABASE_URL. Production environment values were not verified from repository files.

## 3. What happens when things fail

| Failure | Observed result |
|---|---|
| Database unavailable | HTTP 503 with `{"status":"error","db":"down"}` |
| Invalid JSON | Returned `invalid_json` |
| Unauthenticated event creation | HTTP 401 with `authentication_required` |
| Failed CI | Render did not deploy the failing commit |
| Deployment rollback | Previous working version restored |
| Gemini unavailable | Manual description entry remains available |

The rollback took approximately 17.42 seconds according to my stopwatch. Render reported a deployment duration of 11.3 seconds.

One deployment of commit `a7b6548` failed after 18 minutes and 15 seconds because its health check timed out. The previous application remained healthy. Retrying the same commit succeeded in 50.1 seconds without code changes. The original cause remains unknown.

How I checked: Ran a local Docker container with an invalid database address, sent invalid API requests using curl, deliberately failed a CI test, and performed a rollback and redeployment through the Render dashboard.

The browser experience during an actual database outage was not separately verified.

## 4. Four states of one screen

The upcoming events page implements four states:

| State | Behavior |
|---|---|
| Loading | Loading message and skeleton cards |
| Content | Event cards, reservation controls and available places |
| Empty | A message explaining that there are no upcoming events |
| Error | A readable error message and retry button |

How I checked: The content state was verified manually on the live website. Loading, empty and error states were tested using isolated Playwright browser tests with mocked API responses.

All three browser tests passed. Testing discovered a CSS visibility problem involving the hidden attribute, which was corrected.

Manual observation of the loading state on the live website was unsuccessful. The empty and error states were verified locally rather than against production data.

## 5. Request waterfall

I measured the events page using Microsoft Edge DevTools with caching disabled.

| Measurement | Slow 4G | 3G |
|---|---:|---:|
| Requests | 5 | 5 |
| Total completion time | 2.09 seconds | 6.41 seconds |
| DOMContentLoaded | 1.49 seconds | 4.35 seconds |
| Transferred data | 9.7 kB | 9.7 kB |

The HTML document loads first, followed by CSS and JavaScript. The events JavaScript then requests the event data from the API.

How I checked: Opened the Network tab, enabled Disable cache, selected Slow 4G and then 3G, and reloaded the page. All five recorded entries had a successful status.

## 6. Security basics checked

The public application uses HTTPS. Application credentials are stored outside the tracked repository.

The agent reviewed the routes, services, tracked files and Git history for security problems and secrets. An independent comprehensive history scan remains outstanding.

Reservation cancellation checks authentication and ownership separately. Event creation and editing require organizer permissions.

Session cookie settings include:

- HttpOnly: prevents normal browser JavaScript from reading the session cookie.
- Secure: restricts production cookies to HTTPS.
- SameSite=Lax: reduces cross-site request risks.
- Path=/: allows the cookie to be used throughout the application.
- Eight-hour expiration: limits session lifetime.

How I checked: Ran the AC-16 ownership test against an isolated PostgreSQL database. The automated test returned HTTP 403. I also manually attempted cancellation using a second disposable student's session and received `reservation_not_owned`. A database query confirmed that the original reservation remained confirmed.

The temporary database was removed afterward. No production records were affected.

CE-05 verification: login and Google account-link POSTs without an Origin header returned HTTP 403. Same-origin password sign-in and account linking, and the Google OAuth callback flow, remained functional in automated tests using synthetic accounts and a mocked Google client; those tests made no live Google requests.

**Owner-reported live checks (December 22, 2026):** Google OAuth is in Testing mode. A live Google sign-in succeeded, an existing account was successfully linked, and a returning Google user signed in successfully. A student reservation was created, confirmed to remain recorded after sign-out, and its cancellation was verified. An organizer also successfully completed live sign-out and subsequent sign-in checks. No email addresses, passwords, tokens, or other credentials are recorded here. These manual checks do not establish Google OAuth availability to users outside the configured Testing-mode allowlist.

CE-07 verification: a Playwright browser test measured the rendered width and height of visible student and organizer event buttons at a 375-pixel viewport, including organizer edit mode. The reservation, edit, and suggestion buttons now meet the documented 44-pixel minimum.

Sign-out verification: the new keyboard-accessible sign-out control was reached with Tab and submitted with Enter in a local Playwright test. That test verified its visible focus outline, minimum target size, local redirect and confirmation message. An isolated-PostgreSQL integration test verified same-origin enforcement, server-side session invalidation, and cookie clearing; missing-Origin requests were rejected without invalidating the session. Existing password sign-in and mocked Google authentication tests continued to pass.

Site-wide text contrast verification: Chromium Playwright measured visible DOM text and non-empty input values across the login and events pages, authentication feedback states, loading/empty/error/success event states, organizer tools, reservation actions, and mocked Gemini loading/success/fallback states. It used the WCAG relative-luminance contrast-ratio method with sRGB linearization and alpha-compositing for the patterned page background and translucent panels. The minimum measured ratio was 4.65:1, on student event text at 380 pixels. The previously corrected events subtitle measures 5.80:1 on the pattern and 6.34:1 on the base background. The audit found two additional failures: “Event full” was 2.41:1 on the disabled reservation button, and the disabled Gemini button label was 4.44:1 over its hovered background. Both disabled-button text colors were darkened; the final audit found no visible text below 4.5:1.

Responsive overlap verification: local Playwright measured visible text ranges against each other and interactive controls, and checked horizontal overflow at exactly 380, 768 and 1280 pixels. Login feedback states, synthetic long event titles/descriptions, student event cards, organizer tools, and loading/empty/error states produced no detected text overlap or horizontal overflow.

Keyboard and state verification: using only Tab, Shift+Tab, typing, and Enter, a synthetic student completed sign-in, reservation, cancellation, and sign-out, with visible focus and success announcements. The mocked browser checks also covered invalid sign-in, signed-out feedback, Google OAuth error/link feedback, event loading/empty/503-error/401-expired/success states, reservation success/cancellation, and Gemini loading/success/fallback/validation-error states. All requests were served locally or intercepted with mocks; no live provider was called.

Previously recorded full-suite and coverage results used an ephemeral PostgreSQL 17 test database bound only to `127.0.0.1`; `DATABASE_URL` and `TEST_DATABASE_URL` were explicitly set to that database. No Neon database or live Google/Gemini provider was used by those automated tests. The complete suite passed 101 tests with zero failures or skips. Service coverage was 100% for lines, branches and functions. Overall coverage was 95.23% for lines, 90.21% for branches and 94.29% for functions. The latest UI-specific run, `node --test test/events.browser.test.js`, passed all 13 tests with zero failures or skips and used only local mocks; the full suite and coverage were not rerun for this UI-only update.

**Exercise 5 ownership update (December 22, 2026):** The full test suite now passes 111 tests with zero failures or skips. `npm run coverage` reports 100% service line, branch and function coverage, and 95.30% overall source line coverage (90.41% branches and 94.34% functions). These runs used only the isolated local PostgreSQL 17 test database; Neon and live providers were not accessed. `git diff --check` passed.

Migration `005_event_ownership.sql` adds a nullable event-owner reference and does not backfill existing events. To verify preservation, a synthetic event and reservation were inserted before applying the migration; afterward the event and reservation remained, and the event owner was still `NULL`. The API regression test also confirms that such an ownerless legacy event remains unchanged and cannot be edited. The full migration helper could not be rerun against the already-migrated database because pre-existing migration 002 fails on its existing duplicate index; migration 005 itself was applied and verified directly after migrations 001–004.

## 7. Known gaps, ranked by risk

The CE-01 reservation role gap has been addressed: the shared service rejects organizers, and HTTP/MCP regression tests cover the denial.

1. **RESOLVED — Shared organizer editing:** The earlier Exercise 4 report described shared organizer editing; that was the policy at the time. The current policy allows organizers to edit only events they created. Migration 005 adds ownership for new events without guessing owners for existing records. Legacy events remain ownerless and uneditable until ownership is verified through a separately approved data process; their reservations are preserved. If an event owner's account is deleted, the foreign key sets the owner to `NULL`, so that event also becomes uneditable. AC-20 service, API and browser tests cover owner-only permissions and the legacy case.
2. **LOW — Origin compatibility limitation:** Login and Google account-link POSTs require an `Origin` matching the request origin or configured `PUBLIC_BASE_URL`; missing or mismatched values receive 403. Clients or proxies that omit, strip or rewrite Origin cannot use these POST routes unless their forwarded host/protocol and public base URL are configured consistently. The Google OAuth callback remains a state-and-cookie-checked GET and is unaffected.
3. **MEDIUM — Deployment reliability:** A deployment timed out for an unknown reason. This leaves availability risk unresolved; deployment logs and monitoring are needed to identify the cause.
4. **MEDIUM — Security verification:** An independent full secrets-history scan and direct inspection of production cookie flags remain outstanding. Without these, historical exposure and deployed cookie behavior are not confirmed.
5. **LOW — Provider limitations:** Live Google sign-in, account linking, and returning-user login were successfully checked, but Google OAuth remains in Testing mode and is not verified for general availability outside its test-user allowlist. Live Gemini operation remains unverified; automated tests use fake clients, and manual event entry remains available.
6. **LOW — Gemini model compatibility:** The repository configures `gemini-2.5-flash`. The deprecation and redirection claim below comes from external documentation and was not verified against repository code or by a live provider request; compatibility needs confirmation.
7. **LOW — Free hosting limitations:** Render may suspend the application during inactivity, resulting in slower initial responses. This is a hosting-plan concern, not measured application behavior.
8. **LOW — UI evidence:** Local Playwright screenshots in `docs/ui/` remain simulated, not production evidence. Current browser checks cover both login and events UI, with local mocks and no external requests. They verify site-wide visible-text contrast of at least 4.65:1, no detected text overlap or horizontal overflow at 380/768/1280 pixels, keyboard-only sign-in/reservation/cancellation/sign-out, visible focus, labels, page titles/language, and the required loading/empty/error/success and Gemini states. Four UI checklist items remain unticked: consistent spacing/type scales; layout stability; the exact 100 ms loading-appearance threshold; and a dark-mode decision. Live screenshots of the states are still missing.
9. **LOW — Load testing:** Behavior with a large number of simultaneous students has not been measured, so capacity under that load is unknown.

How I checked: Compared the authorization and Origin behavior with `SPEC.md` and the route/MCP source, and reviewed the deployment history, automated tests, browser measurements and integration test results. The severity labels reflect the potential impact and the degree to which each concern is confirmed; external hosting and model claims remain unverified here.

## 8. Model feature

The application includes an optional AI-generated event description feature.

The configured model identifier is `gemini-2.5-flash`. Google states that requests using this identifier are redirected to Gemini 3.5 Flash-Lite from December 1, 2026.

The source sends a POST request to the Gemini `generateContent` endpoint. The URL includes the `GEMINI_API_KEY` as a query parameter; its value is not included in this report. The JSON body contains:

- `systemInstruction.parts[0].text`: “Write a concise, inviting description for a university club event. Use only the title and keywords provided. Return plain text only.”
- `contents[0].parts[0].text`: `Event title: <title>\nOrganizer keywords: <keywords>`.
- `generationConfig`: `temperature: 0.4` and `maxOutputTokens: 300`.

The service trims the title and keywords, allows a title up to 120 characters and keywords up to 300 characters, and rejects blank or oversized values. Before calling Gemini, it also rejects obvious email addresses and common formatted phone numbers in either field with a 400 validation error. The form displays this warning beside the suggestion button: “The event title and keywords are sent to Google Gemini to generate a suggestion. Do not enter personal or sensitive information, such as names, email addresses, phone numbers, or student IDs.” The validation error tells organizers to remove email addresses and phone numbers.

This is a pattern-based safeguard, not complete personal-information detection. It may miss names, student IDs, identifying context, obfuscated values, and formats it does not recognize; broad patterns can also reject legitimate number sequences. Do not treat the filter as a guarantee that all personal information is prevented from being sent. The title and keywords are the only user-entered content in the request; it does not add account metadata such as user ID, reservation, existing description, or session token. The API key remains in the URL query string as noted above.

The focused CE-03 service and browser tests passed 18 tests with zero failures or skips, using fake Gemini clients and a mocked browser response. No real provider requests were made. Full-suite and coverage results are recorded in Section 6.

The external pricing and model-redirection statements below are not verified by repository code or a real provider request. The prior report cited standard paid rates of $0.30 per million input tokens and $2.50 per million output tokens, including thinking tokens; verify those rates against the linked provider documentation before relying on them.

Assuming 500 input tokens and 100 total output tokens, an example request would cost approximately $0.0004. This is an estimate, not measured usage.

Sources:

- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/gemini-api/docs/deprecations

When Gemini credentials are unavailable, the application displays:

“A suggestion is unavailable. You can still write the description manually.”

How I checked: Clicked Suggest with Gemini on the live website without a configured key. The fallback message appeared, and I successfully created an event using a manual description.

When Gemini credentials are unavailable, manual description entry remains available; validation or provider failures do not remove or overwrite the organizer's manual description.

## 9. MCP

The server exposes five tools:

| Tool | Purpose and permission |
|---|---|
| `find_lecture` | Reads the bundled lecture by number. No session token is required. |
| `search_topics` | Searches bundled lecture topics. No session token is required. |
| `list_events` | Lists upcoming events for the user identified by `MCP_TOKEN`; `SPEC.md` allows signed-in users. |
| `my_reservations` | Lists reservations belonging to the user identified by `MCP_TOKEN`; it does not accept a user ID argument. |
| `reserve_event` | Reserves an event for the user identified by `MCP_TOKEN`; it does not accept a user ID argument. `SPEC.md` says this is for signed-in students. |

The two lecture tools do not require authentication. The three project tools use the single process-level `MCP_TOKEN`, which must resolve to an active Club Events session. It is a standard session token: generated from 32 random bytes, stored as a SHA-256 hash, and valid for eight hours. It has no separate MCP scopes, and the server does not authenticate individual MCP clients; every authenticated project-tool call in one process uses the same session identity.

The MCP server is intended for a dedicated local stdio process used by one user. Do not expose it as a shared service or multiplex multiple users through one process. If separate users need MCP access, each must have a separate process configured with their own session identity.

**Request logging privacy limitation:** The server writes every raw incoming JSON-RPC request line to stderr, including tool arguments. A host or MCP client may retain stderr output. Avoid sending personal or sensitive information as tool input, and do not treat these logs as private or automatically discarded. The configured session token is supplied through the process environment, not as a normal tool argument.

**CE-01 authorization status:** The previous authorization-gap description is obsolete. The shared reservation service now allows only students to create reservations; the HTTP route returns 403 to organizers, and MCP returns a clear student-only error. The organizer-facing UI hides reservation controls. Regression tests cover organizer denial through both HTTP and MCP.

**Deployment boundary:** The checked-in Docker configuration excludes `mcp-server/`: `.dockerignore` excludes that directory, while the `Dockerfile` copies `src/` and `public/` and starts the HTTP application. Therefore, an image built from this Dockerfile does not contain the MCP server. This verifies the repository's Docker build configuration, not the live Render dashboard settings or the contents of a currently deployed image; those settings were not independently verified.

How I checked: Inspected the MCP tool definitions, session lookup, shared service calls, `SPEC.md`, Dockerfile, `.dockerignore`, and HTTP/MCP authorization tests. The MCP conformance check verifies protocol behavior, while the project-tool regression tests verify role authorization. No MCP token value was read.