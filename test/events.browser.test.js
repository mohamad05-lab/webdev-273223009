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
let loginPostCount = 0;
let logoutPostCount = 0;

function respondWithJson(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
}

async function handleRequest(request, response) {
  const { pathname } = new URL(request.url, 'http://127.0.0.1');
  if (request.method === 'POST' && pathname === '/login') {
    loginPostCount += 1;
    request.resume();
    response.writeHead(303, { Location: '/events' }).end();
    return;
  }

  if (request.method === 'POST' && pathname === '/logout') {
    logoutPostCount += 1;
    request.resume();
    response.writeHead(303, { Location: '/login?signed_out=1' }).end();
    return;
  }

  if (
    request.method === 'POST'
    && /^\/api\/events\/[^/]+\/reservations$/.test(pathname)
  ) {
    apiScenario.onReserve?.();
    request.resume();
    response.writeHead(201).end();
    return;
  }

  if (request.method === 'DELETE' && /^\/api\/reservations\/[^/]+$/.test(pathname)) {
    apiScenario.onCancel?.();
    response.writeHead(204).end();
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

    const payload = typeof apiScenario.payload === 'function'
      ? apiScenario.payload(apiScenario.requestCount)
      : apiScenario.payload;
    respondWithJson(response, apiScenario.status, payload);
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

async function auditVisibleText(page) {
  return page.evaluate(() => {
    const parseColor = (value) => {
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
    const luminance = (color) => {
      const linear = (channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
    };
    const contrastRatio = (first, second) => {
      const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    };
    const colorText = ({ r, g, b }) => `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
    const body = document.body;
    const bodyStyle = getComputedStyle(body);
    const baseBackground = parseColor(bodyStyle.backgroundColor);
    if (!baseBackground) throw new Error('Could not read the page background color.');

    const backgroundsAtBody = [baseBackground];
    const backgroundColors = bodyStyle.backgroundImage.matchAll(
      /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/g,
    );
    for (const match of backgroundColors) {
      const layer = {
        r: Number(match[1]),
        g: Number(match[2]),
        b: Number(match[3]),
        a: match[4] === undefined ? 1 : Number(match[4]),
      };
      if (layer.a > 0) backgroundsAtBody.push(composite(layer, baseBackground));
    }

    const backgroundsFor = (element) => {
      const ancestors = [];
      for (let current = element; current && current !== body; current = current.parentElement) {
        ancestors.unshift(current);
      }

      let backgrounds = backgroundsAtBody;
      for (const ancestor of ancestors) {
        const style = getComputedStyle(ancestor);
        if (style.backgroundImage !== 'none') {
          throw new Error(`Unsupported background image on ${ancestor.tagName.toLowerCase()}.`);
        }
        const layer = parseColor(style.backgroundColor);
        if (layer && layer.a > 0) {
          backgrounds = backgrounds.map((background) => composite(layer, background));
        }
      }
      return backgrounds;
    };
    const isVisible = (element) => {
      const style = getComputedStyle(element);
      return style.visibility !== 'hidden'
        && style.display !== 'none'
        && Number(style.opacity) !== 0
        && element.getClientRects().length > 0;
    };

    const textEntries = [];
    const addText = (element, text, rects) => {
      const style = getComputedStyle(element);
      const foreground = parseColor(style.color);
      if (!foreground || !rects.length) return;
      const backgrounds = backgroundsFor(element);
      let worst = { ratio: Number.POSITIVE_INFINITY, background: '' };
      for (const background of backgrounds) {
        const ratio = contrastRatio(composite(foreground, background), background);
        if (ratio < worst.ratio) worst = { ratio, background: colorText(background) };
      }
      textEntries.push({
        element,
        text: text.replace(/\s+/g, ' ').trim().slice(0, 80),
        color: style.color,
        background: worst.background,
        ratio: worst.ratio,
        rects: rects.map(({ x, y, width, height }) => ({ x, y, width, height })),
      });
    };

    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = node.nodeValue.replace(/\s+/g, ' ').trim();
      const element = node.parentElement;
      if (!text || !element || !isVisible(element)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()]
        .filter((rect) => rect.width > 0 && rect.height > 0);
      addText(element, text, rects);
    }

    for (const control of body.querySelectorAll('input, textarea, select')) {
      if (!isVisible(control)) continue;
      const text = control.value || control.placeholder;
      if (!text) continue;
      const rect = control.getBoundingClientRect();
      addText(control, text, [{ x: rect.x, y: rect.y, width: rect.width, height: rect.height }]);
    }

    const overlaps = [];
    for (let first = 0; first < textEntries.length; first += 1) {
      for (let second = first + 1; second < textEntries.length; second += 1) {
        for (const firstRect of textEntries[first].rects) {
          for (const secondRect of textEntries[second].rects) {
            const width = Math.min(firstRect.x + firstRect.width, secondRect.x + secondRect.width)
              - Math.max(firstRect.x, secondRect.x);
            const height = Math.min(firstRect.y + firstRect.height, secondRect.y + secondRect.height)
              - Math.max(firstRect.y, secondRect.y);
            if (width > 1 && height > 1) {
              overlaps.push({
                first: textEntries[first].text,
                second: textEntries[second].text,
                intersection: `${width.toFixed(1)}x${height.toFixed(1)}`,
              });
            }
          }
        }
      }
    }

    for (const control of body.querySelectorAll('a[href], button, input, textarea, select, [role="button"]')) {
      if (!isVisible(control)) continue;
      const controlRect = control.getBoundingClientRect();
      for (const entry of textEntries) {
        if (control === entry.element || control.contains(entry.element)) continue;
        for (const rect of entry.rects) {
          const width = Math.min(rect.x + rect.width, controlRect.right)
            - Math.max(rect.x, controlRect.left);
          const height = Math.min(rect.y + rect.height, controlRect.bottom)
            - Math.max(rect.y, controlRect.top);
          if (width > 1 && height > 1) {
            overlaps.push({
              first: entry.text,
              second: control.getAttribute('aria-label') || control.textContent.trim() || control.tagName,
              intersection: `${width.toFixed(1)}x${height.toFixed(1)}`,
            });
          }
        }
      }
    }

    return {
      viewportWidth: window.innerWidth,
      visibleTextCount: textEntries.length,
      minimumContrast: Math.min(...textEntries.map(({ ratio }) => ratio)),
      lowContrast: textEntries
        .filter(({ ratio }) => ratio < 4.5)
        .map(({ text, color, background, ratio }) => ({ text, color, background, ratio })),
      overlaps,
    };
  });
}

async function assertAccessibleLayout(page, description) {
  const audit = await auditVisibleText(page);
  assert.deepEqual(
    audit.lowContrast,
    [],
    `${description} text must meet 4.5:1 contrast: ${JSON.stringify(audit.lowContrast)}`,
  );
  assert.deepEqual(
    audit.overlaps,
    [],
    `${description} contains overlapping text: ${JSON.stringify(audit.overlaps)}`,
  );
  return audit;
}

async function tabUntil(page, selector, maximumTabs = 20) {
  for (let index = 0; index < maximumTabs; index += 1) {
    await page.keyboard.press('Tab');
    const focused = await page.locator(selector).evaluate(
      (element) => element === document.activeElement,
    ).catch(() => false);
    if (focused) {
      const state = await page.locator(selector).evaluate((element) => ({
        focusVisible: element.matches(':focus-visible'),
        outlineStyle: getComputedStyle(element).outlineStyle,
      }));
      assert.equal(state.focusVisible, true, `${selector} should show keyboard focus`);
      assert.notEqual(state.outlineStyle, 'none', `${selector} focus outline must be visible`);
      return;
    }
  }
  assert.fail(`Tab did not reach ${selector}`);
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
    for (const width of [380, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page, width);
      await assertAccessibleLayout(page, `events loading state at ${width}px`);
    }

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
        canEdit: true,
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

test('AC-20 organizer UI shows edit controls only for owned events', async () => {
  apiScenario = {
    kind: 'response',
    payload: {
      canManageEvents: true,
      events: [{
        id: 'owned-event',
        title: 'Owned event',
        date: '2027-01-01T18:00:00.000Z',
        capacity: 5,
        availablePlaces: 5,
        reservationId: null,
        canEdit: true,
      }, {
        id: 'other-organizer-event',
        title: 'Another organizer event',
        date: '2027-01-02T18:00:00.000Z',
        capacity: 5,
        availablePlaces: 5,
        reservationId: null,
        canEdit: false,
      }],
    },
    requestCount: 0,
    status: 200,
  };

  const { context, page } = await openEventsPage();
  try {
    await page.waitForFunction(
      () => document.querySelector('#events-state').dataset.state === 'success',
    );
    assert.equal(await page.locator('[data-edit-event-id]').count(), 1);
    assert.equal(await page.locator('[data-edit-event-id="owned-event"]').count(), 1);
    assert.equal(await page.locator('[data-edit-event-id="other-organizer-event"]').count(), 0);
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
        canEdit: false,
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
        canEdit: true,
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
    await assertAccessibleLayout(page, 'Gemini privacy validation error');
    assert.deepEqual(externalRequests, []);
  } finally {
    await context.close();
  }
});

test('mocked Gemini suggestion loading, success, and fallback states remain accessible', async (t) => {
  apiScenario = {
    kind: 'response',
    payload: { events: [], canManageEvents: true },
    requestCount: 0,
    status: 200,
  };
  let releaseFirstSuggestion;
  const firstSuggestion = new Promise((resolve) => {
    releaseFirstSuggestion = resolve;
  });
  let suggestionRequestCount = 0;
  const { context, externalRequests, page } = await openEventsPage('/events', {
    width: 380,
    height: 900,
  });
  let minimumContrast = Number.POSITIVE_INFINITY;
  let minimumState = '';
  try {
    await page.waitForFunction(
      () => document.querySelector('#organizer-tools').hidden === false,
    );
    await context.route('**/api/events/description-suggestion', async (route) => {
      suggestionRequestCount += 1;
      if (suggestionRequestCount === 1) {
        await route.fulfill(await firstSuggestion);
        return;
      }
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'synthetic_provider_unavailable' }),
      });
    });

    await page.locator('#event-title').fill('Synthetic campus board game night');
    await page.locator('#event-keywords').fill('games, snacks, student clubs');
    await page.locator('#event-description').fill('Organizer-authored description.');
    await page.locator('#suggest-description').click();
    const message = page.locator('#event-form-message');
    await page.locator('#event-form-message[data-state="loading"]').waitFor();
    assert.equal(await message.textContent(), 'Generating a description suggestion...');
    assert.equal(await page.locator('#suggest-description').isDisabled(), true);
    let audit = await assertAccessibleLayout(page, 'Gemini suggestion loading state');
    minimumContrast = Math.min(minimumContrast, audit.minimumContrast);
    minimumState = 'Gemini suggestion loading state';

    releaseFirstSuggestion({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        fallback: false,
        suggestion: 'Join fellow students for a relaxed evening of board games and snacks.',
      }),
    });
    await page.locator('#event-form-message[data-state="success"]').waitFor();
    assert.equal(
      await message.textContent(),
      'Suggestion added. Review and edit it before saving.',
    );
    assert.equal(
      await page.locator('#event-description').inputValue(),
      'Join fellow students for a relaxed evening of board games and snacks.',
    );
    audit = await assertAccessibleLayout(page, 'Gemini suggestion success state');
    if (audit.minimumContrast < minimumContrast) {
      minimumContrast = audit.minimumContrast;
      minimumState = 'Gemini suggestion success state';
    }

    await page.locator('#suggest-description').click();
    await page.locator('#event-form-message[data-state="warning"]').waitFor();
    assert.equal(
      await message.textContent(),
      'A suggestion could not be generated. You can still write the description manually.',
    );
    assert.equal(
      await page.locator('#event-description').inputValue(),
      'Join fellow students for a relaxed evening of board games and snacks.',
    );
    audit = await assertAccessibleLayout(page, 'Gemini suggestion fallback state');
    if (audit.minimumContrast < minimumContrast) {
      minimumContrast = audit.minimumContrast;
      minimumState = 'Gemini suggestion fallback state';
    }
    t.diagnostic(
      `Mocked Gemini states minimum WCAG relative-luminance contrast: ${minimumContrast.toFixed(2)}:1 (${minimumState}).`,
    );
    assert.equal(suggestionRequestCount, 2);
    assert.deepEqual(externalRequests, []);
  } finally {
    releaseFirstSuggestion({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'synthetic_provider_unavailable' }),
    });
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

test('login page labels and authentication feedback are accessible', async (t) => {
  const { context, externalRequests, page } = await openEventsPage('/login');
  try {
    let minimumContrast = Number.POSITIVE_INFINITY;
    let minimumState = '';
    const paths = [
      ['/login', null],
      ['/login?error=1', '#login-error'],
      ['/login?signed_out=1', '#sign-out-message'],
      ['/login?google_error=cancelled', '#google-error'],
      ['/login?google_error=invalid', '#google-error'],
      ['/login?google_error=not_linkable', '#google-error'],
      ['/login?google_error=already_linked', '#google-error'],
      ['/login?google_link=1&google_error=confirmation', '#google-link-confirmation'],
    ];

    for (const width of [380, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [pagePath, visibleSelector] of paths) {
        await page.goto(`${origin}${pagePath}`);
        const metadata = await page.evaluate(() => ({
          title: document.title,
          language: document.documentElement.lang,
          unlabeledInputs: [...document.querySelectorAll('input, textarea, select')]
            .filter((input) => input.getClientRects().length > 0 && input.labels.length === 0)
            .map((input) => input.id || input.name || input.tagName),
        }));
        assert.equal(metadata.title, 'Sign in | Club Events');
        assert.equal(metadata.language, 'en');
        assert.deepEqual(metadata.unlabeledInputs, []);
        if (visibleSelector) assert.equal(await page.locator(visibleSelector).isVisible(), true);
        await assertNoHorizontalOverflow(page, width);
        const audit = await assertAccessibleLayout(page, `${pagePath} at ${width}px`);
        if (audit.minimumContrast < minimumContrast) {
          minimumContrast = audit.minimumContrast;
          minimumState = `${pagePath} at ${width}px`;
        }
      }
    }
    t.diagnostic(
      `Login states minimum WCAG relative-luminance contrast: ${minimumContrast.toFixed(2)}:1 (${minimumState}).`,
    );
    assert.deepEqual(externalRequests, []);
  } finally {
    await context.close();
  }
});

test('visible text meets 4.5:1 contrast and does not overlap at the required widths', async (t) => {
  const states = [
    {
      name: 'student events',
      scenario: {
        kind: 'response',
        status: 200,
        requestCount: 0,
        payload: {
          canManageEvents: false,
          events: [
            {
              id: 'full-event',
              title: `Full event ${'long title '.repeat(9)}`,
              description: `Synthetic description ${'with wrapping words '.repeat(14)}`,
              date: '2027-01-01T18:00:00.000Z',
              capacity: 10,
              availablePlaces: 0,
              reservationId: null,
              canEdit: false,
            },
            {
              id: 'reserved-event',
              title: 'Reserved student event',
              description: 'A synthetic reserved event.',
              date: '2027-01-02T18:00:00.000Z',
              capacity: 10,
              availablePlaces: 8,
              reservationId: 'synthetic-reservation',
              canEdit: false,
            },
          ],
        },
      },
    },
    {
      name: 'organizer event editor',
      scenario: {
        kind: 'response',
        status: 200,
        requestCount: 0,
        payload: {
          canManageEvents: true,
          events: [{
            id: 'organizer-event',
            title: `Organizer event ${'long title '.repeat(8)}`,
            description: 'A synthetic event description.',
            date: '2027-01-03T18:00:00.000Z',
            capacity: 10,
            availablePlaces: 4,
            reservationId: null,
            canEdit: true,
          }],
        },
      },
    },
  ];

  let minimumContrast = Number.POSITIVE_INFINITY;
  let minimumDescription = '';
  for (const width of [380, 768, 1280]) {
    const viewport = { width, height: 900 };
    for (const state of states) {
      apiScenario = state.scenario;
      const { context, externalRequests, page } = await openEventsPage('/events', viewport);
      try {
        await page.waitForFunction(
          () => document.querySelector('#events-state').dataset.state === 'success',
        );
        const metadata = await page.evaluate(() => ({
          title: document.title,
          language: document.documentElement.lang,
          unlabeledInputs: [...document.querySelectorAll('input, textarea, select')]
            .filter((input) => input.getClientRects().length > 0 && input.labels.length === 0)
            .map((input) => input.id || input.name || input.tagName),
        }));
        assert.equal(metadata.title, 'Upcoming events | Club Events');
        assert.equal(metadata.language, 'en');
        assert.deepEqual(metadata.unlabeledInputs, []);
        await assertNoHorizontalOverflow(page, width);
        const audit = await assertAccessibleLayout(page, `${state.name} at ${width}px`);
        assert.ok(audit.visibleTextCount > 0);
        assert.deepEqual(externalRequests, []);
        if (audit.minimumContrast < minimumContrast) {
          minimumContrast = audit.minimumContrast;
          minimumDescription = `${state.name} at ${width}px`;
        }
      } finally {
        await context.close();
      }
    }

    const login = await openEventsPage('/login?google_link=1', viewport);
    try {
      await assertNoHorizontalOverflow(login.page, width);
      const audit = await assertAccessibleLayout(login.page, `Google-link login at ${width}px`);
      if (audit.minimumContrast < minimumContrast) {
        minimumContrast = audit.minimumContrast;
        minimumDescription = `Google-link login at ${width}px`;
      }
    } finally {
      await login.context.close();
    }
  }

  for (const scenario of [
    {
      name: 'empty events',
      status: 200,
      payload: { events: [], canManageEvents: false },
      expectedState: 'empty',
    },
    {
      name: 'event loading error',
      status: 503,
      payload: { error: 'synthetic_failure' },
      expectedState: 'error',
    },
    {
      name: 'expired session error',
      status: 401,
      payload: { error: 'unauthenticated' },
      expectedState: 'error',
    },
  ]) {
    for (const width of [380, 768, 1280]) {
      apiScenario = { ...scenario, kind: 'response', requestCount: 0 };
      const { context, externalRequests, page } = await openEventsPage('/events', {
        width,
        height: 900,
      });
      try {
        await page.waitForFunction(
          (state) => document.querySelector('#events-state').dataset.state === state,
          scenario.expectedState,
        );
        if (scenario.name === 'expired session error') {
          assert.equal(await page.locator('#events-message').textContent(), (
            'Your session has expired. Sign in again, then return to events.'
          ));
          assert.equal(await page.locator('#events-state a[href="/login"]').isVisible(), true);
        }
        await assertNoHorizontalOverflow(page, width);
        const audit = await assertAccessibleLayout(page, `${scenario.name} at ${width}px`);
        assert.deepEqual(externalRequests, []);
        if (audit.minimumContrast < minimumContrast) {
          minimumContrast = audit.minimumContrast;
          minimumDescription = `${scenario.name} at ${width}px`;
        }
      } finally {
        await context.close();
      }
    }
  }
  t.diagnostic(
    `Events/login states minimum WCAG relative-luminance contrast: ${minimumContrast.toFixed(2)}:1 (${minimumDescription}); no visible text overlaps were detected at 380, 768, or 1280px.`,
  );
});

test('student can sign in, reserve, cancel, and sign out using only the keyboard', async () => {
  apiScenario = {
    kind: 'response',
    status: 200,
    requestCount: 0,
    reserved: false,
    payload: () => ({
      canManageEvents: false,
      events: [{
        id: 'keyboard-flow-event',
        title: 'Synthetic keyboard flow event',
        date: '2027-01-01T18:00:00.000Z',
        capacity: 5,
        availablePlaces: apiScenario.reserved ? 4 : 5,
        reservationId: apiScenario.reserved ? 'synthetic-reservation' : null,
        canEdit: false,
      }],
    }),
    onReserve: () => { apiScenario.reserved = true; },
    onCancel: () => { apiScenario.reserved = false; },
  };
  loginPostCount = 0;
  logoutPostCount = 0;
  const { context, externalRequests, page } = await openEventsPage('/login');
  try {
    await tabUntil(page, '#email');
    await page.keyboard.type('student@example.test');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'password');
    await page.keyboard.type('synthetic-password');
    await assertAccessibleLayout(page, 'keyboard sign-in with synthetic values');
    await tabUntil(page, 'form[action="/login"] button[type="submit"]', 1);
    await page.keyboard.press('Tab');
    assert.equal(
      await page.locator('a.google-signin').evaluate((element) => element === document.activeElement),
      true,
    );
    assert.equal(
      await page.locator('a.google-signin').evaluate((element) => element.matches(':focus-visible')),
      true,
    );
    await page.keyboard.press('Shift+Tab');
    assert.equal(
      await page.locator('form[action="/login"] button[type="submit"]')
        .evaluate((element) => element === document.activeElement),
      true,
    );
    await page.keyboard.press('Enter');
    await page.waitForURL(`${origin}/events`);
    await page.waitForFunction(
      () => document.querySelector('#events-state').dataset.state === 'success',
    );
    assert.equal(loginPostCount, 1);

    await tabUntil(page, 'button[data-action="reserve"]');
    await page.keyboard.press('Enter');
    await page.getByText('Reservation confirmed. Available places have been refreshed.')
      .waitFor({ state: 'visible' });
    assert.equal(apiScenario.reserved, true);
    await assertAccessibleLayout(page, 'reservation success state');

    await tabUntil(page, 'button[data-action="cancel"]');
    await page.keyboard.press('Enter');
    await page.getByText('Reservation cancelled. Available places have been refreshed.')
      .waitFor({ state: 'visible' });
    assert.equal(apiScenario.reserved, false);
    await assertAccessibleLayout(page, 'reservation cancellation success state');

    await tabUntil(page, 'form[action="/logout"] button');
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
