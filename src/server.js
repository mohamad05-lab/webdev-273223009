const app = require('./app');
const { pool } = require('./data/db');

async function startServer() {
  await pool.query('SELECT 1');

  const port = Number(process.env.PORT) || 3000;
  return app.listen(port, '0.0.0.0', () => {
    console.log(`Club Events listening on port ${port}`);
  });
}

if (require.main === module) {
  startServer().catch(() => {
    console.error('Unable to connect to the application database.');
    process.exitCode = 1;
  });
}

module.exports = { startServer };