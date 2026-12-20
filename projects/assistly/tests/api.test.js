process.env.TZ = 'Africa/Cairo';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../src/db');
const { seed } = require('../src/seed');
const { createApp } = require('../src/app');

async function start() {
  const db = openDatabase(':memory:');
  seed(db, { adminEmail: 'admin@test.local', adminPassword: 'adminpass1', log: () => {} });
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'assistly-'));
  const server = createApp({ db, uploadDir }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { db, server, base };
}

// Tiny client that keeps the session cookie.
function client(base) {
  let cookie = '';
  return async (method, url, body) => {
    const isForm = body instanceof FormData;
    const res = await fetch(base + url, {
      method,
      headers: { ...(cookie && { cookie }), ...(body && !isForm && { 'content-type': 'application/json' }) },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json().catch(() => null) };
  };
}

test('signup from the demo form, then use the dashboard', async (t) => {
  const { server, base } = await start();
  t.after(() => server.close());
  const api = client(base);

  const form = new FormData();
  for (const [k, v] of Object.entries({
    fullname: 'Hana Mostafa', business_name: 'Glow Salon', email: 'hana@glow.test', phone1: '01012345678',
    pwd: 'supersecret', business_type: 'salon', city: 'giza', plan: 'starter',
  })) form.append(k, v);
  form.append('languages', 'arabic');
  form.append('tasks', 'calls');
  form.append('tasks', 'booking');
  form.append('faq_file', new Blob(['Do you do bridal makeup? | Yes, from EGP 2,000.']), 'faq.txt');

  let r = await api('POST', '/api/signup', form);
  assert.equal(r.status, 201, JSON.stringify(r.body));

  r = await api('GET', '/api/account');
  assert.equal(r.body.business.name, 'Glow Salon');
  assert.match(r.body.business.faq_text, /bridal/);

  r = await api('POST', '/api/account/services', { name: 'Haircut', name_ar: 'قص شعر', price: 250, duration_min: 45 });
  assert.equal(r.status, 201);

  // Starter doesn't include English.
  r = await api('PUT', '/api/account/business', { languages: ['arabic', 'english'] });
  assert.equal(r.status, 400);

  // Duplicate email is refused.
  r = await client(base)('POST', '/api/signup', form);
  assert.equal(r.status, 409);
});

test('signup validates input', async (t) => {
  const { server, base } = await start();
  t.after(() => server.close());
  const r = await client(base)('POST', '/api/signup', { fullname: 'A', business_name: 'B', email: 'nope', phone1: '0100000000', pwd: 'x' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /email/i);
});

test('only admins see the back office; converting a lead activates the customer', async (t) => {
  const { server, base, db } = await start();
  t.after(() => server.close());
  const owner = client(base);
  await owner('POST', '/api/login', { email: 'demo@assistly.local', password: 'demo12345' });
  assert.equal((await owner('GET', '/api/admin/overview')).status, 403);

  const admin = client(base);
  let r = await admin('POST', '/api/login', { email: 'admin@test.local', password: 'adminpass1' });
  assert.equal(r.body.redirect, '/admin');
  r = await admin('GET', '/api/admin/overview');
  assert.equal(r.body.customers.active, 1);
  assert.equal(r.body.mrr.gross, 2499);
  assert.equal(r.body.mrr.net, 2192.11); // 2499 / 1.14

  const bizId = db.prepare(`INSERT INTO businesses (owner_id, name, phone1, plan) VALUES (1, 'Trial Co', '0100000000', 'starter')`).run().lastInsertRowid;
  const leadId = db.prepare('INSERT INTO demo_requests (business_id) VALUES (?)').run(bizId).lastInsertRowid;
  r = await admin('PATCH', `/api/admin/leads/${leadId}`, { status: 'converted' });
  assert.equal(r.status, 200);
  r = await admin('GET', '/api/admin/overview');
  assert.equal(r.body.mrr.gross, 2499 + 999);
});

test('chat API requires the conversation token', async (t) => {
  const { server, base } = await start();
  t.after(() => server.close());
  const api = client(base);
  const { body } = await api('POST', '/api/receptionist/1/conversations', { channel: 'web' });
  let r = await api('POST', `/api/conversations/${body.conversationId}/messages`, { text: 'hi' });
  assert.equal(r.status, 404);
  const res = await fetch(`${base}/api/conversations/${body.conversationId}/messages`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-conversation-token': body.token }, body: JSON.stringify({ text: 'What are your prices?' }),
  });
  r = await res.json();
  assert.match(r.reply, /Dental check-up/);
});

test('opening the chat without saying anything is not counted as a call', async (t) => {
  const { server, base } = await start();
  t.after(() => server.close());
  const api = client(base);
  await api('POST', '/api/login', { email: 'demo@assistly.local', password: 'demo12345' });
  const before = (await api('GET', '/api/account/stats')).body.callsThisMonth;
  await api('POST', '/api/receptionist/1/conversations', { channel: 'web' });
  assert.equal((await api('GET', '/api/account/stats')).body.callsThisMonth, before);
});
