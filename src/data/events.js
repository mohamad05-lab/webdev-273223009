const { pool } = require('./db');
const withTransaction = require('./transaction');

async function listUpcomingEvents(userId) {
  const result = await pool.query(
    `SELECT events.id,
            events.title,
            events.description,
            events.starts_at,
            events.capacity,
            events.owner_user_id,
            my_reservation.id AS reservation_id,
            GREATEST(
              events.capacity::bigint - COUNT(reservations.id)
                FILTER (WHERE reservations.status = 'confirmed'),
              0
            )::integer AS available_places
     FROM events
     LEFT JOIN reservations ON reservations.event_id = events.id
     LEFT JOIN LATERAL (
       SELECT id
       FROM reservations
       WHERE event_id = events.id
         AND user_id = $1
         AND status = 'confirmed'
       LIMIT 1
     ) AS my_reservation ON true
     WHERE events.starts_at > now()
     GROUP BY events.id, events.capacity, my_reservation.id
     ORDER BY events.starts_at ASC`,
    [userId],
  );

  return result.rows;
}

async function createEvent({ title, startsAt, capacity, description, ownerUserId }) {
  const result = await pool.query(
    `INSERT INTO events (title, description, starts_at, capacity, owner_user_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, title, description, starts_at, capacity`,
    [title, description, startsAt, capacity, ownerUserId],
  );
  return result.rows[0];
}

async function updateEvent(eventId, ownerUserId, { title, startsAt, capacity, description }) {
  return withTransaction(async (client) => {
    const existing = await client.query(
      'SELECT id, owner_user_id FROM events WHERE id = $1 FOR UPDATE',
      [eventId],
    );
    if (existing.rowCount === 0) return { kind: 'not_found' };
    if (!ownerUserId || existing.rows[0].owner_user_id !== ownerUserId) {
      return { kind: 'not_owner' };
    }

    const reservations = await client.query(
      `SELECT count(*)::integer AS count
       FROM reservations
       WHERE event_id = $1 AND status = 'confirmed'`,
      [eventId],
    );
    if (capacity < reservations.rows[0].count) return { kind: 'capacity_conflict' };

    const result = await client.query(
      `UPDATE events
       SET title = $2, description = $3, starts_at = $4, capacity = $5
       WHERE id = $1
       RETURNING id, title, description, starts_at, capacity`,
      [eventId, title, description, startsAt, capacity],
    );
    return { kind: 'updated', event: result.rows[0] };
  });
}

module.exports = { createEvent, listUpcomingEvents, updateEvent };