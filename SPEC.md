# Club Events

<!-- Exercise 2. Write the non-goals first. Every acceptance criterion must be checkable in under a minute.
     Keep these headings exactly as they are: the self-checks look for them by name.
     The full target is on the course site under Resources → The course project. -->

## Project option
<!-- One line: lab booking, study groups, club events, or the own project the lecturer approved. -->
Club events.
## Goals
- Students can browse upcoming club events and reserve available places.
- Organizers can create events, set participant limits and manage registrations.
## Non-goals
- No paid tickets or online payments.
- No automatic email or push notifications.
- No separate mobile application.
## Constraints
- Use Node.js, Express, PostgreSQL, HTML, CSS and JavaScript.
- Passwords must be securely hashed and never stored as plain text.
## The model feature
<!-- Which model, which modality, and what it does for a user.
     Name three things or the check fails: the input it receives, the output it produces,
     and what happens when the model is slow, rate-limited or wrong. -->
- Model: Gemini 2.5 Flash.
- Input: Event title and keywords entered by the organizer.
- Output: A suggested event description that the organizer can edit before saving.
- When it fails: If the model is unavailable, slow or returns an invalid response, the organizer can write the description manually.
- Privacy: The form warns organizers that titles and keywords are sent to Google Gemini and not to enter personal or sensitive information. Server-side validation rejects obvious email addresses and common formatted phone numbers in either field before the provider call. This pattern-based check cannot catch every kind of personal information, so the warning remains important.

## Auth
<!-- Local sign-in plus at least one provider. Say how an account signing in both ways stays one account. -->
- Local: Users sign in with their email and password. Passwords are stored as bcrypt hashes.
- Provider: Sign in with Google using OAuth 2.0.
- Linking: Google sign-in is linked to an existing account only after verified email matching and confirmation of account ownership.
- Origin protection: Password sign-in and Google account-link POSTs require an Origin matching the request origin or configured public base URL; missing or mismatched origins receive 403. The Google OAuth callback remains a state-and-cookie-checked GET and does not use this POST Origin check. Clients or proxies that omit or strip Origin cannot use these POST routes.

## MCP tools
<!-- At least three tools your own MCP server exposes over this project's data.
     Each tool calls the same service functions the HTTP API calls, so the same rules apply.
     A description shorter than 20 characters is not a description. -->
| Tool | What it does | Who may call it |
| --- | --- | --- |
| `list_events` | Lists upcoming club events and their available places. | Signed-in users |
| `my_reservations` | Shows events that the signed-in student has reserved. | Reservation owner |
| `reserve_event` | Reserves a place at an event if there are available places. | Signed-in students |

The project MCP server is intended to run locally as a dedicated stdio process for one user. Each process uses one `MCP_TOKEN` session identity for all authenticated project-tool calls; it does not authenticate individual clients. Do not expose the process as a shared service or multiplex it among users. The server logs each raw incoming JSON-RPC request line to stderr, including tool arguments, so tool inputs may be retained in host or client logs. Do not include personal or sensitive information in MCP tool inputs. The checked-in Docker configuration excludes MCP from the HTTP app image; this does not establish which configuration or image is currently deployed by the live host.

## UI
<!-- Stack, and the three or more screens. The graded checklist lives in docs/UI.md. -->
- Stack: HTML, CSS and JavaScript.
- Screen 1: Sign-in page.
- Screen 2: Upcoming club events with available places, event details, reservation controls and organizer tools.
- The upcoming events page has loading, empty, error and success messages. Sign-in displays authentication errors and Google-link confirmation; it does not show an in-page loading state.

## Architecture
<!-- Exercise 3. One request traced through every layer, naming the file for each one,
     plus one place where your own code does not match this layering. -->

### Screen rendering

| Screen | Where it is rendered | Why browser rendering fits | What users see while waiting |
|---|---|---|---|
| Sign-in | `GET /login` serves `public/login.html`; `public/assets/login.js` handles query-string errors and Google-link confirmation. | Native HTML forms and browser navigation fit password sign-in and the redirect-based Google flow. | There is no in-page loading message or submit-state label; the browser submits the form and follows the server redirect. |
| Upcoming events | `GET /events` serves `public/events.html`; `public/assets/events.js` fetches the events API and renders cards and organizer controls. | Browser DOM updates support interactive reservations, list refreshes, and the inline organizer form without a separate details page. | “Loading upcoming events...” with three skeleton cards while the events request is pending. A Gemini suggestion request shows “Generating a description suggestion...” and disables its controls. |

Event details and reservation/cancellation controls are part of event cards on the upcoming events page. The create/edit organizer form is embedded on that page as well; neither is a separate screen.

AI assistance was used to draft this rendering summary from the existing routes and frontend files; the descriptions were checked against those sources. No application code was changed.

### Reservation request flow

When a student clicks "Reserve place", `public/assets/events.js` sends a POST request to `/api/events/:eventId/reservations`.

The route in `src/routes/reservationsRoutes.js` checks authentication and calls `src/services/reservationsService.js`. The service checks whether the event exists, whether places are available and whether the student already has a reservation.

The data layer in `src/data/reservations.js` executes SQL queries in PostgreSQL. The transaction is managed by `src/data/transaction.js`, which commits successful changes or rolls them back when an error occurs. A unique database index prevents duplicate confirmed reservations.

If the reservation is successful, the server returns HTTP 201. Duplicate reservations or full events return HTTP 409. The frontend calls `loadEvents()` to refresh the event list, update the available places and display a confirmation message.

### Architectural mismatch

The reservation service currently handles PostgreSQL-specific error code `23505` and knows the database index name. Ideally, database-specific error handling should be placed in the data layer so that the service focuses only on business rules.

I would keep the current implementation for now because it correctly prevents duplicate reservations and is covered by automated tests. In a future improvement, I would move database-specific error translation into the data layer.

### Organizer event management policy

Organizers may create events, but only the organizer who created an event may edit it. The API returns `canEdit` for each event so the website shows edit controls only to that owner; the service and data layer enforce the same rule, and another organizer receives HTTP 403. Students cannot create or edit events.

The ownership migration adds a nullable owner reference without assigning owners to existing events. Those legacy events and their reservations remain in place, but no organizer can edit a legacy event unless its ownership is established through a separately approved data process. The application currently has no event-deletion feature; any future deletion operation must enforce the same owner check and preserve the reservation policy.

## Acceptance criteria

<!-- Every criterion carries an id. A test proves it by naming that id in its title, for example
     test('AC-N a booking that overlaps another is refused with 409', ...).
     Say who acts, what they see, and what must be true in the database. -->
- [AC-5] When an organizer creates an event with valid details, the event is saved and appears in the events list.
- [AC-6] When a regular student attempts to edit an event, the request returns 403 and the event remains unchanged.
- [AC-7] When a student signs in with Google and confirms ownership of their existing verified account, no duplicate account is created.
- [AC-8] When the AI feature is unavailable, the organizer can enter the event description manually.

### Slice 1: sign-in and the upcoming events list
- [AC-9] After completing the GitHub Codespaces private-port authentication gate, a visitor without a Club Events session who opens `/events` is redirected (`302`) to `/login`.
- [AC-10] A student who signs in successfully sees upcoming events with their titles, dates and available places.
- [AC-11] When an event is deleted from the database, it disappears from the events page after refreshing.
### Slice 2: Event reservations and cancellations
- [AC-12] A successful reservation returns 201 and creates one reservation.
- [AC-13] A full event returns 409. Concurrent reservations must never exceed capacity.
- [AC-14] A duplicate reservation returns 409 and creates no additional reservation.
- [AC-15] Cancelling your own reservation returns 204 and deletes the reservation.
- [AC-16] Cancelling another student's reservation returns 403 and leaves it unchanged.
- [AC-17] Unauthenticated reservation and cancellation requests return 401 without database changes.
- [AC-18] A nonexistent event or reservation returns 404.
- [AC-19] A database failure returns 500 without partial changes.
- [AC-20] An organizer can edit only events they own; another organizer's event and a legacy event without a verified owner return 403 and remain unchanged.
## Traceability
<!-- Filled in from Exercise 3 onward: each AC id, and the test that names it. -->
| Criterion | Test |
| --- | --- |
| AC-5 | `test/eventsManagementApi.test.js`: “AC-5 an organizer creates an event that appears in the events list” |
| AC-6 | `test/eventsManagementApi.test.js`: “AC-6 a regular student cannot edit an event” |
| AC-7 | `test/googleAuth.test.js`: “AC-7 a student confirms ownership to link Google without creating a duplicate account” |
| AC-8 | `test/eventDescription.test.js`: “AC-8 an invalid fake Gemini response falls back to manual entry”; `test/eventsManagementApi.test.js`: “AC-8 an organizer can save a manual event description” |
| AC-9 | `test/eventsManagementApi.test.js`: “AC-9 an unauthenticated visitor is redirected from events to login” |
| AC-10 | `test/reservationsApi.test.js`: “AC-10 events include the signed-in student reservation information” |
| AC-11 | `test/eventsManagementApi.test.js`: “AC-11 a deleted event disappears from the refreshed events list” |
| AC-12 | `test/reservationsApi.test.js`: “AC-12 reservation endpoint returns 201 and creates the reservation” |
| AC-13 | `test/reservationsApi.test.js`: “AC-13 full event reservation returns 409 and does not add a row”; `test/reservationsService.test.js`: “AC-13 concurrent reservations cannot exceed event capacity” |
| AC-14 | `test/reservations.integration.test.js`: “AC-14 a student cannot have duplicate confirmed reservations for an event”; `test/reservationsApi.test.js`: “AC-14 duplicate reservation endpoint returns 409 without a second row” |
| AC-15 | `test/reservationsApi.test.js`: “AC-15 cancellation endpoint returns 204 and deletes the owner reservation” |
| AC-16 | `test/reservationsApi.test.js`: “AC-16 cancellation endpoint returns 403 for another student” |
| AC-17 | `test/reservationsApi.test.js`: “AC-17 unauthenticated reserve and cancel requests return 401 without changes” |
| AC-18 | `test/reservationsApi.test.js`: “AC-18 nonexistent event or reservation returns 404” |
| AC-19 | `test/reservationsApi.test.js`: “AC-19 database failure returns 500 without partial changes” |
| AC-20 | `test/events.test.js`: owner-specific edit permissions, owner assignment and service denial; `test/eventsManagementApi.test.js`: owner-only edit and unchanged legacy event; `test/events.browser.test.js`: owner-only edit controls |

## Spec vs result
<!-- After the agent builds the slice: which criteria passed, which it missed or reinterpreted, and what you changed in this spec because of it. -->
- AC-9 passed manually: an unauthenticated request to `/events` returned `302 Found` with `Location: /login`. InPrivate browsing first showed GitHub Codespaces' private-port authentication gate; this is an outer deployment gate, separate from the Club Events redirect.
- AC-10 passed manually: the signed-in website displayed all three seeded events with the correct titles, dates, and available-place counts of 23, 32, and 39.
- AC-11 passed manually: `Board Games Social`, which had no reservations, disappeared after deletion and refresh. The original record was restored, and all three events appeared again.
- No Slice 1 behavior was missed or reinterpreted. The approved AC-9 clarification separates the GitHub Codespaces private-port gate from the Club Events session redirect. AC-9 and AC-11 were manually verified earlier and now also have automated integration tests. The AC-10 automated test covers the service's event data mapping; browser rendering was verified manually.
- AC-7 is covered by the isolated-database Google-linking integration test. The test uses a fake Google client and confirms an existing account's password before linking a verified matching email; it does not create Google-only accounts.
- AC-8 uses fake Gemini clients to verify validated suggestions, invalid responses, missing configuration, provider failures, and timeouts. Manual descriptions remain available and are saved through the organizer event API.
- AC-20 is enforced using the event creator's user ID. Legacy events remain ownerless after migration and cannot be edited; the migration does not backfill ownership or alter reservations.
- AC-9's isolated-database API test verifies an unauthenticated `/events` request returns `302` with `Location: /login`. AC-11's test inserts an event, confirms it appears in the list, deletes it directly from the isolated test database, then confirms a refreshed list omits it.
