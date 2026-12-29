-- nikkei-local://<YYYY-MM-DD>/<記事 ID> を受け取り、MacBook の中の記事 1 本のページ（file://）を既定のブラウザで開く。
-- https の公開ページから file:// へは直接リンクできない（ブラウザが止める）ため、この URL スキームを経由する。
-- install.sh が __OPEN_SH__ を open.sh の絶対パスに置き換えてビルドする。
use framework "Foundation"
use framework "AppKit"
use scripting additions

on open location theURL
	set ws to current application's NSWorkspace's sharedWorkspace()
	set browserURL to ws's URLForApplicationToOpenURL:(current application's NSURL's URLWithString:"https://example.com")
	set browserPath to (browserURL's |path|()) as text
	do shell script "/bin/zsh " & quoted form of "__OPEN_SH__" & " " & quoted form of theURL & " " & quoted form of browserPath
end open location

on run
	display dialog "NikkeiLocal は nikkei-local:// のリンクを開くためのアプリです。直接起動しても何もしません。" buttons {"OK"} default button 1
end run
