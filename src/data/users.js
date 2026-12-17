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

module.exports = { findAuthenticatedUser };