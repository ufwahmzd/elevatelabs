const express = require('express');
const { PLANS } = require('../plans');
const { toLocal, findFreeSlots } = require('../receptionist');
const v = require('../validate');

const LANGUAGES = ['arabic', 'english', 'french'];
const TASKS = ['calls', 'booking', 'messages', 'reminders'];
const APPT_STATUS = ['booked', 'cancelled', 'completed', 'no_show'];

// Everything a business owner sees in their dashboard.
module.exports = function accountRoutes({ db, auth }) {
  const router = express.Router();
  router.use(auth.requireUser);

  // Find the logged-in owner's business (admins can pass ?business=ID to look at any).
  router.use((req, _res, next) => {
    const biz = req.user.role === 'admin' && req.query.business
      ? db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.query.business))
      : db.prepare('SELECT * FROM businesses WHERE owner_id = ? ORDER BY id LIMIT 1').get(req.user.id);
    if (!biz) throw new v.HttpError(404, 'No business is linked to this account.');
    req.business = { ...biz, languages: JSON.parse(biz.languages), tasks: JSON.parse(biz.tasks) };
    next();
  });

  router.get('/', (req, res) => {
    const b = req.business;
    const services = db.prepare('SELECT * FROM services WHERE business_id = ? ORDER BY id').all(b.id);
    res.json({ user: req.user, business: b, plan: PLANS[b.plan], services });
  });

  router.get('/stats', (req, res) => {
    const id = req.business.id;
    const one = (sql, ...p) => db.prepare(sql).get(id, ...p).n;
    const callsThisMonth = one(`SELECT COUNT(*) n FROM conversations WHERE business_id = ? AND json_array_length(transcript) > 1 AND created_at >= date('now','start of month')`);
    const outcomes = db.prepare(`SELECT outcome, COUNT(*) n FROM conversations WHERE business_id = ? AND json_array_length(transcript) > 1
      AND created_at >= date('now','start of month') GROUP BY outcome`).all(id);
    const now = toLocal(new Date());
    const past = db.prepare(`SELECT status, COUNT(*) n FROM appointments WHERE business_id = ? AND starts_at < ?
      AND status IN ('completed','no_show') GROUP BY status`).all(id, now);
    const completed = past.find((r) => r.status === 'completed')?.n || 0;
    const noShows = past.find((r) => r.status === 'no_show')?.n || 0;
    res.json({
      callsThisMonth,
      callLimit: PLANS[req.business.plan].callLimit,
      outcomes: Object.fromEntries(outcomes.map((o) => [o.outcome, o.n])),
      upcoming: one(`SELECT COUNT(*) n FROM appointments WHERE business_id = ? AND status = 'booked' AND starts_at >= ?`, now),
      unreadMessages: one('SELECT COUNT(*) n FROM messages WHERE business_id = ? AND is_read = 0'),
      remindersQueued: one('SELECT COUNT(*) n FROM sms_outbox WHERE business_id = ?'),
      noShowRate: completed + noShows ? noShows / (completed + noShows) : null,
      // Rough value of bookings Assistly made this month (sum of service prices).
      bookedValue: db.prepare(`SELECT COALESCE(SUM(s.price), 0) n FROM appointments a JOIN services s ON s.id = a.service_id
        WHERE a.business_id = ? AND a.source != 'manual' AND a.status != 'cancelled'
        AND a.created_at >= date('now','start of month')`).get(id).n,
    });
  });

  // ----- Settings -----
  router.put('/business', (req, res) => {
    const b = req.body;
    const cur = req.business;
    const next = {
      name: v.str(b.name ?? cur.name, 'Business name', { required: true, max: 120 }),
      address: v.str(b.address ?? cur.address, 'Address', { max: 200 }),
      phone1: v.phone(b.phone1 ?? cur.phone1, 'Main phone'),
      phone2: v.phone(b.phone2 ?? cur.phone2, 'Second phone', false) || null,
      open_time: v.time(b.open_time, 'Opening time', cur.open_time),
      close_time: v.time(b.close_time, 'Closing time', cur.close_time),
      greeting: v.str(b.greeting ?? cur.greeting, 'Greeting', { max: 500 }),
      faq_text: v.str(b.faq_text ?? cur.faq_text, 'FAQ', { max: 20000 }),
      brand_color: v.color(b.brand_color, cur.brand_color),
      languages: b.languages ? v.listOf(b.languages, 'language', LANGUAGES) : cur.languages,
      tasks: b.tasks ? v.listOf(b.tasks, 'task', TASKS) : cur.tasks,
    };
    if (!next.languages.length) throw new v.HttpError(400, 'Pick at least one language.');
    const allowed = PLANS[cur.plan].languages;
    const extra = next.languages.filter((l) => !allowed.includes(l));
    if (extra.length) throw new v.HttpError(400, `Your ${PLANS[cur.plan].name} plan doesn't include: ${extra.join(', ')}. Upgrade to add it.`);

    db.prepare(`UPDATE businesses SET name=?, address=?, phone1=?, phone2=?, open_time=?, close_time=?, greeting=?,
      faq_text=?, brand_color=?, languages=?, tasks=? WHERE id=?`)
      .run(next.name, next.address, next.phone1, next.phone2, next.open_time, next.close_time, next.greeting,
        next.faq_text, next.brand_color, JSON.stringify(next.languages), JSON.stringify(next.tasks), cur.id);
    res.json({ ok: true });
  });

  router.put('/plan', (req, res) => {
    const plan = v.oneOf(req.body.plan, 'Plan', Object.keys(PLANS));
    // Drop languages the new plan doesn't cover.
    const langs = req.business.languages.filter((l) => PLANS[plan].languages.includes(l));
    db.prepare(`UPDATE businesses SET plan = ?, languages = ?, status = CASE WHEN status = 'cancelled' THEN 'active' ELSE status END WHERE id = ?`)
      .run(plan, JSON.stringify(langs.length ? langs : ['arabic']), req.business.id);
    res.json({ ok: true });
  });

  router.post('/cancel', (req, res) => {
    db.prepare(`UPDATE businesses SET status = 'cancelled' WHERE id = ?`).run(req.business.id);
    res.json({ ok: true });
  });

  // ----- Services (the price list the receptionist quotes) -----
  const readService = (b) => ({
    name: v.str(b.name, 'Service name', { required: true, max: 80 }),
    name_ar: v.str(b.name_ar, 'Arabic name', { max: 80 }),
    price: v.number(b.price ?? 0, 'Price', { max: 1e6 }),
    duration_min: v.number(b.duration_min ?? 30, 'Duration', { min: 10, max: 480 }),
  });

  router.post('/services', (req, res) => {
    const s = readService(req.body);
    const r = db.prepare('INSERT INTO services (business_id, name, name_ar, price, duration_min) VALUES (?, ?, ?, ?, ?)')
      .run(req.business.id, s.name, s.name_ar, s.price, s.duration_min);
    res.status(201).json({ id: Number(r.lastInsertRowid), ...s });
  });

  router.put('/services/:id', (req, res) => {
    const s = readService(req.body);
    const r = db.prepare('UPDATE services SET name=?, name_ar=?, price=?, duration_min=? WHERE id=? AND business_id=?')
      .run(s.name, s.name_ar, s.price, s.duration_min, Number(req.params.id), req.business.id);
    if (!r.changes) throw new v.HttpError(404, 'Service not found.');
    res.json({ ok: true });
  });

  router.delete('/services/:id', (req, res) => {
    db.prepare('DELETE FROM services WHERE id = ? AND business_id = ?').run(Number(req.params.id), req.business.id);
    res.json({ ok: true });
  });

  // ----- Appointments -----
  router.get('/appointments', (req, res) => {
    const from = req.query.from === 'all' ? '0000' : toLocal(new Date(new Date().setHours(0, 0, 0, 0)));
    res.json(db.prepare(`SELECT a.*, s.name AS service_name FROM appointments a LEFT JOIN services s ON s.id = a.service_id
      WHERE a.business_id = ? AND a.starts_at >= ? ORDER BY a.starts_at LIMIT 500`).all(req.business.id, from));
  });

  router.get('/slots', (req, res) => {
    const svc = db.prepare('SELECT duration_min FROM services WHERE id = ? AND business_id = ?').get(Number(req.query.service), req.business.id);
    res.json(findFreeSlots(db, req.business, svc ? svc.duration_min : 30, { days: 7, limit: 40 }));
  });

  router.post('/appointments', (req, res) => {
    const b = req.body;
    const svc = b.service_id ? db.prepare('SELECT * FROM services WHERE id = ? AND business_id = ?').get(Number(b.service_id), req.business.id) : null;
    const startsAt = v.str(b.starts_at, 'Start time', { required: true }).replace('T', ' ').slice(0, 16);
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(startsAt)) throw new v.HttpError(400, 'Start time must look like 2026-12-24 16:00.');
    const r = db.prepare(`INSERT INTO appointments (business_id, service_id, customer_name, customer_phone, starts_at, duration_min, source)
      VALUES (?, ?, ?, ?, ?, ?, 'manual')`)
      .run(req.business.id, svc?.id ?? null, v.str(b.customer_name, 'Customer name', { required: true, max: 80 }),
        v.phone(b.customer_phone, 'Customer phone', false), startsAt, svc ? svc.duration_min : 30);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.patch('/appointments/:id', (req, res) => {
    const status = v.oneOf(req.body.status, 'Status', APPT_STATUS);
    const r = db.prepare('UPDATE appointments SET status = ? WHERE id = ? AND business_id = ?').run(status, Number(req.params.id), req.business.id);
    if (!r.changes) throw new v.HttpError(404, 'Appointment not found.');
    res.json({ ok: true });
  });

  // ----- Calls & chats -----
  router.get('/conversations', (req, res) => {
    res.json(db.prepare(`SELECT id, channel, caller, language, outcome, summary, created_at,
        json_array_length(transcript) AS turns
      FROM conversations WHERE business_id = ? AND json_array_length(transcript) > 1 ORDER BY id DESC LIMIT 200`).all(req.business.id));
  });

  router.get('/conversations/:id', (req, res) => {
    const c = db.prepare('SELECT id, channel, caller, language, outcome, summary, transcript, created_at FROM conversations WHERE id = ? AND business_id = ?')
      .get(Number(req.params.id), req.business.id);
    if (!c) throw new v.HttpError(404, 'Conversation not found.');
    res.json({ ...c, transcript: JSON.parse(c.transcript) });
  });

  // ----- Messages -----
  router.get('/messages', (req, res) => {
    res.json(db.prepare('SELECT * FROM messages WHERE business_id = ? ORDER BY is_read, id DESC LIMIT 200').all(req.business.id));
  });

  router.patch('/messages/:id', (req, res) => {
    db.prepare('UPDATE messages SET is_read = ? WHERE id = ? AND business_id = ?')
      .run(req.body.is_read ? 1 : 0, Number(req.params.id), req.business.id);
    res.json({ ok: true });
  });

  router.get('/sms', (req, res) => {
    res.json(db.prepare('SELECT * FROM sms_outbox WHERE business_id = ? ORDER BY id DESC LIMIT 100').all(req.business.id));
  });

  return router;
};
