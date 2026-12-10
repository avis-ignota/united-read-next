# Read Next Article — Atlanta United

A lightweight "Read Next Article" card that floats in after a reader scrolls. It
figures out which article the visitor is on, finds the chronologically adjacent
article, and surfaces its title + thumbnail. No search platform, no server — just
a GitHub repo, a scheduled workflow, and one HTML block on your article template.

Ported from the Philadelphia Eagles / Atlanta Falcons build. The widget is
near-identical; the index builder is a rewrite, because atlutd.com runs MLS's
D3 platform rather than the shared NFL club CMS. See `FEASIBILITY.md` for the
investigation behind every choice here.

---

## This Deployment

| Setting | Value |
|---|---|
| `DOMAIN` | `https://www.atlutd.com` |
| Source | `/sitemap-stories.xml` (Google News sitemap) |
| `--rn-brand` | `#A01E2D` — United red, from the site's own `--theme-backgroundhovercolor` |
| `ARTICLE_INDEX_URL` | `https://avis-ignota.github.io/united-read-next/articles-recent.json` |
| `CATEGORY_SLUGS` | 10 audited hub/series slugs, identical in both files |
| `LANG_ALLOW` | `en` |
| `GA4_ID` | `G-XXXXXXXXXX` — **placeholder, still to set** |

The card is anchored **bottom-left** with no border, matching the Falcons build.

---

## How It Works

1. A GitHub Actions workflow fetches **one** URL — `/sitemap-stories.xml` — a
   Google News sitemap that carries, per article, the URL, title, exact
   publication timestamp and a pre-cropped 16:9 image (1280x720).
2. It fetches each article page only for `og:description`, the one field the
   sitemap doesn't provide.
3. It commits `articles.json` / `articles-recent.json`, served over GitHub Pages.
4. You paste `read-next.template.html` into your CMS article template once. On
   each article the widget reads `window.location.pathname`, finds that article
   in the index, sorts by timestamp, and floats in the next article after the
   reader scrolls past a threshold.

### Why this differs from the Falcons workflow

The Falcons version scrapes 228 monthly HTML sitemaps and then fetches every
article page for its thumbnail, description and exact timestamp. atlutd.com has
no such HTML sitemap (`/sitemap/html/articles/2026/11` → 404), but its Google
News sitemap hands over three of those four fields directly. Net effect:

| | Falcons | United |
|---|---|---|
| Sitemap requests per full run | ~228 | **1** |
| Article fetches for thumbnails | up to 1500 | **0** |
| Article fetches for timestamps | up to 400 | **0** |
| Article fetches for descriptions | up to 500 | up to 300 |
| Thumbnail refresh on edit | 5 newest re-fetched each run | **all, free** |

Titles, timestamps and thumbnails are re-read from the sitemap on every run, so
CMS title edits and thumbnail swaps are picked up at no request cost — the
Falcons build needed a special `RESCRAPE_LATEST` pass for that.

### The one real limitation: index depth

`sitemap-stories.xml` holds **100 entries** (currently 2026-08-27 → 2026-12-10)
and there is no crawlable archive behind it — `/news/archive/` renders
client-side and ignores `?page=` and `?year=` entirely.

`articles.json` is **sticky**, so the index grows as new articles appear rather
than being capped at 100. At the measured cadence of **0.95 articles/day** it
gains ~29/month. Nothing is ever missed in the meantime: 100 entries at that
rate is a **105-day buffer**, so three runs a day have an enormous margin.

For context, this matters less than it sounds — the Falcons index holds 15,854
articles but the widget only ever reads the newest 300, so 98% of that archive
never surfaces.

---

## Setup

### Step 1 — Pages
**Settings → Pages** → deploy from `main`. Note that Pages on a **private** repo
requires a paid plan, and a Pages site built from a private repo is still
publicly readable. Make the repo public, or upgrade.

### Step 2 — First run
**Actions → Build Article Index → Run workflow.** There is no `FULL_SCAN` here:
there is only one sitemap, so every run already covers the whole window.

After it completes the index lives at:
```
https://avis-ignota.github.io/united-read-next/articles.json
https://avis-ignota.github.io/united-read-next/articles-recent.json   <- what the widget loads
```

### Step 3 — Set the GA4 ID
Put your Measurement ID in `read-next.template.html` (STEP 0). Until then the
GA4 block self-disables — the widget still works, it just reports nothing.
Register `from_article`, `to_article` and `to_url` as event-scoped **Custom
Dimensions** in GA4 to report on them.

### Step 4 — Paste the widget
Drop the whole `read-next.template.html` block into your CMS article template
**once**. It reads the URL at runtime, so there is nothing per-article to
maintain.

---

## Consent

atlutd.com serves **CookiePro** (`cookie-cdn.cookiepro.com`), which is
OneTrust's product: same `OptanonConsent` cookie, same `OptanonWrapper`
callback. So `rnHasRealConsent()` works unchanged — it requires both
`interactionCount > 0` and `C0002:1` before `gtag.js` is injected. Confirm
`C0002` is genuinely your Performance Cookies category in the CookiePro admin;
custom templates can renumber it.

The site also loads OneTrust's `OtAutoBlock.js`. That is harmless here, since
the widget only injects GA4 *after* consent is real.

---

## URL structure

Individual articles are **flat**: `/news/<slug>`. Only hubs and series nest
(`/news/behind-the-stripes/<slug>`, `/news/longform/<slug>`). The indexer drops
anything with more than one path segment after `/news/`, so a newly added series
needs no code change, and `CATEGORY_SLUGS` is a second line of defence.

Verified on the live site: of 100 real articles, 0 are nested and 0 slugs
collide with a hub name.

---

## Language filtering

`LANG_ALLOW` is checked against `<news:language>` in the sitemap — an exact CMS
field, not a heuristic. atlutd.com publishes only English today (`/es`,
`/es/news` and `/noticias` all 404), so this is a no-op guard that costs nothing
and will keep a future Spanish desk out of an English reader's feed
automatically.

This is the counterpart to the Falcons build's `EXCLUDED_SECTIONS`, which had to
key off `articleSection:"Germany"` because that CMS tagged its German pages
`lang="en-US"`.

---

## Thumbnails

The sitemap's `<image:loc>` is a true 16:9 **1280x720** JPEG (~115KB). The
article page's `og:image` is only 400x225 — despite being named
`t_editorial_landscape_3_4_desktop`, it is also 16:9, not 3:4. The sitemap image
is used because it arrives free and is crisp on retina. Only one image ever
loads per pageview (the single card), and the card appears after 35% scroll, so
it is never blocking.

---

## Knobs

```js
var SCROLL_TRIGGER = 0.35;     // reveal after this % of the article is scrolled
var SHORT_PAGE_MS  = 4000;     // articles too short to scroll reveal after this dwell
var READ_DIRECTION = 'older';  // 'older' = keep reading down the feed; 'newer' = toward the latest
var GA4_ENABLED    = true;
```

The card shows once per article per session — once a reader dismisses it (x), it
stays hidden for the rest of that session (`sessionStorage`).

If the current article isn't in the index yet, the widget surfaces the newest
other article instead.
