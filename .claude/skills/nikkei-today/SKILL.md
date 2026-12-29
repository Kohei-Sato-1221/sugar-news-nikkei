---
name: nikkei-today
description: 今日の日経朝刊を Market Speed の日経テレコンから取得し、Claude で要約して、sugar-news-article の Nikkei の RSS（見出し・要約）を更新し、MacBook の中に本文入りの静的 HTML を作る。「今日の新聞を取って」「日経を取得」「/nikkei-today」などで使う。
---

# 今日の日経朝刊を取ってくる

こうへいが自分で読むための日経朝刊のダイジェストを作る。仕組みの詳細はリポジトリの `CLAUDE.md` を読む。

## 書き出し先（sugar-news-article）

| 場所 | 中身 | Git |
|---|---|---|
| `~/Workspace/sugar-news-article/nikkei/index.html`・`feed.xml` | 見出しと要約だけ。リンク先は MacBook の本文ページ（`file://`） | commit・push する（GitHub Pages） |
| `~/Workspace/sugar-news-article/nikkei/local/<date>.html`・`index.html` | 本文入りの静的 HTML | **入れない**（`.gitignore` 済み） |
| `~/Workspace/sugar-news-article/nikkei/local/data/<date>/` | 取得した原文（`list.txt`・`body.txt`）、`articles.json`、要約のキャッシュ | **入れない** |

**本文を公開側（`nikkei/` 直下や GitHub）に出さないこと。**

## 手順

すべてこのリポジトリのルートで実行する。

1. 日付を決める。引数に日付（`YYYY-MM-DD`）があればそれ、無ければ今日の JST の日付（`TZ=Asia/Tokyo date +%F`）。
2. `ax/msctl` が無ければ `npm run build:ax` でビルドする。
3. 取得〜push まで実行する（数分かかる。要約は `claude -p` を 15 本ずつ呼ぶ）。タイムアウトは長めに（10 分）。

   ```bash
   node src/run.mjs --date <date>
   ```

   - 既にその日の `nikkei/local/data/<date>/body.txt` があり、取り直す必要がなければ `--skip-fetch` を付ける（要約もキャッシュが使われる）。
   - こうへいが「push しないで」と言ったときは `--no-push`。
4. 終わったら、最後の行に出る `local file:///…/<date>.html` を `open` でブラウザに開き、こうへいに次を日本語で短く伝える。
   - 取得した本数・除外した本数（ログの `articles` と `excluded`）
   - 本文ページの URL（`file:///Users/koheisato/Workspace/sugar-news-article/nikkei/local/<date>.html`）
   - RSS: `https://kohei-sato-1221.github.io/sugar-news-article/nikkei/feed.xml`（GitHub Pages への反映は push から 1 分ほど）

## うまくいかないとき

- **`NOT_LOGGED_IN`**: Market Speed がログアウトしている。こうへいに Market Speed へのログインを頼み、ログインしたと言われたらやり直す。
- **`日付 … のリンクが見つからない`**: 休刊日か、まだ配信されていない。こうへいに伝えて終わる（勝手に別の日付で取らない）。
- **アクセシビリティの権限のエラー**（AX の操作が全部失敗する）: 実行しているアプリ（ターミナル・Orca Agents・Claude Desktop など）に、システム設定 → プライバシーとセキュリティ → アクセシビリティ で許可が要る。こうへいに頼む。
- **push が失敗**: `~/Workspace/sugar-news-article` の `git status` を見て原因を伝える。`nikkei/local/` は絶対に commit しない。
