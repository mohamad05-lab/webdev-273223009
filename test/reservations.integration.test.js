const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Pool } = require('pg');

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test('AC-14 a student cannot have duplicate confirmed reservations for an event', {
  skip: !testDatabaseUrl,
}, async () => {
  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1));
  assert.match(
    databaseName,
    /(^|[_-])test([_-]|$)/i,
    'TEST_DATABASE_URL must point to an isolated database whose name contains a test segment',
  );

  const pool = new Pool({ connectionString: testDatabaseUrl });
  let client;
  let schema;
  let schemaCreated = false;
  try {
    client = await pool.connect();
    schema = `ac14_${randomUUID().replaceAll('-', '')}`;
    await client.query(`CREATE SCHEMA "${schema}"`);
    schemaCreated = true;
    await client.query(`SET search_path TO "${schema}"`);
    await client.query(`
      CREATE TABLE users (
        id uuid PRIMARY KEY
      );
      CREATE TABLE events (
        id uuid PRIMARY KEY,
        starts_at timestamptz NOT NULL,
        capacity integer NOT NULL CHECK (capacity > 0)
      );
      CREATE TABLE reservations (
        id uuid PRIMARY KEY,
        event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status text NOT NULL DEFAULT 'confirmed'
          CHECK (status IN ('confirmed', 'cancelled')),
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const migration = readFileSync(
      path.join(__dirname, '../db/migrations/002_reservation_constraints.sql'),
      'utf8',
    );
    await client.query(migration);

    const eventId = randomUUID();
    const otherEventId = randomUUID();
    const userId = randomUUID();
    const otherUserId = randomUUID();
    const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const otherStartsAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    await client.query(
      'INSERT INTO events (id, starts_at, capacity) VALUES ($1, $2, 10), ($3, $4, 10)',
      [eventId, startsAt, otherEventId, otherStartsAt],
    );
    await client.query('INSERT INTO users (id) VALUES ($1), ($2)', [userId, otherUserId]);
    await client.query(
      'INSERT INTO reservations (id, event_id, user_id) VALUES ($1, $2, $3)',
      [randomUUID(), eventId, userId],
    );

    await assert.rejects(
      client.query(
        'INSERT INTO reservations (id, event_id, user_id) VALUES ($1, $2, $3)',
        [randomUUID(), eventId, userId],
      ),
      (error) => error.code === '23505',
    );

    await client.query(
      `INSERT INTO reservations (id, event_id, user_id, status)
       VALUES ($1, $2, $3, 'cancelled'), ($4, $5, $3, 'confirmed'), ($6, $2, $7, 'confirmed')`,
      [randomUUID(), eventId, userId, randomUUID(), otherEventId, randomUUID(), otherUserId],
    );
    const activeReservations = await client.query(
      `SELECT count(*)::integer AS count
       FROM reservations
       WHERE event_id = $1 AND user_id = $2 AND status = 'confirmed'`,
      [eventId, userId],
    );
    assert.equal(activeReservations.rows[0].count, 1);
  } finally {
    try {
      if (client && schemaCreated) await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      if (client) client.release();
      await pool.end();
    }
  }
});
