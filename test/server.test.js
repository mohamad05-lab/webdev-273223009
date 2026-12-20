const assert = require('node:assert/strict');
const net = require('node:net');
const test = require('node:test');
const { startServer, validateEnvironment } = require('../src/server');
const appModule = require('../src/app');

test('startup validation requires a production database URL and preserves local defaults', () => {
  assert.throws(
    () => validateEnvironment({ NODE_ENV: 'production' }),
    /Missing required environment variable DATABASE_URL in production/,
  );
  assert.equal(validateEnvironment({}), 3000);
  assert.equal(validateEnvironment({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:password@db.example.test/events',
    PORT: '4321',
    PUBLIC_BASE_URL: 'https://events.example.test',
  }), 4321);
});

test('startup validation rejects invalid ports and public base URLs', () => {
  assert.throws(
    () => validateEnvironment({ PORT: 'not-a-port' }),
    /Invalid PORT/,
  );
  assert.throws(
    () => validateEnvironment({ PORT: '65536' }),
    /Invalid PORT/,
  );
  assert.throws(
    () => validateEnvironment({ PUBLIC_BASE_URL: 'file:///tmp/app' }),
    /Invalid PUBLIC_BASE_URL/,
  );
});

test('server listens on the validated port without a database preflight', async (context) => {
  const calls = [];
  const server = { listening: true };
  context.mock.method(console, 'log', () => {});

  const result = await startServer({
    env: { PORT: '4321' },
    serverApp: {
      listen: (port, host, onListening) => {
        calls.push(['listen', port, host]);
        onListening();
        return server;
      },
    },
  });

  assert.equal(result, server);
  assert.deepEqual(calls, [
    ['listen', 4321, '0.0.0.0'],
  ]);
});

async function findAvailablePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => {
    probe.close((error) => (error ? reject(error) : resolve()));
  });
  return port;
}

test('server starts and reports 503 health while the database is unavailable', async (context) => {
  const port = await findAvailablePort();
  const serverApp = appModule.createApp({
    health: {
      checkDatabase: async () => {
        throw new Error('private database connection detail');
      },
    },
  });
  context.mock.method(console, 'log', () => {});

  const server = await startServer({
    env: {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://db.example.test/club_events',
      PORT: String(port),
    },
    serverApp,
  });

  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    const body = await response.text();
    assert.equal(response.status, 503);
    assert.deepEqual(JSON.parse(body), { status: 'error', db: 'down' });
    assert.doesNotMatch(body, /private database connection detail|Error:|at /);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
