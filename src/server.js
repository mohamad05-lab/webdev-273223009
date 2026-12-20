const app = require('./app');
const { pool } = require('./data/db');

function validateEnvironment(env = process.env) {
  if (env.NODE_ENV === 'production' && !env.DATABASE_URL?.trim()) {
    throw new Error('Missing required environment variable DATABASE_URL in production.');
  }

  const portValue = env.PORT?.trim();
  const port = portValue ? Number(portValue) : 3000;
  if (
    (portValue && !/^\d+$/.test(portValue))
    || !Number.isInteger(port)
    || port < 1
    || port > 65535
  ) {
    throw new Error('Invalid PORT: expected an integer from 1 to 65535.');
  }

  if (env.PUBLIC_BASE_URL) {
    let publicBaseUrl;
    try {
      publicBaseUrl = new URL(env.PUBLIC_BASE_URL);
    } catch {
      throw new Error('Invalid PUBLIC_BASE_URL: expected an absolute HTTP or HTTPS URL.');
    }
    if (!['http:', 'https:'].includes(publicBaseUrl.protocol)) {
      throw new Error('Invalid PUBLIC_BASE_URL: expected an absolute HTTP or HTTPS URL.');
    }
  }

  return port;
}

async function startServer({
  env = process.env,
  database = pool,
  serverApp = app,
} = {}) {
  const port = validateEnvironment(env);
  try {
    await database.query('SELECT 1');
  } catch {
    throw new Error(
      'Unable to connect to the application database. Check DATABASE_URL and confirm PostgreSQL is reachable.',
    );
  }

  return serverApp.listen(port, '0.0.0.0', () => {
    console.log(`Club Events listening on port ${port}`);
  });
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { startServer, validateEnvironment };
