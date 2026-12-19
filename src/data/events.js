const { pool } = require('./db');

async function listUpcomingEvents(userId) {
  const result = await pool.query(
    `SELECT events.id,
            events.title,
            events.starts_at,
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
     GROUP BY events.id, my_reservation.id
     ORDER BY events.starts_at ASC`,
    [userId],
  );

  return result.rows;
}

module.exports = { listUpcomingEvents };