// local/data/<date>/articles.json と summaries.json から、2 種類のページを作る。
//
//   docs/（公開。public リポジトリの GitHub Pages）
//     見出しと Claude の要約だけ。「本文を読む」は private リポジトリ（sugar-news-nikkei-private）の
//     Markdown を GitHub で開くリンク。GitHub にログインしたこうへいにしか見えない
//   local/（private リポジトリの clone。public には入れない）
//     <date>/<id>.md・<date>/README.md・README.md: GitHub で読む本文（Markdown）
//     <date>/<id>.html・<date>/index.html・index.html: Mac のブラウザで file:// のまま読む本文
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
article.one{padding:20px}h2.title{font-size:22px;line-height:1.5;margin:4px 0 12px}
.text{margin-top:16px;padding-top:16px;border-top:1px dashed var(--line);white-space:pre-wrap;font-size:16.5px;line-height:1.9}
.btn{display:inline-block;margin-top:12px;padding:10px 18px;border-radius:8px;background:var(--accent);color:#fff;text-decoration:none;font-weight:700}
nav.pager{display:flex;justify-content:space-between;gap:12px;margin-top:16px;font-size:13px}nav.pager a{max-width:48%}
nav.days{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}nav.days a{font-size:13px;background:var(--chip);color:inherit;text-decoration:none;padding:2px 10px;border-radius:999px}
.note{color:var(--muted);font-size:12px;margin:8px 0 0}
a{color:var(--accent)}
`;

// 本文の Markdown: 1 行 1 段落なので、段落のあいだを空行にする。行頭の記号が見出しや箇条書きにならないようにエスケープする
const mdText = (s) => String(s ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
  .map((l) => l.replace(/^([#>*+\-=|]|\d+[.)])/, '\\$1')).join('\n\n');
const mdInline = (s) => String(s ?? '').replace(/([\\`*_\[\]<>|])/g, '\\$1');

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

// 1 日の記事を面ごとに並べた順（前後の記事へのリンクに使う）
const ordered = (items) => [...groupBySection(items)].flatMap(([, list]) => list);

// 記事 1 本のページの共通部分。extra に本文（ローカル）か「Mac で本文を読む」（公開）を入れる
function articlePage({ a, date, home, dayHref, prev, next, extra }) {
  const pager = `<nav class="pager">${prev ? `<a href="${prev.href}">← ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="${next.href}">${esc(next.title)} →</a>` : '<span></span>'}</nav>`;
  const body = `<header class="site"><h1><a href="${home}">${SITE_TITLE}</a></h1><a class="sub" href="${dayHref}">${jpDate(date)} 朝刊の一覧</a></header>
<article class="one">
<div class="meta">${esc(a.section)}・${a.page}ページ・${a.chars}字</div>
<h2 class="title">${esc(a.title)}</h2>
<p class="sum">${esc(a.summary)}</p>
${extra}
</article>
${pager}`;
  return page({ title: `${a.title} | ${SITE_TITLE}`, body });
}

// 日ごとの見出し一覧（各見出しは記事 1 本のページへ）
const listCard = (href) => (a) => `<article><h4><a href="${href(a)}">${esc(a.title)}</a></h4><p class="sum">${esc(a.summary)}</p></article>`;

// publicDir: docs、localDir: local、publicUrl: GitHub Pages の URL
// privateUrl: private リポジトリのファイル表示の URL（https://github.com/<owner>/<repo>/blob/main）
export async function build({ dataDir, publicDir, localDir, publicUrl, privateUrl }) {
  const days = await loadDays(dataDir);
  const localUrl = pathToFileURL(localDir).href; // file:///Users/.../sugar-news-nikkei/local
  const pub = publicUrl.replace(/\/$/, '');
  const priv = privateUrl.replace(/\/$/, '');
  const textUrl = (date, id) => `${priv}/${date}/${id}.md`;
  await fs.mkdir(localDir, { recursive: true });

  // --- MacBook の中だけのページ（本文入り）: local/<date>/index.html（一覧）・local/<date>/<id>.html（記事 1 本） ---
  const localNav = (prefix) => `<nav class="days">${days.map((d) => `<a href="${prefix}${d.date}/index.html">${jpDate(d.date)}</a>`).join('')}</nav>`;
  for (const day of days) {
    const dir = path.join(localDir, day.date);
    await fs.rm(dir, { recursive: true, force: true });
    await fs.mkdir(dir, { recursive: true });
    const list = ordered(day.items);
    for (const [i, a] of list.entries()) {
      const link = (x) => x && { href: `${x.id}.html`, title: x.title };
      const html = articlePage({ a, date: day.date, home: '../index.html', dayHref: 'index.html', prev: link(list[i - 1]), next: link(list[i + 1]), extra: `<div class="text">${esc(a.body)}</div>` });
      await fs.writeFile(path.join(dir, `${a.id}.html`), html);
      const mdLink = (x, arrow) => (x ? (arrow === '←' ? `[← ${mdInline(x.title)}](${x.id}.md)` : `[${mdInline(x.title)} →](${x.id}.md)`) : '');
      const md = `[${jpDate(day.date)} 朝刊の一覧](README.md)\n\n# ${mdInline(a.title)}\n\n${esc(a.section)}・${a.page}ページ・${a.chars}字\n\n> ${mdInline(a.summary)}\n\n---\n\n${mdText(a.body)}\n\n---\n\n${[mdLink(list[i - 1], '←'), mdLink(list[i + 1], '→')].filter(Boolean).join(' ・ ')}\n`;
      await fs.writeFile(path.join(dir, `${a.id}.md`), md);
    }
    const mdList = [...groupBySection(day.items)].map(([sec, xs]) => `## ${sec}\n\n${xs.map((a) => `- [${mdInline(a.title)}](${a.id}.md)`).join('\n')}`).join('\n\n');
    await fs.writeFile(path.join(dir, 'README.md'), `[一覧に戻る](../README.md)\n\n# ${jpDate(day.date)} 朝刊・${day.items.length}本\n\n${mdList}\n`);
    const body = `<header class="site"><h1><a href="../index.html">${SITE_TITLE}</a></h1><span class="sub">${jpDate(day.date)} 朝刊・${day.items.length}本</span></header>${localNav('../')}
${sectionsHtml(day.items, listCard((a) => `${a.id}.html`))}`;
    await fs.writeFile(path.join(dir, 'index.html'), page({ title: `${jpDate(day.date)} 朝刊 | ${SITE_TITLE}`, body }));
    await fs.rm(path.join(localDir, `${day.date}.html`), { force: true }); // 以前の 1 日 1 ページの形式
  }
  const localIndex = days.length
    ? `<header class="site"><h1>${SITE_TITLE}</h1><a class="sub" href="${pub}/">公開ページ</a></header>${localNav('')}`
    : `<header class="site"><h1>${SITE_TITLE}</h1></header><p>まだ記事がありません。</p>`;
  // 最新の日の一覧に飛ぶ（ブックマークは index.html 1 つでよい）
  const redirect = days.length ? `<meta http-equiv="refresh" content="0; url=${days[0].date}/index.html">` : '';
  await fs.writeFile(path.join(localDir, 'index.html'), page({ title: SITE_TITLE, body: localIndex, head: redirect }));
  await fs.writeFile(path.join(localDir, 'README.md'), `# ${SITE_TITLE}（本文・private）\n\n日経朝刊の本文。こうへい個人で読むためのもので、**このリポジトリは public にしない・人を招待しない**。\n\n${days.map((d) => `- [${jpDate(d.date)} 朝刊・${d.items.length}本](${d.date}/README.md)`).join('\n')}\n`);

  // --- 公開ページ（見出しと要約だけ。本文は入れない） ---
  //   docs/a/<date>/<id>.html  記事 1 本（RSS のリンク先）。「本文を読む」で private リポジトリの <date>/<id>.md
  //   docs/d/<date>.html       日ごとの見出し一覧。docs/index.html は最新の日の一覧
  const NOTE = `<p class="note">見出しと要約だけを載せています。「本文を読む」は private リポジトリへのリンクで、GitHub にログインしたこうへいにしか開けません。</p>`;
  const recent = days.slice(0, PUBLIC_DAYS);
  const publicNav = (prefix) => `<nav class="days">${recent.map((d) => `<a href="${prefix}d/${d.date}.html">${jpDate(d.date)}</a>`).join('')}</nav>`;
  const feedLink = (href) => `<link rel="alternate" type="application/rss+xml" title="${SITE_TITLE}" href="${href}">\n`;
  await fs.rm(path.join(publicDir, 'a'), { recursive: true, force: true });
  await fs.mkdir(path.join(publicDir, 'd'), { recursive: true });
  for (const d of days) {
    const dir = path.join(publicDir, 'a', d.date);
    await fs.mkdir(dir, { recursive: true });
    const list = ordered(d.items);
    for (const [i, a] of list.entries()) {
      const link = (x) => x && { href: `${x.id}.html`, title: x.title };
      const extra = `<p><a class="btn" href="${textUrl(d.date, a.id)}">本文を読む（GitHub）</a></p>${NOTE}`;
      await fs.writeFile(path.join(dir, `${a.id}.html`), articlePage({ a, date: d.date, home: '../../', dayHref: `../../d/${d.date}.html`, prev: link(list[i - 1]), next: link(list[i + 1]), extra }));
    }
  }
  const dayHtml = (d, prefix) => `<h2 class="day">${jpDate(d.date)} 朝刊・${d.items.length}本</h2>\n${sectionsHtml(d.items, listCard((a) => `${prefix}a/${d.date}/${a.id}.html`))}`;
  for (const d of days) {
    const body = `<header class="site"><h1><a href="../">${SITE_TITLE}</a></h1><a class="sub" href="../feed.xml">RSS</a></header>${publicNav('../')}${dayHtml(d, '../')}`;
    await fs.writeFile(path.join(publicDir, 'd', `${d.date}.html`), page({ title: `${jpDate(d.date)} 朝刊 | ${SITE_TITLE}`, body, head: feedLink('../feed.xml') }));
  }
  const publicBody = `<header class="site"><h1>${SITE_TITLE}</h1><a class="sub" href="feed.xml">RSS</a></header>${publicNav('')}${recent[0] ? dayHtml(recent[0], '') : '<p>まだ記事がありません。</p>'}`;
  await fs.writeFile(path.join(publicDir, 'index.html'), page({ title: SITE_TITLE, body: publicBody, head: feedLink('feed.xml') }));

  // RSS 2.0。<link>（リーダーの「Visit website」）は公開の記事 1 本のページ。そこから Mac の本文ページへ
  const items = days.slice(0, FEED_DAYS).flatMap((d) => ordered(d.items).map((a, i) => ({ ...a, date: d.date, order: i })));
  // 記事の中身: 要約と、本文へのリンク（private リポジトリ）・公開の記事ページ
  const feedBody = (a) =>
    `<p>${esc(a.summary)}</p><p><a href="${textUrl(a.date, a.id)}">本文を読む（GitHub）</a> ・ <a href="${pub}/a/${a.date}/${a.id}.html">記事のページ</a></p>`.replaceAll(']]>', ']]&gt;');
  const rfc = (d, i) => new Date(new Date(`${d}T06:00:00+09:00`).getTime() - i * 60000).toUTCString();
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${SITE_TITLE}</title><link>${pub}/</link><description>日経朝刊の見出しと要約（本文は private リポジトリ）</description><language>ja</language>
${items.map((a) => `<item><title>${esc(a.title)}</title><link>${pub}/a/${a.date}/${a.id}.html</link><guid isPermaLink="true">${pub}/a/${a.date}/${a.id}.html</guid><pubDate>${rfc(a.date, a.order)}</pubDate><category>${esc(a.section)}</category><description><![CDATA[${feedBody(a)}]]></description></item>`).join('\n')}
</channel></rss>
`;
  await fs.writeFile(path.join(publicDir, 'feed.xml'), rss);
  await fs.writeFile(path.join(publicDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  await fs.writeFile(path.join(publicDir, '.nojekyll'), '');
  console.log(`[build] ${days.length} days, feed ${items.length} items`);
  return { localDir: localUrl, localIndex: `${localUrl}/index.html`, latest: days[0] ? `${localUrl}/${days[0].date}/index.html` : null };
}
