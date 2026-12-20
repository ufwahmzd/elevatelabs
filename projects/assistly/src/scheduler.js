const { toLocal } = require('./receptionist');
const { PLANS } = require('./plans');

// Queues an SMS reminder for every booked appointment that starts tomorrow
// and hasn't had one yet. Messages go to sms_outbox; plug an SMS provider
// into sendQueued() to actually deliver them.
function queueReminders(db, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
  const due = db.prepare(`
    SELECT a.*, b.name AS business_name, b.plan, b.tasks, s.name AS service_name
    FROM appointments a
    JOIN businesses b ON b.id = a.business_id
    LEFT JOIN services s ON s.id = a.service_id
    WHERE a.status = 'booked' AND a.reminder_sent_at IS NULL
      AND a.starts_at >= ? AND a.starts_at < ? AND a.customer_phone != ''
      AND b.status != 'cancelled'`).all(toLocal(start), toLocal(end));

  let queued = 0;
  for (const a of due) {
    if (!PLANS[a.plan].features.includes('reminders') || !JSON.parse(a.tasks).includes('reminders')) continue;
    const time = a.starts_at.slice(11);
    const body = `Reminder: your ${a.service_name || 'appointment'} at ${a.business_name} is tomorrow at ${time}. ` +
      `Reply or call us to change it.`;
    db.transaction(() => {
      db.prepare('INSERT INTO sms_outbox (business_id, appointment_id, to_phone, body) VALUES (?, ?, ?, ?)')
        .run(a.business_id, a.id, a.customer_phone, body);
      db.prepare(`UPDATE appointments SET reminder_sent_at = datetime('now') WHERE id = ?`).run(a.id);
    });
    queued++;
  }
  return queued;
}

function startScheduler(db, intervalMs = 60_000) {
  const run = () => {
    try { queueReminders(db); } catch (err) { console.error('Reminder job failed:', err); }
  };
  run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { queueReminders, startScheduler };
