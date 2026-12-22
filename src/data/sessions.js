const { pool } = require('./db');

async function createSession(userId, tokenHash, expiresAt) {
  await pool.query('DELETE FROM sessions WHERE expires_at <= now()');
  await pool.query(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt],
  );
}

async function findActiveSession(tokenHash) {
  const result = await pool.query(
    `SELECT users.id, users.email, users.role
     FROM sessions
     JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = $1
       AND sessions.expires_at > now()
     LIMIT 1`,
    [tokenHash],
  );

  return result.rows[0] ?? null;
}

async function deleteSession(tokenHash) {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}

module.exports = { createSession, deleteSession, findActiveSession };