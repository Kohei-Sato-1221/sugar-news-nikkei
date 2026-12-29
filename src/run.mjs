// 毎朝の処理: Market Speed の日経テレコンから朝刊を取得 → 整形 → 要約 → ページ生成 → sugar-news-article に push
//   node src/run.mjs [--date YYYY-MM-DD] [--skip-fetch] [--no-push]
//
// 書き出し先は sugar-news-article（環境変数 NEWS_ARTICLE_DIR で変えられる）
//   nikkei/index.html・nikkei/feed.xml   公開（見出しと要約だけ）。これだけを commit・push する
//   nikkei/local/                        Git に入れない。本文入りの HTML と原文データ（data/<date>/）
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseList, parseBodies } from './parse.mjs';
import { summarize } from './summarize.mjs';
import { build } from './build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MSCTL = path.join(ROOT, 'ax', 'msctl');
const EXCLUDE_SECTIONS = ['企業・人事', 'スポーツ', '文化'];

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name) => args.includes(name);

const jstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const date = opt('--date') ?? jstToday();
const ARTICLE_REPO = process.env.NEWS_ARTICLE_DIR ?? path.join(os.homedir(), 'Workspace', 'sugar-news-article');
const PUBLIC_DIR = path.join(ARTICLE_REPO, 'nikkei');
const LOCAL_DIR = path.join(PUBLIC_DIR, 'local');
const DATA_DIR = path.join(LOCAL_DIR, 'data');
const PUBLIC_URL = process.env.NIKKEI_PUBLIC_URL ?? 'https://kohei-sato-1221.github.io/sugar-news-article/nikkei/';
const dayDir = path.join(DATA_DIR, date);

const log = (...m) => console.log(`[${new Date().toISOString()}]`, ...m);
const ms = (...a) => execFileSync(MSCTL, a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

async function fetchPaper() {
  ms('open'); // Market Speed を起動し、日経テレコンの画面まで開く
  ms('link', 'きょうの新聞');
  const [, m, d] = date.split('-').map(Number);
  const labels = [`${m}/${d}`, `${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`];
  let ok = false;
  for (const l of labels) { try { ms('link', l); ok = true; break; } catch {} }
  if (!ok) throw new Error(`日付 ${date} のリンクが見つからない（休刊日か、まだ配信されていない可能性）`);
  try { ms('link', '日本経済新聞朝刊'); } catch {}
  const list = ms('text');
  if (!list.includes('日本経済新聞　朝刊') || !list.includes(`${date.replaceAll('-', '/')}`)) throw new Error('見出し一覧の日付が一致しない');
  const sections = parseSectionsFromChecks(ms('checks'));
  for (const s of sections) ms('check', s, EXCLUDE_SECTIONS.includes(s) ? '0' : '1');
  ms('button', '本文を表示');
  const body = ms('text');
  await fs.mkdir(dayDir, { recursive: true });
  await fs.writeFile(path.join(dayDir, 'list.txt'), list);
  await fs.writeFile(path.join(dayDir, 'body.txt'), body);
  try { ms('link', '一覧に戻る'); } catch {}
}

function parseSectionsFromChecks(out) {
  return out.split('\n').map((l) => l.split('\t')[1]).filter(Boolean);
}

async function main() {
  log('date', date);
  if (!flag('--skip-fetch')) {
    await fetchPaper();
    log('fetched');
  }
  const list = await fs.readFile(path.join(dayDir, 'list.txt'), 'utf8');
  const bodyText = await fs.readFile(path.join(dayDir, 'body.txt'), 'utf8');
  const sectionOf = parseList(list);
  const articles = parseBodies(bodyText)
    .filter((a) => a.date === date)
    .map((a) => ({ ...a, section: sectionOf.get(a.title) ?? 'その他', id: 'a' + crypto.createHash('sha1').update(`${date}|${a.title}`).digest('hex').slice(0, 10) }))
    .filter((a) => !EXCLUDE_SECTIONS.includes(a.section));
  if (articles.length === 0) throw new Error('記事が 0 本');
  await fs.writeFile(path.join(dayDir, 'articles.json'), JSON.stringify(articles, null, 1));
  log('articles', articles.length);

  const sums = await summarize(articles, path.join(dayDir, 'summaries.json'));
  log('summaries', Object.keys(sums).length, 'excluded', articles.filter((a) => sums[a.id]?.exclude).length);

  const out = await build({ dataDir: DATA_DIR, publicDir: PUBLIC_DIR, localDir: LOCAL_DIR, publicUrl: PUBLIC_URL });

  if (!flag('--no-push')) {
    const git = (...a) => execFileSync('git', a, { cwd: ARTICLE_REPO, encoding: 'utf8' });
    const files = ['nikkei/index.html', 'nikkei/feed.xml'];
    git('add', ...files);
    if (git('status', '--porcelain', ...files).trim()) {
      git('commit', '-m', `Update Nikkei digest ${date}`, '--', ...files);
      git('pull', '--rebase', '--autostash', 'origin', 'main');
      git('push', 'origin', 'HEAD:main');
      log('pushed');
    } else log('no changes');
  }
  log('local', out.latest ?? out.localIndex);
}

main().catch((e) => { console.error(e); process.exit(1); });
