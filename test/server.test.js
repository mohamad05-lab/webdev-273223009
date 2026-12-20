const assert = require('node:assert/strict');
const test = require('node:test');
const { startServer, validateEnvironment } = require('../src/server');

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

test('server checks the database before listening and uses the validated port', async (context) => {
  const calls = [];
  const server = { listening: true };
  context.mock.method(console, 'log', () => {});

  const result = await startServer({
    env: { PORT: '4321' },
    database: {
      query: async (sql) => calls.push(['query', sql]),
    },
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
    ['query', 'SELECT 1'],
    ['listen', 4321, '0.0.0.0'],
  ]);
});

test('database startup failures are clear and do not expose connection details', async () => {
  let listening = false;
  await assert.rejects(
    startServer({
      env: { DATABASE_URL: 'postgresql://test-only-placeholder' },
      database: { query: async () => { throw new Error('private connection detail'); } },
      serverApp: { listen: () => { listening = true; } },
    }),
    (error) => {
      assert.match(error.message, /Unable to connect to the application database/);
      assert.doesNotMatch(error.message, /private connection detail/);
      return true;
    },
  );
  assert.equal(listening, false);
});
