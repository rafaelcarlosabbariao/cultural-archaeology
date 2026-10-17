# The Live front door (2026-09-10)

Decision record for three changes shipped together on 2026-09-10, and the plan they came
from. The fourth item, the site diagram, is `docs/media/site-diagram-2026-09.html`.

## What was asked

1. A menu on the landing page that takes a new visitor to **Live**, so the features can be
   shown before a key or a question is asked for.
2. Leverage **pw-radar** so Live shows what is trending **across all domains**, not only
   Google's list.
3. Use **Obra Icons** for the chrome.
4. Then a `/diagram-design` of the site.

## 1. The landing menu

- `#landing-menu-btn` top-left of `#landing` (Obra `Menu`), opposite the theme/settings
  pair. Opens `#landing-menu`: **Live trends** (tagged *start here*), **Library**, then
  Simulator, Positioning Audit, Reports. Live and Library open their modals in place;
  the other three are links.
- First-visit cue: a signal-coloured pulse on the button until it has been opened once
  (`localStorage` key `whatthefad_menu_seen`, try/catch-wrapped, honours
  `prefers-reduced-motion`).
- The overlays (`#live-overlay`, `#library-overlay`, `#settings-overlay`) moved from
  z-index 2000 to **3500**, above `#landing` (3000). They were beneath the landing before,
  which is why the landing's own Settings button could never show its modal.
- Consequence found while testing: an 800 ms auto-prompt for the API key on the landing
  had been written into the page but, sitting under the landing, had never once been
  visible. Raising the overlays would have surfaced it on every first visit. **Removed.**
  A first visit is deliberately key-free; the key is asked for when a query needs it.
- The trendfield's click hit-test now ignores the menu (`closest()` list at the landing
  `click` handler).

## 2. pw-radar: trending across all domains

### The rule that shaped it

The first cut proposed one anon-readable view over `radar.items` for every source, domain
by domain. That contradicts the **egress rule** ratified 2026-08-10
(`peoplewatching/docs/publishable-layer.md`; `radar.data_rights` row 1): `radar.items` is
*permanently unpublishable* — "compute on it, publish findings, never republish rows."
Reddit, RSS, Steam, Bluesky and HN titles are other people's writing. Raf, shown the rule,
ruled **conform**: the rule is not amended, and no row of a person's writing leaves.

### What "all domains" means now

- **Every domain gets a number.** `climate_scores_live` already publishes the 7-day
  deviation for the eight climate domains (tech, fashion, music, food, language, work,
  relationships, body). Each domain card is now clickable and asks *what is pushing
  \<domain\> above/below its baseline this week*. (A ninth domain, `objects` — Labubu, Pop
  Mart, designer toys — exists in source coverage but is not scored; it has no card.)
- **Receipts come only from platforms' own public charts**, by the
  `radar_gtrends_daily` precedent of 2026-07-29: a chart entry is a platform's ranking of
  a product, not a person's post. New view **`public.radar_charts_recent`** —
  `pw-radar/sql/charts-public-read-2026-09-10.sql`, applied as migration
  `charts_public_read_2026_09_10`, paired `.down.sql` written first.
  - Sources: Apple charts (music, apps, books, podcasts; US), YouTube `mostPopular`
    (US, GB), Google daily trending (US, GB), Wiktionary new slang (internet slang, slang).
  - Columns: title, url, published_at, rank, views, approx_traffic, picture, category,
    genres, source_slug, kind, list, region, coverage. **No content, no author, no
    channel_id, no news_title.** Wiktionary's bulk "English lemmas" feed is excluded.
  - **Gate:** a source appears only while it holds a *reviewed* `radar.data_rights` row
    with `redistributable = 'open'`. The migration inserted those ten rows,
    `reviewed_by = 'Raf, 2026-09-10 session ruling'`. Withdrawing a source is one
    `UPDATE … set redistributable = 'no'`; the view and the browser follow.
  - Verified through the anon key after apply: 285 rows in 36 h across the ten sources;
    `select=content` and `select=author` error as non-existent columns; a `POST` fails.
- **Live › Radar** now renders: climate cards → public lists by domain (music: Apple
  Music; tech: App Store; language: Wiktionary internet slang) → cross-domain timing
  lists (Google US/GB, YouTube US/GB, Apple Podcasts, Apple Books) → reviewed signals.
  Every card carries a `data-q`, so the click-to-excavate loop holds.
- The Searches tab keeps the live Reddit proxy. That is the conforming path for
  people's writing: fetched from the platform at read time, never republished from the
  store.
- Fixed in passing: the Radar signals query selected `pressure_system`, a column renamed
  to `open_secret` on 2026-08-15, so it had been failing silently.

### Open, for Raf

- `wiktionary-slang` (general "English slang") is in the view but **not listed** in the
  client: its first live read put slurs on the front door. Internet slang is the cultural
  list. Add it back in `RADAR_LISTS`, or withdraw it in `radar.data_rights`.
- The `data_rights.licence` strings for Apple and YouTube are my summaries of the feed
  terms, not a reading of them. Reviewing those ten rows by hand is the outstanding act.
- YouTube trending held only 6–9 rows in the last 36 h against a 50-row chart; the loader
  or its quota is worth a look in pw-radar.

### Review, 2026-10-17

- **YouTube 6–9 of 50: a client bug, fixed.** The loader lands 49–50 rows per region per
  day. `fetchRadar()` filtered and picked the latest snapshot by `published_at`, which for
  YouTube is the video's upload time, so the list kept only same-day uploads, at scattered
  ranks. It now uses the view's `chart_day`. Checked against the live view through the
  anon key: both regions show 49–50 rows, ranks 1–8 in order; the Apple lists are unchanged.
- **Licence strings: read and corrected.** Apple: the RSS generator page states no terms
  beyond copyright; Apple's Performance Partners tools page says the feeds can be added to
  a website. YouTube: Developer Policies III.F.2.a (name YouTube as source), III.E.4.b and
  III.E.4.d (non-authorised data and statistics stored no more than 30 days), III.E.4.e
  (keep stored data current). The six rows now cite those and carry
  `reviewed_by = 'Raf, 2026-10-17 terms read'`.
- **Opened by the licence read: pw-radar's YouTube retention.** The 7-day view is inside
  the 30-day limit, but `radar.items` keeps YouTube rows indefinitely: on 2026-10-17,
  1,542 (US) and 1,546 (GB) trending rows and 1,913 comment-watchlist rows were older than
  30 days. Raf ruled refresh, never delete: `pw-radar/ingest/youtube_refresh.py` re-fetches
  rows older than 25 days, daily in `trends.yml` (pw-radar `6d60d62`).
- **`wiktionary-slang`: listed.** Raf, shown the week's terms on both Wiktionary lists:
  "Don't filter the wiktionary list. everything goes in." Both lists show unfiltered,
  slurs and vulgarity included.
- **Removed key auto-prompt:** no action needed.

## 3. Obra Icons

- [icons.obra.studio](https://icons.obra.studio) — 1,047 icons, MIT (Obra Studio BV,
  2025), 24×24, stroke on `currentColor`. There is no vanilla/SVG/CDN package, only
  `obra-icons-react`, `-vue`, `-svelte`.
- `obra-icons-react@1.24.0` is a **devDependency**. `scripts/obra-sprite.mjs` renders the
  chosen components against a stub `createElement` and writes an inline `<symbol>` sprite
  into `index.html` between `obra-icons:start/end` markers. The output is committed; the
  script is a regenerator, not a build step. The site stays buildless.
- Usage: `<svg class="oi"><use href="#oi-live"/></svg>`. Stroke width 1.5. Seventeen
  symbols: menu, live (Satellite), library (Book), simulator (Compass), audit (Layers),
  reports (ArchiveBox), memory (History), settings, sun, moon, close, external, trending,
  search, signal, dispatch (BookOpen), refresh (Rotate).
- Replaced the Unicode chrome glyphs (◎ ⧉ 𝗆 ⚙ ☽ ☀ ✕) on the landing, the top bar, both
  modals and the refresh button. `dispatch.html` and `cultural-simulator.html` carry no
  icon chrome and were left alone.

## Order of work, as done

3 → 1 → 2 → 4: icons first so the menu was built with them; the menu next because it
needed nothing new from the database; the pw-radar view after the ruling; the diagram of
the finished thing last.
