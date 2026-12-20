const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'admin')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS businesses (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  type         TEXT NOT NULL DEFAULT 'other',
  city         TEXT NOT NULL DEFAULT 'cairo',
  address      TEXT NOT NULL DEFAULT '',
  plan         TEXT NOT NULL DEFAULT 'business' CHECK (plan IN ('starter', 'business', 'enterprise')),
  status       TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'cancelled')),
  phone1       TEXT NOT NULL,
  phone2       TEXT,
  languages    TEXT NOT NULL DEFAULT '["arabic"]',  -- JSON array
  tasks        TEXT NOT NULL DEFAULT '["calls"]',   -- JSON array
  brand_color  TEXT NOT NULL DEFAULT '#2F6B4F',
  greeting     TEXT NOT NULL DEFAULT '',
  open_time    TEXT NOT NULL DEFAULT '10:00',
  close_time   TEXT NOT NULL DEFAULT '22:00',
  faq_text     TEXT NOT NULL DEFAULT '',
  faq_file     TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS services (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id  INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  name_ar      TEXT NOT NULL DEFAULT '',
  price        REAL NOT NULL DEFAULT 0,
  duration_min INTEGER NOT NULL DEFAULT 30
);

CREATE TABLE IF NOT EXISTS demo_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  demo_date   TEXT,
  demo_time   TEXT,
  status      TEXT NOT NULL DEFAULT 'new'
              CHECK (status IN ('new', 'contacted', 'scheduled', 'converted', 'lost')),
  notes       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS appointments (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  service_id      INTEGER REFERENCES services(id) ON DELETE SET NULL,
  customer_name   TEXT NOT NULL,
  customer_phone  TEXT NOT NULL DEFAULT '',
  starts_at       TEXT NOT NULL,   -- local time, 'YYYY-MM-DD HH:MM'
  duration_min    INTEGER NOT NULL DEFAULT 30,
  status          TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled', 'completed', 'no_show')),
  source          TEXT NOT NULL DEFAULT 'assistly',
  reminder_sent_at TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS conversations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  token       TEXT NOT NULL,  -- secret the caller's client must send with each message
  channel     TEXT NOT NULL DEFAULT 'web' CHECK (channel IN ('call', 'whatsapp', 'web')),
  language    TEXT NOT NULL DEFAULT 'english',
  caller      TEXT NOT NULL DEFAULT '',
  outcome     TEXT NOT NULL DEFAULT 'info'
              CHECK (outcome IN ('info', 'booked', 'cancelled', 'message', 'transfer')),
  summary     TEXT NOT NULL DEFAULT '',
  state       TEXT NOT NULL DEFAULT '{}',  -- JSON: where the bot is in the dialogue
  transcript  TEXT NOT NULL DEFAULT '[]',  -- JSON: [{from, text, at}]
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  conversation_id INTEGER REFERENCES conversations(id) ON DELETE SET NULL,
  caller_name    TEXT NOT NULL DEFAULT '',
  caller_phone   TEXT NOT NULL DEFAULT '',
  body           TEXT NOT NULL,
  urgent         INTEGER NOT NULL DEFAULT 0,
  is_read        INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sms_outbox (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
  to_phone       TEXT NOT NULL,
  body           TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_appt_business_time ON appointments(business_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_conv_business ON conversations(business_id, created_at);
CREATE INDEX IF NOT EXISTS idx_msg_business ON messages(business_id, created_at);
`;

function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);

  // Run fn inside a transaction; roll back if it throws.
  db.transaction = (fn) => {
    db.exec('BEGIN');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
  return db;
}

module.exports = { openDatabase };
