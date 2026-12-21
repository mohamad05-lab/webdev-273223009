const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (testDatabaseUrl) {
  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1));
  assert.match(databaseName, /(^|[_-])test([_-]|$)/i);
  process.env.DATABASE_URL = testDatabaseUrl;
}

const { pool } = testDatabaseUrl ? require('../src/data/db') : { pool: null };
const databaseTest = testDatabaseUrl ? test : test.skip;
let reservationsService;

function getReservationsService() {
  reservationsService ??= require('../src/services/reservationsService');
  return reservationsService;
}

test('my reservations filters cancelled rows and maps confirmed rows', async (context) => {
  const reservationsData = require('../src/data/reservations');
  context.mock.method(reservationsData, 'listForUser', async () => [
    {
      id: 'confirmed-1',
      event_id: 'event-1',
      user_id: 'student-1',
      status: 'confirmed',
      title: 'Campus Board Game Night',
      starts_at: new Date('2026-12-21T18:00:00.000Z'),
    },
    {
      id: 'cancelled-1',
      event_id: 'event-2',
      user_id: 'student-1',
      status: 'cancelled',
      title: 'Cancelled Meetup',
      starts_at: new Date('2026-12-22T18:00:00.000Z'),
    },
  ]);

  assert.deepEqual(await getReservationsService().listMyReservations('student-1'), [{
    id: 'confirmed-1',
    eventId: 'event-1',
    eventTitle: 'Campus Board Game Night',
    eventDate: '2026-12-21T18:00:00.000Z',
  }]);
});

test('reservation service rejects organizers before opening a transaction', async () => {
  const reservationsData = require('../src/data/reservations');
  const originalWithTransaction = reservationsData.withTransaction;
  let transactionStarted = false;
  reservationsData.withTransaction = async () => {
    transactionStarted = true;
  };

  try {
    await assert.rejects(
      getReservationsService().reserveEvent(randomUUID(), randomUUID(), 'organizer'),
      (error) => error.code === 'student_required',
    );
    assert.equal(transactionStarted, false);
  } finally {
    reservationsData.withTransaction = originalWithTransaction;
  }
});

async function createFixture(context, { capacity = 5, studentCount = 1 } = {}) {
  const eventId = randomUUID();
  const studentIds = Array.from({ length: studentCount }, () => randomUUID());
  const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await pool.query(
    `INSERT INTO events (id, title, starts_at, capacity)
     VALUES ($1, $2, $3, $4)`,
    [eventId, `Exercise 3 test event ${eventId}`, startsAt, capacity],
  );
  await pool.query(
    `INSERT INTO users (id, email, password_hash, role)
     SELECT student_id, 'student-' || student_id::text || '@example.test',
            'test-only-password-hash', 'student'
     FROM unnest($1::uuid[]) AS students(student_id)`,
    [studentIds],
  );

  context.after(async () => {
    await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [studentIds]);
  });

  return { eventId, studentIds };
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

databaseTest('AC-13 concurrent reservations cannot exceed event capacity', async (context) => {
  const { eventId, studentIds } = await createFixture(context, { capacity: 1, studentCount: 2 });
  const service = getReservationsService();
  const results = await Promise.allSettled(
    studentIds.map((studentId) => service.reserveEvent(studentId, eventId, 'student')),
  );
  const fulfilled = results.filter((result) => result.status === 'fulfilled');
  const rejected = results.filter((result) => result.status === 'rejected');

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, 'event_full');
  assert.equal(await countConfirmedReservations(eventId), 1);
});

databaseTest('AC-14 duplicate reservation is refused without adding a row', async (context) => {
  const { eventId, studentIds } = await createFixture(context);
  const service = getReservationsService();
  await service.reserveEvent(studentIds[0], eventId, 'student');

  await assert.rejects(
    service.reserveEvent(studentIds[0], eventId, 'student'),
    (error) => error.code === 'duplicate_reservation',
  );
  assert.equal(await countConfirmedReservations(eventId), 1);
});

test('AC-14 a unique-index violation is reported as a duplicate reservation', async () => {
  const reservationsData = require('../src/data/reservations');
  const originalWithTransaction = reservationsData.withTransaction;
  const eventId = randomUUID();
  const userId = randomUUID();

  try {
    reservationsData.withTransaction = (work) => work({
      lockEvent: async () => ({ id: eventId, capacity: 1 }),
      findConfirmedReservation: async () => null,
      countConfirmedReservations: async () => 0,
      insertConfirmedReservation: async () => {
        const error = new Error('unique violation');
        error.code = '23505';
        error.constraint = 'reservations_confirmed_event_user_idx';
        throw error;
      },
    });

    await assert.rejects(
      getReservationsService().reserveEvent(userId, eventId, 'student'),
      (error) => error.code === 'duplicate_reservation',
    );

    const unrelatedUniqueError = new Error('unrelated unique violation');
    unrelatedUniqueError.code = '23505';
    unrelatedUniqueError.constraint = 'reservations_pkey';
    reservationsData.withTransaction = (work) => work({
      lockEvent: async () => ({ id: eventId, capacity: 1 }),
      findConfirmedReservation: async () => null,
      countConfirmedReservations: async () => 0,
      insertConfirmedReservation: async () => {
        throw unrelatedUniqueError;
      },
    });

    await assert.rejects(
      getReservationsService().reserveEvent(userId, eventId, 'student'),
      (error) => error === unrelatedUniqueError,
    );
  } finally {
    reservationsData.withTransaction = originalWithTransaction;
  }
});

databaseTest('AC-15 a student can cancel and delete their own reservation', async (context) => {
  const { eventId, studentIds } = await createFixture(context);
  const service = getReservationsService();
  const reservation = await service.reserveEvent(studentIds[0], eventId, 'student');

  await service.cancelReservation(studentIds[0], reservation.id);

  const result = await pool.query('SELECT id FROM reservations WHERE id = $1', [reservation.id]);
  assert.equal(result.rowCount, 0);
});

databaseTest('AC-16 another student cannot cancel the reservation', async (context) => {
  const { eventId, studentIds } = await createFixture(context, { studentCount: 2 });
  const service = getReservationsService();
  const reservation = await service.reserveEvent(studentIds[0], eventId, 'student');

  await assert.rejects(
    service.cancelReservation(studentIds[1], reservation.id),
    (error) => error.code === 'reservation_not_owned',
  );
  assert.equal(await countConfirmedReservations(eventId), 1);
});

databaseTest('AC-18 missing event or reservation is reported without database changes', async (context) => {
  const { eventId, studentIds } = await createFixture(context);
  const service = getReservationsService();
  const missingId = randomUUID();

  await assert.rejects(
    service.reserveEvent(studentIds[0], missingId, 'student'),
    (error) => error.code === 'event_not_found',
  );
  await assert.rejects(
    service.cancelReservation(studentIds[0], missingId),
    (error) => error.code === 'reservation_not_found',
  );
  assert.equal(await countConfirmedReservations(eventId), 0);
});

databaseTest('AC-18 a legacy cancelled reservation is not cancellable again', async (context) => {
  const { eventId, studentIds } = await createFixture(context);
  const reservationId = randomUUID();
  await pool.query(
    `INSERT INTO reservations (id, event_id, user_id, status)
     VALUES ($1, $2, $3, 'cancelled')`,
    [reservationId, eventId, studentIds[0]],
  );

  await assert.rejects(
    getReservationsService().cancelReservation(studentIds[0], reservationId),
    (error) => error.code === 'reservation_not_found',
  );
  const result = await pool.query(
    'SELECT status FROM reservations WHERE id = $1',
    [reservationId],
  );
  assert.equal(result.rows[0].status, 'cancelled');
});

databaseTest('AC-19 failed reservation insert leaves no partial database changes', async (context) => {
  const { eventId, studentIds } = await createFixture(context);
  const suffix = randomUUID().replaceAll('-', '');
  const functionName = `fail_reservation_${suffix}`;
  const triggerName = `fail_reservation_${suffix}`;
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

    await assert.rejects(
      getReservationsService().reserveEvent(studentIds[0], eventId, 'student'),
      (error) => error.code === 'P0001',
    );
    assert.equal(await countConfirmedReservations(eventId), 0);
  } finally {
    if (triggerCreated) {
      await pool.query(`DROP TRIGGER "${triggerName}" ON reservations`);
    }
    if (functionCreated) {
      await pool.query(`DROP FUNCTION public."${functionName}"()`);
    }
  }
});
