const { neon } = require("@neondatabase/serverless");

let sql;

function resolveDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.NEON_DATABASE_URL ||
    process.env.POSTGRES_URL ||
    ""
  );
}

function getSql() {
  const url = resolveDatabaseUrl();
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  if (!sql) {
    sql = neon(url);
  }
  return sql;
}

async function migrate() {
  const db = getSql();
  await db`CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    coins INTEGER NOT NULL DEFAULT 20 CHECK (coins >= 0),
    is_admin BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await db`CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
  )`;
  await db`CREATE TABLE IF NOT EXISTS purchases (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    buyer_username TEXT NOT NULL,
    pickup_name TEXT NOT NULL,
    card_id TEXT NOT NULL,
    card_name TEXT NOT NULL,
    price INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fulfilled_at TIMESTAMPTZ,
    energy TEXT
  )`;
  await db`ALTER TABLE purchases ADD COLUMN IF NOT EXISTS energy TEXT`;
  await db`CREATE INDEX IF NOT EXISTS purchases_fulfill_created_idx
    ON purchases (fulfilled_at, created_at DESC)`;
  await db`DELETE FROM purchases WHERE fulfilled_at IS NOT NULL`;
}

module.exports = { getSql, migrate, resolveDatabaseUrl };