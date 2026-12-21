/* Fluted-glass effect.
   Any <canvas class="glass"> shows soft moving light seen through ribbed glass:
   each vertical rib magnifies and shifts the light behind it, with a shaded
   edge and a highlight, like reeded glass.
   Options: data-rib="34" rib width in CSS pixels.
   Pauses off screen; one still frame with reduced motion. */
{
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function start(cv) {
    const ctx = cv.getContext("2d");
    const src = document.createElement("canvas");      // the light behind the glass
    const sx = src.getContext("2d");
    const ribCss = +cv.dataset.rib || 34;
    let W = 0, H = 0, dpr = 1, rib = 0, shade = null, running = false, visible = false, raf = 0;
    let target = null, pointer = { x: 0.62, y: 0.45 };
    const t0 = performance.now();

    const size = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      const r = cv.getBoundingClientRect();
      W = cv.width = Math.round(r.width * dpr);
      H = cv.height = Math.round(r.height * dpr);
      src.width = Math.ceil(W / 2); src.height = Math.ceil(H / 2);   // half-res: it's blurred by the glass anyway
      rib = Math.max(8, Math.round(ribCss * dpr));
      // one rib's shading, repeated across the canvas
      const g = document.createElement("canvas");
      g.width = rib; g.height = 1;
      const gc = g.getContext("2d");
      const lg = gc.createLinearGradient(0, 0, rib, 0);
      lg.addColorStop(0, "rgba(0,0,0,.55)");
      lg.addColorStop(0.18, "rgba(0,0,0,.12)");
      lg.addColorStop(0.62, "rgba(255,255,255,.10)");
      lg.addColorStop(0.74, "rgba(255,255,255,.22)");
      lg.addColorStop(0.86, "rgba(255,255,255,.04)");
      lg.addColorStop(1, "rgba(0,0,0,.45)");
      gc.fillStyle = lg; gc.fillRect(0, 0, rib, 1);
      shade = ctx.createPattern(g, "repeat");
      draw(performance.now());
    };

    const blob = (x, y, r, stops) => {
      const g = sx.createRadialGradient(x, y, 0, x, y, r);
      stops.forEach(([o, c]) => g.addColorStop(o, c));
      sx.fillStyle = g;
      sx.fillRect(0, 0, src.width, src.height);
    };

    function draw(now) {
      const t = (now - t0) / 1000;
      const w = src.width, h = src.height, m = Math.max(w, h);
      // ease the light toward the cursor
      if (target) { pointer.x += (target.x - pointer.x) * 0.06; pointer.y += (target.y - pointer.y) * 0.06; }
      sx.globalCompositeOperation = "source-over";
      sx.fillStyle = "#080808"; sx.fillRect(0, 0, w, h);
      sx.globalCompositeOperation = "lighter";
      blob(w * (0.3 + Math.sin(t * 0.21) * 0.12), h * (0.65 + Math.cos(t * 0.17) * 0.15), m * 0.55,
        [[0, "rgba(122,29,0,.95)"], [1, "rgba(122,29,0,0)"]]);
      blob(w * (0.72 + Math.cos(t * 0.13) * 0.1), h * (0.3 + Math.sin(t * 0.19) * 0.12), m * 0.42,
        [[0, "rgba(254,81,1,.9)"], [0.6, "rgba(254,81,1,.25)"], [1, "rgba(254,81,1,0)"]]);
      blob(w * pointer.x, h * pointer.y, m * 0.3,
        [[0, "rgba(255,240,225,.95)"], [0.25, "rgba(255,138,61,.75)"], [1, "rgba(254,81,1,0)"]]);
      blob(w * (0.45 + Math.sin(t * 0.31) * 0.2), h * (0.2 + Math.cos(t * 0.23) * 0.1), m * 0.22,
        [[0, "rgba(255,138,61,.55)"], [1, "rgba(255,138,61,0)"]]);

      // each rib shows a magnified, shifted slice of the light
      ctx.clearRect(0, 0, W, H);
      const k = 0.42, scale = src.width / W;
      for (let x = 0, i = 0; x < W; x += rib, i++) {
        const shift = Math.sin(i * 0.9 + t * 0.4) * rib * 0.25;
        const sw = rib * k;
        const from = (x + rib / 2 - sw / 2 + shift) * scale;
        ctx.drawImage(src, Math.max(0, Math.min(src.width - sw * scale, from)), 0, sw * scale, src.height, x, 0, rib, H);
      }
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, W, H);
    }

    const loop = now => { draw(now); raf = running ? requestAnimationFrame(loop) : 0; };
    const play = () => {
      const should = visible && !document.hidden && !still;
      if (should && !running) { running = true; raf = requestAnimationFrame(loop); }
      if (!should && running) { running = false; cancelAnimationFrame(raf); }
    };
    new ResizeObserver(size).observe(cv);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; play(); }).observe(cv);
    document.addEventListener("visibilitychange", play);
    if (!still) {
      const host = cv.closest(".glass-card") || cv.parentElement;
      host.addEventListener("pointermove", e => {
        const r = cv.getBoundingClientRect();
        target = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
      }, { passive: true });
      host.addEventListener("pointerleave", () => { target = null; });
    }
  }

  document.querySelectorAll("canvas.glass").forEach(start);
}
