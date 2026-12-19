const { pool } = require('./db');

async function findAuthenticatedUser(email, password) {
  const result = await pool.query(
    `SELECT id, email, role
     FROM users
     WHERE lower(email) = lower($1)
       AND password_hash = crypt($2, password_hash)
     LIMIT 1`,
    [email, password],
  );

  return result.rows[0] ?? null;
}

async function findUserByGoogleSubject(subject) {
  const result = await pool.query(
    `SELECT id, email, role
     FROM users
     WHERE google_subject = $1
     LIMIT 1`,
    [subject],
  );

  return result.rows[0] ?? null;
}

async function findUserByEmail(email) {
  const result = await pool.query(
    `SELECT id, email, role
     FROM users
     WHERE lower(email) = lower($1)
     LIMIT 2`,
    [email],
  );

  return result.rows.length === 1 ? result.rows[0] : null;
}

async function createGoogleLinkChallenge(userId, email, subject, tokenHash, expiresAt) {
  await pool.query('DELETE FROM google_link_challenges WHERE expires_at <= now()');
  await pool.query(
    `INSERT INTO google_link_challenges
       (token_hash, user_id, email, google_subject, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [tokenHash, userId, email, subject, expiresAt],
  );
}

async function findGoogleLinkChallenge(tokenHash) {
  const result = await pool.query(
    `SELECT user_id AS id, email, google_subject
     FROM google_link_challenges
     WHERE token_hash = $1 AND expires_at > now()
     LIMIT 1`,
    [tokenHash],
  );

  return result.rows[0] ?? null;
}

async function confirmGoogleLink(userId, email, subject, tokenHash) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const challenge = await client.query(
      `DELETE FROM google_link_challenges
       WHERE token_hash = $1
         AND user_id = $2
         AND lower(email) = lower($3)
         AND google_subject = $4
         AND expires_at > now()
       RETURNING user_id`,
      [tokenHash, userId, email, subject],
    );
    if (challenge.rowCount !== 1) {
      await client.query('COMMIT');
      return false;
    }

    const linked = await client.query(
      `UPDATE users
       SET google_subject = $1
       WHERE id = $2
         AND lower(email) = lower($3)
         AND google_subject IS NULL
       RETURNING id`,
      [subject, userId, email],
    );
    await client.query('COMMIT');
    return linked.rowCount === 1;
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') return false;
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  confirmGoogleLink,
  createGoogleLinkChallenge,
  findAuthenticatedUser,
  findGoogleLinkChallenge,
  findUserByEmail,
  findUserByGoogleSubject,
};