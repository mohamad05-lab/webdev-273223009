# Usage

One row per agent session. In Gemini CLI, type `/stats` before you quit and copy the input and output tokens. Copilot shows credits instead of tokens: write those in the credits column. The free tier charges nothing, so record what the session **would cost at the provider's published list price**, and note once below the table which price list you used. Leave the cost empty for rows that only show credits.

| Date | Tool | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
|---|---|---|---|---|---|
| 2026-12-15 | ChatGPT | N/A | N/A | N/A | Unknown |
| 2026-12-15 | Gemini CLI | N/A | N/A | N/A | Unknown |
| 2026-12-16 | GitHub Copilot | N/A | N/A | Not recorded | Unknown |
| 2026-12-18 | GitHub Copilot | N/A | N/A | Not recorded | Unknown |
| 2026-12-20 | GitHub Copilot (telemetry model label: `gpt-6-luna`) | 8,785,438 | 159,922 | Not recorded | Unknown |
| 2026-12-20 | GitHub Copilot (telemetry model label: `gpt-6-luna`; partial snapshot) | 4,441,295 | 69,963 | Not recorded | Unknown |
| 2026-12-22 | GitHub Copilot (self-review session) | Unknown | Unknown | Unknown | Unknown |

The two December 20 token totals come from local session-usage records; `gpt-6-luna` is the recorded telemetry model label, not a confirmed Copilot billing model. The later session's last recorded usage was at 23:06:35 UTC, so that row is a partial snapshot and excludes later turns. The records provide no corresponding dollar cost or applicable public list price; costs remain Unknown and no price list was applied. Credits were not recorded for these sessions. No real Gemini API requests were made by the documented tests or fallback checks, so those checks incurred $0 in Gemini API usage; usage outside those checks is unknown.

No token counts, credits or cost are available for the December 22 self-review session; each is marked Unknown rather than estimated. The recorded session totals cannot be assigned to CE-01–CE-07, so per-finding usage is Unknown. No per-CE usage figures are claimed.
