# sugar-news-nikkei

こうへい（佐藤幸平）が自分で読むための、日経朝刊のダイジェストと RSS を作るプロジェクト。楽天証券の口座についてくる「日経テレコン（楽天証券版）」から毎朝の朝刊を取り、Claude で要約し、RSS（見出し・要約。GitHub Pages）と本文入りのローカルの静的 HTML を作る。

- **返答・説明はすべて日本語**（グローバルの CLAUDE.md のルール）。コード・コミットメッセージは英語でよい。
- 2026-12-29 に sugar-life-claude のセッションで作り始め、このリポジトリに切り出した。

## 決まっていること（こうへいが決めた）

| 項目 | 決定 |
|---|---|
| 対象 | **日経朝刊のみ**。面で除外: `企業・人事`・`スポーツ`・`文化`。記事単位で除外: 有名人の死去（訃報）・皇室関係・**人事**（社長交代・新トップ・官庁の人事異動など）・**地方の選挙**（知事選・市長選など）（Claude が判定。人事・地方選挙は 2026-12-29 に追加。閣僚の辞任などの大きなニュースや国政選挙は残す）・**経済指標の発表**（鉱工業生産指数など。よほど重要なものは残す）・**首相の動静**（「12月28日（首相官邸）」などの日程記事）。**`投資`・`マーケットデータ` の面は、本当に重要な記事だけを最大 3 本**（無ければ 0 本。Claude が面全体から選ぶ）（経済指標・首相動静・マーケット 3 本は 2026-12-29 に追加）。除外した記事は公開ページ・RSS・本文ページのどれにも出さない |
| 中身 | 見出し + **Claude の要約**（2〜3 文）+ 本文 |
| 公開先 | **このリポジトリ（public）の GitHub Pages（main の `/docs`）** に見出し・要約と RSS だけ。**本文は GitHub に置かない**。本文は MacBook の `local/`（Git に入れない）に静的 HTML で置き、RSS・公開ページのリンクはその `file://` の URL（2026-12-29 こうへいが決定。「本文を暗号化して Pages に置く」案、sugar-news-article の `nikkei/` に置く案は、どちらもやめた） |
| 取得のしかた | スキル `/nikkei-today`（`.claude/skills/nikkei-today/`）を起動すると今日の朝刊を取る |
| 本文の置き場所 | **private リポジトリ `Kohei-Sato-1221/sugar-news-nikkei-private`** を `local/` に clone して置く（2026-12-29 こうへいが決定。複数の Mac で本文と過去の日付をそろえるため）。**このリポジトリは public なので本文は絶対に入れない**。`sugar-news-nikkei-private` を public にしたり、人を招待したりしない |
| 実行する PC | どの Mac でも、**同じ場所（`~/Workspace/sugar-news-nikkei`）に clone** して使う |
| 規約の確認 | こうへいの判断で「個人利用なので確認しない」。ただしテレコンのページ下部には「契約者以外の第三者に利用させることはできません」とある。見出しと要約を public にすることのリスク（ヨミウリ・オンライン事件など）は伝えたうえで、この形に決まった。2026-12-29 には、テレコンに入る前の「ご利用許諾条項」（同意画面。[2] 保存・分割・他者向けの再生の禁止、[3] 個人利用に限る）と今の仕組み（本文を private リポジトリに保存、見出し・要約を public に公開）がぶつかりうることも伝えたうえで、こうへいが「このままで続ける」と決めた。**この件はもう持ち出さない** |

## 仕組み

日経テレコン（楽天証券版）は **iSPEED・Market Speed（II・Mac 版）からしか開けない**（楽天証券の Web サイトからは入れない）。Mac 版 Market Speed の中の日経テレコンは WKWebView で、ログイン状態はアプリ内の Cookie にある（URL を Chrome で開いても「ログインできませんでした」になる）。そこで **macOS のアクセシビリティ API で Market Speed の画面を直接操作・読み取り**している。

```
Market Speed（ログイン済み）
  └ ax/msctl（Swift・アクセシビリティ API）
       open → 日経テレコン21 を開く / link きょうの新聞 → 日付 → 日本経済新聞朝刊
       check <面> 0|1 → button 本文を表示 → text（全記事の本文が 1 ページに出る）
  └ src/parse.mjs     見出し一覧（面の対応）と本文ページを記事の配列に
  └ src/summarize.mjs claude -p（sonnet）で 15 本ずつ要約・除外判定。summaries.json にキャッシュ
  └ src/build.mjs     docs/（公開）と local/（本文）に書き出す（下の表）
  └ src/run.mjs       上を順に実行し、docs/ だけを commit・push
```

- 見出し一覧ページで **面ごとのチェックボックス**（`一面`・`総合` …）にチェックを入れて「本文を表示」を押すと、**選んだ記事の本文が 1 ページにまとめて出る**（12/29 は 105 本・約 25 万字を一度に取得できた）。
- 本文ページの並び: `見出し` → `2026/12/29  日本経済新聞　朝刊  1ページ  1338文字  PDF有` → `書誌情報` → 本文 → `PDF`。
- 書き出し先:

  | 場所 | 中身 | Git |
  |---|---|---|
  | `docs/index.html`・`docs/d/<date>.html`（日ごとの一覧）・`docs/a/<date>/<記事 ID>.html`（記事 1 本）・`docs/feed.xml` | 見出し・要約。RSS の記事の `<link>`（リーダーの「Visit website」）は `docs/a/<date>/<記事 ID>.html`。そこの「本文を読む（GitHub）」が private リポジトリの `<date>/<記事 ID>.md`（RSS の本文にも同じリンク） | commit・push（公開 URL: https://kohei-sato-1221.github.io/sugar-news-nikkei/ 、RSS は https://kohei-sato-1221.github.io/sugar-news-nikkei/feed.xml ） |
  | `local/<date>/<記事 ID>.md`・`local/<date>/README.md`・`local/README.md` | 本文の Markdown。**GitHub の private リポジトリで読む**（GitHub が整えて表示する。ログインしたこうへいにしか見えない。スマホでも読める） | private リポジトリ |
  | `local/<date>/<記事 ID>.html`（記事 1 本）・`local/<date>/index.html`（一覧）・`local/index.html` | 本文入りの静的 HTML（Mac で file:// のまま読む用）。**1 記事 1 ページ**（開いた記事の本文だけが見える。前後の記事へのリンク付き）。`file://` のまま開ける（サーバー不要）。`local/index.html` は最新の日の一覧に飛ぶ | 入れない（`.gitignore`） |
  | `local/data/<date>/` | 原文（`list.txt`・`body.txt`）・`articles.json`・`summaries.json` | 入れない |

- 流れ: RSS の記事の「Visit website」→ 公開の記事ページ（https）→「本文を読む（GitHub）」→ `https://github.com/Kohei-Sato-1221/sugar-news-nikkei-private/blob/main/<date>/<記事 ID>.md`（2026-12-29 こうへいの案。見るのはこうへいだけで、GitHub の認証で本人に限られる）。
  - private リポジトリの **GitHub Pages は使わない**（無料・Pro では Pages のページ自体は誰でも見られる）。ファイル表示（blob）にリンクする。HTML は GitHub ではソースのまま表示されるので Markdown を書き出している。
  - 以前は自前の URL スキーム `nikkei-local://` と Mac のアプリ（`tools/url-handler`）で Mac の `file://` を開いていたが、これに置き換えてやめた。
- **`~/Workspace/sugar-news-nikkei`（main のチェックアウト）で実行する**（worktree で実行しない）。
- 公開の RSS・ページに出るのは private リポジトリの URL（リポジトリ名・日付・記事 ID）だけ。ほかの人が開いても 404。
- **Git の操作はすべて `run.mjs` がやる**（こうへいは git を打たない）。始める前に public を `git pull`、`local/` が無ければ private を clone・あれば `git pull`。終わったら `docs/`（public）と `local/`（private）をそれぞれ commit・push する。`--no-push` なら Git は一切触らない。

## 別の Mac で使い始めるとき

```bash
git clone https://github.com/Kohei-Sato-1221/sugar-news-nikkei.git ~/Workspace/sugar-news-nikkei
cd ~/Workspace/sugar-news-nikkei
npm install && npm run build:ax
```

本文の private リポジトリ（`local/`）は、最初に `/nikkei-today` を実行したときに自動で clone される。

あとは Market Speed のインストール・ログイン、ログイン済みの `claude` コマンド、実行するアプリへのアクセシビリティの許可。

## 使い方

```bash
npm run build:ax                      # ax/msctl をビルド（初回と msctl.swift を変えたとき）
npm run dry -- --date 2026-12-29      # 取得〜生成まで。push しない
node src/run.mjs --date 2026-12-29 --skip-fetch --no-push   # 取得済みの local/data/ から作り直す
npm run run                           # 本番（今日の JST 日付で取得し、docs/ を push）
```

前提: Market Speed が**起動・ログイン済み**であること。ターミナル（今は「Orca Agents」）に**アクセシビリティの許可**が要る（システム設定 → プライバシーとセキュリティ → アクセシビリティ）。Claude Desktop など別のアプリから動かすときは、そのアプリにも許可を出す。

デバッグ用: `tools/axtree.swift`（テレコン画面の AX ツリーを全部出す）、`tools/axnative.swift`（Market Speed のネイティブ部分の AX ツリー）。`swiftc -O tools/axtree.swift -o /tmp/axtree && /tmp/axtree`。

## 進み具合（2026-12-29 時点）

- [x] Market Speed の日経テレコンをアクセシビリティで操作・読み取り（`ax/msctl`）
- [x] 整形・要約・除外判定・サイト生成を 12/29 の朝刊で通しで確認（105 本中 7 本を除外 → 98 本）
- [x] 本文は MacBook の `local/` に静的 HTML で置き、見出し・要約・RSS だけを公開する形にした。スキル `/nikkei-today` を作成。GitHub に public リポジトリを作り Pages（main の `/docs`）を有効にした（2026-12-29）
- [ ] RSS リーダーに https://kohei-sato-1221.github.io/sugar-news-nikkei/feed.xml を登録する
- [x] 毎朝の自動実行（2026-12-29）: **launchd**（`~/Library/LaunchAgents/com.sugar.nikkei-today.plist`）が毎日 9:10（Mac のタイムゾーン = WIB）に `tools/daily/nikkei-today.command` を**ターミナルで開き**、Claude Code の対話の画面で `/nikkei-today` を動かす（ログイン・同意が要るときはチャットに選択肢が出る。Claude アプリは起動不要）。登録・時刻変更・解除は `tools/daily/install.sh`（`HOUR=8 MINUTE=30 tools/daily/install.sh`、`--uninstall`）。**ターミナル（Terminal.app）にアクセシビリティの許可が要る**。ログは `~/Library/Logs/sugar-nikkei/`。Claude アプリの定期実行「【毎朝】日経朝刊の取得」は使わない（停止済み）
- [x] Market Speed がログアウトしていたら、前面に出して macOS の通知で知らせ、ログインされるまで最大 3 分待って自動で続ける（2026-12-29。こうへいの希望: なるべく人の操作を挟まない。ログインだけは人がする）
- [ ] Market Speed がすぐログアウトする原因を調べる（2026-12-29 はログインの数分後にまたログアウトしていた）
- [ ] 休刊日・まだ配信されていない時間の扱い（今は日付のリンクが無いとエラーで止まる）
- [ ] 紙面 PDF は未対応（テレコンの PDF は外からは開けないので、取るなら Market Speed 経由で保存が要る）

## 試してやめたこと

- **楽天証券の Web サイト経由**: 日経テレコンへの入り口が無い（対応チャネルは iSPEED と Market Speed だけ）。
- **Playwright の Chromium でログイン**: パスキーが使えない（キーチェーン連携が無い）。本物の Chrome を CDP で操作すればパスキーも電話の追加認証も通ったが、そもそも Web サイトからテレコンに入れないので不要になった。
- **テレコンの URL を Chrome で開いてセッションを引き継ぐ**: URL にトークンが無く、Cookie は Market Speed 内にあるので不可。
