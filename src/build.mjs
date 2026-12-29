// data/<date>/articles.json と summaries.json から、docs/ に静的サイトと RSS を生成する。
// 見出し・要約は平文。本文は日ごとにまとめて AES-256-GCM（鍵は PBKDF2-SHA256 でパスワードから導出）で暗号化する。
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ITER = 310000;
const SITE_TITLE = process.env.SITE_TITLE ?? 'Morning Paper';
const FEED_DAYS = 7;
const INDEX_DAYS = 14;
const TEMPLATE_VERSION = 2; // ページのテンプレートを変えたら上げる（日ごとのページを作り直すため）

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function encrypt(plaintext, password) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(password, salt, ITER, 32, 'sha256');
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plaintext, 'utf8'), c.final(), c.getAuthTag()]);
  return { salt: salt.toString('base64'), iv: iv.toString('base64'), ct: ct.toString('base64'), iter: ITER };
}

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
.body{margin-top:12px;padding-top:12px;border-top:1px dashed var(--line);white-space:pre-wrap;font-size:15.5px;display:none}
.unlocked .body{display:block}
details.toggle{margin-top:8px}details.toggle summary{cursor:pointer;color:var(--accent);font-size:13px}
.lock{position:sticky;top:0;z-index:5;background:var(--bg);padding:10px 0;border-bottom:1px solid var(--line);display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.lock input[type=password]{flex:1;min-width:160px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--fg);font-size:16px}
.lock button{padding:8px 14px;border:0;border-radius:8px;background:var(--accent);color:#fff;font-size:15px}
.lock .msg{color:var(--muted);font-size:13px;width:100%}.unlocked .lock{display:none}
nav.days{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}nav.days a{font-size:13px;background:var(--chip);color:inherit;text-decoration:none;padding:2px 10px;border-radius:999px}
a{color:var(--accent)}
`;

const DECRYPT_JS = `
(function(){
  const blob = JSON.parse(document.getElementById('enc').textContent);
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const KEY = 'mp-pass';
  async function tryUnlock(pass, remember) {
    try {
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
      const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(blob.salt), iterations: blob.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(blob.iv) }, key, b64(blob.ct));
      const bodies = JSON.parse(new TextDecoder().decode(pt));
      for (const [id, body] of Object.entries(bodies)) {
        const el = document.querySelector('[data-body="' + id + '"]');
        if (el) el.textContent = body;
      }
      document.body.classList.add('unlocked');
      if (remember) { try { localStorage.setItem(KEY, pass); } catch (e) {} }
      return true;
    } catch (e) { return false; }
  }
  const form = document.getElementById('unlock');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const msg = form.querySelector('.msg');
    msg.textContent = '復号しています…';
    const ok = await tryUnlock(form.pass.value, form.remember.checked);
    msg.textContent = ok ? '' : 'パスワードが違います';
  });
  let saved = null; try { saved = localStorage.getItem(KEY); } catch (e) {}
  if (saved) tryUnlock(saved, false).then((ok) => { if (!ok) { try { localStorage.removeItem(KEY); } catch (e) {} } });
})();
`;

function page({ title, body, extraHead = '' }) {
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive"><title>${esc(title)}</title>
<link rel="alternate" type="application/rss+xml" title="${esc(SITE_TITLE)}" href="../feed.xml">
<style>${CSS}</style>${extraHead}</head>
<body><div class="wrap">${body}</div></body></html>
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

function articleCard(a, { withBody, link }) {
  const head = link ? `<a href="${link}">${esc(a.title)}</a>` : esc(a.title);
  return `<article id="${a.id}">
<h4>${head}</h4>
<div class="meta">${esc(a.section)}・${a.page}ページ・${a.chars}字</div>
<p class="sum">${esc(a.summary)}</p>
${withBody ? `<div class="body" data-body="${a.id}"></div>` : ''}
</article>`;
}

async function loadDays(dataDir) {
  const days = [];
  for (const d of (await fs.readdir(dataDir)).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().reverse()) {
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

export async function build({ dataDir, outDir, password, baseUrl }) {
  if (!password) throw new Error('password is required');
  const days = await loadDays(dataDir);
  await fs.mkdir(path.join(outDir, 'd'), { recursive: true });

  // 日ごとのページ。中身が変わっていなければ作り直さない（暗号文の差分を出さないため）
  for (const day of days) {
    const file = path.join(outDir, 'd', `${day.date}.html`);
    const bodies = Object.fromEntries(day.items.map((a) => [a.id, a.body]));
    const hash = sha(TEMPLATE_VERSION + JSON.stringify(day.items.map((a) => [a.id, a.title, a.summary, a.body])));
    const old = await fs.readFile(file, 'utf8').catch(() => '');
    if (old.includes(`content-hash:${hash}`)) continue;
    const enc = encrypt(JSON.stringify(bodies), password);
    const sections = [...groupBySection(day.items)].map(([sec, items]) => `<h3 class="sec">${esc(sec)}</h3>\n${items.map((a) => articleCard(a, { withBody: true })).join('\n')}`).join('\n');
    const body = `<!-- content-hash:${hash} -->
<header class="site"><h1><a href="../">${esc(SITE_TITLE)}</a></h1><span class="sub">${jpDate(day.date)} 朝刊・${day.items.length}本</span></header>
<form id="unlock" class="lock"><input name="pass" type="password" placeholder="パスワードで本文を表示" autocomplete="current-password"><label class="sub"><input name="remember" type="checkbox" checked> この端末で記憶</label><button>表示</button><div class="msg"></div></form>
${sections}
<script type="application/json" id="enc">${JSON.stringify(enc)}</script>
<script>${DECRYPT_JS}</script>`;
    await fs.writeFile(file, page({ title: `${jpDate(day.date)} 朝刊 | ${SITE_TITLE}`, body }));
    console.log(`[build] wrote ${file}`);
  }

  // トップ: 直近の日の見出しと要約
  const recent = days.slice(0, INDEX_DAYS);
  const nav = `<nav class="days">${recent.map((d) => `<a href="d/${d.date}.html">${jpDate(d.date)}</a>`).join('')}</nav>`;
  const latest = recent[0];
  const latestHtml = latest
    ? `<h2 class="day">${jpDate(latest.date)} 朝刊</h2>` +
      [...groupBySection(latest.items)].map(([sec, items]) => `<h3 class="sec">${esc(sec)}</h3>\n${items.map((a) => articleCard(a, { withBody: false, link: `d/${latest.date}.html#${a.id}` })).join('\n')}`).join('\n')
    : '<p>まだ記事がありません。</p>';
  const indexBody = `<header class="site"><h1>${esc(SITE_TITLE)}</h1><a class="sub" href="feed.xml">RSS</a></header>${nav}${latestHtml}`;
  await fs.writeFile(path.join(outDir, 'index.html'), page({ title: SITE_TITLE, body: indexBody }).replace('href="../feed.xml"', 'href="feed.xml"'));

  // RSS 2.0
  const items = days.slice(0, FEED_DAYS).flatMap((d) => d.items.map((a, i) => ({ ...a, date: d.date, order: i })));
  const rfc = (d, i) => new Date(new Date(`${d}T06:00:00+09:00`).getTime() - i * 60000).toUTCString();
  const base = baseUrl.replace(/\/$/, '');
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${esc(SITE_TITLE)}</title><link>${base}/</link><description>朝刊の見出しと要約</description><language>ja</language>
${items.map((a) => `<item><title>${esc(a.title)}</title><link>${base}/d/${a.date}.html#${a.id}</link><guid isPermaLink="false">${a.id}</guid><pubDate>${rfc(a.date, a.order)}</pubDate><category>${esc(a.section)}</category><description>${esc(a.summary)}</description></item>`).join('\n')}
</channel></rss>
`;
  await fs.writeFile(path.join(outDir, 'feed.xml'), rss);
  await fs.writeFile(path.join(outDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  await fs.writeFile(path.join(outDir, '.nojekyll'), '');
  console.log(`[build] index + feed (${items.length} items)`);
}
