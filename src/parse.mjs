// msctl text の出力（見出し一覧ページと本文ページ）を記事の配列にする。
//   parseList(text)  -> Map<見出し, 面>
//   parseBodies(text) -> [{ title, date, page, chars, body }]
const META = /^(\d{4})\/(\d{2})\/(\d{2})\s+日本経済新聞　朝刊\s+(\d+)ページ.*?(\d+)文字/;

export function parseList(text) {
  const lines = text.split('\n').map((l) => l.trim());
  // 面の名前は上部の「一面(5)」「総合(37)」… から取る
  const sections = new Set();
  for (const l of lines) {
    const m = l.match(/^(.+?)\((\d+)\)$/);
    if (m && !m[1].startsWith('全ての記事')) sections.add(m[1]);
  }
  const DATE = /^\d{4}\/\d{2}\/\d{2}\s+日本経済新聞/;
  const map = new Map();
  let section = '';
  const startIdx = Math.max(0, lines.findIndex((l) => l.startsWith('選択した見出しの')));
  for (let i = startIdx; i < lines.length; i++) {
    const l = lines[i];
    if (sections.has(l)) { section = l; continue; }
    if (l && DATE.test(lines[i + 1] ?? '') && !map.has(l)) map.set(l, section);
  }
  return map;
}

export function parseBodies(text) {
  const lines = text.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].trim().match(META);
    if (!m) continue;
    // 見出しは META の直前の空でない行
    let j = i - 1;
    while (j >= 0 && !lines[j].trim()) j--;
    const title = lines[j]?.trim() ?? '';
    // 本文は「書誌情報」の次の行から、「PDF」または次の記事の見出しの手前まで
    let k = i + 1;
    if (lines[k]?.trim() === '書誌情報') k++;
    const body = [];
    for (; k < lines.length; k++) {
      const t = lines[k];
      if (t.trim() === 'PDF' || t.trim() === '一覧に戻る') break;
      if (META.test(lines[k + 1]?.trim() ?? '')) break;
      body.push(t);
    }
    out.push({
      title,
      date: `${m[1]}-${m[2]}-${m[3]}`,
      page: Number(m[4]),
      chars: Number(m[5]),
      body: body.join('\n').trim(),
    });
  }
  return out;
}
