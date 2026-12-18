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
