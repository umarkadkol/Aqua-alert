const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { DatabaseSync } = require('node:sqlite');

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME || 'aquaalert_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  allowPublicKeyRetrieval: true,
};

let mysqlPool = null;
let sqliteDb = null;
let activeEngine = null;
let lastMysqlError = null;

const SQLITE_PATH = path.join(__dirname, '..', 'database', 'aquaalert.sqlite');

function formatDbError(error) {
  const details =
    error.message ||
    (Array.isArray(error.errors) ? error.errors.map((e) => e.message || e.code).join('; ') : '') ||
    String(error);
  return {
    code: error.code || 'UNKNOWN',
    errno: error.errno,
    message: details,
  };
}

function escapeIdentifier(identifier) {
  return `\`${String(identifier).replace(/`/g, '``')}\``;
}

async function ensureMysqlSchema() {
  const bootstrapConn = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
  });

  try {
    const dbIdent = escapeIdentifier(dbConfig.database);
    await bootstrapConn.query(
      `CREATE DATABASE IF NOT EXISTS ${dbIdent} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await bootstrapConn.query(`USE ${dbIdent}`);

    await bootstrapConn.query(`
      CREATE TABLE IF NOT EXISTS users (
        user_id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(100) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await bootstrapConn.query(`
      CREATE TABLE IF NOT EXISTS complaints (
        complaint_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        issue_type VARCHAR(50) NOT NULL,
        severity VARCHAR(20) NOT NULL DEFAULT 'Medium',
        description TEXT NOT NULL,
        location VARCHAR(255) NOT NULL,
        latitude DECIMAL(10, 7) NULL DEFAULT NULL,
        longitude DECIMAL(10, 7) NULL DEFAULT NULL,
        photo VARCHAR(255) NULL DEFAULT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'Pending',
        resolution_note TEXT NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_complaints_user
          FOREIGN KEY (user_id) REFERENCES users(user_id)
          ON DELETE CASCADE
          ON UPDATE CASCADE,
        INDEX idx_complaints_user_created (user_id, created_at),
        INDEX idx_complaints_status (status),
        INDEX idx_complaints_issue_type (issue_type)
      )
    `);

    // Safely add newer columns if an older complaints table already existed
    const [cols] = await bootstrapConn.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'complaints'`,
      [dbConfig.database]
    );
    const existingCols = new Set(cols.map((c) => c.COLUMN_NAME));

    const migrations = [
      ['severity', "ALTER TABLE complaints ADD COLUMN severity VARCHAR(20) NOT NULL DEFAULT 'Medium' AFTER issue_type"],
      ['latitude', 'ALTER TABLE complaints ADD COLUMN latitude DECIMAL(10, 7) NULL DEFAULT NULL AFTER location'],
      ['longitude', 'ALTER TABLE complaints ADD COLUMN longitude DECIMAL(10, 7) NULL DEFAULT NULL AFTER latitude'],
      ['resolution_note', 'ALTER TABLE complaints ADD COLUMN resolution_note TEXT NULL DEFAULT NULL AFTER status'],
      ['updated_at', 'ALTER TABLE complaints ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at'],
    ];

    for (const [colName, alterSql] of migrations) {
      if (!existingCols.has(colName)) {
        await bootstrapConn.query(alterSql);
      }
    }
  } finally {
    await bootstrapConn.end();
  }
}

function initSqliteFallback() {
  const dbDir = path.dirname(SQLITE_PATH);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  sqliteDb = new DatabaseSync(SQLITE_PATH);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  sqliteDb.exec('PRAGMA journal_mode = WAL;');

  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS complaints (
      complaint_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      issue_type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'Medium',
      description TEXT NOT NULL,
      location TEXT NOT NULL,
      latitude REAL NULL DEFAULT NULL,
      longitude REAL NULL DEFAULT NULL,
      photo TEXT NULL DEFAULT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      resolution_note TEXT NULL DEFAULT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_complaints_user_created ON complaints (user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints (status);
    CREATE INDEX IF NOT EXISTS idx_complaints_issue_type ON complaints (issue_type);
  `);

  const existingCols = new Set(
    sqliteDb.prepare('PRAGMA table_info(complaints)').all().map((c) => c.name)
  );
  const migrations = [
    ['severity', "ALTER TABLE complaints ADD COLUMN severity TEXT NOT NULL DEFAULT 'Medium'"],
    ['latitude', 'ALTER TABLE complaints ADD COLUMN latitude REAL NULL DEFAULT NULL'],
    ['longitude', 'ALTER TABLE complaints ADD COLUMN longitude REAL NULL DEFAULT NULL'],
    ['resolution_note', 'ALTER TABLE complaints ADD COLUMN resolution_note TEXT NULL DEFAULT NULL'],
    ['updated_at', 'ALTER TABLE complaints ADD COLUMN updated_at TEXT DEFAULT CURRENT_TIMESTAMP'],
  ];
  for (const [colName, alterSql] of migrations) {
    if (!existingCols.has(colName)) {
      sqliteDb.exec(alterSql);
    }
  }

  activeEngine = 'sqlite';
}

function normalizeSqliteParams(params = []) {
  return params.map((val) => {
    if (val === undefined) return null;
    if (val instanceof Date) return val.toISOString();
    if (typeof val === 'boolean') return val ? 1 : 0;
    return val;
  });
}

async function executeSqliteQuery(sql, params = []) {
  if (!sqliteDb) {
    initSqliteFallback();
  }
  const trimmed = sql.trim();
  const isRead = /^(SELECT|WITH|PRAGMA)\b/i.test(trimmed);
  const boundParams = normalizeSqliteParams(params);

  try {
    const stmt = sqliteDb.prepare(trimmed);
    if (isRead) {
      const rows = stmt.all(...boundParams).map((row) => ({ ...row }));
      return [rows];
    }
    const info = stmt.run(...boundParams);
    return [
      {
        insertId: Number(info.lastInsertRowid || 0),
        affectedRows: Number(info.changes || 0),
      },
    ];
  } catch (err) {
    if (
      err &&
      typeof err.message === 'string' &&
      err.message.toUpperCase().includes('UNIQUE CONSTRAINT FAILED')
    ) {
      const dupErr = new Error(err.message);
      dupErr.code = 'ER_DUP_ENTRY';
      throw dupErr;
    }
    throw err;
  }
}

/**
 * Unified query interface that uses MySQL when connected, or persistent SQLite fallback.
 */
const pool = {
  async query(sql, params = []) {
    if (activeEngine === 'mysql' && mysqlPool) {
      return mysqlPool.query(sql, params);
    }
    if (activeEngine === 'sqlite') {
      return executeSqliteQuery(sql, params);
    }
    // Attempt lazy initialization if pool.query is called before testConnection()
    await testConnection();
    if (activeEngine === 'mysql' && mysqlPool) {
      return mysqlPool.query(sql, params);
    }
    return executeSqliteQuery(sql, params);
  },
};

/**
 * Initializes and verifies database connectivity (MySQL first, then persistent SQLite fallback).
 * @returns {Promise<boolean>} true when MySQL connected, false when running on SQLite fallback
 */
async function testConnection() {
  try {
    await ensureMysqlSchema();
    mysqlPool = mysql.createPool(dbConfig);
    const conn = await mysqlPool.getConnection();
    await conn.query('SELECT 1');
    conn.release();

    activeEngine = 'mysql';
    lastMysqlError = null;
    console.log(
      `[MySQL] Connection succeeded & schema verified: ${dbConfig.user}@${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`
    );
    return true;
  } catch (error) {
    const formatted = formatDbError(error);
    lastMysqlError = formatted;
    console.error('[MySQL] Connection failed:', formatted);
    if (formatted.code === 'ER_ACCESS_DENIED_ERROR') {
      console.error(
        '[Hint] To use MySQL instead of the built-in local database, set DB_USER and DB_PASSWORD in .env.'
      );
    }

    initSqliteFallback();
    console.log(
      `[Database] Active local SQLite storage ready at ${SQLITE_PATH} (all features enabled).`
    );
    return false;
  }
}

function getDbStatus() {
  return {
    engine: activeEngine || 'uninitialized',
    database: activeEngine === 'mysql' ? dbConfig.database : 'aquaalert.sqlite',
    mysqlConnected: activeEngine === 'mysql',
    mysqlError: lastMysqlError,
  };
}

module.exports = { pool, testConnection, getDbStatus };
