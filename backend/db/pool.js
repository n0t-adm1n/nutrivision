const { Pool } = require("pg");

let pool = null;

function isDbConfigured() {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());
}

function getPool() {
  if (!isDbConfigured()) {
    const err = new Error("Database is not configured (DATABASE_URL is missing).");
    err.status = 503;
    err.code = "DB_NOT_CONFIGURED";
    throw err;
  }

  if (!pool) {
    const useSsl = String(process.env.PG_SSL || "").toLowerCase() === "true";

    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.PG_POOL_MAX) || 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
    });

    pool.on("error", (err) => {
      console.error("[NutriVision DB] Unexpected idle client error:", err.message);
    });
  }

  return pool;
}

async function query(text, params = []) {
  return getPool().query(text, params);
}

async function checkDbHealth() {
  if (!isDbConfigured()) {
    return { configured: false, connected: false };
  }

  try {
    await query("SELECT 1");
    return { configured: true, connected: true };
  } catch (err) {
    return { configured: true, connected: false, error: err.message };
  }
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  isDbConfigured,
  getPool,
  query,
  checkDbHealth,
  closePool,
};