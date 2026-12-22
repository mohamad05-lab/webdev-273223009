const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright');

const publicDirectory = path.join(__dirname, '..', 'public');
const staticFiles = new Map([
  ['/login', ['login.html', 'text/html; charset=utf-8']],
  ['/events', ['events.html', 'text/html; charset=utf-8']],
  ['/assets/app.css', ['assets/app.css', 'text/css; charset=utf-8']],
  ['/assets/events.js', ['assets/events.js', 'text/javascript; charset=utf-8']],
  ['/assets/login.js', ['assets/login.js', 'text/javascript; charset=utf-8']],
]);

let apiScenario;
let browser;
let origin;
let server;
let logoutPostCount = 0;

function respondWithJson(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
}

async function handleRequest(request, response) {
  const { pathname } = new URL(request.url, 'http://127.0.0.1');
  if (request.method === 'POST' && pathname === '/logout') {
    logoutPostCount += 1;
    response.writeHead(303, { Location: '/login?signed_out=1' }).end();
    return;
  }

  if (request.method !== 'GET') {
    response.writeHead(405).end();
    return;
  }

  if (pathname === '/api/events') {
    apiScenario.requestCount += 1;
    if (apiScenario.kind === 'pending') {
      apiScenario.onRequest();
      const result = await apiScenario.response;
      respondWithJson(response, result.status, result.payload);
      return;
    }

    respondWithJson(response, apiScenario.status, apiScenario.payload);
    return;
  }

  const staticFile = staticFiles.get(pathname);
  if (!staticFile) {
    response.writeHead(404).end();
    return;
  }

  const [fileName, contentType] = staticFile;
  response.writeHead(200, { 'Content-Type': contentType });
  response.end(await readFile(path.join(publicDirectory, fileName)));
}

async function openEventsPage(pagePath = '/events', viewport) {
  const context = await browser.newContext(viewport ? { viewport } : {});
  const externalRequests = [];
  await context.route('**/*', (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin !== origin) {
      externalRequests.push(requestUrl.href);
      return route.abort();
    }

    return route.continue();
  });

  const page = await context.newPage();
  await page.goto(`${origin}${pagePath}`);
  return { context, externalRequests, page };
}

async function assertNoHorizontalOverflow(page, width) {
  const metrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    clientWidth: document.documentElement.clientWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  assert.equal(metrics.viewport, width);
  assert.equal(metrics.clientWidth, width);
  assert.ok(metrics.documentWidth <= width, `Document overflows at ${width}px: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.bodyWidth <= width, `Body overflows at ${width}px: ${JSON.stringify(metrics)}`);
}

async function assertVisibleButtonsMeetTouchTarget(page) {
  const buttonSizes = await page.locator('button:visible').evaluateAll((buttons) => (
    buttons.map((button) => ({
      label: button.textContent.trim(),
      width: button.getBoundingClientRect().width,
      height: button.getBoundingClientRect().height,
    }))
  ));
  const undersizedButtons = buttonSizes.filter(({ width, height }) => width < 44 || height < 44);
  assert.deepEqual(
    undersizedButtons,
    [],
    `Visible buttons must be at least 44px wide and high: ${JSON.stringify(buttonSizes)}`,
  );
}

async function measureSubtitleContrast(page) {
  return page.locator('.section-heading p').evaluate((element) => {
    const parse = (value) => {
      const channels = value.match(/[\d.]+/g)?.map(Number) ?? [];
      if (channels.length < 3) return null;
      return {
        r: channels[0],
        g: channels[1],
        b: channels[2],
        a: channels.length > 3 ? channels[3] : 1,
      };
    };
    const composite = (foreground, background) => ({
      r: foreground.r * foreground.a + background.r * (1 - foreground.a),
      g: foreground.g * foreground.a + background.g * (1 - foreground.a),
      b: foreground.b * foreground.a + background.b * (1 - foreground.a),
      a: 1,
    });
    const linear = (channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (color) => (
      0.2126 * linear(color.r) +
      0.7152 * linear(color.g) +
      0.0722 * linear(color.b)
    );
    const ratio = (first, second) => {
      const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    };

    const foreground = parse(getComputedStyle(element).color);
    const baseBackground = parse(getComputedStyle(document.body).backgroundColor);
    const gradient = getComputedStyle(document.body).backgroundImage;
    const overlayMatch = gradient.match(
      /rgba\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\s*\)/,
    );
    if (!foreground || !baseBackground || !overlayMatch) {
      throw new Error('Could not read the text or patterned background colors.');
    }

    const overlay = {
      r: Number(overlayMatch[1]),
      g: Number(overlayMatch[2]),
      b: Number(overlayMatch[3]),
      a: Number(overlayMatch[4]),
    };
    const patternedBackground = composite(overlay, baseBackground);
    return {
      textColor: getComputedStyle(element).color,
      baseBackground: getComputedStyle(document.body).backgroundColor,
      patternedBackground: `rgb(${Math.round(patternedBackground.r)}, ${Math.round(patternedBackground.g)}, ${Math.round(patternedBackground.b)})`,
      baseRatio: ratio(foreground, baseBackground),
      patternedRatio: ratio(foreground, patternedBackground),
    };
  });
}

before(async () => {
  server = createServer((request, response) => {
    handleRequest(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

test('events page shows loading while the mocked API response is pending', async () => {
  let releaseResponse;
  let requestStarted;
  const response = new Promise((resolve) => {
    releaseResponse = resolve;
  });
  const started = new Promise((resolve) => {
    requestStarted = resolve;
  });
  apiScenario = {
    kind: 'pending',
    onRequest: requestStarted,
    requestCount: 0,
    response,
  };

  const { context, externalRequests, page } = await openEventsPage();
  try {
    await started;
    const state = page.locator('#events-state');
    await state.waitFor({ state: 'visible' });
    assert.equal(await state.getAttribute('data-state'), 'loading');
    assert.equal(await page.locator('#events-message').textContent(), 'Loading upcoming events...');
    assert.equal(await page.locator('#events-list .event-skeleton').count(), 3);

    releaseResponse({ status: 200, payload: { events: [], canManageEvents: false } });
    await page.locator('#events-state[data-state="empty"]').waitFor();
    assert.equal(apiScenario.requestCount, 1);
    assert.deepEqual(externalRequests, []);
  } finally {
    releaseResponse({ status: 200, payload: { events: [], canManageEvents: false } });
    await context.close();
  }
});

test('events page shows the empty state for a mocked empty response', async () => {
  apiScenario = {
    kind: 'response',
    payload: { events: [], canManageEvents: false },
    requestCount: 0,
    status: 200,
  };

  const { context, externalRequests, page } = await openEventsPage();
  try {
    const state = page.locator('#events-state');
    await state.waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#events-state').dataset.state === 'empty');
    assert.equal(
      await page.locator('#events-message').textContent(),
      'No upcoming events just yet. Check back soon for new campus plans.',
    );
    assert.equal(await page.locator('#events-list').isHidden(), true);
    assert.equal(apiScenario.requestCount, 1);
    assert.deepEqual(externalRequests, []);
  } finally {
    await context.close();
  }
});

test('events page shows the error state and retry button for a mocked server failure', async () => {
  apiScenario = {
    kind: 'response',
    payload: { error: 'mock_failure' },
    requestCount: 0,
    status: 503,
  };

  const { context, externalRequests, page } = await openEventsPage();
  try {
    const state = page.locator('#events-state');
    await state.waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#events-state').dataset.state === 'error');
    assert.equal(
      await page.locator('#events-message').textContent(),
      'We could not load events right now. Check your connection and try again.',
    );
    assert.equal(await page.locator('#retry-events').isHidden(), false);
    assert.equal(await page.locator('#events-list').isHidden(), true);
    assert.equal(apiScenario.requestCount, 1);
    assert.deepEqual(externalRequests, []);
  } finally {
    await context.close();
  }
});

test('organizer event cards do not show the reserve control', async () => {
  apiScenario = {
    kind: 'response',
    payload: {
      canManageEvents: true,
      events: [{
        id: 'organizer-event',
        title: 'Organizer event',
        date: '2027-01-01T18:00:00.000Z',
        capacity: 5,
        availablePlaces: 5,
        reservationId: null,
      }],
    },
    requestCount: 0,
    status: 200,
  };

  const { context, externalRequests, page } = await openEventsPage();
  try {
    await page.waitForFunction(
      () => document.querySelector('#events-state').dataset.state === 'success',
    );
    await page.locator('#events-list .event-card:not(.event-skeleton)').waitFor();
    assert.equal(await page.locator('button[data-action="reserve"]').count(), 0);
    assert.equal(await page.locator('[data-edit-event-id]').count(), 1);
    assert.equal(
      await page.locator('.reservation-status').textContent(),
      'Only students can reserve a place.',
    );
    assert.deepEqual(externalRequests, []);
  } finally {
    await context.close();
  }
});

test('student and organizer event buttons meet the 44px touch-target minimum', async () => {
  apiScenario = {
    kind: 'response',
    payload: {
      canManageEvents: false,
      events: [{
        id: 'student-touch-target-event',
        title: 'Student event',
        date: '2027-01-01T18:00:00.000Z',
        capacity: 5,
        availablePlaces: 5,
        reservationId: null,
      }],
    },
    requestCount: 0,
    status: 200,
  };

  const studentPage = await openEventsPage();
  try {
    await studentPage.page.setViewportSize({ width: 375, height: 812 });
    await studentPage.page.locator('.reservation-button').waitFor();
    await assertVisibleButtonsMeetTouchTarget(studentPage.page);
  } finally {
    await studentPage.context.close();
  }

  apiScenario = {
    kind: 'response',
    payload: {
      canManageEvents: true,
      events: [{
        id: 'organizer-touch-target-event',
        title: 'Organizer event',
        date: '2027-01-01T18:00:00.000Z',
        capacity: 5,
        availablePlaces: 5,
        reservationId: null,
      }],
    },
    requestCount: 0,
    status: 200,
  };

  const organizerPage = await openEventsPage();
  try {
    await organizerPage.page.setViewportSize({ width: 375, height: 812 });
    await organizerPage.page.locator('.event-edit-button').waitFor();
    await organizerPage.page.locator('#organizer-tools').waitFor({ state: 'visible' });
    await assertVisibleButtonsMeetTouchTarget(organizerPage.page);

    await organizerPage.page.locator('.event-edit-button').click();
    await organizerPage.page.locator('#event-cancel-edit').waitFor({ state: 'visible' });
    await assertVisibleButtonsMeetTouchTarget(organizerPage.page);
  } finally {
    await organizerPage.context.close();
  }
});

test('organizer suggestion UI explains privacy validation and keeps manual entry available', async () => {
  apiScenario = {
    kind: 'response',
    payload: { events: [], canManageEvents: true },
    requestCount: 0,
    status: 200,
  };

  const { context, externalRequests, page } = await openEventsPage();
  try {
    await context.route('**/api/events/description-suggestion', (route) => route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({
        error: 'invalid_suggestion_input',
        message: 'Remove email addresses and phone numbers from the title and keywords before requesting a suggestion.',
      }),
    }));

    const warning = page.locator('#suggestion-privacy-warning');
    await warning.waitFor();
    assert.equal(await warning.isVisible(), true);
    assert.match(await warning.textContent(), /sent to Google Gemini/i);
    assert.match(await warning.textContent(), /do not enter personal or sensitive information/i);
    assert.equal(
      await page.locator('#suggest-description').getAttribute('aria-describedby'),
      'suggestion-privacy-warning',
    );

    const manualDescription = 'A manually written description remains available to the organizer.';
    await page.locator('#event-title').fill('Contact organizer@example.test');
    await page.locator('#event-keywords').fill('board games, pizza');
    await page.locator('#event-description').fill(manualDescription);
    await page.locator('#suggest-description').click();
    const message = page.locator('#event-form-message');
    await page.locator('#event-form-message[data-state="error"]').waitFor();
    assert.equal(await message.getAttribute('data-state'), 'error');
    assert.equal(
      await message.textContent(),
      'Remove email addresses and phone numbers from the title and keywords before requesting a suggestion.',
    );
    assert.equal(await page.locator('#event-description').inputValue(), manualDescription);
    assert.equal(await page.locator('#event-save').isEnabled(), true);
    assert.deepEqual(externalRequests, []);
  } finally {
    await context.close();
  }
});

test('login and events pages have no horizontal overflow at the required widths', async () => {
  for (const width of [380, 768, 1280]) {
    const viewport = { width, height: 900 };
    const login = await openEventsPage('/login', viewport);
    try {
      await assertNoHorizontalOverflow(login.page, width);
    } finally {
      await login.context.close();
    }

    apiScenario = {
      kind: 'response',
      payload: {
        canManageEvents: true,
        events: [{
          id: `responsive-${width}`,
          title: `Synthetic responsive event ${'x'.repeat(90)}`,
          description: 'Synthetic event description for responsive layout verification.',
          date: '2027-01-01T18:00:00.000Z',
          capacity: 10,
          availablePlaces: 5,
          reservationId: null,
        }],
      },
      requestCount: 0,
      status: 200,
    };
    const events = await openEventsPage('/events', viewport);
    try {
      await events.page.waitForFunction(
        () => document.querySelector('#events-state').dataset.state === 'success',
      );
      await assertNoHorizontalOverflow(events.page, width);
    } finally {
      await events.context.close();
    }
  }
});

test('events subtitle meets WCAG 4.5:1 contrast on the patterned background', async (t) => {
  apiScenario = {
    kind: 'response',
    payload: { events: [], canManageEvents: false },
    requestCount: 0,
    status: 200,
  };
  const { context, page } = await openEventsPage('/events', { width: 380, height: 900 });
  try {
    await page.waitForFunction(
      () => document.querySelector('#events-state').dataset.state === 'empty',
    );
    const contrast = await measureSubtitleContrast(page);
    assert.ok(contrast.baseRatio >= 4.5, `Base background contrast was ${contrast.baseRatio}:1`);
    assert.ok(
      contrast.patternedRatio >= 4.5,
      `Patterned background contrast was ${contrast.patternedRatio}:1`,
    );
    t.diagnostic(
      `WCAG relative-luminance contrast: ${contrast.textColor} on ${contrast.patternedBackground} is ${contrast.patternedRatio.toFixed(2)}:1 (base background ${contrast.baseRatio.toFixed(2)}:1).`,
    );
  } finally {
    await context.close();
  }
});

test('sign-out is keyboard accessible and returns to the login page', async () => {
  apiScenario = {
    kind: 'response',
    payload: {
      canManageEvents: false,
      events: [{
        id: 'keyboard-sign-out-event',
        title: 'Synthetic keyboard event',
        date: '2027-01-01T18:00:00.000Z',
        capacity: 5,
        availablePlaces: 4,
        reservationId: null,
      }],
    },
    requestCount: 0,
    status: 200,
  };
  logoutPostCount = 0;
  const { context, externalRequests, page } = await openEventsPage(
    '/events',
    { width: 380, height: 900 },
  );
  try {
    await page.waitForFunction(
      () => document.querySelector('#events-state').dataset.state === 'success',
    );
    let signOutButtonFocused = false;
    for (let index = 0; index < 8; index += 1) {
      await page.keyboard.press('Tab');
      signOutButtonFocused = await page.evaluate(() => {
        const element = document.activeElement;
        return element.matches('form[action="/logout"] button');
      });
      if (signOutButtonFocused) break;
    }
    assert.equal(signOutButtonFocused, true, 'Tab should reach the Sign out button');

    const focus = await page.locator('form[action="/logout"] button').evaluate((button) => {
      const style = getComputedStyle(button);
      const rect = button.getBoundingClientRect();
      return {
        focusVisible: button.matches(':focus-visible'),
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
        width: rect.width,
        height: rect.height,
      };
    });
    assert.equal(focus.focusVisible, true);
    assert.notEqual(focus.outlineStyle, 'none');
    assert.ok(Number.parseFloat(focus.outlineWidth) >= 2);
    assert.ok(focus.width >= 44 && focus.height >= 44);

    await Promise.all([
      page.waitForURL(`${origin}/login?signed_out=1`),
      page.keyboard.press('Enter'),
    ]);
    assert.equal(await page.locator('#sign-out-message').isVisible(), true);
    assert.equal(logoutPostCount, 1);
    assert.deepEqual(externalRequests, []);
  } finally {
    await context.close();
  }
});
