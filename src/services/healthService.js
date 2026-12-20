const database = require('../data/db');

async function checkDatabase() {
  await database.checkDatabaseConnection();
}

module.exports = { checkDatabase };
