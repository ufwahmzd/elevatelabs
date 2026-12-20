// Customer dashboard: a small hash-routed single-page app.
const view = document.getElementById('view');
const asBusiness = new URLSearchParams(location.search).get('business'); // admins viewing a customer
const acct = (path = '') => `/api/account${path}${asBusiness ? `${path.includes('?') ? '&' : '?'}business=${asBusiness}` : ''}`;
let ctx = null; // { user, business, plan, services }

const LANG_NAMES = { arabic: 'Arabic', english: 'English', french: 'French' };
const TASK_NAMES = { calls: 'Answer calls', booking: 'Book appointments', messages: 'Take messages', reminders: 'Send reminders' };
const CHANNEL = { call: '📞 Call', whatsapp: '💬 WhatsApp', web: '🌐 Web chat' };

async function loadContext() {
  ctx = await api('GET', acct());
  document.getElementById('who').innerHTML = `<b style="color:white">${esc(ctx.business.name)}</b><br>${esc(ctx.user.email)}`;
}

async function refreshUnread() {
  const s = await api('GET', acct('/stats'));
  const el = document.getElementById('unread');
  el.textContent = s.unreadMessages;
  el.hidden = !s.unreadMessages;
  return s;
}

function head(title, sub, actions = '') {
  return `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p class="gray" style="margin:0">${sub}</p>` : ''}</div>${actions}</div>`;
}

// ---------------- Views ----------------
const views = {
  async overview() {
    const s = await refreshUnread();
    const appts = (await api('GET', acct('/appointments'))).filter((a) => a.status === 'booked').slice(0, 6);
    const convs = (await api('GET', acct('/conversations'))).slice(0, 6);
    const limit = s.callLimit;
    const used = limit ? Math.min(100, (s.callsThisMonth / limit) * 100) : 0;
    const status = ctx.business.status;

    view.innerHTML = head(`Good to see you, ${esc(ctx.user.full_name.replace(/\.$/, ''))}.`, `Here's what Assistly did for ${esc(ctx.business.name)} this month.`,
      `<a class="btn" href="#test">Test your receptionist</a>`) +
      (status === 'trial' ? `<div class="alert alert-ok">You're on a free trial of the <b>${esc(ctx.plan.name)}</b> plan. Our team will call you to finish setup. Meanwhile, add your services and try a call.</div>` : '') +
      (status === 'cancelled' ? `<div class="alert alert-error">Your subscription is cancelled, so Assistly isn't answering calls. <a href="#plan">Reactivate</a></div>` : '') +
      `<div class="cards">
        <div class="card"><div class="k">Calls &amp; chats</div><div class="v">${s.callsThisMonth}</div>
          <div class="s">${limit ? `of ${limit} included` : 'Unlimited (fair use)'}</div>${limit ? `<div class="meter"><span style="width:${used}%"></span></div>` : ''}</div>
        <div class="card"><div class="k">Booked by Assistly</div><div class="v">${s.outcomes.booked || 0}</div><div class="s">≈ ${egp(s.bookedValue)} in bookings</div></div>
        <div class="card"><div class="k">Upcoming</div><div class="v">${s.upcoming}</div><div class="s">appointments</div></div>
        <div class="card"><div class="k">Unread messages</div><div class="v">${s.unreadMessages}</div><div class="s">${s.remindersQueued} SMS reminders sent</div></div>
      </div>
      <div class="grid2">
        <div class="panel"><h2>Next appointments</h2>${apptTable(appts, false)}</div>
        <div class="panel"><h2>Latest calls</h2>${convTable(convs)}</div>
      </div>`;
    bindConvRows();
  },

  async test() {
    view.innerHTML = head('Test your receptionist', 'Talk to Assistly exactly as your customers will. Anything it books shows up in your calendar.') +
      `<div class="grid2">
        <div class="window chat" style="margin:0;border-bottom:1px solid var(--line);border-radius:16px;max-width:none">
          <div class="window-bar"><span><b>Assistly</b> <span class="gray">· ${esc(ctx.business.name)}</span></span>
            <select id="t-channel" style="width:auto;padding:4px 8px;font-size:14px"><option value="web">Web chat</option><option value="call">Phone call</option><option value="whatsapp">WhatsApp</option></select></div>
          <div class="chat-log" id="t-log"></div>
          <form class="chat-form" id="t-form"><input id="t-input" autocomplete="off" placeholder="Type as a customer… / اكتب كعميل"><button class="btn">Send</button>
            <button class="btn btn-light" type="button" id="t-new">New</button></form>
        </div>
        <div class="panel"><h2>Things to try</h2>
          <ul class="gray">
            <li>“What time do you open?” / “مواعيدكم إيه؟”</li>
            <li>“I want to book ${esc(ctx.services[0]?.name.toLowerCase() || 'an appointment')} tomorrow”</li>
            <li>“How much does it cost?” / “بكام؟”</li>
            <li>“I need to cancel my appointment”</li>
            <li>“It's an emergency”</li>
            <li>Any question from your FAQ in <a href="#settings">Settings</a></li>
          </ul>
          <p class="gray small">Assistly only answers from what you give it: your hours, services, prices and FAQ. Keep them up to date.</p>
        </div>
      </div>`;
    const log = document.getElementById('t-log');
    let conv;
    const add = (text, cls) => {
      const d = document.createElement('div');
      d.className = cls;
      if (isArabic(text)) d.dir = 'rtl';
      d.textContent = text;
      log.appendChild(d);
      log.scrollTop = log.scrollHeight;
    };
    const start = async () => {
      log.innerHTML = '';
      conv = await api('POST', `/api/receptionist/${ctx.business.id}/conversations`, { channel: document.getElementById('t-channel').value });
      add(conv.reply, 'bubble bot');
    };
    document.getElementById('t-new').onclick = start;
    document.getElementById('t-channel').onchange = start;
    document.getElementById('t-form').onsubmit = async (e) => {
      e.preventDefault();
      const input = document.getElementById('t-input');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      add(text, 'bubble caller');
      const res = await fetch(`/api/conversations/${conv.conversationId}/messages`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-conversation-token': conv.token }, body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) return add(data.error, 'event');
      add(data.reply, 'bubble bot');
      if (data.action?.type === 'transfer') add(`↪ Transferred to ${data.action.to}`, 'event');
    };
    try { await start(); } catch (err) { add(err.message, 'event'); }
  },

  async appointments() {
    const all = location.hash.includes('all');
    const list = await api('GET', acct(`/appointments${all ? '?from=all' : ''}`));
    view.innerHTML = head('Appointments', all ? 'All appointments.' : 'From today onwards.',
      `<a class="btn btn-light" href="${all ? '#appointments' : '#appointments/all'}">${all ? 'Show upcoming' : 'Show history'}</a>`) +
      `<div class="panel"><h2>Add a booking</h2>
        <form id="a-form" class="row" style="padding:0;border:0">
          <div><label>Customer</label><input name="customer_name" required></div>
          <div><label>Phone</label><input name="customer_phone" type="tel"></div>
          <div><label>Service</label><select name="service_id">${ctx.services.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}<option value="">Other</option></select></div>
          <div><label>Free times</label><select name="starts_at" id="a-slots" required></select></div>
          <div style="flex:0"><button class="btn">Add</button></div>
        </form><div class="alert" id="a-alert" hidden></div></div>
      <div class="panel">${apptTable(list, true)}</div>`;

    const form = document.getElementById('a-form');
    const loadSlots = async () => {
      const slots = await api('GET', acct(`/slots?service=${form.service_id.value}`));
      document.getElementById('a-slots').innerHTML = slots.map((s) => `<option value="${s}">${when(s)}</option>`).join('');
    };
    form.service_id.onchange = loadSlots;
    loadSlots();
    form.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('POST', acct('/appointments'), Object.fromEntries(new FormData(form)));
        views.appointments();
      } catch (err) { showAlert(document.getElementById('a-alert'), err.message); }
    };
    view.querySelectorAll('select[data-appt]').forEach((sel) => sel.onchange = async () => {
      await api('PATCH', acct(`/appointments/${sel.dataset.appt}`), { status: sel.value });
      sel.closest('tr').querySelector('.pill').outerHTML = pill(sel.value);
    });
  },

  async calls() {
    const list = await api('GET', acct('/conversations'));
    view.innerHTML = head('Calls & chats', 'Every conversation Assistly handled, with a summary. Click one to read the transcript.') +
      `<div class="grid2"><div class="panel">${convTable(list)}</div><div class="panel transcript-view" id="transcript"><p class="gray">Select a conversation.</p></div></div>`;
    bindConvRows();
    const id = location.hash.split('/')[1];
    if (id) showTranscript(id);
  },

  async messages() {
    const list = await api('GET', acct('/messages'));
    view.innerHTML = head('Messages', 'Messages callers left for you. Mark them done once you have called back.') +
      `<div class="panel">${list.length ? `<table><thead><tr><th>From</th><th>Message</th><th>When</th><th></th></tr></thead><tbody>${list.map((m) => `
        <tr style="${m.is_read ? 'opacity:.55' : ''}">
          <td><b>${esc(m.caller_name || 'Caller')}</b>${m.urgent ? ' <span class="pill transfer">urgent</span>' : ''}<br><a href="tel:${esc(m.caller_phone)}">${esc(m.caller_phone)}</a></td>
          <td ${isArabic(m.body) ? 'dir="rtl"' : ''}>${esc(m.body)}</td>
          <td class="small gray">${ago(m.created_at)}</td>
          <td><button class="btn btn-light" data-msg="${m.id}" data-read="${m.is_read ? 0 : 1}" style="padding:6px 12px;font-size:13px">${m.is_read ? 'Reopen' : 'Done'}</button></td>
        </tr>`).join('')}</tbody></table>` : '<p class="empty">No messages yet.</p>'}</div>`;
    view.querySelectorAll('[data-msg]').forEach((b) => b.onclick = async () => {
      await api('PATCH', acct(`/messages/${b.dataset.msg}`), { is_read: b.dataset.read === '1' });
      views.messages();
      refreshUnread();
    });
  },

  async services() {
    await loadContext();
    const row = (s) => `<tr data-id="${s?.id || ''}">
      <td><input name="name" value="${esc(s?.name)}" placeholder="Teeth cleaning" required></td>
      <td><input name="name_ar" dir="rtl" value="${esc(s?.name_ar)}" placeholder="تنظيف أسنان"></td>
      <td><input name="price" type="number" min="0" step="1" value="${s?.price ?? ''}" placeholder="800"></td>
      <td><input name="duration_min" type="number" min="10" step="5" value="${s?.duration_min ?? 30}"></td>
      <td style="white-space:nowrap"><button class="btn" data-save style="padding:6px 12px;font-size:13px">Save</button>
        ${s ? '<button class="btn btn-light" data-del style="padding:6px 12px;font-size:13px">Delete</button>' : ''}</td></tr>`;
    view.innerHTML = head('Services & prices', 'Assistly quotes these prices and uses the durations to find free times.') +
      `<div class="alert" id="s-alert" hidden></div>
      <div class="panel"><table><thead><tr><th>Service (English)</th><th>Arabic name</th><th>Price (EGP)</th><th>Minutes</th><th></th></tr></thead>
      <tbody>${ctx.services.map(row).join('')}${row(null)}</tbody></table></div>`;
    view.querySelectorAll('tr[data-id]').forEach((tr) => {
      const data = () => Object.fromEntries([...tr.querySelectorAll('input')].map((i) => [i.name, i.value]));
      tr.querySelector('[data-save]').onclick = async () => {
        try {
          if (tr.dataset.id) await api('PUT', acct(`/services/${tr.dataset.id}`), data());
          else await api('POST', acct('/services'), data());
          views.services();
        } catch (err) { showAlert(document.getElementById('s-alert'), err.message); }
      };
      const del = tr.querySelector('[data-del]');
      if (del) del.onclick = async () => { if (confirm('Delete this service?')) { await api('DELETE', acct(`/services/${tr.dataset.id}`)); views.services(); } };
    });
  },

  async settings() {
    await loadContext();
    const b = ctx.business;
    const allowed = ctx.plan.languages;
    view.innerHTML = head('Settings', 'What Assistly knows about your business.') +
      `<form id="set-form" class="panel" style="padding:28px">
        <div class="alert" id="set-alert" hidden></div>
        <div class="fields">
          <div><label for="s-name">Business name</label><input id="s-name" name="name" value="${esc(b.name)}" required></div>
          <div><label for="s-address">Address</label><input id="s-address" name="address" value="${esc(b.address)}" placeholder="Street, district, city"></div>
          <div><label for="s-phone1">Main phone (urgent calls go here)</label><input id="s-phone1" name="phone1" type="tel" value="${esc(b.phone1)}" required></div>
          <div><label for="s-phone2">Second phone</label><input id="s-phone2" name="phone2" type="tel" value="${esc(b.phone2 || '')}"></div>
          <div><label for="s-open">Opens</label><input id="s-open" name="open_time" type="time" value="${b.open_time}"></div>
          <div><label for="s-close">Closes</label><input id="s-close" name="close_time" type="time" value="${b.close_time}"></div>
          <fieldset class="full"><legend>Languages</legend>${Object.entries(LANG_NAMES).map(([k, n]) => `
            <label class="option" style="${allowed.includes(k) ? '' : 'opacity:.5'}"><input type="checkbox" name="languages" value="${k}" ${b.languages.includes(k) ? 'checked' : ''} ${allowed.includes(k) ? '' : 'disabled'}> ${n}${allowed.includes(k) ? '' : ' (upgrade)'}</label>`).join('')}</fieldset>
          <fieldset class="full"><legend>What should Assistly do?</legend>${Object.entries(TASK_NAMES).map(([k, n]) => `
            <label class="option"><input type="checkbox" name="tasks" value="${k}" ${b.tasks.includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</fieldset>
          <div class="full"><label for="s-greeting">Greeting message</label><textarea id="s-greeting" name="greeting" rows="3">${esc(b.greeting)}</textarea></div>
          <div class="full"><label for="s-faq">FAQ <span class="gray">one per line: question | answer</span></label>
            <textarea id="s-faq" name="faq_text" rows="8" placeholder="Do you have parking? | Yes, free parking next to the building.">${esc(b.faq_text)}</textarea></div>
          <div><label for="s-color">Brand color</label><input id="s-color" type="color" name="brand_color" value="${b.brand_color}"></div>
        </div>
        <div class="actions"><button class="btn">Save settings</button></div>
      </form>`;
    document.getElementById('set-form').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const body = Object.fromEntries([...f.keys()].map((k) => [k, ['languages', 'tasks'].includes(k) ? f.getAll(k) : f.get(k)]));
      body.tasks = f.getAll('tasks');
      body.languages = f.getAll('languages');
      const box = document.getElementById('set-alert');
      try {
        await api('PUT', acct('/business'), body);
        await loadContext();
        showAlert(box, 'Saved. Assistly is using your new settings now.', 'ok');
      } catch (err) { showAlert(box, err.message); }
      box.scrollIntoView({ block: 'center' });
    };
  },

  async plan() {
    await loadContext();
    const plans = await api('GET', '/api/plans');
    const s = await api('GET', acct('/stats'));
    const vat = (p) => (p / 1.14).toFixed(2);
    const cur = ctx.business.plan;
    view.innerHTML = head('Plan & billing', `You're on <b>${esc(ctx.plan.name)}</b> (${esc(ctx.business.status)}). ${s.callLimit ? `${s.callsThisMonth} of ${s.callLimit} calls used this month.` : 'Unlimited calls.'}`) +
      `<div class="alert" id="p-alert" hidden></div>
      <div class="plans" style="margin-top:0">${plans.map((p) => `
        <div class="plan ${p.id === cur ? 'featured' : ''}">
          <h3>${esc(p.name)} ${p.id === cur ? '<mark>Current</mark>' : ''}</h3>
          <p class="price">${egp(p.price)} <small>/ month</small></p>
          <p class="offer" style="${p.id === cur ? 'color:#9DAAA2' : ''}">${egp(vat(p.price))} + 14% VAT</p>
          <ul>
            <li>${p.callLimit ? `${p.callLimit.toLocaleString()} calls per month` : 'Unlimited calls*'}</li>
            <li>${p.languages.map((l) => LANG_NAMES[l]).join(', ')}</li>
            <li>${p.features.includes('reminders') ? 'SMS reminders' : 'No SMS reminders'}</li>
            <li>${p.features.includes('transfer') ? 'Urgent call transfer' : 'Urgent calls become messages'}</li>
          </ul>
          ${p.id === cur && ctx.business.status !== 'cancelled' ? '<span class="gray">Your plan</span>' : `<button class="btn ${p.id === cur ? '' : 'btn-light'}" data-plan="${p.id}">${p.id === cur ? 'Reactivate' : `Switch to ${esc(p.name)}`}</button>`}
        </div>`).join('')}</div>
      <p class="gray fineprint">* Fair-use policy applies. All prices include 14% VAT. No contracts.</p>
      ${ctx.business.status !== 'cancelled' ? '<div class="panel"><h2>Cancel subscription</h2><p class="gray">Assistly stops answering right away. Your data stays, and you can come back any time.</p><button class="btn btn-light" id="p-cancel">Cancel my subscription</button></div>' : ''}`;
    view.querySelectorAll('[data-plan]').forEach((b) => b.onclick = async () => {
      try { await api('PUT', acct('/plan'), { plan: b.dataset.plan }); views.plan(); }
      catch (err) { showAlert(document.getElementById('p-alert'), err.message); }
    });
    const c = document.getElementById('p-cancel');
    if (c) c.onclick = async () => { if (confirm('Cancel your Assistly subscription?')) { await api('POST', acct('/cancel')); views.plan(); } };
  },
};

// ---------------- Shared tables ----------------
function apptTable(list, editable) {
  if (!list.length) return '<p class="empty">No appointments.</p>';
  return `<table><thead><tr><th>When</th><th>Customer</th><th>Service</th><th>Status</th></tr></thead><tbody>${list.map((a) => `
    <tr><td style="white-space:nowrap">${when(a.starts_at)}<br><span class="small gray">${esc(CHANNEL[a.source] || 'Added manually')}${a.reminder_sent_at ? ' · reminder sent' : ''}</span></td>
      <td>${esc(a.customer_name)}<br><a class="small" href="tel:${esc(a.customer_phone)}">${esc(a.customer_phone)}</a></td>
      <td>${esc(a.service_name || '—')}</td>
      <td>${pill(a.status)}${editable ? `<br><select data-appt="${a.id}" style="margin-top:6px;width:auto">${['booked', 'completed', 'no_show', 'cancelled'].map((s) => `<option ${s === a.status ? 'selected' : ''} value="${s}">${s.replace('_', '-')}</option>`).join('')}</select>` : ''}</td></tr>`).join('')}</tbody></table>`;
}

function convTable(list) {
  if (!list.length) return '<p class="empty">No calls yet. <a href="#test">Try one</a>.</p>';
  return `<table><thead><tr><th>Caller</th><th>Summary</th><th>Result</th></tr></thead><tbody>${list.map((c) => `
    <tr class="click" data-conv="${c.id}"><td style="white-space:nowrap">${CHANNEL[c.channel]}<br><span class="small gray">${esc(c.caller || 'Unknown')} · ${ago(c.created_at)}</span></td>
      <td>${esc(c.summary || `${c.turns} messages`)}</td><td>${pill(c.outcome)}</td></tr>`).join('')}</tbody></table>`;
}

function bindConvRows() {
  view.querySelectorAll('[data-conv]').forEach((tr) => tr.onclick = () => {
    if (document.getElementById('transcript')) showTranscript(tr.dataset.conv);
    else location.hash = `calls/${tr.dataset.conv}`;
  });
}

async function showTranscript(id) {
  const c = await api('GET', acct(`/conversations/${id}`));
  document.getElementById('transcript').innerHTML = `<h2>${CHANNEL[c.channel]} ${pill(c.outcome)}</h2>
    <p class="gray small">${esc(c.caller || 'Unknown caller')} · ${esc(c.language)} · ${ago(c.created_at)}</p>
    ${c.transcript.map((m) => `<div class="bubble ${m.from === 'caller' ? 'caller' : 'bot'}" ${isArabic(m.text) ? 'dir="rtl"' : ''}>${esc(m.text)}</div>`).join('')}`;
}

// ---------------- Router ----------------
async function route() {
  const name = (location.hash.slice(1) || 'overview').split('/')[0];
  document.querySelectorAll('#menu a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${name}`));
  try {
    await (views[name] || views.overview)();
  } catch (err) {
    view.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
  }
}

window.addEventListener('hashchange', route);
loadContext().then(route).then(refreshUnread).catch((err) => { view.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`; });
