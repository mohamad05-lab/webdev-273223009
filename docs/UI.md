# UI checklist

<!-- Exercise 4 hands this in. Tick an item only when you have checked it, and replace
     the "how I checked" line with what you actually did. An unticked box is not a
     failure: it is a gap you then write into READINESS.md. A ticked box you cannot
     demonstrate at the defence is worse than an unticked one. -->

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

## Layout and typography

- [ ] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - how I checked:
- [x] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - how I checked: Ran `node --test test/events.browser.test.js` (13/13 passed). Local Playwright checked both pages and login feedback states at exactly 380, 768 and 1280 CSS pixels. It compared visible DOM text rectangles with other text and interactive controls, checked document/body overflow, and used long synthetic event titles and descriptions plus the organizer form. No text overlap or horizontal overflow was found. All API responses were local mocks and external requests were blocked.
- [ ] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - how I checked:

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [ ] **Loading.** Something tells the user the app is working, within about 100 ms.
  - how I checked: The local Playwright test observed the loading message and three skeleton cards while the mocked API response was pending, at 380, 768 and 1280 pixels. It did not directly measure the 100 ms appearance threshold, so this item remains unticked. The screenshot is a local simulation, not production evidence.
- [x] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - how I checked: The isolated browser test passed with a mocked empty API response and checked the empty-state message. The screenshot is a local simulation.
- [x] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - how I checked: The isolated browser test passed with a mocked 503 response and checked the readable message and retry button. The screenshot is a local simulation.
- [x] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - how I checked: A local keyboard-only Playwright flow reserved and cancelled a synthetic event through mocked API responses. The page announced “Reservation confirmed” and “Reservation cancelled” while refreshing the event list without a full-page navigation.

## Keyboard and accessibility

- [x] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - how I checked: In `test/events.browser.test.js`, Playwright typed synthetic student credentials with the keyboard, tabbed through the sign-in form and Google sign-in link, submitted sign-in, reserved and cancelled a synthetic event with Enter, then signed out with Enter. Focus visibility and success announcements were checked; login, event and sign-out responses were local mocks.
- [x] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - how I checked: The local Playwright sign-out test reached the button with Tab and verified `:focus-visible`, a non-none outline at least 2 pixels wide, and a 44-by-44-pixel minimum target.
- [x] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - how I checked: A Chromium Playwright audit applied the WCAG relative-luminance contrast-ratio method with sRGB linearization and alpha-compositing for the patterned background and translucent panels. It checked visible DOM text and entered input values on both pages across authentication, event, reservation and mocked Gemini states. The lowest measured ratio was 4.65:1. The earlier subtitle measurement was 5.80:1 on the pattern (6.34:1 on the base background). Two confirmed low-contrast disabled-button labels were darkened, then the audit passed.
- [x] **Every input has a label** a screen reader reads, not just placeholder text.
  - how I checked: Playwright checked native label associations for all visible inputs, textareas and selects on the login and organizer event forms, including the account-link confirmation form.
- [x] **The page has a correct `<title>` and `lang`.**
  - how I checked: Playwright checked the login and events page titles and `lang="en"` at all three target widths.
- [x] **Touch targets are at least 44 pixels.**
  - how I checked: `test/events.browser.test.js` measures the rendered width and height of visible student and organizer event buttons at a 375-pixel viewport, including the edit-mode cancel button.

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - how I checked: Held a local mocked suggestion response pending in Playwright and observed the disabled Suggest button and “Generating a description suggestion...” message. No provider call was made.
- [x] **It shows when it failed,** and the rest of the screen still works.
  - how I checked: A mocked local 503 response showed the manual-entry fallback. Playwright confirmed the existing description remained available and no request went to a provider.
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - how I checked: The mocked success state displayed “Suggestion added. Review and edit it before saving.” and placed the returned text in the editable description field.

## Decisions

- [ ] **Dark mode, or a written decision not to have one.**
  - what I decided and why:

## Evidence

<!-- Screenshots of at least the four states of one screen, and of the model feature
     thinking and failing. A link to them is enough; they do not have to be in the repo. -->

The following screenshots were captured locally with Playwright against the local events page. API responses were mocked, and browser requests to other origins were blocked. These images are **simulated evidence**, not screenshots of the production site.

**Sign-out interaction evidence:** The browser test submitted the native sign-out form using Enter after keyboard focus, followed the mocked local POST redirect, and verified the visible “You have signed out.” message. A separate isolated-PostgreSQL integration test verified the real route invalidates the session and clears its cookie. Both tests used only local resources and synthetic accounts.

![Simulated loading state, captured locally with a pending mocked API response](./ui/events-loading-simulated.png)
![Simulated empty state, captured locally with a mocked empty API response](./ui/events-empty-simulated.png)
![Simulated error state, captured locally with a mocked 503 response](./ui/events-error-simulated.png)
![Simulated content state, captured locally with a mocked event](./ui/events-content-simulated.png)
![Simulated Gemini thinking state, captured locally with a held mocked response](./ui/gemini-thinking-simulated.png)
![Simulated Gemini fallback, captured locally with a mocked fallback response](./ui/gemini-fallback-simulated.png)

The content state was also manually verified on the live website; no production screenshot was captured. Gemini's manual fallback was verified on the live website as described above.

## Recorded network measurements

| Network profile | Requests | Completion time |
|---|---:|---:|
| Slow 4G | 5 | 2.09 seconds |
| 3G | 5 | 6.41 seconds |

These are the recorded Exercise 4 measurements. No DevTools screenshot or HAR export was saved.
