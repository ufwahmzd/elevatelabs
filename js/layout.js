/* Shared header and footer for every page.
   Each page includes: <div id="nav"></div> ... <div id="foot"></div>
   and <script src="(../)js/layout.js" data-base="(../)"></script> */
{
  const base = document.currentScript?.dataset.base || "";
  const page = document.body.dataset.page || "";
  const WA = "201098791949";
  const LINKS = [
    ["home", "index.html", "Home"],
    ["services", "services.html", "Services"],
    ["centers", "centers-en.html", "Centers"], // Arabic version: centers.html, linked from the switch on that page
    ["work", "work.html", "Work"],
    ["process", "process.html", "Process"],
    ["contact", "contact.html", "Contact"],
  ];
  const logo = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="var(--accent)"/><path d="M8 22h16M11 17l5-6 5 6" fill="none" stroke="var(--accent-ink)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const li = LINKS.map(([id, href, label]) =>
    `<li><a href="${base}${href}"${id === page ? ' aria-current="page"' : ""}>${label}</a></li>`).join("");

  const nav = document.getElementById("nav");
  if (nav) {
    nav.outerHTML = `<header class="nav"><div class="bar">
      <a class="brand" href="${base}index.html" aria-label="Elevate Labs home">${logo}Elevate Labs</a>
      <ul id="menu">${li}</ul>
      <div class="row" style="gap:8px">
        <a class="btn primary cta-top" href="${base}contact.html">Start a project</a>
        <button class="menu-btn" type="button" aria-controls="menu" aria-expanded="false" aria-label="Menu">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
      </div>
    </div></header>`;
    const btn = document.querySelector(".menu-btn"), menu = document.getElementById("menu");
    const setMenu = open => {
      menu.classList.toggle("open", open);
      btn.setAttribute("aria-expanded", open);
    };
    btn.addEventListener("click", () => setMenu(!menu.classList.contains("open")));
    document.addEventListener("click", e => { if (!e.target.closest(".nav")) setMenu(false); });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && menu.classList.contains("open")) { setMenu(false); btn.focus(); }
    });
  }

  const foot = document.getElementById("foot");
  if (foot) {
    foot.outerHTML = `<footer class="site"><div class="wrap">
      <div class="cols">
        <div style="max-width:34ch">
          <a class="brand" href="${base}index.html">${logo}Elevate Labs</a>
          <p class="muted" style="margin-top:12px">AI agents, automation and custom software for growing businesses, in Arabic and English.</p>
        </div>
        <nav aria-label="Footer">${LINKS.map(([, h, l]) => `<a href="${base}${h}">${l}</a>`).join("")}
          <a href="${base}work/classcollect.html">ClassCollect</a>
          <a href="${base}work/assistly.html">Assistly</a></nav>
        <div class="row">
          <a class="btn primary" href="https://wa.me/${WA}" rel="noopener">WhatsApp</a>
          <a class="btn" href="mailto:classcollectorg@gmail.com">Email</a>
        </div>
      </div>
      <div class="fine"><span>© 2026 Elevate Labs</span><span>+20 109 879 1949 · classcollectorg@gmail.com</span></div>
    </div></footer>`;
  }
}
