const assert = require('node:assert/strict');
const test = require('node:test');
const database = require('../src/data/db');
const healthService = require('../src/services/healthService');
const appModule = require('../src/app');
const express = require('express');
const errorHandler = require('../src/middleware/errorHandler');

async function withServer(app, callback) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const address = server.address();
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test('health service checks the database through the data layer', async (context) => {
  let query;
  context.mock.method(database.pool, 'query', async (statement) => {
    query = statement;
    return { rows: [{ '?column?': 1 }] };
  });

  await healthService.checkDatabase();
  assert.equal(query, 'SELECT 1');
});

test('GET /health is public and returns 200 when the database check succeeds', async () => {
  const app = appModule.createApp({
    health: { checkDatabase: async () => {} },
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok', db: 'ok' });
  });
});

test('GET /health returns 503 without leaking database errors', async (context) => {
  context.mock.method(database.pool, 'query', async () => {
    throw new Error('private database connection detail');
  });
  const app = appModule.createApp();

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);
    const body = await response.text();
    assert.equal(response.status, 503);
    assert.deepEqual(JSON.parse(body), { status: 'error', db: 'down' });
    assert.doesNotMatch(body, /private database connection detail|Error:|at /);
  });
});

test('unknown pages, API routes, and static assets return 404', async () => {
  const app = appModule.createApp({
    health: { checkDatabase: async () => {} },
  });

  await withServer(app, async (baseUrl) => {
    const page = await fetch(`${baseUrl}/missing-page`);
    assert.equal(page.status, 404);
    assert.equal(await page.text(), 'Not found');

    const api = await fetch(`${baseUrl}/api/missing`);
    assert.equal(api.status, 404);
    assert.deepEqual(await api.json(), { error: 'not_found' });

    const asset = await fetch(`${baseUrl}/assets/missing.css`);
    assert.equal(asset.status, 404);
    assert.equal(await asset.text(), 'Not found');
  });
});

test('unexpected API and page errors return generic responses without stack traces', async () => {
  const app = express();
  app.get('/api/failure', (req, res, next) => {
    next(new Error('private internal failure'));
  });
  app.get('/page-failure', (req, res, next) => {
    next(new Error('private internal failure'));
  });
  app.use(errorHandler);

  await withServer(app, async (baseUrl) => {
    const api = await fetch(`${baseUrl}/api/failure`);
    const apiBody = await api.text();
    assert.equal(api.status, 500);
    assert.deepEqual(JSON.parse(apiBody), { error: 'internal_server_error' });
    assert.doesNotMatch(apiBody, /private internal failure|Error:|at /);

    const page = await fetch(`${baseUrl}/page-failure`);
    const pageBody = await page.text();
    assert.equal(page.status, 500);
    assert.equal(pageBody, 'An unexpected error occurred.');
    assert.doesNotMatch(pageBody, /private internal failure|Error:|at /);
  });
});

test('invalid API JSON retains its generic 400 response', async () => {
  const app = appModule.createApp({
    health: { checkDatabase: async () => {} },
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/missing`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_json' });
  });
});
