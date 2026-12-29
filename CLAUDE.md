# sugar-news-nikkei

こうへい（佐藤幸平）が自分で読むための、日経朝刊のダイジェストと RSS を作るプロジェクト。楽天証券の口座についてくる「日経テレコン（楽天証券版）」から毎朝の朝刊を取り、Claude で要約し、[sugar-news-article](https://github.com/Kohei-Sato-1221/sugar-news-article) の中に RSS（見出し・要約）と本文入りのローカルの静的 HTML を作る。

- **返答・説明はすべて日本語**（グローバルの CLAUDE.md のルール）。コード・コミットメッセージは英語でよい。
- 2026-12-29 に sugar-life-claude のセッションで作り始め、このリポジトリに切り出した。

## 決まっていること（こうへいが決めた）

| 項目 | 決定 |
|---|---|
| 対象 | **日経朝刊のみ**。面で除外: `企業・人事`・`スポーツ`・`文化`。記事単位で除外: 有名人の死去（訃報）・皇室関係（Claude が判定） |
| 中身 | 見出し + **Claude の要約**（2〜3 文）+ 本文 |
| 公開先 | **sugar-news-article（public・GitHub Pages）の `nikkei/`** に見出し・要約と RSS だけ。**本文は GitHub に置かない**。本文は MacBook の `sugar-news-article/nikkei/local/`（Git に入れない）に静的 HTML で置き、RSS・公開ページのリンクはその `file://` の URL（2026-12-29 こうへいが決定。最初に作った「本文を暗号化して Pages に置く」案はやめた） |
| 取得のしかた | スキル `/nikkei-today`（`.claude/skills/nikkei-today/`）を起動すると今日の朝刊を取る |
| 実行する PC | **今の MacBook**（Mac mini は当面使わない） |
| 規約の確認 | こうへいの判断で「個人利用なので確認しない」。ただしテレコンのページ下部には「契約者以外の第三者に利用させることはできません」とある。見出しと要約を public にすることのリスク（ヨミウリ・オンライン事件など）は伝えたうえで、この形に決まった |

## 仕組み

日経テレコン（楽天証券版）は **iSPEED・Market Speed（II・Mac 版）からしか開けない**（楽天証券の Web サイトからは入れない）。Mac 版 Market Speed の中の日経テレコンは WKWebView で、ログイン状態はアプリ内の Cookie にある（URL を Chrome で開いても「ログインできませんでした」になる）。そこで **macOS のアクセシビリティ API で Market Speed の画面を直接操作・読み取り**している。

```
Market Speed（ログイン済み）
  └ ax/msctl（Swift・アクセシビリティ API）
       open → 日経テレコン21 を開く / link きょうの新聞 → 日付 → 日本経済新聞朝刊
       check <面> 0|1 → button 本文を表示 → text（全記事の本文が 1 ページに出る）
  └ src/parse.mjs     見出し一覧（面の対応）と本文ページを記事の配列に
  └ src/summarize.mjs claude -p（sonnet）で 15 本ずつ要約・除外判定。summaries.json にキャッシュ
  └ src/build.mjs     sugar-news-article に書き出す（下の表）
  └ src/run.mjs       上を順に実行し、sugar-news-article の nikkei/index.html・feed.xml だけを commit・push
```

- 見出し一覧ページで **面ごとのチェックボックス**（`一面`・`総合` …）にチェックを入れて「本文を表示」を押すと、**選んだ記事の本文が 1 ページにまとめて出る**（12/29 は 105 本・約 25 万字を一度に取得できた）。
- 本文ページの並び: `見出し` → `2026/12/29  日本経済新聞　朝刊  1ページ  1338文字  PDF有` → `書誌情報` → 本文 → `PDF`。
- 書き出し先は `~/Workspace/sugar-news-article`（環境変数 `NEWS_ARTICLE_DIR` で変えられる）:

  | 場所 | 中身 | Git |
  |---|---|---|
  | `nikkei/index.html`・`nikkei/feed.xml` | 見出し・要約。リンクは `file:///Users/koheisato/Workspace/sugar-news-article/nikkei/local/<date>.html#<記事 ID>` | commit・push（公開 URL: https://kohei-sato-1221.github.io/sugar-news-article/nikkei/ 、RSS は `nikkei/feed.xml`） |
  | `nikkei/local/<date>.html`・`index.html` | 本文入りの静的 HTML。`file://` のまま開ける（サーバー不要）。`index.html` は最新の日に飛ぶ | 入れない（`.gitignore`） |
  | `nikkei/local/data/<date>/` | 原文（`list.txt`・`body.txt`）・`articles.json`・`summaries.json` | 入れない |

- https のページ（GitHub Pages の公開ページや Feedly などの Web の RSS リーダー）から `file://` へのリンクは、Chrome・Safari がクリックしても開かないことがある。公開ページには「本文の URL をコピー」ボタンを付けた。Mac の RSS アプリ（NetNewsWire など）から開けば、既定のブラウザで `file://` が開く。
- 公開の RSS・ページには `file:///Users/koheisato/...` のパス（Mac のユーザー名）が出る。

## 使い方

```bash
npm run build:ax                      # ax/msctl をビルド（初回と msctl.swift を変えたとき）
npm run dry -- --date 2026-12-29      # 取得〜生成まで。push しない
node src/run.mjs --date 2026-12-29 --skip-fetch --no-push   # 取得済みの nikkei/local/data/ から作り直す
npm run run                           # 本番（今日の JST 日付で取得し、sugar-news-article に push）
```

前提: Market Speed が**起動・ログイン済み**であること。ターミナル（今は「Orca Agents」）に**アクセシビリティの許可**が要る（システム設定 → プライバシーとセキュリティ → アクセシビリティ）。Claude Desktop など別のアプリから動かすときは、そのアプリにも許可を出す。

デバッグ用: `tools/axtree.swift`（テレコン画面の AX ツリーを全部出す）、`tools/axnative.swift`（Market Speed のネイティブ部分の AX ツリー）。`swiftc -O tools/axtree.swift -o /tmp/axtree && /tmp/axtree`。

## 進み具合（2026-12-29 時点）

- [x] Market Speed の日経テレコンをアクセシビリティで操作・読み取り（`ax/msctl`）
- [x] 整形・要約・除外判定・サイト生成を 12/29 の朝刊で通しで確認（105 本中 7 本を除外 → 98 本）
- [x] 公開先を sugar-news-article の `nikkei/` に変更し、本文は MacBook の `nikkei/local/` に静的 HTML で置く形にした（2026-12-29）。スキル `/nikkei-today` を作成
- [ ] 最初の push（`nikkei/index.html`・`feed.xml`・`.gitignore`）をして、RSS リーダーに `https://kohei-sato-1221.github.io/sugar-news-article/nikkei/feed.xml` を登録する
- [ ] launchd で毎朝の自動実行を登録（ジャカルタ時間 06:30 ごろ。MacBook が起きていて、Market Speed がログイン済みであることが前提）
- [ ] Market Speed がログアウトしていたとき（`msctl open` が `NOT_LOGGED_IN` で失敗）に、macOS の通知でこうへいに知らせる。Market Speed は夜間に自動ログアウトする可能性があり、まだ確かめていない
- [ ] 休刊日・まだ配信されていない時間の扱い（今は日付のリンクが無いとエラーで止まる）
- [ ] 紙面 PDF は未対応（テレコンの PDF は外からは開けないので、取るなら Market Speed 経由で保存が要る）

## 試してやめたこと

- **楽天証券の Web サイト経由**: 日経テレコンへの入り口が無い（対応チャネルは iSPEED と Market Speed だけ）。
- **Playwright の Chromium でログイン**: パスキーが使えない（キーチェーン連携が無い）。本物の Chrome を CDP で操作すればパスキーも電話の追加認証も通ったが、そもそも Web サイトからテレコンに入れないので不要になった。
- **テレコンの URL を Chrome で開いてセッションを引き継ぐ**: URL にトークンが無く、Cookie は Market Speed 内にあるので不可。
