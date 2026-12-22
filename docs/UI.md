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
- [ ] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - how I checked: Ran `node --test test/events.browser.test.js`. The local Playwright test checked the login and events pages at exactly 380, 768 and 1280 CSS pixels, with a synthetic long event title; neither document nor body overflowed horizontally. It did not measure visual overlap, so the complete item remains unticked. Network requests to other origins were blocked.
- [ ] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - how I checked:

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [ ] **Loading.** Something tells the user the app is working, within about 100 ms.
  - how I checked: Ran `node --test test/events.browser.test.js`; the isolated loading test passed and asserted the loading message and three skeleton cards while the mocked API response was pending. It did not measure the 100 ms threshold, so this item remains unticked. The screenshot is a local simulation, not production evidence.
- [x] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - how I checked: The isolated browser test passed with a mocked empty API response and checked the empty-state message. The screenshot is a local simulation.
- [x] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - how I checked: The isolated browser test passed with a mocked 503 response and checked the readable message and retry button. The screenshot is a local simulation.
- [ ] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - how I checked:

## Keyboard and accessibility

- [ ] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - how I checked:
- [x] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - how I checked: The local Playwright sign-out test reached the button with Tab and verified `:focus-visible`, a non-none outline at least 2 pixels wide, and a 44-by-44-pixel minimum target.
- [ ] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - how I checked: The affected events subtitle was measured in Chromium by the WCAG relative-luminance contrast-ratio method, including sRGB linearization and alpha-compositing the first patterned-background gradient stop. Its computed colors were `rgb(75, 91, 82)` on `rgb(224, 233, 225)`, a measured 5.80:1 (6.34:1 against the base background). This fixes the measured subtitle; a full audit of every text/background pairing remains outstanding, so the overall item stays unticked.
- [ ] **Every input has a label** a screen reader reads, not just placeholder text.
  - how I checked:
- [ ] **The page has a correct `<title>` and `lang`.**
  - how I checked:
- [x] **Touch targets are at least 44 pixels.**
  - how I checked: `test/events.browser.test.js` measures the rendered width and height of visible student and organizer event buttons at a 375-pixel viewport, including the edit-mode cancel button.

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - how I checked: Held a mocked suggestion response pending in a local Playwright browser and observed the disabled Suggest button and “Generating a description suggestion...” message. This verifies the UI state only; no provider call was made.
- [x] **It shows when it failed,** and the rest of the screen still works.
  - how I checked: Verified the Gemini manual-entry fallback on the live website and created an event using a manual description. Also captured a local screenshot using a mocked fallback response; that image is simulated.
- [ ] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - how I checked:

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
