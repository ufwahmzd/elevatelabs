const express = require('express');
const { PLANS, VAT_RATE, splitVat } = require('../plans');
const v = require('../validate');

const LEAD_STATUS = ['new', 'contacted', 'scheduled', 'converted', 'lost'];
const BIZ_STATUS = ['trial', 'active', 'cancelled'];

// Assistly's own back office: sales pipeline and subscription revenue.
module.exports = function adminRoutes({ db, auth }) {
  const router = express.Router();
  router.use(auth.requireAdmin);

  router.get('/overview', (_req, res) => {
    const businesses = db.prepare('SELECT plan, status FROM businesses').all();
    const active = businesses.filter((b) => b.status === 'active');
    const trials = businesses.filter((b) => b.status === 'trial');
    const cancelled = businesses.filter((b) => b.status === 'cancelled');

    const mrr = splitVat(active.reduce((sum, b) => sum + PLANS[b.plan].price, 0));
    const pipeline = splitVat(trials.reduce((sum, b) => sum + PLANS[b.plan].price, 0));

    const planMix = Object.values(PLANS).map((p) => {
      const n = active.filter((b) => b.plan === p.id).length;
      return { plan: p.name, customers: n, mrr: n * p.price };
    });

    const leads = Object.fromEntries(LEAD_STATUS.map((s) => [s, 0]));
    for (const r of db.prepare('SELECT status, COUNT(*) n FROM demo_requests GROUP BY status').all()) leads[r.status] = r.n;
    const closed = leads.converted + leads.lost;

    const usage = db.prepare(`SELECT outcome, COUNT(*) n FROM conversations WHERE json_array_length(transcript) > 1 AND created_at >= date('now','start of month') GROUP BY outcome`).all();

    res.json({
      vatRate: VAT_RATE,
      customers: { active: active.length, trial: trials.length, cancelled: cancelled.length },
      mrr, // monthly recurring revenue: gross (what customers pay), net (our revenue) and VAT (owed to the tax authority)
      arr: Math.round(mrr.net * 12 * 100) / 100,
      arpa: active.length ? Math.round((mrr.net / active.length) * 100) / 100 : 0,
      pipeline,
      planMix,
      leads,
      winRate: closed ? leads.converted / closed : null,
      churnRate: active.length + cancelled.length ? cancelled.length / (active.length + cancelled.length) : null,
      usage: Object.fromEntries(usage.map((u) => [u.outcome, u.n])),
      callsThisMonth: usage.reduce((s, u) => s + u.n, 0),
    });
  });

  router.get('/leads', (_req, res) => {
    res.json(db.prepare(`
      SELECT d.id, d.status, d.notes, d.demo_date, d.demo_time, d.created_at,
             b.id AS business_id, b.name AS business_name, b.type, b.city, b.plan, b.phone1, b.phone2, b.faq_file,
             b.status AS business_status, u.full_name, u.email
      FROM demo_requests d
      JOIN businesses b ON b.id = d.business_id
      JOIN users u ON u.id = b.owner_id
      ORDER BY CASE d.status WHEN 'new' THEN 0 WHEN 'contacted' THEN 1 WHEN 'scheduled' THEN 2 ELSE 3 END, d.id DESC`).all());
  });

  router.patch('/leads/:id', (req, res) => {
    const lead = db.prepare('SELECT * FROM demo_requests WHERE id = ?').get(Number(req.params.id));
    if (!lead) throw new v.HttpError(404, 'Lead not found.');
    const status = req.body.status ? v.oneOf(req.body.status, 'Status', LEAD_STATUS) : lead.status;
    const notes = req.body.notes != null ? v.str(req.body.notes, 'Notes', { max: 2000 }) : lead.notes;
    db.transaction(() => {
      db.prepare('UPDATE demo_requests SET status = ?, notes = ? WHERE id = ?').run(status, notes, lead.id);
      // Winning a lead turns the trial into a paying subscription.
      if (status === 'converted') db.prepare(`UPDATE businesses SET status = 'active' WHERE id = ?`).run(lead.business_id);
    });
    res.json({ ok: true });
  });

  router.get('/businesses', (_req, res) => {
    res.json(db.prepare(`
      SELECT b.id, b.name, b.type, b.city, b.plan, b.status, b.created_at, u.email, u.full_name,
        (SELECT COUNT(*) FROM conversations c WHERE c.business_id = b.id AND json_array_length(c.transcript) > 1 AND c.created_at >= date('now','start of month')) AS calls_this_month,
        (SELECT COUNT(*) FROM appointments a WHERE a.business_id = b.id AND a.status = 'booked') AS open_bookings
      FROM businesses b JOIN users u ON u.id = b.owner_id ORDER BY b.id DESC`).all()
      .map((b) => ({ ...b, call_limit: PLANS[b.plan].callLimit, price: PLANS[b.plan].price })));
  });

  router.patch('/businesses/:id', (req, res) => {
    const status = v.oneOf(req.body.status, 'Status', BIZ_STATUS);
    const r = db.prepare('UPDATE businesses SET status = ? WHERE id = ?').run(status, Number(req.params.id));
    if (!r.changes) throw new v.HttpError(404, 'Business not found.');
    res.json({ ok: true });
  });

  return router;
};
