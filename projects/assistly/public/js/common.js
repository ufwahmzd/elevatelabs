// Shared helpers for every page.
async function api(method, url, body) {
  const opts = { method, headers: {} };
  if (body instanceof FormData) opts.body = body;
  else if (body !== undefined) { opts.headers['content-type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith('/api/login')) { location.href = '/login'; throw new Error('Please log in.'); }
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, data });
  return data;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const egp = (n) => {
  const x = Number(n || 0);
  const digits = Number.isInteger(x) ? 0 : 2;
  return `EGP ${x.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const isArabic = (s) => /[\u0600-\u06FF]/.test(s);

function when(local) {
  // 'YYYY-MM-DD HH:MM' (business local time) -> 'Tue 22 Dec, 4:00 PM'
  const [d, t] = local.replace('T', ' ').split(' ');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = (t || '00:00').split(':').map(Number);
  return new Date(y, m - 1, day, hh, mm).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
}
function ago(utc) {
  const s = (Date.now() - new Date(utc.replace(' ', 'T') + (utc.endsWith('Z') ? '' : 'Z'))) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
const pill = (s) => `<span class="pill ${esc(s)}">${esc(String(s).replace('_', '-'))}</span>`;

function showAlert(el, message, kind = 'error') {
  el.className = `alert alert-${kind}`;
  el.textContent = message;
  el.hidden = false;
}

async function logout() {
  await api('POST', '/api/logout');
  location.href = '/';
}
