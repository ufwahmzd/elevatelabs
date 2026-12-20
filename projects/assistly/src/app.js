const path = require('node:path');
const express = require('express');
const multer = require('multer');
const { createAuth } = require('./auth');
const { HttpError } = require('./validate');

function createApp({ db, uploadDir }) {
  const app = express();
  const auth = createAuth(db);
  const pub = path.join(__dirname, '..', 'public');

  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin' });
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(auth.loadUser);

  // Simple CSRF guard: state-changing API calls must come from our own pages.
  app.use('/api', (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin && new URL(origin).host !== req.get('host')) return next(new HttpError(403, 'Cross-site request blocked.'));
    next();
  });

  app.use('/api', require('./routes/public')({ db, auth, uploadDir }));
  app.use('/api/account', require('./routes/account')({ db, auth }));
  app.use('/api/admin', require('./routes/admin')({ db, auth }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  // Uploaded price lists are private: only admins can open them.
  app.use('/uploads', auth.requireAdmin, express.static(uploadDir, { dotfiles: 'deny' }));

  // Pages
  const page = (file, guard) => (req, res) => {
    if (guard === 'user' && !req.user) return res.redirect('/login');
    if (guard === 'admin' && req.user?.role !== 'admin') return res.redirect('/login');
    res.sendFile(path.join(pub, file));
  };
  app.get('/login', (req, res) => (req.user ? res.redirect(req.user.role === 'admin' ? '/admin' : '/app') : res.sendFile(path.join(pub, 'login.html'))));
  app.get('/app', page('app.html', 'user'));
  app.get('/admin', page('admin.html', 'admin'));
  app.use(express.static(pub, { extensions: ['html'] }));

  // Errors -> JSON for the API, plain page otherwise.
  app.use((err, req, res, _next) => {
    let status = err.status || err.statusCode || 500;
    let message = err.message;
    if (err instanceof multer.MulterError) { status = 400; message = err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 5 MB.' : err.message; }
    if (status >= 500) { console.error(err); message = 'Something went wrong on our side.'; }
    if (req.path.startsWith('/api')) return res.status(status).json({ error: message });
    res.status(status).send(message);
  });

  return app;
}

module.exports = { createApp };
