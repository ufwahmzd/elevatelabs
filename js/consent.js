/* Visitor statistics with PostHog, only after the visitor says yes.
   Until then nothing is loaded from PostHog and no cookie is set.
   "Cookie settings" in the footer (js/layout.js) asks the question again.
   KEY is a public key that can only send events. The ClassCollect app uses the
   same PostHog project: filter by "Host" there to see one site. */
{
  const KEY = "phc_s8ZQL4iaLAHsaXp9uMHge3YrnzmhLe6shSYsDygFXbc4";
  const CHOICE = "elevate-statistics"; // { ok: true or false, at: time }, asked again after a year
  const YEAR = 365 * 24 * 60 * 60 * 1000;
  const base = document.currentScript?.dataset.base || "";
  const ar = !!document.querySelector('main[lang="ar"]');
  const live = /(^|\.)elevatelabs\.space$/.test(location.hostname); // previews and local copies send nothing

  const choice = () => {
    try {
      const c = JSON.parse(localStorage.getItem(CHOICE));
      return c && Date.now() - c.at < YEAR ? c.ok : null;
    } catch { return null; }
  };
  const remember = ok => { try { localStorage.setItem(CHOICE, JSON.stringify({ ok, at: Date.now() })); } catch { /* storage blocked: ask again next time */ } };

  let loading = false;
  const start = () => {
    if (!live || loading) return;
    loading = true;
    const s = document.createElement("script");
    s.src = "https://eu-assets.i.posthog.com/static/array.js";
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onload = () => {
      if (choice() === false) return; // changed their mind while it was loading
      window.posthog.init(KEY, {
        api_host: "https://eu.i.posthog.com",
        person_profiles: "identified_only",
        capture_pageview: true,
        capture_pageleave: true,
        capture_performance: false,
        capture_dead_clicks: false,
        disable_session_recording: true,
        disable_surveys: true,
        advanced_disable_flags: true,
        cross_subdomain_cookie: false,
      });
    };
    s.onerror = () => { loading = false; };
    document.head.append(s);
  };

  const stop = () => {
    const ran = !!window.posthog?.__loaded;
    if (ran) {
      window.posthog.opt_out_capturing();
      window.posthog.set_config({ disable_persistence: true });
    }
    for (const store of [localStorage, sessionStorage])
      for (const k of Object.keys(store)) if (/^(__)?ph_/.test(k)) store.removeItem(k);
    for (const c of document.cookie.split("; ")) {
      const name = c.split("=")[0];
      if (!name.startsWith("ph_")) continue;
      for (const d of ["", `;domain=${location.hostname}`, ";domain=.elevatelabs.space"]) document.cookie = `${name}=;path=/;max-age=0${d}`;
    }
    if (ran) location.reload(); // leaves nothing of PostHog running
  };

  const T = ar
    ? { label: "ملفات الارتباط وإحصاءات الزيارات", q: "هل تسمح لنا بإحصاء زيارتك؟", p: "إذا وافقت، تضع خدمة PostHog ملف ارتباط (كوكي)، وتخبرنا بالصفحات التي تُفتح والأزرار التي تُضغط، وتُخزَّن البيانات في الاتحاد الأوروبي. لا إعلانات، ولا نرى ما تكتبه في النماذج.", yes: "أوافق", no: "لا أوافق", link: `<a href="${base}privacy-ar.html#cookies">سياسة الخصوصية</a>` }
    : { label: "Cookies and visitor statistics", q: "May we count your visit?", p: "If you allow it, PostHog sets a cookie and tells us which pages are opened and which buttons are pressed. The data is stored in the European Union. No ads, and never what you type in a form.", yes: "Allow", no: "Don't allow", link: `<a href="${base}privacy.html#cookies">Privacy policy</a> · <a href="${base}privacy-ar.html#cookies" lang="ar" hreflang="ar">بالعربية</a>` };

  let box = null;
  const ask = opener => {
    if (box) return box.querySelector("button").focus();
    box = document.createElement("section");
    box.className = "consent";
    box.setAttribute("aria-label", T.label);
    if (ar) { box.lang = "ar"; box.dir = "rtl"; }
    box.innerHTML = `<h2>${T.q}</h2><p>${T.p} ${T.link}</p>
      <div class="row"><button class="btn" type="button" value="no">${T.no}</button><button class="btn" type="button" value="yes">${T.yes}</button></div>`;
    document.querySelector("header.nav").before(box); // right after the skip link, so keyboard users meet it first
    document.documentElement.classList.add("asking");
    box.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b) return;
      const ok = b.value === "yes";
      box.remove(); box = null;
      document.documentElement.classList.remove("asking");
      opener?.focus();
      remember(ok);
      if (ok) start(); else stop();
    });
    if (opener) box.querySelector("button").focus();
  };

  document.addEventListener("click", e => {
    const b = e.target.closest("[data-cookie-settings]");
    if (b) ask(b);
  });

  if (choice() === true) start();
  else if (choice() === null) ask();
}
