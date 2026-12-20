// Assistly's conversation engine.
//
// A deterministic, rule-based receptionist: it detects what the caller wants
// (English or Egyptian Arabic), reads the business's real data (hours, services,
// calendar, FAQ) and walks the caller through booking, cancelling, leaving a
// message or being transferred. Every turn is saved, so the business sees a
// transcript and a one-line summary in its dashboard.
const crypto = require('node:crypto');
const { PLANS } = require('./plans');

// ---------- text helpers ----------
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const toAsciiDigits = (s) => String(s).replace(/[٠-٩]/g, (d) => AR_DIGITS.indexOf(d));
const toArabicDigits = (s) => String(s).replace(/[0-9]/g, (d) => AR_DIGITS[d]);
const isArabic = (s) => /[\u0600-\u06FF]/.test(s);
// Fold Arabic letter variants so "أحجز", "احجز" and "إحجز" all match the same pattern.
const fold = (s) => toAsciiDigits(String(s).toLowerCase())
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u0652]/g, '');

const INTENTS = [
  ['urgent', /urgent|emergency|ambulance|bleeding|severe pain|طوارئ|مستعجل|ضروري|بينزف|نزيف|وجع جامد/],
  ['cancel', /cancel|الغي|الغاء|كنسل/],
  ['book', /\bbook|appointment|reserv|schedule|check-?up|slot|احجز|حجز|ميعاد|موعد/],
  ['hours', /hours|open|close|closing|opening|مواعيد|مفتوح|بتفتح|بتقفل|تفتحوا|تقفلوا/],
  ['prices', /price|cost|how much|services|menu|fees?\b|بكام|سعر|اسعار|خدمات|تكلفه|كام/],
  ['location', /where|address|location|located|parking|directions|فين|عنوان|مكان|العنوان|ركن/],
  ['message', /message|speak to|talk to|call me back|human|manager|staff|رساله|اكلم|حد يكلمني|كلموني|المدير/],
  ['thanks', /thank|bye|that'?s all|شكرا|متشكر|مع السلامه|سلام عليكم$/],
  ['greeting', /^(hi|hello|hey|good (morning|evening)|salam|السلام|اهلا|مرحبا|صباح|مساء)/],
];

function detectIntent(text) {
  const t = fold(text);
  for (const [name, re] of INTENTS) if (re.test(t)) return name;
  return null;
}

const YES = /^(yes|yeah|yep|sure|ok|okay|please|go ahead|اه|ايوه|ايوا|اكيد|تمام|ماشي|ياريت|احجز)/;
const NO = /^(no|nope|nah|لا|لأ|مش)/;
const OTHER = /other|another|different|later|none|neither|غير|تاني غير|حاجه تانيه|مش مناسب/;

// ---------- dates & slots ----------
const pad = (n) => String(n).padStart(2, '0');
const toLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parseLocal = (s) => {
  const [date, time] = s.split(' ');
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm);
};
const minutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

const WEEKDAYS_EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAYS_AR = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const WEEKDAY_PATTERNS = [/sun|الاحد|الحد/, /mon|الاتنين|الاثنين/, /tue|التلات|الثلاثاء/, /wed|الاربع/, /thu|الخميس/, /fri|الجمعه/, /sat|السبت/];

// Which day the caller asked for, as an offset from today (null if none).
function preferredDayOffset(text, now) {
  const t = fold(text);
  if (/today|النهارده|انهارده/.test(t)) return 0;
  if (/day after tomorrow|بعد بكره/.test(t)) return 2;
  if (/tomorrow|بكره|بكرا/.test(t)) return 1;
  for (let i = 0; i < 7; i++) {
    if (WEEKDAY_PATTERNS[i].test(t)) return (i - now.getDay() + 7) % 7 || 7;
  }
  return null;
}

// Free start times for a service, in order, over the next `days` days.
function findFreeSlots(db, business, durationMin, { now = new Date(), fromDayOffset = 0, days = 14, limit = 50 } = {}) {
  const open = minutes(business.open_time);
  let close = minutes(business.close_time);
  if (close <= open) close = 24 * 60; // e.g. open 24 hours
  const earliest = new Date(now.getTime() + 60 * 60 * 1000); // at least one hour's notice

  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + fromDayOffset);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + days);
  const booked = db.prepare(`
    SELECT starts_at, duration_min FROM appointments
    WHERE business_id = ? AND status = 'booked' AND starts_at >= ? AND starts_at < ?`)
    .all(business.id, toLocal(start), toLocal(end))
    .map((a) => { const s = parseLocal(a.starts_at).getTime(); return [s, s + a.duration_min * 60000]; });

  const slots = [];
  for (let day = 0; day < days && slots.length < limit; day++) {
    for (let m = open; m + durationMin <= close && slots.length < limit; m += 30) {
      const s = new Date(start.getFullYear(), start.getMonth(), start.getDate() + day, 0, m);
      if (s < earliest) continue;
      const e = s.getTime() + durationMin * 60000;
      if (booked.some(([bs, be]) => s.getTime() < be && e > bs)) continue;
      slots.push(toLocal(s));
    }
  }
  return slots;
}

// Two options to offer: the first free slot, plus one on a later day when possible.
function pickTwo(slots, sameDay) {
  if (slots.length <= 1) return slots;
  const first = slots[0];
  if (!sameDay) {
    const otherDay = slots.find((s) => s.slice(0, 10) !== first.slice(0, 10));
    if (otherDay) return [first, otherDay];
  }
  // Same day: prefer one at least two hours later so the choice is meaningful.
  const later = slots.find((s) => parseLocal(s) - parseLocal(first) >= 2 * 3600e3);
  return [first, later || slots[1]];
}

function formatSlot(slot, lang, now = new Date()) {
  const d = parseLocal(slot);
  const dayDiff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) -
    new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  const h = d.getHours();
  const mm = pad(d.getMinutes());
  if (lang === 'arabic') {
    const day = dayDiff === 0 ? 'النهارده' : dayDiff === 1 ? 'بكرة' : `يوم ${WEEKDAYS_AR[d.getDay()]}`;
    const part = h < 12 ? 'الصبح' : h < 15 ? 'الضهر' : h < 18 ? 'العصر' : 'المسا';
    const h12 = h % 12 || 12;
    return `${day} الساعة ${toArabicDigits(mm === '00' ? h12 : `${h12}:${mm}`)} ${part}`;
  }
  const day = dayDiff === 0 ? 'today' : dayDiff === 1 ? 'tomorrow' : WEEKDAYS_EN[d.getDay()][0].toUpperCase() + WEEKDAYS_EN[d.getDay()].slice(1);
  return `${day} at ${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
}

function formatTime(hhmm, lang) {
  const [h, m] = hhmm.split(':').map(Number);
  if (lang === 'arabic') {
    const part = h < 12 ? 'الصبح' : h < 18 ? 'العصر' : 'بالليل';
    return `${toArabicDigits(m ? `${h % 12 || 12}:${pad(m)}` : h % 12 || 12)} ${part}`;
  }
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

// ---------- replies ----------
const money = (n, lang) => (lang === 'arabic' ? `${toArabicDigits(Math.round(n))} جنيه` : `EGP ${Math.round(n).toLocaleString('en-US')}`);

const T = {
  english: {
    hours: (b) => `We're open every day from ${formatTime(b.open_time, 'english')} to ${formatTime(b.close_time, 'english')}. Would you like to book an appointment?`,
    prices: (list) => `Here are our services: ${list}. Would you like to book one?`,
    noServices: 'I don\'t have a price list yet, but I can take a message and someone will call you back with prices.',
    location: (b) => b.address ? `We're at ${b.address}. Would you like to book a visit?` : 'I\'ll ask the team to send you our location. Can I take your name and number?',
    whichService: (list) => `Sure! Which service would you like? ${list}`,
    offer: (a, b) => b ? `I have ${a} or ${b}. Which suits you?` : `The next free time is ${a}. Shall I book it?`,
    noSlots: 'Sorry, we are fully booked for the next two weeks. Shall I take a message so the team can call you?',
    askName: 'Great. What name should I put the booking under?',
    askPhone: 'And what\'s the best phone number to reach you?',
    badPhone: 'Sorry, I didn\'t catch a phone number. Could you say it again, digits only?',
    booked: (svc, when, reminders) => `You're booked for ${svc} ${when}.${reminders ? ' I\'ll text you a reminder the day before.' : ''} Anything else?`,
    slotTaken: 'Sorry, that time was just taken. Let me find you another one.',
    pickSlot: 'Please choose the first or second option, or say "another time".',
    askCancelPhone: 'No problem. What phone number did you book with?',
    cancelled: (when) => `Done, your appointment ${when} is cancelled. Would you like to book a new time?`,
    noBooking: 'I couldn\'t find an upcoming booking for that number. Would you like me to take a message for the team?',
    askMessage: 'Of course. Please tell me your name, your number and your message, and I\'ll pass it on right away.',
    messageTaken: 'Thank you, I\'ve passed your message to the team. They\'ll get back to you soon.',
    transfer: 'I understand this is urgent. I\'m transferring you to a member of staff now, please stay on the line.',
    urgentMessage: 'I understand this is urgent. Please tell me your name, number and what happened, and I\'ll alert the team immediately.',
    offerMessage: 'I\'m not sure about that one. Would you like me to take a message so the team can answer you?',
    hello: (b) => `Hello! You've reached ${b.name}. I can book appointments, tell you our hours and prices, or take a message.`,
    bye: 'You\'re welcome! Have a great day.',
    okNoMessage: 'No problem. Is there anything else I can help with?',
    limit: 'Our assistant is busy right now. Please call back shortly or leave a message with our staff.',
  },
  arabic: {
    hours: (b) => `أكيد! إحنا فاتحين يومياً من ${formatTime(b.open_time, 'arabic')} لحد ${formatTime(b.close_time, 'arabic')}. تحب أحجزلك ميعاد؟`,
    prices: (list) => `دي خدماتنا: ${list}. تحب تحجز حاجة منهم؟`,
    noServices: 'لسه معنديش قايمة الأسعار، بس ممكن آخد رسالة وحد من الفريق يكلمك بالأسعار.',
    location: (b) => b.address ? `إحنا في ${b.address}. تحب تحجز زيارة؟` : 'هخلي الفريق يبعتلك اللوكيشن. ممكن اسمك ورقمك؟',
    whichService: (list) => `أكيد! تحب تحجز أنهي خدمة؟ ${list}`,
    offer: (a, b) => b ? `فيه ميعاد ${a} أو ${b}. أنهي واحد يناسبك؟` : `فيه ميعاد ${a}. أحجزهولك؟`,
    noSlots: 'للأسف مفيش مواعيد فاضية الأسبوعين الجايين. تحب آخد رسالة والفريق يكلمك؟',
    askName: 'تمام. أحجز باسم مين؟',
    askPhone: 'وإيه رقم الموبايل اللي نكلمك عليه؟',
    badPhone: 'معلش مسمعتش الرقم كويس. ممكن تقوله تاني أرقام بس؟',
    booked: (svc, when, reminders) => `تمام، اتحجزلك ${svc} ${when}.${reminders ? ' وهبعتلك رسالة تفكير قبلها بيوم.' : ''} أي خدمة تانية؟`,
    slotTaken: 'معلش الميعاد ده لسه اتحجز. هشوفلك ميعاد تاني.',
    pickSlot: 'اختار الأول ولا التاني، أو قول "ميعاد تاني".',
    askCancelPhone: 'ولا يهمك. إيه الرقم اللي حجزت بيه؟',
    cancelled: (when) => `تمام، اتلغى ميعادك ${when}. تحب تحجز ميعاد جديد؟`,
    noBooking: 'ملقتش حجز جاي بالرقم ده. تحب آخد رسالة للفريق؟',
    askMessage: 'أكيد. قولي اسمك ورقمك والرسالة، وهوصلها للفريق على طول.',
    messageTaken: 'شكراً، وصلت رسالتك للفريق وهيكلموك قريب.',
    transfer: 'فاهم إن الموضوع مستعجل. هحولك لحد من الفريق دلوقتي، خليك معايا على الخط.',
    urgentMessage: 'فاهم إن الموضوع مستعجل. قولي اسمك ورقمك واللي حصل، وهبلغ الفريق فوراً.',
    offerMessage: 'مش متأكد من الإجابة دي. تحب آخد رسالة والفريق يرد عليك؟',
    hello: (b) => `أهلاً بيك في ${b.name}! أقدر أحجزلك ميعاد، أقولك المواعيد والأسعار، أو آخد رسالة.`,
    bye: 'العفو! نورتنا، يومك سعيد.',
    okNoMessage: 'ولا يهمك. أي حاجة تانية أقدر أساعدك فيها؟',
    limit: 'المساعد مشغول دلوقتي. ياريت تتصل كمان شوية أو تسيب رسالة مع الفريق.',
  },
};

// ---------- engine ----------
function loadBusiness(db, businessId) {
  const b = db.prepare('SELECT * FROM businesses WHERE id = ?').get(businessId);
  if (!b) return null;
  return {
    ...b,
    languages: JSON.parse(b.languages),
    tasks: JSON.parse(b.tasks),
    services: db.prepare('SELECT * FROM services WHERE business_id = ? ORDER BY id').all(businessId),
    features: PLANS[b.plan].features,
  };
}

const serviceName = (s, lang) => (lang === 'arabic' && s.name_ar ? s.name_ar : s.name);
const serviceList = (b, lang) => b.services
  .map((s, i) => `${lang === 'arabic' ? toArabicDigits(i + 1) : i + 1}) ${serviceName(s, lang)}${s.price ? ` (${money(s.price, lang)})` : ''}`)
  .join(lang === 'arabic' ? '، ' : ', ');

function matchService(b, text) {
  const t = fold(text);
  const n = parseInt(t.match(/\b(\d{1,2})\b/)?.[1] ?? '', 10);
  if (n >= 1 && n <= b.services.length && t.trim().length <= 12) return b.services[n - 1];
  return b.services.find((s) => {
    const names = [s.name, s.name_ar].filter(Boolean).map(fold);
    return names.some((name) => t.includes(name) || name.split(/\s+/).some((w) => w.length > 3 && t.includes(w)));
  }) || null;
}

function extractPhone(text) {
  const digits = toAsciiDigits(text).replace(/[^\d+]/g, '');
  return digits.replace(/\D/g, '').length >= 8 ? digits : null;
}

// Answer from the business's own FAQ ("question | answer" per line) by word overlap.
function faqAnswer(b, text) {
  const words = new Set(fold(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  let best = null;
  let bestScore = 1; // need at least 2 shared words
  for (const line of b.faq_text.split('\n')) {
    const [q, a] = line.split('|').map((x) => x && x.trim());
    if (!q || !a) continue;
    const score = fold(q).split(/[^\p{L}\p{N}]+/u).filter((w) => words.has(w)).length;
    if (score > bestScore) { best = a; bestScore = score; }
  }
  return best;
}

function chooseLanguage(b, text, previous) {
  let lang = isArabic(text) ? 'arabic' : /[a-z]/i.test(text) ? 'english' : previous || 'arabic';
  if (!b.languages.includes(lang)) lang = b.languages.includes('arabic') ? 'arabic' : b.languages[0];
  return lang;
}

function offerSlots(db, b, state, text, now, skip = []) {
  const svc = b.services.find((s) => s.id === state.serviceId);
  const duration = svc ? svc.duration_min : 30;
  const dayOffset = state.dayOffset ?? null;
  const slots = findFreeSlots(db, b, duration, { now, fromDayOffset: dayOffset ?? 0, days: dayOffset != null ? 7 : 14 })
    .filter((s) => !skip.includes(s));
  const sameDay = dayOffset != null && slots[0] && parseLocal(slots[0]).getDate() ===
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset).getDate();
  const two = pickTwo(slots, sameDay);
  if (!two.length) {
    state.step = 'offer_message';
    return T[state.lang].noSlots;
  }
  state.step = 'book_slot';
  state.offered = two;
  state.seen = [...skip, ...two];
  return T[state.lang].offer(...two.map((s) => formatSlot(s, state.lang, now)));
}

function chooseOfferedSlot(state, text) {
  const t = fold(text);
  const offered = state.offered || [];
  if (/first|1st|\b1\b|الاول|اول واحد/.test(t)) return offered[0];
  if (/second|2nd|\b2\b|التاني|تاني واحد/.test(t) && offered[1]) return offered[1];
  for (const slot of offered) {
    const d = parseLocal(slot);
    if (WEEKDAY_PATTERNS[d.getDay()].test(t)) return slot;
    const h12 = d.getHours() % 12 || 12;
    if (new RegExp(`\\b(${d.getHours()}|${h12})(:${pad(d.getMinutes())})?\\b`).test(t)) return slot;
  }
  if (offered.length === 1 && YES.test(t.trim())) return offered[0];
  return null;
}

function startConversation(db, businessId, { channel = 'web', caller = '' } = {}) {
  const b = loadBusiness(db, businessId);
  if (!b) throw new Error('Business not found');
  const lang = b.languages.includes('english') && !isArabic(b.greeting) ? 'english' : 'arabic';
  const greeting = b.greeting || T[lang].hello(b);
  const state = { step: 'idle', lang, callerPhone: extractPhone(caller) };
  const transcript = [{ from: 'assistly', text: greeting, at: new Date().toISOString() }];
  const token = crypto.randomBytes(16).toString('hex');
  const { lastInsertRowid } = db.prepare(`
    INSERT INTO conversations (business_id, token, channel, caller, language, state, transcript)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(b.id, token, channel, caller, lang, JSON.stringify(state), JSON.stringify(transcript));
  return { conversationId: Number(lastInsertRowid), token, reply: greeting };
}

function handleMessage(db, conversationId, text, { now = new Date() } = {}) {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId);
  if (!conv) throw new Error('Conversation not found');
  const b = loadBusiness(db, conv.business_id);
  const state = JSON.parse(conv.state);
  const transcript = JSON.parse(conv.transcript);
  let outcome = conv.outcome;
  let summary = conv.summary;
  let action = null; // e.g. { type: 'transfer', to: phone }

  text = String(text || '').trim().slice(0, 1000);
  state.lang = chooseLanguage(b, text, state.lang);
  const L = T[state.lang];
  const t = fold(text);
  const intent = detectIntent(text);
  let reply;
  // A readable summary for calls that only asked a question.
  const ASKED = { hours: 'opening hours', prices: 'prices', location: 'location' };
  if (outcome === 'info' && ASKED[intent]) {
    const topics = new Set((summary.match(/^Asked about (.*)$/)?.[1] || '').split(', ').filter(Boolean));
    topics.add(ASKED[intent]);
    summary = `Asked about ${[...topics].join(', ')}`;
  }

  const takeMessage = (urgent) => {
    const phone = extractPhone(text) || state.callerPhone || '';
    db.prepare(`INSERT INTO messages (business_id, conversation_id, caller_name, caller_phone, body, urgent)
      VALUES (?, ?, ?, ?, ?, ?)`).run(b.id, conv.id, state.name || '', phone, text, urgent ? 1 : 0);
    outcome = 'message';
    summary = `${urgent ? 'URGENT message' : 'Message'}: "${text.slice(0, 120)}"`;
    state.step = 'idle';
    return L.messageTaken;
  };

  // 1) Urgent requests always win, whatever step we are in.
  if (intent === 'urgent' && state.step !== 'msg_body') {
    if (b.features.includes('transfer')) {
      outcome = 'transfer';
      summary = `Urgent call transferred to staff: "${text.slice(0, 120)}"`;
      action = { type: 'transfer', to: b.phone1 };
      state.step = 'done';
      reply = L.transfer;
    } else {
      state.step = 'msg_body';
      state.urgent = true;
      reply = L.urgentMessage;
    }
  }

  // 2) Steps that are waiting for a specific answer.
  else if (state.step === 'book_service') {
    const svc = matchService(b, text);
    if (svc) {
      state.serviceId = svc.id;
      if (state.dayOffset == null) state.dayOffset = preferredDayOffset(text, now);
      reply = offerSlots(db, b, state, text, now);
    } else reply = L.whichService(serviceList(b, state.lang));
  } else if (state.step === 'book_slot') {
    const slot = chooseOfferedSlot(state, text);
    if (slot) {
      state.slot = slot;
      state.step = 'book_name';
      reply = L.askName;
    } else if (OTHER.test(t) || NO.test(t) || preferredDayOffset(text, now) != null) {
      const day = preferredDayOffset(text, now);
      if (day != null) { state.dayOffset = day; state.seen = []; }
      reply = offerSlots(db, b, state, text, now, state.seen || []);
    } else reply = L.pickSlot;
  } else if (state.step === 'book_name') {
    state.name = text.replace(/^(my name is|it'?s|name:?|this is|اسمي|انا|باسم)\s*/i, '').slice(0, 80);
    if (state.callerPhone) reply = confirmBooking();
    else { state.step = 'book_phone'; reply = L.askPhone; }
  } else if (state.step === 'book_phone') {
    const phone = extractPhone(text);
    if (!phone) reply = L.badPhone;
    else { state.callerPhone = phone; reply = confirmBooking(); }
  } else if (state.step === 'cancel_phone') {
    const phone = extractPhone(text);
    reply = phone ? cancelByPhone(phone) : L.badPhone;
  } else if (state.step === 'msg_body') {
    reply = takeMessage(state.urgent);
    state.urgent = false;
  } else if (state.step === 'offer_message' && !intent) {
    if (YES.test(t)) { state.step = 'msg_body'; reply = L.askMessage; }
    else { state.step = 'idle'; reply = L.okNoMessage; }
  }

  // 3) A new request.
  else if (intent === 'book') {
    if (!b.features.includes('booking') || !b.tasks.includes('booking')) {
      state.step = 'msg_body';
      reply = L.askMessage;
    } else {
      state.dayOffset = preferredDayOffset(text, now);
      const svc = b.services.length === 1 ? b.services[0] : matchService(b, text);
      if (svc || !b.services.length) { state.serviceId = svc?.id; reply = offerSlots(db, b, state, text, now); }
      else { state.step = 'book_service'; reply = L.whichService(serviceList(b, state.lang)); }
    }
  } else if (intent === 'cancel') {
    if (state.callerPhone) reply = cancelByPhone(state.callerPhone);
    else { state.step = 'cancel_phone'; reply = L.askCancelPhone; }
  } else if (intent === 'hours') reply = L.hours(b);
  else if (intent === 'prices') reply = b.services.length ? L.prices(serviceList(b, state.lang)) : L.noServices;
  else if (intent === 'location') reply = L.location(b);
  else if (intent === 'message') { state.step = 'msg_body'; reply = L.askMessage; }
  else if (intent === 'thanks') { reply = L.bye; state.step = 'done'; }
  else if (intent === 'greeting') reply = L.hello(b);
  else {
    const answer = faqAnswer(b, text);
    if (answer) reply = answer;
    else { state.step = 'offer_message'; reply = L.offerMessage; }
  }

  function cancelByPhone(phone) {
    const appt = db.prepare(`SELECT * FROM appointments WHERE business_id = ? AND status = 'booked'
      AND replace(customer_phone, ' ', '') LIKE ? AND starts_at >= ? ORDER BY starts_at LIMIT 1`)
      .get(b.id, `%${phone.replace(/\D/g, '').slice(-8)}`, toLocal(now));
    if (!appt) { state.step = 'offer_message'; return L.noBooking; }
    db.prepare(`UPDATE appointments SET status = 'cancelled' WHERE id = ?`).run(appt.id);
    outcome = 'cancelled';
    summary = `Cancelled appointment for ${appt.customer_name} on ${appt.starts_at}`;
    state.step = 'idle';
    return L.cancelled(formatSlot(appt.starts_at, state.lang, now));
  }

  function confirmBooking() {
    const svc = b.services.find((s) => s.id === state.serviceId);
    const duration = svc ? svc.duration_min : 30;
    try {
      db.transaction(() => {
        // Re-check: someone else may have taken the slot while we were talking.
        const free = findFreeSlots(db, b, duration, { now, days: 30, limit: 5000 });
        if (!free.includes(state.slot)) throw new Error('taken');
        db.prepare(`INSERT INTO appointments (business_id, service_id, customer_name, customer_phone, starts_at, duration_min, source)
          VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .run(b.id, svc?.id ?? null, state.name || 'Caller', state.callerPhone, state.slot, duration, conv.channel);
      });
    } catch (err) {
      if (err.message !== 'taken') throw err;
      return `${L.slotTaken} ${offerSlots(db, b, state, '', now, [state.slot])}`;
    }
    const svcLabel = svc ? serviceName(svc, state.lang) : (state.lang === 'arabic' ? 'ميعاد' : 'an appointment');
    const when = formatSlot(state.slot, state.lang, now);
    outcome = 'booked';
    summary = `Booked ${svc ? svc.name : 'appointment'} for ${state.name} (${state.callerPhone}) on ${state.slot}`;
    state.step = 'idle';
    const reminders = b.features.includes('reminders') && b.tasks.includes('reminders');
    return L.booked(svcLabel, when, reminders);
  }

  transcript.push({ from: 'caller', text, at: now.toISOString() }, { from: 'assistly', text: reply, at: now.toISOString() });
  db.prepare(`UPDATE conversations SET state = ?, transcript = ?, outcome = ?, summary = ?, language = ?, updated_at = datetime('now')
    WHERE id = ?`).run(JSON.stringify(state), JSON.stringify(transcript), outcome, summary || '', state.lang, conv.id);

  return { conversationId: conv.id, reply, outcome, done: state.step === 'done', action };
}

module.exports = {
  startConversation, handleMessage, findFreeSlots, detectIntent, formatSlot, toLocal, parseLocal, T,
};
