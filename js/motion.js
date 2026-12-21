/* Motion for every page: scroll reveals, headline entrance, counters,
   card spotlight, showcase tilt, nav on scroll.
   Content stays visible without JavaScript, and nothing moves when the
   visitor's device asks for reduced motion. */
{
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const root = document.documentElement;

  /* nav gets solid once the page scrolls */
  const nav = () => document.querySelector(".nav");
  const onScroll = () => nav()?.classList.toggle("scrolled", scrollY > 12);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  if (!still && "IntersectionObserver" in window) {
    root.classList.add("motion");

    /* headline: words rise in one after another */
    for (const h of document.querySelectorAll(".hero h1, .page-hero h1")) {
      const words = h.textContent.trim().split(/\s+/);
      h.setAttribute("aria-label", h.textContent.trim());
      h.innerHTML = words.map((w, i) =>
        `<span class="w" aria-hidden="true"><span style="--i:${i}">${w.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]))}</span></span>`).join(" ");
      h.classList.add("split-words");
    }

    /* scroll reveals, staggered within each group */
    const groups = [
      ".hero .pill, .hero .lead, .hero .row, .hero .muted.small",
      ".page-hero .pill, .page-hero .lead",
      ".showcase",
      ".head",
      ".grid > *", ".bento > *", ".stats > div", ".steps > li", ".faq > details",
      ".split > *", ".pair > *", ".meta > div", ".rows > div",
      ".cta-band", ".card-pair > *", ".reach > li", "form.brief", ".gallery", "footer.site .cols > *",
    ];
    const io = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("seen"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    const watch = () => {
      for (const sel of groups) {
        const parents = new Map();
        for (const el of document.querySelectorAll(sel)) {
          if (el.hasAttribute("data-reveal")) continue;
          const n = parents.get(el.parentElement) || 0;
          parents.set(el.parentElement, n + 1);
          el.setAttribute("data-reveal", "");
          el.style.setProperty("--d", `${Math.min(n, 6) * 80}ms`);
          io.observe(el);
        }
      }
    };
    watch();
    /* pages that draw content from data render it right after this script; catch that too */
    requestAnimationFrame(watch);
    setTimeout(watch, 300);
    /* never leave anything hidden for printing or very old browsers */
    addEventListener("beforeprint", () => document.querySelectorAll("[data-reveal]").forEach(el => el.classList.add("seen")));

    /* numbers count up when they come into view */
    const count = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        count.unobserve(e.target);
        const m = e.target.textContent.match(/^(\D*)([\d,.]+)(.*)$/);
        if (!m) continue;
        const [, pre, num, post] = m;
        const target = parseFloat(num.replace(/,/g, ""));
        const dec = (num.split(".")[1] || "").length;
        const comma = num.includes(",");
        const fmt = v => {
          const s = v.toFixed(dec);
          return comma ? Number(s).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s;
        };
        const t0 = performance.now(), dur = 1400;
        const tick = now => {
          const p = Math.min(1, (now - t0) / dur), ease = 1 - (1 - p) ** 3;
          e.target.textContent = pre + fmt(target * ease) + post;
          if (p < 1) requestAnimationFrame(tick); else e.target.textContent = pre + num + post;
        };
        requestAnimationFrame(tick);
      }
    }, { threshold: 0.6 });
    const watchNums = () => document.querySelectorAll(".stats b, .float-tag b").forEach(b => { if (!b.dataset.counted) { b.dataset.counted = 1; count.observe(b); } });
    watchNums(); setTimeout(watchNums, 300);
  }

  if (!still && fine) {
    /* orange spotlight follows the cursor over cards */
    addEventListener("pointermove", e => {
      const c = e.target.closest?.(".card, .stats > div, .steps > li, .reach a, .cta-band");
      if (!c) return;
      const r = c.getBoundingClientRect();
      c.style.setProperty("--mx", `${e.clientX - r.left}px`);
      c.style.setProperty("--my", `${e.clientY - r.top}px`);
    }, { passive: true });

    /* the showcase tilts gently toward the cursor */
    for (const s of document.querySelectorAll(".showcase")) {
      const f = s.querySelector(".frame");
      let raf = 0;
      s.addEventListener("pointermove", e => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const r = s.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
          f.style.transform = `perspective(1400px) rotateY(${x * 5}deg) rotateX(${-y * 4}deg)`;
        });
      });
      s.addEventListener("pointerleave", () => { f.style.transform = ""; });
    }

    /* buttons lean toward the cursor */
    for (const b of document.querySelectorAll(".btn.primary")) {
      b.addEventListener("pointermove", e => {
        const r = b.getBoundingClientRect();
        b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.12}px, ${(e.clientY - r.top - r.height / 2) * 0.2 - 2}px)`;
      });
      b.addEventListener("pointerleave", () => { b.style.transform = ""; });
    }
  }
}
