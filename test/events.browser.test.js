const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright');

const publicDirectory = path.join(__dirname, '..', 'public');
const staticFiles = new Map([
  ['/events', ['events.html', 'text/html; charset=utf-8']],
  ['/assets/app.css', ['assets/app.css', 'text/css; charset=utf-8']],
  ['/assets/events.js', ['assets/events.js', 'text/javascript; charset=utf-8']],
]);

let apiScenario;
let browser;
let origin;
let server;

function respondWithJson(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
}

async function handleRequest(request, response) {
  const { pathname } = new URL(request.url, 'http://127.0.0.1');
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

async function openEventsPage() {
  const context = await browser.newContext();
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
  await page.goto(`${origin}/events`);
  return { context, externalRequests, page };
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
    await page.locator('#events-list .event-card').waitFor();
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
