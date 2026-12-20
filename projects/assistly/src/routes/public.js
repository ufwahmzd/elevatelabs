const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const multer = require('multer');
const { PLANS } = require('../plans');
const { hashPassword, verifyPassword } = require('../auth');
const { startConversation, handleMessage } = require('../receptionist');
const v = require('../validate');

const BUSINESS_TYPES = ['clinic', 'salon', 'restaurant', 'other'];
const CITIES = ['cairo', 'giza', 'alexandria', 'other'];
const LANGUAGES = ['arabic', 'english', 'french'];
const TASKS = ['calls', 'booking', 'messages', 'reminders'];
const UPLOAD_TYPES = ['.pdf', '.jpg', '.jpeg', '.png', '.txt', '.doc', '.docx'];

// Very small in-memory rate limiter (per IP, per route group).
function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    const entry = hits.get(key) || { count: 0, reset: now + windowMs };
    if (now > entry.reset) { entry.count = 0; entry.reset = now + windowMs; }
    entry.count++;
    hits.set(key, entry);
    if (entry.count > max) return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    next();
  };
}

module.exports = function publicRoutes({ db, auth, uploadDir }) {
  const router = express.Router();

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => { fs.mkdirSync(uploadDir, { recursive: true }); cb(null, uploadDir); },
      filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${path.extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      const ok = UPLOAD_TYPES.includes(path.extname(file.originalname).toLowerCase());
      cb(ok ? null : new v.HttpError(400, `Price list must be one of: ${UPLOAD_TYPES.join(' ')}`), ok);
    },
  });

  router.get('/plans', (_req, res) => res.json(Object.values(PLANS)));

  // The "Book your free demo" form: creates the owner's account, their business and a sales lead.
  router.post('/signup', rateLimit({ windowMs: 15 * 60e3, max: 20 }), upload.single('faq_file'), (req, res) => {
    const b = req.body;
    try {
      const data = {
        fullname: v.str(b.fullname, 'Full name', { required: true, max: 100 }),
        businessName: v.str(b.business_name, 'Business name', { required: true, max: 120 }),
        email: v.email(b.email),
        phone1: v.phone(b.phone1, 'Phone number (1)'),
        phone2: v.phone(b.phone2, 'Phone number (2)', false) || null,
        password: v.str(b.pwd, 'Password', { required: true, min: 8, max: 200 }),
        type: v.oneOf(b.business_type, 'Business type', BUSINESS_TYPES, 'other'),
        city: v.oneOf(b.city, 'City', CITIES, 'cairo'),
        plan: v.oneOf(b.plan, 'Plan', Object.keys(PLANS), 'business'),
        languages: v.listOf(b.languages, 'language', LANGUAGES),
        tasks: v.listOf(b.tasks, 'task', TASKS),
        demoDate: v.date(b.demo_date, 'Demo date'),
        demoTime: v.time(b.demo_time, 'Demo time', null),
        brandColor: v.color(b.brand_color, '#2F6B4F'),
        greeting: v.str(b.greeting, 'Greeting message', { max: 500 }),
      };
      if (!data.languages.length) data.languages = ['arabic'];
      if (!data.tasks.length) data.tasks = ['calls'];
      if (data.demoDate && data.demoDate < new Date().toISOString().slice(0, 10)) {
        throw new v.HttpError(400, 'Demo date cannot be in the past.');
      }
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(data.email)) {
        throw new v.HttpError(409, 'An account with this email already exists. Please log in instead.');
      }

      // A plain-text price list is imported straight into the FAQ the receptionist answers from.
      let faqText = '';
      if (req.file && req.file.filename.endsWith('.txt')) {
        faqText = fs.readFileSync(req.file.path, 'utf8').slice(0, 20000);
      }

      const userId = db.transaction(() => {
        const user = db.prepare('INSERT INTO users (email, password_hash, full_name) VALUES (?, ?, ?)')
          .run(data.email, hashPassword(data.password), data.fullname);
        const biz = db.prepare(`
          INSERT INTO businesses (owner_id, name, type, city, plan, phone1, phone2, languages, tasks, brand_color, greeting, faq_text, faq_file)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(user.lastInsertRowid, data.businessName, data.type, data.city, data.plan, data.phone1, data.phone2,
            JSON.stringify(data.languages), JSON.stringify(data.tasks), data.brandColor, data.greeting, faqText,
            req.file ? req.file.filename : null);
        db.prepare('INSERT INTO demo_requests (business_id, demo_date, demo_time) VALUES (?, ?, ?)')
          .run(biz.lastInsertRowid, data.demoDate, data.demoTime);
        return user.lastInsertRowid;
      });

      auth.startSession(res, userId);
      res.status(201).json({ ok: true, redirect: '/app' });
    } catch (err) {
      if (req.file) fs.rm(req.file.path, () => {});
      throw err;
    }
  });

  router.post('/login', rateLimit({ windowMs: 15 * 60e3, max: 30 }), (req, res) => {
    const email = String(req.body.email || '').trim();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !verifyPassword(String(req.body.password || ''), user.password_hash)) {
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    auth.startSession(res, user.id);
    res.json({ ok: true, redirect: user.role === 'admin' ? '/admin' : '/app' });
  });

  router.post('/logout', (req, res) => {
    auth.endSession(req, res);
    res.json({ ok: true });
  });

  router.get('/me', (req, res) => res.json({ user: req.user }));

  // ----- The receptionist itself -----
  // These are what a phone/WhatsApp gateway or the website chat widget calls.
  const chatLimit = rateLimit({ windowMs: 60e3, max: 60 });

  router.get('/businesses/sample', (_req, res) => {
    const b = db.prepare(`SELECT id, name FROM businesses WHERE status != 'cancelled' ORDER BY id LIMIT 1`).get();
    if (!b) return res.status(404).json({ error: 'No sample business.' });
    res.json(b);
  });

  router.post('/receptionist/:businessId/conversations', chatLimit, (req, res) => {
    const id = Number(req.params.businessId);
    const biz = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
    if (!biz || biz.status === 'cancelled') return res.status(404).json({ error: 'Business not found.' });

    // Enforce the plan's monthly call allowance. A conversation counts once the caller has said something.
    const limit = PLANS[biz.plan].callLimit;
    if (limit != null) {
      const used = db.prepare(`SELECT COUNT(*) n FROM conversations WHERE business_id = ? AND json_array_length(transcript) > 1 AND created_at >= date('now', 'start of month')`).get(id).n;
      if (used >= limit) return res.status(402).json({ error: 'This business has used all of its calls for the month.', forwardTo: biz.phone1 });
    }

    const channel = v.oneOf(req.body.channel, 'channel', ['call', 'whatsapp', 'web'], 'web');
    const caller = v.str(req.body.caller, 'caller', { max: 40 });
    res.status(201).json(startConversation(db, id, { channel, caller }));
  });

  router.post('/conversations/:id/messages', chatLimit, (req, res) => {
    const conv = db.prepare('SELECT id, token FROM conversations WHERE id = ?').get(Number(req.params.id));
    if (!conv || conv.token !== req.get('x-conversation-token')) return res.status(404).json({ error: 'Conversation not found.' });
    const text = v.str(req.body.text, 'Message', { required: true, max: 1000 });
    res.json(handleMessage(db, conv.id, text));
  });

  return router;
};
