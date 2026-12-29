// 毎朝の処理: Market Speed の日経テレコンから朝刊を取得 → 整形 → 要約 → ページ生成 → push
//   node src/run.mjs [--date YYYY-MM-DD] [--skip-fetch] [--no-push]
//
// 書き出し先（このリポジトリの中）
//   docs/    公開（GitHub Pages）。見出しと要約だけ。これだけを commit・push する
//   local/   Git に入れない。本文入りの HTML と原文データ（local/data/<date>/）
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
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
const PUBLIC_DIR = path.join(ROOT, 'docs');
const LOCAL_DIR = path.join(ROOT, 'local');
const DATA_DIR = path.join(LOCAL_DIR, 'data');
const PUBLIC_URL = process.env.NIKKEI_PUBLIC_URL ?? 'https://kohei-sato-1221.github.io/sugar-news-nikkei/';
const PRIVATE_URL = process.env.NIKKEI_PRIVATE_URL ?? 'https://github.com/Kohei-Sato-1221/sugar-news-nikkei-private/blob/main';
const dayDir = path.join(DATA_DIR, date);

const log = (...m) => console.log(`[${new Date().toISOString()}]`, ...m);
const ms = (...a) => execFileSync(MSCTL, a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOGIN_WAIT_MIN = Number(process.env.LOGIN_WAIT_MIN ?? 15);

function notify(message) {
  try {
    execFileSync('osascript', ['-e', `display notification ${JSON.stringify(message)} with title "Sugar-Nikkei" sound name "Glass"`]);
  } catch {}
}

// Market Speed を起動し、日経テレコンの画面まで開く。
// ログインしていなければ Market Speed を前面に出して通知し、ログインされるまで待ってから続ける（人の操作はログインだけ）
async function openTelecon() {
  const deadline = Date.now() + LOGIN_WAIT_MIN * 60e3;
  let notified = false;
  let notifiedConsent = false;
  let openFailures = 0;
  for (;;) {
    try {
      ms('open');
      if (notified) notify('ログインを確認しました。朝刊の取得を続けます');
      return;
    } catch (e) {
      const err = String(e.stderr ?? e.message);
      if (err.includes('NOT_LOGGED_IN')) {
        if (!notified) {
          try { execFileSync('open', ['-a', '/Applications/MARKETSPEED.app']); } catch {}
          notify(`Market Speed にログインしてください（${LOGIN_WAIT_MIN} 分待ちます）`);
          log(`WAITING_FOR_LOGIN: Market Speed にログインしてください（最大 ${LOGIN_WAIT_MIN} 分待つ）`);
          notified = true;
        }
      } else if (err.includes('NEEDS_CONSENT')) {
        // 規約への同意は本人がする（自動では押さない）。通知して、同意されるまで待つ
        if (!notifiedConsent) {
          try { execFileSync('open', ['-a', '/Applications/MARKETSPEED.app']); } catch {}
          notify('日経テレコンの「ご利用許諾条項」を確認して、同意するなら Market Speed で「同意する」を押してください');
          log(`WAITING_FOR_CONSENT: 日経テレコンのご利用許諾条項の同意画面が出ている（最大 ${LOGIN_WAIT_MIN} 分待つ）`);
          notifiedConsent = true;
        }
      } else if ((err.includes('画面が開かない') || err.includes('ボタンが見つからない')) && ++openFailures < 4) {
        log('日経テレコンの画面がまだ開かない。やり直す', openFailures);
      } else {
        throw e;
      }
      if (Date.now() > deadline) {
        notify('ログインされなかったので、朝刊の取得をやめました');
        throw new Error(notifiedConsent ? `NEEDS_CONSENT: ${LOGIN_WAIT_MIN} 分待ったが同意画面のまま` : `NOT_LOGGED_IN: ${LOGIN_WAIT_MIN} 分待ったがログインされなかった`);
      }
      await sleep(5000);
    }
  }
}

// 画面の文字に want が出るまで待つ（リンクを押しても AXLoaded が先に true のままで、書き換え前を読んでしまうことがあるため）
async function waitText(want, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  let text = '';
  while (Date.now() < end) {
    text = ms('text');
    if (want.every((w) => text.includes(w))) return text;
    await sleep(1000);
  }
  return text;
}

async function fetchPaper() {
  // 取得の間は Market Speed を前面に出すことがある（別のデスクトップにあると操作できないため）。終わったら元のアプリに戻す
  let front = '';
  try { front = ms('frontmost').trim(); } catch {}
  try {
    await fetchPaperInner();
  } finally {
    if (front && front !== 'jp.co.rakuten-sec.MarketSpeed') { try { ms('activate', front); } catch {} }
  }
}

async function fetchPaperInner() {
  await openTelecon();
  ms('link', 'きょうの新聞');
  const [, m, d] = date.split('-').map(Number);
  const labels = [`${m}/${d}`, `${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`];
  let ok = false;
  for (const l of labels) { try { ms('link', l); ok = true; break; } catch {} }
  if (!ok) throw new Error(`日付 ${date} のリンクが見つからない（休刊日か、まだ配信されていない可能性）`);
  // 媒体の「日本経済新聞朝刊」を押すと最新の日付に戻ってしまうので、日付を押して一覧が出なかったときだけ押す
  const want = ['日本経済新聞　朝刊', date.replaceAll('-', '/')];
  let list = await waitText(want, 15000);
  if (!want.every((w) => list.includes(w))) {
    try { ms('link', '日本経済新聞朝刊'); } catch {}
    list = await waitText(want);
  }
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

// 本文（local/）は private リポジトリ sugar-news-nikkei-private の clone。どの Mac で取得しても本文と過去の日付がそろうように、
// 始める前に pull し、終わったら commit・push する（このリポジトリは public なので、本文は絶対にここには入れない）
const localGit = (...a) => execFileSync('git', a, { cwd: LOCAL_DIR, encoding: 'utf8' });
const hasLocalRepo = () => existsSync(path.join(LOCAL_DIR, '.git'));
const PRIVATE_REPO = process.env.NIKKEI_PRIVATE_REPO ?? 'https://github.com/Kohei-Sato-1221/sugar-news-nikkei-private.git';

// Git の操作はすべてここでやる（人は git を打たない）:
//   public（このリポジトリ）を pull、local/ が無ければ private を clone、あれば pull
async function syncRepos() {
  execFileSync('git', ['pull', '--ff-only', '-q'], { cwd: ROOT, encoding: 'utf8' });
  log('public pulled');
  if (!hasLocalRepo()) {
    const names = await fs.readdir(LOCAL_DIR).catch(() => []);
    if (names.filter((n) => n !== '.DS_Store').length > 0) {
      throw new Error(`local/ に private リポジトリではないファイルがある。中身を確かめてから ${PRIVATE_REPO} を local/ に clone する`);
    }
    await fs.rm(LOCAL_DIR, { recursive: true, force: true });
    execFileSync('git', ['clone', '-q', PRIVATE_REPO, LOCAL_DIR], { encoding: 'utf8' });
    log('local cloned');
  } else {
    localGit('pull', '--ff-only', '-q');
    log('local pulled');
  }
}

async function main() {
  log('date', date);
  if (!flag('--no-push')) await syncRepos();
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

  const out = await build({ dataDir: DATA_DIR, publicDir: PUBLIC_DIR, localDir: LOCAL_DIR, publicUrl: PUBLIC_URL, privateUrl: PRIVATE_URL });

  if (!flag('--no-push')) {
    const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
    const files = ['docs'];
    git('add', ...files);
    if (git('status', '--porcelain', ...files).trim()) {
      git('commit', '-m', `Update ${date}`, '--', ...files);
      git('push', 'origin', 'HEAD');
      log('pushed');
    } else log('no changes');
    if (hasLocalRepo()) {
      localGit('add', '-A');
      if (localGit('status', '--porcelain').trim()) {
        localGit('commit', '-q', '-m', `Update ${date}`);
        localGit('push', '-q', 'origin', 'HEAD');
        log('local pushed');
      } else log('local no changes');
    } else log('WARN: local/ が private リポジトリの clone ではないので、本文は push していない');
  }
  log('local', `${out.localDir}/${date}/index.html`);
  log('github', `${PRIVATE_URL}/${date}/README.md`);
}

main().catch((e) => { console.error(e); process.exit(1); });
