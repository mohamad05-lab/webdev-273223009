const { pool } = require('./db');

async function listUpcomingEvents() {
  const result = await pool.query(
    `SELECT events.id,
            events.title,
            events.starts_at,
            GREATEST(
              events.capacity::bigint - COUNT(reservations.id)
                FILTER (WHERE reservations.status = 'confirmed'),
              0
            )::integer AS available_places
     FROM events
     LEFT JOIN reservations ON reservations.event_id = events.id
     WHERE events.starts_at > now()
     GROUP BY events.id
     ORDER BY events.starts_at ASC`,
  );

  return result.rows;
}

module.exports = { listUpcomingEvents };