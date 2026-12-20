// ----- Live chat with the receptionist -----
(() => {
  const log = document.getElementById('chat-log');
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  let conv = null;
  let businessId = null;

  function bubble(text, who) {
    const div = document.createElement('div');
    div.className = `bubble ${who === 'caller' ? 'caller' : 'bot'}`;
    if (isArabic(text)) div.dir = 'rtl';
    div.textContent = text;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }
  function event(text) {
    const div = document.createElement('div');
    div.className = 'event';
    div.textContent = text;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }

  async function start() {
    log.innerHTML = '';
    document.getElementById('chat-chips').hidden = false;
    try {
      if (!businessId) {
        const b = await api('GET', '/api/businesses/sample');
        businessId = b.id;
        document.getElementById('chat-business').textContent = `· Answering for ${b.name}`;
      }
      conv = await api('POST', `/api/receptionist/${businessId}/conversations`, { channel: 'web' });
      bubble(conv.reply, 'bot');
    } catch (err) {
      event(err.message);
    }
  }

  async function send(text) {
    text = text.trim();
    if (!text || !conv) return;
    bubble(text, 'caller');
    input.value = '';
    document.getElementById('chat-chips').hidden = true;
    try {
      const res = await fetch(`/api/conversations/${conv.conversationId}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-conversation-token': conv.token },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      bubble(data.reply, 'bot');
      if (data.outcome === 'booked' && data.reply.match(/booked|اتحجز/)) event('✓ Appointment saved to the clinic calendar');
      if (data.action?.type === 'transfer') event(`↪ Call transferred to staff at ${data.action.to}`);
      if (data.outcome === 'message' && data.reply.match(/passed|وصلت/)) event('✓ Message sent to the clinic dashboard');
    } catch (err) {
      event(err.message || 'Could not reach Assistly.');
    }
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); send(input.value); });
  document.getElementById('chat-chips').addEventListener('click', (e) => { if (e.target.matches('.chip')) send(e.target.textContent); });
  document.getElementById('chat-restart').addEventListener('click', start);
  start();
})();

// ----- "Book your free demo" form -----
(() => {
  const form = document.getElementById('demo-form');
  const alertBox = document.getElementById('form-alert');
  const submit = document.getElementById('demo-submit');
  document.getElementById('demo_date').min = new Date().toISOString().slice(0, 10);

  // Pre-select the plan when a pricing button is clicked.
  document.querySelectorAll('.plan .btn').forEach((btn) => btn.addEventListener('click', () => {
    const plan = btn.textContent.replace('Choose', '').trim().toLowerCase();
    document.getElementById('plan').value = plan;
  }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.hidden = true;
    if (!form.checkValidity()) {
      const bad = form.querySelector(':invalid');
      const label = form.querySelector(`label[for="${bad.id}"]`)?.textContent.trim() || bad.name;
      showAlert(alertBox, `Please check “${label}”: ${bad.validationMessage}`);
      bad.focus();
      return;
    }
    submit.disabled = true;
    submit.value = 'Creating your account…';
    try {
      const { redirect } = await api('POST', '/api/signup', new FormData(form));
      showAlert(alertBox, 'Done! Opening your dashboard…', 'ok');
      location.href = redirect;
    } catch (err) {
      showAlert(alertBox, err.message);
      alertBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } finally {
      submit.disabled = false;
      submit.value = 'Book my free demo';
    }
  });
})();
