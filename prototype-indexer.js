// Prototype: proves an Atlanta United article index can be built from
// atlutd.com's XML sitemaps. Output schema matches the Falcons project's
// articles.json so read-next.template.html needs no shape changes.
const https = require('https');
const fs = require('fs');

const DOMAIN = 'https://www.atlutd.com';

function get(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        return get(res.headers.location).then(resolve).catch(reject);
      }
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => resolve(d));
    });
    req.on('error', reject);
    req.setTimeout(20000, () => { req.destroy(); reject(new Error('timeout')); });
  });
}

const slugOf = u => { const m = u.match(/\/news\/([^/?#]+)/); return m ? m[1].toLowerCase() : ''; };
const decode = s => String(s).replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'")
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#xA0;|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// atlutd.com emits <meta content="..." property="og:x"> (attribute order
// REVERSED vs the NFL CMS), so every extractor must try both orders.
function meta(html, key) {
  const a = html.match(new RegExp('<meta[^>]+(?:property|name)="' + key + '"[^>]+content="([^"]*)"'));
  if (a) return a[1];
  const b = html.match(new RegExp('<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="' + key + '"'));
  return b ? b[1] : '';
}
const published = html => (html.match(/"datePublished"\s*:\s*"([^"]+)"/) || [,''])[1];

async function main() {
  const articles = new Map();

  // ---- Source 1: Google News sitemap — title + exact timestamp + 16:9 image,
  // all in ONE request. No per-article fetch needed for these fields.
  const stories = await get(`${DOMAIN}/sitemap-stories.xml`);
  let m, n = 0;
  const re = /<url>([\s\S]*?)<\/url>/g;
  while ((m = re.exec(stories)) !== null) {
    const b = m[1];
    const url = (b.match(/<loc>([^<]+)<\/loc>/) || [,''])[1].trim();
    if (!/\/news\//.test(url)) continue;
    const pub = (b.match(/<news:publication_date>([^<]+)</) || [,''])[1].trim();
    const title = decode((b.match(/<news:title>([^<]*)</) || [,''])[1]);
    const img = (b.match(/<image:loc>([^<]+)</) || [,''])[1].trim();
    articles.set(url, {
      title, url, slug: slugOf(url),
      date: pub.slice(0, 10), thumb: img, desc: '', published: pub, sections: [],
      src: 'stories',
    });
    n++;
  }
  console.log(`stories sitemap: ${n} articles (title + exact timestamp + 16:9 thumb, 1 request)`);

  // ---- Source 2: main sitemap — more /news/ URLs, but NO dates or titles.
  const main = await get(`${DOMAIN}/sitemap.xml`);
  let extra = 0;
  const locs = [...main.matchAll(/<loc>([^<]*\/news\/[^<]*)<\/loc>/g)].map(x => x[1].trim());
  for (const url of locs) {
    if (articles.has(url)) continue;
    articles.set(url, { title: '', url, slug: slugOf(url), date: '', thumb: '', desc: '', published: '', sections: [], src: 'sitemap' });
    extra++;
  }
  console.log(`main sitemap:    ${extra} additional article URLs (no date/title — must hydrate)`);
  console.log(`union:           ${articles.size}`);

  // ---- Hydrate: fill title/date/desc/thumb for anything missing.
  const need = [...articles.values()].filter(a => !a.published || !a.desc || !a.title);
  console.log(`\nhydrating ${need.length} articles...`);
  let ok = 0, fail = 0;
  for (let i = 0; i < need.length; i += 5) {
    await Promise.all(need.slice(i, i + 5).map(async a => {
      try {
        const html = await get(a.url);
        const p = published(html);
        if (p) { a.published = p; a.date = p.slice(0, 10); }
        const d = meta(html, 'og:description'); if (d) a.desc = decode(d);
        if (!a.title) { const t = meta(html, 'og:title'); if (t) a.title = decode(t); }
        if (!a.thumb) { const im = meta(html, 'og:image'); if (im) a.thumb = im; }
        const kw = html.match(/"keywords"\s*:\s*\[([^\]]*)\]/);
        if (kw) a.sections = kw[1].split(',').map(s => s.replace(/^\s*"|"\s*$/g, '').trim()).filter(Boolean);
        ok++;
      } catch (e) { fail++; }
    }));
    await new Promise(r => setTimeout(r, 200));
    if (i % 50 === 0) process.stdout.write(`  ${i}/${need.length}\r`);
  }
  console.log(`  hydrated ok=${ok} fail=${fail}            `);

  const arr = [...articles.values()]
    .filter(a => a.published)
    .sort((x, y) => (y.published || '').localeCompare(x.published || ''));
  fs.writeFileSync('proto-articles.json', JSON.stringify(arr, null, 1));
  console.log(`\nwrote proto-articles.json — ${arr.length} dated articles`);
  if (arr.length) console.log(`span: ${arr[arr.length-1].published.slice(0,10)} -> ${arr[0].published.slice(0,10)}`);
}
main().catch(e => { console.error(e); process.exit(1); });
