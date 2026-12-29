---
name: nikkei-today
description: 今日の日経朝刊を Market Speed の日経テレコンから取得し、Claude で要約して、GitHub Pages の RSS（見出し・要約）を更新し、MacBook の中に本文入りの静的 HTML を作る。「今日の新聞を取って」「日経を取得」「/nikkei-today」などで使う。
---

# 今日の日経朝刊を取ってくる

こうへいが自分で読むための日経朝刊のダイジェストを作る。仕組みの詳細はリポジトリの `CLAUDE.md` を読む。

## 書き出し先（このリポジトリの中）

| 場所 | 中身 | Git |
|---|---|---|
| `docs/index.html`・`docs/d/<date>.html`・`docs/a/<date>/<id>.html`・`docs/feed.xml` | 見出しと要約だけ。RSS → 公開の記事ページ → `nikkei-local://` で MacBook の本文ページ | commit・push する（GitHub Pages） |
| `local/<date>/<id>.html`・`local/<date>/index.html`・`local/index.html` | 本文入りの静的 HTML（1 記事 1 ページ） | **入れない**（`.gitignore` 済み） |
| `local/data/<date>/` | 取得した原文（`list.txt`・`body.txt`）、`articles.json`、要約のキャッシュ | **入れない** |

**本文を公開側（`docs/` や GitHub）に出さないこと。**

## 手順

すべて `~/Workspace/sugar-news-nikkei`（main のチェックアウト）のルートで実行する。worktree で実行すると `file://` のリンク先が worktree のパスになってしまう。

1. 日付を決める。引数に日付（`YYYY-MM-DD`）があればそれ、無ければ今日の JST の日付（`TZ=Asia/Tokyo date +%F`）。
2. `ax/msctl` が無ければ `npm run build:ax` でビルドする。`~/Applications/NikkeiLocal.app` が無ければ `tools/url-handler/install.sh` を実行する（公開ページから本文を開くのに要る）。
3. 取得〜push まで実行する（数分かかる。要約は `claude -p` を 15 本ずつ呼ぶ）。タイムアウトは長めに（10 分）。

   ```bash
   node src/run.mjs --date <date>
   ```

   - 既にその日の `local/data/<date>/body.txt` があり、取り直す必要がなければ `--skip-fetch` を付ける（要約もキャッシュが使われる）。
   - こうへいが「push しないで」と言ったときは `--no-push`。
4. 終わったら、最後の行に出る `local file:///…/<date>/index.html` を `open` でブラウザに開き、こうへいに次を日本語で短く伝える。
   - 取得した本数・除外した本数（ログの `articles` と `excluded`）
   - 本文ページの URL（`file:///Users/koheisato/Workspace/sugar-news-nikkei/local/<date>/index.html`）
   - RSS: `https://kohei-sato-1221.github.io/sugar-news-nikkei/feed.xml`（GitHub Pages への反映は push から 1 分ほど）

## うまくいかないとき

- **`NOT_LOGGED_IN`**: Market Speed がログアウトしている。こうへいに Market Speed へのログインを頼み、ログインしたと言われたらやり直す。
- **`日付 … のリンクが見つからない`**: 休刊日か、まだ配信されていない。こうへいに伝えて終わる（勝手に別の日付で取らない）。
- **アクセシビリティの権限のエラー**（AX の操作が全部失敗する）: 実行しているアプリ（ターミナル・Orca Agents・Claude Desktop など）に、システム設定 → プライバシーとセキュリティ → アクセシビリティ で許可が要る。こうへいに頼む。
- **push が失敗**: `git status` を見て原因を伝える。`local/` は絶対に commit しない。
