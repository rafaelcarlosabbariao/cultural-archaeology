# WhatTheFad?

**A cultural archaeology engine.** Ask why a trend exists — *Why is everyone drinking raw milk? Since when is "cringe" a weapon?* — and it traces the phenomenon backward through time: when it appeared, how it spread, what socioeconomic conditions made the ground fertile, and what the trend actually signals versus what it promises.

**Live:** [whatthefad.netlify.app](https://whatthefad.netlify.app)

![WhatTheFad? landing — the trend archive streaming past in 3D](docs/media/landing-dark.jpg)

## The method

Every analysis runs the same three-move semiotic sequence:

1. **Decode the sign** — what the trend signals socially, beneath its surface content.
2. **Name the code** — the rule set producing it (platform incentives, status economies, material conditions).
3. **Expose the gap** — the distance between what the trend promises and what the system actually delivers. The gap is the strategic insight; everything else is supporting evidence.

The output is adversarial to the sign, not sympathetic to it. A flattering read means the third move didn't complete.

## Surfaces

| Surface | Path | What it does |
|---|---|---|
| **Analyst view** | `index.html` | Full excavation: adoption timeline, diffusion graph (Sankey / timeline / influence matrix), cellular-automata spread simulation, five-lens disciplinary report. Every landing card and question opens `analysis.html`. The landing menu (top-left) opens **Live** first: what is trending now, every card a question |
| **All fads** | `fads.html` | Every dated fad on one flight back through time, 2026 to 1977, built on the landing field: depth is the year, a card's direction is the domain it began in, red lines join fads a dated record names together. Each card opens its analysis (`analysis.html?fad=<key>`), and that analysis links back to the fad's place in the view |
| **Analysis** | `analysis.html` | Every finished analysis, from All fads, the Library, recent searches or a new question. A dated fad shows its sourced records first (years across, parts of culture down), then Claude's reading from seed to revival; both figures light up in time order as the reader moves across them. A question nobody has asked yet is written on this page (`engine.js`: keys, search, the Claude call, saving). `index.html?view=old&event=<id>` still opens the earlier view |
| **Dispatch** | `dispatch.html` | The same analysis re-rendered as a readable editorial brief — copy-linkable, printable, exportable as Markdown |
| **Simulator** | `cultural-simulator.html` | Off since 2026-12-17. Standalone CA diffusion sandbox |
| **Positioning Audit** | `audit/` | Off since 2026-12-17. Evidence-first brand-positioning pipeline (v0.1): excavate → trace → retrodict → present, every claim bound to receipt IDs |
| **Reports** | `stories/` | Off since 2026-12-17. Long-form specimens (№001: OnlyFans) |

The three marked off are out of the menu and their addresses lead home (`netlify.toml`); the files stay here.

<p>
  <img src="docs/media/analysis-light.jpg" width="49%" alt="Analyst view, parchment theme">
  <img src="docs/media/dispatch-dark.jpg" width="49%" alt="Dispatch view, espresso theme">
</p>

## Architecture

Buildless by design: vanilla HTML/CSS/JS, no bundler, no framework build step (React 18 via UMD for the simulator views only). Deployed on Netlify.

```
Browser (vanilla JS, localStorage state)
│
├─ Claude API ──────────── client-side, user-supplied key (BYOK, never leaves the browser)
├─ Netlify Functions ───── CORS proxies over public data sources (no keys server-side)
│    trends · reddit · youtube · bluesky · music · news · gdelt
│    wayback · fred · scholar · tiktok
├─ Netlify Edge Function ─ audit-analyze: streams Anthropic responses for the
│    Positioning Audit; prompts and ANTHROPIC_API_KEY live server-side only
└─ Supabase (Postgres) ─── shared library of past analyses, anon key + RLS,
     plus pw-radar's public read views: climate_scores_live (8 domain
     z-scores), radar_charts_recent (platforms' own charts), radar_gtrends_daily
```

The same picture as a diagram: [`docs/media/site-diagram-2026-09.html`](docs/media/site-diagram-2026-09.html) (the Live front door, and the gate pw-radar rows must pass to reach it).

Two spend models, deliberately separate:

- **Analyst app**: bring-your-own-key. The Claude key is entered in Settings, stored in `localStorage`, and calls go browser → Anthropic directly. The deployment costs nothing to serve.
- **Positioning Audit**: server-side key via Netlify env (`ANTHROPIC_API_KEY`), because its staged prompts are the product and stay private.

## Running locally

Requires Node 22+ and the [Netlify CLI](https://docs.netlify.com/cli/get-started/).

```bash
npm install          # Netlify Functions deps only; the site itself has no build
netlify dev          # serves the site + functions at http://localhost:8888
```

Open http://localhost:8888, add a Claude API key in **Settings** (gear, bottom-right), and ask a question. Without a key, the landing page, saved analyses, and the simulator still work.

## Evidence sources

The eleven function proxies pull public signals — search interest, posts, uploads, news volume, archived pages, macro series, citations. Honest caveats:

- **Reddit** returns 403 to most datacenter egress IPs; expect empty series on some hosts.
- **Google Trends** (`google-trends-api`) intermittently gets a consent page instead of JSON.
- **GDELT** rate-limits bursts; the client staggers calls.
- **TikTok** currently proxies a third-party API; self-hosting plan in [`docs/tiktok-self-host-plan.md`](docs/tiktok-self-host-plan.md).
- **pw-radar** (Live › Radar) reads the studio's own instrument through anon views. The climate scores cover every domain; the item receipts come only from platforms' own public charts (Apple, YouTube mostPopular, Google trending, Wiktionary slang), gated per source by a reviewed `radar.data_rights` row. Rows of people's writing never leave `radar.items`: [`docs/live-front-door-2026-09-10.md`](docs/live-front-door-2026-09-10.md).

Failures are graceful: every proxy returns `200` with `{series: [], error}` so one dead source never blocks an excavation.

## Design system

Two-theme system, one warm world:

- **Light — parchment**: `#F0EDE2` ground, `#1A1A17` ink, olive `#4F5728` signal.
- **Dark — espresso** (Field Record): `#1B150D` ground, cream `#F2EEE4`, verdigris `#5FA891` accent.

Icons are [Obra Icons](https://icons.obra.studio) (MIT), vendored as an inline `<symbol>` sprite by `scripts/obra-sprite.mjs` from the `obra-icons-react` devDependency; the site stays buildless.

Category pigments (signal / counter / platform / science / cultural) are fixed per theme and double as the chart legend everywhere — including the landing page, where the trend archive streams toward the viewer in 3D and any chip can be caught and excavated (pointer hit-testing runs per frame against each chip's projected rect, so the highlighted chip is always the one a click selects).

## Repository layout

```
index.html                 analyst app (single file: styles, prompts, engine)
dispatch.html              editorial view
fads.html                  All fads: the flight through time
fads/                      its data, figures, links to the Library and openly licensed pictures
cultural-simulator.html    CA sandbox
audit/                     positioning-audit pipeline (css/js/demo)
stories/                   long-form report specimens
sim/                       React UMD components for simulator views
scripts/                   obra-sprite.mjs (icon sprite regenerator), harvest_trend_images.py
netlify/functions/         data-source proxies (Node)
netlify/edge-functions/    audit-analyze (Deno, streaming)
supabase/                  schema & policies for the shared library
docs/                      plans, decision records, media (site diagram)
```

## Limitations

- The CA spread simulation is **illustrative, not predictive** — it visualizes a plausible diffusion regime, it does not forecast.
- Analyses are LLM-generated cultural interpretation grounded in live evidence where available; where evidence calls fail, the report says so rather than pretending.
- Library writes require the Supabase RLS policies in `supabase/`; without them the app falls back to local-only history.
- Since 2026-07-29 the library lives in the shared peoplewatching production Supabase project (the same database pw-radar writes to), not a standalone one. The migrations in `supabase/` were re-applied there verbatim; the old project is retired.

## License

No license is granted. All rights reserved. This repository is source-visible for evaluation and portfolio purposes; contact [rafael.abbariao@gmail.com](mailto:rafael.abbariao@gmail.com) about any other use.
