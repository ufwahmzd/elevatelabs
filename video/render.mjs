// node render.mjs <frames folder> [from] [to]   frames as JPEG, 30 per second, 4 browsers in parallel
// node render.mjs <folder> stills 1.5,4,9       single frames, for checking
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const [, , dir, a = "0", b = "60"] = process.argv, FPS = 30, WORKERS = 4;
const url = new URL("video.html", import.meta.url).href;
mkdirSync(dir, { recursive: true });
const jobs = a === "stills" ? b.split(",").map(s => [+s, `still-${(+s).toFixed(2).padStart(5, "0")}.jpg`])
  : Array.from({ length: Math.round((b - a) * FPS) }, (_, i) => { const n = Math.round(a * FPS) + i; return [n / FPS, `f${String(n).padStart(5, "0")}.jpg`]; });
let next = 0, errors = [];
await Promise.all(Array.from({ length: Math.min(WORKERS, jobs.length) }, async (_, w) => {
  const br = await chromium.launch(), p = await br.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on("pageerror", e => errors.push(e.message)); p.on("requestfailed", r => errors.push("missing " + r.url()));
  await p.goto(url); await p.evaluate(async () => { await Promise.all([...document.fonts].map(f => f.load())); await Promise.all([...document.images].map(i => i.decode())); });
  if (!w) writeFileSync(fileURLToPath(new URL("build/cues.json", import.meta.url)), JSON.stringify(await p.evaluate(() => CUES)));
  while (next < jobs.length) { const [t, name] = jobs[next++]; await p.evaluate(t => new Promise(r => { seek(t); requestAnimationFrame(() => r()); }), t); await p.screenshot({ path: `${dir}/${name}`, type: "jpeg", quality: 93 }); }
  await br.close();
}));
if (errors.length) { console.error([...new Set(errors)].join("\n")); process.exit(1); }
console.log(jobs.length, "frames");
