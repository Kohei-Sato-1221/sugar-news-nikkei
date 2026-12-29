// 記事ごとに Claude（claude -p）で要約を作り、除外対象（有名人の死去・皇室関係）を判定する。
// 結果は data/<date>/summaries.json にキャッシュし、既にある記事は呼ばない。
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';

const BATCH = 15;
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
それ以外は false。`;

function runClaude(input) {
  return new Promise((resolve, reject) => {
    const p = spawn('claude', ['-p', '--model', MODEL, '--output-format', 'text'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`claude exited ${code}: ${err}`))));
    p.stdin.end(`${PROMPT}\n\n入力:\n${input}`);
  });
}

function extractJson(text) {
  const s = text.indexOf('[');
  const e = text.lastIndexOf(']');
  if (s < 0 || e < 0) throw new Error(`no JSON array in output: ${text.slice(0, 200)}`);
  return JSON.parse(text.slice(s, e + 1));
}

export async function summarize(articles, cachePath) {
  let cache = {};
  try { cache = JSON.parse(await fs.readFile(cachePath, 'utf8')); } catch {}
  const todo = articles.filter((a) => !cache[a.id]);
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH).map((a) => ({ id: a.id, section: a.section, title: a.title, body: a.body.slice(0, 3000) }));
    let results;
    for (let attempt = 1; ; attempt++) {
      try {
        results = extractJson(await runClaude(JSON.stringify(batch)));
        break;
      } catch (e) {
        if (attempt >= 3) throw e;
        console.error(`[summarize] retry ${attempt}: ${e.message.slice(0, 200)}`);
      }
    }
    for (const r of results) if (r?.id) cache[r.id] = { summary: r.summary ?? '', exclude: !!r.exclude, reason: r.reason ?? '' };
    await fs.writeFile(cachePath, JSON.stringify(cache, null, 1));
    console.log(`[summarize] ${Math.min(i + BATCH, todo.length)}/${todo.length}`);
  }
  return cache;
}
