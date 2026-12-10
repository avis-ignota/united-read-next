# Read Next Article — Atlanta United feasibility

**Verdict: feasible, but it is a port, not a copy.** The widget transfers almost
unchanged. The index builder has to be rewritten, because atlutd.com does not
have the data source the Falcons workflow depends on.

Investigated 2026-12-10 against the live site. Every claim below was verified by
request, and a working prototype (`prototype-indexer.js`) produced a real index.

---

## The blocker: the NFL HTML sitemap does not exist

The Falcons workflow scrapes `/sitemap/html/articles/{year}/{month}` — an HTML
table of `<td>date</td><td><a href="/news/slug">Title</a></td>` rows, 228 months
deep. On atlutd.com:

```
/sitemap/html/articles/2026/11   404
/sitemap/html/articles/2026/1    404
/sitemap                         404
```

atlanta united runs MLS's "D3" platform (`/d3-test-not-remove` and
`/_d3_qa_test/` appear in robots.txt), not the shared NFL club CMS. So
`build-article-index.yml`'s entire STEP 1 has to be replaced.

## The replacement source is better, in every way but depth

`/sitemap-stories.xml` is a Google News sitemap. One request returns, per
article:

| Field | Falcons source | United source |
|---|---|---|
| URL | sitemap table | `<loc>` |
| Title | sitemap table | `<news:title>` |
| Publish time | **date only** — needed a per-article fetch for the exact time | `<news:publication_date>` — exact ISO ms, already |
| Thumbnail | per-article `og:image` fetch | `<image:loc>`, already cropped `t_ratio16_9` |
| Language | not exposed | `<news:language>` |

So three of the Falcons' four hydration passes become unnecessary. Only
`og:description` still needs a per-article fetch.

Prototype result: **100/100 articles complete** — title, exact timestamp,
16:9 thumbnail and description, with 100/100 thumbnails already at the exact
aspect ratio the card expects.

## The real limitation: no deep archive

`sitemap-stories.xml` holds **100 entries**, spanning 2026-08-27 → 2026-12-10.
There is no way to reach further back without reverse-engineering an internal
API:

- `/sitemap.xml` has 199 more `/news/` URLs, but they are **hub and series
  pages, not articles** (`/news/archive/`, `/news/behind-the-stripes/*`,
  `/2/news/*`). Hydrating all 199 yielded **zero** `datePublished` values.
- `/news/archive/` renders client-side. `?page=2`, `?page=5`, `?year=2019` and
  `?month=3&year=2019` all return the **identical 29 links**.
- `dapi.atlutd.com/v1` and `/v2` exist and are what the archive calls, but no
  documented path; six guessed endpoint shapes all 404. An undocumented internal
  API is a poor foundation for a scheduled job.

**This matters less than it sounds.** The Falcons index holds 15,854 articles
but the widget only ever reads the newest 300 — 98% of that archive never
surfaces. United would start at 100 and accumulate, since `articles.json` is
sticky.

At the measured cadence of **0.95 articles/day**, the pool grows ~29/month and
reaches 300 in roughly seven months. Nothing is ever missed in the meantime:
100 entries at that rate is a **105-day buffer**, so even a daily run has an
enormous margin.

## What carries over untouched

- `read-next.template.html` in full — layout, scroll trigger, wrap logic,
  dismissal, GA4 consent gating, entity decode/escape.
- `currentSlug()`'s `\/news\/([^/?#]+)` regex. Verified: of 100 real articles,
  **0 have nested paths and 0 slugs collide**. Only hub/series pages are nested,
  and those are excluded anyway.
- `pickNext()` and the whole articles.json schema. The prototype deliberately
  emits the same shape, so the widget needs no data changes.
- The sticky-index and filter-before-slice design.

## What has to change

1. **Rewrite STEP 1** to parse `sitemap-stories.xml` instead of 228 HTML pages.
   Simpler and far cheaper: ~1 request instead of ~220.
2. **Drop the thumbnail and publish-timestamp hydration passes.** Both arrive in
   the sitemap. Keep only a description pass.
3. **Re-point everything**: `DOMAIN`, brand colour (United red/gold, not
   `#A71930`), `ARTICLE_INDEX_URL`, a new GA4 property.
4. **Replace `CATEGORY_SLUGS`.** Audited starting list for atlutd.com:
   `archive`, `behind-the-stripes`, `competitions`, `index`, `latest`,
   `longform`, `match-recaps`, `players`, `topics`, `transfer-tracker`.
   Verified: 0 real article slugs collide with these.
5. **Drop `EXCLUDED_SECTIONS` entirely.** There is no Spanish-language section
   (`/es`, `/es/news`, `/noticias` all 404; 0 Spanish slugs; all 100 articles
   tagged `<news:language>en`). The German-filter problem does not exist here.
6. **Lower `RECENT_COUNT`** from 300 to match the real pool, or leave it — it
   slices harmlessly when the pool is smaller.
7. **Keep both attribute orders in the meta extractors.** atlutd.com emits
   `<meta content="..." property="og:image">`, the reverse of the NFL CMS. The
   Falcons extractors already try both orders, so they survive — but this would
   silently break a naive rewrite.

One more difference: prefer the sitemap's `<image:loc>` over the article page's
`og:image`. Measured: the sitemap image is a true 16:9 **1280x720** (~115KB),
while `og:image` is only **400x225**. (Correction to an earlier draft of this
note: despite being named `t_editorial_landscape_3_4_desktop`, that `og:image`
is also 16:9, not a 3:4 crop — it is simply much smaller.)

## Effort

Roughly a half-day. The widget is a find-and-replace plus a colour change; the
workflow's scrape step is a genuine rewrite, but a shorter and simpler one than
what it replaces.
