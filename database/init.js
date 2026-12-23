require('dotenv').config();

const { testConnection, getDbStatus } = require('./../config/db');

async function initDatabase() {
  const mysqlOk = await testConnection();
  const status = getDbStatus();
  if (mysqlOk) {
    console.log(`[DB Init] MySQL database "${status.database}" initialized successfully.`);
  } else {
    console.log(
      `[DB Init] MySQL unavailable (${status.mysqlError?.message || 'connection failed'}); initialized local SQLite database "${status.database}" instead.`
    );
  }
}

initDatabase()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[DB Init] Fatal error:', err.message || err);
    process.exit(1);
  });
