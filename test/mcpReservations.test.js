const assert = require('node:assert/strict');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');
const test = require('node:test');

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (testDatabaseUrl) {
  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1));
  assert.match(databaseName, /(^|[_-])test([_-]|$)/i);
  process.env.DATABASE_URL = testDatabaseUrl;
}

const { pool } = testDatabaseUrl ? require('../src/data/db') : { pool: null };
const databaseTest = testDatabaseUrl ? test : test.skip;

async function createFixture(context, { studentCount = 2, includeOrganizer = false } = {}) {
  const eventId = randomUUID();
  const studentIds = Array.from({ length: studentCount }, () => randomUUID());
  const organizerId = includeOrganizer ? randomUUID() : null;
  const userIds = [...studentIds, ...(organizerId ? [organizerId] : [])];
  const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const tokens = new Map();

  await pool.query(
    `INSERT INTO events (id, title, starts_at, capacity)
     VALUES ($1, $2, $3, 5)`,
    [eventId, `Exercise 3 MCP test event ${eventId}`, startsAt],
  );
  await pool.query(
    `INSERT INTO users (id, email, password_hash, role)
     SELECT student_id, 'student-' || student_id::text || '@example.test',
            'test-only-password-hash', 'student'
     FROM unnest($1::uuid[]) AS students(student_id)`,
    [studentIds],
  );

  if (organizerId) {
    await pool.query(
      `INSERT INTO users (id, email, password_hash, role)
       VALUES ($1, $2, 'test-only-password-hash', 'organizer')`,
      [organizerId, `organizer-${organizerId}@example.test`],
    );
  }

  for (const userId of userIds) {
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await pool.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + interval '1 hour')`,
      [userId, tokenHash],
    );
    tokens.set(userId, token);
  }

  context.after(async () => {
    await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
  });

  return { eventId, organizerId, studentIds, tokens };
}

function startMcpServer(token) {
  const child = spawn(
    process.execPath,
    [path.join(__dirname, '../mcp-server/server.js')],
    {
      env: {
        ...process.env,
        DATABASE_URL: testDatabaseUrl,
        MCP_TOKEN: token ?? '',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  const output = readline.createInterface({ input: child.stdout });
  const pending = new Map();
  let nextId = 1;

  child.stderr.resume();
  output.on('line', (line) => {
    let response;
    try {
      response = JSON.parse(line);
    } catch (error) {
      for (const waiter of pending.values()) waiter.reject(error);
      pending.clear();
      return;
    }

    const waiter = pending.get(response.id);
    if (waiter) {
      pending.delete(response.id);
      waiter.resolve(response);
    }
  });
  child.on('exit', (code, signal) => {
    const error = new Error(`MCP server exited before replying (${signal ?? code})`);
    for (const waiter of pending.values()) waiter.reject(error);
    pending.clear();
  });

  return {
    request(message) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(message.id);
          reject(new Error(`Timed out waiting for MCP response ${message.id}`));
        }, 5000);
        pending.set(message.id, {
          resolve(response) {
            clearTimeout(timer);
            resolve(response);
          },
          reject(error) {
            clearTimeout(timer);
            reject(error);
          },
        });
        child.stdin.write(`${JSON.stringify(message)}\n`);
      });
    },
    async close() {
      output.close();
      if (child.exitCode !== null) return;
      await new Promise((resolve) => {
        child.once('exit', resolve);
        child.kill('SIGTERM');
      });
    },
  };
}

function rpc(id, method, params) {
  return { jsonrpc: '2.0', id, method, params };
}

function parseToolText(response) {
  return JSON.parse(response.result.content[0].text);
}

databaseTest('MCP project tools use the authenticated session and shared services', async (context) => {
  const { eventId, studentIds, tokens } = await createFixture(context);
  const client = startMcpServer(tokens.get(studentIds[0]));
  context.after(() => client.close());

  const initialized = await client.request(rpc(1, 'initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'test-client', version: '1.0.0' },
  }));
  assert.equal(initialized.result.serverInfo.name, 'lectures');

  const toolsResponse = await client.request(rpc(2, 'tools/list'));
  const tools = toolsResponse.result.tools;
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ['find_lecture', 'search_topics', 'list_events', 'my_reservations', 'reserve_event'],
  );
  assert.ok(tools.every((tool) => tool.description.length >= 20));
  assert.equal(tools.find((tool) => tool.name === 'reserve_event').inputSchema.properties.userId, undefined);

  const forgedUserCall = await client.request(rpc(3, 'tools/call', {
    name: 'reserve_event',
    arguments: { eventId, userId: studentIds[1] },
  }));
  assert.equal(forgedUserCall.result.isError, true);

  const reservationResponse = await client.request(rpc(4, 'tools/call', {
    name: 'reserve_event',
    arguments: { eventId },
  }));
  assert.equal(reservationResponse.result.isError, false);
  const reservation = parseToolText(reservationResponse);

  const storedReservation = await pool.query(
    'SELECT user_id FROM reservations WHERE id = $1',
    [reservation.reservationId],
  );
  assert.equal(storedReservation.rows[0].user_id, studentIds[0]);

  const mineResponse = await client.request(rpc(5, 'tools/call', {
    name: 'my_reservations',
    arguments: {},
  }));
  const mine = parseToolText(mineResponse).reservations;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].id, reservation.reservationId);

  const eventsResponse = await client.request(rpc(6, 'tools/call', {
    name: 'list_events',
    arguments: {},
  }));
  const event = parseToolText(eventsResponse).events.find((item) => item.id === eventId);
  assert.equal(event.reservationId, reservation.reservationId);

  const lectureResponse = await client.request(rpc(7, 'tools/call', {
    name: 'find_lecture',
    arguments: { number: 5 },
  }));
  assert.match(lectureResponse.result.content[0].text, /Lecture 5:/);
});

databaseTest('MCP project tools reject callers without a valid session token', async (context) => {
  const client = startMcpServer('');
  context.after(() => client.close());

  const response = await client.request(rpc(1, 'tools/call', {
    name: 'list_events',
    arguments: {},
  }));

  assert.equal(response.result.isError, true);
  assert.match(response.result.content[0].text, /Authentication required/);
});

databaseTest('MCP reserve_event rejects organizers without creating a reservation', async (context) => {
  const { eventId, organizerId, tokens } = await createFixture(context, {
    includeOrganizer: true,
  });
  const client = startMcpServer(tokens.get(organizerId));
  context.after(() => client.close());

  const response = await client.request(rpc(1, 'tools/call', {
    name: 'reserve_event',
    arguments: { eventId },
  }));
  const stored = await pool.query(
    `SELECT count(*)::integer AS count
     FROM reservations
     WHERE event_id = $1 AND status = 'confirmed'`,
    [eventId],
  );

  assert.deepEqual(
    {
      isError: response.result.isError,
      confirmedReservations: stored.rows[0].count,
    },
    { isError: true, confirmedReservations: 0 },
  );
});

databaseTest('MCP explains that only students can reserve event places', async (context) => {
  const { eventId, organizerId, tokens } = await createFixture(context, {
    includeOrganizer: true,
  });
  const client = startMcpServer(tokens.get(organizerId));
  context.after(() => client.close());

  const response = await client.request(rpc(1, 'tools/call', {
    name: 'reserve_event',
    arguments: { eventId },
  }));

  assert.equal(response.result.isError, true);
  assert.equal(
    response.result.content[0].text,
    'Only students can reserve places at events.',
  );
});
