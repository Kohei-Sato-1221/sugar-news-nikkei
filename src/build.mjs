// local/data/<date>/articles.json と summaries.json から、2 種類のページを作る。
//
//   docs/index.html・docs/feed.xml（公開。GitHub Pages）
//     見出しと Claude の要約だけ。リンク先は MacBook の中の本文ページ（file://）
//   local/index.html・local/<date>.html（Git に入れない。MacBook の中だけ）
//     本文入りの静的 HTML。ブラウザで file:// のまま開ける（localhost のサーバーは要らない）
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SITE_TITLE = 'Sugar-Nikkei';
const FEED_DAYS = 7;
const PUBLIC_DAYS = 7;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const jpDate = (d) => `${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日（${WEEK[new Date(`${d}T12:00:00Z`).getUTCDay()]}）`;

const CSS = `
:root{--bg:#fbfaf7;--fg:#1f1f1f;--muted:#6b6b6b;--line:#e6e2da;--accent:#9b1c1c;--card:#fff;--chip:#f1ede6}
@media (prefers-color-scheme:dark){:root{--bg:#141414;--fg:#e9e7e3;--muted:#9a978f;--line:#2b2a28;--accent:#f08a8a;--card:#1c1b1a;--chip:#262523}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.75 -apple-system,BlinkMacSystemFont,"Hiragino Sans","Noto Sans JP",sans-serif}
.wrap{max-width:760px;margin:0 auto;padding:24px 16px 80px}
header.site{display:flex;align-items:baseline;justify-content:space-between;gap:12px;border-bottom:2px solid var(--fg);padding-bottom:8px;margin-bottom:20px}
header.site a{color:inherit;text-decoration:none}h1{font-size:22px;margin:0;letter-spacing:.02em}
.sub{color:var(--muted);font-size:13px}
h2.day{font-size:18px;margin:32px 0 8px}h3.sec{font-size:13px;color:var(--muted);margin:24px 0 4px;letter-spacing:.1em}
article{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin:10px 0}
article h4{margin:0 0 4px;font-size:17px;line-height:1.5}article h4 a{color:inherit;text-decoration:none}
.meta{color:var(--muted);font-size:12px}.sum{margin:6px 0 0;font-size:15px}
details.body{margin-top:8px}details.body summary{cursor:pointer;color:var(--accent);font-size:13px}
details.body div{margin-top:8px;padding-top:12px;border-top:1px dashed var(--line);white-space:pre-wrap;font-size:15.5px}
nav.days{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}nav.days a{font-size:13px;background:var(--chip);color:inherit;text-decoration:none;padding:2px 10px;border-radius:999px}
.note{color:var(--muted);font-size:12px;margin:8px 0 0}
a{color:var(--accent)}
`;

// ページ内の #<記事 ID> で開いたとき、その記事の本文を開いておく
const OPEN_HASH_JS = `
function openHash(){const el=document.getElementById(location.hash.slice(1));const d=el&&el.querySelector('details');if(d){d.open=true;el.scrollIntoView();}}
addEventListener('hashchange',openHash);openHash();
`;

// 公開ページ: https のページから file:// へのリンクはブラウザが必ず止める。そこで自前の URL スキーム
// nikkei-local://<date>#<記事 ID> でリンクし、Mac に登録したアプリ（tools/url-handler）が file:// のページを開く
const LOCAL_SCHEME = 'nikkei-local';

function page({ title, body, head = '', script = '' }) {
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive"><title>${esc(title)}</title>
${head}<style>${CSS}</style></head>
<body><div class="wrap">${body}</div>${script ? `<script>${script}</script>` : ''}</body></html>
`;
}

function groupBySection(items) {
  const out = new Map();
  for (const a of items) {
    if (!out.has(a.section)) out.set(a.section, []);
    out.get(a.section).push(a);
  }
  return out;
}

const sectionsHtml = (items, card) =>
  [...groupBySection(items)].map(([sec, list]) => `<h3 class="sec">${esc(sec)}</h3>\n${list.map(card).join('\n')}`).join('\n');

async function loadDays(dataDir) {
  const days = [];
  const names = await fs.readdir(dataDir).catch(() => []);
  for (const d of names.filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().reverse()) {
    try {
      const arts = JSON.parse(await fs.readFile(path.join(dataDir, d, 'articles.json'), 'utf8'));
      const sums = JSON.parse(await fs.readFile(path.join(dataDir, d, 'summaries.json'), 'utf8'));
      const items = arts
        .map((a) => ({ ...a, ...(sums[a.id] ?? { summary: '', exclude: false }) }))
        .filter((a) => !a.exclude);
      days.push({ date: d, items });
    } catch {}
  }
  return days;
}

// publicDir: docs、localDir: local、publicUrl: GitHub Pages の URL
export async function build({ dataDir, publicDir, localDir, publicUrl }) {
  const days = await loadDays(dataDir);
  const localUrl = pathToFileURL(localDir).href; // file:///Users/.../sugar-news-nikkei/local
  const pub = publicUrl.replace(/\/$/, '');
  await fs.mkdir(localDir, { recursive: true });

  // --- MacBook の中だけのページ（本文入り） ---
  const nav = (prefix) => `<nav class="days">${days.map((d) => `<a href="${prefix}${d.date}.html">${jpDate(d.date)}</a>`).join('')}</nav>`;
  for (const day of days) {
    const card = (a) => `<article id="${a.id}">
<h4><a href="#${a.id}">${esc(a.title)}</a></h4>
<div class="meta">${esc(a.section)}・${a.page}ページ・${a.chars}字</div>
<p class="sum">${esc(a.summary)}</p>
<details class="body"><summary>本文</summary><div>${esc(a.body)}</div></details>
</article>`;
    const body = `<header class="site"><h1><a href="index.html">${SITE_TITLE}</a></h1><span class="sub">${jpDate(day.date)} 朝刊・${day.items.length}本</span></header>
${sectionsHtml(day.items, card)}`;
    await fs.writeFile(path.join(localDir, `${day.date}.html`), page({ title: `${jpDate(day.date)} 朝刊 | ${SITE_TITLE}`, body, script: OPEN_HASH_JS }));
  }
  const localIndex = days.length
    ? `<header class="site"><h1>${SITE_TITLE}</h1><a class="sub" href="${pub}/">公開ページ</a></header>${nav('')}`
    : `<header class="site"><h1>${SITE_TITLE}</h1></header><p>まだ記事がありません。</p>`;
  // 最新の日に飛ぶ（ブックマークは index.html 1 つでよい）
  const redirect = days.length ? `<meta http-equiv="refresh" content="0; url=${days[0].date}.html">` : '';
  await fs.writeFile(path.join(localDir, 'index.html'), page({ title: SITE_TITLE, body: localIndex, head: redirect }));

  // --- 公開ページ（見出しと要約だけ。本文は入れない） ---
  // docs/d/<date>.html が日ごとのページ（RSS のリンク先）。docs/index.html は最新の日と日付の一覧
  const openUrl = (date, id) => `${LOCAL_SCHEME}://${date}#${id}`;
  const publicCard = (date) => (a) => `<article id="${a.id}">
<h4><a href="${openUrl(date, a.id)}">${esc(a.title)}</a></h4>
<div class="meta">${esc(a.section)}・${a.page}ページ・${a.chars}字・<a href="${openUrl(date, a.id)}">Mac で本文を読む</a></div>
<p class="sum">${esc(a.summary)}</p>
</article>`;
  const NOTE = `<p class="note">見出しと要約だけを載せています。見出しか「Mac で本文を読む」を押すと、こうへいの MacBook の中の本文ページが開きます（<code>${LOCAL_SCHEME}://</code> のリンク。初回はブラウザが「開きますか？」と聞きます）。</p>`;
  const dayHtml = (d) => `<h2 class="day">${jpDate(d.date)} 朝刊・${d.items.length}本</h2>\n${sectionsHtml(d.items, publicCard(d.date))}`;
  const recent = days.slice(0, PUBLIC_DAYS);
  const publicNav = (prefix) => `<nav class="days">${recent.map((d) => `<a href="${prefix}d/${d.date}.html">${jpDate(d.date)}</a>`).join('')}</nav>`;
  const feedLink = (href) => `<link rel="alternate" type="application/rss+xml" title="${SITE_TITLE}" href="${href}">\n`;
  await fs.mkdir(path.join(publicDir, 'd'), { recursive: true });
  for (const d of days) {
    const body = `<header class="site"><h1><a href="../">${SITE_TITLE}</a></h1><a class="sub" href="../feed.xml">RSS</a></header>${NOTE}${publicNav('../')}${dayHtml(d)}`;
    await fs.writeFile(path.join(publicDir, 'd', `${d.date}.html`), page({ title: `${jpDate(d.date)} 朝刊 | ${SITE_TITLE}`, body, head: feedLink('../feed.xml') }));
  }
  const publicBody = `<header class="site"><h1>${SITE_TITLE}</h1><a class="sub" href="feed.xml">RSS</a></header>${NOTE}${publicNav('')}${recent[0] ? dayHtml(recent[0]) : '<p>まだ記事がありません。</p>'}`;
  await fs.writeFile(path.join(publicDir, 'index.html'), page({ title: SITE_TITLE, body: publicBody, head: feedLink('feed.xml') }));

  // RSS 2.0。<link> は公開の日ごとのページ（そこから Mac の本文ページへ）
  const items = days.slice(0, FEED_DAYS).flatMap((d) => d.items.map((a, i) => ({ ...a, date: d.date, order: i })));
  // 記事の中身: 要約と、本文へのリンク（Mac の本文ページ）・公開の日ごとのページ。リーダーが
  // nikkei-local:// を消しても、https のほうから辿れる
  const feedBody = (a) =>
    `<p>${esc(a.summary)}</p><p><a href="${LOCAL_SCHEME}://${a.date}#${a.id}">Mac で本文を読む</a> ・ <a href="${pub}/d/${a.date}.html#${a.id}">${jpDate(a.date)} 朝刊のページ</a></p>`;
  const rfc = (d, i) => new Date(new Date(`${d}T06:00:00+09:00`).getTime() - i * 60000).toUTCString();
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${SITE_TITLE}</title><link>${pub}/</link><description>日経朝刊の見出しと要約（本文は MacBook の中）</description><language>ja</language>
${items.map((a) => `<item><title>${esc(a.title)}</title><link>${pub}/d/${a.date}.html#${a.id}</link><guid isPermaLink="false">${a.id}</guid><pubDate>${rfc(a.date, a.order)}</pubDate><category>${esc(a.section)}</category><description><![CDATA[${feedBody(a)}]]></description></item>`).join('\n')}
</channel></rss>
`;
  await fs.writeFile(path.join(publicDir, 'feed.xml'), rss);
  await fs.writeFile(path.join(publicDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  await fs.writeFile(path.join(publicDir, '.nojekyll'), '');
  console.log(`[build] ${days.length} days, feed ${items.length} items`);
  return { localIndex: `${localUrl}/index.html`, latest: days[0] ? `${localUrl}/${days[0].date}.html` : null };
}
