// 記事ごとに Claude（claude -p）で要約を作り、除外対象（訃報・皇室・人事・地方選挙・経済指標・首相動静）を判定する。
// 投資・マーケットデータの面は、面の記事をまとめて渡して本当に重要なものを最大 3 本だけ選ばせ、残りは除外する。
// 結果は local/data/<date>/summaries.json にキャッシュし、既にある記事は呼ばない。
// プロンプト（要約・除外の基準）を変えたら PROMPT_VERSION を上げる。古い版の結果は作り直す。
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';

const BATCH = 15;
const PROMPT_VERSION = 3; // 2: 人事・地方選挙を除外に追加 / 3: 経済指標・首相動静の除外、投資・マーケットデータは最大 3 本（2026-12-29）
const MARKET_SECTIONS = ['投資', 'マーケットデータ'];
const MARKET_MAX = 3;
const MODEL = process.env.SUMMARY_MODEL ?? 'sonnet';

const PROMPT = `あなたは新聞記事のダイジェストを作る編集者です。入力は日本経済新聞の記事の JSON 配列です（id, section, title, body）。
各記事について次を判定し、JSON 配列だけを出力してください（前後に説明やコードフェンスを付けない）。

出力の形: [{"id": "<入力の id>", "summary": "<要約>", "exclude": true|false, "reason": "<除外理由。除外しないなら空文字>"}]

summary のルール:
- 日本語で 2〜3 文、合計 120 字程度。何が起きたか・数字・なぜ重要かが分かるように。
- 記事の文をそのまま写さず、自分の言葉で言い換える。見出しの繰り返しにしない。
- 本文が空や極端に短い記事は、見出しから分かる範囲で 1 文にする。

exclude を true にする記事:
- 有名人・著名人の死去（訃報、おくやみ、追悼記事）
- 皇室関係（天皇・皇族の動静や行事）
- 人事: 企業の社長・役員の交代や「新トップ」の紹介、官庁・自治体・団体の人事異動の発表など、誰がどの役職に就くかを伝えるだけの記事
- 地方の選挙: 知事選・市長選・町村長選・地方議会選挙の結果や候補者の記事
- 経済指標の発表: 鉱工業生産指数・物価指数・失業率・貿易統計・景気動向指数など、統計の数字を伝えるだけの短い記事。ただし、市場や金融政策を大きく動かす・歴史的な水準になったなど、よほど重要なものは除外しない
- 首相の動静: 「12月28日（首相官邸）」のような、首相や官邸の 1 日の日程・面会者を並べただけの記事
それ以外は false。

迷いやすいもの:
- 閣僚の辞任・更迭、首相や党首の交代、日銀総裁の人事など、政治・経済の大きなニュースとして書かれた記事は除外しない（人事の発表だけの記事とは違う）
- 国政選挙（衆院選・参院選）や、その情勢・争点を扱う記事は除外しない
- 企業のトップ交代でも、経営方針や業績・再編などを中心に論じた記事は除外しない
- 経済指標でも、その数字の意味や景気・政策への影響を論じた解説記事は除外しない`;

// 投資・マーケットデータの面: 数表・相場の定型記事が多いので、面全体から重要な記事だけを選ぶ
const MARKET_PROMPT = `あなたは新聞記事のダイジェストを作る編集者です。入力は日本経済新聞の「投資」「マーケットデータ」面の記事の JSON 配列です（id, title, body の冒頭）。
読者が本当に知っておくべき重要なニュースだけを、最大 ${MARKET_MAX} 本選んでください。重要なものが無ければ 0 本でよく、無理に ${MARKET_MAX} 本そろえない。
選ばないもの: 数表（＜数表＞）、決算数字の一覧、相場表の変更・決算注などの定型の告知、新規上場承認・自社株取得枠などの銘柄の告知、格付けの一覧、日々の相場の値動きを伝えるだけの記事（市場往来・注目株概況など）。
選ぶもの: 市場の大きな転換や、多くの投資家に影響する動き・分析など。
JSON 配列だけを出力してください（前後に説明やコードフェンスを付けない）: [{"id": "<選んだ記事の id>", "why": "<選んだ理由を一言>"}]`;

function runClaude(input, prompt = PROMPT) {
  return new Promise((resolve, reject) => {
    const p = spawn('claude', ['-p', '--model', MODEL, '--output-format', 'text'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`claude exited ${code}: ${err}`))));
    p.stdin.end(`${prompt}\n\n入力:\n${input}`);
  });
}

function extractJson(text) {
  const s = text.indexOf('[');
  const e = text.lastIndexOf(']');
  if (s < 0 || e < 0) throw new Error(`no JSON array in output: ${text.slice(0, 200)}`);
  return JSON.parse(text.slice(s, e + 1));
}

async function withRetry(fn) {
  for (let attempt = 1; ; attempt++) {
    try { return await fn(); } catch (e) {
      if (attempt >= 3) throw e;
      console.error(`[summarize] retry ${attempt}: ${e.message.slice(0, 200)}`);
    }
  }
}

export async function summarize(articles, cachePath) {
  let cache = {};
  try { cache = JSON.parse(await fs.readFile(cachePath, 'utf8')); } catch {}

  // 投資・マーケットデータの面から最大 3 本を選ぶ。選ばれなかった記事は要約せずに除外する
  const market = articles.filter((a) => MARKET_SECTIONS.includes(a.section));
  if (market.length && market.some((a) => cache[a.id]?.v !== PROMPT_VERSION)) {
    const input = market.map((a) => ({ id: a.id, title: a.title, body: a.body.slice(0, 400) }));
    const picked = await withRetry(async () => extractJson(await runClaude(JSON.stringify(input), MARKET_PROMPT)));
    const ids = new Set(picked.map((p) => p?.id).filter(Boolean).slice(0, MARKET_MAX));
    for (const a of market) {
      if (ids.has(a.id)) delete cache[a.id]; // 選ばれた記事は下でふつうに要約・判定する
      else cache[a.id] = { summary: '', exclude: true, reason: `投資・マーケット面（重要な ${MARKET_MAX} 本に入らない）`, v: PROMPT_VERSION };
    }
    await fs.writeFile(cachePath, JSON.stringify(cache, null, 1));
    console.log(`[summarize] market ${ids.size}/${market.length} picked`);
  }

  const todo = articles.filter((a) => cache[a.id]?.v !== PROMPT_VERSION);
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH).map((a) => ({ id: a.id, section: a.section, title: a.title, body: a.body.slice(0, 3000) }));
    const results = await withRetry(async () => extractJson(await runClaude(JSON.stringify(batch))));
    for (const r of results) if (r?.id) cache[r.id] = { summary: r.summary ?? '', exclude: !!r.exclude, reason: r.reason ?? '', v: PROMPT_VERSION };
    await fs.writeFile(cachePath, JSON.stringify(cache, null, 1));
    console.log(`[summarize] ${Math.min(i + BATCH, todo.length)}/${todo.length}`);
  }
  return cache;
}
