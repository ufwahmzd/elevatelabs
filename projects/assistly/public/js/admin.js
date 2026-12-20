// Assistly back office: revenue metrics, demo-request pipeline, customer list.
const view = document.getElementById('view');
const LEAD_STATUS = ['new', 'contacted', 'scheduled', 'converted', 'lost'];

function bars(rows, total, fmt = (x) => x) {
  return rows.map(([label, n]) => `<div class="bar-row"><span>${esc(label)}</span>
    <div class="bar"><span style="width:${total ? (n / total) * 100 : 0}%"></span></div><b style="text-align:right">${fmt(n)}</b></div>`).join('');
}

const views = {
  async revenue() {
    const o = await api('GET', '/api/admin/overview');
    const leadTotal = Object.values(o.leads).reduce((a, b) => a + b, 0);
    view.innerHTML = `<div class="page-head"><div><h1>Revenue</h1><p class="gray" style="margin:0">Subscription revenue from active customers. Plan prices include ${Math.round(o.vatRate * 100)}% VAT.</p></div></div>
      <div class="cards">
        <div class="card"><div class="k">MRR (net of VAT)</div><div class="v">${egp(o.mrr.net)}</div><div class="s">Monthly recurring revenue</div></div>
        <div class="card"><div class="k">ARR</div><div class="v">${egp(o.arr)}</div><div class="s">Net MRR × 12</div></div>
        <div class="card"><div class="k">ARPA</div><div class="v">${egp(o.arpa)}</div><div class="s">Net revenue per active account</div></div>
        <div class="card"><div class="k">Customers</div><div class="v">${o.customers.active}</div><div class="s">${o.customers.trial} on trial · ${o.customers.cancelled} cancelled</div></div>
      </div>
      <div class="grid2">
        <div class="panel"><h2>Monthly billing breakdown</h2>
          <table><tbody>
            <tr><td>Billed to customers (gross)</td><td style="text-align:right">${egp(o.mrr.gross)}</td></tr>
            <tr><td>Output VAT owed (${Math.round(o.vatRate * 100)}%)</td><td style="text-align:right">− ${egp(o.mrr.vat)}</td></tr>
            <tr><td><b>Revenue recognised</b></td><td style="text-align:right"><b>${egp(o.mrr.net)}</b></td></tr>
            <tr><td class="gray">Pipeline: trials if all convert (net)</td><td class="gray" style="text-align:right">+ ${egp(o.pipeline.net)}</td></tr>
          </tbody></table>
          <p class="gray small">VAT collected is a liability to the Egyptian Tax Authority, not revenue, so it's excluded from MRR.</p>
        </div>
        <div class="panel"><h2>Plan mix (gross MRR)</h2>${bars(o.planMix.map((p) => [`${p.plan} (${p.customers})`, p.mrr]), o.mrr.gross, egp)}</div>
        <div class="panel"><h2>Sales funnel</h2>${bars(LEAD_STATUS.map((s) => [s, o.leads[s]]), leadTotal)}
          <p class="gray small">Win rate (converted ÷ closed): <b>${pct(o.winRate)}</b> · Customer churn: <b>${pct(o.churnRate)}</b></p></div>
        <div class="panel"><h2>Platform usage this month</h2>${bars(Object.entries(o.usage), o.callsThisMonth)}
          <p class="gray small">${o.callsThisMonth} conversations handled across all customers.</p></div>
      </div>`;
  },

  async leads() {
    const leads = await api('GET', '/api/admin/leads');
    view.innerHTML = `<div class="page-head"><div><h1>Demo requests</h1><p class="gray" style="margin:0">Everyone who filled in the “Book your free demo” form. Mark a lead converted to start billing.</p></div></div>
      <div class="panel">${leads.length ? `<table><thead><tr><th>Business</th><th>Contact</th><th>Plan</th><th>Demo</th><th>Status</th><th>Notes</th></tr></thead><tbody>${leads.map((l) => `
        <tr data-lead="${l.id}">
          <td><b>${esc(l.business_name)}</b><br><span class="small gray">${esc(l.type)} · ${esc(l.city)} · ${ago(l.created_at)}</span>
            ${l.faq_file ? `<br><a class="small" href="/uploads/${encodeURIComponent(l.faq_file)}" target="_blank">Price list</a>` : ''}</td>
          <td>${esc(l.full_name)}<br><a class="small" href="mailto:${esc(l.email)}">${esc(l.email)}</a><br><a class="small" href="tel:${esc(l.phone1)}">${esc(l.phone1)}</a></td>
          <td>${esc(l.plan)}</td>
          <td class="small">${l.demo_date ? `${esc(l.demo_date)} ${esc(l.demo_time || '')}` : '<span class="gray">Not chosen</span>'}</td>
          <td>${pill(l.status)}<br><select data-field="status" style="margin-top:6px;width:auto">${LEAD_STATUS.map((s) => `<option ${s === l.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
          <td><textarea data-field="notes" rows="2" style="min-width:160px;font-size:14px">${esc(l.notes)}</textarea></td>
        </tr>`).join('')}</tbody></table>` : '<p class="empty">No demo requests yet.</p>'}</div>`;
    view.querySelectorAll('tr[data-lead]').forEach((tr) => {
      const save = (field) => async (e) => {
        await api('PATCH', `/api/admin/leads/${tr.dataset.lead}`, { [field]: e.target.value });
        if (field === 'status') { tr.querySelector('.pill').outerHTML = pill(e.target.value); countNew(); }
      };
      tr.querySelector('[data-field=status]').onchange = save('status');
      tr.querySelector('[data-field=notes]').onchange = save('notes');
    });
  },

  async customers() {
    const list = await api('GET', '/api/admin/businesses');
    view.innerHTML = `<div class="page-head"><div><h1>Customers</h1><p class="gray" style="margin:0">All businesses on Assistly.</p></div></div>
      <div class="panel"><table><thead><tr><th>Business</th><th>Plan</th><th>Usage this month</th><th>Open bookings</th><th>Status</th><th></th></tr></thead><tbody>${list.map((b) => `
        <tr><td><b>${esc(b.name)}</b><br><span class="small gray">${esc(b.full_name)} · ${esc(b.email)}</span></td>
          <td>${esc(b.plan)}<br><span class="small gray">${egp(b.price)}/mo</span></td>
          <td>${b.calls_this_month}${b.call_limit ? ` / ${b.call_limit}` : ''}
            ${b.call_limit ? `<div class="meter"><span style="width:${Math.min(100, (b.calls_this_month / b.call_limit) * 100)}%"></span></div>` : ''}</td>
          <td>${b.open_bookings}</td>
          <td><select data-biz="${b.id}" style="width:auto">${['trial', 'active', 'cancelled'].map((s) => `<option ${s === b.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
          <td><a href="/app?business=${b.id}" target="_blank">Open dashboard</a></td></tr>`).join('')}</tbody></table></div>`;
    view.querySelectorAll('[data-biz]').forEach((s) => s.onchange = () => api('PATCH', `/api/admin/businesses/${s.dataset.biz}`, { status: s.value }));
  },
};

async function countNew() {
  const n = (await api('GET', '/api/admin/leads')).filter((l) => l.status === 'new').length;
  const el = document.getElementById('new-leads');
  el.textContent = n;
  el.hidden = !n;
}

async function route() {
  const name = location.hash.slice(1) || 'revenue';
  document.querySelectorAll('#menu a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${name}`));
  try { await (views[name] || views.revenue)(); } catch (err) { view.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`; }
}
window.addEventListener('hashchange', route);
route();
countNew();
