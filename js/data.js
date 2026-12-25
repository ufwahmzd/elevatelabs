/* Content shared by several pages. Edit here to change it everywhere. */
const ICONS = {
  chat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>`,
  flow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="15" y="15" width="6" height="6" rx="1.5"/><path d="M9 6h4a2 2 0 0 1 2 2v7"/><path d="m12 12 3 3 3-3"/></svg>`,
  app: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4v5"/></svg>`,
  chart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>`,
  mail: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>`,
  code: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg>`,
};

const SERVICES = [
  { id: "assistants", icon: "chat", name: "AI assistants",
    short: "A chatbot or WhatsApp assistant that answers customers from your own documents and prices.",
    get: ["Trained on your FAQs, price lists and policies", "Arabic and English, on WhatsApp or your website", "Hands the chat to a person when it should", "A log of every conversation to improve answers"],
    price: { setup: "6,000", setupLabel: "one-time setup", month: "2,000", monthLabel: "a month", covers: "Up to 250 conversations a month, plus price and schedule changes." },
    for: "Businesses answering the same questions all day: clinics, academies, shops, real estate." },
  { id: "automation", icon: "flow", name: "Workflow automation",
    short: "Agents that read emails, forms and spreadsheets, then update your systems and send reminders.",
    get: ["Payment and appointment reminders on WhatsApp", "Data copied between forms, sheets and apps", "Daily summaries sent to the owner", "Alerts when something needs a person"],
    price: { setup: "15,000", setupLabel: "one-time build, up to 3 workflows", month: "1,500", monthLabel: "a month, optional support", covers: "Monitoring, fixes and small changes." },
    for: "Teams losing hours to data entry, follow-ups and invoice chasing." },
  { id: "apps", icon: "app", name: "Custom web apps and SaaS",
    short: "A secure, bilingual web app with accounts, roles, payments and reports, installable on phones.",
    get: ["Staff, customer and admin views of the same data", "Roles and permissions enforced by the database", "Payments, receipts and installments in EGP", "Works on phones and installs like an app"],
    price: { setup: "25,000", setupLabel: "one-time build, up to 5 screens", month: "3,000", monthLabel: "a month, optional support", covers: "Hosting, backups, fixes and small changes." },
    for: "Businesses running on notebooks, WhatsApp groups and Excel files. See ClassCollect." },
  { id: "dashboards", icon: "chart", name: "Dashboards and reporting",
    short: "Live numbers from your own data: revenue, balances, profitability and the reports your accountant asks for.",
    get: ["Revenue, costs and margin by product or branch", "Outstanding balances and overdue payments", "Exports to Excel and CSV", "One page the owner checks every morning"],
    price: { setup: "12,000", setupLabel: "one-time build, one data source", month: "1,000", monthLabel: "a month, optional support", covers: "Data refresh checks, fixes and small changes." },
    for: "Owners who want to decide from numbers rather than gut feel." },
];

const STEPS = [
  { when: "Week 1", name: "Discovery", text: "We sit with the people doing the work, map where time and money leak, and agree a fixed scope and price." },
  { when: "Week 2", name: "Prototype", text: "A clickable version with your real terms, in Arabic and English, so you can say what's wrong before we build." },
  { when: "Weeks 3–6", name: "Build", text: "Weekly releases you can try on your phone, with security and data rules built in from day one." },
  { when: "Launch", name: "Handover", text: "Training for your team, documentation, and a support plan. You own the code and the data." },
];
