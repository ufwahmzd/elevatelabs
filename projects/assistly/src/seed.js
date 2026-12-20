const { hashPassword } = require('./auth');
const { toLocal } = require('./receptionist');

// Creates the first admin, and (optionally) a sample clinic you can log into.
function seed(db, { adminEmail, adminPassword, demo = true, log = console.log } = {}) {
  if (!db.prepare(`SELECT 1 FROM users WHERE role = 'admin'`).get()) {
    db.prepare(`INSERT INTO users (email, password_hash, full_name, role) VALUES (?, ?, ?, 'admin')`)
      .run(adminEmail, hashPassword(adminPassword), 'Assistly Admin');
    log(`Created admin account: ${adminEmail}`);
  }

  if (!demo || db.prepare('SELECT 1 FROM businesses').get()) return;

  db.transaction(() => {
    const owner = db.prepare(`INSERT INTO users (email, password_hash, full_name) VALUES (?, ?, ?)`)
      .run('demo@assistly.local', hashPassword('demo12345'), 'Dr. Mona Adel');
    const biz = db.prepare(`
      INSERT INTO businesses (owner_id, name, type, city, address, plan, status, phone1, languages, tasks,
                              greeting, open_time, close_time, faq_text)
      VALUES (?, 'Smile Dental Clinic', 'clinic', 'cairo', '12 Abbas El Akkad St, Nasr City, Cairo', 'business', 'active',
              '+20 100 000 0000', '["arabic","english"]', '["calls","booking","messages","reminders"]',
              'Hello! Thank you for calling Smile Dental Clinic. This is Assistly, how can I help you today?',
              '10:00', '22:00', ?)`)
      .run(owner.lastInsertRowid, [
        'Do you accept insurance? | Yes, we accept AXA, Allianz and MetLife medical insurance.',
        'Is there parking near the clinic? | Yes, there is free street parking and a garage next to the building.',
        'Do you treat children? | Yes, Dr. Mona sees children from age 4.',
        'هل بتقبلوا التأمين؟ | أيوه، بنقبل تأمين AXA و Allianz و MetLife.',
      ].join('\n'));
    const bizId = biz.lastInsertRowid;

    const svc = db.prepare('INSERT INTO services (business_id, name, name_ar, price, duration_min) VALUES (?, ?, ?, ?, ?)');
    const checkup = svc.run(bizId, 'Dental check-up', 'كشف', 400, 30).lastInsertRowid;
    const cleaning = svc.run(bizId, 'Teeth cleaning', 'تنظيف أسنان', 800, 60).lastInsertRowid;
    svc.run(bizId, 'Tooth filling', 'حشو ضرس', 1200, 60);
    svc.run(bizId, 'Teeth whitening', 'تبييض أسنان', 3500, 90);

    // A few appointments around today so the dashboard isn't empty.
    const at = (dayOffset, hh, mm = 0) => {
      const d = new Date();
      return toLocal(new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset, hh, mm));
    };
    const appt = db.prepare(`INSERT INTO appointments (business_id, service_id, customer_name, customer_phone, starts_at, duration_min, source, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    appt.run(bizId, checkup, 'Ahmed Samir', '01001234567', at(-2, 12), 30, 'call', 'completed');
    appt.run(bizId, cleaning, 'Salma Hassan', '01111234567', at(-1, 17), 60, 'whatsapp', 'no_show');
    appt.run(bizId, checkup, 'Omar Khaled', '01221234567', at(1, 11), 30, 'call', 'booked');
    appt.run(bizId, cleaning, 'Nour Ibrahim', '01551234567', at(1, 16), 60, 'web', 'booked');
    appt.run(bizId, checkup, 'Youssef Ali', '01091234567', at(2, 19, 30), 30, 'call', 'booked');

    const conv = db.prepare(`INSERT INTO conversations (business_id, token, channel, caller, language, outcome, summary, transcript)
      VALUES (?, 'seed', ?, ?, ?, ?, ?, ?)`);
    conv.run(bizId, 'call', '01221234567', 'arabic', 'booked', 'Booked Dental check-up for Omar Khaled (01221234567)',
      JSON.stringify([{ from: 'caller', text: 'عايز أحجز كشف بكرة' }, { from: 'assistly', text: 'فيه ميعاد بكرة الساعة ١١ الصبح. أحجزهولك؟' }]));
    conv.run(bizId, 'whatsapp', '01067654321', 'english', 'info', 'Asked about opening hours',
      JSON.stringify([{ from: 'caller', text: 'What time do you close?' }, { from: 'assistly', text: "We're open every day from 10 AM to 10 PM." }]));
    const m = conv.run(bizId, 'call', '01287654321', 'arabic', 'message', 'Message: wants a quote for braces',
      JSON.stringify([{ from: 'caller', text: 'عايز أعرف سعر التقويم' }])).lastInsertRowid;
    db.prepare(`INSERT INTO messages (business_id, conversation_id, caller_name, caller_phone, body)
      VALUES (?, ?, 'Karim', '01287654321', 'عايز أعرف سعر تقويم الأسنان، كلموني بعد الساعة ٥')`).run(bizId, m);

    db.prepare(`INSERT INTO demo_requests (business_id, status, notes) VALUES (?, 'converted', 'Sample customer')`).run(bizId);
  });
  log('Created sample business "Smile Dental Clinic" (login: demo@assistly.local / demo12345)');
}

module.exports = { seed };
