# Defence notes

<!-- Exercise 5 writes this, before the defence, while the project is fresh.
     These are your own answers, in your own words. The question bank is on the course
     site under Resources → The defence. The committee will not ask whether an agent
     wrote the code; everyone in the room knows it did, and the course required it.
     It will ask whether the system is yours. -->

## What it does

<!-- Two sentences, then the demo. Who uses it, and for what. -->
- Students browse university club events and reserve available places.
- Organizers create and manage events.

## The three files I will open

<!-- Pick them now, not on the day. One should show a rule being enforced,
     one should show a boundary between layers, one is yours to choose. -->

1. `src/services/eventsService.js`, because it assigns event ownership and turns ownership failures into clear business errors.
2. `src/routes/eventsRoutes.js`, because it passes the signed-in organizer's identity to the service and maps errors to HTTP responses.
3. `src/data/events.js`, because it writes the owner ID and checks ownership in the same transaction that updates an event.

## Decisions I can defend

<!-- One paragraph each: what I chose, what I rejected, and what would change my mind.
     "The agent chose it" is not an answer. -->

- Stack: Node.js and Express for the backend because they make development with JavaScript simple. PostgreSQL provides reliable data storage and prevents duplicate reservations through database constraints. HTML, CSS and JavaScript keep the frontend simple without requiring a framework.
- Where the rules live: Services contain business rules, routes handle HTTP requests, and the data layer handles SQL queries. This makes the code easier to maintain and test.
- Authentication and authorization: Passwords are hashed, sessions use secure cookies in production, and students and organizers have different permissions. Organizers can edit only events they created; the service reports non-owner edits as forbidden, and the data layer checks ownership while the event row is locked.
- The model, and why that one: Gemini 2.5 Flash is suitable for generating short event descriptions. I wanted a lightweight AI feature that saves organizers time. If the AI fails, organizers can still write descriptions manually.
- What the MCP server exposes, and what it deliberately does not: Five tools for searching lectures, listing events, viewing personal reservations and reserving places. It does not expose event creation, editing or cancellation.MCP is designed for a dedicated local single-user process, not a shared public service.
- The database shape: PostgreSQL stores users, events, reservations, sessions and Google account-linking challenges. Migration `db/migrations/005_event_ownership.sql` adds a nullable `events.owner_user_id` foreign key. It does not assign arbitrary owners to existing events, so legacy events remain ownerless and uneditable until ownership is verified. Existing events and reservations are preserved. If an owner account is deleted, the foreign key sets the owner to `NULL`. Database constraints also prevent duplicate confirmed reservations.

## How I know it works

<!-- Evidence, not claims. Which tests prove which acceptance criteria, what the
     coverage numbers are and what they do not tell you, what you checked by hand. -->

- All 111 automated tests passed with no failures or skipped tests, using the isolated local PostgreSQL test database.
- Service coverage is 100% for lines, branches and functions.
- Overall coverage is 95.30% for lines, 90.41% for branches and 94.34% for functions.
- Tests verify reservation capacity, duplicate prevention, authentication, and that only an event's owner can edit it. A regression test verifies a legacy ownerless event and its reservation remain unchanged when an organizer tries to edit it.
- All four GitHub Actions jobs passed.
- Render successfully deployed the application.
- I manually verified organizer login, the events list and available places on the live website.
- I manually verified secure sign-out and signing back in on the live website.
- I successfully tested live Google sign-in and account linking.
- I verified student reservations, reservation persistence after signing out, and cancellation on the deployed website.
- High test coverage does not guarantee that the application has no bugs.

## What is wrong with it

<!-- List your gaps before the committee does. Ranked by risk, from READINESS.md. -->
- Live Google sign-in and account linking have been verified in Testing mode. Live Gemini integration remains unverified.
- Legacy events remain ownerless and cannot be edited until their ownership is verified; the migration deliberately does not guess or backfill owners.
- Event deletion is not implemented. Any future delete operation must enforce the same owner check and preserve the reservation policy.
- Personal information filtering cannot detect every type of sensitive information.
- Some UI accessibility checks remain incomplete.
- The application has not been load tested.
- The reservation service still contains some PostgreSQL-specific error handling.

## The thing in this repository I did not write and cannot explain

<!-- Answer this one honestly, in writing, before the defence. Everybody has one.
     Finding it now means you either learn it or say so plainly on the day, and both
     of those go better than being shown it by somebody else. -->
I still need to understand how database transactions and rollback work in src/data/transaction.js.
