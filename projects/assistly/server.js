const fs = require('node:fs');
const path = require('node:path');

// Load .env if present (no dependency needed).
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
// Appointment times are local to the business. Assistly serves Egypt.
process.env.TZ = process.env.TZ || 'Africa/Cairo';

const { openDatabase } = require('./src/db');
const { createApp } = require('./src/app');
const { seed } = require('./src/seed');
const { startScheduler } = require('./src/scheduler');

const PORT = Number(process.env.PORT) || 3000;
const db = openDatabase(path.resolve(process.env.DATABASE_PATH || './data/assistly.db'));

seed(db, {
  adminEmail: process.env.ADMIN_EMAIL || 'admin@assistly.local',
  adminPassword: process.env.ADMIN_PASSWORD || 'change-me-now',
  demo: process.env.SEED_DEMO !== 'false',
});
startScheduler(db);

const app = createApp({ db, uploadDir: path.resolve(process.env.UPLOAD_DIR || './uploads') });
app.listen(PORT, () => console.log(`Assistly running at http://localhost:${PORT}`));
