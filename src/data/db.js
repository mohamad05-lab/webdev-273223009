const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://club_events@127.0.0.1:5432/club_events',
});

module.exports = { pool };