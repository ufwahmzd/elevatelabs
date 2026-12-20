/* Pixel heat-band animation.
   Any <canvas class="pixels"> on the page becomes a grid of square cells
   showing a glowing diagonal band that drifts, flickers at its edges and
   brightens under the cursor.
   Options (data attributes on the canvas):
     data-cell="10"     cell size in CSS pixels
     data-angle="-18"   tilt of the band in degrees (default: corner to corner)
     data-width="0.22"  thickness of the band, as a share of the canvas height... and width
     data-power="1"     overall brightness (0.5 = dimmer, for backgrounds)
   With reduced motion it draws one still frame. */
{
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // edge → core. The first level is the faint scatter around the band.
  const LEVELS = [
    [0.14, "#1c1c1c"],
    [0.26, "#3a3a3a"],
    [0.40, "#7a2a08"],
    [0.52, "#fe5101"],
    [0.70, "#ff8a3d"],
    [0.88, "#ffd2b0"],
    [0.97, "#ffffff"],
  ];
  const SPECK = "#fe5101"; // orange flecks inside the white-hot core

  // cheap deterministic hash → 0..1
  const hash = (x, y, s) => {
    let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  // smooth flowing noise from a few sines
  const flow = (x, y, t) =>
    Math.sin(x * 0.09 + t * 0.7) * 0.5 +
    Math.sin(y * 0.13 - t * 0.5 + x * 0.03) * 0.35 +
    Math.sin((x + y) * 0.05 + t * 0.9) * 0.3 +
    Math.sin(x * 0.021 - y * 0.04 - t * 0.3) * 0.45;

  function start(cv) {
    const ctx = cv.getContext("2d");
    const cell = +cv.dataset.cell || 10;
    const fixedAngle = cv.dataset.angle ? +cv.dataset.angle * Math.PI / 180 : null; // default: corner to corner
    const thick = +cv.dataset.width || 0.22;
    const power = +cv.dataset.power || 1;
    let cols = 0, rows = 0, dpr = 1, running = false, visible = false, raf = 0;
    let mouse = null;
    const t0 = performance.now();

    const size = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      const r = cv.getBoundingClientRect();
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.height * dpr);
      cols = Math.ceil(r.width / cell);
      rows = Math.ceil(r.height / cell);
      draw(performance.now());
    };

    function draw(now) {
      const t = (now - t0) / 1000;
      const W = cv.width, H = cv.height, c = cell * dpr, gap = Math.max(1, Math.round(dpr));
      ctx.clearRect(0, 0, W, H);
      // band centre wanders slowly; angle breathes a little
      const a = (fixedAngle ?? -Math.atan2(rows, cols) * 0.9) + Math.sin(t * 0.25) * 0.04;
      const ca = Math.cos(a), sa = Math.sin(a);
      const cx = cols * (0.5 + Math.sin(t * 0.17) * 0.06);
      const cy = rows * (0.5 + Math.sin(t * 0.23) * 0.08);
      const half = Math.max(4, rows * thick);              // band half-thickness in cells
      const len = Math.hypot(cols, rows) * 0.8;             // half-length along the band
      const flick = Math.floor(t * 9);                       // speckle changes ~9 times a second
      const mx = mouse ? mouse.x / cell : -1e9, my = mouse ? mouse.y / cell : -1e9;

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const dx = x - cx, dy = y - cy;
          const u = dx * ca + dy * sa;            // along the band
          const v = -dx * sa + dy * ca;           // across the band
          const n = flow(x, y, t);
          const across = Math.exp(-(((v + n * half * 0.35) / half) ** 2));
          const along = Math.exp(-(((u + n * 6) / len) ** 4));
          let e = across * along * 0.98 + n * 0.06;
          if (mouse) {
            const md = ((x - mx) ** 2 + (y - my) ** 2) / 90;
            e += Math.exp(-md) * 0.35;
          }
          e = e * power + (hash(x, y, flick) - 0.5) * 0.14;   // dither
          if (e < LEVELS[0][0]) {
            // faint scatter just outside the band
            if (e > 0.06 && hash(x, y, flick + 7) < (e - 0.06) * 4) {
              ctx.fillStyle = LEVELS[0][1];
              ctx.fillRect(x * c, y * c, c - gap, c - gap);
            }
            continue;
          }
          let col = LEVELS[0][1];
          for (const [th, cl] of LEVELS) if (e >= th) col = cl;
          if (col === "#ffffff" && hash(x, y, flick + 3) < 0.16) col = SPECK;
          else if (col === "#ff8a3d" && hash(x, y, flick + 5) < 0.12) col = "#ffffff";
          ctx.fillStyle = col;
          ctx.fillRect(x * c, y * c, c - gap, c - gap);
        }
      }
    }

    const loop = now => { draw(now); raf = running ? requestAnimationFrame(loop) : 0; };
    const play = () => {
      const should = visible && !document.hidden && !still;
      if (should && !running) { running = true; raf = requestAnimationFrame(loop); }
      if (!should && running) { running = false; cancelAnimationFrame(raf); }
    };

    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; play(); });
    io.observe(cv);
    document.addEventListener("visibilitychange", play);

    if (!still) {
      const host = cv.parentElement;
      host.addEventListener("pointermove", e => {
        const r = cv.getBoundingClientRect();
        mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
      }, { passive: true });
      host.addEventListener("pointerleave", () => { mouse = null; });
    }
  }

  document.querySelectorAll("canvas.pixels").forEach(start);
}
