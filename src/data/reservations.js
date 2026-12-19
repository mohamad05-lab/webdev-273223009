const { pool } = require('./db');

async function listForUser(userId) {
  const result = await pool.query(
    `SELECT reservations.id,
            reservations.event_id,
            reservations.user_id,
            reservations.status,
            reservations.created_at,
            events.title,
            events.starts_at
     FROM reservations
     JOIN events ON events.id = reservations.event_id
     WHERE reservations.user_id = $1
     ORDER BY events.starts_at ASC`,
    [userId],
  );
  return result.rows;
}

async function withTransaction(work) {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const transaction = {
      async lockEvent(eventId) {
        const result = await client.query(
          'SELECT id, capacity FROM events WHERE id = $1 FOR UPDATE',
          [eventId],
        );
        return result.rows[0] ?? null;
      },

      async findConfirmedReservation(eventId, userId) {
        const result = await client.query(
          `SELECT id, event_id, user_id, status, created_at
           FROM reservations
           WHERE event_id = $1 AND user_id = $2 AND status = 'confirmed'
           LIMIT 1`,
          [eventId, userId],
        );
        return result.rows[0] ?? null;
      },

      async countConfirmedReservations(eventId) {
        const result = await client.query(
          `SELECT count(*) AS count
           FROM reservations
           WHERE event_id = $1 AND status = 'confirmed'`,
          [eventId],
        );
        return Number(result.rows[0].count);
      },

      async insertConfirmedReservation(eventId, userId) {
        const result = await client.query(
          `INSERT INTO reservations (event_id, user_id, status)
           VALUES ($1, $2, 'confirmed')
           RETURNING id, event_id, user_id, status, created_at`,
          [eventId, userId],
        );
        return result.rows[0];
      },

      async findReservationForUpdate(reservationId) {
        const result = await client.query(
          `SELECT id, event_id, user_id, status
           FROM reservations
           WHERE id = $1
           FOR UPDATE`,
          [reservationId],
        );
        return result.rows[0] ?? null;
      },

      async deleteConfirmedReservation(reservationId) {
        const result = await client.query(
          `DELETE FROM reservations
           WHERE id = $1 AND status = 'confirmed'
           RETURNING id`,
          [reservationId],
        );
        return result.rows[0] ?? null;
      },
    };

    const result = await work(transaction);
    await client.query('COMMIT');
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          'Reservation transaction failed and could not be rolled back',
        );
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { listForUser, withTransaction };
