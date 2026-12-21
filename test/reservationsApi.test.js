const assert = require('node:assert/strict');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const test = require('node:test');

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (testDatabaseUrl) {
  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1));
  assert.match(databaseName, /(^|[_-])test([_-]|$)/i);
  process.env.DATABASE_URL = testDatabaseUrl;
}

const { pool } = testDatabaseUrl ? require('../src/data/db') : { pool: null };
const app = testDatabaseUrl ? require('../src/app') : null;
const reservationsService = testDatabaseUrl
  ? require('../src/services/reservationsService')
  : null;
const databaseTest = testDatabaseUrl ? test : test.skip;
let server;
let baseUrl;

if (testDatabaseUrl) {
  test.before(async () => {
    server = await new Promise((resolve, reject) => {
      const instance = app.listen(0, '127.0.0.1');
      instance.once('listening', () => resolve(instance));
      instance.once('error', reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  test.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await pool.end();
  });
}

async function createFixture(
  context,
  { capacity = 5, studentCount = 1, includeOrganizer = false } = {},
) {
  const eventId = randomUUID();
  const studentIds = Array.from({ length: studentCount }, () => randomUUID());
  const organizerId = includeOrganizer ? randomUUID() : null;
  const userIds = [...studentIds, ...(organizerId ? [organizerId] : [])];
  const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const tokens = new Map();

  await pool.query(
    `INSERT INTO events (id, title, starts_at, capacity)
     VALUES ($1, $2, $3, $4)`,
    [eventId, `Exercise 3 API test event ${eventId}`, startsAt, capacity],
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

async function request(path, { method = 'GET', token, origin = baseUrl } = {}) {
  const headers = {};
  if (origin) headers.origin = origin;
  if (token) headers.cookie = `club_session=${token}`;
  return fetch(`${baseUrl}${path}`, { method, headers });
}

async function responseJson(response) {
  return response.json();
}

async function countConfirmedReservations(eventId) {
  const result = await pool.query(
    `SELECT count(*)::integer AS count
     FROM reservations
     WHERE event_id = $1 AND status = 'confirmed'`,
    [eventId],
  );
  return result.rows[0].count;
}

async function withFailingReservationInsert(eventId, callback) {
  const suffix = randomUUID().replaceAll('-', '');
  const functionName = `fail_api_reservation_${suffix}`;
  const triggerName = `fail_api_reservation_${suffix}`;
  let functionCreated = false;
  let triggerCreated = false;

  try {
    await pool.query(`
      CREATE FUNCTION public."${functionName}"() RETURNS trigger
      LANGUAGE plpgsql
      AS $function$
      BEGIN
        IF NEW.event_id = '${eventId}'::uuid THEN
          RAISE EXCEPTION 'injected test database failure' USING ERRCODE = 'P0001';
        END IF;
        RETURN NEW;
      END
      $function$
    `);
    functionCreated = true;
    await pool.query(
      `CREATE TRIGGER "${triggerName}"
       AFTER INSERT ON reservations
       FOR EACH ROW EXECUTE FUNCTION public."${functionName}"()`,
    );
    triggerCreated = true;
    return await callback();
  } finally {
    if (triggerCreated) {
      await pool.query(`DROP TRIGGER "${triggerName}" ON reservations`);
    }
    if (functionCreated) {
      await pool.query(`DROP FUNCTION public."${functionName}"()`);
    }
  }
}

databaseTest('AC-10 events include the signed-in student reservation information', async (context) => {
  const { eventId, studentIds, tokens } = await createFixture(context, {
    capacity: 2,
    studentCount: 2,
  });
  const reservation = await reservationsService.reserveEvent(studentIds[0], eventId, 'student');

  const ownerResponse = await request('/api/events', { token: tokens.get(studentIds[0]) });
  const otherResponse = await request('/api/events', { token: tokens.get(studentIds[1]) });
  const ownerEvent = (await responseJson(ownerResponse)).events.find((event) => event.id === eventId);
  const otherEvent = (await responseJson(otherResponse)).events.find((event) => event.id === eventId);

  assert.equal(ownerResponse.status, 200);
  assert.equal(otherResponse.status, 200);
  assert.equal(ownerEvent.reservationId, reservation.id);
  assert.equal(ownerEvent.availablePlaces, 1);
  assert.equal(otherEvent.reservationId, null);
});

databaseTest('AC-12 reservation endpoint returns 201 and creates the reservation', async (context) => {
  const { eventId, studentIds, tokens } = await createFixture(context);

  const response = await request(`/api/events/${eventId}/reservations`, {
    method: 'POST',
    token: tokens.get(studentIds[0]),
  });
  const body = await responseJson(response);

  assert.equal(response.status, 201);
  assert.equal(body.reservation.event_id, eventId);
  assert.equal(body.reservation.user_id, studentIds[0]);
  assert.equal(await countConfirmedReservations(eventId), 1);
});

databaseTest('an organizer cannot reserve an event through HTTP', async (context) => {
  const { eventId, organizerId, tokens } = await createFixture(context, {
    includeOrganizer: true,
  });

  const response = await request(`/api/events/${eventId}/reservations`, {
    method: 'POST',
    token: tokens.get(organizerId),
  });
  const confirmedReservations = await countConfirmedReservations(eventId);

  assert.deepEqual(
    { status: response.status, confirmedReservations },
    { status: 403, confirmedReservations: 0 },
  );
});

databaseTest('AC-13 full event reservation returns 409 and does not add a row', async (context) => {
  const { eventId, studentIds, tokens } = await createFixture(context, {
    capacity: 1,
    studentCount: 2,
  });
  await reservationsService.reserveEvent(studentIds[0], eventId, 'student');

  const response = await request(`/api/events/${eventId}/reservations`, {
    method: 'POST',
    token: tokens.get(studentIds[1]),
  });

  assert.equal(response.status, 409);
  assert.deepEqual(await responseJson(response), { error: 'event_full' });
  assert.equal(await countConfirmedReservations(eventId), 1);
});

databaseTest('AC-14 duplicate reservation endpoint returns 409 without a second row', async (context) => {
  const { eventId, studentIds, tokens } = await createFixture(context);
  const path = `/api/events/${eventId}/reservations`;

  assert.equal((await request(path, {
    method: 'POST',
    token: tokens.get(studentIds[0]),
  })).status, 201);
  const duplicateResponse = await request(path, {
    method: 'POST',
    token: tokens.get(studentIds[0]),
  });

  assert.equal(duplicateResponse.status, 409);
  assert.deepEqual(await responseJson(duplicateResponse), { error: 'duplicate_reservation' });
  assert.equal(await countConfirmedReservations(eventId), 1);
});

databaseTest('AC-15 cancellation endpoint returns 204 and deletes the owner reservation', async (context) => {
  const { eventId, studentIds, tokens } = await createFixture(context);
  const reservation = await reservationsService.reserveEvent(studentIds[0], eventId, 'student');

  const response = await request(`/api/reservations/${reservation.id}`, {
    method: 'DELETE',
    token: tokens.get(studentIds[0]),
  });

  assert.equal(response.status, 204);
  assert.equal(await countConfirmedReservations(eventId), 0);
});

databaseTest('AC-16 cancellation endpoint returns 403 for another student', async (context) => {
  const { eventId, studentIds, tokens } = await createFixture(context, { studentCount: 2 });
  const reservation = await reservationsService.reserveEvent(studentIds[0], eventId, 'student');

  const response = await request(`/api/reservations/${reservation.id}`, {
    method: 'DELETE',
    token: tokens.get(studentIds[1]),
  });

  assert.equal(response.status, 403);
  assert.deepEqual(await responseJson(response), { error: 'reservation_not_owned' });
  assert.equal(await countConfirmedReservations(eventId), 1);
});

databaseTest('AC-17 unauthenticated reserve and cancel requests return 401 without changes', async (context) => {
  const { eventId, studentIds } = await createFixture(context);
  const reservation = await reservationsService.reserveEvent(studentIds[0], eventId, 'student');

  const reserveResponse = await request(`/api/events/${eventId}/reservations`, { method: 'POST' });
  const cancelResponse = await request(`/api/reservations/${reservation.id}`, { method: 'DELETE' });

  assert.equal(reserveResponse.status, 401);
  assert.equal(cancelResponse.status, 401);
  assert.equal(await countConfirmedReservations(eventId), 1);
});

databaseTest('cross-origin reservation mutations are rejected without database changes', async (context) => {
  const { eventId, studentIds, tokens } = await createFixture(context);
  const reservation = await reservationsService.reserveEvent(studentIds[0], eventId, 'student');
  const attackerOrigin = 'https://attacker.example';

  const reserveResponse = await request(`/api/events/${eventId}/reservations`, {
    method: 'POST',
    token: tokens.get(studentIds[0]),
    origin: attackerOrigin,
  });
  const cancelResponse = await request(`/api/reservations/${reservation.id}`, {
    method: 'DELETE',
    token: tokens.get(studentIds[0]),
    origin: attackerOrigin,
  });
  const missingOriginResponse = await request(`/api/events/${eventId}/reservations`, {
    method: 'POST',
    token: tokens.get(studentIds[0]),
    origin: null,
  });

  assert.equal(reserveResponse.status, 403);
  assert.equal(cancelResponse.status, 403);
  assert.equal(missingOriginResponse.status, 403);
  assert.equal(await countConfirmedReservations(eventId), 1);
});

databaseTest('AC-18 nonexistent event or reservation returns 404', async (context) => {
  const { studentIds, tokens } = await createFixture(context);
  const missingId = randomUUID();

  const reserveResponse = await request(`/api/events/${missingId}/reservations`, {
    method: 'POST',
    token: tokens.get(studentIds[0]),
  });
  const cancelResponse = await request(`/api/reservations/${missingId}`, {
    method: 'DELETE',
    token: tokens.get(studentIds[0]),
  });

  assert.equal(reserveResponse.status, 404);
  assert.deepEqual(await responseJson(reserveResponse), { error: 'event_not_found' });
  assert.equal(cancelResponse.status, 404);
  assert.deepEqual(await responseJson(cancelResponse), { error: 'reservation_not_found' });
});

databaseTest('AC-19 database failure returns 500 without partial changes', async (context) => {
  const { eventId, studentIds, tokens } = await createFixture(context);

  const response = await withFailingReservationInsert(eventId, () => request(
    `/api/events/${eventId}/reservations`,
    { method: 'POST', token: tokens.get(studentIds[0]) },
  ));

  assert.equal(response.status, 500);
  assert.deepEqual(await responseJson(response), { error: 'internal_server_error' });
  assert.equal(await countConfirmedReservations(eventId), 0);
});
