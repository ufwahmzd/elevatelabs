process.env.TZ = 'Africa/Cairo';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { seed } = require('../src/seed');
const { startConversation, handleMessage, detectIntent, findFreeSlots } = require('../src/receptionist');
const { queueReminders } = require('../src/scheduler');

function setup() {
  const db = openDatabase(':memory:');
  seed(db, { adminEmail: 'a@a.test', adminPassword: 'password1', log: () => {} });
  return db;
}
// A fixed "now": Monday 21 Dec 2026, 09:00 Cairo time.
const now = new Date(2026, 11, 21, 9, 0);
const say = (db, id, text) => handleMessage(db, id, text, { now });

test('detects intents in English and Egyptian Arabic', () => {
  assert.equal(detectIntent("Hi, I'd like to book a dental check-up."), 'book');
  assert.equal(detectIntent('ممكن أعرف مواعيد العيادة؟'), 'hours');
  assert.equal(detectIntent('طيب ينفع أحجز بكرة؟'), 'book');
  assert.equal(detectIntent('بكام التنظيف؟'), 'prices');
  assert.equal(detectIntent('I need to cancel my appointment'), 'cancel');
  assert.equal(detectIntent('This is an emergency'), 'urgent');
});

test('books an appointment end to end in English', () => {
  const db = setup();
  const { conversationId: id } = startConversation(db, 1, { channel: 'call' });
  let r = say(db, id, "Hi, I'd like to book a dental check-up.");
  assert.match(r.reply, /I have .* or .*\. Which suits you\?/);
  r = say(db, id, 'The first one, please');
  assert.match(r.reply, /What name/);
  r = say(db, id, 'My name is Laila Fathy');
  assert.match(r.reply, /phone number/);
  r = say(db, id, '0100 555 1234');
  assert.equal(r.outcome, 'booked');
  assert.match(r.reply, /You're booked for Dental check-up/);

  const appt = db.prepare(`SELECT * FROM appointments WHERE customer_name = 'Laila Fathy'`).get();
  assert.ok(appt);
  assert.equal(appt.status, 'booked');
  assert.equal(appt.starts_at, '2026-12-21 10:00'); // first free slot, an hour's notice from 09:00
});

test('never offers a slot that is already taken', () => {
  const db = setup();
  db.prepare(`INSERT INTO appointments (business_id, customer_name, starts_at, duration_min) VALUES (1, 'X', '2026-12-21 10:00', 60)`).run();
  const slots = findFreeSlots(db, db.prepare('SELECT * FROM businesses WHERE id = 1').get(), 30, { now });
  assert.ok(!slots.includes('2026-12-21 10:00'));
  assert.ok(!slots.includes('2026-12-21 10:30'));
  assert.equal(slots[0], '2026-12-21 11:00');
});

test('speaks Egyptian Arabic and honours "tomorrow"', () => {
  const db = setup();
  const { conversationId: id } = startConversation(db, 1);
  let r = say(db, id, 'ممكن أعرف مواعيد العيادة؟');
  assert.match(r.reply, /فاتحين يومياً/);
  r = say(db, id, 'طيب ينفع أحجز كشف بكرة؟');
  assert.match(r.reply, /بكرة/);
  assert.match(r.reply, /أنهي واحد يناسبك/);
});

test('asks which service when there are several', () => {
  const db = setup();
  const { conversationId: id } = startConversation(db, 1);
  let r = say(db, id, 'I want to book an appointment');
  assert.match(r.reply, /Which service/);
  r = say(db, id, 'teeth cleaning');
  assert.match(r.reply, /Which suits you/);
});

test('cancels a booking by phone number', () => {
  const db = setup();
  const { conversationId: id } = startConversation(db, 1);
  say(db, id, 'I need to cancel my appointment');
  const r = say(db, id, '01221234567'); // Omar's seeded booking
  assert.equal(r.outcome, 'cancelled');
  const n = db.prepare(`SELECT COUNT(*) n FROM appointments WHERE customer_phone = '01221234567' AND status = 'cancelled'`).get().n;
  assert.equal(n, 1);
});

test('takes a message when it does not know the answer', () => {
  const db = setup();
  const { conversationId: id } = startConversation(db, 1);
  let r = say(db, id, 'Do you sell electric toothbrushes?');
  assert.match(r.reply, /take a message/);
  r = say(db, id, 'yes please');
  r = say(db, id, 'Hassan, 01099998888, please call me about toothbrushes');
  assert.equal(r.outcome, 'message');
  const msg = db.prepare(`SELECT * FROM messages WHERE caller_phone LIKE '%01099998888%'`).get();
  assert.ok(msg);
});

test('answers from the business FAQ', () => {
  const db = setup();
  const { conversationId: id } = startConversation(db, 1);
  const r = say(db, id, 'Do you accept medical insurance?');
  assert.match(r.reply, /AXA/);
});

test('transfers urgent calls on plans that include it', () => {
  const db = setup();
  const { conversationId: id } = startConversation(db, 1, { channel: 'call' });
  const r = say(db, id, 'This is an emergency, my tooth is bleeding');
  assert.equal(r.outcome, 'transfer');
  assert.equal(r.action.type, 'transfer');
});

test('queues SMS reminders the day before, only once', () => {
  const db = setup();
  db.prepare(`INSERT INTO appointments (business_id, customer_name, customer_phone, starts_at) VALUES (1, 'R', '0100', '2026-12-22 15:00')`).run();
  const first = queueReminders(db, now);
  assert.ok(first >= 1);
  assert.equal(queueReminders(db, now), 0);
});
