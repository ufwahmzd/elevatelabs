# Elevate Labs

Elevate Labs is an AI and software agency: AI assistants, workflow automation,
custom web apps and dashboards for small and growing businesses, in Arabic and
English.

## What's in this repository

```
index.html                 home page
services.html              services
work.html                  all projects
work/classcollect.html     case study for project one, ClassCollect
process.html               how a project runs, FAQ
contact.html               WhatsApp, email and project brief form
css/site.css               shared styles; the colour palette is at the top
js/layout.js               shared header and footer for every page
js/data.js                 services and process steps used on several pages
js/motion.js               scroll reveals, counters, hover effects
js/pixels.js               pixel heat-band animation (any <canvas class="pixels">)
img/classcollect/          ClassCollect screenshots (fictional demo data)
projects/classcollect/     ClassCollect source code (project one)
```

The website is plain HTML and CSS with no build step: open `index.html` in a
browser to try it.

**Live site:** https://ufwahmzd.github.io/elevatelabs/

Every push to `main` deploys the website to GitHub Pages
(`.github/workflows/pages.yml`). Only the page files, `css/`, `js/`, `img/` and `work/` are published; the project source code in `projects/` is not.

## Projects

| # | Project | What it is | Links |
| --- | --- | --- | --- |
| 1 | **ClassCollect** | Management platform for training centers in Egypt: students, courses, attendance, payments, installments, InstaPay, student and instructor portals, Arabic and English. React + TypeScript + Supabase. | [Live demo](https://ufwahmzd.github.io/Classcollect/) · [Case study](work/classcollect.html) · [Source](projects/classcollect/) |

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

## Adding the next project

1. Put the source in `projects/<name>/`.
2. Add screenshots to `img/<name>/`.
3. Copy `work/classcollect.html` to `work/<name>.html` and rewrite it.
4. Add a card to the Work section of `index.html` and a row to the table above.
