const { readdir, readFile } = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');

async function applyMigrations() {
  const testDatabaseUrl = process.env.TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('TEST_DATABASE_URL must point to an isolated test database.');
  }

  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1));
  if (!/(^|[_-])test([_-]|$)/i.test(databaseName)) {
    throw new Error('TEST_DATABASE_URL database name must contain a test segment.');
  }

  const migrationsDirectory = path.join(__dirname, '../db/migrations');
  const migrationFiles = (await readdir(migrationsDirectory))
    .filter((file) => /^\d{3}_.+\.sql$/.test(file))
    .sort();
  if (migrationFiles.length === 0) {
    throw new Error('No database migrations were found.');
  }

  const pool = new Pool({ connectionString: testDatabaseUrl });
  try {
    for (const migrationFile of migrationFiles) {
      const migration = await readFile(path.join(migrationsDirectory, migrationFile), 'utf8');
      await pool.query(migration);
    }
  } finally {
    await pool.end();
  }
}

applyMigrations().catch((error) => {
  console.error('Test database migration failed:', error);
  process.exitCode = 1;
});
