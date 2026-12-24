# Elevate Labs

Elevate Labs is an AI and software agency: AI assistants, workflow automation,
custom web apps and dashboards for small and growing businesses, in Arabic and
English.

## What's in this repository

```
index.html                 home page
services.html              services
centers-en.html            offer for training centers (English)
centers.html               the same offer in Arabic
work.html                  all projects
work/classcollect.html     case study for project one, ClassCollect
work/assistly.html         case study for project two, Assistly
process.html               how a project runs, FAQ
contact.html               WhatsApp, email and project brief form
privacy.html, terms.html   privacy policy and terms (Arabic: privacy-ar.html, terms-ar.html)
css/site.css               shared styles; the colour palette is at the top
css/centers.css            styles for the two training center pages
css/fonts.css, css/fonts/  Inter, Inter Tight and Alexandria, hosted here (SIL Open Font License)
js/layout.js               shared header and footer for every page
js/consent.js              asks before counting visits, then loads PostHog (live address only)
js/data.js                 services and process steps used on several pages
js/motion.js               scroll reveals, counters, hover effects
js/pixels.js               pixel heat-band animation (any <canvas class="pixels">)
js/glass.js                fluted-glass light effect (any <canvas class="glass">)
img/og.jpg                 picture shown when a link is shared (WhatsApp, Facebook)
img/classcollect/          ClassCollect screenshots (fictional demo data)
img/assistly/              Assistly website screenshots (sample content)
projects/classcollect/     ClassCollect source code (project one)
demo/assistly/             Assistly website concept (project two), published as a demo
video/                     60-second explainer video and its source; not published with the site
robots.txt, sitemap.xml    help Google find the pages; add new pages to sitemap.xml
vercel.json, .vercelignore Vercel settings: short addresses, and what not to publish
```

The website is plain HTML and CSS with no build step: open `index.html` in a
browser to try it.

**Live site:** https://www.elevatelabs.space/

The live site is hosted on Vercel (project `elevate-labs`) and is built from the
`main` branch. Until this repository is connected in Vercel (Settings, Git), a push
does not update it: someone has to start a deployment of `main`.

Every push to `main` also deploys a separate copy to GitHub Pages
(`.github/workflows/pages.yml`). Only the page files, `css/`, `js/`, `img/`, `work/` and `demo/` are published; the project source code in `projects/` is not.

## Projects

| # | Project | What it is | Links |
| --- | --- | --- | --- |
| 1 | **ClassCollect** | Management platform for training centers in Egypt: students, courses, attendance, payments, installments, InstaPay, student and instructor portals, Arabic and English. React + TypeScript + Supabase. | [Live demo](https://ufwahmzd.github.io/Classcollect/) · [Case study](work/classcollect.html) · [Source](projects/classcollect/) |
| 2 | **Assistly** (concept) | Website concept for an AI receptionist that answers calls and WhatsApp for clinics, salons and shops in Egypt. English and Egyptian Arabic, light and dark mode, animated sample chat, plans and a demo booking form. One HTML file, no framework. | [Demo](https://www.elevatelabs.space/demo/assistly) · [Case study](work/assistly.html) · [Source](demo/assistly/index.html) |

To run ClassCollect locally:

```bash
cd projects/classcollect
npm install
npm run dev
```

See [`projects/classcollect/README.md`](projects/classcollect/README.md) for
the full feature list, Supabase setup and deployment. Its GitHub Actions
workflow (`projects/classcollect/.github/`) only runs from the ClassCollect
repository itself, not from here.

The Assistly website is a single static page: open `demo/assistly/index.html`
in a browser. Unlike the other projects it is published with the site, at
`/demo/assistly/`.

## Adding the next project

1. Put the source in `projects/<name>/`.
2. Add screenshots to `img/<name>/`.
3. Copy `work/classcollect.html` to `work/<name>.html` and rewrite it.
4. Add a card to the Work section of `index.html` and a row to the table above.
