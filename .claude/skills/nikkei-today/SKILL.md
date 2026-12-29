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
| `local/<date>/<id>.html`・`local/<date>/index.html`・`local/index.html` | 本文入りの静的 HTML（1 記事 1 ページ） | このリポジトリには**入れない**。`local/` は private リポジトリ `sugar-news-nikkei-private` の clone で、そちらに commit・push する |
| `local/data/<date>/` | 取得した原文（`list.txt`・`body.txt`）、`articles.json`、要約のキャッシュ | 同上（private リポジトリ） |

**本文を公開側（`docs/` やこの public リポジトリ）に出さないこと。** 本文は private の `sugar-news-nikkei-private` にだけ入れる。

## 手順

すべて `~/Workspace/sugar-news-nikkei`（main のチェックアウト）のルートで実行する。worktree で実行すると `file://` のリンク先が worktree のパスになってしまう。

1. 日付を決める。引数に日付（`YYYY-MM-DD`）があればそれ、「昨日」などと言われたらその JST の日付、無ければ今日の JST の日付（`TZ=Asia/Tokyo date +%F`）。
2. `ax/msctl` が無ければ `npm run build:ax` でビルドする。`~/Applications/NikkeiLocal.app` が無ければ `tools/url-handler/install.sh` を実行する（公開ページから本文を開くのに要る）。
3. 取得〜push まで実行する。**こうへいの手を止めないのが方針**なので、確認を挟まずにすぐ実行する。

   ```bash
   node src/run.mjs --date <date>
   ```

   - **Bash の `run_in_background: true` で実行**し、完了の通知を待つ（ログイン待ちを含めると 10 分を超えることがある）。
   - Market Speed が起動していなければ自動で起動する。**ログイン済みならそのまま最後まで進む**。
   - ログインしていなければ、Market Speed を前面に出して macOS の通知を出し、**ログインされるまで最大 15 分待って自動で続ける**（`LOGIN_WAIT_MIN` で変えられる）。出力に `WAITING_FOR_LOGIN` が出たら、チャットでも「Market Speed にログインしてください。ログインすれば自動で続きます」と一言伝える。返事は待たない。
   - ログイン直後に日経テレコンの画面が開かないときは、自動で 3 回までやり直す。
   - 既にその日の `local/data/<date>/body.txt` があり、取り直す必要がなければ `--skip-fetch` を付ける（要約もキャッシュが使われる）。
   - Git の操作（public の pull、`local/` の clone・pull、両方の commit・push）はスクリプトが全部やる。こうへいに git の操作を頼まない。
   - こうへいが「push しないで」と言ったときは `--no-push`（Git は一切触らない）。
4. 終わったら、最後の行に出る `local file:///…/<date>/index.html` を `open` でブラウザに開き、こうへいに次を日本語で短く伝える。
   - 取得した本数・除外した本数（ログの `articles` と `excluded`）
   - 本文ページの URL（`file:///Users/koheisato/Workspace/sugar-news-nikkei/local/<date>/index.html`）
   - RSS: `https://kohei-sato-1221.github.io/sugar-news-nikkei/feed.xml`（GitHub Pages への反映は push から 1 分ほど）

## うまくいかないとき

- **`NOT_LOGGED_IN: 15 分待ったが…`**: ログインされないまま時間切れになった。こうへいに伝えて終わる。ログインしたと言われたら、もう一度実行する。
- **`日付 … のリンクが見つからない`**: 休刊日か、まだ配信されていない。こうへいに伝えて終わる（勝手に別の日付で取らない）。
- **アクセシビリティの権限のエラー**（AX の操作が全部失敗する）: 実行しているアプリ（ターミナル・Orca Agents・Claude Desktop など）に、システム設定 → プライバシーとセキュリティ → アクセシビリティ で許可が要る。こうへいに頼む。
- **push が失敗**: `git status` を見て原因を伝える。`local/` は絶対に commit しない。
