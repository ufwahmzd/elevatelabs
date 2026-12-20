# Assistly

An AI receptionist for clinics, salons and shops in Egypt. It answers calls, WhatsApp and web chat in Egyptian Arabic and English, books appointments into the business's real calendar, takes messages and sends SMS reminders.

This repository is the full working system behind the Assistly landing page:

| Part | URL | Who uses it |
|---|---|---|
| Landing page + live demo chat + sign-up form | `/` | Visitors |
| Customer dashboard | `/app` | Business owners |
| Back office (sales pipeline, revenue) | `/admin` | Assistly staff |
| REST API | `/api/...` | The pages above, and phone/WhatsApp gateways |

## Run it

You need **Node.js 22.13 or newer**. Nothing else: the database is SQLite, built into Node.

```bash
npm install
npm start          # http://localhost:3000
npm test           # 14 automated tests
```

On first start it creates:

- **Admin:** `admin@assistly.local` / `change-me-now` (set `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env` to change it)
- **Sample clinic:** `demo@assistly.local` / `demo12345`. "Smile Dental Clinic", with services, appointments, calls and a message, so the dashboard has something to show.

Copy `.env.example` to `.env` to change the port, database path or seed settings.

## What works

**Landing page** (your original design)
- "Try it live": a real conversation with the receptionist, answering for the sample clinic. Bookings made here show up in the clinic's dashboard.
- "Book your free demo" form: validates input, creates the owner's account (password hashed with scrypt), their business, and a sales lead. A `.txt` price list is imported straight into the FAQ the receptionist answers from; other files are saved for staff.

**The receptionist** (`src/receptionist.js`)
- Understands English and everyday Egyptian Arabic, and replies in the caller's language (if the plan includes it).
- Opening hours, prices, location, and the business's own FAQ (`question | answer`, one per line).
- **Booking:** picks the service, understands "today / tomorrow / Tuesday / بكرة", offers two real free slots from the calendar (never double-books; it re-checks the slot inside a transaction before saving), takes name and phone.
- **Cancelling** by phone number, **taking messages**, and **transferring urgent calls** (Business and Enterprise plans; Starter turns them into urgent messages).
- Every conversation is saved with a full transcript, outcome and one-line summary.

**Customer dashboard**
- Overview: calls used vs. plan allowance, bookings made by Assistly and their value, upcoming appointments, unread messages.
- Test your receptionist (as web chat, phone call or WhatsApp).
- Appointments (add, mark completed / no-show / cancelled), Calls & chats with transcripts, Messages.
- Services & prices (English + Arabic names, durations), Settings (hours, languages, tasks, greeting, FAQ), Plan & billing (switch plan, cancel, reactivate).

**Back office**
- Revenue: MRR split into gross billed, **output VAT (14%) owed**, and **net revenue recognised**; ARR, ARPA, plan mix, trial pipeline, win rate and churn.
- Demo requests: the sales pipeline (new → contacted → scheduled → converted / lost) with notes. Converting a lead starts billing.
- Customers: usage against plan limits, change status, open any customer's dashboard.

**Background job:** every minute, queues an SMS reminder for each booking that starts tomorrow (plans with reminders only, once per booking).

**Plan rules** are enforced on the server: monthly call limits, languages per plan, reminders and transfer per plan. They live in one file, `src/plans.js`.

## Project layout

```
server.js               start-up: config, database, seed, scheduler, HTTP server
src/
  plans.js              plans, prices, VAT
  db.js                 SQLite schema
  auth.js               password hashing, sessions (HttpOnly cookie)
  receptionist.js       the conversation engine
  scheduler.js          SMS reminder job
  seed.js               admin + sample clinic
  validate.js           input validation
  app.js                Express app, security headers, error handling
  routes/public.js      sign-up, login, receptionist API
  routes/account.js     customer dashboard API
  routes/admin.js       back-office API
public/                 index.html, login.html, app.html, admin.html, css/, js/
tests/                  engine tests and API tests (node:test)
```

## Database

| Table | Holds |
|---|---|
| `users` | Owners and admins |
| `businesses` | One per customer: plan, status (trial / active / cancelled), hours, languages, greeting, FAQ |
| `services` | Price list and durations |
| `demo_requests` | Sales leads from the form |
| `appointments` | The calendar |
| `conversations` | Every call/chat: transcript, outcome, summary |
| `messages` | Messages left for the business |
| `sms_outbox` | Reminders waiting to be sent |
| `sessions` | Logged-in sessions |

## API (main endpoints)

```
POST /api/signup                                  demo form (multipart)
POST /api/login · /api/logout · GET /api/me
POST /api/receptionist/:businessId/conversations  start a call/chat -> { conversationId, token, reply }
POST /api/conversations/:id/messages              { text } + header x-conversation-token -> { reply, outcome, action }
GET  /api/account · /stats · /appointments · /conversations · /messages · /slots
PUT  /api/account/business · /plan     POST/PUT/DELETE /api/account/services
GET  /api/admin/overview · /leads · /businesses   PATCH /api/admin/leads/:id
```

## Connecting real phones (next steps)

The receptionist is channel-agnostic: anything that can turn speech into text can drive it through the two conversation endpoints above.

- **Phone calls:** a voice provider (for example Twilio or Bland AI) transcribes the caller, POSTs the text, and speaks `reply` back. When `action.type` is `transfer`, it forwards the call to `action.to`.
- **WhatsApp:** the WhatsApp Business API webhook POSTs each incoming message the same way, with `channel: "whatsapp"`.
- **SMS:** send the rows in `sms_outbox` with any SMS provider and mark them `sent`.
- **Smarter answers:** the engine is rule-based, so it is predictable and works offline. An LLM can be added behind `handleMessage` for free-form questions, keeping the booking logic as is.
- **Production:** run behind HTTPS with `NODE_ENV=production` (secure cookies), and back up `data/assistly.db`.
